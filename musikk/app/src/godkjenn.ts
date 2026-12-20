import type { Foresporsel } from './api';

export const gyldig = (f: Foresporsel) => !!f && typeof f.navn === 'string' && typeof f.sted === 'string'
  && (f.trykk === undefined || typeof f.trykk === 'boolean') && /^[a-z0-9]{6,40}$/.test(f.rid) && Number.isFinite(f.t)
  && Array.isArray(f.valg) && f.valg.length === 3 && new Set(f.valg).size === 3
  && f.valg.every(n => Number.isInteger(n) && n >= 10 && n <= 99);
export const tidIgjen = (f: Foresporsel, naa = Date.now()) => Math.max(0, f.t + 180 - Math.floor(naa / 1000));

export function varselId(data: Record<string, unknown> | null | undefined) {
  const rid = data?.skjoldRid;
  return typeof rid === 'string' && /^[a-z0-9]{12}$/.test(rid) ? rid : undefined;
}

// Et trykk må aldri velge en annen forespørsel, heller ikke ved kaldstart eller utløp.
export function fraVarsel(liste: Foresporsel[], rid: string) {
  return liste.find(f => gyldig(f) && f.rid === rid && tidIgjen(f) > 0);
}
