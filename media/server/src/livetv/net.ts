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
 *
 * En utgang kan også være en VPN-proxy (kind «proxy», docs/DIREKTE-TV.md § VPN-utgang med Proton VPN): en HTTP-proxy,
 * f.eks. Gluetun med Proton VPN til Danmark (http://skjold-vpn:8888). Da går de samme forespørslene for kanalen
 * gjennom proxyen med HTTPS CONNECT. Resten av serveren (og NRK) går fortsatt rett ut.
 *
 * Den anbefalte VPN-utgangen er innebygd (kind «wireguard»): eieren limer inn WireGuard-filen fra Proton i web, og
 * Skjold kjører wireproxy med en lokal HTTP-proxy for den (livetv/wgproc.ts). Derfra er alt som for «proxy».
 */
import crypto from 'node:crypto';
import { ProxyAgent, fetch as undiciFetch } from 'undici';
import { HttpError, badRequest } from '../util/misc.js';
import { defaultFetcher, fetchHeaders, readFetched, userAgentFor, type Fetcher } from './hls.js';
import { presetById, PRESET_GROUPS } from './presets.js';
import { meta, setMeta, type ChannelRow } from './store.js';
import { endpointText, type WgConf } from './wireguard.js';
import { NO_WIREPROXY, TUNNEL_NOT_UP, waitForWgTunnel, wgHandshake, wgStatus, type WgTunnelStatus } from './wgproc.js';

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

/**
 * «node» = en annen Skjold-node (Skjold Backup), «proxy» = en VPN-proxy med egen adresse (f.eks. Gluetun med Proton VPN),
 * «wireguard» = innebygd VPN: WireGuard-filen fra Proton, kjørt av wireproxy i Skjold (anbefalt)
 */
export type RelayKind = 'node' | 'proxy' | 'wireguard';

export interface Relay {
  id: string;
  /** Lagrede utganger fra før VPN-utgangen fantes, har ikke `kind`: de er noder. Les den med `relayKind`. */
  kind?: RelayKind;
  /** Navnet eieren ser, f.eks. «Hytta» eller «Danmark (VPN)» */
  name: string;
  /** Noden over Tailscale, f.eks. http://hytta.tailnet-navn.ts.net:8091, eller proxyen, f.eks. http://skjold-vpn:8888 (tom for wireguard) */
  url: string;
  /** Nodens token (tomt for en proxy) */
  token: string;
  /** Brukernavn og passord for proxyen (valgfritt; aldri i adressen) */
  username?: string | null;
  password?: string | null;
  /** Bare wireguard: WireGuard-filen, lest og sjekket (PrivateKey og PresharedKey forlater aldri serveren) */
  wg?: WgConf | null;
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

export const relayKind = (r: Pick<Relay, 'kind'>): RelayKind => (r.kind === 'proxy' ? 'proxy' : r.kind === 'wireguard' ? 'wireguard' : 'node');
/** VPN-proxy med egen adresse (Gluetun o.l.) */
export const isProxy = (r: Pick<Relay, 'kind'> | null | undefined) => !!r && relayKind(r) === 'proxy';
/** Innebygd WireGuard (Proton-filen i web) */
export const isWireGuard = (r: Pick<Relay, 'kind'> | null | undefined) => !!r && relayKind(r) === 'wireguard';
/** En VPN-utgang av noe slag: hentes med HTTPS CONNECT gjennom en HTTP-proxy */
export const isVpn = (r: Pick<Relay, 'kind'> | null | undefined) => isProxy(r) || isWireGuard(r);
/** «noden «Hytta»» eller «VPN-utgangen «Danmark»» – til feilmeldinger */
export const exitLabel = (r: Pick<Relay, 'kind' | 'name'>) => (isVpn(r) ? `VPN-utgangen «${r.name}»` : `noden «${r.name}»`);
/** Adressen til logger: noden, proxyen, eller VPN-serveren for wireguard (aldri innloggingsdata eller nøkler) */
export const relayAddress = (r: Pick<Relay, 'kind' | 'url' | 'wg'>) => (isWireGuard(r) ? (r.wg ? `wireguard ${endpointText(r.wg)}` : 'wireguard') : safeUrl(r.url));

export const relays = (): Relay[] => meta<Relay[]>('relays', []).map((r) => ({ ...r, kind: relayKind(r) }));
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
/** Når den første VPN-utgangen (proxy eller wireguard) legges til: DR og de regionale danske kanalene går gjennom den. NRK går aldri via VPN. */
export const DEFAULT_PROXY_GROUPS = ['dk'];
/** Landet trafikken skal ut i for en kanalgruppe (til «Test forbindelse») */
export const GROUP_COUNTRY: Record<string, string> = { no: 'NO', se: 'SE', dk: 'DK' };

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

/** Adressen til VPN-proxyen: bare http:// eller https://, vert og port. Innloggingsdata hører hjemme i egne felt. */
export function validProxyUrl(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw badRequest('Adressen til proxyen mangler (f.eks. http://skjold-vpn:8888)');
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw badRequest('Adressen til proxyen er ikke gyldig (f.eks. http://skjold-vpn:8888)');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw badRequest('Adressen til proxyen må begynne med http:// eller https://');
  if (u.username || u.password) throw badRequest('Ikke legg brukernavn eller passord i adressen – bruk feltene for brukernavn og passord');
  if (u.search || u.hash) throw badRequest('Adressen til proxyen skal ikke ha ? eller #');
  if (u.pathname && u.pathname !== '/') throw badRequest('Adressen til proxyen skal bare ha vert og port, f.eks. http://skjold-vpn:8888');
  return `${u.protocol}//${u.host}`;
}

/** Brukernavn eller passord for proxyen: valgfritt (tomt = ingen), vanlige tegn, ikke kolon i brukernavnet. */
export function validProxyCredential(v: unknown, what: 'brukernavn' | 'passord'): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return null;
  if (s.length > 200 || /[\x00-\x1f\x7f]/.test(s)) throw badRequest(`Ugyldig ${what} for proxyen`);
  if (what === 'brukernavn' && s.includes(':')) throw badRequest('Brukernavnet for proxyen kan ikke ha kolon');
  return s;
}

/** Adressen uten innloggingsdata (til logger og feilmeldinger), selv om noen skulle ha lagret den med. */
export function safeUrl(v: string): string {
  try {
    const u = new URL(v);
    u.username = '';
    u.password = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    return v.replace(/\/\/[^/@]*@/, '//');
  }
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
  if (isVpn(relay)) return proxyFetch(relay, url, init);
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

// ---------------------------------------------------------------- henting gjennom VPN-proxyen

const agents = new Map<string, ProxyAgent>();
let proxyCa: string | null = null;

/** Bare for testene: stol på et eget rotsertifikat for kildene bak proxyen (falske HTTPS-kilder). */
export function setProxyCaForTests(ca: string | null) {
  proxyCa = ca;
  forgetProxyAgents();
}

/** Lukker tilkoblingene til proxyene (etter endringer i utgangene). */
export function forgetProxyAgents() {
  for (const a of agents.values()) void a.close().catch(() => undefined);
  agents.clear();
}

type ProxyTarget = { url: string; username?: string | null; password?: string | null };

function proxyAgentFor(relay: Pick<Relay, 'id'>, p: ProxyTarget): ProxyAgent {
  const key = `${relay.id}|${p.url}|${p.username ?? ''}|${p.password ?? ''}`;
  let a = agents.get(key);
  if (!a) {
    // Ny adresse for samme utgang (wireguard får en ny port ved hver start): den gamle lukkes
    for (const [k, old] of agents) {
      if (k.startsWith(`${relay.id}|`)) {
        void old.close().catch(() => undefined);
        agents.delete(k);
      }
    }
    const token = p.username || p.password ? `Basic ${Buffer.from(`${p.username ?? ''}:${p.password ?? ''}`).toString('base64')}` : undefined;
    a = new ProxyAgent({ uri: p.url, token, ...(proxyCa ? { requestTls: { ca: proxyCa } } : {}) });
    agents.set(key, a);
  }
  return a;
}

/** Proxyen for en VPN-utgang: adressen til Gluetun o.l., eller den lokale proxyen til wireproxy (venter litt på oppstart). */
async function proxyTarget(relay: Relay): Promise<ProxyTarget> {
  if (!isWireGuard(relay)) return { url: relay.url, username: relay.username, password: relay.password };
  const ep = await waitForWgTunnel(relay);
  if (ep) return ep;
  const st = await wgStatus(relay.id);
  throw new RelayError(`VPN-utgangen «${relay.name}»: ${st.state === 'mangler' ? NO_WIREPROXY : `tunnelen kjører ikke${st.message ? ` – ${st.message}` : ''}`}`);
}

/** Som proxyNetError, for den innebygde WireGuard-utgangen: kom tunnelen opp, og hva feilet gjennom den? */
export function wgNetError(e: any, relay: Pick<Relay, 'name'>, handshake: boolean): string {
  const label = `VPN-utgangen «${relay.name}»`;
  if (!handshake) return `${label}: ${TUNNEL_NOT_UP}`;
  const chain: any[] = [];
  for (let x = e, i = 0; x && i < 6; x = x.cause, i++) chain.push(x);
  const c = chain.find((x) => typeof x?.code === 'string' && x.code !== 'UND_ERR_ABORTED') ?? {};
  if (e?.name === 'TimeoutError') return `${label}: svarte ikke i tide gjennom tunnelen`;
  switch (c.code) {
    case 'ECONNREFUSED':
      return `${label}: wireproxy svarer ikke på den lokale porten – se loggen under utgangen`;
    case 'ECONNRESET':
    case 'UND_ERR_SOCKET':
      return `${label}: tunnelen er oppe, men kilden svarte ikke gjennom den (DNS eller serveren hos kringkasteren)`;
    default:
      return `${label}: ${c.code ? `${c.code}${c.message ? `: ${c.message}` : ''}` : String(e?.message ?? e)}`;
  }
}

/** Forklarer hvorfor hentingen gjennom proxyen feilet, på norsk. Inneholder aldri brukernavn eller passord. */
export function proxyNetError(e: any, relay: Pick<Relay, 'name' | 'url'>): string {
  const label = `VPN-utgangen «${relay.name}»`;
  if (e?.name === 'TimeoutError') return `${label}: svarte ikke i tide – er VPN-tunnelen oppe? Se loggen til Gluetun`;
  // undici pakker årsaken inn i flere lag (fetch failed › DOMException › RequestAbortedError / AggregateError)
  const chain: any[] = [];
  for (let x = e, i = 0; x && i < 6; x = x.cause, i++) {
    chain.push(x);
    if (Array.isArray(x.errors)) chain.push(...x.errors);
  }
  const status = chain.map((x) => /Proxy response \((\d{3})\)/.exec(String(x?.message ?? ''))?.[1]).find(Boolean);
  const c = chain.find((x) => typeof x?.code === 'string' && x.code !== 'UND_ERR_ABORTED') ?? e?.cause ?? e ?? {};
  if (status) {
    const why =
      status === '407'
        ? 'feil eller manglende brukernavn og passord for proxyen (HTTPPROXY_USER og HTTPPROXY_PASSWORD i Gluetun)'
        : /^50[234]$/.test(status)
          ? 'VPN-tunnelen er trolig nede, eller kilden kan ikke nås fra VPN-landet. Se loggen til Gluetun'
          : 'se loggen til Gluetun';
    return `${label}: Proxyen avviser forespørselen (${status}) – ${why}`;
  }
  const code = typeof c.code === 'string' ? c.code : '';
  const where = safeUrl(relay.url);
  switch (code) {
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `${label}: VPN-beholderen svarer ikke – fant ikke navnet i ${where}. Ligger Skjold Media og Gluetun i samme Docker-nett, og er profilen «vpn» startet?`;
    case 'ECONNREFUSED':
      return `${label}: VPN-beholderen svarer ikke – ${where} nektet tilkoblingen. Kjører Gluetun, med HTTPPROXY=on og porten 8888?`;
    case 'EHOSTUNREACH':
    case 'ENETUNREACH':
    case 'ETIMEDOUT':
    case 'UND_ERR_CONNECT_TIMEOUT':
      return `${label}: VPN-beholderen svarer ikke – ingen vei til ${where}`;
    case 'ECONNRESET':
    case 'UND_ERR_SOCKET':
      return `${label}: tilkoblingen ble brutt (VPN-tunnelen kan ha falt ut)`;
    default:
      return `${label}: ${code ? `${code}${c.message ? `: ${c.message}` : ''}` : String(e?.message ?? e)}`;
  }
}

/**
 * Én henting gjennom VPN-proxyen (HTTPS CONNECT; også http://-kilder går i en tunnel). Følger omdirigeringer, og
 * `finalUrl` er adressen etter dem. Feil før svaret (proxyen svarer ikke eller avviser) kastes som RelayError.
 */
export async function proxyFetch(
  relay: Relay,
  url: string,
  init: { headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<{ res: Response; finalUrl: string }> {
  const target = await proxyTarget(relay);
  try {
    const res = (await undiciFetch(url, { headers: init.headers ?? {}, signal: init.signal, redirect: 'follow', dispatcher: proxyAgentFor(relay, target) })) as unknown as Response;
    return { res, finalUrl: res.url || url };
  } catch (e: any) {
    if (e?.name === 'AbortError' && init.signal?.aborted) throw e;
    if (isWireGuard(relay)) throw new RelayError(wgNetError(e, relay, !!(await wgHandshake(relay.id))));
    throw new RelayError(proxyNetError(e, relay));
  }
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
  /** «node», «proxy» (VPN med egen proxy) eller «wireguard» (innebygd VPN) */
  kind: RelayKind;
  /** Bare wireguard: tunnelens status (kjører/feil, siste kontakt med VPN-serveren, siste logglinjer) */
  tunnel?: WgTunnelStatus | null;
  /** Bare VPN: DRs svar gjennom proxyen: «ok», «sperret» (403/451), «svarte …» eller null (ikke prøvd) */
  dr: string | null;
  /** Bare VPN: landet trafikken burde komme ut i (ut fra gruppene som går via utgangen, ellers Danmark) */
  expected: string | null;
  expectedName: string | null;
  /** Forbindelsen virker, men noe er galt (feil land, DR sperrer) */
  warning: string | null;
  error: string | null;
  ms: number;
}

/** Ren: landet en VPN-utgang skal ut i: landet til gruppene som går via den (no/se/dk), ellers Danmark. */
export function expectedCountry(relay: Pick<Relay, 'id'>, routes: RelayRoutes): string {
  const set = new Set(Object.entries(routes.groups).filter(([, v]) => v === relay.id).map(([g]) => GROUP_COUNTRY[g]).filter((c): c is string => !!c));
  return set.size === 1 ? [...set][0]! : 'DK';
}

/** DR1s direktestrøm: svarer den gjennom VPN-en, slipper DR oss inn. */
function drTestUrl(): string | null {
  const s = presetById('dr1')?.stream as { kind: string; url?: string } | undefined;
  return s?.kind === 'hls' && s.url ? s.url : null;
}

/**
 * «Test forbindelse» for en VPN-utgang: svarer proxyen, hvilket land kommer trafikken ut i (Cloudflares «trace»
 * gjennom proxyen, som `homeCountry`), og svarer DR gjennom den? For wireguard også: kjører tunnelen?
 */
async function testProxy(relay: Relay, fetchImpl: typeof fetch, expected: string): Promise<RelayTest> {
  const started = Date.now();
  const wg = isWireGuard(relay);
  const out: RelayTest = {
    ok: false, node: null, version: null, country: null, countryName: null, home: null, homeName: null, hosts: [], svt: null,
    kind: relayKind(relay), dr: null, expected, expectedName: countryName(expected), warning: null, error: null, ms: 0,
  };
  const home = homeCountry(fetchImpl);
  try {
    const { res } = await proxyFetch(relay, 'https://www.cloudflare.com/cdn-cgi/trace', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) });
    const body = await res.text().catch(() => '');
    if (!res.ok) throw new RelayError(`${exitLabel(relay)}: landoppslaget svarte ${res.status} gjennom proxyen`);
    out.country = parseCountry(body);
    out.countryName = countryName(out.country);
    out.ok = true;
  } catch (e: any) {
    out.error = e instanceof RelayError ? e.message : proxyNetError(e, relay);
  }
  const warnings: string[] = [];
  if (out.ok) {
    if (!out.country) warnings.push('Fant ikke landet trafikken kommer ut i.');
    else if (out.country !== expected) {
      warnings.push(
        wg
          ? `Landet er ikke ${countryName(expected)}: trafikken kommer ut i ${out.countryName}. Last ned en ny WireGuard-fil hos Proton med en server i ${countryName(expected)}, og trykk «Bytt fil».`
          : `Landet er ikke ${countryName(expected)}: trafikken kommer ut i ${out.countryName}. Sett SERVER_COUNTRIES=${expected === 'DK' ? 'Denmark' : countryName(expected)} i Gluetun og start beholderen på nytt.`,
      );
    }
    const dr = drTestUrl();
    if (dr) {
      try {
        const { res } = await proxyFetch(relay, dr, { headers: { 'User-Agent': UA, Accept: '*/*' }, signal: AbortSignal.timeout(10_000) });
        void res.body?.cancel().catch(() => undefined);
        out.dr = res.ok ? 'ok' : res.status === 403 || res.status === 451 ? 'sperret' : `svarte ${res.status}`;
        if (res.status === 403) {
          warnings.push(
            wg
              ? 'DR svarer 403 – DR sperrer trolig Protons adresser. Prøv en annen dansk server hos Proton (last ned en ny fil og trykk «Bytt fil»), eller bruk en Skjold-node på en vanlig dansk adresse.'
              : 'DR svarer 403. Det kan bety at DR sperrer VPN-adressen. Prøv en annen dansk server i Gluetun (SERVER_CITIES eller SERVER_HOSTNAMES), eller bruk en Skjold-node på en vanlig dansk adresse.',
          );
        }
        else if (!res.ok) warnings.push(`DR svarer ${res.status} gjennom VPN-en.`);
      } catch (e: any) {
        out.dr = null;
        warnings.push(`Fikk ikke svar fra DR gjennom VPN-en (${e instanceof RelayError ? e.message : String(e?.message ?? e)}).`);
      }
    }
  }
  out.warning = warnings.length ? warnings.join(' ') : null;
  if (wg) out.tunnel = await wgStatus(relay.id);
  out.home = await home;
  out.homeName = countryName(out.home);
  out.ms = Date.now() - started;
  return out;
}

/** «Test forbindelse»: når vi noden, godtar den tokenet, hvilket land står den i, og svarer SVT gjennom den? */
export async function testRelay(relay: Relay, fetchImpl: typeof fetch = fetch, routes: RelayRoutes = relayRoutes()): Promise<RelayTest> {
  if (isVpn(relay)) return testProxy(relay, fetchImpl, expectedCountry(relay, routes));
  const started = Date.now();
  const out: RelayTest = {
    ok: false, node: null, version: null, country: null, countryName: null, home: null, homeName: null, hosts: [], svt: null,
    kind: 'node', dr: null, expected: null, expectedName: null, warning: null, error: null, ms: 0,
  };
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
  if (!r) throw new HttpError(404, 'Utgangen finnes ikke');
  return r;
}
