package no.kristo.skjold.torden.data

import android.annotation.SuppressLint
import android.content.Context
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/* ---------------- Skjold Torden: værlaget i appen (uten server) ----------------
   Uten innlogging bruker appen ingen Torden-server. Da kjører den de samme modulene som serveren (torden/src: hent,
   kilder, met, varsel, vaer, vaerappen, steder, bad …) og svarer på de samme /api-rutene med den samme JSON-en, akkurat
   som iOS-appen (TordenLokal.swift og Lokal/lokal.js). Resten av appen merker ingen forskjell.

   JavaScript-motoren er WebView sin (V8), uten noe vindu. Limet (lokal.js) er det samme som i iOS-appen; modulene og
   limet kopieres inn i appen når den bygges (app/build.gradle.kts, mappa «lokal» i assets).
   Kallene går rett fra telefonen til MET Norway og Open-Meteo, med Tordens User-Agent, cache etter Expires og
   If-Modified-Since (src/hent.js). Stedene og valgene lagres i appens innstillinger, cachen i en fil under cacheDir. */

object Lokal {
    private const val TAG = "TordenLokal"

    /** Modulene fra torden/src som appen har med seg. Bare disse kan lastes. */
    private val moduler = setOf("hent", "tid", "met", "varsel", "kilder", "sammenligning", "nordlys", "vaerside", "vaer", "vaerappen", "steder", "bad")

    private lateinit var app: Context
    private lateinit var lager: SharedPreferences
    private val hoved = Handler(Looper.getMainLooper())
    private val nett = Executors.newFixedThreadPool(4)
    private var web: WebView? = null
    private var klar: CompletableDeferred<Boolean>? = null
    private val nr = AtomicInteger(0)
    private val ventende = ConcurrentHashMap<Int, CompletableDeferred<Pair<Int, String>>>()

    private val cache = HashMap<String, String>()
    private var cacheLastet = false
    private var lagrerCache = false
    private val cacheFil: File get() = File(app.cacheDir, "torden-lokal-cache.json")

    var versjon: String = ""

    fun start(c: Context) {
        if (::app.isInitialized) return
        app = c.applicationContext
        lager = app.getSharedPreferences("torden.lokal", Context.MODE_PRIVATE)
    }

    /** Svarer på ett /api-kall. Gir statuskoden og JSON-kroppen som tekst. */
    suspend fun kall(metode: String, sti: String, query: Map<String, String>, kropp: String?): Pair<Int, String> {
        if (!klargjor()) throw TordenFeil("Værlaget i appen startet ikke.")
        val id = nr.incrementAndGet()
        val svar = CompletableDeferred<Pair<Int, String>>()
        ventende[id] = svar
        val q = JSONObject(query as Map<*, *>).toString()
        val skript = "__rute($id, ${JSONObject.quote(metode)}, ${JSONObject.quote(sti)}, ${JSONObject.quote(q)}, ${JSONObject.quote(kropp ?: "{}")})"
        withContext(Dispatchers.Main) { web?.evaluateJavascript(skript, null) }
        // Sikkerhetsnett: et kall som aldri får svar, gir feil etter et minutt.
        return withTimeoutOrNull(60_000) { svar.await() } ?: run {
            ventende.remove(id)
            throw TordenFeil("Kildene svarte ikke i tide. Prøv igjen.")
        }
    }

