// Skjold Drive Lager: filoperasjonene på disken. Alt skjer inne i én rotmappe (DISK_MAPPE, standard /disk).
// Stiene kommer fra Drive og er relative til roten («/Bilder/ferie.jpg»). Ingen sti kan komme ut av roten:
// «..» avvises, og symbolske lenker som peker ut av roten, følges ikke.

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, rm, stat, statfs, utimes } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

/** Feil med HTTP-status som Drive sender videre til brukeren. */
export class LagerFeil extends Error {
  constructor(status, melding, ekstra) {
    super(melding);
    this.status = status;
    this.ekstra = ekstra;
  }
}

/** Mapper og filer Lager selv bruker. Vises aldri i Drive. */
export const PAPIRKURV = '.skjold-papirkurv';
const DEL = '.skjold-del-';
export const skjult = (navn) =>
  navn.startsWith('.skjold-') || navn === '.DS_Store' || navn.startsWith('._') || navn === 'Thumbs.db' || navn === 'desktop.ini' || navn === '.zfs';

/** «/a//b/» → ['a', 'b']. Kaster ved «..», tomme navn med kontrolltegn og stier inn i Lagers egne mapper. */
export function deler(sti) {
  if (typeof sti !== 'string') throw new LagerFeil(400, 'Stien mangler');
  const d = sti.split('/').filter((s) => s !== '' && s !== '.');
  for (const n of d) {
    if (n === '..' || n.includes('\\') || n.includes('\0') || n.length > 255) throw new LagerFeil(400, `Ugyldig navn: «${n}»`);
    if (n.startsWith('.skjold-')) throw new LagerFeil(403, 'Den mappa er Lagers egen');
  }
  return d.map((n) => n.normalize('NFC'));
}

const normSti = (d) => '/' + d.join('/');

/** Grov ETag: størrelse og endringstid. Rask (leser ikke filen), og endres når filen endres. */
export const etagFor = (st) => createHash('sha1').update(`${st.size}:${Math.round(st.mtimeMs)}:${st.ino}`).digest('hex').slice(0, 20);

export class Lager {
  /** @param {{rot: string, lesebeskyttet?: boolean, papirkurvDager?: number}} o */
  constructor(o) {
    this.rot = o.rot;
    this.lesebeskyttet = Boolean(o.lesebeskyttet);
    this.papirkurvDager = o.papirkurvDager ?? 30;
    this.ekteRot = null;
  }

  async init() {
    this.ekteRot = await realpath(this.rot).catch(() => {
      throw new Error(`Finner ikke mappa ${this.rot}. Velg datasettet som vertssti og monter det på ${this.rot}.`);
    });
    const st = await stat(this.ekteRot);
    if (!st.isDirectory()) throw new Error(`${this.rot} er ikke en mappe`);
  }

  /** Absolutt sti for en relativ sti. Sjekker at alt som finnes langs veien, ligger inne i roten. */
  async abs(sti, { finnes = true } = {}) {
    const d = deler(sti);
    const full = join(this.ekteRot, ...d);
    // Den lengste delen som finnes, må ligge inne i roten (fanger symbolske lenker ut av roten).
    let sjekk = full;
    for (;;) {
      const ekte = await realpath(sjekk).catch(() => null);
      if (ekte) {
        if (ekte !== this.ekteRot && !ekte.startsWith(this.ekteRot + sep)) throw new LagerFeil(403, 'Stien peker ut av disken');
        break;
      }
      if (finnes && sjekk === full) throw new LagerFeil(404, `Finnes ikke: ${normSti(d)}`);
      const opp = dirname(sjekk);
      if (opp === sjekk) break;
      sjekk = opp;
    }
    return { full, d, sti: normSti(d) };
  }

  skriv() {
    if (this.lesebeskyttet) throw new LagerFeil(403, 'Disken er skrivebeskyttet');
  }

  oppføring(sti, navn, st) {
    const mappe = st.isDirectory();
    return { name: navn, path: sti, type: mappe ? 'folder' : 'file', size: mappe ? 0 : st.size, mtime: Math.round(st.mtimeMs), etag: etagFor(st) };
  }

  async stat(sti) {
    const { full, d } = await this.abs(sti);
    const st = await stat(full);
    return this.oppføring(normSti(d), d.at(-1) ?? '', st);
  }

  async list(sti) {
    const { full, d } = await this.abs(sti);
    const st = await stat(full);
    if (!st.isDirectory()) throw new LagerFeil(400, 'Dette er en fil, ikke en mappe');
    const navn = await readdir(full);
    const ut = [];
    for (const n of navn) {
      if (skjult(n)) continue;
      const p = join(full, n);
      const l = await lstat(p).catch(() => null);
      if (!l) continue;
      let s = l;
      if (l.isSymbolicLink()) {
        // Følg bare lenker som peker inn i disken.
        const ekte = await realpath(p).catch(() => null);
        if (!ekte || (ekte !== this.ekteRot && !ekte.startsWith(this.ekteRot + sep))) continue;
        s = await stat(p).catch(() => null);
        if (!s) continue;
      }
      if (!s.isDirectory() && !s.isFile()) continue;
      ut.push(this.oppføring(normSti([...d, n]), n, s));
    }
    return { folder: this.oppføring(normSti(d), d.at(-1) ?? '', st), entries: ut };
  }

