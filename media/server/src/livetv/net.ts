/**
 * Nettet for Direkte-TV: hvor Skjold-serveren henter en kanal fra (docs/DIREKTE-TV.md § Utgang via en annen Skjold-node).
 *
 * Standard er rett fra denne serveren. En kanal, en kanalgruppe (f.eks. «Sverige – SVT») eller en egen kilde kan i
 * stedet hentes gjennom en annen Skjold-node – videresendingen i Skjold Backup (backup/videresend.js), f.eks. på hytta
 * i Sverige over Tailscale. Da går ALT for kanalen gjennom noden: oppslaget hos kringkasteren, hovedlisten,
 * medielistene, nøkkelen og segmentene. Noden krever et delt token og godtar bare HTTPS GET mot vertsnavnene eieren
 * har tillatt der. DRM omgås ikke: SAMPLE-AES, FairPlay og Widevine spilles ikke uansett hvor strømmen hentes fra.
 *
 *   GET <node>/api/videresend?u=<https-adresse>      Authorization: Bearer <token>
 *     → svaret fra kilden, strømmet rett gjennom. x-skjold-videresend: ok, x-skjold-url: adressen etter omdirigeringer.
 *     → nodens egne feil: x-skjold-videresend: feil og { error } (401 token, 403 vert ikke tillatt, 503 slått av)
 *   GET <node>/api/videresend/status                 Authorization: Bearer <token>
 *     → { ok, navn, versjon, land, landNavn, verter }
 */
import crypto from 'node:crypto';
import { HttpError, badRequest } from '../util/misc.js';
import { defaultFetcher, fetchHeaders, readFetched, userAgentFor, type Fetcher } from './hls.js';
import { presetById, PRESET_GROUPS } from './presets.js';
import { meta, setMeta, type ChannelRow } from './store.js';

const UA = 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)';


/** Forklarer hvorfor fetch mot noden feilet: «fetch failed» alene sier ingenting, årsaken ligger i e.cause. */
export function nodeNetError(e: any): string {
  if (e?.name === 'TimeoutError') return 'svarte ikke i tide – brannmur eller feil port?';
  const c = e?.cause ?? {};
  const code = String(c.code ?? c.errno ?? '');
  const host = c.hostname ? ` ${c.hostname}` : '';
  switch (code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `fant ikke navnet${host} – Docker-containeren bruker ikke Tailscales DNS; bruk 100.x.y.z-adressen i stedet for navnet`;
    case 'ECONNREFUSED':
      return 'noden nektet tilkoblingen – riktig port? (8091 i LXC, 8090 hvis Backup kjører i Docker), og er Skjold Backup oppdatert?';
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
      return 'ingen vei til noden – containeren når ikke Tailscale-nettet (prøv nettverksmodus «host», eller la Tailscale kjøre i containeren)';
    case 'ETIMEDOUT':
    case 'UND_ERR_CONNECT_TIMEOUT':
      return 'tidsavbrudd ved tilkobling – containeren når trolig ikke Tailscale-nettet, eller ACL-en stenger porten';
    case 'ECONNRESET':
      return 'tilkoblingen ble brutt';
    default:
      return code ? `${code}${c.message ? `: ${c.message}` : ''}` : String(e?.message ?? e);
  }
}

export const RELAY_PATH = '/api/videresend';
/** Overskriftene noden sender videre til kilden (resten slipper den ikke gjennom). */
export const RELAY_HEADERS = ['range', 'origin', 'referer', 'user-agent', 'accept', 'authorization'];
/** Verdien i kanal-overstyringen som betyr «rett fra denne serveren», selv om gruppen går via en node */
export const DIRECT = 'direkte';

export interface Relay {
  id: string;
  /** Navnet eieren ser, f.eks. «Hytta» */
  name: string;
  /** Adressen over Tailscale, f.eks. http://hytta.tailnet-navn.ts.net:8091 */
  url: string;
  token: string;
  /** Landet noden så ut til å stå i ved siste «Test forbindelse» (ISO 3166, f.eks. SE) */
  country: string | null;
  checkedAt: string | null;
}

export interface RelayRoutes {
  /** Kanalgruppe (no, se, dk, int, pluto) → node */
  groups: Record<string, string>;
  /** Egen kilde (id) → node */
  sources: Record<string, string>;
  /** Kanal (id) → node, eller «direkte» */
  channels: Record<string, string>;
}

