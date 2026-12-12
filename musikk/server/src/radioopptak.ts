/**
 * Opptak av sanger fra radiokanaler (bare til privat bruk).
 *
 * Strømmen leses med ICY-metadata. Hver gang StreamTitle bytter, avsluttes én sang og en ny begynner.
 * Sangen lagres i formatet kanalen sender (MP3 eller AAC), uten omkoding, i KLANG_OPPTAK_DIR:
 *   <Kategori>/<Artist>/<Artist> - <Tittel>.<ext>   (kategori «Artist» gir bare <Artist>/…)
 * Biter som er for korte (< 60 s), for lange, uten artist, eller som ser ut som reklame, nyheter eller
 * jingler (tom tittel, kanalnavnet o.l.) hoppes over. Den første sangen (startet midt i) og den siste
 * (avbrutt) lagres aldri. Sanger som finnes fra før (samme artist og tittel) lagres ikke på nytt.
 * MP3 får ID3-tagger (artist, tittel, album = kanalnavnet, sjanger). AAC lagres uten tagger.
 */
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db, UserRow } from './db.js';
import { endelseFra, tryggStromApner, id3v2, trygtNavn, type StromApner } from './mediefiler.js';
import { delArtistTittel, IcyLeser, renKanal, type RadioKanal } from './radio.js';
import { HttpError } from './types.js';

export type Kategori = { type: 'artist' } | { type: 'sjanger' } | { type: 'egen'; navn: string };

export const MIN_SEK = 60;
export const MAKS_SEK = 15 * 60;

const REKLAME = /\b(reklame|annonse|nyhet(?:er|ene)?|news|jingle|advert(?:isement)?|commercial|sponsor\w*|trafikk|traffic|v[æa]rmelding|weather|promo|station id|podcast)\b/i;
const LENKE = /(https?:\/\/|www\.|\.(?:no|com|fm|net|org)\b)/i;
const UKJENT = /^(unknown|ukjent|n\/a|-+|\?+)$/i;

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();

/** Er biten en sang vi vil lagre? Gir artist og tittel, eller hvorfor den hoppes over. */
export function vurderSang(raw: string, sekunder: number, kanalnavn: string):
  { ok: true; artist: string; tittel: string } | { ok: false; grunn: string } {
  const t = raw.trim();
  if (!t) return { ok: false, grunn: 'tom tittel' };
  if (sekunder < MIN_SEK) return { ok: false, grunn: 'for kort' };
  if (sekunder > MAKS_SEK) return { ok: false, grunn: 'for lang' };
  const k = norm(kanalnavn);
  const n = norm(t);
  if (k.length >= 2 && (n === k || n.includes(k) || (n.length >= 3 && k.includes(n)))) return { ok: false, grunn: 'kanalnavnet' };
  if (LENKE.test(t) || REKLAME.test(t)) return { ok: false, grunn: 'reklame, nyheter eller jingle' };
  const { artist, tittel } = delArtistTittel(t);
  if (!artist || !tittel) return { ok: false, grunn: 'mangler artist' };
  if (UKJENT.test(artist) || UKJENT.test(tittel)) return { ok: false, grunn: 'ukjent sang' };
  return { ok: true, artist, tittel };
}

/** Navnet på kategorimappa (null = rett i artistmappa). */
export function kategoriNavn(k: Kategori, kanal: Pick<RadioKanal, 'sjangre'>): string | null {
  if (k.type === 'artist') return null;
  if (k.type === 'egen') return trygtNavn(k.navn, 60, 'Radioopptak');
  const NORSK: Record<string, string> = { classical: 'Klassisk', news: 'Nyheter', dance: 'Dans', electronic: 'Elektronisk', oldies: 'Gamle slagere', 'top 40': 'Topp 40', hits: 'Hits' };
  const tag = kanal.sjangre.map((s) => s.trim().toLowerCase()).find((s) => s && !/^(norway|norge|norwegian|norsk|nrk|radio|fm|music|musikk)$/.test(s));
  if (!tag) return 'Radio';
  return trygtNavn(NORSK[tag] ?? tag.replace(/\b\p{L}/gu, (c) => c.toUpperCase()), 60, 'Radio');
}

/** <dir>/[<Kategori>/]<Artist>/<Artist> - <Tittel>.<ext> med trygge navn. */
export function opptakSti(dir: string, kategori: string | null, artist: string, tittel: string, ext: string): string {
  const a = trygtNavn(artist, 80, 'Ukjent artist');
  const fil = `${a} - ${trygtNavn(tittel, 120, 'Ukjent')}.${ext}`;
  return kategori ? join(dir, kategori, a, fil) : join(dir, a, fil);
}

