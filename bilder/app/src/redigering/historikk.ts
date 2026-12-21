import type { Redigering } from './justering';

export type Historikk = {
  foer: Redigering[];
  naa: Redigering;
  etter: Redigering[];
  drag?: number;
};

export function endre(h: Historikk, naa: Redigering, drag?: number): Historikk {
  if (naa === h.naa) return h;
  // Ett drag gir ett angresteg, selv om forhåndsvisningen oppdateres mange ganger.
  const foer = drag !== undefined && drag === h.drag ? h.foer : [...h.foer.slice(-39), h.naa];
  return { foer, naa, etter: [], drag };
}

export function angre(h: Historikk): Historikk {
  if (!h.foer.length) return h;
  return { foer: h.foer.slice(0, -1), naa: h.foer[h.foer.length - 1], etter: [h.naa, ...h.etter] };
}

export function gjenta(h: Historikk): Historikk {
  if (!h.etter.length) return h;
  return { foer: [...h.foer, h.naa], naa: h.etter[0], etter: h.etter.slice(1) };
}
