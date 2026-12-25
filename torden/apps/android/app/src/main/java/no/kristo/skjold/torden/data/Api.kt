package no.kristo.skjold.torden.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/* ---------------- Skjold Torden: nettet og kontoen ----------------
   Med innlogging snakker appen med eierens egen Torden-server (torden/, docs/KONTRAKT.md). Uten innlogging (ingen
   serveradresse) svarer værlaget i appen på de samme rutene (Lokal.kt), og henter rett fra MET og Open-Meteo.
   Innloggingen er økt-informasjonskapselen «torden_okt» som serveren setter. Appen tar vare på den i appens egne
   innstillinger (ikke med i sikkerhetskopier) og sender den selv på hvert kall. Som i iOS-appen (TordenAPI.swift). */

class TordenFeil(val melding: String, val status: Int = 0) : Exception(melding) {
    val ikkeInnlogget: Boolean get() = status == 401
}

/** Lagret lokalt: serveradressen, økten, enhetene og det valgte stedet. */
object Konto {
    const val OKT_NAVN = "torden_okt"
    private lateinit var p: SharedPreferences

    fun start(c: Context) {
        if (::p.isInitialized) return
        p = c.getSharedPreferences("torden", Context.MODE_PRIVATE)
        // Tilgangen fra paringen ligger kryptert (Tilgangslager.kt), så den overlever at appen startes på nytt.
        try {
            val lagret = JSONObject(Tilgangslager.les(p) ?: return)
            val origin = lagret.getString("origin")
            val token = lagret.getString("token")
            if (origin == adresse && token.matches(Regex("skm_[0-9a-f]{64}"))) {
                studio = origin to token
                studioDomene = lagret.optString("domene")
                // Låsen til utstederen følger tilgangen. Lar den seg ikke lese, brukes ikke tilgangen.
                val pin = lagret.optString("pin")
                if (pin.isNotEmpty()) {
                    val der = android.util.Base64.decode(lagret.optString("utsteder"), android.util.Base64.NO_WRAP)
                    val fabrikk = Sertifikatlas.fabrikk(pin, der)
                    if (fabrikk == null) { studio = null; studioDomene = "" } else { studioPin = pin; studioLas = fabrikk }
                }
            }
        } catch (_: Exception) { }
    }

    @Volatile private var studio: Pair<String,String>? = null
    /** Skjold-domenet tilgangen ble paret mot. Brukes når tilgangen trekkes tilbake. */
    @Volatile var studioDomene: String = ""
        private set

    /** Tar i bruk tilgangen fra paringen. False når den ikke lot seg lagre sikkert (da gjelder den til appen lukkes). */
    fun studioLogin(origin:String, token:String, domene:String = "", pin:String? = null, utsteder:ByteArray? = null): Boolean {
        require(origin.startsWith("https://") && token.matches(Regex("skm_[0-9a-f]{64}")))
        val fabrikk = if (pin != null && utsteder != null) requireNotNull(Sertifikatlas.fabrikk(pin, utsteder)) else null
        adresse=origin
        studio=origin to token
        studioDomene=domene
        studioPin=if (fabrikk != null) pin else null
        studioLas=fabrikk
        val j = JSONObject().put("origin", origin).put("token", token).put("domene", domene)
        if (fabrikk != null) j.put("pin", pin).put("utsteder", android.util.Base64.encodeToString(utsteder, android.util.Base64.NO_WRAP))
        return Tilgangslager.lagre(p, j.toString())
    }

    /** Kjennemerket til utstederen tilgangen er låst til, eller null. Lagres sammen med tilgangen og deles ikke. */
    @Volatile var studioPin: String? = null
        private set
    @Volatile private var studioLas: javax.net.ssl.SSLSocketFactory? = null

