/**
 * Nedlasting for reise («fly eller hytte», docs/API.md › Offline downloads): fire enkle kvalitetsvalg, anslått plass og
 * «slett etter sett». Felles for innebygd modus (downloads.ts) og Jellyfin-modus (engine/jellyfin/downloads.ts).
 *
 * «Slett etter sett»: jobber med `delete_watched = 1` slettes på serveren når brukeren har sett ferdig tittelen
 * (watchEvents: «played», eller «stop» når tittelen er markert som sett). Appene sletter sin lokale kopi selv.
 */
import { qualityById, QUALITIES } from './playback/profiles.js';
import { onWatchChange } from './watchEvents.js';
import { HttpError } from './util/misc.js';

export type TravelPresetId = 'original' | 'high' | 'medium' | 'small';

export interface TravelPreset {
  id: TravelPresetId;
  label: string;
  /** Kort forklaring under valget */
  hint: string;
  /** QualityId som faktisk brukes */
  quality: string;
}

/** Original = filen som den er. Resten konverteres (H.264/AAC i MP4). */
export const TRAVEL_PRESETS: readonly TravelPreset[] = [
  { id: 'original', label: 'Original', hint: 'Ingen konvertering. Best bilde, mest plass.', quality: 'original' },
  { id: 'high', label: 'Høy (1080p)', hint: 'Skarpt på store skjermer. Rundt 3,7 GB per time.', quality: '1080p-8' },
  { id: 'medium', label: 'Middels (720p)', hint: 'Godt på nettbrett og laptop. Rundt 1,4 GB per time.', quality: '720p-3' },
  { id: 'small', label: 'Liten (480p)', hint: 'Mange timer på lite plass. Rundt 0,5 GB per time.', quality: '480p-1' },
];

/**
 * `quality` i POST /api/downloads: et reisevalg (`original`/`high`/`medium`/`small`) eller en QualityId. Tomt → `fallback`.
 * Ukjente verdier gir 400 (før falt de stille tilbake til Original).
 */
export function resolveQuality(raw: unknown, fallback: string): string {
  if (raw == null || raw === '') return qualityById(fallback).id;
  const preset = TRAVEL_PRESETS.find((p) => p.id === raw);
  if (preset) return preset.quality;
  if (typeof raw === 'string' && QUALITIES.some((q) => q.id === raw)) return raw;
  throw new HttpError(400, `Ukjent kvalitet – bruk ${TRAVEL_PRESETS.map((p) => p.id).join(', ')} eller en kvalitet fra /api/qualities`);
}

/** Reisevalget en QualityId hører til (for visning), eller null. */
export const presetFor = (quality: string): TravelPresetId | null => TRAVEL_PRESETS.find((p) => p.quality === quality)?.id ?? null;

/**
 * Anslått filstørrelse i byte: Original = kildefilen; ellers (video + lyd) × lengde, men aldri større enn kilden
 * (en liten kilde blir ikke større av å konverteres). Null når vi ikke vet noe.
 */
export function estimateBytes(qualityId: string, source: { size: number | null; duration: number | null }): number | null {
  const q = qualityById(qualityId);
  const size = source.size && source.size > 0 ? source.size : null;
  if (q.id === 'original' || !q.videoBitrate) return size;
  if (!source.duration || source.duration <= 0) return size;
  const bytes = Math.round(((q.videoBitrate + (q.audioBitrate ?? 128)) * 1000 * source.duration) / 8);
  return size ? Math.min(size, bytes) : bytes;
}

/** `deleteWatched` i en POST/PATCH: boolsk, ellers 400. Mangler den → `fallback`. */
export function readDeleteWatched(raw: unknown, fallback: boolean): boolean {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== 'boolean') throw new HttpError(400, 'deleteWatched må være true eller false');
  return raw;
}

// ---------------------------------------------------------------- «slett etter sett»

type Cleaner = {
  /** Har brukeren jobber for tittelen som skal slettes når den er sett? (billig – sjekkes før noe annet) */
  pending: (userId: string, itemId: string) => boolean;
  /** Er tittelen sett nå? (kun for «stop») */
  isPlayed: (userId: string, itemId: string) => Promise<boolean>;
  /** Sletter jobbene; gir antallet tilbake */
  remove: (userId: string, itemId: string) => number;
};

const cleaners = new Set<Cleaner>();
let listening = false;

/** Kalles av downloads.ts og engine/jellyfin/downloads.ts. */
export function registerWatchedCleaner(c: Cleaner) {
  cleaners.add(c);
  if (listening) return;
  listening = true;
  onWatchChange((userId, itemId, reason) => {
    if (reason !== 'played' && reason !== 'stop') return;
    void runCleaners(userId, itemId, reason === 'played');
  });
}

/** Eksportert for testene. */
export async function runCleaners(userId: string, itemId: string, played: boolean): Promise<number> {
  let n = 0;
  for (const c of cleaners) {
    try {
      if (!c.pending(userId, itemId)) continue;
      if (!played && !(await c.isPlayed(userId, itemId))) continue;
      n += c.remove(userId, itemId);
    } catch {
      /* en feil her skal aldri stoppe avspillingen */
    }
  }
  return n;
}
