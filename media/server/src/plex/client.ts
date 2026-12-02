/**
 * Plex-klient for synken (docs/PLEX-SYNK.md): plex.tv (PIN-innlogging, kontoen, servere, Plex Home) og Plex-serveren
 * på adressen admin har lagt inn. Tokenet sendes alltid som X-Plex-Token-overskrift – aldri i adressen – så det ikke
 * havner i logger. Feil blir til norske meldinger (PlexError) som vises i Innstillinger › Plex-synk.
 */
import crypto from 'node:crypto';
import { config } from '../config.js';
import { getSettings, updateSettings } from '../settings.js';

export const PRODUCT = 'Skjold Media';
/** plex.tv (kan overstyres i tester med SKJOLD_PLEX_TV_URL). */
export const plexTv = () => (process.env.SKJOLD_PLEX_TV_URL || 'https://plex.tv').replace(/\/+$/, '');
/** Siden der brukeren godkjenner PIN-en (Logg inn med Plex). */
export const PLEX_AUTH_URL = 'https://app.plex.tv/auth';

export class PlexError extends Error {
  constructor(message: string, public status = 502, public plexStatus = 0) {
    super(message);
  }
}

/** Stabil klient-ID for denne Skjold-serveren (lagres første gang den trengs). */
export function clientId(): string {
  const s = getSettings();
  if (s.plexClientId) return s.plexClientId;
  const id = `skjold-media-${crypto.randomUUID()}`;
  updateSettings({ plexClientId: id }, { internal: true });
  return id;
}

/**
 * Klient-ID-en en Plex Home-bruker bruker. Plex har én aktiv bruker per enhet: bytter Skjold til en annen Home-bruker
 * med samme klient-ID, slutter tokenet til den forrige å virke. Derfor får hver Home-bruker sin egen «enhet».
 */
export const homeClientId = (uuid: string) => `${clientId()}-${uuid}`.slice(0, 120);

export function plexHeaders(token?: string | null, client?: string): Record<string, string> {
  const h: Record<string, string> = {
    Accept: 'application/json',
    'X-Plex-Product': PRODUCT,
    'X-Plex-Version': config.version,
    'X-Plex-Client-Identifier': client || clientId(),
    'X-Plex-Device': 'Skjold',
    'X-Plex-Device-Name': getSettings().serverName || 'Skjold Media',
    'X-Plex-Platform': 'Skjold',
  };
  if (token) h['X-Plex-Token'] = token;
  return h;
}

/** Gjør en adresse fra skjemaet om til en base-URL (legger til http:// og standardporten 32400 ved behov). */
export function normalizePlexUrl(raw: string): string {
  let u = String(raw ?? '').trim().replace(/\/+$/, '');
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  try {
    const p = new URL(u);
    if (!p.port && p.protocol === 'http:' && !/\.plex\.direct$/i.test(p.hostname)) p.port = '32400';
    return `${p.protocol}//${p.host}${p.pathname.replace(/\/+$/, '')}`;
  } catch {
    return u;
  }
}

export interface PlexRequest {
  token?: string | null;
  query?: Record<string, string | number | boolean | undefined>;
  /** Ferdig spørrestreng som legges til som den er (Plex-filtre som `lastViewedAt>>=…` skal ikke kodes). */
  rawQuery?: string;
  body?: unknown;
  timeoutMs?: number;
  /** Navn på det vi snakker med, til feilmeldingene («Plex-serveren» / «plex.tv»). */
  what?: string;
  /** Egen klient-ID (Plex Home-brukere, se homeClientId) */
  client?: string;
}

function buildUrl(base: string, path: string, opts: PlexRequest) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== '') sp.set(k, String(v));
  const parts = [sp.toString(), opts.rawQuery ?? ''].filter(Boolean);
  return `${base.replace(/\/+$/, '')}${path}${parts.length ? `${path.includes('?') ? '&' : '?'}${parts.join('&')}` : ''}`;
}

/** Norsk forklaring på nettverksfeil (adressen svarer ikke, sertifikat, DNS …). */
export function networkMessage(e: any, base: string, what: string): string {
  const code = e?.cause?.code ?? e?.code ?? '';
  if (e?.name === 'TimeoutError' || code === 'UND_ERR_CONNECT_TIMEOUT') return `${what} svarte ikke i tide på ${base} – sjekk adressen og at Plex kjører`;
  if (code === 'ECONNREFUSED') return `Fikk ikke kontakt med ${what} på ${base} – ingen svarer på den porten. Sjekk adressen og porten (vanligvis 32400)`;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return `Fant ikke adressen ${base} – sjekk navnet eller bruk IP-adressen (f.eks. http://192.168.1.20:32400)`;
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return `Nådde ikke ${base} – maskinen er ikke på nettet eller i et annet nett`;
  if (/CERT|SSL|TLS/i.test(code) || /certificate/i.test(String(e?.cause?.message ?? e?.message ?? '')))
    return `Sertifikatet til ${what} ble ikke godtatt – bruk http:// med IP-adressen, eller en adresse fra «Finn servere»`;
  return `Fikk ikke kontakt med ${what} på ${base}`;
}

export async function plexFetch(base: string, method: string, path: string, opts: PlexRequest = {}): Promise<Response> {
  const what = opts.what ?? 'Plex-serveren';
  const headers = plexHeaders(opts.token, opts.client);
  let body: string | undefined;
  if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  try {
    return await fetch(buildUrl(base, path, opts), { method, headers, body, signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000), redirect: 'follow' });
  } catch (e: any) {
    throw new PlexError(networkMessage(e, base, what), 502);
  }
}

