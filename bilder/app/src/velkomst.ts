// Velkomsten (components/FirstRun.tsx) etter Studio: Skjold-OS/Studio/Velkomst.html.
// Målene er i hundredeler av kolonnebredden, som «cqw» i Studio.

export const KOLONNE = 480;
/** Dra-knappen må dras så langt (andel av veien) før innloggingen åpnes. */
export const FULLFORT = 0.8;

export function klem(x: number) {
  'worklet';
  return Math.max(0, Math.min(1, x));
}

/** Hakk i dra-bevegelsen: 0 til 3. Hvert nye hakk gir en liten vibrasjon, det siste en tydeligere. */
export function hakk(andel: number) {
  'worklet';
  return andel >= FULLFORT ? 3 : andel >= 0.48 ? 2 : andel >= 0.16 ? 1 : 0;
}

/** Pilene ved dra-knappen viker én etter én når knappen nærmer seg. `u` er én hundredel av kolonnen. */
export function pil(andel: number, nr: number, u: number) {
  'worklet';
  const fase = klem((andel - nr * 0.24) / 0.32);
  return { flytt: fase * 2 * u, skala: 1 + 0.24 * Math.sin(fase * Math.PI) - 0.4 * fase, synlig: 1 - fase * fase };
}

/** Pilene blinker svakt etter tur når ingen drar: 2,3 s per runde, 0,18 s mellom pilene. */
export function pilHint(ms: number, nr: number) {
  'worklet';
  const t = (((ms - nr * 180) % 2300) + 2300) % 2300 / 2300;
  if (t >= 0.34) return 0.42;
  const opp = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.18;
  return 0.42 + 0.58 * opp;
}

/** Mål for skjermen: kolonnen er aldri bredere enn Studio-telefonen, og bildene krymper når høyden er knapp. */
export function velkomstMaal(bredde: number, hoyde: number, lys: boolean) {
  const kolonne = Math.max(240, Math.min(KOLONNE, bredde));
  const u = kolonne / 100;
  // Lyst tema har et farget felt øverst (110 hundredeler i Studio). Det får aldri mer enn drøyt halve høyden.
  const felt = lys ? Math.max(40 * u, Math.min(110 * u, hoyde * 0.54)) : 0;
  return { kolonne, u, felt };
}

/** Hvor mye bildene må krympes for å få plass i høyden de har fått. Studio tegner dem 68 × 61 hundredeler. */
export function kunstSkala(plass: number, u: number) {
  if (!(plass > 0)) return 1;
  return Math.max(0.35, Math.min(1, plass / (61 * u)));
}
