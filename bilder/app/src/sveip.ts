// Sveip i visningen (ren logikk, uten React Native, så den kan testes).
// Dra ned for å lukke bildet, som i Bilder-appene til Apple og Google. Dra opp for å åpne infopanelet.
// Funksjonene merket 'worklet' kjøres på UI-tråden (dra ned i app/bilde/[id].tsx), og i testene som vanlig JS.
// Se docs/bevegelser.md for tallene og hvorfor.

/** Så langt (i punkter) fingeren må flytte seg før vi bestemmer retningen. Lavt, så bildet følger fingeren med en gang. */
export const RETNING_TERSKEL = 8;

/** Hvor mye mer loddrett enn vannrett bevegelsen må være. 1,2: et litt skrått drag nedover lukker også. */
export const RETNING_FORHOLD = 1.2;

export type Retning = 'ned' | 'opp' | null;

/**
 * Er dette et loddrett sveip? Bare når bevegelsen er mer opp/ned enn til siden,
 * ellers er det bladingen til neste bilde som skal ha den.
 */
export function sveipRetning(dx: number, dy: number, terskel = RETNING_TERSKEL): Retning {
  if (Math.abs(dy) < terskel || Math.abs(dy) < Math.abs(dx) * RETNING_FORHOLD) return null;
  return dy > 0 ? 'ned' : 'opp';
}

// Pan kan nullstille translationY ved aktivering. Bruk da bevegelsen fra første berøring.
export function starterNed(dy: number, y: number, startY: number, fart: number) {
  'worklet';
  return (dy || y - startY || fart) > 0;
}

/** Hvor langt du har dratt, fra 0 til 1 (halve høyden = helt). */
export function sveipFremdrift(dy: number, hoyde: number): number {
  'worklet';
  return Math.max(0, Math.min(1, dy / Math.max(1, hoyde * 0.5)));
}

/** Minste størrelse mens du drar ned (70 %, nådd ved halve høyden). Apple og Google krymper bildet tydelig. */
export const MIN_SKALA = 0.7;

/** Bildet krymper gradvis mens du drar det ned (ned til MIN_SKALA). Opp krymper det ikke. */
export function sveipSkala(dy: number, hoyde: number): number {
  'worklet';
  return 1 - (1 - MIN_SKALA) * sveipFremdrift(dy, hoyde);
}

/** Bakgrunnen er helt borte når du har dratt 45 % av høyden. */
export function sveipBakgrunn(dy: number, hoyde: number): number {
  'worklet';
  return Math.max(0, Math.min(1, 1 - Math.max(0, dy) / Math.max(1, hoyde * 0.45)));
}

/**
 * Skal bildet lukkes når du slipper? Ja hvis du har dratt langt nok, eller kastet det nedover med fart.
 * `vy` er farten i punkter per millisekund (som i PanResponder). Drar du tilbake oppover, spretter det tilbake.
 */
export function skalLukke(dy: number, vy: number, hoyde: number): boolean {
  'worklet';
  if (vy < -0.3) return false;
  if (dy > Math.max(100, hoyde * 0.15)) return true;
  return vy > 0.6 && dy > 18;
}

/** Skal infopanelet åpnes når du slipper et sveip oppover? */
export function skalApneInfo(dy: number, vy: number): boolean {
  'worklet';
  return dy < -60 || (vy < -0.6 && dy < -24);
}

/**
 * Hvor lenge bildet glir ut når visningen lukkes (ms). Følger farten fra fingeren, men aldri tregere enn 220 ms,
 * så hele lukkingen er over på rundt 200 ms (som i Bilder fra Apple). `vy` i punkter per millisekund.
 */
export function utglidningMs(dy: number, vy: number, hoyde: number): number {
  'worklet';
  const igjen = Math.max(0, hoyde - Math.max(0, dy));
  return Math.round(Math.max(140, Math.min(220, igjen / Math.max(1.6, vy))));
}

/** Et rektangel i vinduet (x, y øverst til venstre). */
export interface Rekt { x: number; y: number; w: number; h: number }

/**
 * Hvor bildet står nå, mens du drar: `fra` er bildet i ro (tilpasset flaten), flyttet `dx`, `dy` og skalert `s`
 * rundt midten.
 */
export function draRekt(fra: Rekt, dx: number, dy: number, s: number): Rekt {
  'worklet';
  const w = fra.w * s, h = fra.h * s;
  return { x: fra.x + fra.w / 2 + dx - w / 2, y: fra.y + fra.h / 2 + dy - h / 2, w, h };
}

