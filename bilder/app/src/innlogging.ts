// Mål og trinn for innloggingen etter Studio (Skjold-OS/Studio/Innlogging.html). Ren logikk uten React.

export type Steg = 'checking' | 'start' | 'metoder' | 'sky' | 'lokal' | 'kode' | 'setup' | 'glemt' | 'sendt';

/** Bredden der Studio viser bildeflaten ved siden av skjemaet. */
export const DELT_FRA = 680;

export const klem = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export interface Maal {
  /** To kolonner: bildeflaten til venstre og skjemaet til høyre. */
  delt: boolean;
  /** Bredden på skjemaet. */
  felt: number;
  /** Høyden på omslaget øverst på smale skjermer. 0 betyr at det er skjult. */
  omslag: number;
}

/**
 * Smale skjermer: omslag øverst (23 % av høyden, mellom 115 og 215) og skjemaet i 88 % av bredden, maks 430.
 * Fra 680: to like kolonner, skjemaet maks 450. Med stor tekst trenger skjemaet mer bredde, så da venter delingen.
 * Omslaget skjules når tastaturet er oppe eller skjermen er lav, så feltene får plassen.
 */
export function innloggingMaal(bredde: number, hoyde: number, skrift = 1, tastatur = false): Maal {
  const s = klem(skrift, 1, 2);
  const delt = bredde >= DELT_FRA && bredde / 2 >= 300 * s;
  if (delt) return { delt, felt: Math.round(Math.min(450, (bredde / 2) * 0.84)), omslag: 0 };
  const felt = Math.round(Math.min(430, bredde * 0.88));
  const lav = hoyde < 560 * s;
  return { delt, felt, omslag: tastatur || lav ? 0 : Math.round(klem(hoyde * 0.23, 115, 215)) };
}

export interface Trinn { gruppe: string; nr: number; av: number }

/**
 * Linja over tittelen («Tofaktor · 2 av 2») og prikkene under. Bare sidene som er del av en rekke har den, som i
 * Studio: «Velg innlogging», «Finn din Skjold Cloud» og «Bruk lokal server» står uten.
 */
export function trinn(steg: Steg): Trinn | null {
  if (steg === 'kode') return { gruppe: 'Tofaktor', nr: 2, av: 2 };
  if (steg === 'glemt') return { gruppe: 'Gjenoppretting', nr: 1, av: 2 };
  if (steg === 'sendt') return { gruppe: 'Gjenoppretting', nr: 2, av: 2 };
  return null;
}

export const trinnTekst = (t: Trinn) => `${t.gruppe} · ${t.nr} av ${t.av}`;

/** Adressen uten protokoll og skråstrek til slutt, til serverbrikken. */
export const kortAdresse = (url: string) => url.replace(/^https?:\/\//i, '').replace(/\/+$/, '');

/** Bildene i omslaget: vinkel og forskyvning som i Studio (tre bilder i vifte, 320 × 110). */
export const VIFTE = [
  { vinkel: -13, x: -46 },
  { vinkel: 10, x: 46 },
  { vinkel: -1, x: 0 },
] as const;

export { skjoldAdresse } from './skjoldDomene.ts';
