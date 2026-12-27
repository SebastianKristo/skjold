// Skjold Huske · tekstene skjermene viser for hvert utfall fra innloggingslaget. Hver feil har sin egen melding.
import type { Utfall } from './innloggingKontrakt.ts'
import type { Soknad } from './soknad.ts'

export const MELDING: Record<Exclude<Utfall, 'avbrutt'>, string> = {
  avslatt: 'Innloggingen ble avslått. Prøv igjen, eller be servereieren om tilgang.',
  utlopt: 'Tiden gikk ut før innloggingen ble godkjent. Start på nytt.',
  'feil-kode': 'Koden stemte ikke. Sjekk koden og prøv igjen.',
  'ingen-kontakt': 'Fikk ikke kontakt med serveren. Sjekk adressen og nettforbindelsen.',
  'ingen-tilgang': 'Huske har ikke tilgang på denne serveren. Kontroller apptilgangen i Skjold.',
  'for-mange-forsok': 'For mange forsøk. Vent litt før du prøver igjen.',
  'ugyldig-adresse': 'Skriv et domene som eksempel.no, uten sti.',
  'ugyldig-svar': 'Serveren svarte med noe Huske ikke forstår. Kontroller at domenet tilhører Skjold.',
  'ingen-tjeneste': 'Skjold OS oppgir ingen adresse til Huske. Sjekk at Huske er i gang på serveren.',
  serverfeil: 'Serveren har en feil akkurat nå. Prøv igjen om litt.',
  'lagring-feilet': 'Kunne ikke lagre på enheten. Lås opp enheten og prøv igjen.',
  ukjent: 'Innloggingen ble ikke fullført. Prøv igjen.',
}

/** F6: overskrift og forklaring for hver tilstand i søknaden om konto. */
export const SOKNAD: Record<Soknad, [string, string]> = {
  ny: ['Søk om konto', 'Den som eier serveren, godkjenner nye kontoer. Søknaden skriver du hos Skjold.'],
  apnet: ['Fikk du sendt søknaden?', 'Da holder Huske rede på at du venter på svar.'],
  sendt: ['Venter på godkjenning', 'Serveren sier ikke fra til Huske ennå. Prøv å logge inn når du har fått svar.'],
  venter: ['Venter på godkjenning', 'Søknaden ligger hos den som eier serveren.'],
  godkjent: ['Kontoen er godkjent', 'Nå kan du logge inn.'],
  avslatt: ['Søknaden ble avslått', 'Snakk med den som eier serveren før du søker på nytt.'],
  utlopt: ['Søknaden gikk ut på tid', 'Ingen svarte i tide. Du kan sende en ny.'],
}
