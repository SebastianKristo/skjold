package no.kristo.skjold.torden.data

/* ---------------- PLASSHOLDER: det som venter på servertråden ----------------
   Skjold-OS/Studio/INNLOGGING.md punkt 11. Tilkoblingen til Skjold Cloud og serverens ruter er ikke ferdig. Alt appen
   må anta om adresser, porter, ruter og tjenestenavn hos Skjold står i denne ene filen. Resten av innloggingslaget og
   skjermene leser bare herfra, så en endring fra servertråden gjøres her uten å røre skjermene.
   En tom rute betyr at funksjonen mangler. Testen InnloggingKontraktTest låser at ingen annen fil har disse verdiene. */

object SkjoldPlassholder {
    /** Navnet Skjold OS kjenner appen under (pair-start, /session/<app>, finn-tjeneste). */
    const val TJENESTENAVN = "torden"

    /** Porten til Torden-tjenesten på Skjold OS. Byttes med et svar fra serveren når den kan oppgi adressen. */
    private const val TJENESTEPORT = 18282

    private fun vert(domene: String) = domene.substringBefore(':')
    private fun rentNavn(domene: String) = !domene.contains(':') && domene.any { it.isLetter() }

    /** Skjold OS: domenet slik brukeren skrev det. */
    fun osAdresse(domene: String) = "https://$domene"

    /** Skjold Cloud: «hjem.» foran domenet, slik appen gjør i dag. Står det der alt, eller er det en IP eller en port, brukes domenet. */
    fun cloudAdresse(domene: String) =
        if (rentNavn(domene) && !domene.startsWith("hjem.")) "https://hjem.$domene" else "https://$domene"

    /** Appens tjeneste på Skjold OS: samme vert med fast port. */
    fun tjenesteAdresse(domene: String) = "https://" + vert(domene) + ":" + TJENESTEPORT

    // ── F1: paring med Skjold OS ──
    const val PAR_START = "/api/pair-start"
    const val PAR_HENT = "/api/pair-claim"
    /** Siden i nettleseren der koden godkjennes. Referansen legges i fragmentet. */
    const val PAR_GODKJENN = "/mobil/Torden"
    const val PAR_FRAGMENT = "pair-"
    /** Første kall mot appens tjeneste med tilgangen fra paringen. */
    const val TJENESTE_OPPSTART = "/api/oppstart"

    // ── F2, F3, F4 og F7: Skjold Cloud finner serveren og viser valget i systemvindu. Tom = mangler ──
    const val RUTE_F2 = "/finn-tjeneste"
    const val RUTE_F3 = "/finn-tjeneste"
    const val RUTE_F4 = "/finn-tjeneste"
    const val RUTE_F7 = "/finn-tjeneste"
    /** F6, opprett konto hos Skjold: ingen rute ennå. */
    const val RUTE_F6 = ""

    // ── F9: trekk tilgangen tilbake ──
    const val RUTE_F9 = "/session/$TJENESTENAVN"
}
