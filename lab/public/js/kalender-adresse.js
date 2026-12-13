// Kalender har én adresse: Skjold Kalender på /kalender/ (egen side med appvelger og profil, tilbake og bokmerker virker).
// Alle innganger i Skjoldlab (menyen, Oversikt-kortene, Brief, Glimt, varsler, rask time, «Hva er nytt» …) bruker #/kalender…;
// app.js sender dem videre hit med samme understi (#/kalender/dag/2026-12-24, #/kalender/bursdager …).
// Unntak: den som har valgt «Med toppmeny» i Innstillinger → Kalendere (hl_kal_full = '0'), får Kalender inne i Skjoldlab som før.
export const KAL_WEB = '/kalender/';
const SUB = /^#\/kalender(?=$|[/?])/;

/** Er dette en adresse som hører til Kalender (#/kalender, #/kalender/dag/…, #/kalender/bursdager …)? */
export const erKalenderHash = (hash) => SUB.test(String(hash ?? ''));
/** Skal Kalender åpnes på den dedikerte siden herfra? Ikke inne i Kalender selv (Mac-appen eller /kalender/) eller med «Med toppmeny». */
export function tilDedikert(doc = document, ls = globalThis.localStorage) {
  if (doc.documentElement.dataset.kalApp) return false;
  try { if (ls?.getItem('hl_kal_full') === '0') return false; } catch { /* privat modus */ }
  return true;
}
/** Adressen på den dedikerte siden for en Kalender-adresse i Skjoldlab. */
export const dedikertUrl = (hash) => `${KAL_WEB}${erKalenderHash(hash) ? hash : '#/kalender'}`;
