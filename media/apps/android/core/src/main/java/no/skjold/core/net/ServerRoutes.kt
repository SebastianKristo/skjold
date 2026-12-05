package no.skjold.core.net

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import no.skjold.core.api.SkjoldApi
import no.skjold.core.api.SkjoldJson
import no.skjold.core.model.SystemInfo
import no.skjold.core.session.RouteKind
import no.skjold.core.session.Session
import no.skjold.core.session.SessionStore
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Dispatcher
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Rekkefølgen adressene prøves i (ren, delt av telefon og TV).
 *
 * 1. Hjemme: de lokale adressene, samtidig og med kort tidsavbrudd. Godtas bare med riktig serverId.
 * 2. Ellers: den innskrevne, så den eksterne – og de lokale til slutt når «Foretrekk lokal forbindelse» er av.
 * På mobilnett uten Wi-Fi hoppes de lokale over.
 */
object RoutePlanner {
    fun localFirst(session: Session, cellularOnly: Boolean): List<String> =
        if (session.preferLocal && canUseLocal(session, cellularOnly)) session.localUrls else emptyList()

    fun fallback(session: Session, cellularOnly: Boolean): List<String> {
        val list = listOfNotNull(session.enteredUrl, session.remoteUrl).toMutableList()
        if (!session.preferLocal && canUseLocal(session, cellularOnly)) list += session.localUrls
        return list.distinctBy { it.trimEnd('/').lowercase() }
    }

    private fun canUseLocal(session: Session, cellularOnly: Boolean) =
        !cellularOnly && session.serverId != null && session.localUrls.isNotEmpty()

    /** Godtas svaret? Med kjent serverId må den stemme; eldre servere (uten id) godtas på den innskrevne/eksterne. */
    fun accepts(info: SystemInfo, serverId: String?): Boolean = serverId == null || info.serverId == serverId
}

/**
 * Lokal forbindelse: appen kjenner flere adresser til samme server (den brukeren skrev inn, den eksterne og de lokale
 * fra `GET /api/system/endpoints`) og velger den beste. Hjemme brukes den lokale, så appen virker selv om internett er
 * nede. En lokal adresse godtas bare når `/api/system/info` svarer med samme `serverId` – da sendes tokenet aldri til
 * en annen maskin med samme IP på et annet nett.
 *
 * Ruten sjekkes ved oppstart, når nettet endres (ConnectivityManager.NetworkCallback), når appen kommer i forgrunnen og
 * når en API-forespørsel feiler med nettverksfeil ([recoverBlocking], fra ApiClient). Den byttes bare mellom
 * forespørsler: spilleren har en ferdig URL og beholder adressen til neste avspilling.
 */
