import type { Db } from './db.js';

// Lyttekartet: «Hva du hørte hvor». Av som standard. Når brukeren slår det på, lagres et grovt sted
// per avspilling: hvilken Lyrion-spiller (rom) det spilte på, en nøkkel for nettverket telefonen var på
// (aldri selve adressen), og eventuelt en posisjon avrundet til ~1 km. Stedene («Hytta», «Hjemme») lager
// brukeren selv, med regler for hvilke rom og nettverk som hører til. Signalene kobles til stedene når
// kartet regnes ut, så et nettverk du gir navn i dag, også får med det du hørte der før.
// Ingenting her deles med andre brukere eller sendes ut av serveren.

/** Det appen sender med en avspilling. */
export interface StedSignal {
  outputId?: string | null;
  room?: string | null;
  net?: string | null;
  lat?: number | null;
  lon?: number | null;
}

export interface Sted {
  id: number;
  navn: string;
  /** Lyrion-spillerne (lms:<id>) som hører til stedet. */
  rom: string[];
  /** Nettverksnøklene (nett-xxxx) som hører til stedet. */
  nett: string[];
  lat: number | null;
  lon: number | null;
}

/** Avspillinger innen så mange km fra stedets midtpunkt regnes som der. */
export const STED_RADIUS_KM = 2;

/** Avrund til to desimaler: ~1,1 km nord–sør, mindre øst–vest i Norge. Ugyldig: null. */
export function avrundPosisjon(lat: unknown, lon: unknown): { lat: number; lon: number } | null {
  const a = Number(lat);
  const o = Number(lon);
  if (lat === null || lat === undefined || lon === null || lon === undefined) return null;
  if (!Number.isFinite(a) || !Number.isFinite(o) || Math.abs(a) > 90 || Math.abs(o) > 180) return null;
  return { lat: Math.round(a * 100) / 100, lon: Math.round(o * 100) / 100 };
}

/** Nettverksnøkkel fra appen: en kort hash, aldri en adresse eller et wifi-navn i klartekst. */
export function gyldigNett(n: unknown): string | null {
  const s = typeof n === 'string' ? n.trim().toLowerCase() : '';
  return /^nett-[a-z0-9]{2,24}$/.test(s) ? s : null;
}

export const gyldigRom = (n: unknown): string | null => {
  const s = typeof n === 'string' ? n.trim() : '';
  return /^lms:[\w:.-]{1,64}$/i.test(s) ? s : null;
};

/** Avstand i km (haversine). */
export function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Hvilket sted en avspilling hører til: rommet først, så nettverket, så posisjonen. */
export function finnSted(sig: StedSignal, steder: Sted[]): Sted | null {
  if (sig.outputId) {
    const s = steder.find((x) => x.rom.includes(sig.outputId!));
    if (s) return s;
  }
  if (sig.net) {
    const s = steder.find((x) => x.nett.includes(sig.net!));
    if (s) return s;
  }
  if (sig.lat != null && sig.lon != null) {
    let best: { s: Sted; d: number } | null = null;
    for (const s of steder) {
      if (s.lat == null || s.lon == null) continue;
      const d = km({ lat: sig.lat, lon: sig.lon }, { lat: s.lat, lon: s.lon });
      if (d <= STED_RADIUS_KM && (!best || d < best.d)) best = { s, d };
    }
    if (best) return best.s;
  }
  return null;
}

// ---------- lagring ----------

const samtykkeNokkel = (uid: number) => `lyttekart:${uid}`;
export const lyttekartPa = (db: Db, uid: number) => db.getSetting(samtykkeNokkel(uid)) === 'true';
export const settLyttekart = (db: Db, uid: number, pa: boolean) => db.setSetting(samtykkeNokkel(uid), String(pa));

