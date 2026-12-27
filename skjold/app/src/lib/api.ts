// HTTP-klient mot ki_amp_daemon.py (port 8765). Samme origin på web, konfigurerbar vert i appen.
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export type InputId = 'radio' | 'airplay' | 'bt' | 'aux' | 'aux2' | 'usb' | 'spotify' | 'plex' | 'roon';
export const INPUT_LABEL: Record<InputId, string> = { radio: 'Radio', airplay: 'AirPlay', bt: 'Blåtann', aux: 'AUX 1', aux2: 'AUX 2', usb: 'USB', spotify: 'Spotify', plex: 'Plex', roon: 'Roon' };
export type LevelSource = 'airplay' | 'bt' | 'usb' | 'radio' | 'aux' | 'aux2';

export interface Preset { n: number; title: string }
export interface FullPreset { title: string; url: string; icon?: string }

export interface Status {
  kids?: boolean; sleep?: number; subwave?: boolean;
  /** SUB/WAVE-stasjonen som spiller har admin-passord: «neste» hopper over låten i stedet for å bytte stasjon. */
  subwave_admin?: boolean;
  power: boolean; input: InputId; volume: number; mute: boolean; bt_pairing: boolean; source_label?: string; lyrion_track?: boolean;
  /** Strømmen som spilles, via Skjold (/api/stream/…), for «Denne enheten». Tom når kilden ikke kan spilles her. */
  listen?: string;
  loudness: boolean; loudness_level: number; voice: boolean; voice_profile: string; voice_profiles: Record<string, string>;
  presets: Preset[]; preset: number; auto_input: boolean; mix: boolean; usb_pc: number; usb_names: string[];
  headphones: boolean; hp_automute: boolean; speakers?: boolean; hp_switch?: boolean; overtemp: boolean; warm?: boolean; levels: Record<string, number>;
  playing: boolean; paused: boolean; source: string; cover: string; title: string; artist: string; album: string;
  duration: number; position: number; bt_device: string; name: string; version: string; id: string;
  inputs: InputId[]; board: string; lyrion: boolean; lyrion_server?: string; lyrion_player?: string; station: string;
  /** Nyere daemon: relativ /api/cover?v=<hash> eller full URL (Spotify). */
  cover_url?: string;
  /** Nyere daemon: s1 | node | core (eldre: utledes fra board). */
  product?: string;
  airplay_device?: string;
  presets_count?: number; presets_max?: number;
  radio_now?: RadioNow | null;
}

export interface RadioNow { name: string; genre?: string; now?: string; image?: string; logo?: string; url?: string; n?: number | null; playing?: boolean }
export interface Fav { n: number; title: string; url: string; genre?: string; image?: string; icon?: string; logo?: string }
export interface Station { id?: string; name: string; genre?: string; url: string; image?: string; country?: string; codec?: string; bitrate?: number }
export interface PresetsResp { presets: (Fav | null)[]; items?: Fav[]; count?: number; max?: number; active: number; lyrion: boolean }
export interface Shelf { id: string; title: string; items: Station[] }

export type Product = 's1' | 'node' | 'core' | 'touch';
export const PRODUCT_LABEL: Record<Product, string> = { s1: 'Skjold S1', node: 'Skjold Node', core: 'Skjold Core', touch: 'Skjold Touch' };
export const PRODUCT_SHORT: Record<Product, string> = { s1: 'S1', node: 'Node', core: 'Core', touch: 'Touch' };
export const PRODUCT_HW: Record<Product, string> = { s1: 'Hovedkort rev B · 2 × 40 W', node: 'Raspberry Pi · 1,8″ skjerm · knapper', core: 'Raspberry Pi · bare lyd', touch: 'Raspberry Pi · 7″ berøringsskjerm · RCA' };
export function productOf(s: Pick<Status, 'board' | 'product'> | null | undefined): Product {
  const p = s?.product;
  if (p === 's1' || p === 'node' || p === 'core' || p === 'touch') return p;
  return s?.board === 'node' ? 'node' : 's1';
}

export const isNative = Capacitor.isNativePlatform();
const HOST_KEY = 'skjold-host';
export const CANDIDATE_HOSTS = ['http://skjold.local:8765', 'http://skjold-node.local:8765', 'http://pultamp.local:8765'];

