/**
 * Direkte avspilling av direkte-TV gjennom Skjold – uten Jellyfin-omkoding (docs/DIREKTE-TV.md § Direkte avspilling).
 *
 * For kanaler der hovedlisten sier H.264 (avc1/avc3) og AAC (mp4a.40.x) spiller klienten kringkasterens HLS selv,
 * men alt går gjennom Skjold-serveren:
 *
 *   /api/livetv/play/<kanal>/master.m3u8?a=&q=&x=&s=   hovedlisten: variantene med H.264 + AAC (opp til brukerens kvalitet)
 *   /api/livetv/play/<kanal>/media.m3u8?a=&x=&u=&s=    medielisten: fersk fra kringkasteren, de siste 15 segmentene,
 *                                                     start ved live-kanten, nøkkelen og segmentene via Skjold
 *   /api/livetv/play/<kanal>/key?a=&x=&u=&s=           AES-128-nøkkelen (hentet slik en nettleserspiller gjør det)
 *   /api/livetv/play/<kanal>/seg/<navn>?a=&x=&u=&s=    segmentene, strømmet rett gjennom (ingen bufring)
 *
 * Da slipper klienten CORS mot kringkasterens CDN, og geosperren gjelder serverens IP (som står i hjemlandet) – eller IP-en
 * til noden kanalen går gjennom (net.ts, f.eks. hytta i Sverige for SVT).
 * Adressene er signert per bruker og kanal (HMAC med en nøkkel avledet av den hemmelige feed-nøkkelen): hovedlisten og
 * medielisten i 8 timer, nøkkelen og segmentene i 10–20 minutter (de signeres på nytt i hver ny medieliste). Proxyen
 * henter bare adresser Skjold selv har skrevet inn i listene, og bare fra vertene i den valgte strømmen – den er ingen
 * åpen proxy. Vanlig HLS-kryptering (AES-128 med åpen nøkkel) er ikke DRM; SAMPLE-AES, FairPlay og Widevine røres ikke.
 */
import crypto from 'node:crypto';
import { get } from '../db.js';
import { HttpError } from '../util/misc.js';
import { qualityById } from '../playback/profiles.js';
import { parseMasterPlaylist, pickVariant, type HlsMaster, type HlsRendition, type HlsVariant } from './m3u.js';
import { hostOf, maskUrl, parseMediaPlaylist, plutoErrorClip, plutoOrigin, rewriteMediaPlaylist, userAgentFor, type Fetcher } from './hls.js';
import { derivedSecret, fetchMediaPlaylist, packUpstream, segmentName, unpackUpstream } from './stream.js';
import { presetById, type PresetChannel } from './presets.js';
import { forgetResolved, isPlutoRow, resolveRow } from './resolve.js';
import { netFor, type Net } from './net.js';
import { PLUTO_PROFILES, forgetPlutoSession, nextPlutoProfile, plutoBootError } from './pluto.js';
import { sourceById, type ChannelRow } from './store.js';

/** Segmenter fra live-kanten i medielisten klienten får (ca. 60 s hos NRK) */
export const DIRECT_EDGE_SEGMENTS = 15;
/** Hovedlisten og medielisten (klienten bruker samme adresse så lenge kanalen står på) */
export const PLAY_TTL_S = 8 * 3600;
/** Nøkkelen og segmentene: står i hver ny medieliste, så de kan være korte (rundes av til 10 min) */
const SHORT_WINDOW_S = 600;

export type PlayKind = 'm' | 'v' | 'k' | 's';

const secret = () => derivedSecret('skjold-livetv-play');
const sig = (kind: PlayKind, channelId: string, userId: string, exp: number, data: string) =>
  crypto.createHmac('sha256', secret()).update(`${kind}\n${channelId}\n${userId}\n${exp}\n${data}`).digest('base64url').slice(0, 32);

const qs = (p: Record<string, string | number>) => new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)])).toString();
const base = (channelId: string) => `/api/livetv/play/${encodeURIComponent(channelId)}`;

/** Signert adresse til hovedlisten (relativ til serveren – klienten legger på sin egen adresse). */
export function playMasterUrl(channelId: string, userId: string, quality: string, nowMs = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + PLAY_TTL_S;
  return `${base(channelId)}/master.m3u8?${qs({ a: userId, q: quality, x: exp, s: sig('m', channelId, userId, exp, quality) })}`;
}

