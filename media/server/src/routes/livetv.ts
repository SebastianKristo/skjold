/**
 * Direkte-TV (docs/DIREKTE-TV.md, API i docs/API.md § Direkte-TV). Jellyfin gjør jobben (tuner, programoversikt,
 * strømmer); Skjold lager kildene, eier API-et og innstillingene.
 *
 *  - /api/livetv/feed/…  (offentlig, med hemmelig nøkkel): spillelisten/programoversikten Jellyfin henter, og
 *    oppslaget av NRK/SVT-strømmer ved avspilling
 *  - /api/livetv/…        kanaler med nå/neste, TV-guide, program, avspilling
 *  - /api/admin/livetv/…  kilder, kanaler, innstillinger, status (admin)
 */
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requireAdmin } from '../auth.js';
import { all, get, run, tx } from '../db.js';
import { HttpError, badRequest, notFound, now } from '../util/misc.js';
import { engineMode, engineState } from '../engine/state.js';
import { jfFetch } from '../engine/jellyfin/client.js';
import { FREE_TV_COUNTRIES, PLUTO_COUNTRIES, cleanChannel, freeTvCountry, freeTvSource } from '../livetv/freetv.js';
import { isRecQuality, parseM3u, parseMasterPlaylist, pickVariant, type M3uChannel } from '../livetv/m3u.js';
import { diagnoseStream } from '../livetv/diagnose.js';
import { effectiveHwAccel, hwFallback } from '../engine/jellyfin/transcode.js';
import type { PresetChannel } from '../livetv/presets.js';
import { parseXmltv } from '../livetv/xmltv.js';
import { GEO_LABEL, NOT_AVAILABLE, PRESET_GROUPS, PRESETS, presetById } from '../livetv/presets.js';
import { forgetResolved, isPlutoRow, resolveRow, viaSkjold } from '../livetv/resolve.js';
import { proxiedMaster, proxiedMedia, mediaPlaylistFor, keyFor, verifyStream } from '../livetv/stream.js';
import {
  DEFAULT_PROXY_GROUPS, DEFAULT_RELAY_GROUPS, DIRECT, countryName, exitLabel, forgetProxyAgents, isProxy, isVpn, isWireGuard, netFor, newRelayId, relayAddress,
  relayById, relayFor, relayKind, relayRoutes, relays, requireRelay, safeUrl, setRelayRoutes, testRelay, validProxyCredential, validProxyUrl, validRelayToken,
  validRelayUrl, validRouteKey, type Relay,
} from '../livetv/net.js';
import { parseWgConf, wgView } from '../livetv/wireguard.js';
import { stopAllWgTunnels, stopWgTunnel, syncWgTunnels, wgStatus, type WgTunnelStatus } from '../livetv/wgproc.js';
import { PLUTO_PROFILES, PLUTO_PROFILE_LABEL, forgetPluto, forgetPlutoSession, isPlutoUrl, nextPlutoProfile, plutoProfile } from '../livetv/pluto.js';
import { setMeta } from '../livetv/store.js';
import fs from 'node:fs';
import { normTitle, recordingMarks } from '../livetv/dvr.js';
import type { LiveChannel, LiveProgram } from '../livetv/jellyfin.js';
import { logoBackgroundOf, logoFile, logoStatus, logoUrlOf, logosDisabled, logosDue, refreshLogos } from '../livetv/logos.js';
import { maskUrl, streamProblem, setStreamProblem, hostOf } from '../livetv/hls.js';
import { directMaster, directMedia, directPlayFor, directVerdict, forgetHosts, hostAllowed, openSegment, segmentType, upstreamMaster, verifyPlay } from '../livetv/direct.js';
import { jellyfinCheck, noteJellyfinHit } from '../livetv/jfdiag.js';
import { qualityById } from '../playback/profiles.js';
import { presetXmltv, sourceM3u, guideStatus, forgetGuide, plutoSourceXmltv, sourceHasPluto } from '../livetv/feeds.js';
import {
  PRESET_SOURCE, activeCount, channelById, channels, channelsOf, defaultInternalUrl, ensurePresetSource, feedKeyOk, freeNumber,
  liveSettings, setLiveSettings, sourceById, sources, takenNumbers, type ChannelRow, type SourceRow,
} from '../livetv/store.js';
import {
  channelsFor, forgetChannels, guideTaskStatus, liveChannels, liveReady, playChannel, programById, programs, recommended, syncJellyfin,
  withNowNext, refreshGuideTask,
} from '../livetv/jellyfin.js';

/** Offentlige stier (nøkkel / uforutsigbare id-er) – brukes i index.ts. */
export const LIVETV_PUBLIC = /^\/api\/livetv\/(feed|images|stream|play|rec)\//;

const UA = 'SkjoldMedia/1 (+https://github.com/SebastianKristo/skjold)';
const MAX_LIST_BYTES = 30 * 1024 * 1024;
const MAX_CHANNELS = 3000;

// ---------------------------------------------------------------- validering (eksportert for testene)

export function validUrl(v: unknown, field: string, opts: { optional?: boolean } = {}): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) {
    if (opts.optional) return null;
    throw badRequest(`${field} mangler`);
  }
  if (s.length > 2000) throw badRequest(`${field} er for lang`);
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw badRequest(`${field} er ikke en gyldig adresse`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw badRequest(`${field} må begynne med http:// eller https://`);
  return u.toString();
}

export function validUserAgent(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim();
  if (s.length > 300) throw badRequest('Brukeragenten er for lang (maks 300 tegn)');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(s)) throw badRequest('Brukeragenten kan ikke ha linjeskift eller kontrolltegn');
  return s || null;
}

export function validNumber(v: unknown): number {
  const n = typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10);
  if (!Number.isInteger(n) || n < 1 || n > 9999) throw badRequest('Kanalnummer må være et heltall fra 1 til 9999');
  return n;
}

export function validName(v: unknown, field = 'Navn'): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw badRequest(`${field} mangler`);
  if (s.length > 100) throw badRequest(`${field} er for langt`);
  return s;
}

// ---------------------------------------------------------------- hjelpere

async function fetchText(url: string, userAgent: string | null, timeoutMs = 20_000): Promise<{ text: string; finalUrl: string; type: string }> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { 'User-Agent': userAgent || UA, Accept: '*/*' }, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  } catch (e: any) {
    throw new HttpError(502, e?.name === 'TimeoutError' ? 'Kilden svarte ikke i tide' : 'Får ikke kontakt med kilden');
  }
  if (!res.ok) throw new HttpError(502, `Kilden svarte ${res.status}`);
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > MAX_LIST_BYTES) throw new HttpError(413, 'Lista er for stor');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_LIST_BYTES) throw new HttpError(413, 'Lista er for stor');
  let text: string;
  // Komprimert XMLTV (.xml.gz) er vanlig
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const { gunzipSync } = await import('node:zlib');
    text = gunzipSync(buf).toString('utf8');
  } else text = buf.toString('utf8');
  return { text, finalUrl: res.url || url, type: res.headers.get('content-type') ?? '' };
}

/** Hvor strømmen til en kanal kom fra (for loggen og «Test kanalen»), og eventuelt noden den går gjennom. */
function sourceLabel(p: PresetChannel | null, url: string, relay: Relay | null = null): string {
  const st = p?.stream;
  const base = !st
    ? isPlutoUrl(url)
      ? `Pluto TV (${/\/v2\/stitch\//.test(url) ? 'med Pluto-økt' : 'utfylte parametere'})`
      : 'egen adresse'
    : st.kind === 'nrk'
      ? st.muxed && url === st.muxed ? 'NRK muxed' : 'NRK psapi'
      : st.kind === 'svt'
        ? 'SVT'
        : st.kind === 'pluto'
          ? `Pluto TV (${/\/v2\/stitch\//.test(url) ? 'med Pluto-økt' : 'utfylte parametere'})`
          : 'kanalens egen adresse';
  return relay ? `${base} · via ${relay.name}` : base;
}