/** Base URL for the API. Web build: same origin (''), unless ?host= or a stored host is set. App: stored host. */
export function getBase(): string {
  try {
    const q = new URLSearchParams(location.search).get('host');
    if (q) { const u = normHost(q); localStorage.setItem(HOST_KEY, u); return u; }
    const s = localStorage.getItem(HOST_KEY);
    if (s) return s;
  } catch { /* storage blocked */ }
  return isNative || location.protocol === 'file:' ? '' : '';
}
export function needsHost(): boolean {
  return (isNative || location.protocol === 'file:') && !getBase();
}
export function setBase(url: string | null): void {
  try { if (url) localStorage.setItem(HOST_KEY, isRelayBase(url) ? url.replace(/\/+$/, '') : normHost(url)); else localStorage.removeItem(HOST_KEY); } catch { /* ignore */ }
}
/** Skjold-hjem: relé-base via skyen (`…/api/hjem/steder/{sted}/enheter/{id}`) – base + '/api/status' virker som lokalt. */
export function isRelayBase(base: string): boolean { return base.includes('/api/hjem/steder/'); }
// Servert fra Skjold-hjem (hjem.skjold-lab.com/lyd/), ikke fra en enhet: der finnes ikke /api/status på egen adresse.
// Før en enhet er valgt, ga polling mot egen adresse «Får ikke kontakt med hjem.skjold-lab.com (HTTP 404)».
// Settes av lib/hjem (adressen er kjent med en gang, eller skyen svarer på /api/hjem/steder).
let fraSkyen = !isNative && typeof location !== 'undefined' && location.pathname.startsWith('/lyd/');
export function settFraSkyen(v: boolean): void { fraSkyen = v; }
/** Web-UI-et fra skyen uten valgt enhet: ingen grunn til å spørre egen adresse om status. */
export function utenEnhet(base = getBase()): boolean { return fraSkyen && !isRelayBase(base) && !/^https?:/i.test(base); }
/** Fetch-valg for en base: relé mot en annen origin trenger informasjonskapselen fra Cloudflare Access. */
export function credFor(base: string): RequestCredentials { return isRelayBase(base) && /^https?:/i.test(base) ? 'include' : 'same-origin'; }
/** Svar som betyr at Cloudflare Access vil ha innlogging (401/403, omdirigering eller HTML-innloggingsside). */
export function isAccessBlock(r: Response): boolean {
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) return true;
  if (r.redirected && /cloudflareaccess\.com|cdn-cgi\/access/.test(r.url)) return true;
  return false;
}
export function normHost(h: string): string {
  let u = h.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
  if (!/:\d+$/.test(u.replace(/^https?:\/\//i, ''))) u += ':8765';
  return u;
}
export function hostLabel(): string {
  const b = getBase();
  if (isRelayBase(b)) return 'Skjold-hjem';
  if (b) return b.replace(/^https?:\/\//i, '');
  return location.host || 'skjold.local';
}

export interface YubalStatus { konfigurert: boolean; ok: boolean; feil: string; auto: boolean; album: boolean }
export interface PopSang { tittel: string; artist: string; album: string; bilde: string; aar: string }
export interface PopAlbum { tittel: string; artist: string; bilde: string; aar: string }
export interface Populaert { periode: string; navn: string; kilde: string; sanger: PopSang[]; album: PopAlbum[] }
export interface YubalKandidat { vid: string; tittel: string; artist: string; album: string; album_id: string; varighet: string; bilde: string; poeng: number; sikker: boolean }
export interface YubalJobb { id: string; status: string; fremdrift?: number; tittel: string; artist: string; bilde: string; url?: string; q?: string; t?: number }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function req<T>(path: string, init?: RequestInit, base = getBase(), timeoutMs = 6000): Promise<T> {
  const ctl = new AbortController();
  let t = 0;
  // CapacitorHttp sin fetch-erstatning bryr seg ikke om AbortSignal – tidsavbrudd med race i tillegg
  const timeout = new Promise<never>((_, rej) => { t = window.setTimeout(() => { ctl.abort(); rej(new ApiError(0, 'Tidsavbrudd')); }, timeoutMs); });
  try {
    const relay = isRelayBase(base);
    if (utenEnhet(base)) throw new ApiError(0, 'Ingen enhet valgt');
    const r = await Promise.race([fetch(base + path, { cache: 'no-store', ...(relay ? { credentials: credFor(base), redirect: 'manual' as RequestRedirect } : {}), ...init, signal: ctl.signal }), timeout]);
    if (relay && isAccessBlock(r)) throw new ApiError(401, 'Logg inn på Skjold-hjem');
    if (!r.ok) {
      let msg = r.statusText;
      try { const j = (await r.json()) as { error?: string; feil?: string }; if (j.error || j.feil) msg = (j.error || j.feil)!; } catch { /* no body */ }
      throw new ApiError(r.status, msg || 'HTTP ' + r.status);
    }
    return (await r.json()) as T;
  } finally { clearTimeout(t); }
}
const post = <T = Status>(path: string, body: unknown, timeoutMs = 6000) => req<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }, getBase(), timeoutMs);
export { req as apiReq, post as apiPost };   // brukes av screens/platform.tsx (Matter, Skjold Cloud)

export interface SkyStatus { koblet: boolean; sted?: string | null; stedNavn?: string | null; aktivHoved?: string | null; erHoved?: boolean; tilkoblet?: boolean; error?: string }
export interface RemoteStatus { enabled: boolean; host: string; master: boolean; active: boolean; installed: boolean; busy: boolean; log: string; has_token: boolean }
/** GET/POST /api/update: installert og nyeste skjold-v*-utgivelse, og oppdatering fra appen (git pull + update.sh). */
export type UpdateInfo = { current: string | null; version: string; latest: string | null; available: boolean; running: boolean; result: string | null; log: string[]; can_update: boolean; error: string | null; channel?: string; can_rollback?: boolean; rolled_back?: string | null };

/** Plugins (GET/POST /api/plugins): Skjold-egne kjører i daemonen, Lyrion-plugins installeres i Lyrion. */
export interface Plugin { id: string; name: string; src: 'skjold' | 'lyrion' | 'kommer'; cat: string; desc: string; enabled: boolean; status: string; cfg: Record<string, any>; url?: string }
export interface PlacementSpeaker { name: string; host: string; channel: 'L' | 'R' | 'both'; role: string }
export interface PlacementResult {
  mode: 'phone' | 'devices'; speakers: PlacementSpeaker[]; warning?: string; offset_cm?: number;
  arrivals?: { t_ms: number | null; level_db: number | null; snr_db: number }[];
  align?: { delay_ms: number; gain_db: number; rel_cm: number | null }[];
  positions?: [number, number][]; angles?: number[]; trims?: { dist_m: number; delay_ms: number; gain_db: number }[];
  roles?: Record<string, { index: number; dev_deg: number }>; listener_measured?: boolean;
}
export interface Placement { enabled: boolean; layout: '2.0' | '3.0' | '5.1'; speakers: PlacementSpeaker[]; speakers_eff: PlacementSpeaker[]; trims: Record<string, { delay_ms: number; gain_db: number }>; measured: number; last: PlacementResult | Record<string, never> }
export interface PluginsResp { plugins: Plugin[]; sleep: number; on: number }
export interface Lyrics { enabled: boolean; found: boolean; plain?: string; synced?: { t: number; l: string }[]; title?: string; artist?: string; position?: number; instrumental?: boolean; error?: string | null }
export interface HistItem { t: number; title: string; artist: string; album: string; input: string; source: string; station: string; cover: string }
export interface Recording { name: string; size: number; t: number; recording: boolean; songs?: number | null }
export interface RecSong { artist: string; title: string; dur?: number; t: number; channel: string; file?: string; where?: 'smb' | 'lokalt'; status: 'ok' | 'duplikat' | 'feil'; error?: string }
export interface RecPayload { items: Recording[]; dir: string; songs?: RecSong[]; programs?: import('../screens/programs').Program[]; feed?: string; smb?: { set: boolean; ok: boolean; msg: string; share: string }; error?: string }
export interface SnapClient { id: string; name: string; connected: boolean; latency: number; volume: number; muted: boolean }
/** Music Assistant (/api/ma/*) og NRK på forespørsel (/api/nrk/*). */
export interface MaItem { uri: string; kind: string; id: string; name: string; artist: string; album: string; duration: number; image: string; provider: string; year?: number | null }
export type MaSearch = Record<'tracks' | 'albums' | 'artists' | 'playlists' | 'radio' | 'podcasts' | 'audiobooks', MaItem[]>;
export interface MaStatus { configured: boolean; ok: boolean; version?: string; player?: string | null; player_id?: string | null; players?: { id: string; name: string }[]; error?: string }
export interface NrkSeries { id: string; title: string; subtitle: string; image: string; kind: 'series' | 'podcast' }
export interface NrkEpisode { id: string; title: string; subtitle: string; date: string; duration: number; image: string; series: string; podcast: boolean; pos?: number; heard?: boolean }
export interface NrkProg { id: string; title?: string; series?: string; image?: string; pos: number; dur?: number; t?: number }
/** GET /api/musikk: Skjold Musikk slik enheten ser den. kilde: skjold-cloud (automatisk) eller innlogging (fra appen). */
export interface MusikkStatus { available?: boolean; koblet: boolean; kilde: '' | 'skjold-cloud' | 'innlogging'; fra: string; url: string; navn: string; bruker: string; versjon: string; podme: boolean; lyrion: string; manuell: boolean; i_hjem: boolean; feil: string; error?: string }

/** Podkaster (/api/pod/*): Apple Podcasts-katalogen, NRK og egne RSS-adresser. id: apple:123 | nrk:serie | rss:https://… | podme:123 */
export interface PodShow { id: string; title: string; author: string; image: string; genre?: string; src: 'apple' | 'nrk' | 'rss' | 'podme'; kind?: string }
export interface PodEpisode { id: string; url?: string; title: string; date: string; ts?: number; duration: number; image: string; description?: string; show: string; pid?: string; nrk?: boolean; podcast?: boolean; pos?: number; heard?: boolean }
export interface PodProg { id: string; title?: string; series?: string; image?: string; url?: string; pid?: string; pos: number; dur?: number; t?: number }
export interface HomeKitInfo { enabled: boolean; available: boolean; running: boolean; paired: boolean; pin: string; setup_uri: string; port: number; error: string | null }
/** Skjold Kassett (/api/nfc/*): kassetter med NFC-brikke, koblet til det som skal spilles. */
export type NfcHandling = 'preset' | 'play_url' | 'nrk' | 'ma_uri' | 'navidrome_album' | 'navidrome_playlist' | 'navidrome_song' | 'navidrome_artist' | 'routine' | 'album';
export interface NfcLosning { kilde: 'navidrome' | 'ytmusic' | 'ma'; id?: string; uri?: string; navn?: string; artist?: string; t?: number }
export interface NfcAlbum { artist: string; album: string }
/** Kassett-Wrapped (GET /api/nfc/stats). Tider i sekunder (unix). */
export interface NfcStatRad { uid: string; navn: string; undertittel: string; omslag: string; laget: number; sist: number; finnes: boolean; fra?: string; spilt?: number; lyttetid?: number; kilde?: string; uker_siden?: number; aldri?: boolean }
export interface NfcStats { periode: string; glemt_uker: number; totalt: { spilt: number; lyttetid: number; kassetter: number; brukt: number }; topp: NfcStatRad[]; alle: NfcStatRad[]; glemte: NfcStatRad[]; aldri_brukt: number; per_maned: { mnd: string; spilt: number }[]; kilder: { kilde: string; spilt: number }[]; favoritt: NfcStatRad | null }
/** Delingskode for kassetter (POST /api/nfc/share). sky = kort kode via Skjold Cloud (kryptert, 14 dager). */
export interface NfcDeling { kode: string; lenke: string; web: string; delt: number; hoppet_over: number; sky: boolean; utloper?: number }
/** Ventende kassett: et album fra import, eller en delt kassett (handling/verdi/navn, «fra» = avsender). */
export interface NfcVentende { artist?: string; album?: string; handling?: NfcHandling; verdi?: unknown; navn?: string; undertittel?: string; fra?: string }
export interface NfcOppsett { ventende: NfcVentende[]; paret: string; koble_ventende: boolean; enheter?: { navn: string; her: boolean }[] }
export interface NfcCard { uid?: string; navn: string; handling: NfcHandling; verdi: unknown; rom: string[]; volum: number | null; ved_uttak: 'pause' | 'ingenting'; omslag: string; undertittel: string; spilt?: number; sist?: number; losning?: NfcLosning; fra?: string }
export interface NfcSpiller { navn: string; ip: string; sist: number; sist_brikke: number; sist_uid: string; aktiv: boolean }
export interface NfcStatus { spillere?: NfcSpiller[]; andre_spillere?: { enhet: string; base: string; spillere: NfcSpiller[] }[]; learning: boolean; learn_until: number; last: { uid: string; t: number; known: boolean; navn: string }; active: string; cards: NfcCard[]; ventende?: NfcVentende[]; paret?: string; koble_ventende?: boolean }
export interface Spoler { 'på': boolean; fart: number; spol: number; bare_kassett: boolean; vent?: number; modus?: 'spill' | 'spol' | 'tilbake' | 'stopp'; rps?: number }
export interface Routine { id: string; navn: string; ikon?: string }
/** S1 rev F – GET /api/s1f/pins (pi/skjold_s1f.py: pinne_regler, pin_bruk). Funksjon-id = «seksjon.nøkkel» i s1f_pins.yaml. */
export type S1fTildeling = Record<string, number | null>;
export interface S1fFunksjon { id: string; navn: string; gruppe: string }
export interface S1fHeaderPinne { fys: number; type: '3V3' | '5V' | 'GND' | 'gpio' | 'id'; gpio: number | null }
export interface S1fRegler {
  header: S1fHeaderPinne[]; reservert: Record<string, string>; lydkort_fys: number[]; varsel: Record<string, string>;
  alt: Record<string, string>; funksjoner: S1fFunksjon[]; viktige: string[];
}
export interface S1fPins {
  fil: string; egen_fil: string; overstyrt: boolean; pinner: S1fTildeling; aktive: S1fTildeling | null; standard: S1fTildeling | null;
  maskinvarefeil: string[]; regler: S1fRegler;
}
export interface S1fLagret { ok: boolean; feil: string[]; advarsler: string[]; pinner: S1fTildeling; fil: string; restart: boolean }
export const api = {
  nfc: () => req<NfcStatus>('/api/nfc'),
  nfcSave: (c: NfcCard) => post<{ card: NfcCard; cards: NfcCard[] }>('/api/nfc/cards', c),
  nfcDelete: (uid: string) => req<{ ok: boolean; cards: NfcCard[] }>('/api/nfc/cards/' + encodeURIComponent(uid), { method: 'DELETE' }),
  nfcLearn: (kort: Partial<NfcCard> | null, timeout = 60) => post<{ learning: boolean }>('/api/nfc/learn', { timeout, kort }),
  nfcLearnStop: () => post<{ learning: boolean }>('/api/nfc/learn', { stop: true }),
  spoler: () => req<Spoler>('/api/nfc/spoler'),
  nfcOppsett: () => req<NfcOppsett>('/api/nfc/oppsett'),
  nfcSettOppsett: (b: Partial<NfcOppsett>) => post<NfcOppsett>('/api/nfc/oppsett', b),
  nfcImport: (tekst: string) => post<NfcOppsett & { lagt_til: number; hoppet_over: number }>('/api/nfc/import', { tekst }),
  nfcSok: (q: string) => req<{ treff: (NfcAlbum & { kilde: string })[] }>('/api/nfc/sok?q=' + encodeURIComponent(q)),
  nfcFinn: (artist: string, album: string) => req<{ losning: NfcLosning | null; kilde: string }>(`/api/nfc/finn?artist=${encodeURIComponent(artist)}&album=${encodeURIComponent(album)}`),
  spolerSett: (b: Partial<Spoler>) => post<Spoler>('/api/nfc/spoler', b),
  nfcStats: (periode: 'uke' | 'mnd' | 'år' | 'alt' = 'år', glemt = 8) => req<NfcStats>(`/api/nfc/stats?periode=${encodeURIComponent(periode)}&glemt=${glemt}`),
  nfcShare: (uids: string[], sky: boolean) => post<NfcDeling>('/api/nfc/share', { uids, sky }),
  nfcShareImport: (kode: string) => post<NfcOppsett & { lagt_til: number; hoppet_over: number; fra: string }>('/api/nfc/share/import', { kode }),
  routines: () => req<{ routines?: Routine[] } | Routine[]>('/api/routines'),
  homekit: () => req<HomeKitInfo>('/api/homekit'),
  maStatus: () => req<MaStatus>('/api/ma/status', undefined, undefined, 12000),
  /** yubal: last ned det du ikke har, rett inn i Navidrome-biblioteket (pi/skjold_yubal.py) */
  yubalStatus: () => req<YubalStatus>('/api/yubal/status', undefined, undefined, 8000),
  yubalHent: (q: string) => post<YubalJobb>('/api/yubal/hent', { q }),
  yubalHentValgt: (k: YubalKandidat) => post<YubalJobb>('/api/yubal/hent', { vid: k.vid, album_id: k.album_id, tittel: k.tittel, artist: k.artist, album: k.album, bilde: k.bilde }),
  yubalAlbum: (b: { album_id?: string; album?: string; artist?: string; bilde?: string }) => post<YubalJobb>('/api/yubal/album', b),
  populaert: (periode: string) => req<Populaert>('/api/populaert?periode=' + encodeURIComponent(periode), undefined, undefined, 25000),
  yubalKandidater: (q: string) => req<{ kandidater: YubalKandidat[]; sikker: YubalKandidat | null; error?: string }>('/api/yubal/kandidater?q=' + encodeURIComponent(q), undefined, undefined, 15000),
  yubalJobber: () => req<{ jobber: YubalJobb[]; error?: string }>('/api/yubal/jobber', undefined, undefined, 8000),
  maDiscover: () => req<{ found: string[] }>('/api/ma/discover', undefined, undefined, 10000),
  maSearch: (q: string) => req<MaSearch>('/api/ma/search?q=' + encodeURIComponent(q), undefined, undefined, 15000),
  maLibrary: (kind: string, q = '') => req<MaItem[]>('/api/ma/library/' + kind + (q ? '?q=' + encodeURIComponent(q) : ''), undefined, undefined, 15000),
  maRecent: () => req<{ items: MaItem[] }>('/api/ma/recent', undefined, undefined, 15000),
  maTracks: (uri: string) => req<{ item: MaItem; tracks: MaItem[] }>('/api/ma/tracks?uri=' + encodeURIComponent(uri), undefined, undefined, 15000),
  maPlay: (uri: string, enqueue: 'play' | 'next' | 'add' = 'play') => post<{ ok: boolean }>('/api/ma/play', { uri, enqueue }),
  nrkSearch: (q: string) => req<{ series: NrkSeries[]; episodes: NrkEpisode[] }>('/api/nrk/search?q=' + encodeURIComponent(q), undefined, undefined, 12000),
  nrkPopular: () => req<{ series: NrkSeries[] }>('/api/nrk/popular', undefined, undefined, 12000),
  nrkSeries: (id: string, kind = '') => req<NrkSeries & { episodes: NrkEpisode[] }>('/api/nrk/series/' + encodeURIComponent(id) + (kind ? '?kind=' + kind : ''), undefined, undefined, 15000),
  nrkContinue: () => req<{ items: NrkProg[] }>('/api/nrk/continue'),
  nrkPlay: (e: { id: string; title?: string; series?: string; image?: string; duration?: number; podcast?: boolean; restart?: boolean; player?: string }) => post<{ ok: boolean; resume: number }>('/api/nrk/play', e),
  /** Grupper (Lyrion-synk): denne enheten leder, members er adressene til de andre rommene. [] løser opp. */
  groupGet: () => req<{ leader: string; followers: string[]; bases: string[] }>('/api/group', undefined, undefined, 15000),
  group: (members: string[]) => req<{ ok: boolean; members: { base: string; name?: string; ok: boolean; error?: string }[] }>('/api/group', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ members }) }, undefined, 60000),
  podGenres: () => req<{ genres: { id: number; name: string }[] }>('/api/pod/genres'),
  podTop: (genre = 0) => req<{ shows: PodShow[] }>('/api/pod/top?genre=' + genre, undefined, undefined, 15000),
  podSearch: (q: string) => req<{ shows: PodShow[] }>('/api/pod/search?q=' + encodeURIComponent(q), undefined, undefined, 15000),
  podShow: (id: string, fresh = false) => req<PodShow & { description: string; fav: boolean; episodes: PodEpisode[] }>('/api/pod/show?id=' + encodeURIComponent(id) + (fresh ? '&fresh=1' : ''), undefined, undefined, 20000),
  podFavs: () => req<{ items: PodShow[] }>('/api/pod/favs'),
  podFav: (b: { add?: Partial<PodShow>; remove?: string }) => post<{ items: PodShow[] }>('/api/pod/favs', b),
  podNew: () => req<{ items: PodEpisode[] }>('/api/pod/new', undefined, undefined, 30000),
  podContinue: () => req<{ items: PodProg[] }>('/api/pod/continue'),
  podme: () => req<{ configured: boolean; ok?: boolean; user?: string; shows?: number; error?: string; via?: 'musikk' | 'egen' }>('/api/pod/podme', undefined, undefined, 30000),
  /** Skjold Musikk (pi/skjold_musikk.py): status uten tokens. Finnes via Skjold Cloud eller innloggingen appen ga enheten. */
  musikk: () => req<MusikkStatus>('/api/musikk', undefined, undefined, 15000),
  musikkSett: (b: { url: string; token: string; fra?: string } | { glem: true } | { hei: true }) => post<MusikkStatus>('/api/musikk', b, 30000),
  podPlay: (e: { id?: string; url: string; title?: string; show?: string; image?: string; duration?: number; pid?: string; restart?: boolean; start?: number; player?: string }) => post<{ ok: boolean; resume: number }>('/api/pod/play', e),
  setHomekit: (b: { enabled?: boolean; reset?: boolean }) => post<HomeKitInfo>('/api/homekit', b),
  sky: () => req<SkyStatus>('/api/sky'),
  cloudStatus: () => req<{ enabled: boolean; sist_synk: number }>('/api/cloud'),
  skyKobl: (kode: string) => post<SkyStatus>('/api/sky', { kode }, 22000),
  skyKobleFra: () => post<SkyStatus>('/api/sky', { koble_fra: true }),
  remote: () => req<RemoteStatus>('/api/remote'),
  plugins: () => req<PluginsResp>('/api/plugins'),
  setPlugin: (id: string, b: Record<string, unknown>) => post<PluginsResp>('/api/plugins/' + id, b),
  lyrics: () => req<Lyrics>('/api/lyrics', undefined, undefined, 12000),
  history: () => req<{ enabled: boolean; items: HistItem[] }>('/api/history'),
  recordings: () => req<RecPayload>('/api/recordings'),
  recPost: (b: Record<string, unknown>) => post<RecPayload>('/api/recordings', b),
  recShares: (q: Record<string, string>) => post<{ shares: string[] }>('/api/recordings', { smb_shares: q }),
  snapcast: (b?: Record<string, unknown>) => (b ? post<{ ok: boolean; error?: string; clients: SnapClient[]; role: string }>('/api/snapcast', b) : req<{ ok: boolean; error?: string; clients: SnapClient[]; role: string }>('/api/snapcast')),
  roomeqSweep: (b: { level?: number; delay?: number }) => post<{ f1: number; f2: number; dur: number; sr: number; delay: number }>('/api/roomeq/sweep', b),
  xtcTest: () => post<{ ok: boolean; dur: number }>('/api/xtc/test', {}),
  placement: () => req<Placement>('/api/placement'),
  setPlacement: (b: Record<string, unknown>) => post<Placement>('/api/placement', b),
  placementStart: () => post<{ start_at: number; now: number; n: number; record_s: number }>('/api/placement/start', {}),
  placementAnalyze: (pcm: Int16Array, sr: number, n: number, skip: number) =>
    req<PlacementResult>(`/api/placement/analyze?sr=${sr}&n=${n}&skip=${skip.toFixed(3)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: pcm.buffer as ArrayBuffer }, undefined, 60000),
  placementDevices: () => req<PlacementResult>('/api/placement/devices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }, undefined, 60000),
  placementApply: () => post<{ ok: boolean; trims: Record<string, { delay_ms: number; gain_db: number }>; remote: { host: string; ok: boolean }[] }>('/api/placement/apply', {}),
  subwave: (health = false) => req<Record<string, any>>('/api/subwave' + (health ? '?health=1' : ''), undefined, undefined, 15000),
  subwavePost: (b: Record<string, unknown>) => post<Record<string, any>>('/api/subwave', b),
  subwaveAt: (station: number, health = false) => req<Record<string, any>>('/api/subwave?station=' + station + (health ? '&health=1' : ''), undefined, undefined, 15000),
  setRemote: (b: { enable: boolean; token?: string; host?: string }) => post<RemoteStatus>('/api/remote', b),
  status: () => req<Status>('/api/status'),
  statusAt: (base: string, timeoutMs = 2500) => req<Status>('/api/status', undefined, base, timeoutMs),
  /** Andre Skjold-enheter enheten ser på LAN-et (mDNS) – også de nettleseren aldri har vært innom. */
  peers: () => req<{ peers: { id?: string; navn?: string; base: string }[] }>('/api/peers', undefined, getBase(), 3000),
  power: (on: boolean) => post('/api/power', { on }),
  toggle: () => post('/api/toggle', {}),
  input: (input: InputId) => post('/api/input', { input }),
  volume: (volume: number) => post('/api/volume', { volume }),
  volumeDelta: (delta: number) => post('/api/volume', { delta }),
  mute: (mute: boolean) => post('/api/mute', { mute }),
  btPairing: () => post('/api/bt', { pairing: true }),
  btForget: () => post('/api/bt', { forget: true }),
  settingsReset: () => post<{ settings: Record<string, unknown> }>('/api/settings/reset', {}),
  /** S1 rev F: GPIO-pinnene (pinne-editoren). Bare på hjemmenettet og bare med KI_AMP_BOARD=s1f. */
  s1fPins: () => req<S1fPins>('/api/s1f/pins'),
  /** Validerer og skriver /etc/skjold/s1f_pins.yaml; ki-amp starter på nytt like etter svaret. */
  s1fPinsSave: (pinner: S1fTildeling) => post<S1fLagret>('/api/s1f/pins', { pinner }),
  /** Sletter /etc/skjold/s1f_pins.yaml (standardpinnene) og starter ki-amp på nytt. */
  s1fPinsReset: () => post<{ ok: boolean; slettet: boolean; restart: boolean }>('/api/s1f/pins/reset', {}),
  loudness: (on?: boolean, level?: number) => post('/api/loudness', { ...(on !== undefined ? { on } : {}), ...(level !== undefined ? { level } : {}) }),
  transport: (action: 'play' | 'pause' | 'playpause' | 'next' | 'previous' | 'stop') => post('/api/transport', { action }),
  /** Spol til `pos` sekunder (Lyrion-strømmer med varighet – Navidrome, YouTube Music, bibliotek – og Plex). */
  seek: (pos: number) => post('/api/seek', { pos }),
  voice: (b: { on?: boolean; profile?: string; say?: string }) => post('/api/voice', b),
  presets: () => req<PresetsResp>('/api/presets'),
  addPreset: (b: { title: string; url: string; genre?: string; image?: string }) => post<PresetsResp>('/api/presets', b),
  orderPresets: (order: number[]) => post<PresetsResp>('/api/presets/order', { order }),
  deletePreset: (n: number) => req<PresetsResp>('/api/presets/' + n, { method: 'DELETE' }),
  playFav: (n: number) => post('/api/presets/' + n + '/play', {}),
  radioSearch: (q: string) => req<{ norway: Station[]; world: Station[]; offline?: boolean }>('/api/radio/search?q=' + encodeURIComponent(q), undefined, getBase(), 12000),
  radioBrowse: () => req<{ shelves: Shelf[]; offline?: boolean }>('/api/radio/browse', undefined, getBase(), 12000),
  recent: () => req<{ items: { key: string; t: number; title: string; sub: string; kind: string; input: InputId; station: boolean; image: string; replay: boolean }[] }>('/api/recent'),
  recentPlay: (key: string) => post('/api/recent/play', { key }),
  radioPlay: (b: { url: string; title: string; image?: string; genre?: string; track?: string; artist?: string; album?: string; duration?: number; source?: string }) => post('/api/radio/play', b),
  playPreset: (n: number) => post('/api/preset', { n }),
  savePreset: (n: number) => post('/api/preset', { n, save: true }),
  setPresets: (presets: (FullPreset | null)[]) => post<{ presets: (FullPreset | null)[]; active: number }>('/api/presets', { presets }),
  importPresets: () => post<{ presets: (FullPreset | null)[]; active: number }>('/api/presets', { import: true }),
  autoInput: (on: boolean) => post('/api/auto_input', { on }),
  mix: (on: boolean) => post('/api/mix', { on }),
  usbsw: (pc: 1 | 2) => post('/api/usbsw', { pc }),
  level: (source: LevelSource, level: number) => post('/api/level', { source, level }),
  hpAutomute: (on: boolean) => post('/api/hp_automute', { on }),
  speakerRelay: (on: boolean) => post('/api/speaker_relay', { on }),
  headphones: (on: boolean) => post('/api/headphones', { on }),
  // Nytt endepunkt (legges til i daemonen): GET/POST /api/settings
  getSettings: () => req<{ settings: Record<string, unknown>; applied?: string[]; schema_version: number }>('/api/settings'),
  setSettings: (patch: Record<string, unknown>) => post<{ settings: Record<string, unknown>; applied?: string[]; schema_version: number }>('/api/settings', patch),
  // Oppsett: Wi-Fi via NetworkManager (nmcli) og høyttalertest (aplay) – nyere daemon; eldre svarer 404
  update: (check = true) => req<UpdateInfo>('/api/update' + (check ? '' : '?check=0'), undefined, getBase(), 15000),
  rollback: () => req<UpdateInfo>('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"rollback":true}' }, getBase(), 15000),
  startUpdate: () => req<UpdateInfo>('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }, getBase(), 15000),
  wifiScan: () => req<{ networks: { ssid: string; security?: string; signal?: number; active?: boolean }[] }>('/api/wifi', undefined, getBase(), 25000),
  wifiConnect: (ssid: string, psk: string, hidden = false, security?: 'wpa2' | 'wpa3' | 'open') => req<{ ok: boolean }>('/api/wifi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ssid, psk, hidden, ...(security ? { security } : {}) }) }, getBase(), 50000),
  speakerTest: (channel: 'L' | 'R') => post<{ ok: boolean }>('/api/test', { channel }),
  reboot: (poweroff = false) => post<{ ok: boolean }>('/api/reboot', poweroff ? { poweroff: true } : {}),
  factoryReset: () => post<{ ok: boolean }>('/api/reset', {}),
  forgetBt: () => post<{ ok: boolean }>('/api/bt', { forget: true })
};

/** Kanallogo servert av Skjold selv (/api/logo?k=…): samme opphav som API-et, så den virker også over fjernstyring/relé
 *  og uten blandet innhold. Gjøres absolutt mot aktiv enhet. */
export function logoUrl(logo?: string | null): string {
  if (!logo) return '';
  return /^https?:\/\//i.test(logo) ? logo : getBase() + logo;
}

/** Omslag: cover_url fra daemonen (cache-bust med bildets hash), ellers eldre «cover»-felt. */
export function coverUrl(st: Status | null): string | null {
  if (!st) return null;
  // Radio: kanallogoen først – Lyrion sender ellers sitt eget generiske radioikon som omslag.
  if (st.input === 'radio' && !st.source_label && !(st.cover && st.lyrion_track)) {
    const im = st.radio_now?.logo ? logoUrl(st.radio_now.logo) : st.radio_now?.image ?? '';
    if (/^(https?:\/\/|\/)/i.test(im)) return im;
  }
  const u = st.cover_url ?? '';
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith('/')) return getBase() + u;
  if (!st.cover) { const im = st.input === 'radio' ? (st.radio_now?.logo ? logoUrl(st.radio_now.logo) : st.radio_now?.image ?? '') : ''; return /^(https?:\/\/|\/)/i.test(im) ? im : null; }   // kanallogo når Lyrion ikke har bilde
  if (/^https?:\/\//i.test(st.cover)) return st.cover;
  return getBase() + '/api/cover?v=' + encodeURIComponent(st.cover);
}

/**
 * Rask sjekk om det svarer en Skjold på base (brukes av søket). I appen går den rett via CapacitorHttp med korte
 * tidsavbrudd på tilkoblingen, så et /24-søk ikke henger på adresser som ikke finnes.
 */
export async function probe(base: string, timeoutMs = 1500): Promise<Status | null> {
  try {
    if (isNative) {
      const r = await Promise.race([
        CapacitorHttp.request({ url: base + '/api/status', method: 'GET', connectTimeout: timeoutMs, readTimeout: timeoutMs + 500, responseType: 'json' }),
        new Promise<null>((res) => setTimeout(() => res(null), timeoutMs + 800))
      ]);
      if (!r || r.status !== 200) return null;
      const d = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as Status;
      return d && typeof d === 'object' && 'volume' in d && 'input' in d ? d : null;
    }
    const d = await req<Status>('/api/status', undefined, base, timeoutMs);
    return d && 'volume' in d ? d : null;
  } catch { return null; }
}

export interface Release { tag: string; name: string; date: string; notes: string[]; url: string; prerelease: boolean; size: string }
export const REPO = 'SebastianKristo/skjold';
/** skjold-v*-utgivelsene ligger i samle-repoet skjold, med pult-forsterker som reserve til overgangen er ferdig.
 *  Begge spørres; samme tagg kan stå to ganger (skjold først). */
export const RELEASE_REPOS = [REPO, 'SebastianKristo/pult-forsterker'];

/** skjold-v*-utgivelsene (uten utkast) fra RELEASE_REPOS, høyeste versjon først, så ingenting går bakover om det ene
 *  repoet henger etter. Et repo som ikke svarer hoppes over; svarer ingen, kastes den første feilen (404 gir tom liste). */
export async function fetchSkjoldReleases(timeoutMs = 8000): Promise<Record<string, unknown>[]> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const svar = await Promise.allSettled(RELEASE_REPOS.map(async (repo, i) => {
      // i skjold ligger mange andre utgivelser (lab-v*, *-latest), derfor 100 per side der
      const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=${i === 0 ? 100 : 30}`, { headers: { Accept: 'application/vnd.github+json' }, signal: ctl.signal });
      if (r.status === 404) return [];
      if (!r.ok) throw new ApiError(r.status, 'GitHub svarte ' + r.status);
      const j = (await r.json()) as unknown;
      return Array.isArray(j) ? (j as Record<string, unknown>[]) : [];
    }));
    const ok = svar.filter((x): x is PromiseFulfilledResult<Record<string, unknown>[]> => x.status === 'fulfilled');
    if (!ok.length) throw (svar[0] as PromiseRejectedResult).reason;
    const tag = (x: Record<string, unknown>) => String(x['tag_name'] ?? '');
    return ok.flatMap((x) => x.value)
      .filter((x) => !x['draft'] && tag(x).startsWith('skjold-v'))
      .sort((x, y) => cmpVersion(tag(y).slice(8), tag(x).slice(8)));   // stabil sortering: skjold først ved lik versjon
  } finally { clearTimeout(t); }
}

export async function fetchLatestRelease(includePre: boolean): Promise<Release | null> {
  const rel = (await fetchSkjoldReleases()).find((x) => includePre || !x['prerelease']);
  if (!rel) return null;
  const assets = (rel['assets'] as { size?: number }[] | undefined) ?? [];
  const bytes = assets.reduce((a, x) => a + (x.size ?? 0), 0);
  const body = String(rel['body'] ?? '');
  const notes = body.split(/\r?\n/).map((l) => l.replace(/^[-*•]\s*/, '').trim()).filter((l) => l && !l.startsWith('#')).slice(0, 6);
  return {
    tag: String(rel['tag_name']), name: String(rel['name'] || rel['tag_name']),
    date: String(rel['published_at'] ?? '').slice(0, 10), notes, url: String(rel['html_url'] ?? `https://github.com/${REPO}/releases`),
    prerelease: !!rel['prerelease'], size: bytes ? (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB' : ''
  };
}

/** Sammenlign "v1.2.3" / "2.0" – returnerer >0 hvis a er nyere enn b. */
export function cmpVersion(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10)), pb = b.replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    if (x !== y) return x - y;
  }
  return 0;
}
