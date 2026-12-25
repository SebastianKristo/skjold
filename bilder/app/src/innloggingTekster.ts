// Tekstene skjermene viser for feilene fra innloggingslaget. Hver feil har sin egen melding.
// Tekstene hører til utseendet og kan endres uten at funksjonene endres.
import type { FeilType } from './innloggingskontrakt';

export const FEILTEKST: Record<FeilType, string> = {
  avslatt: 'Innloggingen ble avslått. Sjekk e-post og passord, eller prøv en annen metode.',
  utlopt: 'Koden er utløpt. Prøv på nytt.',
  feil_kode: 'Feil kode. Prøv igjen.',
  ingen_kontakt: 'Får ikke kontakt med serveren. Sjekk adressen og nettet.',
  ingen_tilgang: 'Appen har ikke tilgang. Be servereieren om tilgang til Skjold Bilder.',
  for_mange: 'For mange forsøk. Vent litt og prøv igjen.',
  ugyldig_adresse: 'Adressen er ikke gyldig. Skriv et domene som eksempel.no, uten sti.',
  ugyldig_svar: 'Serveren svarte med noe appen ikke forstår. Sjekk at adressen er riktig.',
  lagring_feilet: 'Kunne ikke lagre på enheten. Prøv igjen.',
  feil_utsteder: 'Serverens kjennemerke stemmer ikke. Appen har stoppet og sender ingenting. Godkjenn appen på nytt med kode hvis serveren er satt opp på nytt.',
  annet: 'Noe gikk galt. Prøv igjen.',
};

/** Meldingen for en feil fra innloggingslaget. Serverens egen melding brukes bare når feilen ikke er en av de kjente. */
export function feilTekst(e: unknown): string {
  const f = e as { name?: string; type?: FeilType; detalj?: string; message?: string } | null;
  if (f?.name === 'InnloggingFeil' && f.type) return f.type === 'annet' && f.detalj ? f.detalj : FEILTEKST[f.type];
  return f?.message || FEILTEKST.annet;
}