  /** Strøm med en del av filen. */
  async les(sti, offset = 0, lengde) {
    const { full } = await this.abs(sti);
    const st = await stat(full);
    if (!st.isFile()) throw new LagerFeil(400, 'Dette er en mappe');
    const start = Math.max(0, Number(offset) || 0);
    if (start >= st.size) return { size: st.size, stream: null, lengde: 0 };
    const slutt = lengde ? Math.min(st.size, start + Number(lengde)) - 1 : st.size - 1;
    return { size: st.size, lengde: slutt - start + 1, stream: createReadStream(full, { start, end: slutt }) };
  }

  /**
   * Skriv (en del av) en fil. Uten `total` er hele filen i denne forespørselen. Med `total` kan filen sendes i
   * biter: biten legges i en midlertidig fil ved `offset`, og filen flyttes på plass når alt er kommet.
   */
  async skrivFil(sti, kropp, { offset = 0, total, mtime, conflict } = {}) {
    this.skriv();
    let { full, d } = await this.abs(sti, { finnes: false });
    if (!d.length) throw new LagerFeil(400, 'Kan ikke skrive til roten');
    const mappe = dirname(full);
    const ms = await stat(mappe).catch(() => null);
    if (!ms?.isDirectory()) throw new LagerFeil(404, 'Mappa finnes ikke');
    const tmp = join(mappe, `${DEL}${createHash('sha1').update(d.at(-1)).digest('hex').slice(0, 16)}`);
    const off = Math.max(0, Number(offset) || 0);
    const har = (await stat(tmp).catch(() => null))?.size ?? 0;
    if (off > 0 && har !== off) throw new LagerFeil(409, 'Feil posisjon i opplastingen', { offset: har });
    const fh = await open(tmp, off === 0 ? 'w' : 'r+');
    // Strømmen lukker filen selv når den er ferdig (eller feiler).
    await pipeline(kropp, fh.createWriteStream({ start: off }));
    const nå = (await stat(tmp)).size;
    const tot = total === undefined || total === null || total === '' ? nå : Number(total);
    if (nå > tot) {
      await rm(tmp, { force: true });
      throw new LagerFeil(400, 'Mer data enn filstørrelsen');
    }
    if (nå < tot) return { offset: nå, size: tot, done: false };
    if (conflict === 'rename' && (await stat(full).catch(() => null))) {
      const nytt = await this.ledigNavn(mappe, d.at(-1));
      d = [...d.slice(0, -1), nytt];
      full = join(mappe, nytt);
    }
    await rename(tmp, full);
    const m = Number(mtime);
    if (Number.isFinite(m) && m > 0) await utimes(full, new Date(), new Date(m)).catch(() => undefined);
    const st = await stat(full);
    return { done: true, entry: this.oppføring(normSti(d), d.at(-1), st) };
  }

  async ledigNavn(mappe, navn) {
    const i = navn.lastIndexOf('.');
    const [stamme, ending] = i > 0 ? [navn.slice(0, i), navn.slice(i)] : [navn, ''];
    for (let n = 2; n < 10_000; n++) {
      const forslag = `${stamme} (${n})${ending}`;
      if (!(await stat(join(mappe, forslag)).catch(() => null))) return forslag;
    }
    throw new LagerFeil(409, 'Fant ikke et ledig navn');
  }

  async mkdir(sti) {
    this.skriv();
    const { full, d } = await this.abs(sti, { finnes: false });
    if (await stat(full).catch(() => null)) throw new LagerFeil(409, 'Navnet er tatt');
    await mkdir(full, { recursive: true });
    return this.oppføring(normSti(d), d.at(-1) ?? '', await stat(full));
  }

  async move(fra, til, overwrite = false) {
    this.skriv();
    const a = await this.abs(fra);
    const b = await this.abs(til, { finnes: false });
    if (!a.d.length || !b.d.length) throw new LagerFeil(400, 'Dette kan ikke gjøres med roten');
    if (b.sti === a.sti) return this.stat(a.sti);
    if (b.sti.startsWith(a.sti + '/')) throw new LagerFeil(400, 'Kan ikke flytte en mappe inn i seg selv');
    const ms = await stat(dirname(b.full)).catch(() => null);
    if (!ms?.isDirectory()) throw new LagerFeil(404, 'Mappa finnes ikke');
    if (await stat(b.full).catch(() => null)) {
      if (!overwrite) throw new LagerFeil(409, 'Navnet er tatt');
      await this.slett(b.sti);
    }
    await rename(a.full, b.full);
    return this.oppføring(b.sti, b.d.at(-1), await stat(b.full));
  }

