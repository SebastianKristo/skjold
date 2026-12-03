/**
 * Pluto TV (docs/DIREKTE-TV.md § Pluto TV): gratis, reklamefinansierte kanaler (FAST) fra Paramount.
 *
 * Hvorfor Pluto-adressene fra iptv-org ikke virket rett fra Jellyfin:
 *  - Adressene er enten en kort omdirigering (jmp2.uk/plu-<id>.m3u8, en tredjeparts tjeneste som lager en Pluto-økt
 *    fra sitt eget land) eller Plutos gamle «stitcher»-adresse med tomme eller utfylte plassholdere
 *    (deviceId=, sid=, {{...}}). Plutos stitcher vil ha en gyldig økt: enhets-id, økt-id og (nå) et token fra
 *    Plutos oppstarts-API (boot.pluto.tv), slik Plutos egen nettspiller gjør det.
 *  - Kanal-id-ene er ulike fra land til land, og strømmen følger landet økten ble laget i.
 *  - Stitcheren skjøter inn reklamen med #EXT-X-DISCONTINUITY. I skjøtene kan kodek, oppløsning og tidsstempler endre
 *    seg, og ffmpeg i Jellyfin kan da stoppe. Derfor spilles Pluto direkte via Skjold (hls.js og de innebygde spillerne
 *    tåler skjøtene), og Jellyfin-veien får listene gjennom Skjold med skjøtene urørt og «Ignore DTS» på tuneren.
 *
 * Skjold gjør derfor det samme som Plutos nettspiller: én fast enhets-id per server, en Pluto-økt fra boot.pluto.tv
 * (fornyes når den går ut), og en ny økt-id (sid) per avspilling. Reklamen ligger i strømmen og spilles slik Pluto
 * sender den – Skjold fjerner den ikke og hopper ikke over den. Landet bestemmes av Pluto ut fra IP-adressen til
 * serveren (eller noden kanalen hentes gjennom); Skjold later ikke som det er et annet sted.
 */
import crypto from 'node:crypto';
import { kindsFor } from './epg.js';
import { BROWSER_UA } from './hls.js';
import { RelayError, type FetchJson, type Net } from './net.js';
import { meta, setMeta } from './store.js';
import type { Programme } from './xmltv.js';

const BOOT = 'https://boot.pluto.tv/v4/start';
const CHANNELS_V2 = 'https://service-channels.clusters.pluto.tv/v2/guide/channels';
const TIMELINES_V2 = 'https://service-channels.clusters.pluto.tv/v2/guide/timelines';
const CHANNELS_OLD = 'https://api.pluto.tv/v2/channels';
const STITCHER_V1 = 'https://service-stitcher.clusters.pluto.tv';
const APP_VERSION = '9.0.0';
/** Chrome-versjonen i BROWSER_UA (hls.ts) */
const BROWSER_VERSION = '131.0.0';
/** Pluto-API-et vil ha opphavet til nettspilleren (som fra pluto.tv) */
const PLUTO_HEADERS = { Origin: 'https://pluto.tv', Referer: 'https://pluto.tv/', 'User-Agent': BROWSER_UA };

// ---------------------------------------------------------------- adresser (rene – testet)

const HEX24 = /^[0-9a-f]{24}$/i;

/** Er dette en Pluto-strøm (Plutos stitcher, eller jmp2.uk/plu-<id> som iptv-org bruker)? */
export function isPlutoUrl(u: string | null | undefined): boolean {
  if (!u) return false;
  let x: URL;
  try {
    x = new URL(u);
  } catch {
    return false;
  }
  const h = x.hostname.toLowerCase();
  if (/(^|\.)pluto\.tv$/.test(h) || /(^|\.)plutotv\.net$/.test(h)) return /\/stitch\/|\/channel\//i.test(x.pathname);
  return h === 'jmp2.uk' && /^\/plu-[0-9a-f]{24}\.m3u8$/i.test(x.pathname);
}

