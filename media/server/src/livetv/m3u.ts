/**
 * M3U-spillelister for Direkte-TV: lese en egen kilde (#EXTM3U med #EXTINF-attributter) og lage Skjolds egen liste
 * som Jellyfin (M3U-tuner) leser. Jellyfin bruker tvg-id til å koble kanalen mot programoversikten (XMLTV) og
 * tvg-chno som kanalnummer.
 */

export interface M3uChannel {
  /** tvg-id (eller channel-id); tom når lista ikke har det */
  tvgId: string;
  name: string;
  url: string;
  number: number | null;
  logo: string | null;
  group: string | null;
  /** #EXTVLCOPT:http-user-agent=… for denne kanalen */
  userAgent: string | null;
  attrs: Record<string, string>;
}

const ATTR_RE = /([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"|([A-Za-z0-9_-]+)\s*=\s*([^\s",]+)/g;

/** Splitter «#EXTINF:-1 a="b" c="d",Navn, med komma» i attributter og navn (navnet kan selv ha komma). */
export function parseExtinf(line: string): { attrs: Record<string, string>; name: string } {
  const body = line.replace(/^#EXTINF:\s*/i, '');
  // Navnet starter etter første komma som ikke står inne i anførselstegn
  let inQuote = false;
  let split = -1;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ',' && !inQuote) {
      split = i;
      break;
    }
  }
  const head = split >= 0 ? body.slice(0, split) : body;
  const name = split >= 0 ? body.slice(split + 1).trim() : '';
  const attrs: Record<string, string> = {};
  for (const m of head.matchAll(ATTR_RE)) {
    const key = (m[1] ?? m[3] ?? '').toLowerCase();
    if (key) attrs[key] = m[2] ?? m[4] ?? '';
  }
  return { attrs, name };
}

/** Leser en M3U-liste. Ugyldige oppføringer (uten adresse) hoppes over. */
export function parseM3u(text: string): M3uChannel[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  if (!lines.some((l) => /^#EXTM3U/i.test(l.trim())) && !lines.some((l) => /^#EXTINF/i.test(l.trim()))) {
    throw new Error('Ikke en M3U-spilleliste (mangler #EXTM3U)');
  }
  const out: M3uChannel[] = [];
  let pending: { attrs: Record<string, string>; name: string; userAgent: string | null; group: string | null } | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#EXTINF/i.test(line)) {
      pending = { ...parseExtinf(line), userAgent: null, group: null };
      continue;
    }
    if (/^#EXTVLCOPT:/i.test(line)) {
      const m = /http-user-agent=(.+)$/i.exec(line);
      if (m && pending) pending.userAgent = m[1]!.trim();
      continue;
    }
    if (/^#EXTGRP:/i.test(line)) {
      if (pending) pending.group = line.slice(8).trim() || null;
      continue;
    }
    if (line.startsWith('#')) continue;
    if (!pending) continue; // adresse uten #EXTINF – ikke en kanal vi kan navngi
    const a = pending.attrs;
    const chno = Number.parseInt(a['tvg-chno'] ?? a['channel-number'] ?? a['tvg-num'] ?? '', 10);
    out.push({
      tvgId: (a['tvg-id'] ?? a['channel-id'] ?? '').trim(),
      name: (pending.name || a['tvg-name'] || '').trim() || 'Uten navn',
      url: line,
      number: Number.isFinite(chno) && chno > 0 ? chno : null,
      logo: a['tvg-logo']?.trim() || null,
      group: a['group-title']?.trim() || pending.group,
      userAgent: pending.userAgent,
      attrs: a,
    });
    pending = null;
  }
  return out;
}

