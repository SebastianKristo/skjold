import type { Track } from './types';

export function kanSynge(t: Track | undefined, demo: boolean, fjern: boolean) {
  return !!t && !demo && !fjern && !t.radio && !t.podcast && !t.book &&
    // YouTube-sanger har serverens adresse med seg. Andre med egen adresse kjenner ikke karaokedelen.
    (/^youtube:[\w-]{11}$/.test(t.id) || (!t.url && !!t.sourceId && !t.id.startsWith('youtube:') && t.id.startsWith(t.sourceId + ':')));
}

export function vokalnivå(verdi: number) {
  return Number.isFinite(verdi) ? Math.max(0, Math.min(100, Math.round(verdi * 100))) : 100;
}

// Øverst er originalen. Nederst er maksimal demping.
export function vokalFraY(y: number, høyde: number) {
  return høyde > 0 ? vokalnivå(1 - y / høyde) : 100;
}

// Den lyse foten holder mikrofonen synlig også ved full demping.
export const spakFot = 32;
export const spakHøyde = 92;
export function spakNivå(y: number) {
  return vokalFraY(y, spakHøyde - spakFot);
}
