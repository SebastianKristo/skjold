import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import type { App } from '../app.js';
import { resolveTarget } from '../access.js';
import { HttpError, requireUser, str } from '../http.js';
import { rawBody } from '../routes/files.js';
import { baseName, freeName, joinPath, normPath, parentPath, receive } from '../store.js';
import { pdfFraBilder, type Side } from './pdf.js';
import { finnAvsender, finnDato, lagFilnavn, sjekkOppsett, standardOppsett, velgRegel, type SkannOppsett } from './regler.js';

/**
 * Skanne-innboksen: appen tar bilder av et dokument (en eller flere sider), serveren lager én PDF, kjører
 * tekstgjenkjenning (Tesseract, når den finnes i Docker-imaget) så PDF-en blir søkbar, og legger fila i riktig
 * mappe etter brukerens regler (nøkkelord → mappe). Uten treff: «Innboks».
 *
 *   GET  /api/skann/regler                 → {regler, standard_mappe, ocr: {tilgjengelig, sprak}, standard: {...}}
 *   PUT  /api/skann/regler {regler, standard_mappe} → samme som GET
 *   POST /api/skann                        → {id, maks_sider, maks_byte}        (ny skanning, gjelder én time)
 *   PUT  /api/skann/:id/sider/:nr          rå bildefil (JPEG, PNG, HEIC/WebP der sharp kan lese det) → {sider}
 *   DELETE /api/skann/:id                  → {ok}                                (avbryt)
 *   POST /api/skann/:id/ferdig {tittel?, mappe?, forbedre?} → {fil: Entry, mappe, regel, type, dato, avsender, ocr, tekst}
 *
 * `ocr` er «ok», «mangler» (Tesseract finnes ikke på serveren) eller «feilet» (PDF-en er laget uten tekstlag).
 */

const LEVETID = 3600_000;
const INNSTILLING = (uid: string) => `skann:${uid}`;

interface Okt { id: string; userId: string; laget: number; sider: Set<number> }

export type OcrStatus = 'ok' | 'mangler' | 'feilet';

/** Kjører et program og venter. Gir {kode, feil} (kode -1 når programmet ikke finnes). */
function kjør(cmd: string, args: string[], ms: number): Promise<{ kode: number; ut: string; feil: string }> {
  return new Promise((resolve) => {
    let ut = '';
    let feil = '';
    let p;
    try {
      p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) {
      resolve({ kode: -1, ut: '', feil: String(e) });
      return;
    }
    const t = setTimeout(() => p.kill('SIGKILL'), ms);
    p.stdout.on('data', (c: Buffer) => { if (ut.length < 4000) ut += c.toString(); });
    p.stderr.on('data', (c: Buffer) => { if (feil.length < 4000) feil += c.toString(); });
    p.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(t);
      resolve({ kode: e.code === 'ENOENT' ? -1 : -2, ut, feil: String(e) });
    });
    p.on('close', (kode) => {
      clearTimeout(t);
      resolve({ kode: kode ?? -2, ut, feil });
    });
  });
}

export class Skanner {
  private økter = new Map<string, Okt>();
  private kø: Promise<unknown> = Promise.resolve();
  private status: { når: number; ok: boolean } | null = null;

  constructor(private app: App) {}

  get dir() {
    return join(this.app.ctx.store.skjoldDir, 'skann');
  }

  oppsett(uid: string): SkannOppsett {
    return this.app.ctx.db.getSetting<SkannOppsett>(INNSTILLING(uid)) ?? standardOppsett();
  }

  lagre(uid: string, o: SkannOppsett) {
    this.app.ctx.db.setSetting(INNSTILLING(uid), o);
  }

  /** Finnes Tesseract? Sjekkes med `tesseract --version`, og huskes i ti minutter. */
  async ocrTilgjengelig(): Promise<boolean> {
    if (this.status && Date.now() - this.status.når < 600_000) return this.status.ok;
    const r = await kjør(this.app.ctx.config.skann.tesseract, ['--version'], 10_000);
    this.status = { når: Date.now(), ok: r.kode === 0 };
    return this.status.ok;
  }

  async rydd() {
    const nå = Date.now();
    for (const o of this.økter.values()) {
      if (nå - o.laget > LEVETID) {
        this.økter.delete(o.id);
        await rm(join(this.dir, o.id), { recursive: true, force: true });
      }
    }
  }

