import type { Asset } from './types';

// Stabler i appen: rene funksjoner (testes i test/stabler.test.ts). Serveren samler like bilder (serieopptak, og samme
// motiv tatt mange ganger rett etter hverandre) bak ett forsidebilde; se bilder/docs/KONTRAKT.md, «Stabler».

/** Skal ruten ha stabelmerket? Bare når stabelen har minst to bilder. */
export function harStabel(a: Pick<Asset, 'stackCount'> | null | undefined): boolean {
  return (a?.stackCount ?? 0) >= 2;
}

/** Tallet i merket. Over 99 blir det «99+», så merket ikke blir for bredt. */
export function stabelTall(n: number | null | undefined): string {
  const t = Math.max(0, Math.floor(n ?? 0));
  return t > 99 ? '99+' : String(t);
}

/** Skjermleseren: «Stabel med 14 bilder». */
export function stabelEtikett(n: number | null | undefined): string {
  const t = Math.max(0, Math.floor(n ?? 0));
  return `Stabel med ${t} ${t === 1 ? 'bilde' : 'bilder'}`;
}

/**
 * Bytt bildet som vises på plassen i visningen med et annet bilde fra samme stabel (filmstripen over stabelen).
 * Plassen beholder stabel-ID og antall, så stabelraden fortsatt vises.
 */
export function byttIStabel(list: Asset[], index: number, nytt: Asset): Asset[] {
  const her = list[index];
  if (!her || her.id === nytt.id) return list;
  return list.map((a, i) => (i === index ? { ...nytt, stackId: her.stackId ?? nytt.stackId, stackCount: her.stackCount ?? nytt.stackCount } : a));
}

/** Etter «Ta ut av stabel» eller «Behold bare dette»: de som er igjen, og hvilket bilde som skal vises. */
export function etterFjerning(medlemmer: Asset[], fjernet: string[], vist: string): { igjen: Asset[]; vis: Asset | null } {
  const ut = new Set(fjernet);
  const igjen = medlemmer.filter((a) => !ut.has(a.id));
  const vis = igjen.find((a) => a.id === vist) ?? igjen[0] ?? null;
  return { igjen, vis };
}

/** «Slå sammen» trenger minst to bilder (videoer stables ikke). */
export function kanSlaSammen(ids: string[], finn: (id: string) => Pick<Asset, 'type'> | undefined): boolean {
  return ids.filter((id) => (finn(id)?.type ?? 'image') === 'image').length >= 2;
}

/**
 * Bytt én plass i visningens liste med flere bilder (når en stabel løses opp eller et bilde tas ut). Gir den nye lista
 * og hvor bildet `vis` står nå.
 */
export function erstattPlass(list: Asset[], index: number, nye: Asset[], vis: string): { list: Asset[]; index: number } {
  if (index < 0 || index >= list.length || !nye.length) return { list, index };
  const ut = [...list.slice(0, index), ...nye, ...list.slice(index + 1)];
  const i = nye.findIndex((a) => a.id === vis);
  return { list: ut, index: index + Math.max(0, i) };
}

/** Et bilde som står for seg selv (ikke lenger i en stabel). */
export const utenStabel = (a: Asset): Asset => ({ ...a, stackId: null, stackCount: null });
