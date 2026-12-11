// Formen på Liquid Glass (iOS 26). Ren logikk uten React, så den kan testes med npm test.
//
// UIKit tegner glasset selv med hjørnene vi gir det. 999 blir ikke en kapsel der: hjørnene må være høyst halve
// den korteste siden. Er størrelsen ukjent (ingen fast høyde i stilen), måles den først.

/** Hjørneradius for glasset: ønsket radius, men aldri mer enn halve den korteste siden. `undefined` = mål først. */
export function glassRadius(onsket: number, bredde?: number, hoyde?: number): number | undefined {
  const ok = (n?: number): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  // Høyden må være kjent; bredden tas med når den er det (en rund knapp er like bred som høy).
  const halv = ok(hoyde) ? Math.min(hoyde, ok(bredde) ? bredde : hoyde) / 2 : undefined;
  // Liten radius (kort og ark): bruk den som den er.
  if (onsket < 100) return halv === undefined ? onsket : Math.min(onsket, halv);
  // Kapsel: halve den korteste siden, når den er kjent.
  return halv;
}

/** Faste mål fra en stil (bare tall; prosent og auto regnes som ukjent). */
export function fasteMal(stil: { width?: unknown; height?: unknown } | null | undefined): { bredde?: number; hoyde?: number } {
  const tall = (v: unknown) => (typeof v === 'number' ? v : undefined);
  return { bredde: tall(stil?.width), hoyde: tall(stil?.height) };
}
