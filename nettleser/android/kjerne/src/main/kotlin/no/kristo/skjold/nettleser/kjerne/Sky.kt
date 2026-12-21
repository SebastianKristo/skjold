package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** Svar fra Skjold Cloud: status og JSON (eller null). */
data class SkySvar(val status: Int, val json: JsonObject?)

/** Feil fra Skjold Cloud. status 0 = ingen kontakt. */
class SkyFeil(val status: Int, melding: String) : Exception(melding)

/** Transporten kan byttes ut i testene. */
fun interface Transport {
    fun kall(metode: String, url: String, hoder: Map<String, String>, kropp: String?): Pair<Int, String>
}

/** Vanlig HTTPS med HttpURLConnection. Ingen informasjonskapsler, ingen hurtigbuffer. */
object HttpTransport : Transport {
    override fun kall(metode: String, url: String, hoder: Map<String, String>, kropp: String?): Pair<Int, String> {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = metode
            c.connectTimeout = 15_000
            c.readTimeout = 30_000
            c.useCaches = false
            for ((k, v) in hoder) c.setRequestProperty(k, v)
            if (kropp != null) {
                c.doOutput = true
                c.outputStream.use { it.write(kropp.toByteArray(Charsets.UTF_8)) }
            }
            val status = c.responseCode
            val strom = if (status >= 400) c.errorStream else c.inputStream
            val tekst = strom?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
            return status to tekst
        } finally {
            c.disconnect()
        }
    }
}

/** Blokken i Cloud: data (kan mangle med ?bare=meta), tid og enheten som skrev den. */
data class SkyBlokk(val data: String?, val t: Long, val enhet: String?)

data class KobleStart(val kode: String, val hemmelig: String, val utloper: Long)

data class KobleToken(val token: String, val epost: String, val enhet: String)

/** Klienten for synk-API-et i nettleser/docs/KONTRAKT.md. Samme kall som nettleser/utvidelse/lib/sky.js. */
class Sky(base: String, private val token: String?, private val transport: Transport = HttpTransport) {
    private val base = base.trimEnd('/')

    private fun kall(metode: String, sti: String, kropp: JsonObject? = null, godta: Set<Int> = emptySet()): SkySvar {
        if (base.isBlank()) throw SkyFeil(0, "Velg Skjold-domene først.")
        val hoder = linkedMapOf("Accept" to "application/json")
        if (token != null) hoder["Authorization"] = "Bearer $token"
        if (kropp != null) hoder["Content-Type"] = "application/json"
        val (status, tekst) = try {
            transport.kall(metode, base + sti, hoder, kropp?.toString())
        } catch (e: IOException) {
            throw SkyFeil(0, "Får ikke kontakt med Skjold Cloud")
        }
        val json = try { Innhold.json.parseToJsonElement(tekst).jsonObject } catch (e: Exception) { null }
        if (status in 200..299 || status in godta) return SkySvar(status, json)
        val melding = when (status) {
            401 -> "Enheten er ikke koblet til lenger"
            403 -> "Ingen tilgang"
            410 -> "Koden er utløpt eller avvist"
            413 -> "For mye data"
            else -> "Skjold Cloud svarte $status"
        }
        throw SkyFeil(status, melding)
    }

    private fun JsonObject.tekst(navn: String) = (this[navn] as? JsonPrimitive)?.contentOrNull
    private fun JsonObject.tall(navn: String) = (this[navn] as? JsonPrimitive)?.longOrNull

    // ---------- kobling ----------

    fun start(navn: String): KobleStart {
        val j = kall("POST", "/api/nettleser/koble/start", buildJsonObject { put("navn", navn) }).json
            ?: throw SkyFeil(0, "Tomt svar fra Skjold Cloud")
        return KobleStart(j.tekst("kode") ?: "", j.tekst("hemmelig") ?: "", j.tall("utloper") ?: 0)
    }

    /** null mens brukeren ikke har godkjent ennå (202). Kaster SkyFeil(410) ved avvist eller utløpt kode. */
    fun token(kode: String, hemmelig: String): KobleToken? {
        val r = kall("POST", "/api/nettleser/koble/token", buildJsonObject { put("kode", kode); put("hemmelig", hemmelig) }, setOf(202))
        val j = r.json
        if (r.status != 200 || j == null || j.tekst("token").isNullOrEmpty()) return null
        return KobleToken(j.tekst("token")!!, j.tekst("epost") ?: "", j.tekst("enhet") ?: "")
    }

    // ---------- synk ----------

    fun meg(): JsonObject? = kall("GET", "/api/nettleser/meg").json

    fun data(bareMeta: Boolean = false): Map<String, SkyBlokk> {
        val j = kall("GET", "/api/nettleser/data" + if (bareMeta) "?bare=meta" else "").json ?: return emptyMap()
        val blokker = j["blokker"] as? JsonObject ?: return emptyMap()
        return blokker.mapNotNull { (navn, v) ->
            val o = v as? JsonObject ?: return@mapNotNull null
            navn to SkyBlokk(o.tekst("data"), o.tall("t") ?: 0, o.tekst("enhet"))
        }.toMap()
    }

    sealed interface Lagret {
        data class Ok(val t: Long) : Lagret
        data class Konflikt(val t: Long?) : Lagret
    }

    /** PUT med `forrige` = tiden vi sist så. 409 betyr at noen andre har skrevet: hent, flett og prøv igjen. */
    fun lagre(navn: String, data: String, forrige: Long?): Lagret {
        val kropp = buildJsonObject {
            put("data", data)
            if (forrige != null && forrige > 0) put("forrige", forrige)
        }
        val r = kall("PUT", "/api/nettleser/data/" + URLEncoder.encode(navn, "UTF-8").replace("+", "%20"), kropp, setOf(409))
        val t = r.json?.tall("t")
        return if (r.status == 409) Lagret.Konflikt(t) else Lagret.Ok(t ?: System.currentTimeMillis())
    }

    fun kobleFra() {
        kall("DELETE", "/api/nettleser/token")
    }

    companion object {
        const val STANDARD = ""

        fun koblingsside(base: String, kode: String): String =
            base.trimEnd('/') + "/nettleser/koble?kode=" + URLEncoder.encode(kode, "UTF-8")
    }
}