interface StedRad { id: number; name: string; outputs_json: string; nets_json: string; lat: number | null; lon: number | null }
const tilSted = (r: StedRad): Sted => {
  const liste = (j: string) => { try { const v = JSON.parse(j); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };
  return { id: r.id, navn: r.name, rom: liste(r.outputs_json), nett: liste(r.nets_json), lat: r.lat, lon: r.lon };
};

export function steder(db: Db, uid: number): Sted[] {
  return (db.sql.prepare('SELECT id, name, outputs_json, nets_json, lat, lon FROM listen_places WHERE user_id = ? ORDER BY id').all(uid) as unknown as StedRad[]).map(tilSted);
}

export interface StedInn { navn?: string; rom?: string[]; nett?: string[]; lat?: number | null; lon?: number | null }

function rensSted(inn: StedInn, gammel?: Sted) {
  const navn = (inn.navn ?? gammel?.navn ?? '').trim().slice(0, 60);
  if (!navn) throw new Error('Stedet må ha et navn');
  const rom = [...new Set((inn.rom ?? gammel?.rom ?? []).map(gyldigRom).filter((x): x is string => Boolean(x)))].slice(0, 30);
  const nett = [...new Set((inn.nett ?? gammel?.nett ?? []).map(gyldigNett).filter((x): x is string => Boolean(x)))].slice(0, 30);
  const pos = inn.lat === null ? null : inn.lat !== undefined ? avrundPosisjon(inn.lat, inn.lon) : gammel?.lat != null ? { lat: gammel.lat, lon: gammel.lon! } : null;
  return { navn, rom, nett, pos };
}

export function lagSted(db: Db, uid: number, inn: StedInn): Sted {
  const s = rensSted(inn);
  const r = db.sql
    .prepare('INSERT INTO listen_places(user_id, name, outputs_json, nets_json, lat, lon, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)')
    .run(uid, s.navn, JSON.stringify(s.rom), JSON.stringify(s.nett), s.pos?.lat ?? null, s.pos?.lon ?? null, new Date().toISOString());
  return steder(db, uid).find((x) => x.id === Number(r.lastInsertRowid))!;
}

export function endreSted(db: Db, uid: number, id: number, inn: StedInn): Sted | null {
  const gammel = steder(db, uid).find((x) => x.id === id);
  if (!gammel) return null;
  const s = rensSted(inn, gammel);
  // Et rom eller nettverk hører bare til ett sted: flyttes det hit, fjernes det fra de andre.
  for (const annet of steder(db, uid)) {
    if (annet.id === id) continue;
    const rom = annet.rom.filter((x) => !s.rom.includes(x));
    const nett = annet.nett.filter((x) => !s.nett.includes(x));
    if (rom.length !== annet.rom.length || nett.length !== annet.nett.length) {
      db.sql.prepare('UPDATE listen_places SET outputs_json = ?, nets_json = ? WHERE id = ?').run(JSON.stringify(rom), JSON.stringify(nett), annet.id);
    }
  }
  db.sql
    .prepare('UPDATE listen_places SET name = ?, outputs_json = ?, nets_json = ?, lat = ?, lon = ? WHERE id = ? AND user_id = ?')
    .run(s.navn, JSON.stringify(s.rom), JSON.stringify(s.nett), s.pos?.lat ?? null, s.pos?.lon ?? null, id, uid);
  return steder(db, uid).find((x) => x.id === id) ?? null;
}

export function slettSted(db: Db, uid: number, id: number): boolean {
  return Number(db.sql.prepare('DELETE FROM listen_places WHERE id = ? AND user_id = ?').run(id, uid).changes) > 0;
}

/** Slett hele stedshistorikken (avspillingene blir, bare stedet fjernes). Stedene beholdes med mindre `alt`. */
export function slettStedshistorikk(db: Db, uid: number, alt = false): number {
  const n = Number(db.sql.prepare('DELETE FROM play_places WHERE user_id = ?').run(uid).changes);
  if (alt) db.sql.prepare('DELETE FROM listen_places WHERE user_id = ?').run(uid);
  return n;
}

/** Lagre stedet for en avspilling (bare når brukeren har slått på lyttekartet). Gir false når ingenting ble lagret. */
export function lagreStedForAvspilling(db: Db, uid: number, playId: number, sig: StedSignal | null | undefined): boolean {
  if (!sig || !lyttekartPa(db, uid)) return false;
  const outputId = gyldigRom(sig.outputId);
  const room = outputId && typeof sig.room === 'string' ? sig.room.trim().slice(0, 60) || null : null;
  const net = gyldigNett(sig.net);
  const pos = avrundPosisjon(sig.lat, sig.lon);
  if (!outputId && !net && !pos) return false;
  db.sql
    .prepare('INSERT OR REPLACE INTO play_places(play_id, user_id, output_id, room, net, lat, lon) VALUES(?, ?, ?, ?, ?, ?, ?)')
    .run(playId, uid, outputId, room, net, pos?.lat ?? null, pos?.lon ?? null);
  return true;
}

// ---------- oppsummering ----------

export interface StedOversikt {
  id: number;
  navn: string;
  minutter: number;
  avspillinger: number;
  toppArtister: { navn: string; minutter: number; coverId: string | null }[];
  toppSanger: { trackId: string; title: string; artist: string; coverId: string | null; avspillinger: number }[];
  /** Når du sist hørte noe der (ISO). */
  sist: string;
  /** «Hytta: mest Vømmøl, 42 t i år» */
  oppsummering: string;
}

/** Rom og nettverk uten sted ennå, så brukeren kan gi dem navn. */
export interface UkjentSted {
  art: 'rom' | 'nett' | 'posisjon';
  nokkel: string;
  etikett: string;
  minutter: number;
  avspillinger: number;
  toppArtist: string | null;
  lat?: number;
  lon?: number;
}

export interface Lyttekart {
  steder: StedOversikt[];
  ukjente: UkjentSted[];
  /** Minutter i perioden med kjent sted (av dem med signal). */
  medSted: number;
}

export interface Avspilling {
  track_id: string; title: string; artist: string; cover_id: string | null; played_ms: number; played_at: string;
  output_id: string | null; room: string | null; net: string | null; lat: number | null; lon: number | null;
}

/** «42 t», «3 t 10 min», «25 min». */
export function tidTekst(min: number): string {
  if (min >= 600) return `${Math.round(min / 60)} t`;
  const h = Math.floor(min / 60);
  return h ? (min % 60 ? `${h} t ${min % 60} min` : `${h} t`) : `${min} min`;
}

/** Ren aggregering (testes uten database): grupper avspillingene per sted og regn ut toppene. */
export function aggreger(rader: Avspilling[], mineSteder: Sted[], periodeTekst = 'i år'): Lyttekart {
  const min = (ms: number) => Math.round(ms / 60_000);
  type Gruppe = { ms: number; n: number; sist: string; artister: Map<string, { navn: string; ms: number; cover: string | null }>; sanger: Map<string, { r: Avspilling; n: number }> };
  const ny = (): Gruppe => ({ ms: 0, n: 0, sist: '', artister: new Map(), sanger: new Map() });
  const kjente = new Map<number, Gruppe>();
  const ukjente = new Map<string, { u: Omit<UkjentSted, 'minutter' | 'avspillinger' | 'toppArtist'>; g: Gruppe }>();
  const legg = (g: Gruppe, r: Avspilling) => {
    g.ms += r.played_ms;
    g.n++;
    if (r.played_at > g.sist) g.sist = r.played_at;
    const ak = r.artist.toLowerCase();
    const a = g.artister.get(ak) ?? { navn: r.artist, ms: 0, cover: r.cover_id };
    a.ms += r.played_ms;
    a.cover = a.cover ?? r.cover_id;
    g.artister.set(ak, a);
    const sk = `${ak}|${r.title.toLowerCase()}`;
    const s = g.sanger.get(sk) ?? { r, n: 0 };
    s.n++;
    g.sanger.set(sk, s);
  };
  let medSted = 0;
  for (const r of rader) {
    const sted = finnSted({ outputId: r.output_id, net: r.net, lat: r.lat, lon: r.lon }, mineSteder);
    if (sted) {
      const g = kjente.get(sted.id) ?? ny();
      legg(g, r);
      kjente.set(sted.id, g);
      medSted += r.played_ms;
      continue;
    }
    // Uten sted: rommet sier mest, så nettverket, så posisjonen.
    const u: Omit<UkjentSted, 'minutter' | 'avspillinger' | 'toppArtist'> | null = r.output_id
      ? { art: 'rom', nokkel: r.output_id, etikett: r.room || 'Ukjent rom' }
      : r.net
        ? { art: 'nett', nokkel: r.net, etikett: `Nettverk ${r.net.slice(5, 9).toUpperCase()}` }
        : r.lat != null && r.lon != null
          ? { art: 'posisjon', nokkel: `${r.lat.toFixed(2)},${r.lon.toFixed(2)}`, etikett: `Rundt ${r.lat.toFixed(2)}, ${r.lon.toFixed(2)}`, lat: r.lat, lon: r.lon }
          : null;
    if (!u) continue;
    const key = `${u.art}:${u.nokkel}`;
    const e = ukjente.get(key) ?? { u, g: ny() };
    legg(e.g, r);
    ukjente.set(key, e);
  }
  const topp = (g: Gruppe) => [...g.artister.values()].sort((a, b) => b.ms - a.ms);
  const steder: StedOversikt[] = [...kjente.entries()]
    .map(([id, g]) => {
      const s = mineSteder.find((x) => x.id === id)!;
      const artister = topp(g).slice(0, 5).map((a) => ({ navn: a.navn, minutter: min(a.ms), coverId: a.cover }));
      const sanger = [...g.sanger.values()]
        .sort((a, b) => b.n - a.n || (b.r.played_at > a.r.played_at ? 1 : -1))
        .slice(0, 10)
        .map(({ r, n }) => ({ trackId: r.track_id, title: r.title, artist: r.artist, coverId: r.cover_id, avspillinger: n }));
      const m = min(g.ms);
      const oppsummering = `${s.navn}: ${artister[0] ? `mest ${artister[0].navn}, ` : ''}${tidTekst(m)} ${periodeTekst}`;
      return { id, navn: s.navn, minutter: m, avspillinger: g.n, toppArtister: artister, toppSanger: sanger, sist: g.sist, oppsummering };
    })
    .sort((a, b) => b.minutter - a.minutter);
  const uk: UkjentSted[] = [...ukjente.values()]
    .map(({ u, g }) => ({ ...u, minutter: min(g.ms), avspillinger: g.n, toppArtist: topp(g)[0]?.navn ?? null }))
    .sort((a, b) => b.minutter - a.minutter)
    .slice(0, 20);
  return { steder, ukjente: uk, medSted: min(medSted) };
}

/** Lyttekartet for én bruker i en periode (fra–til, ISO). */
export function byggLyttekart(db: Db, uid: number, fra: string, til: string, periodeTekst?: string): Lyttekart {
  const rader = db.sql
    .prepare(
      `SELECT p.track_id, p.title, p.artist, p.cover_id, p.played_ms, p.played_at, s.output_id, s.room, s.net, s.lat, s.lon
       FROM play_places s JOIN plays p ON p.id = s.play_id
       WHERE s.user_id = ? AND p.user_id = ? AND p.played_at >= ? AND p.played_at < ? AND p.source_id != 'podcast'`,
    )
    .all(uid, uid, fra, til) as unknown as Avspilling[];
  return aggreger(rader, steder(db, uid), periodeTekst);
}
