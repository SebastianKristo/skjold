/**
 * Radio: kanaler fra Radio Browser (åpen katalog, api.radio-browser.info), egne kanaler, favoritt 1–4
 * (knappene på Skjold Røst), «spilles nå» fra ICY-metadata i strømmen, og avspilling i rommene (Lyrion).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Readable } from 'node:stream';
import type { Db, UserRow } from './db.js';
import { tryggStromApner, UA, type StromApner } from './mediefiler.js';
import { lagTryggFetch } from './nettvern.js';
import type { Avspiller } from './outputs.js';
import { HttpError } from './types.js';

export interface RadioKanal {
  /** rb:<uuid> (Radio Browser) eller egen:<nr> (lagt inn selv). */
  id: string;
  navn: string;
  url: string;
  bilde?: string;
  sjangre: string[];
  land?: string;
  landkode?: string;
  kodek?: string;
  bitrate?: number;
  hjemmeside?: string;
  hls?: boolean;
  egen?: boolean;
}

export interface SpillesNa {
  /** Hele StreamTitle, som kanalen sender den. */
  raw: string | null;
  artist?: string;
  tittel?: string;
}

// ---------- ICY-metadata ----------

/** Tekst fra metadatablokken: UTF-8 når det går, ellers Latin-1 (mange eldre servere). */
function dekod(b: Buffer): string {
  const uten = b.subarray(0, b.indexOf(0) >= 0 ? b.indexOf(0) : b.length);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(uten);
  } catch {
    return uten.toString('latin1');
  }
}

