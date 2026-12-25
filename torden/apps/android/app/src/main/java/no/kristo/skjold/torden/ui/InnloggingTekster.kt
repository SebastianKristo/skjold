package no.kristo.skjold.torden.ui

import no.kristo.skjold.torden.data.InnloggingKontrakt.Feil

/** Meldingen brukeren ser for hver feil fra innloggingslaget. Hver feil har sin egen. */
fun innloggingsmelding(feil: Feil): String = when (feil) {
    Feil.AVSLATT -> "Innloggingen ble avslått. Kontroller det du skrev, eller prøv igjen."
    Feil.UTLOPT -> "Koden er utløpt. Prøv igjen."
    Feil.FEIL_KODE -> "Koden er feil. Prøv igjen."
    Feil.INGEN_KONTAKT -> "Får ikke kontakt med serveren. Sjekk adressen, sertifikatet og nettet."
    Feil.IKKE_TILGANG -> "Kontoen har ikke tilgang til Torden."
    Feil.FOR_MANGE_FORSOK -> "For mange forsøk. Vent litt og prøv igjen."
    Feil.UGYLDIG_ADRESSE -> "Skriv et domene uten sti, for eksempel sky.eksempel.no. Uten HTTPS virker bare adresser på lokalnettet."
    Feil.UGYLDIG_SVAR -> "Serveren svarte med noe appen ikke forstår. Sjekk at domenet er riktig."
    Feil.UKJENT_UTSTEDER -> "Serverens kjennemerke stemmer ikke. Appen sender ingenting. Sjekk at du er på riktig nett, og koble til på nytt med kode."
    Feil.LAGRING_FEILET -> "Du er logget inn, men tilgangen kunne ikke lagres sikkert. Du må logge inn igjen neste gang."
}
