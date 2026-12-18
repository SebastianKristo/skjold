// Mac-vinduet kan få fokus uten at dokumentet har vært skjult.
// Mobilappene har i tillegg egne hendelser fra Capacitor.
export function lyttTilSynk(vindu, dokument, frem, bort) {
  const synlig = () => dokument.visibilityState === 'hidden' ? bort() : frem();
  const lyttere = [
    [vindu, 'focus', frem], [vindu, 'online', frem], [vindu, 'pageshow', frem],
    [vindu, 'blur', bort], [vindu, 'pagehide', bort],
    [dokument, 'visibilitychange', synlig]
  ];
  for (const [mål, navn, f] of lyttere) mål.addEventListener(navn, f);
  return () => { for (const [mål, navn, f] of lyttere) mål.removeEventListener(navn, f); };
}

export async function synkKall(hent, url, valg, frist = 20000) {
  const styring = new AbortController();
  const timer = setTimeout(() => styring.abort(), frist);
  try {
    const svar = await hent(url, { ...valg, cache: 'no-store', signal: styring.signal });
    // Fristen gjelder også når bare svarhodet har kommet.
    if (!svar.ok && svar.status !== 409) return svar;
    const innhold = await svar.json();
    return { status: svar.status, ok: svar.ok, json: async () => innhold };
  } finally { clearTimeout(timer); }
}

export const GRENSE = 78;
export function trekk(start, punkt, topp) {
  const dy = punkt.clientY - start.y, dx = Math.abs(punkt.clientX - start.x);
  if (topp > 0 || dy < -5 || (dx > 8 && dx > dy)) return null;
  return Math.max(0, Math.min(110, dy));
}

// Innholdet følger fingeren med økende motstand etter terskelen.
export function draVisning(dy, venter = false) {
  const framdrift = Math.min(1, Math.max(0, (dy - 5) / (GRENSE - 5)));
  return {
    høyde: venter ? 52 : Math.round(62 * framdrift + Math.max(0, dy - GRENSE) * .35),
    streker: venter ? 8 : Math.ceil(8 * framdrift),
    klar: dy >= GRENSE
  };
}
