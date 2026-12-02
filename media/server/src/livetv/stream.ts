/**
 * Strømmen Jellyfin får for de ferdige kanalene går gjennom Skjold-serveren:
 *
 *   /api/livetv/feed/ch/<kanal>.m3u8?k=…        hovedlisten: én variant, adressen til medielisten peker hit
 *   /api/livetv/stream/<kanal>/media.m3u8?…     medielisten: hentet fersk fra kringkasteren, kortet ned til live-kanten,
 *                                               nøkkeladressen (AES-128) skrevet om; segmentene går rett til CDN-et
 *   /api/livetv/stream/<kanal>/key?…            nøkkelen: hentet slik en nettleserspiller gjør det, bufret kort
 *
 * Adressene under /stream/ er signert (HMAC med den hemmelige feed-nøkkelen) og tidsbegrenset, så bare Jellyfin på
 * denne serveren (som har fått dem fra feed-adressen) kan bruke dem, og bare mot adresser kringkasteren selv har gitt.
 */
import crypto from 'node:crypto';
import { HttpError } from '../util/misc.js';
import { absolutizePlaylist, parseMasterPlaylist, pickVariant, singleVariantPlaylist } from './m3u.js';
import { LIVE_EDGE_SEGMENTS, defaultFetcher, fetchKey, maskUrl, rewriteMediaPlaylist, setStreamProblem, broadcaster, type Fetcher } from './hls.js';
import { feedKey, internalBase } from './store.js';
import type { PresetChannel } from './presets.js';
import { forgetResolved, resolveStream } from './resolve.js';

/** Medielisten: ffmpeg i Jellyfin bruker samme adresse så lenge kanalen står på. */
const MEDIA_TTL_S = 24 * 3600;
/** Nøkkelen: står i hver ny medieliste, så den kan være kort. Rundes av så adressen er lik i 10 min (ffmpeg henter
 *  nøkkelen på nytt bare når adressen endrer seg). */
const KEY_WINDOW_S = 600;

export type StreamKind = 'v' | 'a' | 'key';

let derived: { from: string; key: Buffer } | null = null;
function secret(): Buffer {
  const k = feedKey();
  if (derived?.from !== k) derived = { from: k, key: crypto.createHmac('sha256', k).update('skjold-livetv-stream').digest() };
  return derived.key;
}
const sig = (channelId: string, kind: StreamKind, u: string, exp: number) =>
  crypto.createHmac('sha256', secret()).update(`${channelId}\n${kind}\n${exp}\n${u}`).digest('base64url').slice(0, 32);

/** Signert, tidsbegrenset adresse til medielisten (`v` = varianten, `a` = eget lydspor) eller nøkkelen. */
export function streamUrl(channelId: string, kind: StreamKind, upstream: string, nowMs = Date.now()): string {
  const t = Math.floor(nowMs / 1000);
  const exp = kind === 'key' ? (Math.floor(t / KEY_WINDOW_S) + 2) * KEY_WINDOW_S : t + MEDIA_TTL_S;
  const file = kind === 'key' ? 'key' : 'media.m3u8';
  const q = `${kind === 'key' ? '' : `r=${kind}&`}u=${encodeURIComponent(upstream)}&x=${exp}&s=${sig(channelId, kind, upstream, exp)}`;
  return `${internalBase()}/api/livetv/stream/${encodeURIComponent(channelId)}/${file}?${q}`;
}

/** Sjekker signaturen og utløpet. */
export function verifyStream(channelId: string, kind: StreamKind, upstream: unknown, exp: unknown, s: unknown, nowMs = Date.now()): boolean {
  if (typeof upstream !== 'string' || typeof s !== 'string' || !/^\d+$/.test(String(exp ?? ''))) return false;
  const x = Number(exp);
  if (x * 1000 < nowMs) return false;
  if (!/^https?:\/\//i.test(upstream)) return false;
  const want = Buffer.from(sig(channelId, kind, upstream, x));
  const got = Buffer.from(s);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/** Ren-ish: hovedlisten Jellyfin får – én variant, og medielisten(e) via Skjold. */
export function proxiedMaster(channelId: string, text: string, finalUrl: string): string {
  const one = absolutizePlaylist(singleVariantPlaylist(text), finalUrl);
  return one
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith('#EXT-X-MEDIA:')) return line.replace(/URI="([^"]+)"/, (_m, u: string) => `URI="${streamUrl(channelId, 'a', u)}"`);
      if (t.startsWith('#')) return line;
      return streamUrl(channelId, 'v', t);
    })
    .join('\n');
}