export interface FerdigBit { raw: string; data: Buffer[]; bytes: number; sekunder: number }

/**
 * Deler strømmen opp ved hvert bytte av StreamTitle. Bare biter som både starter og slutter med et bytte
 * meldes som ferdige; den første (startet midt i) og den siste (avbrutt) kastes.
 */
export class SangDeler {
  private tittel: string | null = null;
  private fraBytte = false;
  private data: Buffer[] = [];
  private bytes = 0;
  private start = 0;
  private forLang = false;

  constructor(private o: { bytesPerSek?: number; naa?: () => number; ferdig: (b: FerdigBit) => void; kastet?: (raw: string, grunn: string) => void }) {}

  private sek() {
    return this.o.bytesPerSek ? this.bytes / this.o.bytesPerSek : ((this.o.naa ?? Date.now)() - this.start) / 1000;
  }

  lyd(b: Buffer) {
    if (this.tittel === null) return; // før første tittel vet vi ingenting
    this.bytes += b.length;
    if (this.forLang) return;
    this.data.push(b);
    if (this.sek() > MAKS_SEK) {
      // Ikke hold på mer enn en lang sang i minnet.
      this.forLang = true;
      this.data = [];
    }
  }

  nyTittel(t: string) {
    if (t === this.tittel) return;
    const forste = this.tittel === null;
    if (!forste) this.avslutt(true);
    this.tittel = t;
    this.fraBytte = !forste;
    this.data = [];
    this.bytes = 0;
    this.forLang = false;
    this.start = (this.o.naa ?? Date.now)();
  }

  /** Strømmen er slutt (eller stoppet): sangen som pågår er ikke hel. */
  stopp() {
    if (this.tittel !== null) this.avslutt(false);
    this.tittel = null;
    this.data = [];
  }

  private avslutt(hel: boolean) {
    const raw = this.tittel ?? '';
    if (!hel) return this.o.kastet?.(raw, 'ikke ferdig');
    if (!this.fraBytte) return this.o.kastet?.(raw, 'startet midt i');
    if (this.forLang) return this.o.kastet?.(raw, 'for lang');
    this.o.ferdig({ raw, data: this.data, bytes: this.bytes, sekunder: this.sek() });
  }
}

/** Er klokkeslettet innenfor vinduet (f.eks. 20:00–22:00, også over midnatt)? `dager`: 1 = mandag … 7 = søndag, tom = hver dag. */
export function iVindu(fra: string, til: string, dager: number[], d: Date): boolean {
  const min = (s: string) => { const [h, m] = s.split(':').map(Number); return (h ?? 0) * 60 + (m ?? 0); };
  const n = d.getHours() * 60 + d.getMinutes();
  const a = min(fra);
  const b = min(til);
  const dag = ((d.getDay() + 6) % 7) + 1;
  const igar = ((dag + 5) % 7) + 1;
  if (a === b) return false;
  if (a < b) return n >= a && n < b && (!dager.length || dager.includes(dag));
  // Over midnatt: kvelden hører til dagen det startet.
  return (n >= a && (!dager.length || dager.includes(dag))) || (n < b && (!dager.length || dager.includes(igar)));
}

export interface Pagaende {
  id: string;
  kanal: RadioKanal;
  kategori: Kategori;
  startet: string;
  planId?: number;
  /** Det kanalen spiller nå. */
  naa: string | null;
  sanger: number;
  hoppet: number;
  sisteSang?: string;
  sisteHopp?: string;
  feil: string | null;
  aktiv: boolean;
}

export interface OpptakSang { id: number; kategori: string | null; artist: string; tittel: string; kanal: string; fil: string; bytes: number; sekunder: number; lagret: string }
export interface OpptakPlan { id: number; kanal: RadioKanal; kategori: Kategori; fra: string; til: string; dager: number[] }

class Stopp extends Error {}

export interface OpptakOpts {
  db: Db;
  dir?: string;
  apne?: StromApner;
  /** Be biblioteket (Navidrome) skanne på nytt. Kalles høyst hvert andre minutt. */
  rescan?: () => void;
  log?: (m: string) => void;
  vent?: (ms: number) => Promise<void>;
}

