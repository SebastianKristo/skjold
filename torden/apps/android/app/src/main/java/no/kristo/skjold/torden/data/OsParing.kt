package no.kristo.skjold.torden.data

import android.net.Uri
import android.os.SystemClock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/* ---------------- Skjold Torden: paring mot Skjold OS ----------------
   Appen ber Skjold OS om en kode, brukeren godkjenner den i systemnettleseren, og appen henter tilgangen for
   Torden. Adressene og rutene står i SkjoldPlassholder.kt.
   Passordet til kontoen er aldri innom appen. Bare ref står i lenken. Koder, bevis og tilgang logges ikke. */

object OsParing {
    private const val APP = SkjoldPlassholder.TJENESTENAVN
    private const val GYLDIG_MS = 180_000L

    class Utfordring internal constructor(
        internal val base: String,
        internal val domene: String,
        internal val ref: String,
        internal val bevis: String,
        val kode: String,
        /** Siden i Skjold OS der koden skrives inn. */
        val lenke: Uri,
        /** Utløper (SystemClock.elapsedRealtime). */
        val frist: Long,
    ) {
        /** Adressen brukeren skal kjenne igjen i nettleseren. */
        val visning: String get() = lenke.authority ?: domene
        val sekunderIgjen: Int get() = ((frist - SystemClock.elapsedRealtime()) / 1000).toInt().coerceAtLeast(0)
    }

    /** Svaret fra Skjold OS var ikke 200 eller 202. Bare statusen tas med, aldri innholdet. */
    class ParingFeil(val status: Int, val fase: Fase) : Exception()
    enum class Fase { START, HENT, TJENESTE }

    private suspend fun kall(url: String, fase: Fase, kropp: JSONObject? = null, tilgang: String? = null, metode: String? = null): String = withContext(Dispatchers.IO) {
        val c = URL(url).openConnection() as HttpsURLConnection
        try {
            // Følg aldri en omdirigering: tilgangen skal bare til serveren brukeren valgte.
            c.instanceFollowRedirects = false
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            c.setRequestProperty("Accept", "application/json")
            if (tilgang != null) c.setRequestProperty("Authorization", "Bearer $tilgang")
            if (metode != null) c.requestMethod = metode
            if (kropp != null) {
                c.requestMethod = "POST"
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(kropp.toString().toByteArray()) }
            }
            val status = c.responseCode
            if (status != 200 && status != 202) throw ParingFeil(status, fase)
            c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
    }

    /** Ber Skjold OS om en kode. Kaster ved nettfeil eller ugyldig svar. */
    suspend fun start(domene: String): Utfordring {
        val base = SkjoldPlassholder.osAdresse(domene)
        val svar = JSONObject(kall(base + SkjoldPlassholder.PAR_START, Fase.START, JSONObject().put("app", APP)))
        val ref = svar.getString("ref")
        require(ref.matches(Regex("[0-9a-f]{32}")))
        val bevis = svar.getString("proof")
        val kode = svar.getString("code")
        require(kode.matches(Regex("[0-9]{6}")))
        val lenke = Uri.parse(base + SkjoldPlassholder.PAR_GODKJENN).buildUpon().fragment(SkjoldPlassholder.PAR_FRAGMENT + ref).build()
        return Utfordring(base, domene, ref, bevis, kode, lenke, SystemClock.elapsedRealtime() + GYLDIG_MS)
    }

    /** Spør én gang om koden er godkjent. True når Torden er logget inn. False betyr «vent og spør igjen». */
    suspend fun hent(u: Utfordring): Boolean {
        val svar = JSONObject(kall(u.base + SkjoldPlassholder.PAR_HENT, Fase.HENT, JSONObject().put("ref", u.ref).put("proof", u.bevis)))
        if (!svar.has("token")) return false
        val tilgang = svar.getString("token")
        require(svar.getString("app") == APP && tilgang.matches(Regex("skm_[a-f0-9]{64}")))
        val tjeneste = SkjoldPlassholder.tjenesteAdresse(u.domene)
        val oppstart = JSONObject(kall(tjeneste + SkjoldPlassholder.TJENESTE_OPPSTART, Fase.TJENESTE, tilgang = tilgang))
        require(oppstart.optJSONObject("bruker") != null)
        lagret = Konto.studioLogin(tjeneste, tilgang, u.domene)
        Torden.start()
        return true
    }

    /** False når den siste tilgangen ikke lot seg lagre sikkert. */
    @Volatile var lagret = true
        private set

    /** Trekker tilgangen tilbake på Skjold OS (F9). Svaret avgjør ingenting: appen sletter lokalt uansett. */
    suspend fun trekkTilbake(domene: String, tilgang: String) {
        try { kall(SkjoldPlassholder.osAdresse(domene) + SkjoldPlassholder.RUTE_F9, Fase.TJENESTE, tilgang = tilgang, metode = "DELETE") } catch (_: Exception) { }
    }
}
