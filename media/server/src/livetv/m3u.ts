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