const attr = (v: string) => v.replace(/["\r\n]/g, ' ').trim();
const nameText = (v: string) => v.replace(/[\r\n]/g, ' ').trim();

export interface M3uOut {
  tvgId: string;
  name: string;
  number: number | null;
  url: string;
  logo?: string | null;
  group?: string | null;
}

/** Lager en M3U-liste Jellyfin kan lese. */
export function buildM3u(channels: M3uOut[]): string {
  const lines = ['#EXTM3U'];
  for (const c of channels) {
    const parts = [`tvg-id="${attr(c.tvgId)}"`, `tvg-name="${attr(c.name)}"`];
    if (c.number != null) parts.push(`tvg-chno="${c.number}"`);
    if (c.logo) parts.push(`tvg-logo="${attr(c.logo)}"`);
    if (c.group) parts.push(`group-title="${attr(c.group)}"`);
    lines.push(`#EXTINF:-1 ${parts.join(' ')},${nameText(c.name)}`);
    lines.push(c.url.replace(/[\r\n]/g, ''));
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Gjør alle adresser i en HLS-spilleliste absolutte (mot adressen spillelisten faktisk kom fra), så Jellyfin/ffmpeg
 * kan lese den fra Skjold selv om varianter og segmenter ligger relativt hos kringkasteren.
 */
export function absolutizePlaylist(text: string, base: string): string {
  const abs = (u: string) => {
    try {
      return new URL(u, base).toString();
    } catch {
      return u;
    }
  };
  return text
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trim();
      if (!t) return line;
      if (t.startsWith('#')) return line.replace(/URI="([^"]+)"/g, (_m, u: string) => `URI="${abs(u)}"`);
      return abs(t);
    })
    .join('\n');
}

const attrsOf = (line: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of line.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g)) out[m[1]!] = m[3] ?? m[2]!;
  return out;
};

/** Kodek-id-er i HLS (RFC 6381): bilde og lyd. */
const VIDEO_CODEC = /^(avc[13]|hvc1|hev1|dvh1|dvhe|av01|vp0?9|vp08|mp4v)\b/i;
const AUDIO_CODEC = /^(mp4a|ac-3|ec-3|ac-4|opus|mp3|flac|alac|dtsc)\b/i;
const H264 = /^avc[13]\b/i;

export interface HlsVariant {
  /** Hele #EXT-X-STREAM-INF-linjen */
  inf: string;
  uri: string;
  bandwidth: number;
  resolution: string | null;
  codecs: string[];
  /** Kodekene for bildet (tom når CODECS mangler) */
  videoCodecs: string[];
  audioCodecs: string[];
  /** Har bilde: RESOLUTION eller en bildekodek i CODECS */
  hasVideo: boolean;
  /** Bare lyd: CODECS uten bildekodek og ingen RESOLUTION */
  audioOnly: boolean;
  /** Bildet er H.264 (eller kodek ukjent) */
  h264: boolean;
  /** AUDIO-gruppen (lyden ligger da ofte i et eget spor) */
  audioGroup: string | null;
  /** Lyden ligger i et eget spor (en #EXT-X-MEDIA:TYPE=AUDIO i gruppen har egen URI) */
  separateAudio: boolean;
}

export interface HlsRendition {
  line: string;
  type: string;
  group: string;
  name: string | null;
  language: string | null;
  isDefault: boolean;
  uri: string | null;
}

export interface HlsMaster {
  variants: HlsVariant[];
  renditions: HlsRendition[];
  head: string[];
}