/** Én linje i serverloggen per oppslag: hvilken variant Jellyfin får (svart bilde: se om den har bilde). */
const lastPickLog = new Map<string, number>();
function logPick(req: FastifyRequest, channel: string, source: string, text: string) {
  const t = Date.now();
  if (t - (lastPickLog.get(channel) ?? 0) < 60_000) return; // Jellyfin henter listen flere ganger ved oppstart
  lastPickLog.set(channel, t);
  const master = parseMasterPlaylist(text);
  if (!master.variants.length) {
    req.log.info({ channel, source }, 'direkte-TV: kilden er en medieliste (én variant)');
    return;
  }
  const pick = pickVariant(master);
  const v = pick?.variant;
  const info = {
    channel,
    source,
    variants: master.variants.length,
    withVideo: master.variants.filter((x) => x.hasVideo).length,
    chosen: v ? { resolution: v.resolution, bandwidth: v.bandwidth, codecs: v.codecs.join(','), separateAudio: v.separateAudio, audio: pick?.audio?.language ?? null } : null,
  };
  if (!v) req.log.warn(info, 'direkte-TV: kilden har ingen variant med bilde – gir svart bilde');
  else req.log.info(info, 'direkte-TV: variant valgt for Jellyfin');
}

/** Feil på medielisten eller nøkkelen: én advarsel per kanal i minuttet (ffmpeg prøver igjen hvert par sekunder). */
const lastProblemLog = new Map<string, number>();
function logStreamProblem(req: FastifyRequest, channel: string, what: string, message: string, url: string) {
  const t = Date.now();
  if (t - (lastProblemLog.get(channel) ?? 0) < 60_000) return;
  lastProblemLog.set(channel, t);
  req.log.warn({ channel, what, host: hostOf(url), address: maskUrl(url) }, `direkte-TV: ${channel}: ${message}`);
}
const lastKeyLog = new Map<string, number>();
function logKeyOk(req: FastifyRequest, channel: string, url: string, via: string | null) {
  const t = Date.now();
  if (t - (lastKeyLog.get(channel) ?? 0) < 10 * 60_000) return;
  lastKeyLog.set(channel, t);
  req.log.info({ channel, host: hostOf(url), via }, 'direkte-TV: nøkkelen hentet for Jellyfin');
}

const customId = (sourceId: string, key: string) => `c_${crypto.createHash('sha1').update(`${sourceId}\n${key}`).digest('hex').slice(0, 16)}`;

/** Leser en egen M3U-liste og legger kanalene inn (eksisterende kanaler beholder nummer og på/av). */
async function importM3u(src: SourceRow): Promise<number> {
  const { text } = await fetchText(src.m3u_url!, src.user_agent);
  let list: M3uChannel[];
  try {
    // Uten YouTube-sider (spilles ikke i Jellyfin) og uten merkene Free-TV setter i navnene (Ⓖ, Ⓨ …)
    list = parseM3u(text).map(cleanChannel).filter((c): c is M3uChannel => !!c);
  } catch (e: any) {
    throw badRequest(e?.message ?? 'Ugyldig M3U');
  }
  if (!list.length) throw badRequest('Spillelisten har ingen kanaler');
  if (list.length > MAX_CHANNELS) throw badRequest(`Spillelisten har for mange kanaler (maks ${MAX_CHANNELS})`);
  const existing = new Map(channelsOf(src.id).map((c) => [c.id, c]));
  const taken = new Set([...takenNumbers()].filter((n) => ![...existing.values()].some((c) => c.number === n)));
  const enableByDefault = list.length <= 100;
  const seen = new Set<string>();
  tx(() => {
    for (const c of list) {
      let key = c.tvgId || c.url;
      while (seen.has(key)) key += '+';
      seen.add(key);
      const id = customId(src.id, key);
      const old = existing.get(id);
      existing.delete(id);
      const tvg = c.tvgId && !seen.has(`tvg:${c.tvgId}`) ? c.tvgId : `skjold.${id}`;
      seen.add(`tvg:${tvg}`);
      const number = old?.number != null && !taken.has(old.number) ? (taken.add(old.number), old.number) : freeNumber(c.number ?? 100, taken);
      run(
        `INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, logo, stream_url, group_title, enabled)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET tvg_id = excluded.tvg_id, name = excluded.name, number = excluded.number, logo = excluded.logo,
           stream_url = excluded.stream_url, group_title = excluded.group_title`,
        id, src.id, tvg, c.name.slice(0, 120), number, c.logo, c.url, c.group, old ? old.enabled : enableByDefault ? 1 : 0,
      );
    }
    for (const gone of existing.values()) run('DELETE FROM livetv_channels WHERE id = ?', gone.id);
  });
  return list.length;
}

/** Henter logoer som mangler; er noe nytt, leser Jellyfin spillelisten på nytt (kanalbildene følger med). */
async function updateLogos(force = false) {
  if (!force && (logosDisabled() || (!logosDue() && !channels().some((c) => c.enabled && !logoUrlOf(c.id))))) return;
  const changed = await refreshLogos({ force }).catch(() => false);
  if (changed) {
    forgetChannels();
    forgetGuide();
    if (liveReady()) await syncJellyfin({ refreshGuide: true }).catch(() => undefined);
  }
}

let syncTimer: NodeJS.Timeout | null = null;
/** Etter endringer i admin: synk mot Jellyfin litt senere (flere endringer på rad samles). */
function scheduleSync() {
  forgetChannels();
  forgetGuide();
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    // Med «Refresh Guide»: Jellyfin leser spillelisten på nytt, så kanalene får Skjold-adressene (= «Oppdater kanaler i Jellyfin»)
    if (liveReady()) void syncJellyfin({ refreshGuide: true }).then(() => updateLogos(), () => undefined);
    else void updateLogos();
  }, 2000);
  syncTimer.unref?.();
}

function adminChannel(c: ChannelRow, src: SourceRow | undefined) {
  const p = presetById(c.preset_id);
  return {
    id: c.id,
    sourceId: c.source_id,
    sourceName: src?.name ?? null,
    presetId: c.preset_id,
    name: c.name,
    number: c.number,
    enabled: !!c.enabled,
    group: p ? PRESET_GROUPS.find((g) => g.id === p.group)?.label ?? null : c.group_title,
    geo: p?.geo ?? null,
    geoLabel: p?.geo ? GEO_LABEL[p.geo] : null,
    kids: !!p?.kids,
    color: p?.color ?? null,
    logoUrl: logoUrlOf(c.id),
    logoBackground: logoBackgroundOf(c.id),
    hasGuide: p ? !!p.openGuide || (!!p.epg && (p.epg.kind !== 'svt' || !!liveSettings().svtApiKey)) : !!src?.xmltv_url,
    streamUrl: p ? null : c.stream_url,
    /** Siste feil på strømmen (f.eks. «NRK ga 403 på nøkkelen – …»), null når den virker */
    streamError: streamProblem(c.id)?.message ?? null,
    /** Pluto TV (reklamen ligger i strømmen) */
    pluto: isPlutoRow(c),
    /** Noden kanalen hentes gjennom (null = rett fra serveren) og om det er satt for kanalen selv */
    via: viaOf(c),
  };
}

function viaOf(c: ChannelRow) {
  const r = relayFor(c);
  const own = Object.prototype.hasOwnProperty.call(relayRoutes().channels, c.id);
  return { relayId: r?.id ?? null, name: r?.name ?? null, kind: r ? relayKind(r) : null, own };
}

/**
 * Utgangen slik admin ser den: aldri token, passord eller WireGuard-nøkler, bare om de er satt. For wireguard også
 * VPN-serveren, adressen i tunnelen og tunnelens status.
 */
const relayView = (r: Relay, tunnel: WgTunnelStatus | null = null) => ({
  id: r.id,
  kind: relayKind(r),
  name: r.name,
  url: isWireGuard(r) ? '' : safeUrl(r.url),
  tokenSet: !!r.token,
  username: isProxy(r) ? r.username ?? null : null,
  passwordSet: isProxy(r) && !!r.password,
  wireguard: isWireGuard(r) && r.wg ? { ...wgView(r.wg), tunnel } : null,
  country: r.country,
  countryName: countryName(r.country),
  checkedAt: r.checkedAt,
});

async function relayViews() {
  const list = relays();
  const st = new Map<string, WgTunnelStatus>();
  await Promise.all(list.filter(isWireGuard).map(async (r) => st.set(r.id, await wgStatus(r.id))));
  return list.map((r) => relayView(r, st.get(r.id) ?? null));
}

