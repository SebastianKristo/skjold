package no.kristo.skjold.torden.data

import android.net.Uri
import android.os.SystemClock
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLSocketFactory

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
        /** Utstederens kjennemerke og sertifikat (DER) på lokal adresse. Null når serveren ikke har egen utsteder. */
        internal val pin: String? = null,
        internal val utsteder: ByteArray? = null,
    ) {
        /** «Serverens kjennemerke» slik nettleseren viser det, eller null. */
        val kjennemerke: String? get() = Sertifikatlas.kort(pin)
        /** Adressen brukeren skal kjenne igjen i nettleseren. */
        val visning: String get() = lenke.authority ?: domene
        val sekunderIgjen: Int get() = ((frist - SystemClock.elapsedRealtime()) / 1000).toInt().coerceAtLeast(0)
    }

    /** Svaret fra Skjold OS var ikke 200 eller 202. Bare statusen tas med, aldri innholdet. */
    class ParingFeil(val status: Int, val fase: Fase) : Exception()
    enum class Fase { START, HENT, TJENESTE }

    /** Utstederen stemmer ikke med kjennemerket serveren oppga. Appen stopper og sender ingenting mer. */
    class UtstederFeil : Exception()

    private suspend fun kall(url: String, fase: Fase, kropp: JSONObject? = null, tilgang: String? = null, metode: String? = null, las: SSLSocketFactory? = null): String = withContext(Dispatchers.IO) {
        val c = URL(url).openConnection() as HttpsURLConnection
        try {
            // Med lås godtas bare installasjonens utsteder. Uten gjelder vanlig sertifikatkontroll.
            (las ?: Konto.las(url))?.let { c.sslSocketFactory = it }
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
        val frist = SystemClock.elapsedRealtime() + GYLDIG_MS
        // Lokal adresse med egen utsteder: hent utstedersertifikatet og regn ut kjennemerket selv, så brukeren kan
        // sammenligne med nettleseren. Stemmer det ikke med det serveren oppga, stopper appen.
        val oppgitt = pinFra(svar)
        if (!Sertifikatlas.skalLases(domene.substringBefore(':'), oppgitt)) return Utfordring(base, domene, ref, bevis, kode, lenke, frist)
        val der = Sertifikatlas.sertifikat(bytes(base + SkjoldPlassholder.RUTE_UTSTEDER)).encoded
        if (Sertifikatlas.pin(der) != oppgitt) throw UtstederFeil()
        return Utfordring(base, domene, ref, bevis, kode, lenke, frist, oppgitt, der)
    }

    private fun pinFra(svar: JSONObject): String? = svar.optJSONObject("trust")?.optString("pin")?.takeIf { Sertifikatlas.gyldigPin(it) }

    /** Henter en liten fil med vanlig sertifikatkontroll. */
    private suspend fun bytes(url: String): ByteArray = withContext(Dispatchers.IO) {
        val c = URL(url).openConnection() as HttpsURLConnection
        try {
            c.instanceFollowRedirects = false
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            if (c.responseCode != 200) throw ParingFeil(c.responseCode, Fase.START)
            c.inputStream.use { inn -> inn.readNBytesMaks(64 * 1024) }
        } finally {
            c.disconnect()
        }
    }

    private fun java.io.InputStream.readNBytesMaks(maks: Int): ByteArray {
        val ut = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        while (true) {
            val n = read(buffer)
            if (n < 0) break
            ut.write(buffer, 0, n)
            if (ut.size() > maks) throw ParingFeil(0, Fase.START)
        }
        return ut.toByteArray()
    }

    /** Spør én gang om koden er godkjent. True når Torden er logget inn. False betyr «vent og spør igjen». */
    suspend fun hent(u: Utfordring): Boolean {
        val svar = JSONObject(kall(u.base + SkjoldPlassholder.PAR_HENT, Fase.HENT, JSONObject().put("ref", u.ref).put("proof", u.bevis)))
        if (!svar.has("token")) return false
        val tilgang = svar.getString("token")
        require(svar.getString("app") == APP && tilgang.matches(Regex("skm_[a-f0-9]{64}")))
        // Kjennemerket i svaret skal være det brukeren så sammen med koden.
        val pin = pinFra(svar)
        if (u.pin != null && pin != null && pin != u.pin) throw UtstederFeil()
        val las = if (u.pin != null && u.utsteder != null) Sertifikatlas.fabrikk(u.pin, u.utsteder) ?: throw UtstederFeil() else null
        val tjeneste = SkjoldPlassholder.tjenesteAdresse(u.domene)
        val oppstart = try {
            JSONObject(kall(tjeneste + SkjoldPlassholder.TJENESTE_OPPSTART, Fase.TJENESTE, tilgang = tilgang, las = las))
        } catch (e: javax.net.ssl.SSLHandshakeException) {
            if (las != null) throw UtstederFeil() else throw e
        }
        require(oppstart.optJSONObject("bruker") != null)
        lagret = Konto.studioLogin(tjeneste, tilgang, u.domene, u.pin, u.utsteder)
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