export class RadioOpptak {
  readonly dir?: string;
  private kjorer = new Map<string, Pagaende & { lukk?: () => void; ferdig?: Promise<void> }>();
  private rescanTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private o: OpptakOpts) {
    this.dir = o.dir;
    o.db.sql.exec(`
      CREATE TABLE IF NOT EXISTS radio_opptak_sanger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kategori TEXT,
        artist TEXT NOT NULL,
        tittel TEXT NOT NULL,
        nokkel TEXT NOT NULL UNIQUE,
        kanal TEXT NOT NULL,
        fil TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        sekunder INTEGER NOT NULL,
        lagret TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS radio_opptak_plan (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kanal TEXT NOT NULL,
        kategori TEXT NOT NULL,
        fra TEXT NOT NULL,
        til TEXT NOT NULL,
        dager TEXT NOT NULL DEFAULT ''
      );
    `);
  }

  get configured() {
    return Boolean(this.dir);
  }

  pagaende(): Pagaende[] {
    return [...this.kjorer.values()].map(({ lukk: _l, ferdig: _f, ...p }) => p);
  }

  sanger(): OpptakSang[] {
    return this.o.db.sql.prepare('SELECT id, kategori, artist, tittel, kanal, fil, bytes, sekunder, lagret FROM radio_opptak_sanger ORDER BY lagret DESC').all() as unknown as OpptakSang[];
  }

  /** Kategorien du sist valgte for hver kanal. */
  kanalKategorier(): Record<string, Kategori> {
    try {
      return JSON.parse(this.o.db.getSetting('radioOpptakKategorier') || '{}');
    } catch {
      return {};
    }
  }

  slettSang(id: number): boolean {
    const r = this.o.db.sql.prepare('SELECT fil FROM radio_opptak_sanger WHERE id = ?').get(id) as { fil: string } | undefined;
    if (!r) return false;
    if (this.dir) rmSync(join(this.dir, r.fil), { force: true });
    this.o.db.sql.prepare('DELETE FROM radio_opptak_sanger WHERE id = ?').run(id);
    return true;
  }

  start(kanal: RadioKanal, kategori: Kategori, planId?: number): Pagaende {
    if (!this.dir) throw new HttpError(400, 'Opptak er av. Sett KLANG_OPPTAK_DIR (f.eks. /media/musikk/Radioopptak).');
    if (kanal.hls) throw new HttpError(400, 'Kanalen sender HLS uten sangtitler, så den kan ikke tas opp sang for sang.');
    const fins = [...this.kjorer.values()].find((p) => p.aktiv && p.kanal.url === kanal.url);
    if (fins) return this.pagaende().find((p) => p.id === fins.id)!;
    const p: Pagaende & { lukk?: () => void; ferdig?: Promise<void> } = {
      id: randomBytes(6).toString('hex'), kanal, kategori, startet: new Date().toISOString(), planId,
      naa: null, sanger: 0, hoppet: 0, feil: null, aktiv: true,
    };
    this.kjorer.set(p.id, p);
    const valgt = this.kanalKategorier();
    valgt[kanal.id] = kategori;
    this.o.db.setSetting('radioOpptakKategorier', JSON.stringify(valgt));
    p.ferdig = this.kjor(p).finally(() => { p.aktiv = false; });
    return this.pagaende().find((x) => x.id === p.id)!;
  }

  async stopp(id: string): Promise<boolean> {
    const p = this.kjorer.get(id);
    if (!p) return false;
    p.aktiv = false;
    p.lukk?.();
    await p.ferdig?.catch(() => undefined);
    this.kjorer.delete(id);
    return true;
  }

  async stoppAlle() {
    await Promise.all([...this.kjorer.keys()].map((id) => this.stopp(id)));
  }

  private async kjor(p: Pagaende & { lukk?: () => void }) {
    const apne = this.o.apne ?? tryggStromApner();
    const vent = this.o.vent ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    let forsok = 0;
    const lagringer: Promise<void>[] = [];
    while (p.aktiv) {
      try {
        const s = await apne(p.kanal.url, { 'Icy-MetaData': '1' });
        p.lukk = () => s.close();
        if (!p.aktiv) { s.close(); break; }
        if (s.status >= 400) { s.close(); throw new Error(`Kanalen svarte ${s.status}`); }
        const metaint = Number(s.headers['icy-metaint']);
        if (!metaint) { s.close(); throw new Stopp('Kanalen sender ikke sangtitler (ICY), så den kan ikke tas opp sang for sang.'); }
        const ext = endelseFra(s.headers['content-type'], undefined, /aac/i.test(p.kanal.kodek ?? '') ? 'aac' : 'mp3');
        if (ext !== 'mp3' && ext !== 'aac') { s.close(); throw new Stopp('Bare MP3- og AAC-kanaler kan tas opp.'); }
        const bps = Number(s.headers['icy-br']) * 125 || undefined;
        const deler = new SangDeler({
          bytesPerSek: bps,
          ferdig: (b) => { lagringer.push(this.lagre(p, b, ext).catch((e: Error) => { p.feil = `Fikk ikke lagret: ${e.message}`; })); },
          kastet: (raw, grunn) => { if (raw) { p.hoppet++; p.sisteHopp = `${raw} (${grunn})`; } },
        });
        const leser = new IcyLeser(metaint, (b) => deler.lyd(b), (t) => { p.naa = t || null; deler.nyTittel(t); });
        let lest = 0;
        try {
          for await (const c of s.body) {
            if (!p.aktiv) break;
            lest += c.length;
            // Strømmen har gått en stund: tell nye forsøk fra null igjen.
            if (lest > 2_000_000) { forsok = 0; p.feil = null; }
            leser.push(c);
          }
        } finally {
          deler.stopp();
          s.close();
        }
      } catch (err) {
        if (err instanceof Stopp) { p.feil = err.message; break; }
        if (!p.aktiv) break;
        p.feil = `Mistet kontakten: ${(err as Error).message}`;
      }
      if (!p.aktiv) break;
      // Strømmen falt ut: prøv igjen litt senere (opptil fem ganger på rad).
      if (++forsok > 5) { p.feil = 'Mistet kontakten med kanalen. Opptaket er stoppet.'; break; }
      await vent(5000 * forsok);
    }
    // Sanger som skrives til disk akkurat nå.
    await Promise.allSettled(lagringer);
  }

  private async lagre(p: Pagaende, b: FerdigBit, ext: string) {
    const v = vurderSang(b.raw, b.sekunder, p.kanal.navn);
    if (!v.ok) {
      p.hoppet++;
      p.sisteHopp = `${b.raw || '(uten tittel)'} (${v.grunn})`;
      return;
    }
    const nokkel = `${norm(v.artist)}|${norm(v.tittel)}`;
    const kategori = kategoriNavn(p.kategori, p.kanal);
    const sti = opptakSti(this.dir!, kategori, v.artist, v.tittel, ext);
    const harFra = this.o.db.sql.prepare('SELECT 1 FROM radio_opptak_sanger WHERE nokkel = ?').get(nokkel);
    if (harFra || existsSync(sti)) {
      p.hoppet++;
      p.sisteHopp = `${v.artist} – ${v.tittel} (finnes fra før)`;
      return;
    }
    // Reserver plassen før skrivingen, så samme sang ikke lagres to ganger.
    const r = this.o.db.sql.prepare('INSERT INTO radio_opptak_sanger(kategori, artist, tittel, nokkel, kanal, fil, bytes, sekunder, lagret) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(kategori, v.artist, v.tittel, nokkel, p.kanal.navn, relative(this.dir!, sti), b.bytes, Math.round(b.sekunder), new Date().toISOString());
    const tmp = join(dirname(sti), `.${randomBytes(6).toString('hex')}.del`);
    try {
      mkdirSync(dirname(sti), { recursive: true });
      const tagg = ext === 'mp3' ? [id3v2({ artist: v.artist, tittel: v.tittel, album: p.kanal.navn, sjanger: kategoriNavn({ type: 'sjanger' }, p.kanal) ?? undefined })] : [];
      await writeFile(tmp, Buffer.concat([...tagg, ...b.data]));
      renameSync(tmp, sti);
    } catch (err) {
      rmSync(tmp, { force: true });
      this.o.db.sql.prepare('DELETE FROM radio_opptak_sanger WHERE id = ?').run(r.lastInsertRowid);
      throw err;
    }
    p.sanger++;
    p.sisteSang = `${v.artist} – ${v.tittel}`;
    this.planleggSkann();
  }

  private planleggSkann() {
    if (!this.o.rescan || this.rescanTimer) return;
    this.rescanTimer = setTimeout(() => {
      this.rescanTimer = null;
      try { this.o.rescan?.(); } catch { /* biblioteket finner dem neste gang */ }
    }, 2 * 60_000);
    this.rescanTimer.unref?.();
  }

  // ---------- planlagte opptak ----------

  planer(): OpptakPlan[] {
    return (this.o.db.sql.prepare('SELECT id, kanal, kategori, fra, til, dager FROM radio_opptak_plan ORDER BY fra').all() as Record<string, any>[]).map((r) => ({
      id: Number(r.id), kanal: JSON.parse(r.kanal), kategori: JSON.parse(r.kategori), fra: r.fra, til: r.til,
      dager: String(r.dager || '').split(',').filter(Boolean).map(Number),
    }));
  }

  leggTilPlan(p: Omit<OpptakPlan, 'id'>): OpptakPlan {
    const klokke = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!klokke.test(p.fra) || !klokke.test(p.til) || p.fra === p.til) throw new HttpError(400, 'Fra og til må være klokkeslett som 20:00 og 22:00');
    const dager = p.dager.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
    const r = this.o.db.sql.prepare('INSERT INTO radio_opptak_plan(kanal, kategori, fra, til, dager) VALUES(?, ?, ?, ?, ?)')
      .run(JSON.stringify(p.kanal), JSON.stringify(p.kategori), p.fra, p.til, dager.join(','));
    return this.planer().find((x) => x.id === Number(r.lastInsertRowid))!;
  }

  async slettPlan(id: number): Promise<boolean> {
    const n = Number(this.o.db.sql.prepare('DELETE FROM radio_opptak_plan WHERE id = ?').run(id).changes);
    for (const p of this.pagaende()) if (p.planId === id) await this.stopp(p.id);
    return n > 0;
  }

  /** Start og stopp planlagte opptak (kalles hvert halve minutt). */
  async tikk(naa = new Date()) {
    if (!this.dir) return;
    const planer = this.planer();
    for (const plan of planer) {
      const kjorer = this.pagaende().find((p) => p.planId === plan.id && p.aktiv);
      const inne = iVindu(plan.fra, plan.til, plan.dager, naa);
      if (inne && !kjorer) {
        try { this.start(plan.kanal, plan.kategori, plan.id); } catch (e) { this.o.log?.(`Planlagt opptak: ${(e as Error).message}`); }
      } else if (!inne && kjorer) {
        await this.stopp(kjorer.id);
      }
    }
    // Planen er slettet mens opptaket gikk.
    for (const p of this.pagaende()) if (p.planId && !planer.some((x) => x.id === p.planId)) await this.stopp(p.id);
  }
}

