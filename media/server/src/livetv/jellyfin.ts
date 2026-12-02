/**
 * Direkte-TV i Jellyfin: hver påslått kilde blir en M3U-tuner (/LiveTv/TunerHosts) og en XMLTV-programoversikt
 * (/LiveTv/ListingProviders) i Jellyfin. Jellyfin lager kanalene, kobler dem mot oversikten (tvg-id = XMLTV-kanal),
 * åpner direktestrømmene og remuxer/omkoder dem til HLS. Skjold eier API-et og viser kanalene/programmene.
 */
import type { FastifyRequest } from 'fastify';
import { jf, type Query } from '../engine/jellyfin/client.js';
import { jfUser, jfUserToken, deviceIdFor } from '../engine/jellyfin/users.js';
import { jellyfinProfile, addLiveSession, stripKeys } from '../engine/jellyfin/playback.js';
import { effectiveHwAccel } from '../engine/jellyfin/transcode.js';
import { engineActive, engineState } from '../engine/state.js';
import { qualityById, DEFAULT_PROFILE, type DeviceProfile } from '../playback/profiles.js';
import { HttpError, notFound } from '../util/misc.js';
import { GEO_LABEL, presetById } from './presets.js';
import { PLACEHOLDER_DESC } from './epg.js';
import { forgetGuide, sourceHasPluto } from './feeds.js';
import { activeChannels, channelsOf, feedUrl, meta, setMeta, sources, type ChannelRow } from './store.js';
import { run } from '../db.js';
import { noteJellyfinPlay } from './jfdiag.js';
import { logoBackgroundOf, logoUrlOf } from './logos.js';

type Dto = Record<string, any>;

const FEED_MARK = '/api/livetv/feed/';
const mine = (u: unknown) => typeof u === 'string' && u.includes(FEED_MARK);

export const liveReady = () => engineActive() && engineState.ready;

// ---------------------------------------------------------------- synk av kilder → Jellyfin

let syncChain: Promise<SyncResult> = Promise.resolve({ ok: true, tuners: 0, listings: 0, errors: [] });
export interface SyncResult {
  ok: boolean;
  tuners: number;
  listings: number;
  errors: string[];
}

/** Bringer Jellyfins tunere og programoversikter i tråd med kildene (serialisert). */
export function syncJellyfin(opts: { refreshGuide?: boolean } = {}): Promise<SyncResult> {
  syncChain = syncChain.then(() => doSync(opts), () => doSync(opts));
  return syncChain;
}

async function doSync(opts: { refreshGuide?: boolean }): Promise<SyncResult> {
  const result: SyncResult = { ok: true, tuners: 0, listings: 0, errors: [] };
  if (!liveReady()) return { ...result, ok: false, errors: ['Medie-motoren (Jellyfin) er ikke klar'] };
  const conf = await jf<Dto>('GET', '/System/Configuration/livetv');
  const hosts: Dto[] = conf?.TunerHosts ?? [];
  const providers: Dto[] = conf?.ListingProviders ?? [];
  const keepHosts = new Set<string>();
  const keepProviders = new Set<string>();
  for (const src of sources()) {
    const active = src.enabled && channelsOf(src.id).some((c) => c.enabled);
    if (!active) continue;
    try {
      const url = feedUrl(`${src.id}.m3u`);
      let host = hosts.find((h) => h.Id && h.Id === src.jf_tuner_id) ?? hosts.find((h) => mine(h.Url) && String(h.Url).includes(`/feed/${src.id}.m3u`));
      const hostBody = {
        ...(host ?? {}),
        Type: 'm3u',
        Url: url,
        FriendlyName: `Skjold: ${src.name}`,
        ImportFavoritesOnly: false,
        AllowHWTranscoding: true,
        AllowFmp4TranscodingContainer: false,
        AllowStreamSharing: true,
        EnableStreamLooping: false,
        IgnoreDts: true,
        ReadAtNativeFramerate: false,
        TunerCount: 0,
        UserAgent: src.user_agent ?? '',
      };
      if (!host || host.Url !== url || host.FriendlyName !== hostBody.FriendlyName || (host.UserAgent ?? '') !== hostBody.UserAgent) {
        host = await jf<Dto>('POST', '/LiveTv/TunerHosts', { body: hostBody });
      }
      keepHosts.add(host!.Id);
      result.tuners++;
      // Egne kilder med Pluto-kanaler og uten egen XMLTV: Skjold lager oversikten fra Plutos guide
      const path = src.kind === 'presets' || (!src.xmltv_url && sourceHasPluto(src.id)) ? feedUrl(`${src.id}.xml`) : src.xmltv_url;
      let providerId: string | null = null;
      if (path) {
        let prov = providers.find((p) => p.Id && p.Id === src.jf_listing_id) ?? providers.find((p) => p.Path === path);
        const provBody = {
          ...(prov ?? {}),
          Type: 'xmltv',
          Path: path,
          EnableAllTuners: false,
          EnabledTuners: [host!.Id],
          NewsCategories: ['news'],
          KidsCategories: ['kids', 'children'],
          MovieCategories: ['movie'],
          SportsCategories: ['sports'],
        };
        const tuners: string[] = prov?.EnabledTuners ?? [];
        if (!prov || prov.Path !== path || prov.EnableAllTuners || tuners.length !== 1 || tuners[0] !== host!.Id) {
          prov = await jf<Dto>('POST', '/LiveTv/ListingProviders', { query: { validateListings: false, validateLogin: false }, body: provBody });
        }
        providerId = prov!.Id ?? null;
        if (providerId) {
          keepProviders.add(providerId);
          // Egne XMLTV-adresser er ikke Skjold-adresser – husk at oversikten er vår, så den kan ryddes bort senere
          const owned = meta<string[]>('ownedListings', []);
          if (!owned.includes(providerId)) setMeta('ownedListings', [...owned, providerId]);
        }
        result.listings++;
      }
      run('UPDATE livetv_sources SET jf_tuner_id = ?, jf_listing_id = ?, last_sync_at = ?, last_error = NULL WHERE id = ?', host!.Id, providerId, new Date().toISOString(), src.id);
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      // Feil underveis: behold det kilden allerede har i Jellyfin
      if (src.jf_tuner_id) keepHosts.add(src.jf_tuner_id);
      if (src.jf_listing_id) keepProviders.add(src.jf_listing_id);
      result.ok = false;
      result.errors.push(`${src.name}: ${msg}`);
      run('UPDATE livetv_sources SET last_error = ? WHERE id = ?', msg, src.id);
    }
  }
  // Skjold-tunere og -oversikter som ikke lenger trengs (slettede/avslåtte kilder). Andres oppsett røres ikke.
  const ownProviderIds = new Set([...meta<string[]>('ownedListings', []), ...(sources().map((s) => s.jf_listing_id).filter(Boolean) as string[])]);
  for (const h of hosts) {
    if (mine(h.Url) && h.Id && !keepHosts.has(h.Id)) await jf('DELETE', '/LiveTv/TunerHosts', { query: { id: h.Id } }).catch(() => undefined);
  }
  for (const p of providers) {
    if ((mine(p.Path) || ownProviderIds.has(p.Id)) && p.Id && !keepProviders.has(p.Id)) {
      await jf('DELETE', '/LiveTv/ListingProviders', { query: { id: p.Id } }).catch(() => undefined);
    }
  }
  setMeta('ownedListings', [...keepProviders]);
  for (const s of sources()) {
    if (s.jf_tuner_id && !keepHosts.has(s.jf_tuner_id)) run('UPDATE livetv_sources SET jf_tuner_id = NULL, jf_listing_id = NULL WHERE id = ?', s.id);
  }
  channelCache = null;
  if (opts.refreshGuide !== false) await refreshGuideTask().catch((e) => result.errors.push(`Oppdatering av tablå: ${e?.message ?? e}`));
  return result;
}

/** Jellyfins «Refresh Guide»-oppgave (henter kanaler og programoversikt på nytt). */
async function guideTask(): Promise<Dto | null> {
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } });
  return tasks.find((t) => t.Key === 'RefreshGuide') ?? tasks.find((t) => /guide/i.test(String(t.Name ?? ''))) ?? null;
}

export async function refreshGuideTask(): Promise<boolean> {
  forgetGuide();
  const t = await guideTask();
  if (!t) return false;
  if (t.State !== 'Running') await jf('POST', `/ScheduledTasks/Running/${t.Id}`);
  channelCache = null;
  return true;
}

export async function guideTaskStatus() {
  const t = await guideTask().catch(() => null);
  if (!t) return null;
  return {
    state: t.State === 'Running' ? 'running' : 'idle',
    progress: t.CurrentProgressPercentage ?? null,
    lastRunAt: t.LastExecutionResult?.EndTimeUtc ?? null,
    lastStatus: t.LastExecutionResult?.Status ?? null,
    lastError: t.LastExecutionResult?.ErrorMessage ?? null,
  };
}

// ---------------------------------------------------------------- kanaler og programmer

export interface LiveProgram {
  id: string;
  channelId: string;
  title: string;
  episodeTitle: string | null;
  overview: string | null;
  start: string;
  end: string;
  genres: string[];
  isNews: boolean;
  isKids: boolean;
  isSports: boolean;
  isMovie: boolean;
  isSeries: boolean;
  isLive: boolean;
  isRepeat: boolean;
  isPremiere: boolean;
  /** Plassholder for kanaler uten tablå */
  placeholder: boolean;
  seasonNumber: number | null;
  episodeNumber: number | null;
  officialRating: string | null;
  imageUrl: string | null;
  /** Opptak: «program» (denne sendingen tas opp) eller «series» (serien tas opp) – bare i API-svarene */
  recording?: 'program' | 'series' | null;
  /** Sendingen tas opp akkurat nå (pulserende prikk i guiden) */
  recordingNow?: boolean;
}

export interface LiveChannel {
  id: string;
  number: number | null;
  name: string;
  /** Kanalens egen logo (Skjolds bildeproxy), ellers Jellyfins kanalbilde, ellers null (klientene viser tekstmerket) */
  logoUrl: string | null;
  /** Bakgrunnen logoen skal vises på (#RRGGBB): lys brikke, kanalens farge eller logoens egen bakgrunn */
  logoBackground: string | null;
  color: string | null;
  /** Skjold-kanalen (forhåndsvalg-id eller c_…) */
  skjoldId: string | null;
  presetId: string | null;
  geo: string | null;
  geoLabel: string | null;
  kids: boolean;
  now?: LiveProgram | null;
  next?: LiveProgram | null;
}

export function mapProgram(p: Dto): LiveProgram {
  return {
    id: String(p.Id),
    channelId: String(p.ChannelId ?? ''),
    title: String(p.Name ?? ''),
    episodeTitle: p.EpisodeTitle ?? null,
    overview: p.Overview ?? null,
    start: p.StartDate,
    end: p.EndDate,
    genres: p.Genres ?? [],
    isNews: !!p.IsNews,
    isKids: !!p.IsKids,
    isSports: !!p.IsSports,
    isMovie: !!p.IsMovie,
    isSeries: !!p.IsSeries,
    isLive: !!p.IsLive,
    isRepeat: !!p.IsRepeat,
    isPremiere: !!p.IsPremiere,
    placeholder: p.Overview === PLACEHOLDER_DESC,
    seasonNumber: p.ParentIndexNumber ?? null,
    episodeNumber: p.IndexNumber ?? null,
    officialRating: p.OfficialRating ?? null,
    imageUrl: p.ImageTags?.Primary ? `/api/livetv/images/${p.Id}?tag=${encodeURIComponent(p.ImageTags.Primary)}` : null,
  };
}

/** Jellyfin-kanal + Skjold-raden med samme nummer (eller navn). */
export function mapChannel(c: Dto, rows: ChannelRow[]): LiveChannel {
  const num = Number.parseInt(String(c.ChannelNumber ?? c.Number ?? ''), 10);
  const row = rows.find((r) => r.number != null && r.number === num) ?? rows.find((r) => r.name.toLowerCase() === String(c.Name ?? '').toLowerCase()) ?? null;
  const preset = presetById(row?.preset_id);
  const own = row ? logoUrlOf(row.id) : null;
  return {
    id: String(c.Id),
    number: Number.isFinite(num) ? num : row?.number ?? null,
    name: row?.name ?? String(c.Name ?? ''),
    logoUrl: own ?? (c.ImageTags?.Primary ? `/api/livetv/images/${c.Id}?tag=${encodeURIComponent(c.ImageTags.Primary)}` : null),
    logoBackground: own && row ? logoBackgroundOf(row.id) : null,
    color: preset?.color ?? null,
    skjoldId: row?.id ?? null,
    presetId: preset?.id ?? null,
    geo: preset?.geo ?? null,
    geoLabel: preset?.geo ? GEO_LABEL[preset.geo] : null,
    kids: !!preset?.kids,
  };
}

let channelCache: { at: number; list: LiveChannel[] } | null = null;

/** Alle kanalene Jellyfin har fra Skjold-kildene, sortert på nummer. */
export async function liveChannels(): Promise<LiveChannel[]> {
  if (!liveReady()) return [];
  if (channelCache && Date.now() - channelCache.at < 20_000) return channelCache.list;
  const rows = activeChannels();
  if (!rows.length) return [];
  const r = await jf<{ Items: Dto[] }>('GET', '/LiveTv/Channels', { query: { enableImageTypes: 'Primary', imageTypeLimit: 1, enableUserData: false, limit: 1000 } });
  const list = (r?.Items ?? [])
    .map((c) => mapChannel(c, rows))
    .filter((c) => c.skjoldId) // bare Skjold-kildenes kanaler (andre tunere i en ekstern Jellyfin vises ikke)
    .sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.name.localeCompare(b.name, 'nb'));
  channelCache = { at: Date.now(), list };
  return list;
}

export function forgetChannels() {
  channelCache = null;
}

/** Kanaler en bruker kan se: barneprofiler får bare barnekanalene. */
export async function channelsFor(req: FastifyRequest): Promise<LiveChannel[]> {
  const list = await liveChannels();
  return req.user?.isKid ? list.filter((c) => c.kids) : list;
}

export async function programs(q: { from: Date; to: Date; channelIds: string[] }): Promise<LiveProgram[]> {
  if (!q.channelIds.length) return [];
  const query: Query = {
    channelIds: q.channelIds,
    minEndDate: q.from.toISOString(),
    maxStartDate: q.to.toISOString(),
    sortBy: 'StartDate',
    sortOrder: 'Ascending',
    fields: 'Overview,Genres',
    enableImageTypes: 'Primary',
    imageTypeLimit: 1,
    enableTotalRecordCount: false,
    limit: 5000,
  };
  const r = await jf<{ Items: Dto[] }>('GET', '/LiveTv/Programs', { query });
  return (r?.Items ?? []).map(mapProgram);
}

/** Nå og neste per kanal. */
export async function withNowNext(list: LiveChannel[], at = Date.now()): Promise<LiveChannel[]> {
  if (!list.length) return list;
  const progs = await programs({ from: new Date(at), to: new Date(at + 6 * 3600_000), channelIds: list.map((c) => c.id) }).catch(() => [] as LiveProgram[]);
  const by = new Map<string, LiveProgram[]>();
  for (const p of progs) by.set(p.channelId, [...(by.get(p.channelId) ?? []), p]);
  return list.map((c) => {
    const ps = (by.get(c.id) ?? []).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const now = ps.find((p) => Date.parse(p.start) <= at && Date.parse(p.end) > at) ?? null;
    const next = ps.find((p) => Date.parse(p.start) >= (now ? Date.parse(now.end) : at)) ?? null;
    return { ...c, now, next };
  });
}

export async function programById(userId: string, id: string): Promise<LiveProgram> {
  if (!/^[0-9a-f]{32}$/i.test(id.replace(/-/g, ''))) throw notFound();
  const uid = await jfUser(userId);
  const p = await jf<Dto>('GET', `/LiveTv/Programs/${id}`, { query: { userId: uid } });
  if (!p?.Id) throw notFound();
  return mapProgram(p);
}

export async function recommended(userId: string, limit = 20): Promise<LiveProgram[]> {
  const uid = await jfUser(userId);
  const r = await jf<{ Items: Dto[] }>('GET', '/LiveTv/Programs/Recommended', { query: { userId: uid, isAiring: true, limit, fields: 'Overview', enableImageTypes: 'Primary' } });
  return (r?.Items ?? []).map(mapProgram);
}

// ---------------------------------------------------------------- avspilling

const VIDEO_REASONS = /Video|Bitrate|Interlaced|Anamorphic|RefFrames/;