class ServerRoutes(
    private val session: SessionStore,
    private val connectivity: Connectivity,
    baseClient: OkHttpClient,
    private val userAgent: String,
    private val api: () -> SkjoldApi,
    private val scope: CoroutineScope,
) {
    // Egne klienter uten innlogging og med egen kø: sjekkene må aldri vente bak (eller på) vanlige forespørsler.
    private val localClient = probeClient(baseClient, LOCAL_TIMEOUT_MS)
    private val fallbackClient = probeClient(baseClient, FALLBACK_TIMEOUT_MS)

    private val mutex = Mutex()
    @Volatile private var lastCheck = 0L
    @Volatile private var pendingCheck: Job? = null

    /** Lytter på nettet og innloggingen. Kalles én gang fra SkjoldGraph. */
    fun start() {
        connectivity.addNetworkChangeListener { checkSoon(delayMs = 500) }
        // Innlogget (oppstart eller ny innlogging): hent adressene til serveren.
        scope.launch {
            session.state.map { it.token to it.enteredUrl }.distinctUntilChanged().collect { (token, entered) ->
                if (token != null && entered != null) refreshEndpoints()
            }
        }
    }

    /** Sjekk rutene snart (samler en bølge av nettendringer til én sjekk). */
    fun checkSoon(delayMs: Long = 0, maxAgeMs: Long = 0) {
        pendingCheck?.cancel()
        pendingCheck = scope.launch {
            if (delayMs > 0) delay(delayMs)
            evaluate(maxAgeMs)
        }
    }

    /** Henter `/api/system/endpoints`. Nye lokale adresser: sjekk rutene med en gang. */
    suspend fun refreshEndpoints() {
        val endpoints = runCatching { api().endpoints() }.getOrNull() ?: return
        if (session.setEndpoints(endpoints) && session.current.routeKind != RouteKind.LOCAL) checkSoon()
    }

    /** Oppstart: bare de lokale adressene (høyst ca. 1,5 s). Ingenting her går ut av huset. */
    suspend fun preferLocalAtLaunch() {
        val s = session.current
        val local = RoutePlanner.localFirst(s, connectivity.isCellularOnly())
        val id = s.serverId ?: return
        if (local.isEmpty()) return
        firstAnswer(local, id, localClient, ordered = false)?.let { (url, info) ->
            session.setActiveRoute(url, RouteKind.LOCAL, info)
        }
    }

    /**
     * Sjekker rutene. `maxAgeMs`: hopp over når forrige sjekk er nyere og fant en adresse (0 = alltid).
     * Bare én sjekk om gangen.
     */
    suspend fun evaluate(maxAgeMs: Long = 0) {
        val s = session.current
        if (s.enteredUrl == null) return
        if (maxAgeMs > 0 && !s.routeUnreachable && System.currentTimeMillis() - lastCheck < maxAgeMs) return
        if (maxAgeMs > 0 && mutex.isLocked) {
            mutex.withLock { }
            return
        }
        mutex.withLock { runCheck() }
    }

    private suspend fun runCheck() {
        session.setRouteChecking(true)
        try {
            val s = session.current
            val cellularOnly = connectivity.isCellularOnly()
            val local = RoutePlanner.localFirst(s, cellularOnly)
            val id = s.serverId
            if (id != null && local.isNotEmpty()) {
                firstAnswer(local, id, localClient, ordered = false)?.let { (url, info) ->
                    session.setActiveRoute(url, RouteKind.LOCAL, info)
                    return
                }
            }
            val order = RoutePlanner.fallback(s, cellularOnly)
            firstAnswer(order, id, fallbackClient, ordered = true)?.let { (url, info) ->
                session.setActiveRoute(url, SessionStore.kindOf(url, s.enteredUrl, s.remoteUrl, s.localUrls), info)
                return
            }
            // Ingen svarte: behold ruten (den kan komme tilbake), men vis at vi ikke er tilkoblet.
            session.setRouteUnreachable(true)
        } finally {
            lastCheck = System.currentTimeMillis()
            session.setRouteChecking(false)
        }
    }

    /**
     * En API-forespørsel mot [failedBase] feilet med nettverksfeil: sjekk rutene og gi en annen adresse å prøve én gang
     * til (null = ingen bedre). Kalles fra OkHttp-tråden i ApiClient, aldri fra hovedtråden.
     */
    fun recoverBlocking(failedBase: String): String? = runBlocking { recover(failedBase) }

    suspend fun recover(failedBase: String): String? {
        val s = session.current
        if (s.allUrls.none { SessionStore.sameUrl(it, failedBase) }) return null
        // En annen forespørsel har alt byttet rute.
        s.serverUrl?.let { if (!SessionStore.sameUrl(it, failedBase)) return it }
        if (mutex.isLocked) {
            mutex.withLock { }
        } else {
            // Nettopp sjekket uten at noe bedre fantes: ikke prøv igjen for hver forespørsel.
            if (System.currentTimeMillis() - lastCheck < 3_000) return null
            evaluate(0)
        }
        val now = session.current
        if (now.routeUnreachable) return null
        return now.serverUrl?.takeIf { !SessionStore.sameUrl(it, failedBase) }
    }

    /**
     * Spør alle adressene samtidig. `ordered = false`: den første som svarer riktig. `ordered = true`: den første i
     * rekkefølgen som svarte riktig.
     */
    private suspend fun firstAnswer(urls: List<String>, serverId: String?, client: OkHttpClient, ordered: Boolean): Pair<String, SystemInfo>? {
        if (urls.isEmpty()) return null
        return coroutineScope {
            val results = Channel<Pair<Int, SystemInfo?>>(Channel.UNLIMITED)
            urls.forEachIndexed { i, url -> launch(Dispatchers.IO) { results.send(i to probe(url, client)) } }
            val done = BooleanArray(urls.size)
            val found = HashMap<Int, SystemInfo>()
            var pick: Int? = null
            var pending = urls.size
            while (pending > 0 && pick == null) {
                val (i, info) = results.receive()
                pending--
                done[i] = true
                if (info != null && RoutePlanner.accepts(info, serverId)) found[i] = info
                pick = if (!ordered) {
                    found.keys.firstOrNull()
                } else {
                    // Den første som enten fortsatt venter eller svarte: svarte den, er den valgt.
                    urls.indices.firstOrNull { !done[it] || found.containsKey(it) }?.takeIf { found.containsKey(it) }
                }
            }
            coroutineContext.cancelChildren()
            pick?.let { urls[it] to found.getValue(it) }
        }
    }

    private suspend fun probe(base: String, client: OkHttpClient): SystemInfo? = try {
        val request = Request.Builder()
            .url(base.trimEnd('/') + "/api/system/info")
            .header("User-Agent", userAgent)
            .build()
        client.newCall(request).await().use { resp ->
            if (!resp.isSuccessful) null
            else resp.body?.string()?.let { SkjoldJson.decodeFromString(SystemInfo.serializer(), it) }
        }
    } catch (e: kotlinx.coroutines.CancellationException) {
        throw e
    } catch (_: Throwable) {
        null
    }

    companion object {
        const val LOCAL_TIMEOUT_MS = 1_500L
        const val FALLBACK_TIMEOUT_MS = 4_000L

        private fun probeClient(base: OkHttpClient, timeoutMs: Long): OkHttpClient = base.newBuilder()
            .apply {
                interceptors().clear()
                networkInterceptors().clear()
            }
            .dispatcher(Dispatcher())
            .connectTimeout(timeoutMs, TimeUnit.MILLISECONDS)
            .callTimeout(timeoutMs, TimeUnit.MILLISECONDS)
            .build()

        /** Adresser på hjemmenettet: private IPv4, .local/.lan/.home.arpa og lokale IPv6. Ikke 100.64/10 (Tailscale). */
        fun isPrivateHost(host: String?): Boolean {
            val h = host?.lowercase()?.trim('[', ']') ?: return false
            if (h.endsWith(".local") || h.endsWith(".lan") || h.endsWith(".home.arpa")) return true
            val parts = h.split('.')
            if (parts.size == 4 && parts.all { p -> p.toIntOrNull() != null }) {
                val a = parts[0].toInt()
                val b = parts[1].toInt()
                return a == 10 || (a == 192 && b == 168) || (a == 172 && b in 16..31)
            }
            return h.startsWith("fd") || h.startsWith("fc") || h.startsWith("fe80:")
        }
    }
}

/** OkHttp-kall som kan avbrytes (avbryter selve kallet når korutinen avbrytes). */
private suspend fun Call.await(): Response = suspendCancellableCoroutine { cont ->
    cont.invokeOnCancellation { runCatching { cancel() } }
    enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) {
            if (cont.isActive) cont.resumeWithException(e)
        }

        override fun onResponse(call: Call, response: Response) {
            if (cont.isActive) cont.resume(response) else response.close()
        }
    })
}

/** «Tilkoblet lokalt (192.168.1.20)» / «Tilkoblet via internett» – samme tekst som på Apple. */
fun Session.connectionStatusText(): String {
    val active = serverUrl ?: return "Ikke tilkoblet"
    if (routeUnreachable) return "Får ikke kontakt med serveren"
    val host = runCatching { java.net.URI(active).host }.getOrNull()
    return if (isConnectedLocally) "Tilkoblet lokalt (${host ?: active})" else "Tilkoblet via internett"
}

val Session.isConnectedLocally: Boolean
    get() {
        val active = serverUrl ?: return false
        if (routeKind == RouteKind.LOCAL) return true
        return ServerRoutes.isPrivateHost(runCatching { java.net.URI(active).host }.getOrNull())
    }