/** Kanal-id-en (24 heks-tegn) i en Pluto-adresse, null når den ikke finnes. */
export function plutoChannelId(u: string | null | undefined): string | null {
  if (!u) return null;
  const m = /\/plu-([0-9a-f]{24})\.m3u8/i.exec(u) ?? /\/channel\/([0-9a-f]{24})(?:\/|$|\?)/i.exec(u);
  return m ? m[1]!.toLowerCase() : null;
}

const blank = (v: string | null) => v == null || v.trim() === '' || /\{\{.*\}\}|^%7B%7B|^\$\{/i.test(v) || /^(null|undefined|unknown|0+(-0+)*)$/i.test(v.trim());

/**
 * Fyller inn parameterne Plutos stitcher krever i en gammel (v1) adresse: fast `deviceId` per server, ny `sid` per
 * avspilling og `deviceType=web` osv. Tomme verdier og plassholdere ({{deviceId}}) erstattes; resten står urørt.
 */
export function fillPlutoParams(url: string, ids: { deviceId: string; sid: string }, nowMs = Date.now()): string {
  const x = new URL(url);
  const p = x.searchParams;
  const want: Record<string, string> = {
    deviceId: ids.deviceId,
    sid: ids.sid,
    deviceType: 'web',
    deviceMake: 'Chrome',
    deviceModel: 'web',
    deviceVersion: 'unknown',
    appName: 'web',
    appVersion: APP_VERSION,
    deviceDNT: '0',
    clientTime: new Date(nowMs).toISOString(),
    serverSideAds: 'true',
  };
  for (const [k, v] of Object.entries(want)) {
    const cur = p.get(k);
    // Økten er alltid vår egen (ny sid per avspilling, enhets-id-en til serveren)
    if (k === 'sid' || k === 'deviceId' || blank(cur)) p.set(k, v);
  }
  // Tomme plassholdere andre steder (advertisingId={{…}}) gjøres tomme
  for (const [k, v] of [...p.entries()]) if (/\{\{.*\}\}/.test(v)) p.set(k, '');
  return x.toString();
}

/** Adressen til en kanal i Plutos gamle stitcher (reserven når oppstarts-API-et ikke svarer). */
export function plutoV1Url(channelId: string, ids: { deviceId: string; sid: string }, nowMs = Date.now()): string {
  const base = `${STITCHER_V1}/v1/stitch/embed/hls/channel/${channelId}/master.m3u8?advertisingId=&appStoreUrl=&architecture=&buildVersion=&includeExtendedEvents=false&userId=`;
  return fillPlutoParams(base, ids, nowMs);
}

// ---------------------------------------------------------------- økten (boot.pluto.tv)

export interface PlutoSession {
  token: string;
  /** f.eks. https://cfd-v4-service-channel-stitcher-use1-1.prd.pluto.tv */
  stitcher: string;
  /** Parameterne stitcheren vil ha (fra Pluto selv) */
  stitcherParams: string;
  /** Når økten skal fornyes (ms siden epoch) */
  renewAt: number;
}

/** Ren: leser svaret fra boot.pluto.tv/v4/start. */
export function parseBoot(json: unknown, nowMs = Date.now()): PlutoSession {
  const j = (json ?? {}) as Record<string, any>;
  const token = typeof j.sessionToken === 'string' ? j.sessionToken : null;
  const stitcher = typeof j.servers?.stitcher === 'string' ? j.servers.stitcher.replace(/\/+$/, '') : null;
  if (!token || !stitcher || !/^https:\/\//i.test(stitcher)) throw new Error('Pluto ga ingen økt (mangler sessionToken eller stitcher)');
  const refresh = Number(j.refreshInSec);
  const ttl = Number.isFinite(refresh) && refresh > 60 ? Math.min(refresh, 8 * 3600) : 3600;
  return { token, stitcher, stitcherParams: String(j.stitcherParams ?? '').replace(/^[?&]+/, ''), renewAt: nowMs + (ttl - 60) * 1000 };
}

/** Ren: strømadressen med en Pluto-økt (v2). Ny `sid` per avspilling når Pluto ikke har satt én selv. */
export function plutoV2Url(s: PlutoSession, channelId: string, sid: string, profile: PlutoProfile = 'kort'): string {
  const p = new URLSearchParams(s.stitcherParams);
  if (!p.get('sid')) p.set('sid', sid);
  p.set('jwt', s.token);
  p.set('masterJWTPassthrough', 'true');
  p.set('includeExtendedEvents', profile === 'nettleser' ? 'true' : 'false');
  return `${s.stitcher}/v2/stitch/hls/channel/${channelId}/master.m3u8?${p.toString()}`;
}

/** Fast enhets-id for denne serveren (som en nettleser med Pluto åpen). */
export function plutoDeviceId(): string {
  let id = meta<string>('plutoDeviceId', '');
  if (!id) {
    id = crypto.randomUUID();
    setMeta('plutoDeviceId', id);
  }
  return id;
}

/**
 * Måtene Skjold ber Pluto om en økt på. Pluto sender bare feilklippet («plutotv_error») når den ikke liker økten, og
 * hva den godtar, har endret seg over tid. Gir én måte feilklippet, prøves neste, og den som virker, huskes per nett.
 * - `kort`: reklamen settes inn hos Pluto og «ikke spor meg» (korte adresser).
 * - `nettleser`: slik Plutos nettspiller og de kjente åpne Pluto-verktøyene spør (reklamen i klienten, ingen DNT).
 * - `gammel`: Plutos gamle stitcher uten økt (v1, utfylte parametere).
 */
export const PLUTO_PROFILES = ['kort', 'nettleser', 'gammel'] as const;
export type PlutoProfile = (typeof PLUTO_PROFILES)[number];
export const PLUTO_PROFILE_LABEL: Record<PlutoProfile, string> = { kort: 'korte adresser', nettleser: 'som nettleseren', gammel: 'gammel stitcher' };

const profiles = new Map<string, number>();
/** Måten som brukes nå for dette nettet. */
export const plutoProfile = (netKey: string): PlutoProfile => PLUTO_PROFILES[profiles.get(netKey) ?? 0] ?? 'kort';
/** Feilklippet: neste måte for dette nettet (etter den siste starter den på nytt). Gir den nye måten. */
export function nextPlutoProfile(netKey: string): PlutoProfile {
  profiles.set(netKey, ((profiles.get(netKey) ?? 0) + 1) % PLUTO_PROFILES.length);
  sessions.delete(netKey);
  failed.delete(netKey);
  return plutoProfile(netKey);
}

export const bootUrl = (deviceId: string, nowMs = Date.now(), profile: PlutoProfile = 'kort') =>
  `${BOOT}?${new URLSearchParams(
    profile === 'nettleser'
      ? {
          appName: 'web',
          appVersion: APP_VERSION,
          deviceVersion: BROWSER_VERSION,
          deviceModel: 'web',
          deviceMake: 'chrome',
          deviceType: 'web',
          clientID: deviceId,
          clientModelNumber: '1.0.0',
          serverSideAds: 'false',
          drmCapabilities: '',
          blockingMode: '',
          notificationVersion: '1',
          appLaunchCount: '',
          lastAppLaunchDate: '',
          clientTime: new Date(nowMs).toISOString(),
        }
      : {
          appName: 'web',
          appVersion: APP_VERSION,
          deviceVersion: 'unknown',
          deviceModel: 'web',
          deviceMake: 'chrome',
          deviceType: 'web',
          clientID: deviceId,
          clientModelNumber: '1.0.0',
          serverSideAds: 'true',
          // «Ikke spor meg»: Pluto legger da ikke reklame-id-ene (ca. 1,4 kB) inn i økt-tokenet. Tokenet står i alle
          // adressene til strømmen, og kortere adresser er tryggere for ffmpeg og omvendte proxyer.
          isClientDNT: 'true',
          clientTime: new Date(nowMs).toISOString(),
        },
  ).toString()}`;

const sessions = new Map<string, PlutoSession>();
const failed = new Map<string, { at: number; error: Error }>();

/**
 * Pluto sendte feilklippet: glem økten for dette nettet (neste avspilling henter en ny fra boot.pluto.tv), og med
 * `newDevice` også enhets-id-en – da ser serveren ut som en ny nettleser for Pluto.
 */
export function forgetPlutoSession(netKey: string, newDevice = false) {
  sessions.delete(netKey);
  failed.delete(netKey);
  if (newDevice) setMeta('plutoDeviceId', '');
}

export function forgetPluto() {
  profiles.clear();
  sessions.clear();
  failed.clear();
  channelLists.clear();
}

/** Ren: norsk forklaring når oppstarts-API-et svarer med en feil. */
export function bootFailure(status: number): string {
  if (status === 403 || status === 451) return `boot.pluto.tv svarte ${status} – Pluto TV finnes trolig ikke i landet serveren (eller noden) står i`;
  if (status === 429) return 'boot.pluto.tv svarte 429 – for mange forespørsler, prøv igjen om litt';
  return `boot.pluto.tv svarte ${status}`;
}

/** Hvorfor det ikke ble en Pluto-økt sist (for feilmeldingene), null når økten virker. */
export const plutoBootError = (netKey: string): string | null => (sessions.has(netKey) ? null : failed.get(netKey)?.error.message ?? null);

/**
 * Pluto-økten for dette nettet (direkte eller via en node – landet følger IP-adressen). Null når Pluto ikke svarer
 * (da prøves den gamle stitcheren). Avviser noden Pluto-vertene, kastes nodens feil: den gamle stitcheren går gjennom
 * samme node og ville bare gitt en uklar feil senere.
 */
export async function plutoSession(net: Pick<Net, 'fetchJson' | 'key'>, nowMs = Date.now()): Promise<PlutoSession | null> {
  const c = sessions.get(net.key);
  if (c && c.renewAt > nowMs) return c;
  const f = failed.get(net.key);
  if (f && nowMs - f.at < 60_000) {
    if (f.error instanceof RelayError) throw f.error;
    return null;
  }
  try {
    const r = await net.fetchJson(bootUrl(plutoDeviceId(), nowMs, plutoProfile(net.key)), PLUTO_HEADERS);
    if (r.status >= 400) throw new Error(bootFailure(r.status));
    const s = parseBoot(r.json, nowMs);
    sessions.set(net.key, s);
    failed.delete(net.key);
    return s;
  } catch (e: any) {
    sessions.delete(net.key);
    const error = e instanceof Error ? e : new Error(String(e));
    failed.set(net.key, { at: nowMs, error: error instanceof RelayError ? error : new Error(`Pluto TV ga ingen økt (${error.name === 'TimeoutError' ? 'boot.pluto.tv svarte ikke i tide' : error.message === 'fetch failed' ? 'får ikke kontakt med boot.pluto.tv' : error.message})`) });
    if (error instanceof RelayError) throw error;
    return null;
  }
}

/** Strømadressen for en Pluto-kanal: med Pluto-økt (v2), ellers Plutos gamle stitcher med utfylte parametere (v1). */
export async function plutoStreamUrl(channelId: string, net: Pick<Net, 'fetchJson' | 'key'>): Promise<string> {
  const sid = crypto.randomUUID();
  const profile = plutoProfile(net.key);
  const s = profile === 'gammel' ? null : await plutoSession(net);
  return s ? plutoV2Url(s, channelId, sid, profile) : plutoV1Url(channelId, { deviceId: plutoDeviceId(), sid });
}

/** En Pluto-adresse fra en M3U-liste: kanalen spilles med Skjolds egen Pluto-økt, ellers rettes parameterne. */
export async function plutoStreamFor(url: string, net: Pick<Net, 'fetchJson' | 'key'>): Promise<string> {
  const id = plutoChannelId(url);
  if (id) return plutoStreamUrl(id, net);
  return fillPlutoParams(url, { deviceId: plutoDeviceId(), sid: crypto.randomUUID() });
}

// ---------------------------------------------------------------- kanallisten (rene lesere – testet)

export interface PlutoChannel {
  id: string;
  name: string;
  slug: string | null;
  number: number | null;
  logo: string | null;
  category: string | null;
}

/** Ren: Plutos kanalliste (service-channels v2: { data: [...] }, eller api.pluto.tv/v2/channels: [...]). */
export function parsePlutoChannels(json: unknown): PlutoChannel[] {
  const list: any[] = Array.isArray(json) ? json : Array.isArray((json as any)?.data) ? (json as any).data : [];
  const out: PlutoChannel[] = [];
  for (const c of list) {
    const id = String(c?._id ?? c?.id ?? '');
    if (!HEX24.test(id) || !c?.name) continue;
    const logo = c.colorLogoPNG?.path ?? c.images?.find?.((i: any) => i?.type === 'colorLogoPNG')?.url ?? null;
    out.push({ id: id.toLowerCase(), name: String(c.name), slug: c.slug ? String(c.slug) : null, number: Number.isFinite(+c.number) ? +c.number : null, logo: logo ? String(logo) : null, category: c.category ? String(c.category) : null });
  }
  return out;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\((\d{3,4}p|hd|sd)\)/g, '')
    .replace(/[^a-z0-9æøå]+/g, ' ')
    .trim();

/** Ren: første kanal med et av navnene (likt navn først, så «begynner med»). */
export function matchPlutoChannel(list: PlutoChannel[], names: string[]): PlutoChannel | null {
  for (const n of names) {
    const hit = list.find((c) => norm(c.name) === norm(n));
    if (hit) return hit;
  }
  for (const n of names) {
    const hit = list.find((c) => norm(c.name).startsWith(norm(n)));
    if (hit) return hit;
  }
  return null;
}

const channelLists = new Map<string, { at: number; list: PlutoChannel[] }>();
const LIST_TTL_MS = 6 * 3600_000;

/** Kanallisten for landet (bufret 6 timer per nett). Kaster med en norsk feil når Pluto ikke svarer. */
export async function plutoChannels(net: Pick<Net, 'fetchJson' | 'key'>): Promise<PlutoChannel[]> {
  const c = channelLists.get(net.key);
  if (c && Date.now() - c.at < LIST_TTL_MS) return c.list;
  let list: PlutoChannel[] = [];
  const s = await plutoSession(net);
  if (s) {
    const r = await net.fetchJson(`${CHANNELS_V2}?channelIds=&offset=0&limit=1000&sort=number%3Aasc`, { ...PLUTO_HEADERS, Authorization: `Bearer ${s.token}` }).catch(() => null);
    if (r && r.status < 400) list = parsePlutoChannels(r.json);
  }
  if (!list.length) {
    const r = await net.fetchJson(CHANNELS_OLD, PLUTO_HEADERS).catch((e: any) => {
      throw new Error(`Pluto TV svarer ikke (${e?.message ?? e})`);
    });
    if (r.status >= 400) throw new Error(`Pluto TV svarte ${r.status} på kanallisten`);
    list = parsePlutoChannels(r.json);
  }
  if (!list.length) throw new Error('Pluto TV ga en tom kanalliste (Pluto finnes kanskje ikke i landet)');
  channelLists.set(net.key, { at: Date.now(), list });
  return list;
}

export class PlutoMissing extends Error {}

/** Kanalen med et av navnene i Plutos utvalg for landet. */
export async function findPlutoChannel(names: string[], net: Pick<Net, 'fetchJson' | 'key'>): Promise<PlutoChannel> {
  const hit = matchPlutoChannel(await plutoChannels(net), names);
  if (!hit) throw new PlutoMissing(`Pluto TV har ikke «${names[0]}» i landet ${net.key ? 'noden' : 'serveren'} står i`);
  return hit;
}

// ---------------------------------------------------------------- programoversikten

/** Ren: Plutos tidslinjer (v2: { data: [{ channelId, timelines }] } eller gammel liste med timelines per kanal). */
export function parsePlutoTimelines(json: unknown, tvgOf: (plutoId: string) => string | null): Programme[] {
  const rows: any[] = Array.isArray(json) ? json : Array.isArray((json as any)?.data) ? (json as any).data : [];
  const out: Programme[] = [];
  for (const r of rows) {
    const tvg = tvgOf(String(r?.channelId ?? r?._id ?? r?.id ?? '').toLowerCase());
    if (!tvg) continue;
    for (const t of Array.isArray(r.timelines) ? r.timelines : []) {
      const start = Date.parse(t?.start);
      const stop = Date.parse(t?.stop);
      if (!Number.isFinite(start) || !(stop > start)) continue;
      const ep = t.episode ?? {};
      const series = ep.series?.name ? String(ep.series.name) : null;
      const title = series ?? String(t.title ?? ep.name ?? 'Pluto TV');
      const sub = ep.name && String(ep.name) !== title ? String(ep.name) : t.title && String(t.title) !== title ? String(t.title) : null;
      const categories = [ep.genre, ep.subGenre].filter(Boolean).map(String);
      const movie = /film|movie/i.test(String(ep.series?.type ?? ''));
      out.push({
        channel: tvg,
        start,
        stop,
        title,
        subTitle: sub,
        desc: ep.description ? String(ep.description) : null,
        categories,
        kinds: [...new Set([...kindsFor(categories), ...(movie ? ['movie'] : [])])],
        season: Number.isFinite(+ep.season) && +ep.season > 0 ? +ep.season : null,
        episode: Number.isFinite(+ep.number) && +ep.number > 0 ? +ep.number : null,
      });
    }
  }
  return out;
}

/** Programmene for Pluto-kanalene (id → tvg-id) fra nå og `hours` fram (4 timer per forespørsel, som Plutos guide). */
export async function fetchPlutoEpg(ids: Map<string, string>, net: Pick<Net, 'fetchJson' | 'key'>, nowMs = Date.now(), hours = 24): Promise<Programme[]> {
  if (!ids.size) return [];
  const tvgOf = (id: string) => ids.get(id) ?? null;
  const s = await plutoSession(net);
  const out: Programme[] = [];
  const start = Math.floor(nowMs / 3600_000) * 3600_000 - 3600_000;
  if (s) {
    const list = [...ids.keys()];
    let ok = false;
    for (let t = start; t < nowMs + hours * 3600_000; t += 4 * 3600_000) {
      for (let i = 0; i < list.length; i += 100) {
        const q = new URLSearchParams({ start: new Date(t).toISOString(), channelIds: list.slice(i, i + 100).join(','), duration: '240' });
        const r = await net.fetchJson(`${TIMELINES_V2}?${q}`, { ...PLUTO_HEADERS, Authorization: `Bearer ${s.token}` }).catch(() => null);
        if (r && r.status < 400) {
          ok = true;
          out.push(...parsePlutoTimelines(r.json, tvgOf));
        }
      }
    }
    if (ok) return out;
  }
  const q = new URLSearchParams({ start: new Date(start).toISOString(), stop: new Date(nowMs + hours * 3600_000).toISOString() });
  const r = await net.fetchJson(`${CHANNELS_OLD}?${q}`, PLUTO_HEADERS);
  if (r.status >= 400) throw new Error(`Pluto svarte ${r.status} på programoversikten`);
  return parsePlutoTimelines(r.json, tvgOf);
}

export type { FetchJson };
