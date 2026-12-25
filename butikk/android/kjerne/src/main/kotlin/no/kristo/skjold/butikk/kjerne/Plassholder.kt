package no.kristo.skjold.butikk.kjerne

/**
 * PLASSHOLDER: alt i innloggingen som venter på servertråden (Skjold-OS/Studio/INNLOGGING.md punkt 11).
 *
 * Adresseregler, porter, Skjold-ruter og tjenestenavn står her og ingen andre steder. Resten av innloggingslaget og
 * skjermene leser bare herfra, og PlassholderTest passer på det. Når servertråden har bestemt formen, rettes
 * verdiene i denne filen uten at skjermene røres. En tom verdi (null) betyr at funksjonen mangler.
 */
object Plassholder {
    /** PLASSHOLDER: navnet Skjold OS kjenner tjenesten under. Serveren har ikke Torget i tjenestelista ennå. */
    const val TJENESTENAVN = "torget"

    /** PLASSHOLDER: appnavnet i adressen der koden godkjennes. */
    const val APPNAVN = "Torget"

    /** Skjold-domenet nås bare kryptert. */
    const val SKJEMA = "https://"

    /** Porten som ikke trenger å stå i adressen. */
    const val STANDARDPORT = 443

    /**
     * PLASSHOLDER: adressen til Skjold OS regnet ut fra domenet. Torget bruker domenet slik brukeren skrev det (med
     * port når den er oppgitt) og setter ingenting foran.
     */
    fun skjoldOs(domene: String): String = SKJEMA + domene

    /** PLASSHOLDER: adressen til Skjold Cloud. I Torget er det samme sted som Skjold OS til servertråden sier noe annet. */
    fun skjoldCloud(domene: String): String = skjoldOs(domene)

    /** PLASSHOLDER: Torget har ingen egen tjeneste hos Skjold ennå, så det finnes verken adresse eller fast port. */
    val TJENESTEPORT: Int? = null

    fun tjeneste(@Suppress("UNUSED_PARAMETER") domene: String): String? = null

    /** F1 Logg inn med Skjold: paringen som finnes i dag. */
    const val PARING_START = "/api/pair-start"
    const val PARING_HENT = "/api/pair-claim"

    /** Siden i Skjold OS der brukeren skriver koden. Bare referansen står i lenken, aldri bevis eller kode. */
    fun godkjenning(ref: String) = "/mobil/$APPNAVN#pair-$ref"

    /** Innloggingen i nettleseren uten paring, for servere som ikke kjenner Torget ennå. */
    const val NETTLESER = "/mobil/$APPNAVN#connect"

    /**
     * PLASSHOLDER: sertifikatlåsing på lokal adresse. Serveren oppgir kjennemerket til sin egen utsteder på
     * [TILLIT] og leverer utstedersertifikatet på [UTSTEDER].
     */
    const val TILLIT = "/api/trust"
    const val UTSTEDER = "/skjold-ca.crt"

    private val privatAdresse = Regex("(10|127)(\\.[0-9]{1,3}){3}|192\\.168(\\.[0-9]{1,3}){2}|169\\.254(\\.[0-9]{1,3}){2}|172\\.(1[6-9]|2[0-9]|3[01])(\\.[0-9]{1,3}){2}")

    /**
     * PLASSHOLDER: hva som er en lokal adresse. Privat IP-adresse, «localhost» og navn som slutter på «.local».
     * Bare der låser Torget seg til utstederen. På eget domene gjelder vanlig sertifikatkontroll.
     */
    fun lokal(domene: String): Boolean {
        val vert = domene.substringBefore(':').lowercase()
        return vert == "localhost" || vert.endsWith(".local") || privatAdresse.matches(vert)
    }

    /** PLASSHOLDER: F2 Passnøkkel, F3 QR-kode og F4 Passord og tofaktor. Skjold har ingen ruter for dem ennå. */
    val F2_PASSNOKKEL: String? = null
    val F3_QR: String? = null
    val F4_PASSORD: String? = null

    /** PLASSHOLDER: F6 Opprett konto og F7 Glemt passord åpner forsiden til Skjold OS i nettleseren til rutene finnes. */
    val F6_OPPRETT_KONTO: String? = "/"
    val F7_GLEMT_PASSORD: String? = "/"

    /** PLASSHOLDER: sann når F6 og F7 kan kalles fra appen. Nå åpnes sidene over i nettleseren. */
    const val KONTO_I_APPEN = false

    /** PLASSHOLDER: F9 Logg ut. Enheten trekker sin egen tilgang tilbake med DELETE hit. Venter på bekreftelse. */
    const val F9_LOGG_UT = "/session/$TJENESTENAVN"
}
