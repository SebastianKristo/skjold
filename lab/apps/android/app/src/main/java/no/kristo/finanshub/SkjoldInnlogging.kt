package no.kristo.finanshub

import no.kristo.skjold.login.PasskeyActivity
import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.kristo.felles.android.SikkerLagring
import no.kristo.felles.nett.openSikker
import org.json.JSONObject
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom

/*
 * «Logg inn med Skjold» i Skjoldlab-appen. Server: server/auth/skjold-innlogging.js.
 *   GET  /api/discovery → {skjoldInnlogging: true} når serveren er koblet til Skjold Cloud med innlogging (OIDC).
 *   GET  /api/auth/skjold/start?client=skjoldlab&redirect=homelab://skjold-login&state=…&cc=…&cc_method=S256 (Custom Tab)
 *        → Skjold-kontoen → tofaktor i Skjoldlab fra internett → homelab://skjold-login?code=…&state=…
 *   POST /api/auth/token {code, code_verifier, client:'skjoldlab', redirect, device} → {token, user}
 * Bare en Skjold-konto som er koblet til en bruker (Innstillinger → Skjold Cloud) kommer inn. Ellers kommer
 * homelab://skjold-login?error=…&error_description=… tilbake, og forklaringen vises. Passord og koder skrives aldri i appen.
 * PKCE-forespørselen (state og verifier) ligger i kryptert lagring til svaret kommer, i tilfelle appen ble lukket i mellomtiden.
 */
object SkjoldLogin {
    const val CLIENT = "skjoldlab"
    const val REDIRECT = "homelab://skjold-login"
    private const val MAKS_ALDER = 15 * 60_000L

    /** Serveren sier at innlogging med Skjold er mulig (knappen vises bare da). */
    var mulig by mutableStateOf(false)
    var busy by mutableStateOf(false)
    var feil by mutableStateOf<String?>(null)

    private fun prefs(ctx: Context) = SikkerLagring.prefs(ctx, "skjold_innlogging")
    private fun b64(b: ByteArray): String = Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    private fun random(n: Int): String = ByteArray(n).also { SecureRandom().nextBytes(it) }.let(::b64)
    private fun challenge(v: String): String = b64(MessageDigest.getInstance("SHA-256").digest(v.toByteArray(Charsets.US_ASCII)))

    fun erSvar(uri: Uri): Boolean = uri.scheme == "homelab" && (uri.host ?: "").lowercase() == "skjold-login"

    /** Sier serveren at «Logg inn med Skjold» er mulig? false ved feil. */
    suspend fun sjekk(base: String): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val c = URL(base.trimEnd('/') + "/api/discovery").openSikker()
            c.connectTimeout = 6000; c.readTimeout = 6000
            try {
                if (c.responseCode != 200) false
                else JSONObject(c.inputStream.bufferedReader().use { it.readText() }).optBoolean("skjoldInnlogging", false)
            } finally { c.disconnect() }
        }.getOrDefault(false)
    }

    /** Ny forespørsel: lagres før nettleseren åpnes. Gir adressen som skal åpnes. */
    fun begynn(ctx: Context, base: String): Uri {
        val b = base.trim().trimEnd('/')
        val state = random(18)
        val verifier = random(32)
        prefs(ctx).edit().putString("state", state).putString("verifier", verifier).putString("base", b).putLong("at", System.currentTimeMillis()).apply()
        val q = "client=$CLIENT&redirect=" + Uri.encode(REDIRECT) + "&state=" + Uri.encode(state) + "&cc=" + Uri.encode(challenge(verifier)) + "&cc_method=S256"
        return Uri.parse("$b/api/auth/skjold/start?$q")
    }

    data class Venter(val state: String, val verifier: String, val base: String)

    /** Forespørselen svaret hører til (samme state, ikke for gammel). Den brukes bare én gang. */
    fun ta(ctx: Context, state: String?): Venter? {
        val p = prefs(ctx)
        val s = p.getString("state", null)
        val v = p.getString("verifier", null)
        val b = p.getString("base", null)
        val at = p.getLong("at", 0L)
        p.edit().clear().apply()
        if (s == null || v == null || b == null || state != s || System.currentTimeMillis() - at > MAKS_ALDER) return null
        return Venter(s, v, b)
    }

    /** Custom Tab når nettleseren støtter det (protokollens SESSION-ekstra, uten ekstra bibliotek), ellers vanlig nettleser. */
    fun apne(ctx: Context, u: Uri): Boolean {
        if (PasskeyActivity.start(ctx, u, "homelab://skjold-login")) return true
        val i = Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        i.putExtras(Bundle().apply { putBinder("android.support.customtabs.extra.SESSION", null) })
        i.putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1)
        return runCatching { ctx.startActivity(i); true }.getOrElse {
            runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); true }.getOrDefault(false)
        }
    }

    fun enhet(): String = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifBlank { "Android" }
}