/** StreamTitle fra en ICY-metadatablokk: «StreamTitle='Artist - Tittel';StreamUrl='';». */
export function lesStreamTitle(meta: string): string | null {
  const i = meta.indexOf("StreamTitle='");
  if (i < 0) return null;
  const rest = meta.slice(i + 13);
  const slutt = rest.search(/';\s*(?:Stream\w*=|$)/);
  return (slutt >= 0 ? rest.slice(0, slutt) : rest.replace(/';?\s*$/, '')).trim();
}

/** «Artist - Tittel» → artist og tittel. Uten skilletegn er alt tittel. */
export function delArtistTittel(s: string): { artist?: string; tittel: string } {
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(s.trim());
  if (!m) return { tittel: s.trim() };
  return { artist: m[1]!.trim(), tittel: m[2]!.trim() };
}

/**
 * Leser en ICY-strøm: `metaint` byte lyd, så én lengdebyte (×16) og så metadata, om og om igjen.
 * Lyden sendes videre uten metadata (som er det en vanlig spiller får), og hver StreamTitle meldes.
 */
export class IcyLeser {
  private igjen: number;
  private metaIgjen = 0;
  private iMeta = false;
  private meta: Buffer[] = [];

  constructor(private metaint: number, private lyd: (b: Buffer) => void, private tittel: (t: string) => void) {
    this.igjen = metaint;
  }

  push(chunk: Buffer) {
    let i = 0;
    while (i < chunk.length) {
      if (this.igjen > 0) {
        const n = Math.min(this.igjen, chunk.length - i);
        this.lyd(chunk.subarray(i, i + n));
        i += n;
        this.igjen -= n;
        continue;
      }
      if (!this.iMeta) {
        const len = chunk[i++]! * 16;
        if (len === 0) {
          this.igjen = this.metaint;
          continue;
        }
        this.iMeta = true;
        this.metaIgjen = len;
        this.meta = [];
        continue;
      }
      const n = Math.min(this.metaIgjen, chunk.length - i);
      this.meta.push(chunk.subarray(i, i + n));
      i += n;
      this.metaIgjen -= n;
      if (this.metaIgjen === 0) {
        this.iMeta = false;
        this.igjen = this.metaint;
        const t = lesStreamTitle(dekod(Buffer.concat(this.meta)));
        if (t !== null) this.tittel(t);
      }
    }
  }
}

/** Les første StreamTitle fra strømmen (venter høyst `ms`). null når kanalen ikke sender ICY-metadata. */
export async function lesSpillesNa(url: string, apne: StromApner = tryggStromApner(), ms = 8000): Promise<SpillesNa> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  let s: Awaited<ReturnType<StromApner>> | null = null;
  try {
    s = await apne(url, { 'Icy-MetaData': '1' }, ac.signal);
    const metaint = Number(s.headers['icy-metaint']);
    if (s.status >= 400 || !metaint) return { raw: null };
    let funnet: string | null = null;
    let lest = 0;
    const leser = new IcyLeser(metaint, () => undefined, (t) => { funnet ??= t; });
    for await (const c of s.body) {
      leser.push(c);
      lest += c.length;
      if (funnet !== null || lest > metaint * 3 + 8192) break;
    }
    const raw = funnet || null;
    return raw ? { raw, ...delArtistTittel(raw) } : { raw: null };
  } catch {
    return { raw: null };
  } finally {
    clearTimeout(timer);
    s?.close();
  }
}

// ---------- Radio Browser ----------

const RESERVE = 'https://de1.api.radio-browser.info';
type FetchLike = typeof fetch;

/** Kanal fra Radio Browser til vårt format. */
export function fraRadioBrowser(s: Record<string, any>): RadioKanal {
  return {
    id: `rb:${s.stationuuid}`,
    navn: String(s.name ?? 'Radio').trim(),
    url: String(s.url_resolved || s.url || ''),
    bilde: s.favicon ? String(s.favicon) : undefined,
    sjangre: String(s.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, 6),
    land: s.country || undefined,
    landkode: s.countrycode || undefined,
    kodek: s.codec || undefined,
    bitrate: Number(s.bitrate) || undefined,
    hjemmeside: s.homepage || undefined,
    hls: Number(s.hls) === 1 || undefined,
  };
}

/** Slå sammen like kanaler (samme navn og adresse ligger ofte flere ganger i katalogen). */
const unike = (list: RadioKanal[]) => {
  const sett = new Set<string>();
  return list.filter((k) => {
    const n = `${k.navn.toLowerCase()}|${k.url.replace(/^https?:/, '')}`;
    if (!k.url || sett.has(n)) return false;
    sett.add(n);
    return true;
  });
};

export class RadioKatalog {
  private base: string | null = null;
  private baseAt = 0;
  private cache = new Map<string, { at: number; data: unknown }>();

  constructor(private f: FetchLike = fetch) {}

  /** Et tilfeldig speil fra all.api.radio-browser.info (slik katalogen ber om), ellers de1. */
  private async server(): Promise<string> {
    if (this.base && Date.now() - this.baseAt < 3600_000) return this.base;
    try {
      const r = await this.f('https://all.api.radio-browser.info/json/servers', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(5000) });
      const navn = [...new Set(((await r.json()) as { name?: string }[]).map((s) => s.name).filter((n): n is string => Boolean(n)))];
      this.base = navn.length ? `https://${navn[Math.floor(Math.random() * navn.length)]}` : RESERVE;
    } catch {
      this.base = RESERVE;
    }
    this.baseAt = Date.now();
    return this.base;
  }

  private async hent<T>(path: string, ttl = 10 * 60_000): Promise<T> {
    const hit = this.cache.get(path);
    if (hit && Date.now() - hit.at < ttl) return hit.data as T;
    const prov = async (base: string) => {
      const r = await this.f(`${base}${path}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(`Radio Browser svarte ${r.status}`);
      return (await r.json()) as T;
    };
    let data: T;
    try {
      data = await prov(await this.server());
    } catch (err) {
      // Speilet svarer ikke: velg et nytt neste gang, og prøv reserven nå.
      if (this.base === RESERVE) throw err;
      this.base = null;
      data = await prov(RESERVE);
    }
    this.cache.set(path, { at: Date.now(), data });
    return data;
  }

  async sok(o: { q?: string; sjanger?: string; landkode?: string; limit?: number }): Promise<RadioKanal[]> {
    const p = new URLSearchParams({ hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: String(Math.min(100, o.limit ?? 40)) });
    if (o.q) p.set('name', o.q);
    if (o.sjanger) p.set('tag', o.sjanger.toLowerCase());
    if (o.landkode) p.set('countrycode', o.landkode.toUpperCase());
    return unike((await this.hent<Record<string, any>[]>(`/json/stations/search?${p}`)).map(fraRadioBrowser));
  }

  topp(limit = 40) {
    return this.sok({ limit });
  }

  /** «Norske kanaler»: countrycode NO, mest brukte først. */
  norske(limit = 60) {
    return this.sok({ landkode: 'NO', limit });
  }

  async sjangre(): Promise<string[]> {
    const tags = await this.hent<{ name: string; stationcount: number }[]>('/json/tags?order=stationcount&reverse=true&limit=40&hidebroken=true', 6 * 3600_000);
    return tags.map((t) => t.name).filter((n) => n && n.length < 20);
  }

  async kanal(uuid: string): Promise<RadioKanal | null> {
    if (!/^[0-9a-f-]{36}$/i.test(uuid)) return null;
    const r = await this.hent<Record<string, any>[]>(`/json/stations/byuuid/${uuid}`, 3600_000);
    return r[0] ? fraRadioBrowser(r[0]) : null;
  }
}

// ---------- egne kanaler og favoritter (SQLite) ----------

export class RadioLager {
  constructor(private db: Db) {
    db.sql.exec(`
      CREATE TABLE IF NOT EXISTS radio_kanaler (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        navn TEXT NOT NULL,
        url TEXT NOT NULL,
        bilde TEXT,
        sjanger TEXT,
        laget TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS radio_favoritter (
        plass INTEGER PRIMARY KEY,
        kanal TEXT NOT NULL
      );
    `);
  }

  egne(): RadioKanal[] {
    const rows = this.db.sql.prepare('SELECT id, navn, url, bilde, sjanger FROM radio_kanaler ORDER BY navn COLLATE NOCASE').all() as { id: number; navn: string; url: string; bilde: string | null; sjanger: string | null }[];
    return rows.map((r) => ({ id: `egen:${r.id}`, navn: r.navn, url: r.url, bilde: r.bilde ?? undefined, sjangre: r.sjanger ? [r.sjanger] : [], egen: true }));
  }

  leggTil(k: { navn: string; url: string; bilde?: string; sjanger?: string }): RadioKanal {
    const r = this.db.sql.prepare('INSERT INTO radio_kanaler(navn, url, bilde, sjanger, laget) VALUES(?, ?, ?, ?, ?)')
      .run(k.navn, k.url, k.bilde ?? null, k.sjanger ?? null, new Date().toISOString());
    return this.egne().find((x) => x.id === `egen:${r.lastInsertRowid}`)!;
  }

  slett(id: string): boolean {
    const n = Number(id.replace(/^egen:/, ''));
    return Number(this.db.sql.prepare('DELETE FROM radio_kanaler WHERE id = ?').run(n).changes) > 0;
  }

  egen(id: string): RadioKanal | null {
    return this.egne().find((k) => k.id === id) ?? null;
  }

  /** Alltid fire plasser (1–4), tomme er null. */
  favoritter(): { plass: number; kanal: RadioKanal | null }[] {
    const rows = this.db.sql.prepare('SELECT plass, kanal FROM radio_favoritter').all() as { plass: number; kanal: string }[];
    const map = new Map(rows.map((r) => [r.plass, r.kanal]));
    return [1, 2, 3, 4].map((plass) => {
      try {
        return { plass, kanal: map.has(plass) ? (JSON.parse(map.get(plass)!) as RadioKanal) : null };
      } catch {
        return { plass, kanal: null };
      }
    });
  }

  settFavoritt(plass: number, kanal: RadioKanal | null) {
    if (!Number.isInteger(plass) || plass < 1 || plass > 4) throw new HttpError(400, 'Plassen må være 1–4');
    if (!kanal) {
      this.db.sql.prepare('DELETE FROM radio_favoritter WHERE plass = ?').run(plass);
      return;
    }
    this.db.sql.prepare('INSERT INTO radio_favoritter(plass, kanal) VALUES(?, ?) ON CONFLICT(plass) DO UPDATE SET kanal = excluded.kanal').run(plass, JSON.stringify(kanal));
  }
}

/** En kanal fra appen (favoritter og opptak): bare feltene vi trenger, og bare http(s). */
export function renKanal(k: unknown): RadioKanal {
  const o = (k ?? {}) as Partial<RadioKanal>;
  const url = String(o.url ?? '').trim();
  if (!/^https?:\/\//i.test(url)) throw new HttpError(400, 'Kanalen mangler en gyldig adresse');
  return {
    id: String(o.id ?? url).slice(0, 200),
    navn: String(o.navn ?? 'Radio').trim().slice(0, 120) || 'Radio',
    url,
    bilde: typeof o.bilde === 'string' && /^https?:\/\//.test(o.bilde) ? o.bilde : undefined,
    sjangre: Array.isArray(o.sjangre) ? o.sjangre.map(String).slice(0, 6) : [],
    land: o.land ? String(o.land) : undefined,
    landkode: o.landkode ? String(o.landkode) : undefined,
    kodek: o.kodek ? String(o.kodek) : undefined,
    bitrate: Number(o.bitrate) || undefined,
    hls: o.hls ? true : undefined,
    egen: o.egen ? true : undefined,
  };
}

/** .pls og .m3u: hent spillelista og bruk første strømadresse i den. */
export async function losOppSpilleliste(url: string, f: FetchLike = fetch): Promise<string> {
  if (!/\.(pls|m3u)(\?|$)/i.test(url)) return url;
  try {
    const r = await f(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
    const tekst = (await r.text()).slice(0, 20_000);
    const m = /^(?:File\d+=)?(https?:\/\/\S+)/im.exec(tekst);
    return m ? m[1]! : url;
  } catch {
    return url;
  }
}

// ---------- ruter ----------

export interface RadioContext {
  db: Db;
  me: (req: FastifyRequest) => UserRow;
  /** Byttes ut i tester (Radio Browser og spillelister). */
  fetch?: FetchLike;
  /** Byttes ut i tester (radiostrømmene). */
  apne?: StromApner;
  playerOf: (id: string) => Promise<{ lms: Avspiller; player: string }>;
}

export function registerRadio(app: FastifyInstance, ctx: RadioContext) {
  const katalog = new RadioKatalog(ctx.fetch ?? fetch);
  const lager = new RadioLager(ctx.db);
  // Kanaladressene kommer fra brukerne og Radio Browser: bare offentlige adresser (nettvern.ts).
  const apne = ctx.apne ?? tryggStromApner();
  const spillelisteFetch = ctx.fetch ?? lagTryggFetch();
  const nyligSpilt = new Map<string, { at: number; verdi: Promise<SpillesNa> }>();
  const katalogFeil = (err: unknown): never => {
    throw new HttpError(502, `Radio Browser: ${(err as Error).message}`);
  };

  /** Kanalen bak en id: egen kanal fra databasen, eller oppslag i Radio Browser. */
  const kanalFra = async (id: string): Promise<RadioKanal | null> => {
    if (id.startsWith('egen:')) return lager.egen(id);
    if (id.startsWith('rb:')) return katalog.kanal(id.slice(3)).catch(() => null);
    return null;
  };

  app.get('/api/radio/sok', async (req) => {
    const q = req.query as Record<string, string>;
    const tekst = String(q.q ?? '').trim();
    const sjanger = String(q.sjanger ?? '').trim();
    const land = String(q.land ?? '').trim();
    if (!tekst && !sjanger && !land) return { kanaler: [] };
    const egne = tekst ? lager.egne().filter((k) => k.navn.toLowerCase().includes(tekst.toLowerCase())) : [];
    const fra = await katalog.sok({ q: tekst || undefined, sjanger: sjanger || undefined, landkode: /^[a-z]{2}$/i.test(land) ? land : undefined }).catch(katalogFeil);
    return { kanaler: [...egne, ...fra] };
  });

  app.get('/api/radio/topp', async () => ({ kanaler: await katalog.topp().catch(katalogFeil) }));
  app.get('/api/radio/norske', async () => ({ kanaler: await katalog.norske().catch(katalogFeil) }));
  app.get('/api/radio/sjangre', async () => ({
    sjangre: await katalog.sjangre().catch(() => ['pop', 'rock', 'news', 'jazz', 'classical', 'dance', 'country', 'talk']),
  }));

  app.get('/api/radio/kanal/:id', async (req) => {
    const k = await kanalFra((req.params as { id: string }).id);
    if (!k) throw new HttpError(404, 'Fant ikke kanalen');
    return k;
  });

  // Egne kanaler: navn og strømadresse (MP3, AAC eller HLS). .pls og .m3u slås opp.
  app.get('/api/radio/egne', async () => ({ kanaler: lager.egne() }));
  app.post('/api/radio/egne', async (req) => {
    const b = (req.body ?? {}) as { navn?: string; url?: string; bilde?: string; sjanger?: string };
    const navn = String(b.navn ?? '').trim().slice(0, 120);
    const url = String(b.url ?? '').trim();
    if (!navn) throw new HttpError(400, 'Kanalen må ha et navn');
    if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new HttpError(400, 'Adressen må starte med http:// eller https://');
    const kanal = lager.leggTil({
      navn,
      url: await losOppSpilleliste(url, spillelisteFetch),
      bilde: b.bilde && /^https?:\/\//.test(b.bilde) ? b.bilde : undefined,
      sjanger: b.sjanger?.trim().slice(0, 40) || undefined,
    });
    return { kanal };
  });
  app.delete('/api/radio/egne/:id', async (req) => {
    if (!lager.slett((req.params as { id: string }).id)) throw new HttpError(404, 'Fant ikke kanalen');
    return { ok: true };
  });

  // Favoritt 1–4: de samme fire kanalene ligger på knappene på Skjold Røst.
  app.get('/api/radio/favoritter', async () => ({ favoritter: lager.favoritter() }));
  app.put('/api/radio/favoritter', async (req) => {
    const b = (req.body ?? {}) as { plass?: number; kanal?: unknown; favoritter?: { plass: number; kanal: unknown }[] };
    const liste = b.favoritter ?? [{ plass: Number(b.plass), kanal: b.kanal }];
    for (const f of liste) lager.settFavoritt(Number(f.plass), f.kanal ? renKanal(f.kanal) : null);
    return { favoritter: lager.favoritter() };
  });

  // «Spilles nå»: StreamTitle fra strømmen. Bufres litt, så mange som ser på samme kanal ikke åpner mange strømmer.
  app.get('/api/radio/spilles-na', async (req) => {
    const q = req.query as Record<string, string>;
    let url = String(q.url ?? '');
    if (!url && q.id) url = (await kanalFra(q.id))?.url ?? '';
    if (!/^https?:\/\//i.test(url)) throw new HttpError(400, 'url mangler');
    const hit = nyligSpilt.get(url);
    if (hit && Date.now() - hit.at < 20_000) return hit.verdi;
    const verdi = lesSpillesNa(url, apne);
    nyligSpilt.set(url, { at: Date.now(), verdi });
    if (nyligSpilt.size > 200) for (const [k, v] of nyligSpilt) if (Date.now() - v.at > 60_000) nyligSpilt.delete(k);
    return verdi;
  });

  // Strømmen via serveren: for kanaler på http (iPhone og nettleseren vil ha https). Bare kjente kanaler.
  app.get('/api/radio/strom/:id', async (req, reply: FastifyReply) => {
    const k = await kanalFra((req.params as { id: string }).id);
    if (!k) throw new HttpError(404, 'Fant ikke kanalen');
    const s = await apne(k.url).catch((e: Error) => { throw new HttpError(502, `Kanalen svarer ikke: ${e.message}`); });
    if (s.status >= 400) {
      s.close();
      throw new HttpError(502, `Kanalen svarte ${s.status}`);
    }
    req.raw.on('close', () => s.close());
    reply.header('content-type', s.headers['content-type'] ?? 'audio/mpeg').header('cache-control', 'no-store');
    return reply.send(Readable.from(s.body));
  });

  // Spill kanalen i et rom (Skjold-enhet eller Squeezebox via Lyrion). Lyrion henter strømmen selv.
  app.post('/api/radio/spill', async (req) => {
    const b = (req.body ?? {}) as { output?: string; kanal?: unknown };
    if (!b.output) throw new HttpError(400, 'Velg et rom');
    const k = renKanal(b.kanal);
    const { lms, player } = await ctx.playerOf(b.output);
    try {
      await lms.playQueue(player, [{ url: k.url, title: k.navn }], 0);
    } catch (err) {
      throw new HttpError(424, `Lyrion: ${(err as Error).message}`);
    }
    return { ok: true };
  });

  return { katalog, lager, kanalFra };
}