export interface PlayAuth {
  userId: string;
  /** Utløpet for hovedlisten/medielisten (sekunder) */
  exp: number;
}

/** Adressen til en medieliste: lever like lenge som hovedlisten den står i. */
export function playMediaUrl(channelId: string, auth: PlayAuth, upstream: string): string {
  // Lange kildeadresser (Plutos økt-token) står som en kort referanse (stream.ts › packUpstream)
  const u = packUpstream(upstream);
  return `${base(channelId)}/media.m3u8?${qs({ a: auth.userId, x: auth.exp, u, s: sig('v', channelId, auth.userId, auth.exp, u) })}`;
}

const shortExp = (auth: PlayAuth, nowMs: number) => Math.min(auth.exp, (Math.floor(nowMs / 1000 / SHORT_WINDOW_S) + 2) * SHORT_WINDOW_S);

/** Nøkkeladressen: lik i 10 min (spilleren henter nøkkelen på nytt bare når adressen endrer seg). */
export function playKeyUrl(channelId: string, auth: PlayAuth, upstream: string, nowMs = Date.now()): string {
  const exp = shortExp(auth, nowMs);
  const u = packUpstream(upstream, nowMs);
  return `${base(channelId)}/key?${qs({ a: auth.userId, x: exp, u, s: sig('k', channelId, auth.userId, exp, u) })}`;
}

/** Filnavnet i segmentadressen (spillere som ExoPlayer ser på endelsen): bare trygge tegn. */
export { segmentName };

export function playSegmentUrl(channelId: string, auth: PlayAuth, upstream: string, nowMs = Date.now()): string {
  const exp = shortExp(auth, nowMs);
  const u = packUpstream(upstream, nowMs);
  return `${base(channelId)}/seg/${segmentName(upstream)}?${qs({ a: auth.userId, x: exp, u, s: sig('s', channelId, auth.userId, exp, u) })}`;
}

const userActive = (userId: string) => {
  try {
    // `active` kommer fra avatars.ts (0 = deaktivert, f.eks. fjernet i Skjold Cloud)
    const u = get<{ active?: number }>('SELECT * FROM users WHERE id = ?', userId);
    return !!u && u.active !== 0;
  } catch {
    return false;
  }
};

/**
 * Sjekker signaturen, utløpet og at brukeren fortsatt finnes. `data` er kvaliteten (hovedlisten) eller adressen hos
 * kringkasteren (resten; en referanse til en lang adresse slås opp). Gir brukeren og utløpet, eller null.
 */
export function verifyPlay(
  kind: PlayKind,
  channelId: string,
  q: { a?: unknown; x?: unknown; s?: unknown; u?: unknown; q?: unknown },
  nowMs = Date.now(),
  isActive: (userId: string) => boolean = userActive,
): (PlayAuth & { data: string }) | null {
  const userId = q.a;
  const data = kind === 'm' ? q.q : q.u;
  if (typeof userId !== 'string' || !userId || typeof q.s !== 'string' || typeof data !== 'string' || !/^\d+$/.test(String(q.x ?? ''))) return null;
  const exp = Number(q.x);
  if (exp * 1000 < nowMs) return null;
  if (kind !== 'm' && !/^(https?:\/\/|ref:)/i.test(data)) return null;
  const want = Buffer.from(sig(kind, channelId, userId, exp, data));
  const got = Buffer.from(q.s);
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  if (!isActive(userId)) return null;
  const upstream = kind === 'm' ? data : unpackUpstream(data, nowMs);
  if (!upstream) return null;
  return { userId, exp, data: upstream };
}

// ---------------------------------------------------------------- vertene i strømmen

/** Vertene i strømmen per kanal (hovedliste, medielister, nøkkel, segmenter) – bare disse kan proxyen hente fra. */
const hosts = new Map<string, Map<string, number>>();
const HOST_TTL_MS = 12 * 3600_000;

export function allowHosts(channelId: string, urls: (string | null | undefined)[]) {
  let m = hosts.get(channelId);
  if (!m) hosts.set(channelId, (m = new Map()));
  const t = Date.now();
  for (const u of urls) {
    const h = u ? hostOf(u) : '';
    if (h) m.set(h.toLowerCase(), t);
  }
}