/** Leser en HLS-hovedspilleliste (master). Er det en medieliste (ingen varianter), er `variants` tom (ren – testet). */
export function parseMasterPlaylist(text: string): HlsMaster {
  const lines = text.split(/\r?\n/);
  const renditions: HlsRendition[] = lines
    .map((l) => l.trim())
    .filter((l) => l.startsWith('#EXT-X-MEDIA:'))
    .map((l) => {
      const a = attrsOf(l.slice('#EXT-X-MEDIA:'.length));
      return { line: l, type: a.TYPE ?? '', group: a['GROUP-ID'] ?? '', name: a.NAME ?? null, language: a.LANGUAGE ?? null, isDefault: a.DEFAULT === 'YES', uri: a.URI || null };
    });
  const variants: HlsVariant[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (!l.startsWith('#EXT-X-STREAM-INF:')) continue;
    let j = i + 1;
    while (j < lines.length && (!lines[j]!.trim() || lines[j]!.trim().startsWith('#'))) j++;
    if (j >= lines.length) continue;
    const a = attrsOf(l.slice('#EXT-X-STREAM-INF:'.length));
    const codecs = (a.CODECS ?? '').split(',').map((c) => c.trim()).filter(Boolean);
    const videoCodecs = codecs.filter((c) => VIDEO_CODEC.test(c));
    const audioCodecs = codecs.filter((c) => AUDIO_CODEC.test(c));
    const resolution = a.RESOLUTION || null;
    const hasVideo = !!resolution || videoCodecs.length > 0;
    const audioOnly = !hasVideo && codecs.length > 0;
    const audioGroup = a.AUDIO || null;
    variants.push({
      inf: l,
      uri: lines[j]!.trim(),
      bandwidth: Number(a['AVERAGE-BANDWIDTH'] || a.BANDWIDTH) || 0,
      resolution,
      codecs,
      videoCodecs,
      audioCodecs,
      hasVideo,
      audioOnly,
      h264: hasVideo && (videoCodecs.length === 0 || videoCodecs.some((c) => H264.test(c))),
      audioGroup,
      separateAudio: !!audioGroup && renditions.some((r) => r.type === 'AUDIO' && r.group === audioGroup && !!r.uri),
    });
  }
  const head = lines.filter((l) => /^#EXTM3U|^#EXT-X-VERSION|^#EXT-X-INDEPENDENT-SEGMENTS/.test(l.trim()));
  return { variants, renditions, head };
}

const NORDIC = /^(no|nb|nn|nor|nob|nno|sv|swe|da|dan)\b/i;

/** Kvaliteten et opptak tas opp i (docs/DIREKTE-TV.md § Opptak › Kvalitet). */
export type RecQuality = 'best' | '1080p' | '720p' | '540p' | 'low';
export const REC_QUALITIES: readonly RecQuality[] = ['best', '1080p', '720p', '540p', 'low'];
export const isRecQuality = (v: unknown): v is RecQuality => typeof v === 'string' && (REC_QUALITIES as readonly string[]).includes(v);
/** Høyeste bildehøyde for kvaliteten (null = ingen grense eller laveste) */
export const qualityMaxHeight = (q: RecQuality): number | null => (q === '1080p' ? 1080 : q === '720p' ? 720 : q === '540p' ? 540 : null);
/** Når hovedlisten ikke sier noe om oppløsningen: typisk høyeste bitrate for kvaliteten */
const QUALITY_MAX_BPS: Partial<Record<RecQuality, number>> = { '1080p': 9_000_000, '720p': 5_000_000, '540p': 2_600_000 };
/** Bildehøyden i RESOLUTION («1280x720» → 720; 0 når den mangler) */
export const variantHeight = (v: Pick<HlsVariant, 'resolution'>) => Number(/x(\d+)/.exec(v.resolution ?? '')?.[1] ?? 0);

/**
 * Ren: varianten for en opptakskvalitet. «Beste» = høyest oppløsning (så høyest bitrate), «Spar plass» = laveste
 * bitrate, ellers den med høyest oppløsning som ikke er høyere enn valget (uten RESOLUTION: bitraten som mål). Passer
 * ingen, tas den minste.
 */
function variantForQuality(pool: HlsVariant[], quality: RecQuality): HlsVariant {
  const byLow = [...pool].sort((x, y) => variantHeight(x) - variantHeight(y) || x.bandwidth - y.bandwidth);
  if (quality === 'low') return [...pool].sort((x, y) => x.bandwidth - y.bandwidth || variantHeight(x) - variantHeight(y))[0]!;
  const max = qualityMaxHeight(quality);
  const fits = max == null ? pool : pool.filter((v) => (variantHeight(v) ? variantHeight(v) <= max : v.bandwidth <= (QUALITY_MAX_BPS[quality] ?? Infinity)));
  if (!fits.length) return byLow[0]!;
  return [...fits].sort((x, y) => variantHeight(y) - variantHeight(x) || y.bandwidth - x.bandwidth)[0]!;
}

/**
 * Velger varianten Jellyfin (eller opptakeren) skal få: med bilde (aldri en ren lydvariant), helst H.264, helst med
 * lyden i samme spor (da leser ffmpeg én spilleliste, ikke to som kan gli fra hverandre). Uten `quality`: den beste opp
 * til `maxBandwidth`. Med `quality` (opptak): se variantForQuality.
 */
export function pickVariant(master: HlsMaster, maxBandwidth = 6_000_000, quality: RecQuality | null = null): { variant: HlsVariant; audio: HlsRendition | null } | null {
  const video = master.variants.filter((v) => v.hasVideo && !v.audioOnly);
  // Ingen variant sier noe om bilde (verken RESOLUTION eller CODECS): ta alle som ikke er rene lydvarianter
  const withVideo = video.length ? video : master.variants.filter((v) => !v.audioOnly);
  if (!withVideo.length) return null;
  const h264 = withVideo.filter((v) => v.h264);
  let pool = h264.length ? h264 : withVideo;
  const muxed = pool.filter((v) => !v.separateAudio);
  if (muxed.length) pool = muxed;
  let variant: HlsVariant;
  if (quality) variant = variantForQuality(pool, quality);
  else {
    const under = pool.filter((v) => v.bandwidth <= maxBandwidth).sort((x, y) => y.bandwidth - x.bandwidth);
    variant = under[0] ?? [...pool].sort((x, y) => x.bandwidth - y.bandwidth)[0]!;
  }
  let audio: HlsRendition | null = null;
  if (variant.separateAudio) {
    const group = master.renditions.filter((r) => r.type === 'AUDIO' && r.group === variant.audioGroup && r.uri);
    const lang = (r: HlsRendition) => NORDIC.test(r.language ?? '');
    audio = group.find((r) => lang(r) && r.isDefault) ?? group.find(lang) ?? group.find((r) => r.isDefault) ?? group[0] ?? null;
  }
  return { variant, audio };
}

/** Ren: anslått størrelse per time for en variant (BANDWIDTH, eller AVERAGE-BANDWIDTH når den finnes). */
export const bytesPerHourOf = (bandwidth: number) => Math.round((bandwidth / 8) * 3600);

/**
 * En hovedspilleliste (master) med mange kvaliteter og lydspor gjøres om til én: den beste H.264-varianten opp til
 * ~6 Mbit/s med bilde (aldri en ren lydvariant), helst med lyden i samme spor, og ett lydspor (norsk/svensk/dansk
 * først) når lyden ligger for seg. ffmpeg i Jellyfin ser da nøyaktig ett bilde- og ett lydspor. Med hele listen kunne
 * Jellyfin koble feil spor og gi svart bilde (NRK). Er det ingen varianter, returneres teksten urørt (ren – testet).
 */
export function singleVariantPlaylist(text: string, maxBandwidth = 6_000_000, quality: RecQuality | null = null): string {
  const master = parseMasterPlaylist(text);
  if (!master.variants.length) return text;
  const pick = pickVariant(master, maxBandwidth, quality);
  if (!pick) return text;
  const media: string[] = [];
  if (pick.audio) media.push(pick.audio.line.replace(/DEFAULT=NO/, 'DEFAULT=YES').replace(/AUTOSELECT=NO/, 'AUTOSELECT=YES'));
  // Undertekst-/CC-grupper tas ikke med – da skal ikke varianten vise til dem heller
  let inf = pick.variant.inf.replace(/,SUBTITLES="[^"]*"/, '').replace(/,CLOSED-CAPTIONS="[^"]*"/, '');
  // Lyden ligger i varianten (eller gruppen har ingen egen URI): ingen AUDIO-gruppe å vise til
  if (!pick.audio) inf = inf.replace(/,AUDIO="[^"]*"/, '');
  return [...(master.head.length ? master.head : ['#EXTM3U']), ...media, inf, pick.variant.uri, ''].join('\n');
}
