package no.kristo.kalender

import no.kristo.felles.android.SikkerLagring

import no.kristo.felles.nett.openSikker
import no.kristo.felles.nett.ServerAdresse

import android.content.Context
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.Bundle
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import javax.net.ssl.SSLException

/*
 * Prompt 33: nettverk og innlogging i Kalender-appen. 
 *  - Innlogging: serveradresse + brukernavn + passord (+ 2FA-kode) → app-token via POST /finans/api/login, reserve /finans/api/auth/token på eldre servere.
 *  - Bare plattformens HttpURLConnection og org.json (ingen nye avhengigheter).
 */

/** Prompt 51: approval51 er satt når serveren svarer 403 DEVICE_APPROVAL_REQUIRED (ny enhet må godkjennes, SikkerhetOgDrift.kt). */
class KalApiException(message: String, val status: Int = 0, val needsTotp: Boolean = false, val approval51: Kal51Approval? = null, val utsteder: Boolean = false) : Exception(message)

/** pin: kjennemerket til utstederen appen er låst til på lokal adresse (SkjoldTillit.kt). Null gir vanlig sertifikatkontroll. */
class KalApi(private val base: String, private val token: String?, private val pin: String? = null) {

    suspend fun request(method: String, path: String, json: JSONObject? = null, timeout: Int = 10_000, read: Int = 30_000): String = withContext(Dispatchers.IO) {
        if (base.isBlank()) throw KalApiException("Fant ikke serveren. Sjekk adressen.")
        val conn = URL(base.trimEnd('/') + path).openSikker()
        if (conn is javax.net.ssl.HttpsURLConnection && skalLaases(conn.url.host, pin)) conn.sslSocketFactory = laastTilkobling(pin!!)
        try {
            net {
                if (path == SkjoldPlassholder.TILLIT || path.startsWith(SkjoldPlassholder.PAR_PREFIKS) || token?.startsWith("skm_") == true) conn.instanceFollowRedirects = false
                conn.requestMethod = method
                conn.connectTimeout = timeout
                conn.readTimeout = read
                conn.setRequestProperty("Accept", "application/json")
                conn.setRequestProperty("X-Client", "kalender-android")
                token?.let { conn.setRequestProperty("Authorization", "Bearer $it") }
                // Prompt 51: enhetsnøkkel på innlogging/token-kall, enhets-id på flagg/krasj/nyheter.
                for ((hk, hv) in Kal51.headers(path)) conn.setRequestProperty(hk, hv)
                if (json != null) {
                    conn.doOutput = true
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    conn.outputStream.use { it.write(json.toString().toByteArray()) }
                }
                val code = conn.responseCode
                // Følges ikke omdirigeringen, er den heller ikke et svar.
                if (code in 300..399 && !conn.instanceFollowRedirects) throw KalApiException("Serveren sender videre til en annen adresse.", code)
                val body = (if (code < 400) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
                if (code >= 400) {
                    val o = runCatching { JSONObject(body) }.getOrNull()
                    throw KalApiException(o?.optString("error")?.takeIf { it.isNotBlank() } ?: "Feil $code", code, o?.optBoolean("needsTotp") == true,
                        if (code == 403) Kal51Approval.parse(o, base) else null)
                }
                if (body.trimStart().startsWith("<")) throw KalApiException("Uventet svar fra serveren (en nettside i stedet for data).", 502)
                body
            }
        } finally { conn.disconnect() }
    }

    private inline fun <T> net(block: () -> T): T = try { block() } catch (e: KalApiException) { throw e } catch (e: UnknownHostException) {
        throw KalApiException("Fant ikke serveren. Sjekk adressen.")
    } catch (e: ConnectException) {
        throw KalApiException("Fikk ikke kontakt med ${base.substringAfter("://")}.")
    } catch (e: SocketTimeoutException) {
        throw KalApiException("Serveren svarte ikke i tide.")
    } catch (e: SSLException) {
        if (generateSequence<Throwable>(e) { it.cause }.take(8).any { it is UtstederStemmerIkke })
            throw KalApiException("Serverens kjennemerke stemmer ikke lenger. Ingenting er sendt. Koble til på nytt med kode.", utsteder = true)
        throw KalApiException("HTTPS-feil (${e.message}). Bruk http:// på lokalt nett.")
    } catch (e: IOException) {
        throw KalApiException(e.message ?: "Nettverksfeil")
    }

    suspend fun get(path: String, timeout: Int = 10_000) = request("GET", path, timeout = timeout)
    suspend fun post(path: String, json: JSONObject = JSONObject(), read: Int = 30_000) = request("POST", path, json, read = read)
    suspend fun patch(path: String, json: JSONObject) = request("PATCH", path, json)
    suspend fun delete(path: String) = request("DELETE", path)

    companion object {
        val device: String get() = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

        /** Brukernavn + passord (+ kode) → token. Kaster needsTotp når serveren ber om 2FA-koden. */
        suspend fun login(baseUrl: String, username: String, password: String, code: String?): KalSession {
            val dev = "Kalender (Android · $device)"
            val body = JSONObject().put("password", password).put("device", dev).put("deviceName", dev)
            if (username.isNotBlank()) body.put("username", username.trim())
            if (!code.isNullOrBlank()) body.put("code", code.trim())
            val api = KalApi(baseUrl, null)
            val res = try { api.post("/finans/api/login", body) } catch (e: KalApiException) {
                if (e.needsTotp || e.status != 404) throw e
                api.post("/finans/api/auth/token", body)
            }
            val o = runCatching { JSONObject(res) }.getOrElse { throw KalApiException("Uventet svar fra serveren. Er dette riktig adresse?") }
            val token = o.optString("token").takeIf { it.isNotBlank() } ?: throw KalApiException("Uventet svar fra serveren. Er dette riktig adresse?")
            val u = o.optJSONObject("user")
            val uname = u?.optString("username")?.takeIf { it.isNotBlank() } ?: username
            return KalSession(baseUrl, token, uname, u?.optString("name")?.takeIf { it.isNotBlank() } ?: uname, "login")
        }

        /** Fjerner sti og legger til skjema: http:// for lokale adresser, ellers https:// (:felles, ServerAdresse – samme regel som :app). */
        fun normalizeServer(raw: String): String = ServerAdresse.normaliser(raw) ?: ""
    }
}

/**
 * Innlogget konto. via: «homelab» (fra Homelab-appen), «login» (egen innlogging) eller «skjold-os» (paring).
 * os: Skjold OS-adressen økten ble paret med. Null for andre økter og for paringer fra før adressen ble lagret.
 */
data class KalSession(val server: String, val token: String, val username: String, val name: String, val via: String, val pin: String? = null, val os: String? = null) {
    val api: KalApi get() = KalApi(server, token, pin)
    /** Nøkkel for cachen: data fra en annen konto vises aldri. */
    val acct: String get() = "$username@" + (os ?: server).substringAfter("://")
}

/**
 * Er de lagrede dataene ([acct]) fra samme Skjold-konto som [s]? Etter en ny paring kan adressen ha fått annen port eller
 * komme fra serveren, og da skal ikke kalenderen og avtaler som venter på nett, slettes.
 */
internal fun sammeSkjoldKonto(acct: String, s: KalSession): Boolean {
    if (s.via != "skjold-os" || s.os == null || acct.substringBeforeLast('@') != s.username) return false
    return ServerAdresse.vert(acct.substringAfterLast('@')) in listOf(ServerAdresse.vert(s.os), ServerAdresse.vert(s.server))
}

/** Kontoen lagres kryptert (Android Keystore), som i Homelab-appen. Svikter Keystore, nullstilles lagringen (aldri ukryptert, B4). */
object KalAuth {
    private const val FILE = "kalender_auth"
    @Volatile private var cached: KalSession? = null

    /** Kryptert; den gamle ukrypterte reservefila (…_plain) flyttes inn og slettes (SikkerLagring, :felles-android). */
    private fun prefs(ctx: Context): SharedPreferences = SikkerLagring.prefs(ctx, FILE, gammelKlartekst = FILE + "_plain")

    fun session(ctx: Context): KalSession? {
        cached?.let { return it }
        val p = prefs(ctx)
        val server = p.getString("server", null) ?: return null
        val token = p.getString("token", null) ?: return null
        return KalSession(server, token, p.getString("username", "") ?: "", p.getString("name", "") ?: "", p.getString("via", "login") ?: "login", p.getString("pin", null), p.getString("os", null)).also { cached = it }
    }

    fun save(ctx: Context, s: KalSession) {
        prefs(ctx).edit().putString("server", s.server).putString("token", s.token).putString("username", s.username)
            .putString("name", s.name).putString("via", s.via).putString("pin", s.pin).putString("os", s.os).apply()
        cached = s
    }

    fun clear(ctx: Context) { prefs(ctx).edit().clear().apply(); cached = null }

    fun lastServer(ctx: Context): String = ctx.getSharedPreferences("kalender_prefs", Context.MODE_PRIVATE).getString("last_server", "") ?: ""
    fun rememberServer(ctx: Context, s: String) { ctx.getSharedPreferences("kalender_prefs", Context.MODE_PRIVATE).edit().putString("last_server", s).apply() }

}
