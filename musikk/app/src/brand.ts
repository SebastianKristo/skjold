// Appen heter Skjold Musikk (norsk) / Skjold Music (andre språk).
const locale = (() => {
  try { return Intl.DateTimeFormat().resolvedOptions().locale ?? 'nb'; } catch { return 'nb'; }
})();
const norsk = /^(nb|nn|no)\b/i.test(locale);

/** Ordet ved siden av skjoldet: «Musikk» eller «Music». */
export const BRAND_WORD = norsk ? 'Musikk' : 'Music';
export const APP_NAME = `Skjold ${BRAND_WORD}`;
