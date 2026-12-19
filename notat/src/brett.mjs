// Skjermens kortside er stabil når tastaturet åpnes. Bruk fysisk brett
// eller hengselsensor når det er tilgjengelig. Skjermformen er reserve
// for telefoner som ikke rapporterer noen av delene.
export function androidOppsett({ bredde, høyde, vindu, signal, valg }) {
  const kort = Math.min(bredde, høyde), lang = Math.max(bredde, høyde);
  const telefon = kort < 600 || vindu < 600;
  if (telefon) return 'telefon';
  if (valg === 'av') return 'nettbrett';
  if (valg === 'på' || signal?.brett) return 'brett';
  if (signal?.hengsel) return signal.kortside >= 600 ? 'brett' : 'telefon';
  return kort <= 960 && kort / lang >= 0.77 ? 'brett' : 'nettbrett';
}

export const STANDARD_ANDEL = 0.4;

export function deling(bredde, andel = STANDARD_ANDEL) {
  const min = Math.min(196, Math.max(150, bredde - 260));
  const maks = Math.max(min, bredde - 260);
  return { min, maks, px: Math.round(Math.max(min, Math.min(maks, bredde * andel))) };
}

// En litt større avstand for å slippe hindrer gjentatte dunk når fingeren skjelver.
export function draSkille(bredde, x, iHakk) {
  const standard = deling(bredde).px;
  const hakk = Math.abs(x - standard) <= (iHakk ? 16 : 10);
  const px = hakk ? standard : deling(bredde, x / bredde).px;
  return { px, hakk, andel: hakk ? STANDARD_ANDEL : px / bredde };
}

// En rad i en database er også en side. Indekser begge slags forbindelser
// én gang, slik at utvidede grener ikke søker gjennom alle sidene på nytt.
export function sidetre(pages, sortering) {
  const barn = new Map(), arkiv = [], aktive = new Set();
  for (const [id, p] of Object.entries(pages)) {
    if (!p || p.trashed) continue;
    if (p.arkivert) { arkiv.push(id); continue; }
    const forelder = p.rowOf || p.parent || null;
    if (!barn.has(forelder)) barn.set(forelder, []);
    barn.get(forelder).push(id);
  }
  for (const [id, liste] of barn) {
    if (pages[id]?.db) liste.sort((a,b) => (pages[a].order ?? pages[a].created ?? 0) - (pages[b].order ?? pages[b].created ?? 0));
    else if (sortering === 'alpha') liste.sort((a,b) => (pages[a].title || '').localeCompare(pages[b].title || '', 'nb'));
    else if (sortering === 'edited') liste.sort((a,b) => (pages[b].t || 0) - (pages[a].t || 0));
  }
  const kø = [...(barn.get(null) || [])];
  for (const id of kø) {
    if (aktive.has(id)) continue;
    aktive.add(id);
    for (const barnId of barn.get(id) || []) kø.push(barnId);
  }
  return { barn, arkiv, aktive };
}
