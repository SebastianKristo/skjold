import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import type { AppConfig } from './config.js';
import { canThumb, erDokumentMiniatyr } from './mime.js';
import type { FileRow } from './store.js';
import { lesUtdrag, officeBilde, tegnSide } from './tekstside.js';

/**
 * Miniatyrer (webp) i /data/cache/thumbs/<to tegn>/<id>-<størrelse>-<etag>.webp.
 *
 * - Bilder med sharp, video med ffmpeg (et bilde fra starten), PDF med pdftoppm (første side).
 * - Dokumenter (Kontor, Office, tekst): første side fra Skjold Kontor (motoren, `motor`), ellers en enkel side med
 *   de første linjene (tekstside.ts). PDF uten pdftoppm går også til motoren.
 * - Dokumenter og PDF lages i bakgrunnen når de lagres (`planlegg`, én av gangen). Bilder og video lages første gang
 *   de trengs. Ny etag (ny versjon, også etter redigering i Kontor) gir ny miniatyr; de gamle ryddes bort.
 */
export const THUMB_SIZES = [256, 1024] as const;

/** Konverterer en fil til PNG (første side) med Skjold Kontor. Null når motoren ikke er satt opp eller ikke svarer. */
export type Motor = (absPath: string, navn: string) => Promise<Buffer | null>;

/**
 * Hvor lenge et feilmerke (`.feil`) gjelder. Etterpå prøver vi igjen, så en fil som feilet mens Skjold Kontor var nede
 * (eller før en feil ble rettet) får miniatyr uten at den må lagres på nytt.
 */
const FEIL_MS = 6 * 60 * 60_000;

/** Har denne miniatyren feilet nylig? */
function feiletNylig(out: string): boolean {
  try {
    return Date.now() - statSync(`${out}.feil`).mtimeMs < FEIL_MS;
  } catch {
    return false;
  }
}

/** Største fil vi sender til motoren eller leser selv (dokumenter). */
const MAKS_DOKUMENT = 60 * 1024 * 1024;

function run(cmd: string, args: string[], timeoutMs = 30_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.stdout.on('data', (c: Buffer) => chunks.push(c));
    p.on('error', (e) => {
      clearTimeout(t);
      reject(e);
    });
    p.on('close', (code) => {
      clearTimeout(t);
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(new Error(`${cmd} avsluttet med ${code}`));
    });
  });
}

const sov = (ms: number) => new Promise<'tid'>((r) => setTimeout(() => r('tid'), ms).unref?.());

/** Lages i bakgrunnen ved lagring (de trege typene). */
const bakgrunn = (mime: string | null) => mime === 'application/pdf' || erDokumentMiniatyr(mime);

// Egen versjon for dokumenter, slik at gamle, hvite sider ikke blir brukt på nytt.
function versjon(row: FileRow) {
  return (bakgrunn(row.mime) ? 's3-' : '') + row.etag.slice(0, 16);
}

async function harInnhold(png: Buffer) {
  const data = await sharp(png).flatten({ background: '#fff' })
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer();
  return data.some(v => v < 245);
}