export const relays = (): Relay[] => meta<Relay[]>('relays', []);
export const relayById = (id: string | null | undefined) => (id ? relays().find((r) => r.id === id) ?? null : null);
export const relayRoutes = (): RelayRoutes => ({ groups: {}, sources: {}, channels: {}, ...meta<Partial<RelayRoutes>>('relayRoutes', {}) });
export const setRelayRoutes = (r: RelayRoutes) => setMeta('relayRoutes', r);

/** Ren: hvilken node en kanal går gjennom (kanal → gruppe/kilde), null = rett fra serveren. */
export function routeFor(row: Pick<ChannelRow, 'id' | 'preset_id' | 'source_id'>, routes: RelayRoutes, list: Relay[]): Relay | null {
  const pick = (id: string | undefined) => (id ? list.find((r) => r.id === id) ?? null : null);
  if (Object.prototype.hasOwnProperty.call(routes.channels, row.id)) {
    const v = routes.channels[row.id];
    return v === DIRECT ? null : pick(v);
  }
  const p = presetById(row.preset_id);
  return p ? pick(routes.groups[p.group]) : pick(routes.sources[row.source_id]);
}

export const relayFor = (row: Pick<ChannelRow, 'id' | 'preset_id' | 'source_id'>) => routeFor(row, relayRoutes(), relays());
export const relayForGroup = (group: string) => relayById(relayRoutes().groups[group]);

/** Når den første noden legges til: SVT-kanalene går gjennom den (SVT er sperret utenfor Sverige). */
export const DEFAULT_RELAY_GROUPS = ['se'];

// ---------------------------------------------------------------- validering (eksportert for testene)