/** Rektangelet underveis fra `a` til `b` (t fra 0 til 1, kan gå litt forbi med fjæren). */
export function mellom(a: Rekt, b: Rekt, t: number): Rekt {
  'worklet';
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t };
}

/**
 * Fjærene (reanimated withSpring). Tilbake: rask og nesten uten etterslag (dempingsforhold ≈ 0,93).

 */
export const FJAER_TILBAKE = { stiffness: 420, damping: 38, mass: 1 };
// En fast slutt gjør at navigasjonen ikke må vente på siste rest av en fjær.
export const APNE_MS = 215;

/** Kortere vei ved retningsskifte. Behold noen bilderuter til nedbremsingen. */
export function restTid(ms: number, avstand: number) {
  'worklet';
  return Math.round(ms * Math.sqrt(Math.max(0, Math.min(1, avstand))));
}

/** Trykk: rolig start fra ruta og null fart ved landing. Sveip har allerede fart fra fingeren. */
export function bildeKurve(t: number): number {
  'worklet';
  return t * (0.5 + t * (2 - 1.5 * t));
}

export function returMs(fart: number) {
  'worklet';
  return Math.round(Math.max(155, 205 - 25 * Math.max(0, fart)));
}

/** Hjørnene på bildet når det lander i ruta. */
export const HERO_RADIUS = 8;

export const IPAD_RADIUS = 18;

/** Samme plass til verktøylinje og filmstripe før første måling og i selve visningen. */
export function ipadRamme(toppY: number, bunn: number, smal: boolean, filmstripe: boolean) {
  return { marginTop: toppY + 62 + (smal ? 52 : 0), marginBottom: Math.max(20, bunn) + (filmstripe ? 61 : 18) };
}

/** Behold sideforholdet. Infoarket fyller utsnittet, vanlig visning viser hele bildet. */
export function fitSize(a: { width?: number | null; height?: number | null }, w: number, h: number, fyll = false) {
  const aw = a.width ?? 0, ah = a.height ?? 0;
  if (!aw || !ah) return { w, h };
  const r = fyll ? Math.max(w / aw, h / ah) : Math.min(w / aw, h / ah);
  return { w: aw * r, h: ah * r };
}

/** Bildet er sentrert i den ledige flaten, som kan begynne under verktøylinjen. */
export function bildeRekt(a: Parameters<typeof fitSize>[0], flate: Rekt): Rekt {
  const { w, h } = fitSize(a, flate.w, flate.h);
  return { x: flate.x + (flate.w - w) / 2, y: flate.y + (flate.h - h) / 2, w, h };
}

/** Avstand og slippfart i punkter og punkter per sekund. */
export function lukkBildeinfo(drag: number, fart: number, hoyde: number) {
  'worklet';
  return drag > 0 && drag + Math.max(-1000, Math.min(fart, 1200)) * 0.13 >= Math.min(96, hoyde * 0.22);
}

/** Først rulles detaljene til toppen. Resten av draget flytter hele panelet. */
export function bildeinfoDrag(dy: number, rullet: number) {
  'worklet';
  return Math.max(0, dy - Math.max(0, rullet));
}

/** Fast bildeflate under hele overgangen. Ytre lag klipper, indre lag bevarer proporsjonene. */
export function flytSkala(r: Rekt, w: number, h: number) {
  'worklet';
  const x = Math.max(0.0001, r.w / Math.max(1, w));
  const y = Math.max(0.0001, r.h / Math.max(1, h));
  const fyll = Math.max(x, y);
  return { x, y, bildeX: fyll / x, bildeY: fyll / y };
}

/** En fjær som passerer null skal aldri bytte ut utsnittet til infopanelet. */
export function visningsSkala(dy: number, hoyde: number, info: number, utsnitt: number) {
  'worklet';
  const vanlig = sveipSkala(dy, hoyde);
  return vanlig + Math.min(1, Math.max(0, info)) * (utsnitt - vanlig);
}

/** Én side per drag, også ved raske kast på en bred Fold. Fart er punkter per sekund. */
export function nyMedieSide(fra: number, antall: number, bredde: number, dx: number, fart: number) {
  'worklet';
  const kast = Math.abs(fart) >= 520 && dx * fart > 0 && Math.abs(dx) >= 12;
  if (!kast && Math.abs(dx) < Math.min(112, bredde * 0.23)) return fra;
  return Math.max(0, Math.min(antall - 1, fra - Math.sign(dx)));
}
