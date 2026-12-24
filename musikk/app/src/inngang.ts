// Ren logikk for velkomst og innlogging (src/components/FirstRun.tsx). Uten React Native, så den kan testes i Node.

import { skjoldDomene, type Feilkode } from './innlogging/kontrakt.ts';

/** Adressen til Skjold OS slik brukeren skrev den (innloggingslagets `skjoldDomene`). */
export const osAdresse = skjoldDomene;

/** Teksten skjermene viser for hver feil fra innloggingslaget. Hver feil har sin egen melding. */
export const FEILTEKST: Record<Feilkode, string> = {
  avslatt: 'Innloggingen ble avslått. Sjekk brukernavn og passord, eller prøv på nytt.',
  utlopt: 'Tiden er ute. Start innloggingen på nytt.',
  'feil-kode': 'Koden stemmer ikke. Prøv igjen.',
  'ingen-kontakt': 'Fikk ikke kontakt med serveren. Sjekk adressen og nettet.',
  'ingen-tilgang': 'Appen har ikke tilgang. Be eieren av serveren gi Musikk tilgang.',
  'for-mange': 'For mange forsøk. Vent litt før du prøver igjen.',
  'ugyldig-adresse': 'Skriv et domene som sky.eksempel.no, uten sti.',
  'ugyldig-svar': 'Serveren svarte ikke som ventet. Sjekk at domenet er riktig.',
  'lagring-feilet': 'Kunne ikke lagre på enheten. Prøv igjen.',
  annet: 'Noe gikk galt. Prøv igjen.',
};

/** Meldingen for en feil. Feil utenfor kontrakten viser serverens egen forklaring når den finnes. */
export function feiltekst(e: unknown): string {
  // Avbrutt er ikke en feil. Skjermen viser ingenting.
  if ((e as Error | null)?.name === 'Avbrutt') return '';
  const f = e as { kode?: Feilkode; detalj?: string } | null;
  if (!f || !f.kode || !(f.kode in FEILTEKST)) return FEILTEKST.annet;
  return f.kode === 'annet' && f.detalj ? f.detalj : FEILTEKST[f.kode];
}

/** Høydene på de 15 stolpene i lydbølgen, som andel av høyeste stolpe (Studio: 4 + |sin(i · 0,7)| · 14). */
export const BOLGE = Array.from({ length: 15 }, (_, i) => (4 + Math.abs(Math.sin(i * 0.7)) * 14) / 18);

export type Farger = {
  ark: string; blekk: string; dempet: string; felt: string; kant: string; knapp: string; knappTekst: string; pille: string;
};

/** Lyst og mørkt tema fra Studio (Velkomst.html og Innlogging.html). */
export function farger(mork: boolean): Farger {
  return mork
    ? { ark: '#1B1B1E', blekk: '#FFFFFF', dempet: '#B5BAC6', felt: '#26262B', kant: '#FFFFFF1F', knapp: '#FAFAFA', knappTekst: '#131519', pille: '#FFFFFF12' }
    : { ark: '#FFFAF3', blekk: '#17171D', dempet: '#5B6170', felt: '#FFFFFF', kant: '#1723371F', knapp: '#202127', knappTekst: '#FFFFFF', pille: '#FF6B5A14' };
}

/** Hvor langt skyveknappen må dras før den regnes som bekreftet. */
export function dratt(x: number, bane: number) {
  return bane > 0 && x >= bane * 0.6;
}

/** Sekssifret kode med luft i midten, slik at den er lett å lese opp. */
export function lesbarKode(kode: string) {
  return /^[0-9]{6}$/.test(kode) ? kode.slice(0, 3) + ' ' + kode.slice(3) : kode;
}
