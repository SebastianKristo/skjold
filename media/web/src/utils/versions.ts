// «Versjon» (flere utgaver av samme tittel): valget huskes per tittel i denne nettleseren og sendes som
// mediaSourceId når avspillingen starter (docs/API.md «Flere utgaver»).
import type { MediaSource } from '../api/types';
import { readLocal, writeLocal } from './storage';
import { channelLabel, formatBytes } from './format';

const KEY = 'skjold.versions';
const MAX = 400;

type Store = Record<string, string>;

export function rememberedVersion(itemId: string): string | undefined {
  return readLocal<Store>(KEY, {})[itemId];
}

/** Husk valget; `null` glemmer det (tilbake til standard). De eldste glemmes når listen blir lang. */
export function rememberVersion(itemId: string, sourceId: string | null) {
  const s = readLocal<Store>(KEY, {});
  delete s[itemId];
  if (sourceId) s[itemId] = sourceId;
  const keys = Object.keys(s);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) delete s[k];
  writeLocal(KEY, s);
}

/** Den valgte kilden hvis den finnes ennå, ellers den første. */
export function pickSource(sources: MediaSource[], wanted: string | undefined | null): MediaSource | undefined {
  return (wanted && sources.find((s) => s.id === wanted)) || sources[0];
}

/** Gyldig mediaSourceId for avspilling, eller undefined (serveren velger). */
export function versionFor(itemId: string, sources: MediaSource[] | undefined): string | undefined {
  const v = rememberedVersion(itemId);
  return v && sources?.some((s) => s.id === v) ? v : undefined;
}

function resolution(v: MediaSource['video']): string | null {
  if (!v) return null;
  const h = Math.max(v.height, Math.round((v.width * 9) / 16));
  return v.width >= 3200 || h >= 2000 ? '4K' : h >= 1400 ? '1440p' : h >= 1000 ? '1080p' : h >= 700 ? '720p' : h >= 560 ? '576p' : `${v.height}p`;
}

/** «Director's Cut» / «4K HDR» – navnet serveren ga, ellers oppløsningen. */
export function versionName(s: MediaSource, i = 0): string {
  return s.name || resolution(s.video) || `Versjon ${i + 1}`;
}

/** «4K · Dolby Vision · TrueHD 7.1 · 58 GB» */
export function versionSummary(s: MediaSource): string {
  const v = s.video;
  const a = s.audioTracks.find((t) => t.default) ?? s.audioTracks[0];
  const hdr = v && v.hdr !== 'SDR' ? (v.hdr === 'DV' ? 'Dolby Vision' : v.hdr === 'HDR10' ? 'HDR' : v.hdr) : null;
  const audio = a ? `${a.codec.toUpperCase()} ${channelLabel(a.channels)}${/atmos/i.test(a.title ?? '') ? ' Atmos' : ''}` : null;
  return [resolution(v), hdr, audio, s.size ? formatBytes(s.size) : null].filter(Boolean).join(' · ');
}
