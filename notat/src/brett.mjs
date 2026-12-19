// Skjermmål endres når telefonen brettes. Tastaturet endrer bare vinduet.
export function innerskjerm(w, h) {
  const kort = Math.min(w, h), lang = Math.max(w, h);
  return kort >= 600 && kort <= 960 && kort / lang >= 0.77;
}

export function deling(bredde, andel = 0.4) {
  const min = Math.min(196, Math.max(150, bredde - 260));
  const maks = Math.max(min, bredde - 260);
  return { min, maks, px: Math.round(Math.max(min, Math.min(maks, bredde * andel))) };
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