  /** «Slett» flytter til papirkurven på disken (.skjold-papirkurv), som tømmes etter 30 dager. */
  async slett(sti) {
    this.skriv();
    const { full, d } = await this.abs(sti);
    if (!d.length) throw new LagerFeil(400, 'Dette kan ikke gjøres med roten');
    const kurv = join(this.ekteRot, PAPIRKURV);
    await mkdir(kurv, { recursive: true });
    const stempel = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '');
    let mål = join(kurv, `${stempel}-${d.at(-1)}`);
    for (let n = 2; await stat(mål).catch(() => null); n++) mål = join(kurv, `${stempel}-${n}-${d.at(-1)}`);
    await rename(full, mål);
    return { ok: true };
  }

  /** Tøm det som har ligget i papirkurven lenger enn `papirkurvDager`. */
  async tømPapirkurv(nå = Date.now()) {
    const kurv = join(this.ekteRot, PAPIRKURV);
    const navn = await readdir(kurv).catch(() => []);
    let n = 0;
    for (const x of navn) {
      const st = await lstat(join(kurv, x)).catch(() => null);
      if (st && nå - st.ctimeMs > this.papirkurvDager * 86_400_000) {
        await rm(join(kurv, x), { recursive: true, force: true });
        n++;
      }
    }
    return n;
  }

  /** Søk etter navn under en mappe. Går gjennom treet, med grenser så det ikke tar for lang tid. */
  async søk(q, { sti = '/', grense = 200, maksBesøkt = 50_000, maksMs = 10_000 } = {}) {
    const ord = String(q ?? '').toLocaleLowerCase('nb').trim();
    if (!ord) return { entries: [], truncated: false };
    const start = await this.abs(sti);
    const t0 = Date.now();
    const treff = [];
    const kø = [start.d];
    let besøkt = 0;
    let avbrutt = false;
    while (kø.length) {
      if (treff.length >= grense || besøkt >= maksBesøkt || Date.now() - t0 > maksMs) {
        avbrutt = true;
        break;
      }
      const d = kø.shift();
      const navn = await readdir(join(this.ekteRot, ...d)).catch(() => []);
      for (const n of navn) {
        if (skjult(n)) continue;
        besøkt++;
        const p = join(this.ekteRot, ...d, n);
        const st = await lstat(p).catch(() => null);
        if (!st || st.isSymbolicLink()) continue;
        if (st.isDirectory()) kø.push([...d, n]);
        if (n.toLocaleLowerCase('nb').includes(ord) && (st.isDirectory() || st.isFile())) {
          treff.push(this.oppføring(normSti([...d, n]), n, st));
          if (treff.length >= grense) break;
        }
      }
    }
    return { entries: treff, truncated: avbrutt };
  }

  /**
   * Hele treet, i sider, for Skjold Backup. Sortert i fast rekkefølge (mappe før innholdet, navnene etter tegnkode),
   * så `etter` (siste sti fra forrige side) gir resten. Oppføringene er [sti, 'f'|'d', størrelse, endret (sekunder)],
   * med stier uten «/» først. Symbolske lenker tas ikke med.
   */
  async tre({ etter = '', grense = 20_000 } = {}) {
    const mål = etter ? deler(etter) : null;
    const ut = [];
    let full = false;
    // <0: p kommer før markøren, 0: samme, >0: etter.
    const sammenlign = (p) => {
      for (let i = 0; i < Math.min(p.length, mål.length); i++) if (p[i] !== mål[i]) return p[i] < mål[i] ? -1 : 1;
      return p.length - mål.length;
    };
    const gå = async (d) => {
      const navn = (await readdir(join(this.ekteRot, ...d)).catch(() => [])).filter((n) => !skjult(n)).sort();
      for (const n of navn) {
        if (full) return;
        const p = [...d, n];
        let vis = true;
        if (mål) {
          const c = sammenlign(p);
          // Før markøren: hopp over, men gå inn i mapper markøren ligger i (eller er).
          if (c <= 0) {
            const forfar = p.every((x, i) => mål[i] === x);
            if (!forfar) continue;
            vis = false;
          }
        }
        const st = await lstat(join(this.ekteRot, ...p)).catch(() => null);
        if (!st || (!st.isDirectory() && !st.isFile())) continue;
        if (vis) {
          ut.push([p.join('/'), st.isDirectory() ? 'd' : 'f', st.isDirectory() ? 0 : st.size, Math.floor(st.mtimeMs / 1000)]);
          if (ut.length >= grense) {
            full = true;
            return;
          }
        }
        if (st.isDirectory()) await gå(p);
      }
    };
    await gå([]);
    return { entries: ut, neste: full ? ut.at(-1)[0] : null };
  }

  /** Plassen på disken (datasettet). */
  async plass() {
    try {
      const s = await statfs(this.ekteRot);
      return { total_bytes: s.blocks * s.bsize, free_bytes: s.bavail * s.bsize };
    } catch {
      return { total_bytes: null, free_bytes: null };
    }
  }
}
