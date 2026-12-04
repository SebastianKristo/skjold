/**
 * «Noe nytt er lagt til i biblioteket» – en enkel teller klientene kan spørre etter (GET /api/libraries/changes).
 *
 * Telleren øker når en skanning er ferdig og fant nye filer (Jellyfin: engine/jellyfin/scanTracker.ts, innebygd:
 * library/scanner.ts), og når vakten i engine/jellyfin/newItemsWatch.ts ser at Jellyfin har fått noe nytt (eller mistet
 * noe) på egen hånd – sanntidsovervåking, Sonarr/Radarr, planlagte skanninger. Web spør hvert 15. sekund mens fanen
 * er synlig, Apple og Android hvert 30., og alle laster Hjem og biblioteksidene på nytt i stillhet når tallet endrer seg.
 * Tallet starter på klokkeslettet da serveren startet, så det aldri går baklengs etter en omstart.
 */
export interface LibraryChanges {
  /** Endres hver gang noe nytt er lagt til. Sammenlign bare for likhet. */
  version: number;
  /** Når noe nytt sist ble lagt til (ISO), null før første gang. */
  changedAt: string | null;
  /** Kort norsk tekst om det siste: «Serier: 3 nye (The Blacklist S11 E3 …)». */
  summary: string | null;
}

export const libraryChanges: LibraryChanges = { version: Date.now(), changedAt: null, summary: null };

type Listener = (c: LibraryChanges) => void;
const listeners = new Set<Listener>();

/** Kalles når biblioteket har fått nytt innhold. */
export function markLibraryChanged(summary: string | null = null) {
  libraryChanges.version = Math.max(Date.now(), libraryChanges.version + 1);
  libraryChanges.changedAt = new Date().toISOString();
  libraryChanges.summary = summary;
  for (const fn of listeners) {
    try {
      fn(libraryChanges);
    } catch {
      /* lyttere skal aldri stoppe en skanning */
    }
  }
}

export function onLibraryChanged(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
