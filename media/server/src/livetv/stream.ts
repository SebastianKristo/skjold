/**
 * Strømmen Jellyfin får for de ferdige kanalene går gjennom Skjold-serveren:
 *
 *   /api/livetv/feed/ch/<kanal>.m3u8?k=…        hovedlisten: én variant, adressen til medielisten peker hit
 *   /api/livetv/stream/<kanal>/media.m3u8?…     medielisten: hentet fersk fra kringkasteren, kortet ned til live-kanten,
 *                                               nøkkeladressen (AES-128) skrevet om; segmentene går rett til CDN-et
 *   /api/livetv/stream/<kanal>/key?…            nøkkelen: hentet slik en nettleserspiller gjør det, bufret kort
 *   /api/livetv/stream/<kanal>/seg/<navn>?…     segmentene, bare når kanalen går via en annen Skjold-node (net.ts):
 *                                               da må også segmentene hentes fra nodens land
 *
 * Adressene under /stream/ er signert (HMAC med den hemmelige feed-nøkkelen) og tidsbegrenset, så bare Jellyfin på
 * denne serveren (som har fått dem fra feed-adressen) kan bruke dem, og bare mot adresser kringkasteren selv har gitt.
 */
import crypto from 'node:crypto';
import { HttpError } from '../util/misc.js';
import { absolutizePlaylist, parseMasterPlaylist, pickVariant, singleVariantPlaylist, type HlsMaster, type RecQuality } from './m3u.js';
import { LIVE_EDGE_SEGMENTS, defaultFetcher, fetchKey, maskUrl, rewriteMediaPlaylist, setStreamProblem, broadcaster, type Fetcher } from './hls.js';
import { feedKey, internalBase } from './store.js';
import type { PresetChannel } from './presets.js';
import { forgetResolved, resolveStream } from './resolve.js';

/** Medielisten: ffmpeg i Jellyfin bruker samme adresse så lenge kanalen står på. */
const MEDIA_TTL_S = 24 * 3600;
/** Nøkkelen: står i hver ny medieliste, så den kan være kort. Rundes av så adressen er lik i 10 min (ffmpeg henter
 *  nøkkelen på nytt bare når adressen endrer seg). */
const KEY_WINDOW_S = 600;

export type StreamKind = 'v' | 'a' | 'key' | 'seg';

const derived = new Map<string, { from: string; key: Buffer }>();
/** Egen nøkkel per bruk (`label`), avledet av den hemmelige feed-nøkkelen. Byttes feed-nøkkelen, slutter alle adressene å virke. */
export function derivedSecret(label: string): Buffer {
  const k = feedKey();
  const d = derived.get(label);
  if (d?.from === k) return d.key;
  const key = crypto.createHmac('sha256', k).update(label).digest();
  derived.set(label, { from: k, key });
  return key;
}
const secret = () => derivedSecret('skjold-livetv-stream');
const sig = (channelId: string, kind: StreamKind, u: string, exp: number) =>
  crypto.createHmac('sha256', secret()).update(`${channelId}\n${kind}\n${exp}\n${u}`).digest('base64url').slice(0, 32);

// ---------------------------------------------------------------- lange kildeadresser

/**
 * Kildeadresser lengre enn dette står ikke i Skjolds egne adresser, bare en kort referanse («ref:<id>»). Plutos
 * adresser har økt-tokenet (jwt) i spørrestrengen – flere kB, og det står også i adressene til medielistene. Med hele
 * adressen i `u=` ble Skjolds adresse over 4096 tegn: ffmpeg i Jellyfin kutter adresser i HLS-lister der (MAX_URL_SIZE),
 * signaturen stemte ikke lenger, og kanalen viste ingenting. Mange omvendte proxyer avviser også så lange adresser.
 */
export const LONG_UPSTREAM = 1000;
const refs = new Map<string, { url: string; at: number }>();
/** Lenger enn medielisteadressene til Jellyfin lever (24 t); brukes de, fornyes de */
const REF_TTL_MS = 26 * 3600_000;
const REF_MAX = 5000;

/** Adressen som skal stå (og signeres) i Skjolds adresse: kildeadressen selv, eller en referanse når den er lang. */
export function packUpstream(upstream: string, nowMs = Date.now()): string {
  if (upstream.length <= LONG_UPSTREAM) return upstream;
  const id = crypto.createHash('sha256').update(upstream).digest('base64url').slice(0, 24);
  refs.delete(id);
  refs.set(id, { url: upstream, at: nowMs });
  if (refs.size > REF_MAX) {
    // Eldste først (Map husker rekkefølgen; brukte flyttes bakerst)
    for (const [k, v] of refs) if (refs.size > REF_MAX || nowMs - v.at > REF_TTL_MS) refs.delete(k);
  }
  return `ref:${id}`;
}

