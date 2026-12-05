package no.kristo.skjold.nettleser.motor

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import no.kristo.skjold.nettleser.data.HusketFane
import no.kristo.skjold.nettleser.data.Lager
import no.kristo.skjold.nettleser.kjerne.Fane
import no.kristo.skjold.nettleser.kjerne.Flett
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebResponse
import java.net.URLEncoder
import java.util.concurrent.atomic.AtomicLong

/** Én fane. Tilstanden er Compose-state, så skjermene tegnes på nytt når siden endrer seg. */
class BFane(val id: Long, val privat: Boolean, startUrl: String = "", startTittel: String = "") {
    var url by mutableStateOf(startUrl)
    var tittel by mutableStateOf(startTittel)
    var fremdrift by mutableStateOf(100)
    var laster by mutableStateOf(false)
    var kanTilbake by mutableStateOf(false)
    var kanFram by mutableStateOf(false)
    var sikker by mutableStateOf(true)
    var fullskjerm by mutableStateOf(false)

    /** Lages først når fanen vises (faner fra forrige gang lastes ikke før du åpner dem). */
    var session: GeckoSession? = null

    /** Startsiden vises når fanen ikke har noen nettside. */
    val erStartside: Boolean get() = url.isEmpty() || url == "about:blank"
    val vertsnavn: String get() = runCatching { Uri.parse(url).host?.removePrefix("www.") }.getOrNull() ?: url
}

/**
 * Fanene, både vanlige og private. Lever i [no.kristo.skjold.nettleser.BifrostApp], så de overlever at aktiviteten
 * lages på nytt (for eksempel når telefonen snus). Vanlige faner huskes til neste oppstart, private aldri.
 */
class Faner(private val ctx: Context, private val lager: Lager, private val runtime: () -> GeckoRuntime) {
    private val ider = AtomicLong(1)
    val alle = mutableStateListOf<BFane>()
    var valgt by mutableStateOf<BFane?>(null)
        private set

    /** Dialoger fra nettsidene (varsel, bekreft, tekst, valglister). Vises av skjermen. */
    var dialog by mutableStateOf<Dialoger.Dialog?>(null)
    val dialoger = Dialoger { dialog = it }

    /** Kalles når fanene endrer seg (for synken av «faner-<enhet>»). */
    var vedEndring: () -> Unit = {}

    init {
        val (huskede, valgtIndeks) = lager.huskedeFaner()
        huskede.forEach { alle += BFane(ider.getAndIncrement(), false, it.url, it.tittel) }
        if (alle.isEmpty()) alle += BFane(ider.getAndIncrement(), false)
        valgt = alle.getOrNull(valgtIndeks) ?: alle.first()
    }

    // ---------- faner ----------

    fun ny(url: String = "", privat: Boolean = false, velg: Boolean = true): BFane {
        val f = BFane(ider.getAndIncrement(), privat)
        val indeks = valgt?.let { alle.indexOf(it) + 1 }?.coerceIn(0, alle.size) ?: alle.size
        alle.add(indeks, f)
        if (velg) velg(f)
        if (url.isNotEmpty()) last(f, url)
        endret()
        return f
    }

    fun velg(f: BFane) {
        if (valgt !== f) valgt?.session?.takeIf { it.isOpen }?.setActive(false)
        valgt = f
        // Første gang en husket fane vises, lages sessionen og siden lastes.
        sikreSession(f).takeIf { it.isOpen }?.setActive(true)
        endret()
    }

    fun lukk(f: BFane) {
        val i = alle.indexOf(f)
        if (i < 0) return
        f.session?.close()
        f.session = null
        alle.removeAt(i)
        if (valgt === f) {
            // Velg naboen av samme slag, ellers en hvilken som helst, ellers en ny tom fane.
            val neste = alle.filter { it.privat == f.privat }.let { like -> like.getOrNull((i - 1).coerceAtLeast(0)) ?: like.firstOrNull() }
                ?: alle.lastOrNull()
            if (neste != null) velg(neste) else ny()
        }
        endret()
    }

    fun lukkAllePrivate() {
        alle.filter { it.privat }.forEach { lukk(it) }
    }

    /** Last en adresse eller et søk i fanen. */
    fun last(f: BFane, tekst: String) {
        val adresse = tilAdresse(tekst)
        val s = sikreSession(f)
        f.url = adresse
        f.laster = true
        s.loadUri(adresse)
    }

    fun tilAdresse(tekst: String): String {
        val t = tekst.trim()
        if (Regex("^(https?|about|data|file|view-source):", RegexOption.IGNORE_CASE).containsMatchIn(t)) return t
        val serUtSomAdresse = !t.contains(' ') && (
            Regex("^[\\w-]+(\\.[\\w-]+)+(:\\d+)?(/.*)?$").matches(t) || t.startsWith("localhost")
        )
        if (serUtSomAdresse) return "https://$t"
        return lager.sokemotor.adresse + URLEncoder.encode(t, "UTF-8")
    }

    /** Lager og åpner GeckoSession for fanen første gang den trengs. Husket fane: siden lastes nå. */
    fun sikreSession(f: BFane): GeckoSession {
        f.session?.let { return it }
        val s = GeckoSession(
            GeckoSessionSettings.Builder()
                .usePrivateMode(f.privat)
                .useTrackingProtection(true)
                .build(),
        )
        f.session = s
        koble(f, s)
        s.open(runtime())
        if (f.url.isNotEmpty() && !f.erStartside) s.loadUri(f.url)
        return s
    }

