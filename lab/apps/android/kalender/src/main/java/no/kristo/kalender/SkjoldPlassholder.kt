package no.kristo.kalender

import no.kristo.felles.nett.LokaltNett
import org.json.JSONObject

/**
 * PLASSHOLDER. Alt i innloggingen som venter på servertråden for Skjold OS og Skjold Cloud (kontraktens punkt 11 i
 * Skjold-OS/Studio/INNLOGGING.md). Når servertråden er klar, rettes verdiene her, og bare her: resten av
 * innloggingslaget og skjermene leser adresser, porter og ruter fra denne filen. SkjoldInnloggingTest låser det.
 *
 * En tom rute betyr at funksjonen mangler hos Skjold. Laget melder den da som «mangler», og skjermen viser valget som i dag.
 */
internal object SkjoldPlassholder {
    /** Navnet Kalender har som tjeneste hos Skjold OS. */
    const val TJENESTE = "kalender"

    /** Navnet i adressen der brukeren godkjenner paringen. */
    const val MOBILNAVN = "Kalender"

    /** Porten til Kalender-tjenesten på eldre Skjold OS, som ikke oppgir adressen i svaret fra paringen. */
    private const val TJENESTEPORT = 18585

    /** Adressen til Skjold OS: domenet slik brukeren skrev det, med https. */
    fun skjoldOs(domene: String): String = domene

    /**
     * Adressene der Skjold OS kan svare: slik brukeren skrev det, så «sky.» foran domenet (OS-027). En IP-adresse, et
     * lokalt navn og en adresse med port er hele adressen. Skjold OS kjennes igjen på [TILLIT].
     */
    fun osKandidater(domene: String): List<String> {
        val vert = domene.removePrefix("https://")
        val hel = ':' in vert || vert.startsWith("sky.") || vert.none { it.isLetter() } || LokaltNett.lokalVert(vert)
        return if (hel) listOf(skjoldOs(domene)) else listOf(skjoldOs(domene), "https://sky.$vert")
    }

    /** Svaret fra [TILLIT] på Skjold OS: null, eller et objekt med pin, short og issuer. */
    fun erTillit(svar: String): Boolean {
        if (svar.trim() == "null") return true
        val o = runCatching { JSONObject(svar) }.getOrNull() ?: return false
        return gyldigKjennemerke(o.opt("pin") as? String) && o.opt("short") is String && o.opt("issuer") is String
    }

    /** Adressen til Skjold Cloud. Kalender skiller ikke Cloud fra OS i dag. */
    fun skjoldCloud(domene: String): String = skjoldOs(domene)

    /**
     * Adressene til Kalender-tjenesten, i den rekkefølgen de prøves. [adresser] er «addresses» fra [PAR_KRAV]: local på
     * hjemmenettet, external utenfra. Den som ligner adressen til Skjold OS ([os]) prøves først. Tom liste betyr at
     * serveren ikke har noen. Bare eldre servere mangler feltet: der svarer tjenesten på samme vert med fast port.
     */
    fun tjenester(os: String, adresser: JSONObject?): List<String> {
        val vert = os.removePrefix("https://").substringBefore(':')
        if (adresser == null) return listOf("https://$vert:$TJENESTEPORT")
        val lokal = (adresser.opt("local") as? String)?.let(::skjoldOsOrigin)
        val ute = (adresser.opt("external") as? String)?.let(::skjoldOsOrigin)
        return (if (LokaltNett.lokalVert(vert)) listOf(lokal, ute) else listOf(ute, lokal)).filterNotNull().distinct()
    }

    /** F1: paringen. */
    const val PAR_START = "/api/pair-start"
    const val PAR_KRAV = "/api/pair-claim"
    const val PAR_PREFIKS = "/api/pair-"
    const val PAR_GODKJENN = "/mobil/$MOBILNAVN"
    const val PAR_FRIST_MS = 180_000L

    /** F8: hvem tilgangen gjelder, hos Kalender-tjenesten. */
    const val MEG = "/studio/me"

    /** F9: trekker tilgangen tilbake hos Skjold OS. */
    const val LOGG_UT = "/session/$TJENESTE"

    /** Google Kalender: Skjold OS har koblingen til Google, og svarer på vegne av den (POST, med tilgangen fra paringen). */
    const val GOOGLE = "/api/app-gcal"

    /** Starten på feilen Skjold OS svarer med når brukeren ikke har koblet til Google. */
    const val GOOGLE_IKKE_KOBLET = "Google Kalender er ikke koblet til"

    /** Sertifikatlåsing: kjennemerket til installasjonens utsteder, og utstedersertifikatet. */
    const val TILLIT = "/api/trust"
    const val UTSTEDER = "/skjold-ca.crt"

    /** Lokal adresse, der appen låser seg til installasjonens utsteder: privat IPv4-adresse eller skjold.local. */
    fun lokalAdresse(vert: String): Boolean {
        val v = vert.lowercase().trimEnd('.')
        if (v == "skjold.local") return true
        val d = v.split('.').map { it.toIntOrNull() ?: return false }
        if (d.size != 4 || d.any { it !in 0..255 }) return false
        return d[0] == 10 || (d[0] == 172 && d[1] in 16..31) || (d[0] == 192 && d[1] == 168)
    }

    /** F2, F3, F4: finnes ikke hos Skjold ennå. */
    const val PASSNOKKEL = ""
    const val QR_KODE = ""
    const val PASSORD = ""

    /** F6, F7: stien på Skjold OS som åpnes i nettleseren. Tom sti er forsiden. */
    const val OPPRETT_KONTO = ""
    const val GLEMT_PASSORD = ""
}