    /** Låsen for en adresse: bare når appen er låst til en utsteder, og adressen er samme vert som paringen. */
    fun las(url: String): javax.net.ssl.SSLSocketFactory? {
        val f = studioLas ?: return null
        val vert = try { java.net.URI(url).host } catch (_: Exception) { null } ?: return null
        return if (vert.equals(studioDomene.substringBefore(':'), ignoreCase = true)) f else null
    }
    fun studioTilgang():String? = studio?.second
    private fun glemStudio() {
        studio=null; studioDomene=""; studioPin=null; studioLas=null
        if (::p.isInitialized) Tilgangslager.lagre(p, null)
    }
    fun studioToken(url:String):String? = studio?.takeIf { url.startsWith(it.first+"/") && adresse==it.first }?.second

    var adresse: String
        get() = p.getString("server", "") ?: ""
        set(v) { glemStudio(); p.edit().putString("server", v).apply() }

    /** Forrige serveradresse, så den står ferdig utfylt når brukeren logger inn igjen. */
    var forrigeAdresse: String
        get() = p.getString("server.forrige", "") ?: ""
        set(v) = p.edit().putString("server.forrige", v).apply()

    /** Appen på egen hånd: ingen Torden-server, været hentes i appen, stedene lagres på enheten. */
    val lokal: Boolean get() = adresse.isEmpty()

    var okt: String?
        get() = p.getString("okt:$adresse", null)
        set(v) {
            glemStudio()
            if (v.isNullOrEmpty()) p.edit().remove("okt:$adresse").apply() else p.edit().putString("okt:$adresse", v).apply()
        }

    var fahrenheit: Boolean
        get() = p.getBoolean("fahrenheit", false)
        set(v) = p.edit().putBoolean("fahrenheit", v).apply()

    var kmt: Boolean
        get() = p.getBoolean("kmt", false)
        set(v) = p.edit().putBoolean("kmt", v).apply()

    var valgtSted: String
        get() = p.getString("sted", "") ?: ""
        set(v) = p.edit().putString("sted", v).apply()

    var posisjon: Boolean
        get() = p.getBoolean("posisjon", false)
        set(v) = p.edit().putBoolean("posisjon", v).apply()
}

enum class Protokoll(val navn: String) { AUTO("Auto"), HTTPS("HTTPS"), HTTP("HTTP") }

object Api {
    /** Brukes mot kartflisene (OpenStreetMap krever en tydelig User-Agent). Ingen e-post, bare en lenke til repoet. */
    const val USER_AGENT = "SkjoldTorden-Android/1.0 (+https://github.com/SebastianKristo/skjold)"

    /** Rydder adressen: uten skråstrek til slutt. */
    fun rydd(s: String): String = s.trim().trimEnd('/')

    /** Kandidatene for en adresse brukeren har skrevet. Auto: HTTPS, så HTTP, så HTTP på port 8282. */
    fun kandidater(skrevet: String, protokoll: Protokoll, port: String): List<String> {
        var t = rydd(skrevet)
        if (t.isEmpty()) return emptyList()
        val lav = t.lowercase()
        if (lav.startsWith("http://") || lav.startsWith("https://")) return listOf(t)
        val pt = port.trim()
        if (pt.isNotEmpty() && !t.contains(":")) t += ":$pt"
        return when (protokoll) {
            Protokoll.HTTPS -> listOf("https://$t")
            Protokoll.HTTP -> listOf("http://$t")
            Protokoll.AUTO -> buildList {
                add("https://$t"); add("http://$t")
                if (!t.contains(":")) add("http://$t:8282")
            }
        }
    }

    /** Prøver kandidatene og gir den første som svarer som en Torden-server. */
    suspend fun finnServer(kandidater: List<String>): String? = withContext(Dispatchers.IO) {
        for (k in kandidater) {
            try {
                val c = (URL("$k/api/health").openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6000; readTimeout = 6000
                    setRequestProperty("Accept", "application/json")
                }
                val kode = c.responseCode
                val tekst = if (kode == 200) c.inputStream.bufferedReader().use { it.readText() } else ""
                c.disconnect()
                if (kode == 200 && JSONObject(tekst).optString("app") == "torden") return@withContext k
            } catch (_: Exception) {
            }
        }
        null
    }

    fun url(sti: String, q: Map<String, String> = emptyMap()): String {
        val b = StringBuilder(Konto.adresse).append(sti)
        if (q.isNotEmpty()) {
            b.append(if (sti.contains('?')) '&' else '?')
            b.append(q.entries.sortedBy { it.key }.joinToString("&") { enc(it.key) + "=" + enc(it.value) })
        }
        return b.toString()
    }