/** Åpner en direktestrøm i Jellyfin og gir en HLS-økt gjennom Skjolds proxy (samme som filmer og episoder). */
export async function playChannel(req: FastifyRequest, channelId: string) {
  if (!liveReady()) throw new HttpError(409, 'Direkte-TV krever Jellyfin som medie-motor');
  const ch = (await channelsFor(req)).find((c) => c.id === channelId);
  if (!ch) throw notFound('Kanalen finnes ikke');
  const b = (req.body ?? {}) as { quality?: string; device?: DeviceProfile };
  const userId = req.user.id;
  const quality = qualityById(b.quality);
  const device: DeviceProfile = b.device && typeof b.device === 'object' ? b.device : DEFAULT_PROFILE;
  const uid = await jfUser(userId);
  const deviceId = deviceIdFor(userId);
  const profile = jellyfinProfile(device, quality);
  const body = {
    UserId: uid,
    DeviceProfile: profile,
    MaxStreamingBitrate: profile.MaxStreamingBitrate,
    // Direktestrømmer spilles alltid som HLS fra Jellyfin (aldri kringkasterens adresse rett i klienten)
    EnableDirectPlay: false,
    EnableDirectStream: true,
    EnableTranscoding: true,
    AllowVideoStreamCopy: true,
    AllowAudioStreamCopy: true,
    AutoOpenLiveStream: true,
  };
  let token = await jfUserToken(userId);
  const ask = (t: string) => jf<Dto>('POST', `/Items/${channelId}/PlaybackInfo`, { token: t, deviceId, query: { userId: uid }, body, timeoutMs: 90_000 });
  let info: Dto;
  try {
    info = await ask(token);
  } catch (e: any) {
    if (e?.jfStatus !== 401) throw e;
    token = await jfUserToken(userId, true);
    info = await ask(token);
  }
  if (info.ErrorCode) throw new HttpError(409, `Jellyfin kan ikke åpne kanalen: ${info.ErrorCode}`);
  const ms: Dto | undefined = info.MediaSources?.[0];
  if (!ms?.TranscodingUrl) {
    if (ms?.LiveStreamId) await jf('POST', '/LiveStreams/Close', { token, deviceId, query: { liveStreamId: ms.LiveStreamId } }).catch(() => undefined);
    throw new HttpError(502, 'Kanalen sender ikke akkurat nå (Jellyfin fikk ikke åpnet strømmen)');
  }
  const tu = new URL(ms.TranscodingUrl, 'http://jellyfin');
  const reasons = (tu.searchParams.get('TranscodeReasons') ?? '').split(',').filter(Boolean);
  const method: 'remux' | 'transcode' = reasons.some((r) => VIDEO_REASONS.test(r)) ? 'transcode' : 'remux';
  const key = addLiveSession({
    userId, itemId: channelId, mediaSourceId: String(ms.Id ?? channelId), playSessionId: String(info.PlaySessionId ?? ''), deviceId,
    deviceName: device.name ?? 'web', method, reasons, liveStreamId: ms.LiveStreamId ?? null, title: `Direkte: ${ch.name}`,
  });
  const path = ms.TranscodingUrl.startsWith('/') ? ms.TranscodingUrl : `/${ms.TranscodingUrl}`;
  // Hva Jellyfin fant i strømmen (ffprobe). Uten bildespor blir bildet svart – si det tydelig i loggen.
  const streams: Dto[] = Array.isArray(ms.MediaStreams) ? ms.MediaStreams : [];
  const video = streams.filter((x) => x.Type === 'Video');
  const audio = streams.filter((x) => x.Type === 'Audio');
  const probed = {
    video: video.map((x) => [x.Codec, x.Profile, x.Width && x.Height ? `${x.Width}x${x.Height}` : null, x.IsInterlaced ? 'interlaced' : null, x.Index != null ? `#${x.Index}` : null].filter(Boolean).join(' ')),
    audio: audio.map((x) => [x.Codec, x.Language, x.Index != null ? `#${x.Index}` : null].filter(Boolean).join(' ')),
  };
  if (ch.skjoldId && ms.Id) noteJellyfinPlay(ch.skjoldId, String(ms.Id));
  req.log.info({ channel: ch.name, method, reasons, streams: probed, container: ms.Container ?? null }, 'direkte-TV (jellyfin)');
  req.log.info(
    { channel: ch.name, vei: 'jellyfin', method, hwAccel: effectiveHwAccel() },
    `direkte-TV: ${ch.name} spilles via Jellyfin (${method === 'transcode' ? 'omkoding' : 'remux'})`,
  );
  if (!video.length || video.every((x) => !x.Codec || x.Index === -1)) {
    req.log.warn({ channel: ch.name, streams: probed }, 'direkte-TV: Jellyfin fant ikke noe bildespor i kanalen – bildet blir svart (bruk «Test» i Direkte-TV-innstillingene)');
  }
  return {
    sessionId: key,
    channelId,
    live: true,
    method,
    url: `/api/engine/s/${key}${stripKeys(path)}`,
    isHls: true,
    quality: quality.id,
    transcodeReasons: reasons,
  };
}
