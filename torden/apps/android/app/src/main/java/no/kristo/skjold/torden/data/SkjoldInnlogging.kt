package no.kristo.skjold.torden.data

import no.kristo.skjold.login.PasskeyActivity
import no.kristo.skjold.login.Domene
import android.content.Context
import android.net.Uri
import android.util.Base64
import androidx.browser.customtabs.CustomTabsIntent
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Systemnettleser med felles Skjold-økt. Hemmelig PKCE-verifikator blir i appen. */
object SkjoldInnlogging {
    private const val SKJEMA = "skjoldtorden"
    private data class Ventende(val vert: String, val state: String, val svar: CancellableContinuation<Uri>)
    private var ventende: Ventende? = null

    private fun base64url(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
    private fun tilfeldig() = base64url(ByteArray(32).also { SecureRandom().nextBytes(it) })

    /** Bare returen for innloggingen som er i gang, blir tatt imot. */
    fun motta(uri: Uri): Boolean {
        if (uri.scheme != SKJEMA) return false
        val v = ventende ?: return true
        if (uri.encodedAuthority != v.vert || !uri.path.isNullOrEmpty() || uri.fragment != null ||
            uri.getQueryParameters("state").singleOrNull() != v.state) return true
        ventende = null
        if (v.svar.isActive) v.svar.resume(uri)
        return true
    }

    private suspend fun nettleser(kontekst: Context, start: Uri, vert: String, state: String): Uri =
        withTimeoutOrNull(15 * 60_000L) {
            suspendCancellableCoroutine { fortsett ->
                val v = Ventende(vert, state, fortsett)
                ventende = v
                fortsett.invokeOnCancellation { if (ventende === v) ventende = null }
                try {
                    if (!PasskeyActivity.start(kontekst, start, "$SKJEMA://$vert"))
                        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(kontekst, start)
                } catch (_: Exception) {
                    if (ventende === v) ventende = null
                    fortsett.resumeWithException(TordenFeil("Kunne ikke åpne innloggingen i nettleseren."))
                }
            }
        } ?: throw TordenFeil("Innloggingen gikk ut. Prøv igjen.")

    suspend fun finnServer(kontekst: Context, metode: String = "valg"): String {
        val state = tilfeldig()
        val domene = Domene.hent(kontekst).ifEmpty {
            suspendCancellableCoroutine<String> { vent ->
                Domene.velg(kontekst as? android.app.Activity, "") { valgt ->
                    if (valgt.isNullOrEmpty()) vent.cancel() else vent.resume(valgt)
                }
            }
        }
        val start = Uri.parse("https://hjem.$domene/finn-tjeneste").buildUpon()
            .appendQueryParameter("tjeneste", "torden").appendQueryParameter("login_hint", metode)
            .appendQueryParameter("redirect_uri", "$SKJEMA://finn")
            .appendQueryParameter("state", state).build()
        val svar = nettleser(kontekst, start, "finn", state)
        when (svar.getQueryParameter("error")) {
            "avbrutt" -> throw CancellationException()
            null -> {}
            else -> throw TordenFeil("Fant ingen tilgjengelig Torden-server i Skjold Cloud. Bruk Torden uten server eller skriv inn adressen selv.")
        }
        val adresse = svar.getQueryParameters("server").singleOrNull() ?: throw TordenFeil("Fant ingen serveradresse.")
        val url = Uri.parse(adresse)
        if (url.scheme != "https" || url.host.isNullOrEmpty() || url.userInfo != null ||
            url.query != null || url.fragment != null || url.path !in listOf("", "/", null)) {
            throw TordenFeil("Fikk en ugyldig serveradresse fra Skjold Cloud.")
        }
        return Api.rydd(adresse)
    }

    suspend fun loggInn(kontekst: Context, metode: String = "") {
        if (Torden.oppstart?.skjoldApp != true) throw TordenFeil("Oppdater Torden-serveren for å bruke felles Skjold-innlogging. Du kan fortsatt bruke passord eller Torden uten server.")
        val state = tilfeldig()
        val verifier = tilfeldig()
        val challenge = base64url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.UTF_8)))
        val adresse = Konto.adresse
        val start = Uri.parse(Api.url("/api/auth/skjold/start", mapOf(
            "client" to "torden", "redirect" to "$SKJEMA://auth", "state" to state,
            "cc" to challenge, "cc_method" to "S256", "platform" to "android", "metode" to metode
        )))
        val svar = nettleser(kontekst, start, "auth", state)
        if (Konto.adresse != adresse) throw CancellationException()
        when (svar.getQueryParameter("error")) {
            "avbrutt" -> throw CancellationException()
            "ingen_tilgang" -> throw TordenFeil("Kontoen har ikke tilgang til Torden-serveren.")
            null -> {}
            else -> throw TordenFeil("Fikk ikke svar fra Skjold Cloud. Prøv igjen.")
        }
        val code = svar.getQueryParameters("code").singleOrNull()?.takeIf { it.isNotEmpty() } ?: throw TordenFeil("Fikk ingen innloggingskode.")
        Torden.skjoldFullfort(code, verifier)
    }
}