export function validRelayUrl(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw badRequest('Adressen til noden mangler');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw badRequest('Adressen til noden er ikke gyldig');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw badRequest('Adressen må begynne med http:// eller https://');
  if (u.username || u.password) throw badRequest('Ikke legg brukernavn eller passord i adressen – bruk tokenet');
  if (u.search || u.hash) throw badRequest('Adressen skal ikke ha ? eller #');
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}`;
}

export function validRelayToken(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < 16) throw badRequest('Tokenet må ha minst 16 tegn (kopier det fra Skjold Backup på noden)');
  if (s.length > 200 || !/^[\x21-\x7e]+$/.test(s)) throw badRequest('Tokenet kan ikke ha mellomrom eller spesialtegn utenom vanlige ASCII-tegn');
  return s;
}

export function validRouteKey(kind: unknown, key: unknown): { kind: keyof RelayRoutes; key: string } {
  const k = kind === 'group' ? 'groups' : kind === 'source' ? 'sources' : kind === 'channel' ? 'channels' : null;
  if (!k) throw badRequest('kind må være group, source eller channel');
  const s = typeof key === 'string' ? key.trim() : '';
  if (!s || s.length > 100) throw badRequest('Mangler gruppe, kilde eller kanal');
  if (k === 'groups' && !PRESET_GROUPS.some((g) => g.id === s)) throw badRequest(`Ukjent kanalgruppe: ${s}`);
  return { kind: k, key: s };
}

export const newRelayId = () => `n_${crypto.randomBytes(5).toString('hex')}`;

// ---------------------------------------------------------------- henting gjennom noden

export class RelayError extends Error {}

export type FetchJson = (url: string, headers?: Record<string, string>) => Promise<{ status: number; json: unknown }>;
/** Som fetch, men svaret kan komme gjennom en node (Response.url er da nodens; bruk `finalUrl`). */
export type FetchImpl = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

const relayHeaders = (relay: Relay, headers: Record<string, string>) => {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) if (RELAY_HEADERS.includes(k.toLowerCase()) && k.toLowerCase() !== 'authorization') out[k] = v;
  // Kildens egen Authorization (Plutos API) går i en egen overskrift; Authorization er nodens token
  const auth = Object.entries(headers).find(([k]) => k.toLowerCase() === 'authorization')?.[1];
  if (auth) out['X-Skjold-Authorization'] = auth;
  out.Authorization = `Bearer ${relay.token}`;
  return out;
};

/** Én henting gjennom noden. Nodens egne feil (token, vert ikke tillatt, slått av) kastes som RelayError. */
export async function relayFetch(
  relay: Relay,
  url: string,
  init: { headers?: Record<string, string>; signal?: AbortSignal } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<{ res: Response; finalUrl: string }> {
  let res: Response;
  try {
    res = await fetchImpl(`${relay.url}${RELAY_PATH}?u=${encodeURIComponent(url)}`, { headers: relayHeaders(relay, init.headers ?? {}), signal: init.signal, redirect: 'manual' });
  } catch (e: any) {
    if (e?.name === 'AbortError' && init.signal?.aborted) throw e;
    throw new RelayError(`Får ikke kontakt med noden «${relay.name}» (${nodeNetError(e)})`);
  }
  if (res.headers.get('x-skjold-videresend') !== 'ok') {
    let msg = `svarte ${res.status}`;
    try {
      const j = (await res.json()) as { error?: string };
      if (j?.error) msg = j.error;
    } catch {
      /* ikke JSON – ikke Skjold Backup? */
    }
    if (!res.headers.get('x-skjold-videresend')) msg = `${msg} – er adressen til videresendingen i Skjold Backup riktig?`;
    else if (res.status === 403 && /ikke tillatt på noden/.test(msg)) {
      // SVTs strømmer ligger på en egen CDN-vert. Skjold Backup tillater den selv fra versjonen 2. desember 2026.
      const svtCdn = /svt-live-channel\.akamaized\.net/i.test(msg) || /svt-live-channel\.akamaized\.net/i.test(url);
      msg = svtCdn
        ? `${msg}. Skjold Backup på noden er for gammel til å kjenne SVTs strømmeserver: oppdater den (Innstillinger › Oppdater i Skjold Backup, eller «update-backup-gui» i LXC-en), eller trykk på verten under «Avvist nylig» (Videresending for Skjold Media)`
        : `${msg}. Trykk på verten under «Avvist nylig» i Skjold Backup på noden (Videresending for Skjold Media) for å tillate den`;
    }
    throw new RelayError(`Noden «${relay.name}»: ${msg}`);
  }
  return { res, finalUrl: res.headers.get('x-skjold-url') || url };
}

export function relayFetcher(relay: Relay, fetchImpl: typeof fetch = fetch): Fetcher {
  return async (url, opts = {}) => {
    const { res, finalUrl } = await relayFetch(relay, url, { headers: fetchHeaders(opts, url), signal: AbortSignal.timeout(15_000) }, fetchImpl);
    return readFetched(res, finalUrl, opts.maxBytes ?? 2 * 1024 * 1024);
  };
}

const jsonOf = async (res: Response) => {
  try {
    return await res.json();
  } catch {
    return null;
  }
};

export const directFetchJson: FetchJson = async (url, headers = {}) => {
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': userAgentFor(url), ...headers }, signal: AbortSignal.timeout(10_000) });
  return { status: res.status, json: await jsonOf(res) };
};

export function relayFetchJson(relay: Relay, fetchImpl: typeof fetch = fetch): FetchJson {
  return async (url, headers = {}) => {
    const { res } = await relayFetch(relay, url, { headers: { Accept: 'application/json', 'User-Agent': userAgentFor(url), ...headers }, signal: AbortSignal.timeout(15_000) }, fetchImpl);
    return { status: res.status, json: await jsonOf(res) };
  };
}

const directFetchImpl: FetchImpl = (url, init) => fetch(url, { headers: init.headers, signal: init.signal, redirect: 'follow' });

export interface Net {
  /** Noden kanalen hentes gjennom, null = rett fra serveren */
  relay: Relay | null;
  fetcher: Fetcher;
  fetchJson: FetchJson;
  fetchImpl: FetchImpl;
  /** Nøkkel for bufre som avhenger av hvor det hentes fra (Plutos økt og kanalliste) */
  key: string;
}

export function netOf(relay: Relay | null): Net {
  if (!relay) return { relay: null, fetcher: defaultFetcher, fetchJson: directFetchJson, fetchImpl: directFetchImpl, key: '' };
  return {
    relay,
    fetcher: relayFetcher(relay),
    fetchJson: relayFetchJson(relay),
    fetchImpl: async (url, init) => (await relayFetch(relay, url, init)).res,
    key: relay.id,
  };
}

export const netFor = (row: Pick<ChannelRow, 'id' | 'preset_id' | 'source_id'>) => netOf(relayFor(row));

// ---------------------------------------------------------------- «Test forbindelse»

export const COUNTRY_NAMES: Record<string, string> = {
  NO: 'Norge', SE: 'Sverige', DK: 'Danmark', FI: 'Finland', IS: 'Island', DE: 'Tyskland', GB: 'Storbritannia', NL: 'Nederland', US: 'USA', ES: 'Spania', FR: 'Frankrike',
};
export const countryName = (cc: string | null | undefined) => (cc ? COUNTRY_NAMES[cc.toUpperCase()] ?? cc.toUpperCase() : null);

/** Ren: landkoden i Cloudflares «trace» (loc=SE) eller i JSON fra en «hvor er jeg»-tjeneste ({ country: "SE" }). */
export function parseCountry(body: string): string | null {
  const t = /^loc=([A-Z]{2})$/m.exec(body)?.[1];
  if (t) return t;
  try {
    const j = JSON.parse(body) as Record<string, unknown>;
    const c = j.country ?? j.country_code ?? j.countryCode ?? j.land;
    return typeof c === 'string' && /^[A-Za-z]{2}$/.test(c) ? c.toUpperCase() : null;
  } catch {
    return null;
  }
}

/** Landet denne serveren ser ut til å stå i (Cloudflares offentlige «trace»). Til sammenligning i «Test forbindelse». */
export async function homeCountry(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  try {
    const res = await fetchImpl('https://www.cloudflare.com/cdn-cgi/trace', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
    return res.ok ? parseCountry(await res.text()) : null;
  } catch {
    return null;
  }
}

export interface RelayTest {
  ok: boolean;
  /** Navnet noden har i Skjold Backup */
  node: string | null;
  version: string | null;
  country: string | null;
  countryName: string | null;
  /** Landet denne serveren står i (til sammenligning) */
  home: string | null;
  homeName: string | null;
  /** Vertsnavnene noden tillater */
  hosts: string[];
  /** SVTs eget svar gjennom noden: «ok» (strømmen finnes), «sperret», «ikke tillatt» (svt.se er ikke på listen) eller null */
  svt: string | null;
  error: string | null;
  ms: number;
}

/** «Test forbindelse»: når vi noden, godtar den tokenet, hvilket land står den i, og svarer SVT gjennom den? */
export async function testRelay(relay: Relay, fetchImpl: typeof fetch = fetch): Promise<RelayTest> {
  const started = Date.now();
  const out: RelayTest = { ok: false, node: null, version: null, country: null, countryName: null, home: null, homeName: null, hosts: [], svt: null, error: null, ms: 0 };
  const home = homeCountry(fetchImpl);
  try {
    const res = await fetchImpl(`${relay.url}${RELAY_PATH}/status`, { headers: { Authorization: `Bearer ${relay.token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
    const j = ((await jsonOf(res)) ?? {}) as Record<string, any>;
    if (!res.ok) throw new RelayError(j.error ? String(j.error) : `noden svarte ${res.status}${res.status === 404 ? ' – er Skjold Backup oppdatert, og er adressen riktig (port 8091)?' : ''}`);
    out.node = j.navn ?? null;
    out.version = j.versjon ?? null;
    out.country = typeof j.land === 'string' ? j.land.toUpperCase() : null;
    out.countryName = countryName(out.country);
    out.hosts = Array.isArray(j.verter) ? j.verter.map(String) : [];
    if (j.paa === false || j['på'] === false) throw new RelayError('videresendingen er slått av i Skjold Backup på noden');
    out.ok = true;
  } catch (e: any) {
    out.error = e instanceof RelayError ? e.message : `Får ikke kontakt med noden (${nodeNetError(e)})`;
  }
  if (out.ok) {
    try {
      const r = await relayFetchJson(relay, fetchImpl)('https://api.svt.se/video/ch-svt1');
      const refs = ((r.json ?? {}) as { videoReferences?: unknown[] }).videoReferences;
      out.svt = r.status < 400 && Array.isArray(refs) && refs.length ? 'ok' : r.status === 403 || r.status === 451 ? 'sperret' : `svarte ${r.status}`;
    } catch (e: any) {
      out.svt = /ikke tillatt|not allowed/i.test(String(e?.message)) ? 'ikke tillatt' : null;
    }
  }
  out.home = await home;
  out.homeName = countryName(out.home);
  out.ms = Date.now() - started;
  return out;
}

/** Kaster en norsk feil når en kanal skal via en node som ikke finnes lenger. */
export function requireRelay(id: string): Relay {
  const r = relayById(id);
  if (!r) throw new HttpError(404, 'Noden finnes ikke');
  return r;
}