export function hostAllowed(channelId: string, url: string): boolean {
  const seen = hosts.get(channelId)?.get(hostOf(url).toLowerCase());
  return seen != null && Date.now() - seen < HOST_TTL_MS;
}

export function forgetHosts() {
  hosts.clear();
  masters.clear();
}

// ---------------------------------------------------------------- hvilke varianter som kan spilles direkte (rent – testet)

const H264 = /^avc[13]\./i;
const AAC = /^mp4a\.40\.\d+$/i;

const heightOf = (v: HlsVariant) => Number(/x(\d+)/.exec(v.resolution ?? '')?.[1] ?? 0);

export type DirectPick = { variants: HlsVariant[]; codecs: string[] } | { variants: null; reason: string };

/**
 * Variantene klienten kan spille selv: med bilde, H.264 og AAC (står i CODECS), helst med lyden i samme spor (ellers
 * med lyden i et eget spor, som SVT – spillerne henter da to lister), opp til kvaliteten brukeren har valgt
 * (bitrate og høyde). Den Skjold ville valgt for Jellyfin står først (spillerne starter med den første), så resten
 * fra lav til høy. Mangler CODECS, spilles kanalen gjennom Jellyfin som før.
 */
export function directVariants(
  master: HlsMaster,
  limit: { maxBandwidth?: number | null; maxHeight?: number | null } = {},
  /** Pluto TV sender alltid H.264 + AAC (MPEG-TS), men sier det ikke alltid i CODECS */
  assumeH264Aac = false,
): DirectPick {
  if (!master.variants.length) return { variants: null, reason: 'kilden er en medieliste uten kodekinformasjon' };
  // Pluto oppgir ikke alltid oppløsning eller kodeker, men sender alltid bilde (H.264) og lyd (AAC) i varianten
  const video = master.variants.filter((v) => (v.hasVideo || (assumeH264Aac && !v.codecs.length)) && !v.audioOnly);
  if (!video.length) return { variants: null, reason: 'ingen variant med bilde' };
  const ok = video.filter(
    (v) =>
      (assumeH264Aac && !v.codecs.length) ||
      (v.videoCodecs.length > 0 && v.videoCodecs.every((c) => H264.test(c)) && v.audioCodecs.length > 0 && v.audioCodecs.every((c) => AAC.test(c))),
  );
  if (!ok.length) {
    if (video.every((v) => !v.codecs.length)) return { variants: null, reason: 'hovedlisten sier ikke hvilke kodeker strømmen har' };
    const codecs = [...new Set(video.flatMap((v) => v.codecs))].join(', ');
    return { variants: null, reason: `kodekene er ${codecs} – direkte avspilling krever H.264 og AAC` };
  }
  // Helst lyden i samme spor som bildet (færre lister å hente). Har ingen variant det, brukes egne lydspor: alle spillerne
  // (hls.js i nettleseren, AVPlayer og ExoPlayer) spiller dem, og ffmpeg i Jellyfin får det ikke alltid til (SVT, fMP4).
  const inOne = ok.filter((v) => !v.separateAudio);
  const muxed = inOne.length ? inOne : ok;
  const fits = muxed.filter((v) => (!limit.maxBandwidth || v.bandwidth <= limit.maxBandwidth) && (!limit.maxHeight || !heightOf(v) || heightOf(v) <= limit.maxHeight));
  const pool = fits.length ? fits : [[...muxed].sort((a, b) => a.bandwidth - b.bandwidth)[0]!];
  const first = pickVariant({ ...master, variants: pool })?.variant ?? pool[0]!;
  const variants = [first, ...pool.filter((v) => v !== first).sort((a, b) => a.bandwidth - b.bandwidth)];
  const codecs = [...new Set(variants.flatMap((v) => [...v.videoCodecs, ...v.audioCodecs]))];
  return { variants, codecs: codecs.length ? codecs : ['avc1', 'mp4a.40.2'] };
}

const absUrl = (u: string, b: string) => {
  try {
    return new URL(u, b).toString();
  } catch {
    return u;
  }
};

/**
 * Ren: hovedlisten klienten får – de valgte variantene og lydsporene deres, med medielistene via Skjold (`media`).
 * Undertekster (egne lister) og I-frame-lister tas ikke med.
 */
