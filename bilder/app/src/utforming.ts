// Utformingen av rutenettet på nettbrett og brede skjermer: grupper bildene på dag, uke eller måned, lag etiketten
// til datopillen («1.–7. des. 2025»), og legg utvalgte bilder som store ruter (2 × 2) blant de små.
// Ren logikk uten React Native og uten import, så den kan testes med `npm test`.

export type Utforming = 'dag' | 'uke' | 'maned';

const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const MND_KORT = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
const DAG_KORT = ['søn.', 'man.', 'tir.', 'ons.', 'tor.', 'fre.', 'lør.'];

const to = (n: number) => String(n).padStart(2, '0');
const nokkel = (d: Date) => `${d.getFullYear()}-${to(d.getMonth() + 1)}-${to(d.getDate())}`;
const fraNokkel = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };

/** Mandagen i uka datoen er i (lokal tid). */
export function ukeStart(d: Date): Date {
  const dag = (d.getDay() + 6) % 7; // mandag = 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dag);
}

/** Nøkkelen til gruppa et bilde hører til: «2025-12-04» (dag), mandagen «2025-12-01» (uke) eller «2025-12» (måned). */
export function gruppeNokkel(iso: string, u: Utforming): string {
  const d = new Date(iso);
  if (u === 'maned') return `${d.getFullYear()}-${to(d.getMonth() + 1)}`;
  if (u === 'uke') return nokkel(ukeStart(d));
  return nokkel(d);
}

/** «1.–7. des. 2025», «29. sep.–5. okt. 2025» eller «29. des. 2025–4. jan. 2026». */
export function ukeEtikett(mandag: Date): string {
  const sondag = new Date(mandag.getFullYear(), mandag.getMonth(), mandag.getDate() + 6);
  const [a, b] = [mandag, sondag];
  if (a.getFullYear() !== b.getFullYear()) {
    return `${a.getDate()}. ${MND_KORT[a.getMonth()]} ${a.getFullYear()}–${b.getDate()}. ${MND_KORT[b.getMonth()]} ${b.getFullYear()}`;
  }
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()}. ${MND_KORT[a.getMonth()]}–${b.getDate()}. ${MND_KORT[b.getMonth()]} ${b.getFullYear()}`;
  return `${a.getDate()}.–${b.getDate()}. ${MND_KORT[b.getMonth()]} ${b.getFullYear()}`;
}

/** Etiketten til en gruppe: «tor. 4. des. 2025», «1.–7. des. 2025» eller «desember 2025». */
export function periodeEtikett(key: string, u: Utforming): string {
  if (u === 'maned') {
    const [y, m] = key.split('-').map(Number);
    return `${MND[(m || 1) - 1]} ${y}`;
  }
  const d = fraNokkel(key);
  if (u === 'uke') return ukeEtikett(d);
  return `${DAG_KORT[d.getDay()]} ${d.getDate()}. ${MND_KORT[d.getMonth()]} ${d.getFullYear()}`;
}

export interface Gruppe<T> { key: string; label: string; items: T[] }

/** Del en sortert liste (nyeste først) i grupper etter utformingen. Bilder som står etter hverandre, havner i samme gruppe. */
export function grupperBilder<T extends { takenAt: string }>(items: readonly T[], u: Utforming, etikett: (key: string) => string = (k) => periodeEtikett(k, u)): Gruppe<T>[] {
  const ut: Gruppe<T>[] = [];
  for (const a of items) {
    const k = gruppeNokkel(a.takenAt, u);
    const g = ut[ut.length - 1];
    if (g && g.key === k) g.items.push(a);
    else ut.push({ key: k, label: etikett(k), items: [a] });
  }
  return ut;
}

type Kandidat = { id: string; type?: string; isFavorite?: boolean; width?: number | null; height?: number | null };

/**
 * Utvalgte bilder (store ruter): favorittene, og i store grupper uten favoritt ett bilde per tredje rad
 * (helst et liggende bilde). Videoer blir aldri store. Høyst ett per tredje rad, så rutenettet ikke blir urolig.
 */
export function velgUtvalgte(items: readonly Kandidat[], kolonner: number): Set<string> {
  const ut = new Set<string>();
  if (kolonner < 4) return ut;
  const vindu = kolonner * 3;
  for (let i = 0; i < items.length; i += vindu) {
    const del = items.slice(i, i + vindu).filter((a) => a.type !== 'video');
    if (!del.length) continue;
    const fav = del.find((a) => a.isFavorite);
    if (fav) { ut.add(fav.id); continue; }
    // Bare når det er nok bilder til en hel blokk (stor rute og to rader ved siden av).
    if (items.length - i < kolonner * 2) continue;
    const liggende = del.find((a) => (a.width ?? 0) >= (a.height ?? 0) && (a.width ?? 0) > 0);
    ut.add((liggende ?? del[0]).id);
  }
  return ut;
}

export type Plan<T> =
  | { type: 'rad'; items: T[] }
  /** En stor rute (2 × 2) på den ene siden, og to rader med små ved siden av. */
  | { type: 'blokk'; stor: T; side: 'v' | 'h'; sma: T[] };

/**
 * Legg en gruppe i rader. Finnes et utvalgt bilde blant de neste `kolonner` bildene, blir det en blokk: det store
 * bildet (vekselvis til venstre og høyre) og opptil 2 × (kolonner − 2) små i rekkefølge ved siden av.
 * Rekkefølgen flyttes bare innenfor blokken.
 */
export function radplan<T extends { id: string }>(items: readonly T[], kolonner: number, utvalgt: ReadonlySet<string>): Plan<T>[] {
  const ut: Plan<T>[] = [];
  const n = items.length;
  let i = 0;
  let side: 'v' | 'h' = 'v';
  while (i < n) {
    let k = -1;
    if (kolonner >= 4 && utvalgt.size && n - i >= 1 + 2 * (kolonner - 2)) {
      for (let j = 0; j < kolonner && i + j < n; j++) if (utvalgt.has(items[i + j].id)) { k = j; break; }
    }
    if (k >= 0) {
      const plass = 2 * (kolonner - 2);
      const del = items.slice(i, i + 1 + plass);
      const stor = del[k];
      ut.push({ type: 'blokk', stor, side, sma: del.filter((_, j) => j !== k) });
      side = side === 'v' ? 'h' : 'v';
      i += del.length;
      continue;
    }
    ut.push({ type: 'rad', items: items.slice(i, i + kolonner) });
    i += kolonner;
  }
  return ut;
}

/** Høyden på en plan i ruter (en rad = 1, en blokk = 2). */
export const planHoyde = (p: Plan<unknown>) => (p.type === 'blokk' ? 2 : 1);
