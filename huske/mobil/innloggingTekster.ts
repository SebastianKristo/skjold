// Skjold Huske · tekstene skjermene viser for hvert utfall fra innloggingslaget. Hver feil har sin egen melding.
import type { Utfall } from './innloggingKontrakt.ts'

export const MELDING: Record<Exclude<Utfall, 'avbrutt'>, string> = {
  avslatt: 'Innloggingen ble avslått. Prøv igjen, eller be servereieren om tilgang.',
  utlopt: 'Tiden gikk ut før innloggingen ble godkjent. Start på nytt.',
  'feil-kode': 'Koden stemte ikke. Sjekk koden og prøv igjen.',
  'ingen-kontakt': 'Fikk ikke kontakt med serveren. Sjekk adressen og nettforbindelsen.',
  'ingen-tilgang': 'Huske har ikke tilgang på denne serveren. Kontroller apptilgangen i Skjold.',
  'for-mange-forsok': 'For mange forsøk. Vent litt før du prøver igjen.',
  'ugyldig-adresse': 'Skriv et domene som eksempel.no, uten sti.',
  'ugyldig-svar': 'Serveren svarte med noe Huske ikke forstår. Kontroller at domenet tilhører Skjold.',
  'lagring-feilet': 'Kunne ikke lagre på enheten. Lås opp enheten og prøv igjen.',
  ukjent: 'Innloggingen ble ikke fullført. Prøv igjen.',
}