/** JSON-forespørsel. 204 / tomt svar → undefined. Feil → PlexError med norsk melding. */
export async function plexJson<T = any>(base: string, method: string, path: string, opts: PlexRequest = {}): Promise<T> {
  const what = opts.what ?? 'Plex-serveren';
  const res = await plexFetch(base, method, path, opts);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    if (res.status === 401) throw new PlexError(`${what} avviste tokenet – logg inn med Plex på nytt`, 401, 401);
    if (res.status === 403) throw new PlexError(`${what} nektet tilgang – kontoen har ikke tilgang til dette`, 403, 403);
    if (res.status === 404) throw new PlexError(`Fant ikke ${path.split('?')[0]} hos ${what}`, 404, 404);
    throw new PlexError(`Feil fra ${what} (${res.status})${text ? `: ${text.slice(0, 120)}` : ''}`, 502, res.status);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text.trim()) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    // Plex svarer XML på noen kall (scrobble) selv om vi ber om JSON – det er greit når svaret var 200
    return text as unknown as T;
  }
}

// ---------- plex.tv ----------

export const tv = <T = any>(method: string, path: string, opts: PlexRequest = {}) => plexJson<T>(plexTv(), method, path, { what: 'plex.tv', ...opts });

export interface PlexPin {
  id: number;
  code: string;
  authToken?: string | null;
  expiresAt?: string;
}

export async function createPin(): Promise<{ id: number; code: string; authUrl: string; expiresAt: string | null }> {
  const pin = await tv<PlexPin>('POST', '/api/v2/pins', { query: { strong: 'true' } });
  const params = new URLSearchParams({ clientID: clientId(), code: pin.code, 'context[device][product]': PRODUCT });
  return { id: pin.id, code: pin.code, authUrl: `${PLEX_AUTH_URL}#?${params.toString()}`, expiresAt: pin.expiresAt ?? null };
}

export async function checkPin(id: number): Promise<string | null> {
  const pin = await tv<PlexPin>('GET', `/api/v2/pins/${id}`);
  return pin?.authToken || null;
}

export async function plexUser(token: string) {
  const u = await tv<any>('GET', '/api/v2/user', { token });
  return { id: Number(u.id), uuid: String(u.uuid ?? ''), username: String(u.username ?? u.title ?? ''), title: String(u.title ?? u.username ?? '') };
}

export interface PlexResourceServer {
  name: string;
  clientIdentifier: string;
  owned: boolean;
  accessToken: string | null;
  connections: { uri: string; local: boolean; relay: boolean }[];
}

/** Serverne kontoen har tilgang til (https-adresser først for lokale). */
export async function resources(token: string, client?: string): Promise<PlexResourceServer[]> {
  const list = await tv<any[]>('GET', '/api/v2/resources', { token, client, query: { includeHttps: 1, includeRelay: 0 } });
  return (Array.isArray(list) ? list : [])
    .filter((r) => String(r.provides ?? '').split(',').includes('server'))
    .map((r) => ({
      name: String(r.name ?? 'Plex'),
      clientIdentifier: String(r.clientIdentifier ?? ''),
      owned: !!r.owned,
      accessToken: r.accessToken ?? null,
      connections: (r.connections ?? []).map((c: any) => ({ uri: String(c.uri ?? ''), local: !!c.local, relay: !!c.relay })).filter((c: any) => c.uri),
    }));
}

export interface PlexHomeUser {
  id: number;
  uuid: string;
  title: string;
  admin: boolean;
  protected: boolean;
  restricted: boolean;
}

/** Brukerne i Plex Home (tom liste når kontoen ikke har Plex Home). */
export async function homeUsers(token: string): Promise<PlexHomeUser[]> {
  const r = await tv<any>('GET', '/api/v2/home/users', { token }).catch((e) => {
    if (e instanceof PlexError && (e.plexStatus === 404 || e.plexStatus === 403)) return { users: [] };
    throw e;
  });
  const users = Array.isArray(r) ? r : r?.users ?? [];
  return users.map((u: any) => ({
    id: Number(u.id), uuid: String(u.uuid ?? ''), title: String(u.title ?? u.username ?? 'Plex-bruker'), admin: !!u.admin, protected: !!u.protected, restricted: !!u.restricted,
  }));
}

/** Bytt til en Plex Home-bruker: gir brukerens eget plex.tv-token. */
export async function switchHomeUser(token: string, uuid: string, pin?: string): Promise<string> {
  const r = await tv<any>('POST', `/api/v2/home/users/${encodeURIComponent(uuid)}/switch`, { token, client: homeClientId(uuid), query: { pin: pin || undefined } }).catch((e) => {
    if (e instanceof PlexError && (e.plexStatus === 401 || e.plexStatus === 403)) throw new PlexError('Plex godtok ikke PIN-koden til denne brukeren', 400, e.plexStatus);
    throw e;
  });
  const t = r?.authToken ?? r?.authenticationToken;
  if (!t) throw new PlexError('plex.tv ga ikke noe token for brukeren', 502);
  return String(t);
}

// ---------- Plex-serveren ----------

export const pms = <T = any>(base: string, method: string, path: string, opts: PlexRequest = {}) => plexJson<T>(base, method, path, opts);

export async function serverInfo(base: string, token: string) {
  const r = await pms<any>(base, 'GET', '/', { token, timeoutMs: 10_000 });
  const mc = r?.MediaContainer ?? {};
  if (!mc.machineIdentifier) throw new PlexError(`${base} svarte, men det ser ikke ut som en Plex-server`, 502);
  return { name: String(mc.friendlyName ?? 'Plex'), machineId: String(mc.machineIdentifier), version: String(mc.version ?? '') };
}
