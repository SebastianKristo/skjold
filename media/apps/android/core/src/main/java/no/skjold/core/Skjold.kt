package no.skjold.core

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Build
import android.os.Bundle
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import no.skjold.core.api.ApiClient
import no.skjold.core.api.SkjoldApi
import no.skjold.core.auth.DeepLinks
import no.skjold.core.download.DownloadManager
import no.skjold.core.download.DownloadStore
import no.skjold.core.net.Connectivity
import no.skjold.core.net.ServerRoutes
import no.skjold.core.party.PartyManager
import no.skjold.core.progress.ProgressReporter
import no.skjold.core.repo.SkjoldRepository
import no.skjold.core.session.SessionStore
import no.skjold.core.ui.animationsOff

/** Tiny manual dependency graph shared by the phone and TV apps. */
class SkjoldGraph(val context: Context, val isTv: Boolean) {
    /** Process-wide scope for work that must outlive a screen (stop events, HLS cleanup). */
    // CrashLog.handler: en feil i en bakgrunnsjobb her (rutesjekk, synk av framdrift …) logges i stedet for å ta ned appen.
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO + no.skjold.core.util.CrashLog.handler)

    val deviceType: String = if (isTv) "androidtv" else "android"
    val deviceName: String = listOfNotNull(Build.MANUFACTURER?.replaceFirstChar { it.uppercase() }, Build.MODEL)
        .joinToString(" ").ifBlank { if (isTv) "Android TV" else "Android" }

    val session = SessionStore(context)
    private val userAgent = "Skjold-${if (isTv) "AndroidTV" else "Android"}/1.0 (Android ${Build.VERSION.RELEASE})"
    val apiClient = ApiClient(session, userAgent = userAgent)
    val api: SkjoldApi get() = apiClient.api
    val urls = MediaUrls(session)
    val connectivity = Connectivity(context)
    /** Lokal forbindelse: velger mellom serverens lokale, innskrevne og eksterne adresse (net/ServerRoutes.kt). */
    val routes = ServerRoutes(session, connectivity, apiClient.okHttp, userAgent, { apiClient.api }, appScope)
    private class Offline(context: Context, api: SkjoldApi, val owner: OfflineOwner) {
        val progress = ProgressReporter(context, api, owner)
        val downloads = DownloadStore(context, owner)
    }
    private var local: Offline? = null
    @Synchronized private fun offline(): Offline {
        val owner = OfflineOwner.forSession(session.current)
        return local?.takeIf { it.owner == owner } ?: Offline(context, api, owner).also { local = it }
    }
    val progress get() = offline().progress
    val downloads get() = offline().downloads
    val downloadManager = DownloadManager(context, this)
    val repo = SkjoldRepository(this)
    /** `skjold://auth` / `skjold://link` intents waiting for a screen to handle them. */
    val deepLinks = DeepLinks()
    /** «Se sammen»: rommet denne enheten er med i. */
    val party = PartyManager(this)
}

object Skjold {
    lateinit var graph: SkjoldGraph
        private set

    val isInitialized: Boolean get() = this::graph.isInitialized

    fun init(context: Context, isTv: Boolean) {
        if (isInitialized) return
        graph = SkjoldGraph(context.applicationContext, isTv)
        runBlocking { graph.session.load() }
        graph.apiClient.failover = { failed -> graph.routes.recoverBlocking(failed) }
        graph.routes.start()
        graph.connectivity.addOnlineListener {
            graph.appScope.launch { if (graph.session.current.isLoggedIn) graph.progress.flush() }
        }
    }
}

/** Base application for both apps: initialises the graph and Coil's singleton loader. */
abstract class SkjoldApplication : Application(), SingletonImageLoader.Factory {
    abstract val isTv: Boolean

    override fun onCreate() {
        super.onCreate()
        no.skjold.core.util.CrashLog.install(this)
        Skjold.init(this, isTv)
        // Forgrunnen: kanskje på et annet nett enn sist – sjekk rutene (lokal forbindelse).
        registerActivityLifecycleCallbacks(ForegroundRouteCheck())
        Skjold.graph.appScope.launch {
            // Hjemme: bruk den lokale adressen fra første stund (høyst ca. 1,5 s, bare mot hjemmenettet), så resten.
            // Ingen kall ut av huset holder igjen oppstarten – skjermene starter med en gang og bruker ruten som gjelder.
            Skjold.graph.routes.preferLocalAtLaunch()
            Skjold.graph.routes.evaluate()
            if (Skjold.graph.session.current.isLoggedIn) {
                runCatching { Skjold.graph.progress.flush() }
                Skjold.graph.repo.refreshUser()
                runCatching { Skjold.graph.repo.systemInfo() } // updates isRemote
            }
        }
    }

    /** Teller synlige aktiviteter; fra 0 til 1 betyr at appen kom i forgrunnen. */
    private class ForegroundRouteCheck : Application.ActivityLifecycleCallbacks {
        private var started = 0
        private var first = true

        override fun onActivityStarted(activity: Activity) {
            started++
            if (started == 1) {
                // Første start sjekkes av oppstarten over.
                if (first) first = false else Skjold.graph.routes.checkSoon()
            }
        }

        override fun onActivityStopped(activity: Activity) {
            started = (started - 1).coerceAtLeast(0)
        }

        override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
        override fun onActivityResumed(activity: Activity) {}
        override fun onActivityPaused(activity: Activity) {}
        override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
        override fun onActivityDestroyed(activity: Activity) {}
    }

    override fun newImageLoader(context: PlatformContext): ImageLoader =
        ImageLoader.Builder(context)
            .components { add(OkHttpNetworkFetcherFactory(callFactory = { Skjold.graph.apiClient.imageHttp })) }
            // Plakater og bakgrunner toner mykt inn (Coil hopper over det for bilder i minnet, altså ikke ved oppdatering).
            .crossfade(if (animationsOff()) 0 else 250)
            .build()
}
