import type { FeilSlag } from '../logikk/innlogging';

// Tekstene skjermene viser for feilene fra innloggingslaget. Hver feil har sin egen melding (kontraktens punkt 6).
// Ren fil uten React Native, så testene kan kontrollere at ingen feil mangler tekst eller deler tekst med en annen.

export const FEILTEKST: Record<FeilSlag, { tittel: string; tekst: string }> = {
  'avslått': { tittel: 'Tilgang ble avslått', tekst: 'Kontakt servereieren eller velg en annen server.' },
  'utløpt': { tittel: 'Forespørselen er utløpt', tekst: 'Start på nytt for å få en ny kode.' },
  'feil-kode': { tittel: 'Feil brukernavn, passord eller kode', tekst: 'Kontroller det du skrev, og prøv igjen.' },
  'ingen-kontakt': { tittel: 'Kunne ikke koble til', tekst: 'Sjekk adressen, HTTPS-sertifikatet og at serveren er på nett.' },
  'ingen-tilgang': { tittel: 'Appen har ikke tilgang', tekst: 'Serveren godtar ikke denne appen. Be servereieren slå på tilgangen.' },
  'for-mange-forsøk': { tittel: 'For mange forsøk', tekst: 'Vent noen minutter før du prøver igjen.' },
  'ugyldig-adresse': { tittel: 'Ugyldig adresse', tekst: 'Skriv et domene uten sti, for eksempel sky.eksempel.no.' },
  'ugyldig-svar': { tittel: 'Uventet svar fra serveren', tekst: 'Serveren svarte ikke som Skjold. Kontroller domenet, eller be servereieren oppdatere.' },
  'lagring-feilet': { tittel: 'Kunne ikke lagre', tekst: 'Appen fikk ikke lagret på enheten. Lås opp enheten og prøv en gang til.' },
};

/** Én linje for skjemaer: det serveren selv sa, ellers appens egen melding for feilen. */
export const feillinje = (slag: FeilSlag, detalj = '') => detalj || `${FEILTEKST[slag].tittel}. ${FEILTEKST[slag].tekst}`;

/** Utstederen stemmer ikke med den appen låste seg til (sertifikatlåsing på lokal adresse). */
export const UTSTEDER_FEIL = {
  tittel: 'Serveren har byttet kjennemerke',
  tekst: 'Sertifikatet til serveren kommer fra en annen utsteder enn da du koblet til. Appen sender ingenting før du har godkjent på nytt med kode.',
  knapp: 'Godkjenn på nytt',
};
