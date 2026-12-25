import type { Feil } from "./Innlogging";

// Meldingene skjermene viser for hver feil fra innloggingslaget. Én melding per feil.
export const feiltekst: Record<Feil, string> = {
  avslatt: "Innloggingen ble avslått. Prøv igjen.",
  utlopt: "Tiden er ute. Prøv igjen.",
  "feil-kode": "Koden er feil eller brukt. Hent en ny kode.",
  "ingen-kontakt":
    "Fikk ikke kontakt med serveren. Kontroller adressen, sertifikatet og nettverket.",
  "ingen-tilgang": "Glimt har ikke tilgang på denne serveren. Kontakt servereieren.",
  "for-mange": "For mange forsøk. Vent litt og prøv igjen.",
  "ugyldig-adresse": "Skriv inn adressen uten sti.",
  "ugyldig-svar": "Serveren ga et ugyldig svar.",
  "lagring-feilet": "Fikk ikke lagret på enheten. Prøv igjen.",
};
