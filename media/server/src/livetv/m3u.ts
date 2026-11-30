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

/**
 * En hovedspilleliste (master) med mange kvaliteter og lydspor gjøres om til én: den beste H.264-varianten opp til
 * ~6 Mbit/s og ett lydspor (norsk/svensk/dansk først). ffmpeg i Jellyfin ser da nøyaktig ett bilde- og ett lydspor.
 * Med hele listen kunne Jellyfin koble feil spor og gi svart bilde (NRK). Er det ingen varianter, returneres teksten urørt (ren – testet).
 */
export function singleVariantPlaylist(text: string, maxBandwidth = 6_000_000): string {
  const lines = text.split(/\r?\n/);
  type Variant = { inf: string; uri: string; a: Record<string, string> };
  const variants: Variant[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (!l.startsWith('#EXT-X-STREAM-INF:')) continue;
    let j = i + 1;
    while (j < lines.length && (!lines[j]!.trim() || lines[j]!.trim().startsWith('#'))) j++;
    if (j < lines.length) variants.push({ inf: l, uri: lines[j]!.trim(), a: attrsOf(l.slice('#EXT-X-STREAM-INF:'.length)) });
  }
  if (!variants.length) return text;
  const video = variants.filter((v) => v.a.RESOLUTION && (!v.a.CODECS || /avc1/i.test(v.a.CODECS)));
  const pool = video.length ? video : variants;
  const bw = (v: Variant) => Number(v.a['AVERAGE-BANDWIDTH'] || v.a.BANDWIDTH) || 0;
  const under = pool.filter((v) => bw(v) <= maxBandwidth).sort((x, y) => bw(y) - bw(x));
  const pick = under[0] ?? [...pool].sort((x, y) => bw(x) - bw(y))[0]!;

  const head = lines.filter((l) => /^#EXTM3U|^#EXT-X-VERSION|^#EXT-X-INDEPENDENT-SEGMENTS/.test(l.trim()));
  const media: string[] = [];
  const group = pick.a.AUDIO;
  if (group) {
    const audio = lines
      .map((l) => l.trim())
      .filter((l) => l.startsWith('#EXT-X-MEDIA:'))
      .map((l) => ({ l, a: attrsOf(l.slice('#EXT-X-MEDIA:'.length)) }))
      .filter((m) => m.a.TYPE === 'AUDIO' && m.a['GROUP-ID'] === group);
    const lang = (m: { a: Record<string, string> }) => /^(no|nb|nn|nor|sv|swe|da|dan)/i.test(m.a.LANGUAGE ?? '');
    const best = audio.find((m) => lang(m) && m.a.DEFAULT === 'YES') ?? audio.find(lang) ?? audio.find((m) => m.a.DEFAULT === 'YES') ?? audio[0];
    if (best) media.push(best.l.replace(/DEFAULT=NO/, 'DEFAULT=YES').replace(/AUTOSELECT=NO/, 'AUTOSELECT=YES'));
  }
  return [...(head.length ? head : ['#EXTM3U']), ...media, pick.inf, pick.uri, ''].join('\n');
}
