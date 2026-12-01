// Avspillingsvalg i spilleren: «Hopp over» (intro, sammendrag, rulletekst, reklame), «Er du fortsatt der?» og «Spol
// tilbake når du fortsetter». Små rene funksjoner, så logikken er lett å lese og lett å gjøre likt i appene.
// Nøklene og verdiene står i docs/API.md («Preferences»); serveren sjekker dem i server/src/preferences.ts.
import type { MediaSegment, Preferences, SkipMode } from '../api/types';

export interface ComfortPrefs {
  skipIntro: SkipMode;
  skipRecap: SkipMode;
  skipCredits: SkipMode;
  skipCommercials: SkipMode;
  stillWatchingAfter: number;
  resumeRewind: number;
}

const MODES: readonly SkipMode[] = ['ask', 'auto', 'off'];
const mode = (v: unknown, fallback: SkipMode): SkipMode => (MODES.includes(v as SkipMode) ? (v as SkipMode) : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : fallback);

/** Innstillingene med standardverdier – også mot en eldre server som bare kjenner `autoSkipIntro`. */
export function comfortPrefs(p: Partial<Preferences> | null | undefined): ComfortPrefs {
  const legacy: SkipMode = p?.autoSkipIntro ? 'auto' : 'ask';
  return {
    skipIntro: mode(p?.skipIntro, legacy),
    skipRecap: mode(p?.skipRecap, legacy),
    skipCredits: mode(p?.skipCredits, 'ask'),
    skipCommercials: mode(p?.skipCommercials, 'ask'),
    stillWatchingAfter: num(p?.stillWatchingAfter, 3),
    resumeRewind: num(p?.resumeRewind, 5),
  };
}

/** Valget som gjelder for en segmenttype (forhåndsvisning hoppes aldri over). */
export function skipModeFor(type: MediaSegment['type'], c: ComfortPrefs): SkipMode {
  switch (type) {
    case 'intro':
      return c.skipIntro;
    case 'recap':
      return c.skipRecap;
    case 'credits':
      return c.skipCredits;
    case 'commercial':
      return c.skipCommercials;
    default:
      return 'off';
  }
}

/** Ord til knappen og «Hoppet over …» (rulletekst håndteres for seg, se PlayerPage). */
export const SKIP_WORD: Partial<Record<MediaSegment['type'], string>> = { intro: 'intro', recap: 'sammendrag', credits: 'rulletekst', commercial: 'reklame' };

/**
 * Intro, sammendrag eller reklamepause som spilles nå og ikke er slått av. Rulletekst er ikke med: den går til
 * neste episode eller til slutten (se PlayerPage). Det siste halve sekundet teller ikke, så vi ikke hopper til samme sted.
 */
export function activeSkipSegment(segments: MediaSegment[], time: number, c: ComfortPrefs): MediaSegment | null {
  return (
    segments.find(
      (s) => (s.type === 'intro' || s.type === 'recap' || s.type === 'commercial') && skipModeFor(s.type, c) !== 'off' && time >= s.start && time < s.end - 0.5,
    ) ?? null
  );
}

/** Rulletekst som er nådd (fra start til slutten av filen – det kan komme en scene etter rulleteksten). */
export function creditsSegment(segments: MediaSegment[]): MediaSegment | null {
  return segments.find((s) => s.type === 'credits' && s.end > s.start) ?? null;
}

/** Rulleteksten går helt til slutten (ingen scene etter): å hoppe over den betyr at tittelen er ferdig. */
export const creditsRunToEnd = (credits: MediaSegment, duration: number) => duration <= 0 || credits.end >= duration - 2;

/**
 * Startposisjon. Fortsetter vi fra en lagret posisjon (ingen `?t=`, eller `?t=` lik den lagrede – «Fortsett fra …» i
 * dialogen), starter vi `rewind` sekunder før. En egen `?t=` (undertekstredigering, «Se sammen») brukes som den er.
 * Spilleren lar serveren regne dette ut (`resume`, server/src/playback/resume.ts – samme regler), så den kan be om
 * avspilling uten å vente på elementet. Funksjonen står her som fasit for appene.
 */
export function resumeStart(o: { t: number | null; saved: number; played: boolean; rewind: number; party: boolean }): number {
  const saved = !o.played && o.saved > 30 ? o.saved : 0;
  if (o.t != null) {
    const t = Math.max(0, o.t);
    if (o.party || !saved || Math.abs(t - saved) > 2) return t;
    return Math.max(0, t - o.rewind);
  }
  return saved ? Math.max(0, saved - o.rewind) : 0;
}

/** Pause lenger enn dette → spol `resumeRewind` tilbake når avspillingen fortsetter. */
export const LONG_PAUSE_MS = 10 * 60 * 1000;

/** Hvor vi skal fortsette etter en pause, eller null når vi ikke skal spole (kort pause eller valget er av). */
export function rewindAfterPause(current: number, pausedMs: number, rewind: number): number | null {
  if (rewind <= 0 || pausedMs < LONG_PAUSE_MS) return null;
  return Math.max(0, current - rewind);
}

// «Er du fortsatt der?»: antall episoder som har startet av seg selv på rad, uten tastetrykk, klikk eller berøring.
// Lever utenfor spilleren, fordi spilleren lages på nytt for hver episode.
let autoChain = 0;
/** Brukeren gjorde noe (tast, klikk, berøring): telleren starter på nytt. */
export function noteUserInput() {
  autoChain = 0;
}
/** En episode startet av seg selv. */
export function noteAutoAdvance() {
  autoChain++;
}
/** Skal vi spørre før neste episode? `after` = stillWatchingAfter (0 = av). */
export function stillWatchingDue(after: number, chain = autoChain): boolean {
  return after > 0 && chain >= after;
}