    /** Starter JavaScript-motoren første gang (på hovedtråden, som WebView krever). */
    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private suspend fun klargjor(): Boolean {
        val gammel = klar
        if (gammel != null) return gammel.await()
        val ny = CompletableDeferred<Boolean>()
        klar = ny
        withContext(Dispatchers.Main) {
            try {
                val lim = tekst("lokal") ?: run { ny.complete(false); return@withContext }
                val w = WebView(app)
                w.settings.javaScriptEnabled = true
                w.settings.allowFileAccess = false
                w.settings.allowContentAccess = false
                w.settings.blockNetworkLoads = true
                w.addJavascriptInterface(Vert, "__vertJava")
                w.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        if (ny.isCompleted) return
                        // __vert er objektet lokal.js venter (samme som i iOS-appen). Det sender videre til Kotlin.
                        val bro = """
                            globalThis.__vert = {
                              hent: (id, u, h, t) => __vertJava.hent(Number(id), String(u), String(h || '{}'), Number(t) || 12000),
                              vent: (id, ms) => __vertJava.vent(Number(id), Number(ms) || 0),
                              kilde: n => __vertJava.kilde(String(n)),
                              les: k => __vertJava.les(String(k)),
                              skriv: (k, v) => __vertJava.skriv(String(k), String(v)),
                              cacheLes: u => __vertJava.cacheLes(String(u)),
                              cacheSkriv: (u, v) => __vertJava.cacheSkriv(String(u), String(v)),
                              svar: (id, s, j) => __vertJava.svar(Number(id), Number(s), String(j)),
                              logg: t => __vertJava.logg(String(t)),
                              versjon: ${JSONObject.quote(versjon)},
                            };
                        """.trimIndent()
                        view.evaluateJavascript(bro + "\n" + lim + "\n;typeof __rute") { r ->
                            ny.complete(r?.contains("function") == true)
                        }
                    }
                }
                w.loadDataWithBaseURL("https://torden.lokal/", "<!doctype html><html><head><meta charset=\"utf-8\"></head><body></body></html>", "text/html", "utf-8", null)
                web = w
            } catch (e: Exception) {
                Log.w(TAG, "Fikk ikke startet værlaget: ${e.message}")
                ny.complete(false)
            }
        }
        val ok = withTimeoutOrNull(20_000) { ny.await() } ?: false
        if (!ok) {
            // Neste kall prøver på nytt.
            klar = null
            withContext(Dispatchers.Main) { web?.destroy(); web = null }
        }
        return ok
    }

    /** En .js-fil i appen (lokal.js og modulene fra torden/src). */
    private fun tekst(navn: String): String? = try {
        app.assets.open("lokal/$navn.js").bufferedReader(Charsets.UTF_8).use { it.readText() }
    } catch (_: Exception) {
        null
    }

    /** Kaller en global funksjon i JavaScript, på hovedtråden. */
    private fun ring(skript: String) {
        hoved.post { web?.evaluateJavascript(skript, null) }
    }

    /** Det lokal.js kaller (__vert). Kalles på WebView sin egen tråd. */
    private object Vert {
        @JavascriptInterface
        fun hent(id: Int, url: String, hoder: String, tidMs: Double) {
            nett.execute { hentNett(id, url, hoder, tidMs) }
        }

        @JavascriptInterface
        fun vent(id: Int, ms: Double) {
            hoved.postDelayed({ web?.evaluateJavascript("__vekk($id)", null) }, ms.toLong().coerceAtLeast(0))
        }

        @JavascriptInterface
        fun kilde(navn: String): String? = if (navn in moduler) tekst(navn) else null

        @JavascriptInterface
        fun les(k: String): String? = lager.getString(k, null)

        @JavascriptInterface
        fun skriv(k: String, v: String) {
            lager.edit().putString(k, v).apply()
        }

        @JavascriptInterface
        fun cacheLes(url: String): String? = cacheHent(url)

        @JavascriptInterface
        fun cacheSkriv(url: String, v: String) = cacheLagre(url, v)

        @JavascriptInterface
        fun svar(id: Int, status: Int, json: String) {
            ventende.remove(id)?.complete(status to json)
        }

        @JavascriptInterface
        fun logg(t: String) {
            Log.d(TAG, t)
        }
    }

    // ── nettet ───────────────────────────────────────────────────────────────

    private fun hentNett(id: Int, url: String, hoder: String, tidMs: Double) {
        if (!url.startsWith("https://")) {
            ring("__hentFeil($id, ${JSONObject.quote("Ugyldig adresse")})")
            return
        }
        var c: HttpURLConnection? = null
        try {
            c = URL(url).openConnection() as HttpURLConnection
            c.connectTimeout = maxOf(3000, tidMs.toInt())
            c.readTimeout = maxOf(3000, tidMs.toInt())
            // Cachen styres av src/hent.js (Expires og If-Modified-Since), så HttpURLConnection skal ikke ha sin egen.
            c.useCaches = false
            c.instanceFollowRedirects = true
            try {
                val h = JSONObject(hoder)
                for (k in h.keys()) c.setRequestProperty(k, h.optString(k))
            } catch (_: Exception) {
            }
            val status = c.responseCode
            val felt = JSONObject()
            c.headerFields?.forEach { (k, v) -> if (k != null && v != null) felt.put(k, v.joinToString(", ")) }
            val strom = if (status in 200..299) c.inputStream else c.errorStream
            val kropp = strom?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            ring("__hentet($id, $status, ${JSONObject.quote(felt.toString())}, ${JSONObject.quote(kropp)})")
        } catch (e: Exception) {
            ring("__hentFeil($id, ${JSONObject.quote(e.message ?: "Ingen kontakt")})")
        } finally {
            c?.disconnect()
        }
    }

    // ── cachen (src/hent.js), lagret under cacheDir ──────────────────────────

    @Synchronized
    private fun cacheHent(url: String): String? {
        lastCache()
        return cache[url]
    }

    @Synchronized
    private fun cacheLagre(url: String, v: String) {
        lastCache()
        cache[url] = v
        if (lagrerCache) return
        lagrerCache = true
        // Skriver samlet etter noen sekunder, så mange svar på rad gir én skriving.
        nett.execute {
            Thread.sleep(4000)
            skrivCache()
        }
    }

    private fun lastCache() {
        if (cacheLastet) return
        cacheLastet = true
        try {
            val o = JSONObject(cacheFil.readText())
            for (k in o.keys()) cache[k] = o.getString(k)
        } catch (_: Exception) {
        }
    }

    @Synchronized
    private fun skrivCache() {
        lagrerCache = false
        // Rydder: svar som gikk ut for mer enn to døgn siden, og høyst 250 adresser (de nyeste beholdes).
        val naa = System.currentTimeMillis().toDouble()
        val rader = cache.mapNotNull { (url, v) ->
            val j = try { JSONObject(v) } catch (_: Exception) { null }
            val utloper = j?.optDouble("utloper", 0.0) ?: 0.0
            val hentet = j?.optDouble("hentet", 0.0) ?: 0.0
            if (utloper > naa - 2 * 86_400_000) Triple(url, v, hentet) else null
        }.sortedByDescending { it.third }.take(250)
        cache.clear()
        val ut = JSONObject()
        for ((u, v, _) in rader) { cache[u] = v; ut.put(u, v) }
        try {
            val tmp = File(app.cacheDir, "torden-lokal-cache.tmp")
            tmp.writeText(ut.toString())
            tmp.renameTo(cacheFil)
        } catch (_: Exception) {
        }
    }
}