export function directMasterPlaylist(master: HlsMaster, masterUrl: string, variants: HlsVariant[], media: (upstream: string) => string): string {
  const groups = new Set(variants.map((v) => v.audioGroup).filter(Boolean) as string[]);
  const version = master.head.find((l) => l.startsWith('#EXT-X-VERSION'));
  const out = ['#EXTM3U'];
  if (version) out.push(version.trim());
  if (master.head.some((l) => l.trim() === '#EXT-X-INDEPENDENT-SEGMENTS')) out.push('#EXT-X-INDEPENDENT-SEGMENTS');
  // Ett lydspor er standard i hver gruppe: norsk/svensk/dansk først (som for Jellyfin), aldri synstolking når det finnes
  // andre – ellers kunne spilleren starte med «Uppläst undertext» (SVT).
  const chosen = new Set<HlsRendition>();
  for (const g of groups) {
    const list = master.renditions.filter((r) => r.type === 'AUDIO' && r.group === g);
    const plain = list.filter((r) => !describesVideo(r));
    const pool = plain.length ? plain : list;
    const nordic = (r: HlsRendition) => NORDIC_LANG.test(r.language ?? '');
    const pick = pool.find((r) => nordic(r) && r.isDefault) ?? pool.find(nordic) ?? pool.find((r) => r.isDefault) ?? pool[0];
    if (pick) chosen.add(pick);
  }
  for (const r of master.renditions) {
    if (r.type !== 'AUDIO' || !groups.has(r.group)) continue;
    let line = r.uri ? r.line.replace(/URI="([^"]+)"/, () => `URI="${media(absUrl(r.uri!, masterUrl))}"`) : r.line;
    const def = chosen.has(r) ? 'YES' : 'NO';
    line = /DEFAULT=(YES|NO)/.test(line) ? line.replace(/DEFAULT=(YES|NO)/, `DEFAULT=${def}`) : `${line},DEFAULT=${def}`;
    if (!chosen.has(r)) line = /AUTOSELECT=(YES|NO)/.test(line) ? line.replace(/AUTOSELECT=(YES|NO)/, 'AUTOSELECT=NO') : line;
    out.push(line);
  }
  for (const v of variants) {
    out.push(v.inf.replace(/,SUBTITLES="[^"]*"/, '').replace(/,CLOSED-CAPTIONS=("[^"]*"|NONE)/, ''));
    out.push(media(absUrl(v.uri, masterUrl)));
  }
  return `${out.join('\n')}\n`;
}

const NORDIC_LANG = /^(no|nb|nn|nor|nob|nno|sv|swe|da|dan)(?![a-z])(?!-x-tal)/i;
/** Synstolking / opplest tekst (SVT: språkkoden sv-x-tal), ikke vanlig lyd */
const describesVideo = (r: HlsRendition) => /describes-video/i.test(r.line) || /-x-tal\b/i.test(r.language ?? '') || /uppläst|synstolk|syntolk/i.test(r.name ?? '');

// ---------------------------------------------------------------- henting

const masters = new Map<string, { text: string; url: string; at: number }>();
const MASTER_TTL_MS = 20_000;

const userAgentOf = (row: ChannelRow) => (row.preset_id ? null : sourceById(row.source_id)?.user_agent ?? null);
const withUa = (fetcher: Fetcher, ua: string | null): Fetcher => (u, o) => fetcher(u, { ...o, userAgent: o?.userAgent ?? ua });

/** Hvor kanalen hentes fra: direkte eller via en annen Skjold-node. `fetcher` overstyrer (testene). */
const getterFor = (row: ChannelRow, net: Net, fetcher?: Fetcher) => withUa(fetcher ?? net.fetcher, userAgentOf(row));
/** Kanalen slås opp ved avspilling (ferdige kanaler og Pluto) – da kan et utløpt token rettes med et nytt oppslag */
const resolvable = (row: ChannelRow) => !!presetById(row.preset_id) || isPlutoRow(row);

