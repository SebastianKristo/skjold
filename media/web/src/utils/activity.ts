// Små hendelser mellom delene av web som ikke deler tilstand:
//  - «skann startet» (sidepanelets «⋮», Admin › Biblioteker) → aktivitetsringen henter /api/tasks med en gang og
//    spør oftere mens skanningen går,
//  - «biblioteket er endret» (en skanning fant noe nytt) → Hjem og biblioteksiden lastes på nytt (ShellData).
const POKE = 'skjold:aktivitet';
const CHANGED = 'skjold:bibliotek-endret';

export function pokeActivity() {
  window.dispatchEvent(new Event(POKE));
}

export function onActivityPoke(fn: () => void): () => void {
  window.addEventListener(POKE, fn);
  return () => window.removeEventListener(POKE, fn);
}

export function announceLibraryChanged() {
  window.dispatchEvent(new Event(CHANGED));
}

export function onLibraryChanged(fn: () => void): () => void {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}