  /** Rester etter en omstart (øktene ligger bare i minnet). */
  async ryddAlt() {
    for (const d of await readdir(this.dir).catch(() => [] as string[])) if (!this.økter.has(d)) await rm(join(this.dir, d), { recursive: true, force: true });
  }

  ny(uid: string): Okt {
    const o: Okt = { id: randomUUID(), userId: uid, laget: Date.now(), sider: new Set() };
    this.økter.set(o.id, o);
    return o;
  }

  hent(id: string, uid: string): Okt {
    const o = this.økter.get(id);
    if (!o || o.userId !== uid || Date.now() - o.laget > LEVETID) throw new HttpError(404, 'Skanningen finnes ikke (eller er utløpt). Start på nytt.');
    return o;
  }

  async avbryt(o: Okt) {
    this.økter.delete(o.id);
    await rm(join(this.dir, o.id), { recursive: true, force: true });
  }

  /** Én om gangen: tekstgjenkjenning bruker mye prosessor. */
  private alene<T>(fn: () => Promise<T>): Promise<T> {
    const neste = this.kø.catch(() => undefined).then(fn);
    this.kø = neste.catch(() => undefined);
    return neste;
  }

  /**
   * Lager PDF-en: sidene rettes opp (EXIF), skaleres ned og får jevnere kontrast. Så Tesseract (PDF med tekstlag +
   * ren tekst), ellers en PDF med bare bildene.
   */
  async lagPdf(o: Okt, opts: { forbedre: boolean; tittel: string }): Promise<{ pdf: Buffer; tekst: string; ocr: OcrStatus }> {
    const mappe = join(this.dir, o.id);
    const nr = [...o.sider].sort((a, b) => a - b);
    if (!nr.length) throw new HttpError(400, 'Ta bilde av minst én side');
    const sider: Side[] = [];
    const filer: string[] = [];
    for (const n of nr) {
      let bilde = sharp(join(mappe, `${n}.side`), { failOn: 'none' }).rotate().resize({ width: 2480, height: 2480, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' });
      if (opts.forbedre) bilde = bilde.normalise();
      const { data, info } = await bilde.toColourspace('srgb').jpeg({ quality: 82 }).toBuffer({ resolveWithObject: true });
      const fil = join(mappe, `${String(n).padStart(3, '0')}.jpg`);
      await writeFile(fil, data);
      filer.push(fil);
      sider.push({ jpeg: data, bredde: info.width, høyde: info.height });
    }
    const egen = () => pdfFraBilder(sider, opts.tittel);
    return this.alene(async () => {
      const { tesseract, språk } = this.app.ctx.config.skann;
      const liste = join(mappe, 'sider.txt');
      await writeFile(liste, filer.join('\n') + '\n');
      const ut = join(mappe, 'resultat');
      const r = await kjør(tesseract, [liste, ut, '-l', språk, 'pdf', 'txt'], 60_000 + 60_000 * filer.length);
      if (r.kode === -1) {
        this.status = { når: Date.now(), ok: false };
        return { pdf: egen(), tekst: '', ocr: 'mangler' as const };
      }
      const pdf = await readFile(`${ut}.pdf`).catch(() => null);
      const tekst = await readFile(`${ut}.txt`, 'utf8').catch(() => '');
      if (r.kode !== 0 || !pdf || pdf.subarray(0, 5).toString() !== '%PDF-') {
        this.app.ctx.log.warn(`Tekstgjenkjenning feilet (${r.kode}): ${r.feil.slice(0, 300)}`);
        void this.app.cloud.puls.varsel({
          nivå: 'advarsel',
          tittel: 'Tekstgjenkjenningen feilet',
          tekst: 'Skjold Drive: en skannet PDF ble lagret uten søkbar tekst. Sjekk Tesseract på serveren.',
          lenke: this.app.cloud.lenke('/'),
          nokkel: 'skann:ocr',
        });
        return { pdf: egen(), tekst: '', ocr: 'feilet' as const };
      }
      return { pdf, tekst, ocr: 'ok' as const };
    });
  }
}

export function skannRoutes(f: FastifyInstance, app: App) {
  const { store, config } = app.ctx;
  const skanner = new Skanner(app);
  void mkdir(skanner.dir, { recursive: true }).then(() => skanner.ryddAlt()).catch(() => undefined);

  const svar = async (o: SkannOppsett) => ({
    ...o,
    ocr: { tilgjengelig: await skanner.ocrTilgjengelig(), sprak: config.skann.språk },
    standard: standardOppsett(),
  });

  f.get('/api/skann/regler', async (req) => {
    const u = requireUser(req);
    return svar(skanner.oppsett(u.id));
  });

  f.put('/api/skann/regler', async (req) => {
    const u = requireUser(req);
    const o = sjekkOppsett(req.body);
    skanner.lagre(u.id, o);
    return svar(o);
  });

  f.post('/api/skann', async (req) => {
    const u = requireUser(req);
    await skanner.rydd();
    const o = skanner.ny(u.id);
    await mkdir(join(skanner.dir, o.id), { recursive: true });
    return { id: o.id, maks_sider: config.skann.maksSider, maks_byte: config.skann.maksByte };
  });

  f.delete('/api/skann/:id', async (req) => {
    const u = requireUser(req);
    await skanner.avbryt(skanner.hent((req.params as { id: string }).id, u.id));
    return { ok: true };
  });

  void f.register(async (s) => {
    rawBody(s);
    s.put('/api/skann/:id/sider/:nr', async (req) => {
      const u = requireUser(req);
      const p = req.params as { id: string; nr: string };
      const o = skanner.hent(p.id, u.id);
      const nr = Number(p.nr);
      if (!Number.isInteger(nr) || nr < 1 || nr > config.skann.maksSider) throw new HttpError(400, `Sidenummeret må være mellom 1 og ${config.skann.maksSider}`);
      if (!o.sider.has(nr) && o.sider.size >= config.skann.maksSider) throw new HttpError(400, `Høyst ${config.skann.maksSider} sider`);
      const got = await receive(store, req.body as Readable, config.skann.maksByte);
      const mål = join(skanner.dir, o.id, `${nr}.side`);
      try {
        // Sjekk at det er et bilde sharp kan lese, før det tas vare på.
        const meta = await sharp(got.tmp).metadata().catch(() => null);
        if (!meta?.width || !meta.height) throw new HttpError(415, 'Siden er ikke et bilde serveren kan lese (bruk JPEG eller PNG)');
        await writeFile(mål, await readFile(got.tmp));
      } finally {
        await rm(got.tmp, { force: true });
      }
      o.sider.add(nr);
      return { sider: o.sider.size };
    });
  });

  f.post('/api/skann/:id/ferdig', async (req) => {
    const u = requireUser(req);
    const o = skanner.hent((req.params as { id: string }).id, u.id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const tittel = str(b.tittel)?.trim() || null;
    const { pdf, tekst, ocr } = await skanner.lagPdf(o, { forbedre: b.forbedre !== false, tittel: tittel ?? 'Skannet dokument' });
    const oppsett = skanner.oppsett(u.id);
    const regel = tekst ? velgRegel(tekst, oppsett.regler) : null;
    const dato = tekst ? finnDato(tekst) : null;
    const avsender = tekst ? finnAvsender(tekst) : null;
    const valgt = str(b.mappe)?.trim();
    const mappe = valgt ? normPath(valgt) : regel?.mappe ?? oppsett.standard_mappe;
    const navn = lagFilnavn({ dato, type: regel?.navn ?? null, avsender, tittel });
    // Gjennom resolveTarget: en regel kan peke inn i en bolig-mappe (/Bolig/<navn>/…) som eies av en annen.
    const mål = resolveTarget(store, u, { path: joinPath(mappe, navn) });
    await store.ensureFolder(mål.ownerId, parentPath(mål.path));
    const dir = parentPath(mål.path);
    const fil = freeName(baseName(mål.path), (n) => Boolean(store.byPath(mål.ownerId, joinPath(dir, n))));
    const tmp = store.tmpFile();
    await writeFile(tmp, pdf);
    const row = await store.commit(mål.ownerId, joinPath(dir, fil), tmp, {
      size: pdf.length,
      etag: createHash('sha256').update(pdf).digest('hex'),
      ifNoneMatch: '*',
      device: 'Skanner',
    });
    await skanner.avbryt(o);
    return {
      fil: store.entry(row, u.id),
      mappe,
      regel: regel ? { id: regel.id, navn: regel.navn } : null,
      type: regel?.navn ?? null,
      dato,
      avsender,
      ocr,
      sider: o.sider.size,
      tekst: tekst.replace(/\s+/g, ' ').trim().slice(0, 400),
    };
  });
}
