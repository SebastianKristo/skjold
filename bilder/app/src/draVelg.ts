// «Dra for å velge» i rutenettet (som i Apple Bilder og Google Photos). Ren logikk uten React Native, så den kan testes.
// Hold inne et bilde og dra: alle bilder fra startbildet til bildet under fingeren velges (eller avvelges).

/** En rad med bilder i rutenettet: hvor den står, og bildene i den. */
export interface TreffRad {
  /** Toppen av raden i innholdet (inkludert dagsoverskriften). */
  y: number;
  /** Hele høyden, med overskrift. */
  h: number;
  /** Høyden på dagsoverskriften øverst i raden (0 uten). */
  topp: number;
  /** Dagene (eller delene) på raden: hvor de starter (x) og bildene i dem, fra venstre. */
  deler: { x: number; bredde?: number; ids: string[] }[];
}

/**
 * Bildet under fingeren. `x` er fra venstre kant av rutenettet, `y` er i innholdet (rulleposisjon + avstand fra
 * toppen av listen). Rader er sortert ovenfra. Mellom to dager, eller til høyre for siste bilde i en rad, velges
 * nærmeste bilde i raden. Over overskrifter og mellom rader gir den null (behold forrige treff).
 */
export function treffVed(rader: readonly TreffRad[], x: number, y: number, rute: number): string | null {
  let lo = 0, hi = rader.length - 1, i = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rader[mid].y <= y) { i = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (i < 0) return null;
  const r = rader[i];
  if (y >= r.y + r.h || y < r.y + r.topp || !r.deler.length) return null;
  // Delen fingeren er i (eller nærmest, i mellomrommet mellom to dager).
  let d = 0;
  for (let k = 0; k < r.deler.length; k++) {
    const del = r.deler[k];
    const slutt = del.x + (del.bredde ?? del.ids.length * rute);
    if (x < slutt) {
      // I mellomrommet før denne delen: velg den som er nærmest.
      if (k > 0 && x < del.x) {
        const forrigeSlutt = r.deler[k - 1].x + r.deler[k - 1].ids.length * rute;
        d = x - forrigeSlutt < del.x - x ? k - 1 : k;
      } else d = k;
      break;
    }
    d = k;
  }
  const del = r.deler[d];
  const kol = Math.max(0, Math.min(del.ids.length - 1, Math.floor((x - del.x) / rute)));
  return del.ids[kol] ?? null;
}

export type Modus = 'paa' | 'av';

/** Id-ene fra start til nå (begge med), i rutenettets rekkefølge. Tom når en av dem ikke finnes. */
export function omradeIds(rekkefolge: readonly string[], indeks: ReadonlyMap<string, number>, startId: string, naaId: string): string[] {
  const a = indeks.get(startId), b = indeks.get(naaId);
  if (a === undefined || b === undefined) return [];
  return rekkefolge.slice(Math.min(a, b), Math.max(a, b) + 1) as string[];
}

/**
 * Hva som skal slås på og av når området endres. Bilder i det nye området får modusen (på eller av). Bilder som var
 * i forrige område, men ikke er det lenger, går tilbake til slik de var før draget startet (`grunnlag`).
 * Bare bilder som faktisk endres i forhold til `valgt` (det som er valgt nå), kommer med.
 */
export function draEndringer(forrige: ReadonlySet<string>, nytt: readonly string[], grunnlag: ReadonlySet<string>, valgt: ReadonlySet<string>, modus: Modus): { paa: string[]; av: string[] } {
  const paa: string[] = [];
  const av: string[] = [];
  const onsket = (id: string, v: boolean) => {
    if (v && !valgt.has(id)) paa.push(id);
    else if (!v && valgt.has(id)) av.push(id);
  };
  const ny = new Set(nytt);
  for (const id of nytt) onsket(id, modus === 'paa');
  for (const id of forrige) if (!ny.has(id)) onsket(id, grunnlag.has(id));
  return { paa, av };
}

/** Modusen for et drag: starter du på et bilde som er valgt (i velg-modus), avvelger draget. Ellers velger det. */
export function modusFor(velgModus: boolean, valgt: ReadonlySet<string>, startId: string): Modus {
  return velgModus && valgt.has(startId) ? 'av' : 'paa';
}

/**
 * Farten for auto-rulling (punkter per sekund, negativ er opp) når fingeren er `y` fra toppen av en liste som er
 * `hoyde` høy. Innenfor `sone` fra kanten øker farten jo nærmere kanten (og forbi den) fingeren er, opp til `maks`.
 * `bunnSone` kan være større enn `sone` (fanelinjen ligger over listen nederst).
 */
export function kantFart(y: number, hoyde: number, sone: number, maks: number, bunnSone = sone): number {
  'worklet'; // Kjøres på UI-tråden (auto-rullingen i DraVelg.tsx).
  if (y < sone) {
    const t = Math.min(1, (sone - y) / sone);
    return -maks * t * t;
  }
  const fraBunn = hoyde - y;
  if (fraBunn < bunnSone) {
    const t = Math.min(1, (bunnSone - fraBunn) / bunnSone);
    return maks * t * t;
  }
  return 0;
}
