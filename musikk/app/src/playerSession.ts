import type { Track } from './types';

// Køen og plassen i sangen, lagret på enheten, så en ny sideinnlasting (eller en app som er lukket) kan
// «fortsette der du slapp» i stedet for å vise en tom spiller. Bare rene funksjoner her (testes i test/).

export interface SavedPlayer {
  v: 1;
  queue: Track[];
  index: number;
  positionSec: number;
  context: string | null;
  /** Serveren og brukeren køen hører til (en annen innlogging skal ikke få forrige brukers kø). */
  server: string;
  user: number | null;
  at: number;
}

/** Så mange sanger huskes rundt den som spilles (lange køer blir ellers store å lagre hvert 5. sekund). */
export const MAX_SAVED = 300;
/** Eldre enn dette tilbys ikke lenger. */
export const MAX_AGE_MS = 30 * 86_400_000;

/** Lag det som lagres. Gir null når ingenting spilles. */
export function snapshot(
  s: { queue: Track[]; index: number; positionSec: number; context: string | null },
  who: { server: string; user: number | null },
  now = Date.now(),
): SavedPlayer | null {
  const { queue, index } = s;
  if (!queue.length || index < 0 || index >= queue.length) return null;
  let start = 0;
  if (queue.length > MAX_SAVED) start = Math.max(0, Math.min(index - 50, queue.length - MAX_SAVED));
  const q = queue.slice(start, start + MAX_SAVED);
  return {
    v: 1,
    queue: q,
    index: index - start,
    positionSec: Number.isFinite(s.positionSec) ? Math.max(0, Math.floor(s.positionSec)) : 0,
    context: s.context,
    server: who.server,
    user: who.user,
    at: now,
  };
}

/** Les det lagrede. Gir null når det mangler, er ødelagt, for gammelt eller hører til en annen innlogging. */
export function parseSaved(raw: string | null | undefined, who: { server: string; user: number | null }, now = Date.now()): SavedPlayer | null {
  if (!raw) return null;
  let s: SavedPlayer;
  try {
    s = JSON.parse(raw) as SavedPlayer;
  } catch {
    return null;
  }
  if (!s || s.v !== 1 || !Array.isArray(s.queue) || !s.queue.length) return null;
  if (!Number.isInteger(s.index) || s.index < 0 || s.index >= s.queue.length) return null;
  if (!s.queue.every((t) => t && typeof t.id === 'string' && typeof t.title === 'string')) return null;
  if (typeof s.at !== 'number' || now - s.at > MAX_AGE_MS) return null;
  if (s.server !== who.server || (s.user ?? null) !== (who.user ?? null)) return null;
  return { ...s, positionSec: Number.isFinite(s.positionSec) && s.positionSec > 0 ? s.positionSec : 0 };
}

/**
 * Køen klar til å spilles igjen. Podkaster og lydbøker har egen «fortsett» fra serveren (resumeSec); den tas bort,
 * så det ikke hoppes to ganger. Plassen vi lagret er nyere uansett. Nær slutten av sangen startes den fra begynnelsen.
 */
export function resumeQueue(s: SavedPlayer): { queue: Track[]; index: number; startAt: number } {
  const queue = s.queue.map((t) => ({
    ...t,
    ...(t.podcast ? { podcast: { ...t.podcast, resumeSec: undefined } } : {}),
    ...(t.book ? { book: { ...t.book, resumeSec: undefined } } : {}),
  }));
  const t = queue[s.index]!;
  const dur = (t.durationMs ?? 0) / 1000;
  const startAt = dur && s.positionSec > dur - 5 ? 0 : s.positionSec;
  return { queue, index: s.index, startAt };
}

/** Forsinkelsene (ms) mellom forsøkene på å få strømmen tilbake etter en nettverks- eller serverfeil. */
export const RECOVER_DELAYS = [1000, 2000, 4000, 8000, 15_000, 30_000, 30_000, 60_000, 60_000];
