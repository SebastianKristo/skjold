// Brukerens innstillinger (`/api/me`, `PATCH /api/me/preferences`, docs/API.md «Preferences»). Alle klientene leser
// de samme nøklene, så modellen er flat og enkel: tekst med faste verdier og vanlige tall.
//
// «Hopp over» (skipIntro / skipRecap / skipCredits / skipCommercials): 'ask' viser en knapp, 'auto' hopper over uten å
// spørre (med «Angre» en kort stund), 'off' viser ingenting. Den gamle bryteren `autoSkipIntro` (intro og sammendrag)
// flyttes over: en lagret `autoSkipIntro: true` uten de nye nøklene leses som skipIntro = skipRecap = 'auto'. Den sendes
// fortsatt ut (avledet av skipIntro) og godtas i PATCH, så eldre apper virker som før.
import { badRequest } from './util/misc.js';

export type SkipMode = 'ask' | 'auto' | 'off';
export const SKIP_MODES: readonly SkipMode[] = ['ask', 'auto', 'off'];
/** «Er du fortsatt der?»: episoder på rad uten at noen rører noe før spilleren spør (0 = av). */
export const STILL_WATCHING_CHOICES = [0, 2, 3, 4, 5] as const;
/** «Spol tilbake når du fortsetter»: sekunder (0 = av). */
export const RESUME_REWIND_CHOICES = [0, 5, 10, 15, 30] as const;

/** Fargetemaene brukeren kan velge (Innstillinger › Skjold Web › Generelt). `gull` = Skjold-gull, standard. */
export const ACCENT_THEMES = ['gull', 'havbla', 'nordlys', 'solnedgang', 'fiolett', 'rose', 'grafitt'] as const;
export type AccentTheme = (typeof ACCENT_THEMES)[number];
const isAccent = (v: unknown): v is AccentTheme => typeof v === 'string' && (ACCENT_THEMES as readonly string[]).includes(v);

/** Sjekker fargetemaet i en PATCH; kaster 400 med norsk melding for ukjente verdier (brukes også av patchPreferences). */
export function validatePreferences(patch: Record<string, unknown>) {
  if ('favoriteChannels' in patch && (!Array.isArray(patch.favoriteChannels) || patch.favoriteChannels.length > 256 ||
    patch.favoriteChannels.some(x => typeof x !== 'string' || !x.trim() || x.length > 256))) {
    throw badRequest('Velg inntil 256 favorittkanaler');
  }
  if ('smartLists' in patch && (!Array.isArray(patch.smartLists) || patch.smartLists.length > 32 ||
    patch.smartLists.some(x => typeof x !== 'string' || !x.trim() || x.length > 180))) {
    throw badRequest('Velg inntil 32 søk med maks 180 tegn hver');
  }
  if ('preferSDH' in patch && typeof patch.preferSDH !== 'boolean') throw badRequest('Ugyldig valg for SDH');
  if ('subtitleFallbacks' in patch) {
    const list = patch.subtitleFallbacks;
    if (!Array.isArray(list) || list.length > 3 || new Set(list).size !== list.length || list.some(x => typeof x !== 'string' || !/^[a-z]{3}$/.test(x)))
      throw badRequest('Velg inntil tre ulike reservespråk');
  }
  if ('accentTheme' in patch && !isAccent(patch.accentTheme)) {
    throw badRequest(`Ukjent fargetema – velg ett av: ${ACCENT_THEMES.join(', ')}`);
  }
}

export interface Preferences {
  favoriteChannels?: string[];
  smartLists?: string[];
  preferSDH?: boolean;
  subtitleFallbacks?: string[];
  subtitleLanguage: string | null;
  subtitleMode: 'off' | 'auto' | 'always' | 'forcedOnly';
  audioLanguage: string | null;
  qualityWifi: string;
  qualityCellular: string;
  /** @deprecated speiler `skipIntro === 'auto'` for eldre klienter (godtas fortsatt i PATCH) */
  autoSkipIntro: boolean;
  autoPlayNext: boolean;
  metadataLanguage: string;
  skipIntro: SkipMode;
  skipRecap: SkipMode;
  skipCredits: SkipMode;
  skipCommercials: SkipMode;
  stillWatchingAfter: number;
  resumeRewind: number;
  /** Aksentfargen i klientene (docs/API.md «Fargetema»). */
  accentTheme: AccentTheme;
  /** Bibliotek-id-er som er tatt ut av sidepanelet (vises under «Mer»). */
  sidebarHidden: string[];
  /** Rekkefølgen på bibliotekene i sidepanelet (id-er; bibliotek som mangler kommer sist i serverens rekkefølge). */
  sidebarOrder: string[];
  /** «Slett etter sett»: standardvalget for nye nedlastinger (docs/API.md › Offline downloads). */
  downloadsDeleteWatched: boolean;
}

export const defaultPreferences: Preferences = {
  favoriteChannels: [],
  smartLists: [],
  preferSDH: false,
  subtitleFallbacks: [],
  subtitleLanguage: 'nor',
  subtitleMode: 'auto',
  audioLanguage: null,
  qualityWifi: 'original',
  qualityCellular: '720p-3',
  autoSkipIntro: false,
  autoPlayNext: true,
  metadataLanguage: 'nb-NO',
  skipIntro: 'ask',
  skipRecap: 'ask',
  skipCredits: 'ask',
  skipCommercials: 'ask',
  stillWatchingAfter: 3,
  resumeRewind: 5,
  accentTheme: 'gull',
  sidebarHidden: [],
  sidebarOrder: [],
  downloadsDeleteWatched: false,
};