/** Ren: norsk forklaring når Plutos stitcher ikke gir hovedlisten (med grunnen til at det ikke ble en Pluto-økt). */
export function plutoMasterFailure(status: number, bootError: string | null): string {
  const why =
    status === 401 || status === 403
      ? ' – Pluto godtok ikke økten, eller kanalen sendes ikke i landet serveren (eller noden) står i'
      : status === 404 || status === 410
        ? ' – kanalen finnes ikke hos Pluto i dette landet (kanal-id-ene er ulike fra land til land)'
        : '';
  return `Pluto TV ga ${status} på hovedlisten${why}${bootError ? `. ${bootError}` : ''}`;
}

/** Hovedlisten fra kringkasteren (bufret 20 s, så oppstarten ikke henter den to ganger). */
export async function upstreamMaster(row: ChannelRow, fetcher?: Fetcher): Promise<{ text: string; url: string }> {
  const c = masters.get(row.id);
  if (c && Date.now() - c.at < MASTER_TTL_MS) return c;
  const net = netFor(row);
  const get = getterFor(row, net, fetcher);
  const once = async (): Promise<{ status: number; text: string; url: string }> => {
    const url = await resolveRow(row, net).catch((e: any) => {
      throw new HttpError(502, String(e?.message ?? e));
    });
    const r = await get(url, { maxBytes: 2 * 1024 * 1024, range: false });
    return { status: r.status, text: r.body.toString('utf8'), url: r.url || url };
  };
  let r = await once();
  if (r.status >= 400 && resolvable(row)) {
    // Utløpt token eller økt: slå opp på nytt
    forgetResolved(row.id);
    r = await once();
  }
  if (r.status >= 400) throw new HttpError(502, isPlutoRow(row) ? plutoMasterFailure(r.status, plutoBootError(net.key)) : `Kilden ga ${r.status} på hovedlisten`);
  if (!r.text.trimStart().startsWith('#EXTM3U')) throw new HttpError(502, isPlutoRow(row) ? 'Pluto TV ga ikke en HLS-liste' : 'Kilden ga ikke en HLS-liste');
  const out = { text: r.text, url: r.url, at: Date.now() };
  masters.set(row.id, out);
  return out;
}

const limitsOf = (qualityId: string) => {
  const q = qualityById(qualityId);
  return { maxBandwidth: q.videoBitrate ? (q.videoBitrate + (q.audioBitrate ?? 192)) * 1000 : null, maxHeight: q.maxHeight };
};

/** Hovedlisten klienten får (route: master.m3u8). */
export async function directMaster(row: ChannelRow, auth: PlayAuth, qualityId: string, fetcher?: Fetcher): Promise<string> {
  const m = await upstreamMaster(row, fetcher);
  const master = parseMasterPlaylist(m.text);
  const pick = directVariants(master, limitsOf(qualityId), isPlutoRow(row));
  if (!pick.variants) throw new HttpError(502, `Kanalen kan ikke spilles direkte: ${pick.reason}`);
  allowHosts(row.id, [m.url, ...pick.variants.map((v) => absUrl(v.uri, m.url)), ...master.renditions.map((r) => (r.uri ? absUrl(r.uri, m.url) : null))]);
  return directMasterPlaylist(master, m.url, pick.variants, (u) => playMediaUrl(row.id, auth, u));
}

