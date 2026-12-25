package no.kristo.skjold.butikk.kjerne

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * Paring mot Skjold OS (mobil-start/MOBIL-OVERLEVERING.md): appen ber om en kode, brukeren godkjenner den i
 * systemnettleseren, og appen henter en tilgang som bare gjelder Torget. Her ligger kontrollen av det brukeren skrev
 * og av svarene, så den kan testes på JVM. Adresser, ruter og tjenestenavn står i [Plassholder].
 * Koder, bevis og tilgang skal aldri logges.
 */
object Paring {
    /** Koden gjelder i tre minutter. */
    const val VARIGHET_MS = 180_000L

    /** Pause mellom hvert forsøk på å hente tilgangen. */
    const val VENT_MS = 2_400L

    private val adresse = Regex("^(?:" + Regex.escape(Plassholder.SKJEMA) + ")?([a-z0-9.-]+)(?::([0-9]{1,5}))?/?$", RegexOption.IGNORE_CASE)
    private val referanse = Regex("[0-9a-f]{32}")
    private val bevis = Regex("[0-9a-f]{64}")
    private val sifre = Regex("[0-9]{6}")
    private val tilgang = Regex("skm_[0-9a-f]{64}")
    private val json = Json { ignoreUnknownKeys = true }

    data class Start(val ref: String, val bevis: String, val kode: String)

    /**
     * Domenet brukeren skrev, som adressen til Skjold OS. Null når teksten har annet enn vert og port: ingen sti,
     * spørring, brukernavn eller ukryptert protokoll.
     */
    fun opphav(tekst: String): String? {
        val treff = adresse.matchEntire(tekst.trim()) ?: return null
        val vert = treff.groupValues[1].lowercase()
        if (vert.startsWith(".") || vert.endsWith(".") || vert.startsWith("-") || ".." in vert) return null
        val port = treff.groupValues[2]
        if (port.isEmpty()) return Plassholder.skjoldOs(vert)
        val nummer = port.toInt()
        if (nummer !in 1..65535) return null
        return Plassholder.skjoldOs(if (nummer == Plassholder.STANDARDPORT) vert else "$vert:$nummer")
    }

    private val vertsnavn = Regex("([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}")

    /**
     * Domenet slik det deles mellom Skjold-appene på enheten: slik brukeren skrev det. Null når det har port, for
     * de andre appene godtar bare vertsnavn.
     */
    fun tilDelt(opphav: String): String? = vert(opphav).takeIf { vertsnavn.matches(it) }

    /** Adressen til Skjold OS fra et domene i det delte lageret. Null når verdien ikke er et vertsnavn. */
    fun fraDelt(domene: String?): String? = domene?.takeIf { vertsnavn.matches(it) }?.let(::opphav)

    /** Domenet (med port) til visning. */
    fun vert(opphav: String): String = opphav.removePrefix(Plassholder.SKJEMA)

    fun startAdresse(opphav: String) = opphav + Plassholder.PARING_START
    fun hentAdresse(opphav: String) = opphav + Plassholder.PARING_HENT
    fun godkjenning(opphav: String, ref: String) = opphav + Plassholder.godkjenning(ref)
    fun tilbakekalling(opphav: String) = opphav + Plassholder.F9_LOGG_UT
    fun opprettKonto(opphav: String): String? = Plassholder.F6_OPPRETT_KONTO?.let { opphav + it }
    fun glemtPassord(opphav: String): String? = Plassholder.F7_GLEMT_PASSORD?.let { opphav + it }
    fun nettleser(opphav: String) = opphav + Plassholder.NETTLESER

    /** Sann når adressen er lokal, så Torget låser seg til serverens egen sertifikatutsteder. */
    fun lokal(opphav: String): Boolean = Plassholder.lokal(vert(opphav))

    fun utsteder(opphav: String) = opphav + Plassholder.UTSTEDER

    /** Tjenestenavnet sendes når appen ber om en kode. */
    fun startKropp(): String = JsonObject(mapOf("app" to JsonPrimitive(Plassholder.TJENESTENAVN))).toString()

    fun hentKropp(start: Start): String =
        JsonObject(mapOf("ref" to JsonPrimitive(start.ref), "proof" to JsonPrimitive(start.bevis))).toString()

    /** Svaret på forespørselen om en kode. Null når noe mangler eller har feil form. */
    fun lesStart(svar: String): Start? {
        val felt = felt(svar) ?: return null
        val ref = felt["ref"] ?: return null
        val proof = felt["proof"] ?: return null
        val kode = felt["code"] ?: return null
        if (!referanse.matches(ref) || !bevis.matches(proof) || !sifre.matches(kode)) return null
        return Start(ref, proof, kode)
    }

    /** Svaret når koden er godkjent: tilgangen, men bare når den er utstedt til Torget og har riktig form. */
    fun lesTilgang(svar: String): String? {
        val felt = felt(svar) ?: return null
        if (felt["app"] != Plassholder.TJENESTENAVN) return null
        return felt["token"]?.takeIf { tilgang.matches(it) }
    }

    /** Minutter og sekunder igjen av kodens levetid, til nedtellingen på skjermen. */
    fun nedtelling(igjenMs: Long): String {
        val sekunder = ((igjenMs.coerceAtLeast(0) + 999) / 1000).toInt()
        return "${sekunder / 60}:${(sekunder % 60).toString().padStart(2, '0')}"
    }

    private fun felt(svar: String): Map<String, String>? {
        val rot = runCatching { json.parseToJsonElement(svar) }.getOrNull() as? JsonObject ?: return null
        return rot.mapNotNull { (navn, verdi) -> (verdi as? JsonPrimitive)?.takeIf { it.isString }?.let { navn to it.content } }.toMap()
    }
}
