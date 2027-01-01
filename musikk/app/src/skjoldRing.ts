// Skjold-ringen: målene og reglene, uten React, så de kan testes. Tegnes av components/SkjoldRing.tsx.

/** Fargene med klokka fra toppen. */
export const RING_COLORS = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'] as const;
const SEGMENT = 72;
const OPENING = 7;

export const ringThickness = (px: number) => Math.max(2, Math.round(px / 18));
export const ringGap = (px: number) => Math.max(1.5, Math.round(px / 28));
/** Størrelsen på bildet inne i ringen. */
export const ringInner = (px: number) => px - 2 * (ringThickness(px) + ringGap(px));

/** De fem buene for en ring på `px`. Hver er 65° farge og 7° åpning, og den første er sentrert øverst. */
export function ringArcs(px: number) {
  const r = (px - ringThickness(px)) / 2;
  const c = 2 * Math.PI * r;
  const arc = ((SEGMENT - OPENING) / 360) * c;
  // SVG-sirkler starter klokka tre (-90° er toppen).
  return RING_COLORS.map((color, i) => ({ color, r, dash: `${arc} ${c - arc}`, rotate: -90 - (SEGMENT - OPENING) / 2 + SEGMENT * i }));
}

type Person = { id: number; ring?: boolean } | null | undefined;

/**
 * Skal `user` ha ring? `me` er den som er logget inn nå (null når ingen er det).
 * Egen økt må være startet med Skjold, og serveren svarer da `ring: true` for deg. Andre må i tillegg ha Skjold-konto.
 * I brukerlisten er `ring` lik Skjold-kontoen også på din egen rad, derfor går svaret om egen økt alltid først.
 */
export function visRing(user: Person, me: Person): boolean {
  if (!user || me?.ring !== true) return false;
  return user.id === me.id || user.ring === true;
}