/** De siste `n` delene av stien (uten spørrestreng), f.eks. «720p/index.m3u8». */
const tailOf = (u: string, n: number) => {
  const path = u.replace(/[?#].*$/, '').replace(/^[a-z]+:\/\/[^/]+/i, '');
  return path.split('/').filter(Boolean).slice(-n).join('/');
};

/**
 * Ny hovedliste etter utløpt token: samme variant som før (samme to siste stideler, ellers samme filnavn når bare én
 * har det), ellers den Skjold ville valgt.
 */
export const sameVariant = (old: string) => (master: HlsMaster): string | null => {
  const all = [...master.variants.map((v) => v.uri), ...(master.renditions.map((r) => r.uri).filter(Boolean) as string[])];
  const two = all.filter((u) => tailOf(u, 2) && tailOf(u, 2) === tailOf(old, 2));
  if (two.length === 1) return two[0]!;
  const one = all.filter((u) => tailOf(u, 1) === tailOf(old, 1));
  if (one.length === 1) return one[0]!;
  return pickVariant(master)?.variant.uri ?? null;
};

/** Medielisten klienten får (route: media.m3u8): live-kanten, nøkkelen og segmentene via Skjold. */
export async function directMedia(row: ChannelRow, auth: PlayAuth, upstream: string, fetcher?: Fetcher, nowMs = Date.now()): Promise<string> {
  const preset: PresetChannel | null = presetById(row.preset_id) ?? null;
  const net = netFor(row);
  const reresolve = resolvable(row) ? () => resolveRow(row, net) : null;
  const r = await fetchMediaPlaylist(row.id, preset, upstream, sameVariant(upstream), getterFor(row, net, fetcher), reresolve);
  if (/#EXT-X-STREAM-INF:/.test(r.text)) throw new HttpError(502, 'Kilden ga en hovedliste der det skulle vært en medieliste');
  const parsed = parseMediaPlaylist(r.text, r.url);
  if (parsed.drm) throw new HttpError(502, `Strømmen er DRM-beskyttet (${parsed.encryption}) – den spilles ikke av Skjold`);
  const tail = parsed.entries.slice(-DIRECT_EDGE_SEGMENTS - 1);
  allowHosts(row.id, [r.url, parsed.init, ...tail.map((e) => e.uri), ...tail.map((e) => e.key?.uri)]);
  const seg = (u: string) => playSegmentUrl(row.id, auth, u, nowMs);
  return rewriteMediaPlaylist(r.text, r.url, {
    keep: DIRECT_EDGE_SEGMENTS,
    startAtEdge: true,
    keyUrl: (k) => playKeyUrl(row.id, auth, k, nowMs),
    segmentUrl: seg,
    mapUrl: seg,
  });
}

const SEGMENT_TYPES: Record<string, string> = {
  ts: 'video/mp2t',
  m4s: 'video/iso.segment',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  vtt: 'text/vtt',
};

/** Content-Type for et segment: kildens, ellers fra endelsen (MPEG-TS når den er ukjent). */
export function segmentType(upstreamType: string | null, upstream: string): string {
  const t = (upstreamType ?? '').split(';')[0]!.trim().toLowerCase();
  if (t && t !== 'application/octet-stream' && t !== 'binary/octet-stream') return t;
  const ext = /\.(\w+)$/.exec(segmentName(upstream))?.[1]?.toLowerCase() ?? '';
  return SEGMENT_TYPES[ext] ?? 'video/mp2t';
}

/**
 * Åpner et segment hos kringkasteren for strømming (pipe) til klienten. `Range` sendes videre (EXT-X-BYTERANGE).
 * Tidsavbrudd bare til svaret begynner; avbryter klienten, avbrytes hentingen (`signal`).
 */
export async function openSegment(
  row: ChannelRow,
  upstream: string,
  opts: { range?: string; signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new Error('svarte ikke i tide')), 15_000);
  opts.signal?.addEventListener('abort', () => ac.abort(opts.signal!.reason), { once: true });
  const headers = {
    'User-Agent': userAgentFor(upstream, userAgentOf(row)),
    Accept: '*/*',
    ...plutoOrigin(upstream),
    ...(opts.range ? { Range: opts.range } : {}),
  };
  try {
    if (opts.fetchImpl) return await opts.fetchImpl(upstream, { headers, redirect: 'follow', signal: ac.signal });
    // Rett fra kilden, eller gjennom noden kanalen går via
    return await netFor(row).fetchImpl(upstream, { headers, signal: ac.signal });
  } catch (e: any) {
    throw new HttpError(502, `Får ikke hentet segmentet fra ${maskUrl(upstream)} (${e?.message ?? e})`);
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- kan kanalen spilles direkte?

export interface DirectPlay {
  /** Hovedlisten via Skjold (relativ adresse, signert for brukeren og kanalen) */
  url: string;
  /** Kodekene i variantene, f.eks. ["avc1.64001f", "mp4a.40.2"] */
  codecs: string[];
  /** Antall varianter klienten får */
  variants: number;
  /** Den første (startvarianten), f.eks. «1280x720» */
  resolution: string | null;
  /** «AES-128» når segmentene er kryptert med vanlig HLS-kryptering */
  encryption: string | null;
}

/** Nye Pluto-forsøk startes bare innenfor denne tiden (hvert forsøk kan ta opptil ~30 s via en node). */
export const PLUTO_RETRY_BUDGET_MS = 25_000;

/**
 * Sjekker om kanalen kan spilles direkte via Skjold: hovedlisten (H.264 + AAC) og startvariantens medieliste (svarer,
 * ingen DRM). Gir adressen klienten skal bruke, eller grunnen til at Jellyfin må omkode.
 */
export async function directPlayFor(
  row: ChannelRow,
  userId: string,
  qualityId: string,
  fetcher?: Fetcher,
  attempt = 0,
  /** Klokkeslett (ms) da nye forsøk ikke lenger startes – svaret må komme før en proxy foran Skjold gir opp */
  deadline = Date.now() + PLUTO_RETRY_BUDGET_MS,
): Promise<{ ok: true; play: DirectPlay } | { ok: false; reason: string; fetchFailed?: boolean }> {
  try {
    const m = await upstreamMaster(row, fetcher);
    const master = parseMasterPlaylist(m.text);
    const pick = directVariants(master, limitsOf(qualityId), isPlutoRow(row));
    if (!pick.variants) return { ok: false, reason: pick.reason };
    const first = pick.variants[0]!;
    const mediaUrl = absUrl(first.uri, m.url);
    const r = await getterFor(row, netFor(row), fetcher)(mediaUrl, { maxBytes: 8 * 1024 * 1024, range: false });
    if (r.status >= 400) return { ok: false, reason: `${isPlutoRow(row) ? 'Pluto TV' : 'kilden'} ga ${r.status} på medielisten`, fetchFailed: true };
    const mediaText = r.body.toString('utf8');
    if (isPlutoRow(row) && plutoErrorClip(mediaText)) {
      // Pluto sender feilklippet sitt: neste måte å be om økten på (pluto.ts, PLUTO_PROFILES), så prøv igjen. Etter en
      // hel runde uten hell får serveren også ny enhets-id.
      const key = netFor(row).key;
      forgetPlutoSession(key, nextPlutoProfile(key) === PLUTO_PROFILES[0]);
      masters.delete(row.id);
      forgetResolved(row.id);
      if (attempt < 2 && Date.now() < deadline) return directPlayFor(row, userId, qualityId, fetcher, attempt + 1, deadline);
      return { ok: false, reason: PLUTO_ERROR_CLIP, fetchFailed: true };
    }
    const parsed = parseMediaPlaylist(mediaText, r.url || mediaUrl);
    if (parsed.drm) return { ok: false, reason: `strømmen er DRM-beskyttet (${parsed.encryption})` };
    allowHosts(row.id, [m.url, mediaUrl, r.url, ...pick.variants.map((v) => absUrl(v.uri, m.url)), ...master.renditions.map((x) => (x.uri ? absUrl(x.uri, m.url) : null))]);
    return {
      ok: true,
      play: {
        url: playMasterUrl(row.id, userId, qualityId),
        codecs: pick.codecs,
        variants: pick.variants.length,
        resolution: first.resolution,
        encryption: parsed.encryption,
      },
    };
  } catch (e: any) {
    // Fikk ikke strømmen i det hele tatt (oppslag, økt, node eller hovedliste) – ikke et spørsmål om format
    return { ok: false, reason: String(e?.message ?? e), fetchFailed: true };
  }
}

/** Norsk forklaring når Pluto bare sender feilklippet sitt */
export const PLUTO_ERROR_CLIP =
  'Pluto TV sender bare feilklippet sitt for denne kanalen (ikke sendingen). Pluto godtar ikke økten fra serveren, eller kanalen sendes ikke i landet serveren (eller noden) står i. Skjold har prøvd tre måter å be om økten på (korte adresser, som nettleseren og den gamle stitcheren)';

/** For «Test»: kan kanalen spilles direkte (ut fra variantene i hovedlisten og krypteringen)? */
export function directVerdict(masterText: string | null, drm: boolean, assumeH264Aac = false): { ok: boolean; codecs: string[]; reason: string | null } {
  if (!masterText) return { ok: false, codecs: [], reason: 'fikk ikke hovedlisten' };
  const pick = directVariants(parseMasterPlaylist(masterText), {}, assumeH264Aac);
  if (!pick.variants) return { ok: false, codecs: [], reason: pick.reason };
  if (drm) return { ok: false, codecs: pick.codecs, reason: 'strømmen er DRM-beskyttet' };
  return { ok: true, codecs: pick.codecs, reason: null };
}
