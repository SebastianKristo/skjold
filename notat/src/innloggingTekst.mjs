// Ordene skjermene bruker for feilene fra innloggingslaget (innlogging.mjs). Hver feil har sin egen melding.
// Dette hører til skjermene: en app kan skrive om meldingene uten å røre innloggingslaget.
import { FEIL, AVBRUTT } from './innlogging.mjs';

const kort = u => (u || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
export const FEILTEKST = Object.freeze({
  [FEIL.AVSLÅTT]: 'Innloggingen ble avslått. Prøv igjen.',
  [FEIL.UTLØPT]: 'Tiden gikk ut. Start innloggingen på nytt.',
  [FEIL.FEIL_KODE]: 'Koden stemmer ikke. Prøv igjen.',
  [FEIL.INGEN_KONTAKT]: 'Fikk ikke kontakt med serveren',
  [FEIL.INGEN_TILGANG]: 'Kontoen har ikke tilgang til Notater. Be servereieren om tilgang.',
  [FEIL.FOR_MANGE]: 'For mange forsøk. Vent litt før du prøver igjen.',
  [FEIL.UGYLDIG_ADRESSE]: 'Bruk et domenenavn eller en lokal IP-adresse med port.',
  [FEIL.UGYLDIG_SVAR]: 'Serveren svarte med noe appen ikke forstår. Sjekk at Skjold er oppdatert.',
  [FEIL.UTSTEDER]: 'Serverens kjennemerke stemmer ikke med det du godkjente. Appen har stoppet og sendt ingenting. Sjekk at du er på riktig nett, og godkjenn på nytt med kode.',
  [FEIL.LAGRING_FEILET]: 'Kunne ikke lagre innloggingen på enheten. Sjekk ledig plass.',
  [FEIL.MANGLER_DOMENE]: 'Skriv inn Skjold-domenet ditt først.',
  [FEIL.HTTP_BARE_LOKALT]: 'Uten HTTPS kan appen bare koble til adresser på hjemmenettet.',
  [FEIL.MANGLER_ADRESSE]: 'Skriv inn en adresse.',
  [FEIL.UGYLDIG_PORT]: 'Porten må være et tall.',
  [FEIL.FANT_IKKE_SERVER]: d => 'Fant ingen Skjold Notat-server på ' + kort(d.adresse) + '.',
  [FEIL.INGEN_PÅ_KONTOEN]: 'Fant ingen Skjold Notat-server på Skjold-kontoen din. Skriv adressen til serveren selv.',
  [FEIL.SVARER_IKKE]: d => `Fant ${d.navn || 'serveren'} på Skjold-kontoen, men fikk ikke kontakt med ${kort(d.server)}. Er du på riktig nett?`,
  [FEIL.MANGLER_EPOST]: 'Skriv inn e-posten din.',
  [FEIL.MANGLER_PASSORD]: 'Skriv inn passordet ditt.',
  [FEIL.MANGLER_FELT]: 'Skriv inn e-post og passord.',
  [FEIL.KREVER_KODE]: 'Skriv inn koden fra autentiseringsappen.',
  [FEIL.IKKE_SKJOLD]: 'Denne serveren har ikke innlogging med Skjold. Velg «Fortsett lokalt».',
  [FEIL.IKKE_KLAR]: 'Kobler til serveren. Prøv igjen om litt.',
  [FEIL.SERVER]: 'Noe gikk galt'
});

// Meldingen for en feil fra innloggingslaget. Serverens egen melding brukes når den finnes.
export function feiltekst(e) {
  if (e?.kode === AVBRUTT) return '';
  const d = e?.detalj || {};
  if (d.melding && (e.kode === FEIL.SERVER || e.kode === FEIL.KREVER_KODE || e.kode === FEIL.INGEN_TILGANG || e.kode === FEIL.UTLØPT || e.kode === FEIL.LAGRING_FEILET)) return d.melding;
  const t = FEILTEKST[e?.kode];
  return typeof t === 'function' ? t(d) : t ?? FEILTEKST[FEIL.SERVER];
}
