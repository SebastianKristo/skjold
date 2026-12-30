// Brukes bare til utseende. Merket gir ingen tilgang.
export function erMusikkVindu(vindu: unknown): boolean {
  return (vindu as { __skjoldMac?: { app?: string } } | null)?.__skjoldMac?.app === 'musikk';
}