// ---------- ruter ----------

const renKategori = (k: unknown): Kategori => {
  const o = (k ?? {}) as { type?: string; navn?: string };
  if (o.type === 'sjanger') return { type: 'sjanger' };
  if (o.type === 'egen' && o.navn?.trim()) return { type: 'egen', navn: o.navn.trim().slice(0, 60) };
  return { type: 'artist' };
};

export function registerRadioOpptak(app: FastifyInstance, ctx: { opptak: RadioOpptak; me: (req: FastifyRequest) => UserRow; requireAdmin: (req: FastifyRequest) => void }) {
  const { opptak, requireAdmin } = ctx;

  app.get('/api/radio/opptak', async () => {
    const sanger = opptak.sanger();
    return {
      configured: opptak.configured,
      dir: opptak.dir ?? null,
      pagaende: opptak.pagaende(),
      sanger,
      planer: opptak.planer(),
      kategorier: [...new Set(sanger.map((s) => s.kategori).filter((k): k is string => Boolean(k)))].sort(),
      kanalKategorier: opptak.kanalKategorier(),
    };
  });

  app.post('/api/radio/opptak', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { kanal?: unknown; kategori?: unknown };
    return { opptak: opptak.start(renKanal(b.kanal), renKategori(b.kategori)) };
  });

  app.delete('/api/radio/opptak/:id', async (req) => {
    requireAdmin(req);
    if (!(await opptak.stopp((req.params as { id: string }).id))) throw new HttpError(404, 'Fant ikke opptaket');
    return { ok: true };
  });

  app.delete('/api/radio/opptak/sanger/:id', async (req) => {
    requireAdmin(req);
    if (!opptak.slettSang(Number((req.params as { id: string }).id))) throw new HttpError(404, 'Fant ikke sangen');
    return { ok: true };
  });

  app.post('/api/radio/opptak/planer', async (req) => {
    requireAdmin(req);
    if (!opptak.configured) throw new HttpError(400, 'Opptak er av. Sett KLANG_OPPTAK_DIR.');
    const b = (req.body ?? {}) as { kanal?: unknown; kategori?: unknown; fra?: string; til?: string; dager?: number[] };
    const plan = opptak.leggTilPlan({ kanal: renKanal(b.kanal), kategori: renKategori(b.kategori), fra: String(b.fra ?? ''), til: String(b.til ?? ''), dager: Array.isArray(b.dager) ? b.dager.map(Number) : [] });
    void opptak.tikk();
    return { plan };
  });

  app.delete('/api/radio/opptak/planer/:id', async (req) => {
    requireAdmin(req);
    if (!(await opptak.slettPlan(Number((req.params as { id: string }).id)))) throw new HttpError(404, 'Fant ikke planen');
    return { ok: true };
  });
}