/** Spør serveren om «Logg inn med Skjold» er mulig, så knappen kan vises på innloggingen. */
fun AppViewModel.sjekkSkjoldLogin(server: String) {
    val srv = Api.normalizeServer(server)
    if (srv.isBlank()) { SkjoldLogin.mulig = false; return }
    launchJob46 { SkjoldLogin.mulig = SkjoldLogin.sjekk(srv) }
}

/** «Logg inn med Skjold»: åpner serverens OIDC-start i Custom Tab. Svaret kommer til homelab://skjold-login (MainActivity → deepLink). */
fun AppViewModel.startSkjoldLogin(server: String, metode: String = "") {
    val srv = Api.normalizeServer(server)
    if (srv.isBlank()) { message = "Skriv inn serveradressen"; return }
    val ctx: Application = getApplication()
    Haptics.tap()
    SkjoldLogin.feil = null
    if (!SkjoldLogin.apne(ctx, SkjoldLogin.begynn(ctx, srv).buildUpon().appendQueryParameter("metode", metode).build())) SkjoldLogin.feil = "Fant ingen nettleser. Logg inn med brukernavn og passord."
}

/** homelab://skjold-login?code=…&state=… eller ?error=…&error_description=…. true = lenken var svaret. */
fun AppViewModel.skjoldLoginSvar(uri: Uri): Boolean {
    if (!SkjoldLogin.erSvar(uri)) return false
    val ctx: Application = getApplication()
    val v = SkjoldLogin.ta(ctx, uri.getQueryParameter("state"))
    if (v == null) { SkjoldLogin.feil = "Svaret passet ikke til innloggingen. Prøv igjen."; return true }
    if (uri.getQueryParameter("error") != null) {
        SkjoldLogin.feil = uri.getQueryParameter("error_description")?.takeIf { it.isNotBlank() } ?: "Innloggingen med Skjold ble avbrutt."
        return true
    }
    val code = uri.getQueryParameter("code") ?: return true
    SkjoldLogin.busy = true
    SkjoldLogin.feil = null
    launchJob46 {
        try {
            val body = JSONObject().put("code", code).put("code_verifier", v.verifier).put("client", SkjoldLogin.CLIENT)
                .put("redirect", SkjoldLogin.REDIRECT).put("device", SkjoldLogin.enhet())
            val o = JSONObject(Api(v.base, null).request("POST", "/auth/token", body, prefix = Api.HOMELAB, timeout = 15_000, read = 20_000))
            val token = o.optString("token")
            if (token.isBlank()) { SkjoldLogin.feil = "Uventet svar fra serveren."; return@launchJob46 }
            val u = o.optJSONObject("user")
            val uname = u?.optString("username").orEmpty()
            val name = u?.optString("name")?.takeIf { it.isNotBlank() && it != "null" } ?: uname.ifBlank { "Skjoldlab" }
            addQrAccount46(v.base, LoginResult(token, uname, name, u?.optString("role")?.ifBlank { null } ?: "bruker"))
            Haptics.success()
        } catch (e: CancellationException) { throw e } catch (e: ApiException) {
            SkjoldLogin.feil = e.message ?: "Innloggingen med Skjold feilet."
        } catch (e: Exception) {
            SkjoldLogin.feil = e.message ?: "Ingen nettforbindelse"
        } finally {
            SkjoldLogin.busy = false
        }
    }
    return true
}