    fun enc(s: String): String = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

    /** Ett kall. Svaret er JSONObject, JSONArray eller null (tomt svar). */
    private const val UTSTEDER_STEMMER_IKKE = "Serverens kjennemerke stemmer ikke lenger. Appen sender ingenting. Logg ut og koble til på nytt med kode."

    private suspend fun utfor(metode: String, adresse: String, kropp: JSONObject?, tidsfrist: Int = 25000): Any? =
        withContext(Dispatchers.IO) {
            val c: HttpURLConnection
            try {
                c = URL(adresse).openConnection() as HttpURLConnection
            } catch (e: Exception) {
                throw TordenFeil("Ugyldig serveradresse.")
            }
            // Låst til installasjonens utsteder: bare den godtas. Ellers gjelder vanlig sertifikatkontroll.
            val las = Konto.las(adresse)
            if (las != null) (c as? javax.net.ssl.HttpsURLConnection)?.sslSocketFactory = las
            try {
                c.requestMethod = metode
                c.connectTimeout = 15000
                c.readTimeout = tidsfrist
                c.instanceFollowRedirects = !adresse.endsWith("/api/auth/skjold/app-token")
                c.useCaches = false
                c.setRequestProperty("Accept", "application/json")
                val studio=Konto.studioToken(adresse)
                if(studio!=null) {
                    c.instanceFollowRedirects=false
                    c.setRequestProperty("Authorization","Bearer "+studio)
                } else if(adresse.startsWith(Konto.adresse+"/")) {
                    Konto.okt?.let { c.setRequestProperty("Cookie", "${Konto.OKT_NAVN}=$it") }
                }
                if (metode != "GET") {
                    // Serveren krever JSON på alle kall som endrer noe, også DELETE (som ikke kan ha en kropp her).
                    c.setRequestProperty("Content-Type", "application/json")
                    if (metode != "DELETE") {
                        c.doOutput = true
                        val data = (kropp ?: JSONObject()).toString().toByteArray(Charsets.UTF_8)
                        c.setFixedLengthStreamingMode(data.size)
                        c.outputStream.use { it.write(data) }
                    }
                }
                val kode = try {
                    c.responseCode
                } catch (e: javax.net.ssl.SSLHandshakeException) {
                    if (las != null) throw TordenFeil(UTSTEDER_STEMMER_IKKE)
                    throw TordenFeil("Får ikke kontakt med Torden-serveren. Sjekk nettet og adressen.")
                } catch (e: IOException) {
                    throw TordenFeil("Får ikke kontakt med Torden-serveren. Sjekk nettet og adressen.")
                }
                // Ny økt (innlogging) eller utlogging: ta vare på informasjonskapselen.
                c.headerFields?.entries?.filter { it.key.equals("Set-Cookie", ignoreCase = true) }?.flatMap { it.value }?.forEach { linje ->
                    val forste = linje.substringBefore(';').trim()
                    if (forste.startsWith(Konto.OKT_NAVN + "=")) {
                        val verdi = forste.substringAfter('=')
                        val utlopt = linje.contains("Max-Age=0", ignoreCase = true)
                        Konto.okt = if (verdi.isEmpty() || utlopt) null else verdi
                    }
                }
                val strom = if (kode in 200..299) c.inputStream else c.errorStream
                val tekst = strom?.bufferedReader()?.use { it.readText() } ?: ""
                if (kode !in 200..299) {
                    val j = try { JSONObject(tekst) } catch (_: Exception) { null }
                    val melding = j?.optString("feil")?.takeIf { it.isNotEmpty() }
                        ?: j?.optString("error")?.takeIf { it.isNotEmpty() }
                        ?: "Noe gikk galt ($kode)."
                    throw TordenFeil(melding, kode)
                }
                if (tekst.isBlank()) null else try {
                    JSONTokener(tekst).nextValue()
                } catch (e: Exception) {
                    throw TordenFeil("Forstod ikke svaret fra serveren.")
                }
            } catch (e: TordenFeil) {
                throw e
            } catch (e: javax.net.ssl.SSLHandshakeException) {
                if (las != null) throw TordenFeil(UTSTEDER_STEMMER_IKKE)
                throw TordenFeil("Får ikke kontakt med Torden-serveren. Sjekk nettet og adressen.")
            } catch (e: IOException) {
                throw TordenFeil("Får ikke kontakt med Torden-serveren. Sjekk nettet og adressen.")
            } finally {
                c.disconnect()
            }
        }

