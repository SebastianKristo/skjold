// Administrasjon og Innstillinger: ren logikk uten React Native (testes med npm test).

export type SeksjonId = 'oversikt' | 'brukere' | 'jobber' | 'biblioteker' | 'import' | 'tilkoblinger' | 'vedlikehold';

export interface SeksjonInfo {
  id: SeksjonId;
  tittel: string;
  /** Navnet på ikonet (se components/Icon). */
  ikon: string;
  /** Ruten på telefon (en egen side per seksjon). */
  rute: string;
}

/** Seksjonene i Administrasjon, i den rekkefølgen de vises. Rutene er de samme som før, så gamle lenker virker. */
export const SEKSJONER: SeksjonInfo[] = [
  { id: 'oversikt', tittel: 'Oversikt', ikon: 'grid', rute: '/admin' },
  { id: 'brukere', tittel: 'Brukere', ikon: 'people', rute: '/admin/brukere' },
  { id: 'jobber', tittel: 'Jobber', ikon: 'activity', rute: '/admin/jobber' },
  { id: 'biblioteker', tittel: 'Biblioteker', ikon: 'library', rute: '/admin/biblioteker' },
  { id: 'import', tittel: 'Import', ikon: 'import', rute: '/admin/immich' },
  { id: 'tilkoblinger', tittel: 'Tilkoblinger', ikon: 'cloud', rute: '/admin/cloud' },
  { id: 'vedlikehold', tittel: 'Lagring og vedlikehold', ikon: 'server', rute: '/admin/vedlikehold' },
];

export const seksjon = (id: SeksjonId) => SEKSJONER.find((x) => x.id === id)!;

// ---------- tall og tekst ----------

/** Byte som tekst, med tusen som i serveren og Skjold Cloud: «482 GB», «18,2 TB», «1,5 MB». */
export function byteTekst(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n < 0) return '–';
  const units = ['byte', 'kB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0;
  let v = n;
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++; }
  const s = i === 0 ? String(Math.round(v)) : (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',').replace(/,0$/, '');
  return `${s} ${units[i]}`;
}

/** «50 GB», «1,5 TB», «500» (GB) → byte. Tomt eller «ingen» → null (ingen grense). Ugyldig → undefined. */
export function parseGrense(tekst: string): number | null | undefined {
  const t = tekst.trim().toLowerCase().replace(',', '.');
  if (!t || t === 'ingen' || t === '0') return null;
  const m = /^(\d+(?:\.\d+)?)\s*(kb|mb|gb|tb)?$/.exec(t);
  if (!m) return undefined;
  const mult = { kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12 }[(m[2] ?? 'gb') as 'gb'];
  const v = Math.round(Number(m[1]) * mult);
  return v > 0 ? v : undefined;
}

/** Hvor lenge serveren har kjørt: «12 min», «5 t», «3 d». */
export function oppetid(s: number | null | undefined): string {
  if (!s || s < 0) return '';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} t`;
  return `${Math.round(s / 86400)} d`;
}

/** Andel i prosent, avrundet ned (99,6 % blir 99 %, så «100 %» betyr ferdig). */
export function prosent(done: number, total: number): number {
  if (!total) return 100;
  return Math.max(0, Math.min(100, Math.floor((done / total) * 100)));
}

/** Lagring for en bruker: tekst og måler. Uten grense er det bare forbruket. */
export function lagringTekst(used: number, quota: number | null | undefined): { tekst: string; andel: number | null; full: boolean } {
  if (quota && quota > 0) {
    const andel = used / quota;
    return { tekst: `${byteTekst(used)} av ${byteTekst(quota)}`, andel: Math.min(1, andel), full: andel >= 0.95 };
  }
  return { tekst: used ? byteTekst(used) : 'Ingenting ennå', andel: null, full: false };
}

/** Disken på serveren: brukt andel og «7,3 TB ledig av 18,2 TB». */
export function diskTekst(total: number | null | undefined, free: number | null | undefined): { tekst: string; andel: number; lite: boolean } | null {
  if (!total || total <= 0 || free == null) return null;
  const andel = Math.min(1, Math.max(0, (total - free) / total));
  return { tekst: `${byteTekst(free)} ledig av ${byteTekst(total)}`, andel, lite: andel >= 0.9 };
}

// ---------- oversikten ----------

export interface Fremdrift { done: number; total: number }

export interface Oversikt {
  version: string | null;
  uptimeS: number | null;
  disk: { total: number; free: number } | null;
  assets: { images: number; videos: number; trashed: number; offline: number; library: number; bytes: number } | null;
  users: { total: number; admins: number; disabled: number } | null;
  libraries: number;
  people: { people: number; named: number; faces: number } | null;
  jobs: { pending: number; running: number; failed: number } | null;
  progress: Record<string, Fremdrift>;
  ml: { configured: boolean; ok: boolean };
  cloud: { paired: boolean; account: string | null; remoteUrl: string | null; tunnel: string | null } | null;
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/** Svaret fra GET /api/admin/oversikt. */
export function oversiktFra(r: any): Oversikt {
  const prog: Record<string, Fremdrift> = {};
  for (const [k, v] of Object.entries(r?.progress ?? {})) prog[k] = { done: n((v as any)?.done), total: n((v as any)?.total) };
  return {
    version: r?.version ?? null,
    uptimeS: r?.uptime_s ?? null,
    disk: r?.disk ? { total: n(r.disk.total_bytes), free: n(r.disk.free_bytes) } : null,
    assets: r?.assets ? { images: n(r.assets.images), videos: n(r.assets.videos), trashed: n(r.assets.trashed), offline: n(r.assets.offline), library: n(r.assets.library), bytes: n(r.assets.bytes) } : null,
    users: r?.users ? { total: n(r.users.total), admins: n(r.users.admins), disabled: n(r.users.disabled) } : null,
    libraries: n(r?.libraries),
    people: r?.people ? { people: n(r.people.people), named: n(r.people.named), faces: n(r.people.faces) } : null,
    jobs: r?.jobs ? { pending: n(r.jobs.pending), running: n(r.jobs.running), failed: n(r.jobs.failed) } : null,
    progress: prog,
    ml: { configured: Boolean(r?.ml?.configured), ok: Boolean(r?.ml?.ok) },
    cloud: r?.cloud ? { paired: Boolean(r.cloud.paired), account: r.cloud.account ?? null, remoteUrl: r.cloud.remote_url ?? null, tunnel: r.cloud.tunnel ?? null } : null,
  };
}

/** Maskinlæringen i tre tilstander. */
export function mlTilstand(ml: { configured: boolean; ok: boolean }): { tekst: string; tone: 'ok' | 'feil' | 'av' } {
  if (!ml.configured) return { tekst: 'Ikke satt opp', tone: 'av' };
  return ml.ok ? { tekst: 'Svarer', tone: 'ok' } : { tekst: 'Svarer ikke', tone: 'feil' };
}

/** Kort tekst om jobbene: «4 i gang · 214 i kø», «Alt er ferdig». */
export function jobbLinje(j: { pending: number; running: number; failed: number } | null | undefined): string {
  if (!j) return '';
  const deler = [j.running ? `${tall(j.running)} i gang` : null, j.pending ? `${tall(j.pending)} i kø` : null].filter(Boolean);
  return deler.length ? deler.join(' · ') : 'Alt er ferdig';
}

/** Det som bør ses på, øverst i oversikten. Tomt når alt er i orden. */
export function varsler(o: Oversikt): { tekst: string; seksjon: SeksjonId }[] {
  const ut: { tekst: string; seksjon: SeksjonId }[] = [];
  if (o.jobs?.failed) ut.push({ tekst: `${tall(o.jobs.failed)} ${o.jobs.failed === 1 ? 'jobb har' : 'jobber har'} feilet`, seksjon: 'jobber' });
  if (o.ml.configured && !o.ml.ok) ut.push({ tekst: 'Maskinlæringen svarer ikke. Ansikter, ting og smart søk venter.', seksjon: 'tilkoblinger' });
  if (o.assets?.offline) ut.push({ tekst: `${tall(o.assets.offline)} ${o.assets.offline === 1 ? 'fil' : 'filer'} finnes ikke på disken`, seksjon: 'vedlikehold' });
  const d = o.disk ? diskTekst(o.disk.total, o.disk.free) : null;
  if (d?.lite) ut.push({ tekst: `Disken er nesten full (${d.tekst})`, seksjon: 'vedlikehold' });
  return ut;
}

/** 12345 → «12 345» (samme som format.count, men her uten React Native). */
export function tall(v: number): string {
  return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

// ---------- jobber ----------

/** Navn og kort forklaring per jobbtype. */
export const JOBBER: Record<string, { navn: string; om: string; ml?: boolean }> = {
  thumbnail: { navn: 'Miniatyrer', om: 'Små og store forhåndsvisninger' },
  metadata: { navn: 'Metadata', om: 'Dato, sted og kamera fra EXIF' },
  video: { navn: 'Videobilder', om: 'Stillbilde og lengde for videoer' },
  transcode: { navn: 'Omkoding av video', om: 'Videoer som spilles i alle nettlesere' },
  live: { navn: 'Levende bilder', om: 'Kobler bilde og video sammen' },
  faces: { navn: 'Ansikter', om: 'Finner ansikter i bildene', ml: true },
  'face-cluster': { navn: 'Personer', om: 'Samler like ansikter til personer', ml: true },
  ocr: { navn: 'Tekst i bilder', om: 'Leser og indekserer norsk og engelsk tekst' },
  objects: { navn: 'Ting', om: 'Kjenner igjen ting og steder', ml: true },
  clip: { navn: 'Smart søk', om: 'Søk med vanlige ord', ml: true },
  stack: { navn: 'Stabler', om: 'Samler like bilder tatt rett etter hverandre' },
  'library-scan': { navn: 'Skanning', om: 'Ser etter nye filer i bibliotekene' },
  'auto-deling': { navn: 'Automatisk deling', om: 'Legger nye bilder av valgte personer i delte album' },
};
/** Eldre navn fra andre servere. */
const ALIAS: Record<string, string> = { thumbs: 'thumbnail', thumb: 'thumbnail', thumbnails: 'thumbnail', people: 'face-cluster', library: 'library-scan' };
export const jobbInfo = (type: string) => JOBBER[ALIAS[type] ?? type] ?? { navn: type, om: '' };

export type JobbTilstand = 'kjører' | 'kø' | 'feil' | 'ferdig';

/** Tellerne for en jobbtype, uansett hva serveren kaller dem (pending/waiting, running/active). */
export function jobbTall(c: Record<string, number>): { pending: number; running: number; failed: number } {
  return { pending: c.pending ?? c.waiting ?? 0, running: c.running ?? c.active ?? 0, failed: c.failed ?? 0 };
}

export function jobbTilstand(c: Record<string, number>): JobbTilstand {
  const t = jobbTall(c);
  if (t.running) return 'kjører';
  if (t.failed) return 'feil';
  if (t.pending) return 'kø';
  return 'ferdig';
}

/** Sorter jobbene: de som jobber eller har feilet først, ellers i fast rekkefølge. */
export function sorterJobber<T extends { type: string; counts: Record<string, number> }>(list: T[]): T[] {
  const orden = Object.keys(JOBBER);
  const vekt: Record<JobbTilstand, number> = { feil: 0, kjører: 1, kø: 2, ferdig: 3 };
  const idx = (t: string) => { const i = orden.indexOf(ALIAS[t] ?? t); return i < 0 ? 99 : i; };
  return [...list].sort((a, b) => vekt[jobbTilstand(a.counts)] - vekt[jobbTilstand(b.counts)] || idx(a.type) - idx(b.type));
}

// ---------- brukere ----------

export interface AdminBruker {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  avatarUrl: string | null;
  skjold: boolean;
  hasPassword: boolean;
  /** Tofaktor med kode er på (admin kan slå den av). */
  twoFactor: boolean;
  disabled: boolean;
  quota: number | null;
  used: number;
  assets: number;
  immich: { immichId: string; name: string; email: string } | null;
}

/** En rad fra GET /api/admin/users. */
export function adminBrukerFra(u: any): AdminBruker {
  return {
    id: String(u?.id ?? ''),
    email: String(u?.email ?? ''),
    name: String(u?.name ?? ''),
    role: u?.role === 'admin' ? 'admin' : 'user',
    avatarUrl: u?.avatar_url ?? null,
    skjold: Boolean(u?.skjold || u?.skjold_sub),
    hasPassword: u?.has_password !== false,
    twoFactor: u?.two_factor === true,
    disabled: Boolean(u?.is_disabled),
    quota: u?.quota_bytes ? n(u.quota_bytes) : null,
    used: n(u?.used_bytes),
    assets: n(u?.asset_count),
    immich: u?.immich ? { immichId: String(u.immich.immich_id ?? ''), name: String(u.immich.name ?? ''), email: String(u.immich.email ?? '') } : null,
  };
}

/** Kilden til brukeren, slik tabellen viser den. */
export function brukerKilde(u: Pick<AdminBruker, 'skjold' | 'immich'>): string {
  return [u.skjold ? 'Skjold' : 'Lokal', u.immich ? 'Immich' : null].filter(Boolean).join(' + ');
}

/** Søk i navn og e-post, uten å bry seg om store bokstaver. Sperrede brukere havner nederst. */
export function filtrerBrukere<T extends { name: string; email: string; disabled?: boolean }>(list: T[], sok: string): T[] {
  const q = sok.trim().toLowerCase();
  const treff = q ? list.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q)) : list;
  return [...treff].sort((a, b) => Number(Boolean(a.disabled)) - Number(Boolean(b.disabled)));
}

// ---------- sikkerhetsbufferen (bilder slettet for godt) ----------

export interface Slettet {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  type: 'image' | 'video';
  size: number;
  takenAt: string | null;
  purgedAt: number;
  slettesAt: number;
}

export interface Massehendelse { at: number; antall: number; hva: string; ownerName: string }

export interface SletteBuffer { dager: number; entries: Slettet[]; massevakt: Massehendelse[] }

/** Svaret fra GET /api/admin/slettet. */
export function sletteBufferFra(r: any): SletteBuffer {
  return {
    dager: Number(r?.dager ?? 0) || 0,
    entries: (Array.isArray(r?.entries) ? r.entries : []).map((e: any): Slettet => ({
      id: String(e.id), ownerId: String(e.owner_id ?? ''), ownerName: String(e.owner_name ?? 'Ukjent bruker'), name: String(e.original_name ?? ''),
      type: e.type === 'video' ? 'video' : 'image', size: Number(e.file_size ?? 0) || 0, takenAt: e.taken_at ?? null,
      purgedAt: Number(e.purged_at ?? 0) || 0, slettesAt: Number(e.slettes_at ?? 0) || 0,
    })),
    massevakt: (Array.isArray(r?.massevakt) ? r.massevakt : []).map((h: any): Massehendelse => ({
      at: Number(h.at ?? 0) || 0, antall: Number(h.antall ?? 0) || 0, hva: String(h.hva ?? ''), ownerName: String(h.owner_name ?? 'Ukjent bruker'),
    })),
  };
}

/** «Fjernes om 3 dager», «Fjernes i dag». */
export function fjernesTekst(slettesAt: number, nå = Date.now()): string {
  const dager = Math.floor((slettesAt - nå) / 86400_000);
  if (dager <= 0) return 'Fjernes i dag';
  return dager === 1 ? 'Fjernes i morgen' : `Fjernes om ${dager} dager`;
}

/** Gruppér etter eier (flest først), så det er lett å se hvem som har mistet mye. */
export function perEier(entries: Slettet[]): { ownerId: string; ownerName: string; entries: Slettet[] }[] {
  const m = new Map<string, { ownerId: string; ownerName: string; entries: Slettet[] }>();
  for (const e of entries) {
    const g = m.get(e.ownerId) ?? { ownerId: e.ownerId, ownerName: e.ownerName, entries: [] };
    g.entries.push(e);
    m.set(e.ownerId, g);
  }
  return [...m.values()].sort((a, b) => b.entries.length - a.entries.length || a.ownerName.localeCompare(b.ownerName));
}