/** Medielisten Jellyfin får: kortet ned til live-kanten, nøkkelen via Skjold, segmentene rett til kilden. */
export function proxiedMedia(channelId: string, text: string, finalUrl: string): string {
  return rewriteMediaPlaylist(text, finalUrl, { keep: LIVE_EDGE_SEGMENTS, keyUrl: (k) => streamUrl(channelId, 'key', k) });
}

/** Lister som ble flyttet (nytt token hos kringkasteren): gammel adresse → ny. */
const moved = new Map<string, { url: string; at: number }>();
const MOVED_TTL_MS = 6 * 3600_000;

const isMaster = (text: string) => /#EXT-X-STREAM-INF:/.test(text);

async function getText(fetcher: Fetcher, url: string) {
  const r = await fetcher(url, { maxBytes: 8 * 1024 * 1024, range: false });
  return { status: r.status, url: r.url, text: r.body.toString('utf8') };
}

/**
 * Henter en medieliste for Jellyfin. Svarer kringkasteren 401/403/404/410 (tokenet i adressen har gått ut), slås
 * kanalen opp på nytt (ferskt token) og samme valg av variant/lydspor gjøres i den nye hovedlisten.
 */
export async function mediaPlaylistFor(
  channelId: string,
  preset: PresetChannel | null,
  kind: 'v' | 'a',
  upstream: string,
  fetcher: Fetcher = defaultFetcher,
): Promise<string> {
  const m = moved.get(upstream);
  let url = m && Date.now() - m.at < MOVED_TTL_MS ? m.url : upstream;
  let r = await getText(fetcher, url).catch((e: any) => {
    throw new HttpError(502, `Får ikke kontakt med ${maskUrl(url)} (${e?.message ?? e})`);
  });
  if ([401, 403, 404, 410].includes(r.status) && preset) {
    forgetResolved(preset.id);
    const master = await resolveStream(preset)
      .then((u) => getText(fetcher, u))
      .catch(() => null);
    const pick = master && master.status < 400 && isMaster(master.text) ? pickVariant(parseMasterPlaylist(master.text)) : null;
    const next = pick ? (kind === 'a' ? pick.audio?.uri : pick.variant.uri) : null;
    if (master && next) {
      url = new URL(next, master.url).toString();
      moved.set(upstream, { url, at: Date.now() });
      r = await getText(fetcher, url);
    }
  }
  if (r.status >= 400) {
    const msg = `${broadcaster(preset, url)} ga ${r.status} på medielisten${r.status === 403 && preset?.geo ? ' – strømmen er sperret utenfor hjemlandet eller adressen er utløpt' : ''}`;
    setStreamProblem(channelId, msg);
    throw new HttpError(502, msg);
  }
  if (!r.text.trimStart().startsWith('#EXTM3U')) throw new HttpError(502, 'Kilden ga ikke en HLS-liste');
  return isMaster(r.text) ? proxiedMaster(channelId, r.text, r.url) : proxiedMedia(channelId, r.text, r.url);
}

/** Nøkkelen for Jellyfin. Kaster med en tydelig norsk feil (og merker kanalen) når den ikke kan hentes. */
export async function keyFor(channelId: string, preset: PresetChannel | null, upstream: string, fetcher?: Fetcher): Promise<{ key: Buffer; via: string | null }> {
  const r = await fetchKey(upstream, { preset, fetcher });
  if (!r.key) {
    setStreamProblem(channelId, r.error);
    throw new HttpError(502, r.error ?? 'Fikk ikke nøkkelen');
  }
  setStreamProblem(channelId, null);
  return { key: r.key, via: r.via };
}