// Ikke gjett hva som står i et tomt dokument. Vis filtypen når første side er blank.
function typemerke(navn: string): Buffer {
  const type = extname(navn).slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'FIL';
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240">
    <rect width="400" height="240" fill="#f5f6fa"/>
    <rect x="96" y="75" width="208" height="90" rx="18" fill="#34446a"/>
    <text x="200" y="135" font-size="42" font-weight="bold" font-family="DejaVu Sans, sans-serif" text-anchor="middle" fill="#fff">${type}</text></svg>`);
}

export class Thumbs {
  private running = 0;
  private queue: (() => void)[] = [];
  private inflight = new Map<string, Promise<string | null>>();
  /** Bakgrunnskøen: fil-id → raden og stien (siste versjon vinner). */
  private kø = new Map<string, { row: FileRow; abs: string }>();
  private bakgrunnJobb: Promise<void> | null = null;
  private stoppet = false;
  /** Skjold Kontor (settes av app.ts). Uten den brukes reserven for dokumenter. */
  motor: Motor | null = null;
  /** Hvor lenge en forespørsel venter på et dokument som lages nå, før den svarer 404 (klienten viser ikonet). */
  ventMs = 4_000;

  constructor(private config: AppConfig, private maxParallel = 2) {}

  private dir() {
    return join(this.config.dataDir, 'cache', 'thumbs');
  }

  etag(row: FileRow, size: number) {
    return `${versjon(row)}-${size}`;
  }

  file(row: FileRow, size: number) {
    return join(this.dir(), row.id.slice(0, 2), `${row.id}-${size}-${versjon(row)}.webp`);
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= this.maxParallel) await new Promise<void>((r) => this.queue.push(r));
    this.running++;
    try {
      return await fn();
    } finally {
      this.running--;
      this.queue.shift()?.();
    }
  }

  /**
   * Gir stien til miniatyren, eller null hvis den ikke kan lages (eller ikke er ferdig ennå). Dokumenter og PDF
   * venter høyst `ventMs`; jobben fortsetter i bakgrunnen, så neste forespørsel får den.
   */
  async get(row: FileRow, absPath: string, size: number): Promise<string | null> {
    if (row.type !== 'file' || !canThumb(row.mime)) return null;
    const out = this.file(row, size);
    if (existsSync(out)) return out;
    if (feiletNylig(out)) return null;
    const p = this.lag(row, absPath, size, out);
    if (!bakgrunn(row.mime)) return p;
    const svar = await Promise.race([p, sov(this.ventMs)]);
    return svar === 'tid' ? null : svar;
  }

  private lag(row: FileRow, absPath: string, size: number, out: string): Promise<string | null> {
    let p = this.inflight.get(out);
    if (!p) {
      p = this.slot(() => this.make(row, absPath, size, out)).finally(() => this.inflight.delete(out));
      this.inflight.set(out, p);
    }
    return p;
  }

  /**
   * Lag miniatyren i bakgrunnen (etter opplasting eller lagring). Bare dokumenter og PDF; bilder og video er raske
   * nok til å lages når de vises. Én jobb av gangen, så forespørsler fra brukerne slipper til.
   */
  planlegg(row: FileRow, absPath: string) {
    if (this.stoppet || row.type !== 'file' || row.trashed_at || !bakgrunn(row.mime)) return;
    this.kø.set(row.id, { row, abs: absPath });
    if (!this.bakgrunnJobb) {
      this.bakgrunnJobb = this.arbeid().finally(() => {
        this.bakgrunnJobb = null;
      });
    }
  }

  private async arbeid() {
    while (!this.stoppet && this.kø.size) {
      const [id, j] = this.kø.entries().next().value as [string, { row: FileRow; abs: string }];
      this.kø.delete(id);
      const out = this.file(j.row, 256);
      if (existsSync(out) || feiletNylig(out)) continue;
      await this.lag(j.row, j.abs, 256, out).catch(() => null);
    }
  }

  /** Venter til bakgrunnskøen er tom (testene og nedstengning). */
  async tom() {
    while (this.bakgrunnJobb) await this.bakgrunnJobb;
    await Promise.allSettled([...this.inflight.values()]);
  }

  /** Antall filer som venter i bakgrunnskøen. */
  get iKø() {
    return this.kø.size;
  }

  /** Stopp bakgrunnskøen (serveren stenges). Jobben som kjører får gjøre seg ferdig. */
  async stopp() {
    this.stoppet = true;
    this.kø.clear();
    await this.tom().catch(() => undefined);
  }

  private async dokument(row: FileRow, absPath: string): Promise<Buffer> {
    const st = await stat(absPath);
    if (st.size > MAKS_DOKUMENT) throw new Error('for stor');
    if (st.size === 0) return typemerke(row.name);
    let blank = false;
    if (this.motor) {
      const png = await this.motor(absPath, row.name).catch(() => null);
      if (png?.length) {
        if (await harInnhold(png).catch(() => false)) return png;
        blank = true;
      }
    }
    const data = await readFile(absPath);
    const u = lesUtdrag(data, row.name, row.mime);
    const ext = extname(row.name).toLowerCase();
    const harTekst = u?.linjer.some(l => l.tekst.trim());
    // Office kan legge ved en ferdig miniatyr av forsiden. I Word er teksten mer
    // leselig enn den lille miniatyren. På lysbilder ønsker vi å bevare oppsettet.
    if (ext === '.pptx' || (ext === '.docx' && !harTekst)) {
      for (const innebygd of [true, false]) {
        if (!innebygd && harTekst) break;
        try {
          const bilde = officeBilde(data, ext === '.pptx', innebygd);
          if (!bilde) continue;
          const kilde = sharp(bilde.data, { limitInputPixels: 32_000_000 });
          const m = await kilde.metadata();
          if (!['jpeg', 'png', 'webp'].includes(m.format) || !await harInnhold(bilde.data)) continue;
          if (bilde.format) return await kilde.resize(1024, Math.round(1024 / bilde.format), { fit: 'fill' }).png().toBuffer();
          return bilde.data;
        } catch { /* Uleselig innebygd bilde skal ikke stoppe tekstreserven. */ }
      }
    }
    if (!u) {
      if (blank) return typemerke(row.name);
      throw new Error('kan ikke lese dokumentet');
    }
    if (!harTekst && !u.rader?.some(r => r.some(c => c.trim()))) return typemerke(row.name);
    return Buffer.from(tegnSide(u));
  }

  private async make(row: FileRow, absPath: string, size: number, out: string): Promise<string | null> {
    try {
      await mkdir(join(this.dir(), row.id.slice(0, 2)), { recursive: true });
      let input: Buffer | string = absPath;
      const mime = row.mime ?? '';
      let svg = mime === 'image/svg+xml';
      if (mime.startsWith('video/')) {
        input = await run('ffmpeg', ['-v', 'error', '-ss', '1', '-i', absPath, '-frames:v', '1', '-vf', `scale=${size}:-2`, '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1']).catch(() =>
          run('ffmpeg', ['-v', 'error', '-i', absPath, '-frames:v', '1', '-vf', `scale=${size}:-2`, '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1']),
        );
        if (!input.length) throw new Error('ingen bilder i videoen');
      } else if (mime === 'application/pdf') {
        // pdftoppm skriver til en fil (utdata til stdout virker ikke i alle versjoner).
        const prefix = `${out}.pdf`;
        try {
          await run('pdftoppm', ['-png', '-f', '1', '-l', '1', '-singlefile', '-scale-to', String(size), absPath, prefix]);
          input = await readFile(`${prefix}.png`);
        } catch (e) {
          // Uten pdftoppm: be motoren (Skjold Kontor) om første side.
          const png = this.motor ? await this.motor(absPath, row.name).catch(() => null) : null;
          if (!png?.length) throw e;
          input = png;
        } finally {
          await rm(`${prefix}.png`, { force: true });
        }
        if (!(await harInnhold(input))) {
          input = typemerke(row.name);
          svg = true;
        }
      } else if (erDokumentMiniatyr(mime)) {
        input = await this.dokument(row, absPath);
        svg = input.subarray(0, 5).toString() === '<svg ';
      }
      const bilde = sharp(input, { failOn: 'none', limitInputPixels: 268_402_689, density: svg ? 144 : undefined }).rotate();
      if (bakgrunn(mime)) bilde.flatten({ background: '#ffffff' });
      // Små kort skal vise teksten selv når bare én linje er fylt ut. Behold hele siden i stor visning.
      if (size === 256 && extname(row.name).toLowerCase() === '.pptx') {
        // Hele lysbildet, inkludert bakgrunn og hvite marger.
        bilde.resize(256, 256, { fit: 'inside' });
      } else if (size === 256 && erDokumentMiniatyr(mime)) {
        bilde.trim({ background: '#fff', threshold: 6, lineArt: true })
          .resize(232, 232, { fit: 'inside' })
          .extend({ top: 12, bottom: 12, left: 12, right: 12, background: '#fff' });
      } else {
        bilde.resize(size, size, { fit: 'inside', withoutEnlargement: !svg });
      }
      const buf = await bilde
        .webp({ quality: size > 300 ? 82 : 72 })
        .toBuffer();
      await writeFile(out, buf);
      await rm(`${out}.feil`, { force: true });
      await this.ryddGamle(row);
      return out;
    } catch {
      // Husk at det ikke gikk, så vi ikke prøver på nytt for hver forespørsel (ny etag gir nytt forsøk).
      await writeFile(`${out}.feil`, '').catch(() => undefined);
      return null;
    }
  }

  /** Fjern miniatyrer (og feilmerker) for eldre versjoner av fila. */
  private async ryddGamle(row: FileRow) {
    const mappe = join(this.dir(), row.id.slice(0, 2));
    const nå = `-${versjon(row)}.webp`;
    for (const f of await readdir(mappe).catch(() => [] as string[])) {
      if (f.startsWith(`${row.id}-`) && !f.endsWith(nå) && !f.endsWith(`${nå}.feil`) && !f.includes(`${nå}.pdf`)) await rm(join(mappe, f), { force: true });
    }
  }

  /** Fjern alle miniatyrer for en fil (slettet for godt). */
  async fjern(id: string) {
    const mappe = join(this.dir(), id.slice(0, 2));
    this.kø.delete(id);
    for (const f of await readdir(mappe).catch(() => [] as string[])) if (f.startsWith(`${id}-`)) await rm(join(mappe, f), { force: true });
  }

  async remove(row: FileRow) {
    await this.fjern(row.id);
  }

  /** Brukes av testene for å sjekke at en fil er en webp. */
  static async isWebp(path: string) {
    const b = await readFile(path);
    return b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP';
  }
}