/** Etter endringer i nodene eller rutene: alt som er slått opp eller bufret for et annet nett, glemmes. */
function forgetNet() {
  forgetProxyAgents();
  forgetResolved();
  forgetHosts();
  forgetPluto();
}

function adminSource(s: SourceRow) {
  const ch = channelsOf(s.id);
  return {
    id: s.id,
    kind: s.kind,
    name: s.name,
    m3uUrl: s.m3u_url,
    xmltvUrl: s.xmltv_url,
    userAgent: s.user_agent,
    enabled: !!s.enabled,
    channelCount: ch.length,
    enabledCount: ch.filter((c) => c.enabled).length,
    inJellyfin: !!s.jf_tuner_id,
    lastSyncAt: s.last_sync_at,
    lastError: s.last_error,
  };
}

async function overview() {
  const all = channels();
  const srcs = sources();
  const byId = new Map(srcs.map((s) => [s.id, s]));
  const ready = liveReady();
  let jellyfinChannels: number | null = null;
  if (ready) jellyfinChannels = (await liveChannels().catch(() => [])).length;
  const s = liveSettings();
  return {
    engine: { mode: engineMode(), ready: engineState.ready },
    settings: { internalUrl: s.internalUrl, internalUrlDefault: defaultInternalUrl(), svtApiKeySet: !!s.svtApiKey },
    relays: await relayViews(),
    routes: relayRoutes(),
    groups: PRESET_GROUPS.map((g) => ({ id: g.id, label: g.label })),
    sources: srcs.map(adminSource),
    channels: all.map((c) => adminChannel(c, byId.get(c.source_id))),
    status: {
      channels: activeCount(),
      logos: logoStatus(),
      jellyfinChannels,
      guide: guideStatus(),
      guideTask: ready ? await guideTaskStatus() : null,
    },
  };
}

function presetList() {
  const added = new Set(channelsOf(PRESET_SOURCE).map((c) => c.preset_id));
  const svtKey = !!liveSettings().svtApiKey;
  return {
    groups: PRESET_GROUPS.map((g) => ({
      id: g.id,
      label: g.label,
      note: g.note,
      channels: PRESETS.filter((p) => p.group === g.id).map((p) => ({
        id: p.id,
        name: p.name,
        number: p.number,
        geo: p.geo,
        geoLabel: p.geo ? GEO_LABEL[p.geo] : null,
        language: p.language,
        kids: !!p.kids,
        color: p.color,
        hasGuide: !!p.openGuide || (!!p.epg && (p.epg.kind !== 'svt' || svtKey)),
        guideNote: p.openGuide && (!p.epg || (p.epg.kind === 'svt' && !svtKey))
          ? 'Tablå fra åpen XMLTV-kilde'
          : !p.epg
            ? 'Ingen offentlig tablå'
            : null,
        sourceUrl: p.sourceUrl,
        termsUrl: p.termsUrl,
        termsNote: p.termsNote,
        added: added.has(p.id),
      })),
    })),
    notAvailable: NOT_AVAILABLE,
  };
}

function parseWhen(v: unknown, fallback: number): Date {
  if (v == null || v === '') return new Date(fallback);
  const n = Number(v);
  const t = Number.isFinite(n) && /^\d+$/.test(String(v)) ? n : Date.parse(String(v));
  if (!Number.isFinite(t)) throw badRequest('Ugyldig tidspunkt (bruk ISO-8601)');
  return new Date(t);
}

async function sendImage(req: FastifyRequest, reply: FastifyReply, id: string) {
  if (!/^[0-9a-f]{32}$/i.test(id.replace(/-/g, ''))) throw notFound();
  const q = req.query as { tag?: string; w?: string };
  const w = q.w ? Math.min(1920, Math.max(32, Number(q.w) || 0)) || undefined : undefined;
  const etag = `"lt-${id}-${q.tag ?? ''}-${w ?? 0}"`;
  if (req.headers['if-none-match'] === etag) return reply.code(304).send();
  const res = await jfFetch('GET', `/Items/${id}/Images/Primary`, { query: { tag: q.tag, maxWidth: w, quality: 90 }, timeoutMs: 30_000 });
  if (!res.ok || !res.body) throw notFound('Bilde mangler');
  reply.header('Content-Type', res.headers.get('content-type') ?? 'image/png');
  reply.header('Cache-Control', 'private, max-age=3600, stale-while-revalidate=86400');
  reply.header('ETag', etag);
  return reply.send(Readable.fromWeb(res.body as any));
}

/** Merker programmene som tas opp (rød prikk i guiden, pulserende når det tas opp nå, «Tar opp» i programdetaljene). */
function markRecordings<T extends LiveProgram>(list: T[], chans: Pick<LiveChannel, 'id' | 'skjoldId'>[]): T[] {
  const mark = recordingMarks();
  const sk = new Map(chans.map((c) => [c.id, c.skjoldId]));
  return list.map((p) => ({ ...p, ...mark(p, sk.get(p.channelId) ?? null) }));
}

/** Programoversikten 8 dager frem for søket (bufret 5 min, så søket kan gå mens brukeren skriver). */
let searchCache: { key: string; at: number; list: LiveProgram[] } | null = null;
async function guideWindow(chans: LiveChannel[], days: number): Promise<LiveProgram[]> {
  const key = `${days}|${chans.map((c) => c.id).join(',')}`;
  if (searchCache?.key === key && Date.now() - searchCache.at < 5 * 60_000) return searchCache.list;
  const t = Date.now();
  // Ett døgn om gangen (Jellyfin gir høyst 5000 per svar)
  const parts = await Promise.all(
    Array.from({ length: days }, (_v, i) =>
      programs({ from: new Date(t + i * 86400_000), to: new Date(t + (i + 1) * 86400_000), channelIds: chans.map((c) => c.id) }).catch(() => [] as LiveProgram[]),
    ),
  );
  const seen = new Set<string>();
  const list = parts.flat().filter((p) => !p.placeholder && !seen.has(p.id) && (seen.add(p.id), true));
  searchCache = { key, at: Date.now(), list };
  return list;
}

// ---------------------------------------------------------------- ruter