/** Liste med bibliotek-id-er: strenger på 1–200 tegn, høyst 200, uten duplikater. */
const isIdList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= 200 && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 200) && new Set(v).size === v.length;

const SKIP_KEYS = ['skipIntro', 'skipRecap', 'skipCredits', 'skipCommercials'] as const;
const isSkipMode = (v: unknown): v is SkipMode => typeof v === 'string' && (SKIP_MODES as readonly string[]).includes(v);
const isChoice = (v: unknown, list: readonly number[]): v is number => typeof v === 'number' && list.includes(v);

/**
 * Lagret JSON → komplette innstillinger: standardverdier for nøkler som mangler, den gamle `autoSkipIntro` flyttet over,
 * ugyldige lagrede verdier for de nye nøklene erstattet med standarden. Ren funksjon (ingen database).
 */
export function readPreferences(stored: Record<string, unknown> | null | undefined): Preferences {
  const raw = stored && typeof stored === 'object' ? stored : {};
  const p = { ...defaultPreferences, ...raw } as Preferences;
  p.preferSDH = raw.preferSDH === true;
  p.subtitleFallbacks = Array.isArray(raw.subtitleFallbacks)
    ? raw.subtitleFallbacks.filter(x => typeof x === 'string' && /^[a-z]{3}$/.test(x)).slice(0, 3) : [];
  const legacyAuto = raw.autoSkipIntro === true;
  p.skipIntro = isSkipMode(raw.skipIntro) ? raw.skipIntro : legacyAuto ? 'auto' : defaultPreferences.skipIntro;
  p.skipRecap = isSkipMode(raw.skipRecap) ? raw.skipRecap : legacyAuto ? 'auto' : defaultPreferences.skipRecap;
  p.skipCredits = isSkipMode(raw.skipCredits) ? raw.skipCredits : defaultPreferences.skipCredits;
  p.skipCommercials = isSkipMode(raw.skipCommercials) ? raw.skipCommercials : defaultPreferences.skipCommercials;
  p.stillWatchingAfter = isChoice(raw.stillWatchingAfter, STILL_WATCHING_CHOICES) ? raw.stillWatchingAfter : defaultPreferences.stillWatchingAfter;
  p.resumeRewind = isChoice(raw.resumeRewind, RESUME_REWIND_CHOICES) ? raw.resumeRewind : defaultPreferences.resumeRewind;
  p.accentTheme = isAccent(raw.accentTheme) ? raw.accentTheme : defaultPreferences.accentTheme;
  p.sidebarHidden = isIdList(raw.sidebarHidden) ? raw.sidebarHidden : [];
  p.sidebarOrder = isIdList(raw.sidebarOrder) ? raw.sidebarOrder : [];
  p.downloadsDeleteWatched = raw.downloadsDeleteWatched === true;
  p.autoSkipIntro = p.skipIntro === 'auto';
  return p;
}

/**
 * Legger en PATCH-kropp oppå de lagrede innstillingene og gir tilbake det som skal lagres. Ukjente nøkler ignoreres (som
 * før); de nye nøklene sjekkes (400 med norsk melding). `autoSkipIntro` fra en eldre klient setter intro og sammendrag:
 * true → 'auto', false → 'ask' (en 'off' blir stående).
 */
export function patchPreferences(stored: Record<string, unknown> | null | undefined, body: Record<string, unknown> | null | undefined): Preferences {
  const next: Record<string, unknown> = { ...readPreferences(stored) };
  const b = body && typeof body === 'object' ? body : {};
  validatePreferences(b);
  for (const [k, v] of Object.entries(b)) if (k in defaultPreferences && k !== 'autoSkipIntro') next[k] = v;
  for (const k of SKIP_KEYS) {
    if (k in b && !isSkipMode(b[k])) throw badRequest(`Ugyldig verdi for ${k} – bruk «ask», «auto» eller «off»`);
  }
  if ('stillWatchingAfter' in b && !isChoice(b.stillWatchingAfter, STILL_WATCHING_CHOICES))
    throw badRequest(`Ugyldig verdi for stillWatchingAfter – bruk ${STILL_WATCHING_CHOICES.join(', ')}`);
  if ('resumeRewind' in b && !isChoice(b.resumeRewind, RESUME_REWIND_CHOICES))
    throw badRequest(`Ugyldig verdi for resumeRewind – bruk ${RESUME_REWIND_CHOICES.join(', ')}`);
  for (const k of ['sidebarHidden', 'sidebarOrder'] as const) {
    if (k in b && !isIdList(b[k])) throw badRequest(`Ugyldig verdi for ${k} – bruk en liste med bibliotek-id-er`);
  }
  if ('downloadsDeleteWatched' in b && typeof b.downloadsDeleteWatched !== 'boolean') {
    throw badRequest('downloadsDeleteWatched må være true eller false');
  }
  if ('autoSkipIntro' in b) {
    if (typeof b.autoSkipIntro !== 'boolean') throw badRequest('autoSkipIntro må være true eller false');
    for (const k of ['skipIntro', 'skipRecap'] as const) {
      if (k in b) continue; // den nye nøkkelen vinner når begge sendes
      if (b.autoSkipIntro) next[k] = 'auto';
      else if (next[k] === 'auto') next[k] = 'ask';
    }
  }
  return readPreferences(next);
}