    private fun endret() {
        val vanlige = alle.filter { !it.privat }
        val valgtIndeks = vanlige.indexOf(valgt).coerceAtLeast(0)
        lager.huskFaner(vanlige.filter { !it.erStartside || vanlige.size == 1 }.map { HusketFane(it.url, it.tittel) }, valgtIndeks)
        vedEndring()
    }

    /** Fanene på denne enheten for synken: (fane, privat). */
    fun forSynk(): List<Pair<Fane, Boolean>> = alle.toList().map { Fane(it.tittel, it.url) to it.privat }

    // ---------- GeckoView-delegatene ----------

    private fun koble(f: BFane, s: GeckoSession) {
        s.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, url: String) {
                f.laster = true
                f.fremdrift = 5
                if (url != "about:blank") f.url = url
            }

            override fun onPageStop(session: GeckoSession, success: Boolean) {
                f.laster = false
                f.fremdrift = 100
                endret()
            }

            override fun onProgressChange(session: GeckoSession, progress: Int) {
                f.fremdrift = progress
            }

            override fun onSecurityChange(session: GeckoSession, securityInfo: GeckoSession.ProgressDelegate.SecurityInformation) {
                f.sikker = securityInfo.isSecure
            }
        }

        s.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) { f.kanTilbake = canGoBack }
            override fun onCanGoForward(session: GeckoSession, canGoForward: Boolean) { f.kanFram = canGoForward }

            // Lenker som skal åpnes i en ny fane (target=_blank, window.open).
            override fun onNewSession(session: GeckoSession, uri: String): GeckoResult<GeckoSession>? {
                val ny = BFane(ider.getAndIncrement(), f.privat, uri)
                val nySession = GeckoSession(
                    GeckoSessionSettings.Builder().usePrivateMode(f.privat).useTrackingProtection(true).build(),
                )
                ny.session = nySession
                koble(ny, nySession)
                alle.add(alle.indexOf(f) + 1, ny)
                valgt?.session?.takeIf { it.isOpen }?.setActive(false)
                valgt = ny
                endret()
                // GeckoView åpner selv sessionen vi gir tilbake.
                return GeckoResult.fromValue(nySession)
            }

            // Andre adresser enn web (mailto:, tel:, intent:, apper) sendes til Android.
            override fun onLoadRequest(session: GeckoSession, request: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny>? {
                val uri = request.uri
                val skjema = uri.substringBefore(':').lowercase()
                if (skjema in setOf("http", "https", "about", "data", "blob", "file", "resource", "moz-extension", "view-source", "javascript")) return null
                aapneEksternt(uri)
                return GeckoResult.fromValue(AllowOrDeny.DENY)
            }
        }

        s.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onTitleChange(session: GeckoSession, title: String?) {
                f.tittel = title ?: ""
                if (!f.privat && title != null) lager.settTittel(f.url, title)
            }

            override fun onFullScreen(session: GeckoSession, fullScreen: Boolean) { f.fullskjerm = fullScreen }

            override fun onCloseRequest(session: GeckoSession) = lukk(f)

            override fun onExternalResponse(session: GeckoSession, response: WebResponse) {
                Nedlasting.lagre(ctx, response)
            }

            override fun onCrash(session: GeckoSession) {
                // Fanen krasjet: lag en ny session og last siden på nytt.
                f.session?.close()
                f.session = null
                if (valgt === f) velg(f)
            }

            override fun onKill(session: GeckoSession) = onCrash(session)
        }

        s.historyDelegate = object : GeckoSession.HistoryDelegate {
            override fun onVisited(session: GeckoSession, url: String, lastVisitedURL: String?, flags: Int): GeckoResult<Boolean>? {
                val toppniva = (flags and GeckoSession.HistoryDelegate.VISIT_TOP_LEVEL) != 0
                val omdirigering = (flags and GeckoSession.HistoryDelegate.VISIT_REDIRECT_SOURCE) != 0 ||
                    (flags and GeckoSession.HistoryDelegate.VISIT_REDIRECT_SOURCE_PERMANENT) != 0
                if (f.privat || !toppniva || omdirigering || !Flett.erWeb(url)) return GeckoResult.fromValue(false)
                lager.besok(url, if (url == f.url) f.tittel else null)
                return GeckoResult.fromValue(true)
            }

            // Fanget opp også når siden endrer adresse selv (pushState).
            override fun onHistoryStateChange(session: GeckoSession, historyList: GeckoSession.HistoryDelegate.HistoryList) {
                val her = historyList.getOrNull(historyList.currentIndex) ?: return
                if (her.uri != "about:blank") f.url = her.uri
                if (!her.title.isNullOrBlank()) f.tittel = her.title
            }
        }

        s.promptDelegate = dialoger
    }

    private fun aapneEksternt(uri: String) {
        try {
            val intent = if (uri.startsWith("intent:")) Intent.parseUri(uri, Intent.URI_INTENT_SCHEME) else Intent(Intent.ACTION_VIEW, Uri.parse(uri))
            intent.addCategory(Intent.CATEGORY_BROWSABLE)
            intent.component = null
            intent.selector = null
            ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: ActivityNotFoundException) {
            // Ingen app kan åpne adressen. intent: kan ha en reserveadresse.
            if (uri.startsWith("intent:")) {
                runCatching { Intent.parseUri(uri, Intent.URI_INTENT_SCHEME).getStringExtra("browser_fallback_url") }
                    .getOrNull()?.takeIf { Flett.erWeb(it) }?.let { reserve -> valgt?.let { last(it, reserve) } }
            }
        } catch (e: Exception) {
            // Ugyldig adresse: ignoreres.
        }
    }
}
