import type { Feilkode } from "./SkjoldAuth";

// Tekstene skjermene viser for hver feil fra innloggingslaget. Én melding per feil.
export const feiltekst: Record<Feilkode, string> = {
  avslatt: "Skjold avslo forespørselen. Sjekk adressen og prøv igjen.",
  utlopt: "Tiden gikk ut. Start innloggingen på nytt.",
  "feil-kode": "Koden stemmer ikke. Prøv igjen.",
  "ingen-kontakt": "Fikk ikke kontakt. Sjekk adressen, HTTPS-sertifikatet og nettet.",
  "ingen-tilgang": "Kontoen har ikke tilgang til Skjold Finans.",
  "for-mange": "For mange forsøk. Vent litt før du prøver igjen.",
  "ugyldig-adresse": "Bruk et domenenavn eller en lokal IP-adresse med port.",
  "ugyldig-svar": "Serveren svarte med noe appen ikke forstår. Prøv igjen.",
  "lagring-feilet": "Kunne ikke lagre på enheten. Prøv igjen.",
  "ikke-stottet": "Denne Finans-serveren må oppdateres for Skjold Finans.",
  "slatt-av": "Skjold-innlogging er slått av på serveren.",
  "ikke-pa-enheten": "Innlogging med Skjold OS krever appen på iPhone, iPad eller Android.",
  "feil-kjennemerke":
    "Serveren kan ikke vise at den er den samme som før. Ingenting er sendt. Koble til på nytt med kode.",
  "ingen-tjeneste": "Skjold OS oppgir ingen adresse til Finans. Sjekk at Finans er i gang på serveren.",
};