/** Kildeadressen bak verdien i `u=`: adressen selv, eller den en referanse peker til (null = ukjent eller utløpt). */
export function unpackUpstream(v: unknown, nowMs = Date.now()): string | null {
  if (typeof v !== 'string') return null;
  if (/^https?:\/\//i.test(v)) return v;
  const id = /^ref:([\w-]{24})$/.exec(v)?.[1];
  const r = id ? refs.get(id) : undefined;
  if (!id || !r || nowMs - r.at > REF_TTL_MS) return null;
  refs.delete(id);
  refs.set(id, { url: r.url, at: nowMs });
  return r.url;
}

/** Signert, tidsbegrenset adresse til medielisten (`v` = varianten, `a` = eget lydspor) eller nøkkelen. */
export function streamUrl(channelId: string, kind: StreamKind, upstream: string, nowMs = Date.now()): string {
  const t = Math.floor(nowMs / 1000);
  const short = kind === 'key' || kind === 'seg';
  const exp = short ? (Math.floor(t / KEY_WINDOW_S) + 2) * KEY_WINDOW_S : t + MEDIA_TTL_S;
  const file = kind === 'key' ? 'key' : kind === 'seg' ? `seg/${segmentName(upstream)}` : 'media.m3u8';
  const u = packUpstream(upstream, nowMs);
  const q = `${short ? '' : `r=${kind}&`}u=${encodeURIComponent(u)}&x=${exp}&s=${sig(channelId, kind, u, exp)}`;
  return `${internalBase()}/api/livetv/stream/${encodeURIComponent(channelId)}/${file}?${q}`;
}

/** Sjekker signaturen og utløpet. Gir kildeadressen (også bak en referanse), ellers null. */
export function verifyStream(channelId: string, kind: StreamKind, upstream: unknown, exp: unknown, s: unknown, nowMs = Date.now()): string | null {
  if (typeof upstream !== 'string' || typeof s !== 'string' || !/^\d+$/.test(String(exp ?? ''))) return null;
  const x = Number(exp);
  if (x * 1000 < nowMs) return null;
  if (!/^(https?:\/\/|ref:)/i.test(upstream)) return null;
  const want = Buffer.from(sig(channelId, kind, upstream, x));
  const got = Buffer.from(s);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  return unpackUpstream(upstream, nowMs);
}

/** Ren-ish: hovedlisten Jellyfin (eller opptakeren, med `quality`) får – én variant, og medielisten(e) via Skjold. */
export function proxiedMaster(channelId: string, text: string, finalUrl: string, quality: RecQuality | null = null): string {
  const one = absolutizePlaylist(singleVariantPlaylist(text, 6_000_000, quality), finalUrl);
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

/**
 * Medielisten Jellyfin får: kortet ned til live-kanten, nøkkelen via Skjold, segmentene rett til kilden – eller via
 * Skjold når kanalen går gjennom en annen node (`segments: true`). Skjøtene (#EXT-X-DISCONTINUITY, reklameavbrudd)
 * står urørt, og DISCONTINUITY-SEQUENCE justeres når listen kortes ned.
 */
export function proxiedMedia(channelId: string, text: string, finalUrl: string, opts: { segments?: boolean } = {}): string {
  const seg = opts.segments ? (u: string) => streamUrl(channelId, 'seg', u) : undefined;
  return rewriteMediaPlaylist(text, finalUrl, { keep: LIVE_EDGE_SEGMENTS, keyUrl: (k) => streamUrl(channelId, 'key', k), segmentUrl: seg, mapUrl: seg });
}

/** Ren: filnavnet i en segmentadresse (ffmpeg og ExoPlayer ser på endelsen): bare trygge tegn. */
export function segmentName(upstream: string): string {
  let name = '';
  try {
    name = new URL(upstream).pathname.split('/').pop() ?? '';
  } catch {
    /* ugyldig */
  }
  name = name.replace(/[^\w.-]/g, '').slice(-60);
  return name && /\.\w{1,5}$/.test(name) ? name : 'seg.ts';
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
 * Henter en medieliste fra kringkasteren. Svarer kringkasteren 401/403/404/410 (tokenet i adressen har gått ut), slås
 * kanalen opp på nytt (ferskt token) og `choose` velger samme variant/lydspor i den nye hovedlisten. Den nye adressen
 * huskes i 6 timer. Gir teksten og adressen den kom fra (relative adresser i listen gjelder den).
 */
export async function fetchMediaPlaylist(
  channelId: string,
  preset: PresetChannel | null,
  upstream: string,
  choose: (master: HlsMaster) => string | null | undefined,
  fetcher: Fetcher = defaultFetcher,
  /** Nytt oppslag av hovedlisten (utløpt token). Standard: kringkasterens API for ferdige kanaler */
  reresolve: (() => Promise<string>) | null = preset ? () => resolveStream(preset) : null,
): Promise<{ text: string; url: string }> {
  const m = moved.get(upstream);
  let url = m && Date.now() - m.at < MOVED_TTL_MS ? m.url : upstream;
  let r = await getText(fetcher, url).catch((e: any) => {
    throw new HttpError(502, `Får ikke kontakt med ${maskUrl(url)} (${e?.message ?? e})`);
  });
  if ([401, 403, 404, 410].includes(r.status) && reresolve) {
    forgetResolved(channelId);
    const master = await reresolve()
      .then((u) => getText(fetcher, u))
      .catch(() => null);
    const next = master && master.status < 400 && isMaster(master.text) ? choose(parseMasterPlaylist(master.text)) : null;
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
  return { text: r.text, url: r.url };
}

/** Henter en medieliste for Jellyfin (samme valg av variant/lydspor som hovedlisten Jellyfin fikk). */
export async function mediaPlaylistFor(
  channelId: string,
  preset: PresetChannel | null,
  kind: 'v' | 'a',
  upstream: string,
  fetcher: Fetcher = defaultFetcher,
  opts: { reresolve?: (() => Promise<string>) | null; segments?: boolean } = {},
): Promise<string> {
  const choose = (master: HlsMaster) => {
    const pick = pickVariant(master);
    return pick ? (kind === 'a' ? pick.audio?.uri : pick.variant.uri) : null;
  };
  const r = await fetchMediaPlaylist(channelId, preset, upstream, choose, fetcher, opts.reresolve !== undefined ? opts.reresolve : preset ? () => resolveStream(preset) : null);
  return isMaster(r.text) ? proxiedMaster(channelId, r.text, r.url) : proxiedMedia(channelId, r.text, r.url, { segments: opts.segments });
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