export default async function livetvRoutes(app: FastifyInstance) {
  // Synk mot Jellyfin når motoren er (re)startet – adressen til Skjold eller kildene kan ha endret seg.
  let syncedFor: string | null = null;
  const tick = setInterval(() => {
    // Logoene: etter oppstart og én gang i døgnet (av i testene: SKJOLD_LIVETV_LOGOS=off)
    if (logosDue() && channels().length) void updateLogos();
    if (!liveReady() || !engineState.startedAt || syncedFor === engineState.startedAt) return;
    syncedFor = engineState.startedAt;
    if (sources().length) void syncJellyfin().catch(() => undefined);
  }, 15_000);
  tick.unref();
  app.addHook('onClose', async () => clearInterval(tick));

  // ---- Kilder for Jellyfin (offentlige, med nøkkel) ----
  app.get<{ Params: { file: string }; Querystring: { k?: string } }>('/api/livetv/feed/:file', async (req, reply) => {
    if (!feedKeyOk(req.query.k)) throw notFound();
    const m = /^([\w-]+)\.(m3u|xml)$/.exec(req.params.file);
    if (!m) throw notFound();
    const src = sourceById(m[1]!);
    if (!src) throw notFound();
    reply.header('Cache-Control', 'no-store');
    if (m[2] === 'm3u') return reply.type('audio/x-mpegurl; charset=utf-8').send(sourceM3u(src.id));
    if (src.kind !== 'presets') {
      // Egen kilde med Pluto-kanaler: programoversikten fra Plutos guide
      if (src.xmltv_url || !sourceHasPluto(src.id)) throw notFound();
      return reply.type('application/xml; charset=utf-8').send(await plutoSourceXmltv(src.id));
    }
    return reply.type('application/xml; charset=utf-8').send(await presetXmltv());
  });

  app.get<{ Params: { file: string }; Querystring: { k?: string; q?: string } }>('/api/livetv/feed/ch/:file', async (req, reply) => {
    if (!feedKeyOk(req.query.k)) throw notFound();
    // Opptakeren ber om en kvalitet (`q`, docs/DIREKTE-TV.md § Opptak › Kvalitet); Jellyfin sender ingen
    const quality = isRecQuality(req.query.q) ? req.query.q : null;
    const m = /^([\w-]+)\.m3u8$/.exec(req.params.file);
    const row = m ? channelById(m[1]!) : undefined;
    const relay = row ? relayFor(row) : null;
    if (!row || !viaSkjold(row, !!relay)) throw notFound();
    const preset = presetById(row.preset_id);
    if (!quality) noteJellyfinHit(row.id, 'feed');
    const net = netFor(row);
    // Pluto: ny økt-id (sid) hver gang Jellyfin åpner kanalen
    if (isPlutoRow(row)) forgetResolved(row.id);
    let url: string;
    try {
      url = await resolveRow(row, net);
    } catch (e: any) {
      req.log.warn({ channel: row.name, err: String(e?.message ?? e) }, 'direkte-TV: fant ikke strømmen');
      return reply.code(502).type('text/plain; charset=utf-8').send(String(e?.message ?? 'Strømmen er ikke tilgjengelig'));
    }
    // Spillelisten hentes, kortes ned til én kvalitet og ett lydspor (svart bilde på NRK med hele listen) og gjøres
    // absolutt (ffmpeg i Jellyfin leser den herfra); ellers videresending.
    try {
      const ua = preset ? null : sourceById(row.source_id)?.user_agent ?? null;
      const f = await net.fetcher(url, { maxBytes: 8 * 1024 * 1024, range: false, userAgent: ua });
      const r = { text: f.body.toString('utf8'), finalUrl: f.url || url };
      if (f.status >= 400 || !r.text.trimStart().startsWith('#EXTM3U')) throw new Error('ikke HLS');
      logPick(req, row.name, sourceLabel(preset, url, relay), r.text);
      reply.header('Cache-Control', 'no-store');
      // Medielisten (og nøkkelen) går via Skjold: kortet ned til live-kanten og med nøkkelen hentet slik en spiller gjør
      const isMaster = parseMasterPlaylist(r.text).variants.length > 0;
      return reply
        .type('application/vnd.apple.mpegurl')
        .send(isMaster ? proxiedMaster(row.id, r.text, r.finalUrl, quality) : proxiedMedia(row.id, r.text, r.finalUrl, { segments: !!relay }));
    } catch {
      forgetResolved(row.id);
      // Via en node kan ikke Jellyfin hente kilden selv (feil land) – da er det en feil, ikke en omdirigering
      if (relay) return reply.code(502).type('text/plain; charset=utf-8').send(`Fikk ikke hovedlisten gjennom ${exitLabel(relay)}`);
      return reply.redirect(url, 302);
    }
  });

  // Medielisten og nøkkelen for Jellyfin (signerte, tidsbegrensede adresser fra hovedlisten over – livetv/stream.ts)
  app.get<{ Params: { id: string }; Querystring: { r?: string; u?: string; x?: string; s?: string } }>('/api/livetv/stream/:id/media.m3u8', async (req, reply) => {
    const kind = req.query.r === 'a' ? 'a' : 'v';
    const upstream = verifyStream(req.params.id, kind, req.query.u, req.query.x, req.query.s);
    if (!upstream) throw notFound();
    const row = channelById(req.params.id);
    if (!row) throw notFound();
    noteJellyfinHit(row.id, 'media');
    try {
      const net = netFor(row);
      const reresolve = presetById(row.preset_id) || isPlutoRow(row) ? () => resolveRow(row, net) : null;
      const text = await mediaPlaylistFor(row.id, presetById(row.preset_id) ?? null, kind, upstream, net.fetcher, { reresolve, segments: !!net.relay });
      reply.header('Cache-Control', 'no-store');
      return reply.type('application/vnd.apple.mpegurl').send(text);
    } catch (e: any) {
      logStreamProblem(req, row.name, 'medielisten', String(e?.message ?? e), upstream);
      throw e;
    }
  });

  app.get<{ Params: { id: string }; Querystring: { u?: string; x?: string; s?: string } }>('/api/livetv/stream/:id/key', async (req, reply) => {
    const upstream = verifyStream(req.params.id, 'key', req.query.u, req.query.x, req.query.s);
    if (!upstream) throw notFound();
    const row = channelById(req.params.id);
    if (!row) throw notFound();
    noteJellyfinHit(row.id, 'key');
    try {
      const { key, via } = await keyFor(row.id, presetById(row.preset_id) ?? null, upstream, netFor(row).fetcher);
      logKeyOk(req, row.name, upstream, via);
      reply.header('Cache-Control', 'no-store');
      return reply.type('application/octet-stream').send(key);
    } catch (e: any) {
      logStreamProblem(req, row.name, 'nøkkelen', String(e?.message ?? e), upstream);
      throw e;
    }
  });

  // Segmentene for Jellyfin når kanalen går via en annen Skjold-node (ellers henter ffmpeg dem rett fra kilden)
  app.get<{ Params: { id: string; name: string }; Querystring: { u?: string; x?: string; s?: string } }>('/api/livetv/stream/:id/seg/:name', async (req, reply) => {
    const upstream = verifyStream(req.params.id, 'seg', req.query.u, req.query.x, req.query.s);
    if (!upstream) throw notFound();
    const row = channelById(req.params.id);
    if (!row) throw notFound();
    return pipeSegment(req, reply, row, upstream, false);
  });

  // ---- Direkte avspilling via Skjold (signerte adresser per bruker og kanal – livetv/direct.ts) ----
  type PlayQuery = { a?: string; q?: string; x?: string; u?: string; s?: string };
  const playRow = (id: string) => {
    const row = channelById(id);
    if (!row || !row.enabled) throw notFound();
    return row;
  };
  const cors = (reply: FastifyReply) => reply.header('Access-Control-Allow-Origin', '*').header('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');

  app.get<{ Params: { id: string }; Querystring: PlayQuery }>('/api/livetv/play/:id/master.m3u8', async (req, reply) => {
    const auth = verifyPlay('m', req.params.id, req.query);
    if (!auth) throw notFound();
    const row = playRow(req.params.id);
    try {
      const text = await directMaster(row, auth, auth.data);
      cors(reply).header('Cache-Control', 'no-store');
      return reply.type('application/vnd.apple.mpegurl').send(text);
    } catch (e: any) {
      logStreamProblem(req, row.name, 'hovedlisten (direkte)', String(e?.message ?? e), row.stream_url ?? '');
      throw e;
    }
  });

  app.get<{ Params: { id: string }; Querystring: PlayQuery }>('/api/livetv/play/:id/media.m3u8', async (req, reply) => {
    const auth = verifyPlay('v', req.params.id, req.query);
    if (!auth) throw notFound();
    const row = playRow(req.params.id);
    // Bare vertene i den valgte strømmen (etter en omstart: hovedlisten hentes på nytt og vertene læres igjen)
    if (!hostAllowed(row.id, auth.data)) {
      await directMaster(row, auth, 'original').catch(() => undefined);
      if (!hostAllowed(row.id, auth.data)) throw notFound();
    }
    try {
      const text = await directMedia(row, auth, auth.data);
      cors(reply).header('Cache-Control', 'no-store');
      return reply.type('application/vnd.apple.mpegurl').send(text);
    } catch (e: any) {
      logStreamProblem(req, row.name, 'medielisten (direkte)', String(e?.message ?? e), auth.data);
      throw e;
    }
  });

  app.get<{ Params: { id: string }; Querystring: PlayQuery }>('/api/livetv/play/:id/key', async (req, reply) => {
    const auth = verifyPlay('k', req.params.id, req.query);
    if (!auth || !hostAllowed(req.params.id, auth.data)) throw notFound();
    const row = playRow(req.params.id);
    try {
      const { key } = await keyFor(row.id, presetById(row.preset_id) ?? null, auth.data, netFor(row).fetcher);
      cors(reply).header('Cache-Control', 'private, max-age=120');
      return reply.type('application/octet-stream').send(key);
    } catch (e: any) {
      logStreamProblem(req, row.name, 'nøkkelen (direkte)', String(e?.message ?? e), auth.data);
      throw e;
    }
  });

  app.get<{ Params: { id: string; name: string }; Querystring: PlayQuery }>('/api/livetv/play/:id/seg/:name', async (req, reply) => {
    const auth = verifyPlay('s', req.params.id, req.query);
    if (!auth || !hostAllowed(req.params.id, auth.data)) throw notFound();
    const row = playRow(req.params.id);
    return pipeSegment(req, reply, row, auth.data, true);
  });

  /** Strømmer et segment fra kilden (eller gjennom noden) rett til klienten. */
  async function pipeSegment(req: FastifyRequest, reply: FastifyReply, row: ChannelRow, upstream: string, withCors: boolean) {
    // Hentingen avbrytes når klienten kobler fra (kanalbytte, lukket spiller)
    const ac = new AbortController();
    reply.raw.on('close', () => {
      if (!reply.raw.writableFinished) ac.abort();
    });
    const range = typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const res = await openSegment(row, upstream, { range, signal: ac.signal });
    if (!res.ok || !res.body) {
      void res.body?.cancel().catch(() => undefined);
      logStreamProblem(req, row.name, withCors ? 'segmentet (direkte)' : 'segmentet (via node)', `kilden ga ${res.status} på segmentet`, upstream);
      throw new HttpError(res.status === 404 || res.status === 410 ? 404 : 502, `Kilden ga ${res.status} på segmentet`);
    }
    if (withCors) cors(reply);
    reply.header('Cache-Control', 'private, max-age=300');
    reply.header('Content-Type', segmentType(res.headers.get('content-type'), upstream));
    for (const h of ['content-length', 'content-range', 'accept-ranges']) {
      const v = res.headers.get(h);
      if (v) reply.header(h, v);
    }
    reply.code(res.status === 206 ? 206 : 200);
    return reply.send(Readable.fromWeb(res.body as any));
  }

  // Kanallogoene (offentlig som resten av /api/images; logoene er ingen hemmelighet)
  app.get<{ Params: { id: string } }>('/api/images/livetv/:id', async (req, reply) => {
    const f = logoFile(req.params.id);
    if (!f) throw notFound('Kanalen har ingen logo');
    const etag = `"logo-${f.v}"`;
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    reply.header('Content-Type', f.type);
    reply.header('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    reply.header('ETag', etag);
    return reply.send(fs.createReadStream(f.file));
  });

  app.get<{ Params: { id: string } }>('/api/livetv/images/:id', async (req, reply) => {
    if (!liveReady()) throw notFound();
    return sendImage(req, reply, req.params.id);
  });

  // ---- For brukerne ----
  app.get('/api/livetv/channels', async (req) => {
    if (!liveReady()) return [];
    const list = await withNowNext(await channelsFor(req));
    const mark = recordingMarks();
    return list.map((c) => ({
      ...c,
      now: c.now ? { ...c.now, ...mark(c.now, c.skjoldId) } : c.now,
      next: c.next ? { ...c.next, ...mark(c.next, c.skjoldId) } : c.next,
    }));
  });

  app.get<{ Querystring: { from?: string; to?: string; channelIds?: string } }>('/api/livetv/guide', async (req) => {
    const t = Date.now();
    const from = parseWhen(req.query.from, t - 3600_000);
    const to = parseWhen(req.query.to, t + 6 * 3600_000);
    if (!(to > from)) throw badRequest('to må være etter from');
    if (to.getTime() - from.getTime() > 50 * 3600_000) throw badRequest('Maks 50 timer per forespørsel');
    if (!liveReady()) return { from: from.toISOString(), to: to.toISOString(), channels: [], programs: [] };
    const visible = await channelsFor(req);
    const want = req.query.channelIds ? new Set(req.query.channelIds.split(',').filter(Boolean)) : null;
    const chans = want ? visible.filter((c) => want.has(c.id)) : visible;
    const progs = markRecordings(await programs({ from, to, channelIds: chans.map((c) => c.id) }), chans);
    return { from: from.toISOString(), to: to.toISOString(), channels: chans, programs: progs };
  });

  /**
   * Søk i programoversikten på tvers av kanalene (opptaksmaskinen: «Fra programoversikten» og «Serie»). Gir sendingene
   * som ikke er ferdige (høyst 80, etter starttid) og titlene med antall sendinger og kanaler.
   */
  app.get<{ Querystring: { q?: string; days?: string } }>('/api/livetv/guide/search', async (req) => {
    const q = normTitle(String(req.query.q ?? ''));
    if (q.length < 2) throw badRequest('Skriv minst to tegn');
    const days = Math.min(8, Math.max(1, Number(req.query.days) || 8));
    if (!liveReady()) return { query: q, programs: [], titles: [] };
    const chans = await channelsFor(req);
    const now = Date.now();
    const hits = (await guideWindow(chans, days))
      .filter((p) => Date.parse(p.end) > now && (normTitle(p.title).includes(q) || (p.episodeTitle ? normTitle(p.episodeTitle).includes(q) : false)))
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const byTitle = new Map<string, { title: string; count: number; channelIds: string[]; nextStart: string; imageUrl: string | null; isSeries: boolean; exact: boolean }>();
    for (const p of hits) {
      const k = normTitle(p.title);
      const t = byTitle.get(k) ?? { title: p.title, count: 0, channelIds: [], nextStart: p.start, imageUrl: p.imageUrl, isSeries: false, exact: k === q };
      t.count++;
      if (!t.channelIds.includes(p.channelId)) t.channelIds.push(p.channelId);
      t.imageUrl ??= p.imageUrl;
      t.isSeries ||= p.isSeries || !!p.episodeTitle;
      byTitle.set(k, t);
    }
    const titles = [...byTitle.values()].sort((a, b) => Number(b.exact) - Number(a.exact) || b.count - a.count || a.title.localeCompare(b.title, 'nb')).slice(0, 20);
    return { query: q, programs: markRecordings(hits.slice(0, 80), chans), titles };
  });

  app.get<{ Params: { id: string } }>('/api/livetv/programs/:id', async (req) => {
    if (!liveReady()) throw notFound();
    const p = await programById(req.user.id, req.params.id);
    const ch = (await channelsFor(req)).find((c) => c.id === p.channelId);
    if (!ch) throw notFound();
    return { ...markRecordings([p], [ch])[0]!, channel: ch };
  });

  app.get<{ Querystring: { limit?: string } }>('/api/livetv/recommended', async (req) => {
    if (!liveReady()) return [];
    const visible = new Set((await channelsFor(req)).map((c) => c.id));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    return (await recommended(req.user.id, limit)).filter((p) => visible.has(p.channelId));
  });

  /**
   * Start en kanal. `direct: true` (nye klienter): spilles kanalen direkte via Skjold (H.264 + AAC), får klienten
   * `method: "direct"` og `directPlay` uten at Jellyfin åpner strømmen. Ellers – og når klienten faller tilbake
   * (`direct: false`, `fallbackReason`) – åpner Jellyfin strømmen og omkoder/remuxer den som før.
   */
  app.post<{ Params: { id: string }; Body: { quality?: string; direct?: boolean; fallbackReason?: string } }>('/api/livetv/channels/:id/playback', async (req) => {
    const b = req.body ?? {};
    const quality = qualityById(b.quality);
    if (b.direct === true && liveReady()) {
      const ch = (await channelsFor(req)).find((c) => c.id === req.params.id);
      if (!ch) throw notFound('Kanalen finnes ikke');
      const row = ch.skjoldId ? channelById(ch.skjoldId) : undefined;
      // Pluto: ny økt-id (sid) per avspilling
      if (row && isPlutoRow(row)) forgetResolved(row.id);
      const r = row ? await directPlayFor(row, req.user.id, quality.id) : ({ ok: false, reason: 'kanalen er ikke fra Skjold' } as const);
      if (r.ok) {
        if (row && isPlutoRow(row)) setStreamProblem(row.id, null);
        req.log.info(
          { channel: ch.name, vei: 'direkte', codecs: r.play.codecs.join(','), variants: r.play.variants, start: r.play.resolution, encryption: r.play.encryption },
          `direkte-TV: ${ch.name} spilles direkte via Skjold (${r.play.codecs.join(', ')})`,
        );
        return {
          sessionId: null,
          channelId: req.params.id,
          live: true,
          method: 'direct',
          url: r.play.url,
          isHls: true,
          quality: quality.id,
          transcodeReasons: [],
          directPlay: r.play,
        };
      }
      // Pluto: Jellyfin henter strømmen samme vei (samme økt og stitcher). Fikk ikke Skjold den, får ikke Jellyfin den
      // heller – da får brukeren grunnen i stedet for en spiller som aldri viser noe.
      if (row && !r.ok && 'fetchFailed' in r && r.fetchFailed && isPlutoRow(row)) {
        setStreamProblem(row.id, r.reason);
        req.log.warn({ channel: ch.name, reason: r.reason }, `direkte-TV: ${ch.name} (Pluto TV) kan ikke spilles: ${r.reason}`);
        throw new HttpError(502, `${ch.name} kan ikke spilles: ${r.reason}`);
      }
      req.log.info({ channel: ch.name, vei: 'jellyfin', reason: r.reason }, `direkte-TV: ${ch.name} kan ikke spilles direkte (${r.reason}) – bruker Jellyfin`);
    } else if (b.direct === false && b.fallbackReason) {
      req.log.warn(
        { channelId: req.params.id, vei: 'jellyfin', reason: String(b.fallbackReason).slice(0, 300) },
        `direkte-TV: direkte avspilling feilet i klienten (${String(b.fallbackReason).slice(0, 120)}) – faller tilbake til Jellyfin`,
      );
    }
    return { ...(await playChannel(req, req.params.id)), directPlay: null };
  });

  // ---- Admin ----
  app.get('/api/admin/livetv', async (req) => {
    requireAdmin(req);
    return overview();
  });

  app.get('/api/admin/livetv/presets', async (req) => {
    requireAdmin(req);
    return presetList();
  });

  app.post<{ Body: { presetIds?: string[] } }>('/api/admin/livetv/presets', async (req) => {
    requireAdmin(req);
    const ids = req.body?.presetIds;
    if (!Array.isArray(ids) || !ids.length) throw badRequest('presetIds mangler');
    const unknown = ids.filter((id) => !presetById(String(id)));
    if (unknown.length) throw badRequest(`Ukjent kanal: ${unknown.join(', ')}`);
    ensurePresetSource();
    const taken = takenNumbers();
    tx(() => {
      for (const id of ids) {
        const p = presetById(String(id))!;
        if (channelById(p.id)) {
          run('UPDATE livetv_channels SET enabled = 1 WHERE id = ?', p.id);
          continue;
        }
        run(
          'INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, enabled) VALUES (?, ?, ?, ?, ?, ?, 1)',
          p.id, PRESET_SOURCE, p.id, `skjold.${p.id}`, p.name, freeNumber(p.number, taken),
        );
      }
    });
    scheduleSync();
    return overview();
  });

  app.patch<{ Body: { internalUrl?: string; svtApiKey?: string } }>('/api/admin/livetv/settings', async (req) => {
    requireAdmin(req);
    const b = req.body ?? {};
    const patch: { internalUrl?: string; svtApiKey?: string } = {};
    if (b.internalUrl !== undefined) patch.internalUrl = (validUrl(b.internalUrl, 'Adressen', { optional: true }) ?? '').replace(/\/+$/, '');
    if (b.svtApiKey !== undefined && !/^•+$/.test(String(b.svtApiKey))) {
      const k = String(b.svtApiKey ?? '').trim();
      if (k.length > 200 || /\s/.test(k)) throw badRequest('Ugyldig SVT-nøkkel');
      patch.svtApiKey = k;
    }
    setLiveSettings(patch);
    scheduleSync();
    return overview();
  });

  app.post<{ Body: { name?: string; m3uUrl?: string; xmltvUrl?: string; userAgent?: string } }>('/api/admin/livetv/sources', async (req) => {
    requireAdmin(req);
    const b = req.body ?? {};
    const name = validName(b.name);
    const m3u = validUrl(b.m3uUrl, 'M3U-adressen')!;
    const xmltv = validUrl(b.xmltvUrl, 'XMLTV-adressen', { optional: true });
    const ua = validUserAgent(b.userAgent);
    if (xmltv) {
      try {
        parseXmltv((await fetchText(xmltv, ua)).text.slice(0, 5 * 1024 * 1024));
      } catch (e: any) {
        throw badRequest(`XMLTV: ${e?.message ?? 'kunne ikke leses'}`);
      }
    }
    const id = crypto.randomBytes(6).toString('hex');
    run(
      'INSERT INTO livetv_sources (id, kind, name, m3u_url, xmltv_url, user_agent, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      id, 'm3u', name, m3u, xmltv, ua, now(),
    );
    try {
      await importM3u(sourceById(id)!);
    } catch (e) {
      run('DELETE FROM livetv_channels WHERE source_id = ?', id);
      run('DELETE FROM livetv_sources WHERE id = ?', id);
      throw e;
    }
    scheduleSync();
    return overview();
  });

  // Gratis kanaler fra Free-TV-listen, ett land om gangen (livetv/freetv.ts)
  app.get('/api/admin/livetv/freetv', async (req) => {
    requireAdmin(req);
    const have = new Set(all<{ m3u_url: string }>("SELECT m3u_url FROM livetv_sources WHERE kind = 'm3u'").map((r) => r.m3u_url));
    return [...FREE_TV_COUNTRIES, ...PLUTO_COUNTRIES].map((c) => ({ id: c.id, name: c.name, guide: !!c.epg || !!c.pluto, added: have.has(freeTvSource(c).m3uUrl), pluto: !!c.pluto }));
  });
  app.post<{ Body: { country?: string } }>('/api/admin/livetv/freetv', async (req) => {
    requireAdmin(req);
    const c = freeTvCountry(req.body?.country);
    if (!c) throw badRequest('Ukjent land');
    const s = freeTvSource(c);
    if (get("SELECT id FROM livetv_sources WHERE kind = 'm3u' AND m3u_url = ?", s.m3uUrl)) throw badRequest(`${c.name} er allerede lagt til`);
    const id = crypto.randomBytes(6).toString('hex');
    // Programoversikten sjekkes ikke her (Jellyfin henter den selv); finnes den ikke, blir det bare uten guide.
    run(
      'INSERT INTO livetv_sources (id, kind, name, m3u_url, xmltv_url, user_agent, enabled, created_at) VALUES (?, ?, ?, ?, ?, NULL, 1, ?)',
      id, 'm3u', s.name, s.m3uUrl, s.xmltvUrl, now(),
    );
    try {
      await importM3u(sourceById(id)!);
    } catch (e) {
      run('DELETE FROM livetv_channels WHERE source_id = ?', id);
      run('DELETE FROM livetv_sources WHERE id = ?', id);
      throw e;
    }
    scheduleSync();
    return overview();
  });

  app.patch<{ Params: { id: string }; Body: { name?: string; xmltvUrl?: string | null; userAgent?: string | null; enabled?: boolean } }>(
    '/api/admin/livetv/sources/:id',
    async (req) => {
      requireAdmin(req);
      const src = sourceById(req.params.id);
      if (!src) throw notFound('Kilden finnes ikke');
      const b = req.body ?? {};
      if (b.name !== undefined) run('UPDATE livetv_sources SET name = ? WHERE id = ?', validName(b.name), src.id);
      if (b.enabled !== undefined) run('UPDATE livetv_sources SET enabled = ? WHERE id = ?', b.enabled ? 1 : 0, src.id);
      if (src.kind === 'm3u') {
        if (b.xmltvUrl !== undefined) run('UPDATE livetv_sources SET xmltv_url = ? WHERE id = ?', validUrl(b.xmltvUrl, 'XMLTV-adressen', { optional: true }), src.id);
        if (b.userAgent !== undefined) run('UPDATE livetv_sources SET user_agent = ? WHERE id = ?', validUserAgent(b.userAgent), src.id);
      } else if (b.xmltvUrl !== undefined || b.userAgent !== undefined) throw badRequest('De ferdige kanalene har egen programoversikt og brukeragent');
      scheduleSync();
      return overview();
    },
  );

  app.post<{ Params: { id: string } }>('/api/admin/livetv/sources/:id/reload', async (req) => {
    requireAdmin(req);
    const src = sourceById(req.params.id);
    if (!src) throw notFound('Kilden finnes ikke');
    if (src.kind !== 'm3u') throw badRequest('Bare egne kilder kan lastes inn på nytt');
    await importM3u(src);
    scheduleSync();
    return overview();
  });

  app.delete<{ Params: { id: string } }>('/api/admin/livetv/sources/:id', async (req) => {
    requireAdmin(req);
    const src = sourceById(req.params.id);
    if (!src) throw notFound('Kilden finnes ikke');
    tx(() => {
      run('DELETE FROM livetv_channels WHERE source_id = ?', src.id);
      run('DELETE FROM livetv_sources WHERE id = ?', src.id);
    });
    // Synk med en gang så tuneren forsvinner fra Jellyfin
    if (liveReady()) await syncJellyfin({ refreshGuide: true }).catch(() => undefined);
    scheduleSync();
    return overview();
  });

  app.patch<{ Params: { id: string }; Body: { enabled?: boolean; number?: number; name?: string } }>('/api/admin/livetv/channels/:id', async (req) => {
    requireAdmin(req);
    const c = channelById(req.params.id);
    if (!c) throw notFound('Kanalen finnes ikke');
    const b = req.body ?? {};
    if (b.number !== undefined) {
      const n = validNumber(b.number);
      if (takenNumbers(c.id).has(n)) throw new HttpError(409, `Kanalnummer ${n} er allerede i bruk`);
      run('UPDATE livetv_channels SET number = ? WHERE id = ?', n, c.id);
    }
    if (b.enabled !== undefined) run('UPDATE livetv_channels SET enabled = ? WHERE id = ?', b.enabled ? 1 : 0, c.id);
    if (b.name !== undefined) run('UPDATE livetv_channels SET name = ? WHERE id = ?', validName(b.name, 'Kanalnavn'), c.id);
    scheduleSync();
    return overview();
  });

  app.delete<{ Params: { id: string } }>('/api/admin/livetv/channels/:id', async (req) => {
    requireAdmin(req);
    const c = channelById(req.params.id);
    if (!c) throw notFound('Kanalen finnes ikke');
    if (c.source_id !== PRESET_SOURCE) throw badRequest('Kanaler fra en egen kilde slås av, eller fjernes fra kildens spilleliste');
    run('DELETE FROM livetv_channels WHERE id = ?', c.id);
    scheduleSync();
    return overview();
  });

  /** Ny rekkefølge: kanalene får nummer 1, 2, 3 … i den gitte rekkefølgen (resten beholder sine, men flyttes bak). */
  app.put<{ Body: { ids?: string[] } }>('/api/admin/livetv/channels/order', async (req) => {
    requireAdmin(req);
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.length) throw badRequest('ids mangler');
    if (new Set(ids).size !== ids.length) throw badRequest('Samme kanal står flere ganger');
    const missing = ids.filter((id) => !channelById(String(id)));
    if (missing.length) throw badRequest(`Ukjent kanal: ${missing.slice(0, 3).join(', ')}`);
    const listed = new Set(ids.map(String));
    tx(() => {
      run('UPDATE livetv_channels SET number = NULL');
      ids.forEach((id, i) => run('UPDATE livetv_channels SET number = ? WHERE id = ?', i + 1, String(id)));
      let n = ids.length + 1;
      for (const c of channels()) if (!listed.has(c.id)) run('UPDATE livetv_channels SET number = ? WHERE id = ?', n++, c.id);
    });
    scheduleSync();
    return overview();
  });

  /** Prøver strømmen fra Skjold-serveren (geosperre, døde adresser). */
  app.post<{ Params: { id: string } }>('/api/admin/livetv/channels/:id/test', async (req) => {
    requireAdmin(req);
    const c = channelById(req.params.id);
    if (!c) throw notFound('Kanalen finnes ikke');
    const p = presetById(c.preset_id);
    const src = sourceById(c.source_id);
    const started = Date.now();
    const transcoding = { hwAccel: effectiveHwAccel(), hwFallback: hwFallback.active };
    const net = netFor(c);
    const relay = net.relay ? { id: net.relay.id, kind: relayKind(net.relay), name: net.relay.name, country: net.relay.country, countryName: countryName(net.relay.country) } : null;
    let url: string;
    try {
      forgetResolved(c.id);
      url = await resolveRow(c, net);
    } catch (e: any) {
      return { ok: false, ms: Date.now() - started, error: String(e?.message ?? e), diagnosis: null, transcoding, relay };
    }
    // Henter strømmen slik ffmpeg i Jellyfin gjør, og sier hva som finnes i den (varianter, kodeker, bilde/lyd)
    const label = () => {
      const base = sourceLabel(p ?? null, url, net.relay);
      return isPlutoRow(c) ? base.replace(/^Pluto TV \(([^)]*)\)/, (_m, x) => `Pluto TV (${x}, ${PLUTO_PROFILE_LABEL[plutoProfile(net.key)]})`) : base;
    };
    const run = () => diagnoseStream(url, { source: label(), userAgent: p ? null : src?.user_agent ?? null, preset: p ?? null, fetcher: net.fetcher });
    let diagnosis = await run();
    // Pluto-feilklippet: prøv de andre måtene å be om økten på (samme som ved avspilling), og husk den som virker
    for (let i = 1; i < PLUTO_PROFILES.length && isPlutoRow(c) && diagnosis.steps.some((s) => s.label === 'Pluto' && !s.ok); i++) {
      const tried = PLUTO_PROFILE_LABEL[plutoProfile(net.key)];
      forgetPlutoSession(net.key, nextPlutoProfile(net.key) === PLUTO_PROFILES[0]);
      forgetResolved(c.id);
      try {
        url = await resolveRow(c, net);
      } catch {
        break;
      }
      req.log.info({ channel: c.name, tried }, `direkte-TV: ${c.name}: Pluto ga feilklippet (${tried}) – prøver ${PLUTO_PROFILE_LABEL[plutoProfile(net.key)]}`);
      diagnosis = await run();
    }
    if (diagnosis.key) {
      setStreamProblem(c.id, diagnosis.key.error);
      if (diagnosis.key.error) req.log.warn({ channel: c.name, host: diagnosis.key.host, attempts: diagnosis.key.attempts }, `direkte-TV: ${c.name}: ${diagnosis.key.error}`);
    }
    req.log.info({ channel: c.name, ok: diagnosis.ok, source: diagnosis.source, address: diagnosis.address, hasVideo: diagnosis.hasVideo, steps: diagnosis.steps, verdict: diagnosis.verdict }, 'direkte-TV: test av kanalen');
    // Kan kanalen spilles direkte via Skjold (H.264 + AAC, ingen DRM)?
    const masterText = await upstreamMaster(c).then((m) => m.text, () => null);
    const drm = (!!diagnosis.key && diagnosis.key.method !== 'AES-128') || !!diagnosis.segment?.encrypted;
    const direct = directVerdict(masterText, drm, isPlutoRow(c));
    // Jellyfin-veien: tuner-adressen, hva Jellyfin har hentet fra Skjold og den siste ffmpeg-loggen
    const jellyfin = liveReady() ? await jellyfinCheck(c, url).catch((e: any) => ({ error: String(e?.message ?? e) })) : null;
    if (jellyfin && 'verdict' in jellyfin) {
      req.log.info(
        { channel: c.name, needsRefresh: jellyfin.needsRefresh, tuner: jellyfin.tuner?.detail, ffmpeg: jellyfin.ffmpeg && { name: jellyfin.ffmpeg.name, kind: jellyfin.ffmpeg.kind, input: jellyfin.ffmpeg.input, reason: jellyfin.ffmpeg.reason }, hits: jellyfin.hits },
        `direkte-TV: Jellyfin-veien for ${c.name}: ${jellyfin.verdict}`,
      );
    }
    const reachable = diagnosis.steps[0]?.ok ?? false;
    return {
      ok: diagnosis.ok,
      ms: Date.now() - started,
      error: diagnosis.ok ? null : reachable ? diagnosis.verdict : diagnosis.steps[0]?.detail ?? diagnosis.verdict,
      diagnosis,
      transcoding,
      direct,
      jellyfin,
      relay,
    };
  });

  // ---- Utganger: andre Skjold-noder, VPN-proxyer og innebygd WireGuard (livetv/net.ts, livetv/wgproc.ts, docs/DIREKTE-TV.md) ----
  type RelayBody = { kind?: string; name?: string; url?: string; token?: string; username?: string; password?: string; conf?: string };
  const unchanged = (v: unknown) => /^•+$/.test(String(v));

  // WireGuard-tunnelene (wireproxy) stoppes sammen med serveren; de startes i index.ts når serveren er oppe
  app.addHook('onClose', async () => stopAllWgTunnels());

  app.post<{ Body: RelayBody }>('/api/admin/livetv/relays', async (req) => {
    requireAdmin(req);
    const b = req.body ?? {};
    if (b.kind !== undefined && b.kind !== 'node' && b.kind !== 'proxy' && b.kind !== 'wireguard') throw badRequest('kind må være wireguard, proxy eller node');
    const proxy = b.kind === 'proxy';
    const list = relays();
    if (list.length >= 10) throw badRequest('Maks 10 utganger');
    const relay: Relay = b.kind === 'wireguard'
      ? {
          id: newRelayId(),
          kind: 'wireguard',
          name: validName(b.name, 'Navnet på VPN-utgangen'),
          url: '',
          token: '',
          wg: parseWgConf(b.conf),
          country: null,
          checkedAt: null,
        }
      : proxy
      ? {
          id: newRelayId(),
          kind: 'proxy',
          name: validName(b.name, 'Navnet på VPN-utgangen'),
          url: validProxyUrl(b.url),
          token: '',
          username: validProxyCredential(b.username, 'brukernavn'),
          password: validProxyCredential(b.password, 'passord'),
          country: null,
          checkedAt: null,
        }
      : { id: newRelayId(), kind: 'node', name: validName(b.name, 'Navnet på noden'), url: validRelayUrl(b.url), token: validRelayToken(b.token), country: null, checkedAt: null };
    setMeta('relays', [...list, relay]);
    // Den første noden: SVT-kanalene går gjennom den (de er sperret utenfor Sverige).
    // Den første VPN-utgangen (wireguard eller proxy): DR og de regionale danske kanalene. Har en annen utgang
    // allerede gruppen, får den beholde den. NRK går aldri via en utgang av seg selv.
    if (!list.some((r) => relayKind(r) === relayKind(relay))) {
      const routes = relayRoutes();
      for (const g of isVpn(relay) ? DEFAULT_PROXY_GROUPS : DEFAULT_RELAY_GROUPS) if (!routes.groups[g]) routes.groups[g] = relay.id;
      setRelayRoutes(routes);
    }
    req.log.info({ utgang: relay.name, type: relayKind(relay), adresse: relayAddress(relay) }, `direkte-TV: ny utgang ${relay.name}`);
    forgetNet();
    syncWgTunnels(relays());
    scheduleSync();
    return overview();
  });

  app.patch<{ Params: { id: string }; Body: RelayBody }>('/api/admin/livetv/relays/:id', async (req) => {
    requireAdmin(req);
    const old = requireRelay(req.params.id);
    const b = req.body ?? {};
    const proxy = isProxy(old);
    const wg = isWireGuard(old);
    if (wg && (b.url !== undefined || b.token !== undefined || b.username !== undefined || b.password !== undefined)) {
      throw badRequest('En WireGuard-utgang har ingen adresse, token eller passord: bytt filen i stedet');
    }
    if (!wg && b.conf !== undefined) throw badRequest('Bare en WireGuard-utgang har en WireGuard-fil');
    const next: Relay = {
      ...old,
      ...(b.name !== undefined ? { name: validName(b.name, isVpn(old) ? 'Navnet på VPN-utgangen' : 'Navnet på noden') } : {}),
      // «Bytt fil»: hele oppsettet erstattes, og tunnelen startes på nytt
      ...(wg && b.conf !== undefined ? { wg: parseWgConf(b.conf), country: null, checkedAt: null } : {}),
      ...(!wg && b.url !== undefined ? { url: proxy ? validProxyUrl(b.url) : validRelayUrl(b.url), country: null, checkedAt: null } : {}),
      ...(!proxy && b.token !== undefined && !unchanged(b.token) ? { token: validRelayToken(b.token) } : {}),
      ...(proxy && b.username !== undefined ? { username: validProxyCredential(b.username, 'brukernavn') } : {}),
      // Prikker = uendret, tomt = fjern passordet
      ...(proxy && b.password !== undefined && !unchanged(b.password) ? { password: validProxyCredential(b.password, 'passord') } : {}),
    };
    setMeta('relays', relays().map((r) => (r.id === old.id ? next : r)));
    if (wg && b.conf !== undefined) req.log.info({ utgang: next.name, type: 'wireguard', adresse: relayAddress(next) }, `direkte-TV: ny WireGuard-fil for ${next.name}`);
    forgetNet();
    syncWgTunnels(relays());
    return overview();
  });

  app.delete<{ Params: { id: string } }>('/api/admin/livetv/relays/:id', async (req) => {
    requireAdmin(req);
    const old = requireRelay(req.params.id);
    setMeta('relays', relays().filter((r) => r.id !== old.id));
    const routes = relayRoutes();
    for (const k of ['groups', 'sources', 'channels'] as const) for (const [key, v] of Object.entries(routes[k])) if (v === old.id) delete routes[k][key];
    setRelayRoutes(routes);
    // Stopper wireproxy og sletter konfigen (med nøkkelen) fra datamappen
    stopWgTunnel(old.id);
    forgetNet();
    scheduleSync();
    return overview();
  });

  /**
   * «Test forbindelse»: for en node token, landet den står i (og denne serveren), og om SVT svarer gjennom den.
   * For en VPN-utgang: om proxyen svarer, landet trafikken kommer ut i, og om DR svarer gjennom den.
   * For wireguard også om tunnelen kjører (status og siste logglinjer).
   */
  app.post<{ Params: { id: string } }>('/api/admin/livetv/relays/:id/test', async (req) => {
    requireAdmin(req);
    const relay = requireRelay(req.params.id);
    const r = await testRelay(relay);
    if (r.ok) setMeta('relays', relays().map((x) => (x.id === relay.id ? { ...x, country: r.country, checkedAt: new Date().toISOString() } : x)));
    req.log.info(
      { utgang: relay.name, type: relayKind(relay), adresse: relayAddress(relay), ok: r.ok, land: r.country, hjemme: r.home, svt: r.svt, dr: r.dr, tunnel: r.tunnel?.state, ms: r.ms },
      `direkte-TV: test av ${exitLabel(relay)}: ${r.ok ? `${isVpn(relay) ? 'kommer ut i' : 'står i'} ${r.countryName ?? 'ukjent land'}${r.warning ? ` (${r.warning})` : ''}` : r.error}`,
    );
    return r;
  });

  /** Hvor en kanalgruppe, en egen kilde eller én kanal hentes fra: en node, «direkte» (bare kanal) eller null (arv). */
  app.put<{ Body: { kind?: string; key?: string; relayId?: string | null } }>('/api/admin/livetv/routes', async (req) => {
    requireAdmin(req);
    const b = req.body ?? {};
    const { kind, key } = validRouteKey(b.kind, b.key);
    if (kind === 'sources' && !sourceById(key)) throw badRequest('Ukjent kilde');
    if (kind === 'channels' && !channelById(key)) throw badRequest('Ukjent kanal');
    const routes = relayRoutes();
    const v = b.relayId == null || b.relayId === '' ? null : String(b.relayId);
    if (v === null) delete routes[kind][key];
    else if (v === DIRECT) {
      if (kind !== 'channels') throw badRequest('«direkte» gjelder bare én kanal (la gruppen stå tom for direkte)');
      routes[kind][key] = DIRECT;
    } else {
      if (!relayById(v)) throw badRequest('Ukjent utgang');
      routes[kind][key] = v;
    }
    setRelayRoutes(routes);
    forgetNet();
    scheduleSync();
    return overview();
  });

  // Hent kanallogoene på nytt (alle kanalene, også de som har logo)
  app.post('/api/admin/livetv/logos/refresh', async (req) => {
    requireAdmin(req);
    await updateLogos(true);
    return overview();
  });

  app.post('/api/admin/livetv/refresh', async (req) => {
    requireAdmin(req);
    forgetGuide();
    forgetChannels();
    if (!liveReady()) throw new HttpError(409, 'Direkte-TV krever Jellyfin som medie-motor (Innstillinger › Metadata og plugins)');
    // Bygg programoversikten først (status oppdateres), så synk og «Refresh Guide» i Jellyfin
    if (channelsOf(PRESET_SOURCE).some((c) => c.enabled)) await presetXmltv().catch(() => undefined);
    const result = await syncJellyfin({ refreshGuide: false });
    const started = await refreshGuideTask().catch(() => false);
    return { ...result, guideRefreshStarted: started, overview: await overview() };
  });
}