    suspend fun hent(sti: String, q: Map<String, String> = emptyMap(), tidsfrist: Int = 25000): Any? =
        if (Konto.lokal) lokalt("GET", sti, q, null) else utfor("GET", url(sti, q), null, tidsfrist)

    /** Kallet besvares av værlaget i appen (Lokal), med samme JSON og feil som fra serveren. */
    private suspend fun lokalt(metode: String, sti: String, q: Map<String, String>, kropp: JSONObject?): Any? {
        val delt = sti.split('?', limit = 2)
        val alle = LinkedHashMap<String, String>()
        if (delt.size == 2) for (del in delt[1].split('&')) {
            if (del.isEmpty()) continue
            val kv = del.split('=', limit = 2)
            alle[java.net.URLDecoder.decode(kv[0], "UTF-8")] = java.net.URLDecoder.decode(kv.getOrElse(1) { "" }, "UTF-8")
        }
        alle.putAll(q)
        val (status, tekst) = Lokal.kall(metode, delt[0], alle, kropp?.toString())
        if (status !in 200..299) {
            val j = try { JSONObject(tekst) } catch (_: Exception) { null }
            throw TordenFeil(j?.optString("feil")?.takeIf { it.isNotEmpty() } ?: "Noe gikk galt ($status).", status)
        }
        return if (tekst.isBlank() || tekst == "null") null else try {
            JSONTokener(tekst).nextValue()
        } catch (e: Exception) {
            throw TordenFeil("Forstod ikke svaret fra værlaget.")
        }
    }

    suspend fun hentObjekt(sti: String, q: Map<String, String> = emptyMap(), tidsfrist: Int = 25000): JSONObject =
        hent(sti, q, tidsfrist) as? JSONObject ?: throw TordenFeil("Forstod ikke svaret fra serveren ($sti).")

    suspend fun hentListe(sti: String, q: Map<String, String> = emptyMap()): JSONArray =
        hent(sti, q) as? JSONArray ?: throw TordenFeil("Forstod ikke svaret fra serveren ($sti).")

    suspend fun send(metode: String, sti: String, kropp: JSONObject? = null): Any? =
        if (Konto.lokal) lokalt(metode, sti, emptyMap(), kropp) else utfor(metode, url(sti), kropp)

    /** Full adresse for noe på serveren (kartflisene kan være en sti). */
    fun fullAdresse(s: String): String =
        if (s.startsWith("http://") || s.startsWith("https://")) s else Konto.adresse + (if (s.startsWith("/")) s else "/$s")
}

/* ---------- små hjelpere for org.json ---------- */

fun JSONObject?.tall(navn: String): Double? {
    if (this == null || !has(navn) || isNull(navn)) return null
    val v = opt(navn)
    return when (v) {
        is Number -> v.toDouble()
        is String -> v.toDoubleOrNull()
        else -> null
    }?.takeIf { !it.isNaN() }
}

fun JSONObject?.tekst(navn: String): String? {
    if (this == null || !has(navn) || isNull(navn)) return null
    return opt(navn)?.toString()
}

fun JSONObject?.sann(navn: String): Boolean? {
    if (this == null || !has(navn) || isNull(navn)) return null
    return when (val v = opt(navn)) {
        is Boolean -> v
        is Number -> v.toInt() != 0
        else -> null
    }
}

fun JSONObject?.obj(navn: String): JSONObject? = this?.optJSONObject(navn)

fun JSONObject?.liste(navn: String): List<JSONObject> {
    val a = this?.optJSONArray(navn) ?: return emptyList()
    return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
}

fun JSONArray.objekter(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }
