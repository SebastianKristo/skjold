package no.skjold.core.repo

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import no.skjold.core.api.SkjoldJson
import no.skjold.core.SkjoldGraph
import no.skjold.core.api.userMessage
import no.skjold.core.auth.DeviceCode
import no.skjold.core.auth.DeviceLoginState
import no.skjold.core.model.DeviceLinkInfo
import no.skjold.core.model.DeviceStartRequest
import no.skjold.core.model.ExchangeRequest
import no.skjold.core.model.ArrQueueItem
import no.skjold.core.model.ArrRequest
import no.skjold.core.model.ArrSearchResults
import no.skjold.core.model.ArrShowDetail
import no.skjold.core.model.AuthResponse
import no.skjold.core.model.CalendarResponse
import no.skjold.core.model.CreateProfileRequest
import no.skjold.core.model.EpisodeRef
import no.skjold.core.model.HouseholdDeviceRequest
import no.skjold.core.model.Profile
import no.skjold.core.model.ProfileAvatar
import no.skjold.core.model.ProfilePinException
import no.skjold.core.model.ProfileSwitchRequest
import no.skjold.core.model.SeasonSelection
import no.skjold.core.model.ChangePasswordRequest
import no.skjold.core.model.Device
import no.skjold.core.model.Genre
import no.skjold.core.model.HomeResponse
import no.skjold.core.model.IdentifyRequest
import no.skjold.core.model.IdentifyResult
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.ItemsPage
import no.skjold.core.model.LoginRequest
import no.skjold.core.model.MediaInfo
import no.skjold.core.model.MediaSegment
import no.skjold.core.model.PersonDetail
import no.skjold.core.model.Qualities
import no.skjold.core.model.Quality
import no.skjold.core.model.SearchResults
import no.skjold.core.model.SegmentInput
import no.skjold.core.model.SegmentsUpdate
import no.skjold.core.model.SetupRequest
import no.skjold.core.model.SubtitleDownloadRequest
import no.skjold.core.model.SubtitleSearchResult
import no.skjold.core.model.SubtitleTrack
import no.skjold.core.model.SystemInfo
import no.skjold.core.model.User
import no.skjold.core.model.UserData
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import retrofit2.HttpException
import java.io.File
import java.io.IOException

data class ItemsQuery(
    val libraryId: String? = null,
    val types: List<String> = emptyList(),
    val genre: String? = null,
    val search: String? = null,
    val sort: String = "title", // title | year | added | rating | played | random
    val order: String = "asc",
    val unplayed: Boolean = false,
    val favorite: Boolean = false,
    val limit: Int = 100,
    val offset: Int = 0,
    val missingText: Boolean = false,
) {
    fun toMap(): Map<String, String> = buildMap {
        libraryId?.let { put("libraryId", it) }
        if (types.isNotEmpty()) put("type", types.joinToString(",") { if (missingText && it == "show") "episode" else it })
        if (missingText) put("missingText", "nor")
        genre?.let { put("genre", it) }
        search?.takeIf { it.isNotBlank() }?.let { put("search", it) }
        put("sort", sort)
        put("order", order)
        if (unplayed) put("unplayed", "1")
        if (favorite) put("favorite", "1")
        put("limit", limit.toString())
        put("offset", offset.toString())
    }
}

/** Thin layer above [no.skjold.core.api.SkjoldApi] that keeps the session in sync. */
class SkjoldRepository(private val graph: SkjoldGraph) {
    private val api get() = graph.api
    private val session get() = graph.session
    private var cachedQualities: List<Quality>? = null

    // ---- liten minnebuffer for detaljsiden
    //
    // Detaljsiden (og sesongene/episodene under) vises straks fra bufferen når du går tilbake til noe du nettopp så,
    // mens siden hentes på nytt i bakgrunnen. Bare ferske svar brukes ([CACHE_TTL_MS]), bare for samme server og
    // innlogging, og alt glemmes når noe endres (sett/favoritt/vurdering/sletting/oppdatering) eller når noe er spilt av.

    private class Cached<T>(val value: T, val at: Long, val owner: String)

    private fun <T> lru(max: Int) = object : LinkedHashMap<String, Cached<T>>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Cached<T>>?): Boolean = size > max
    }

    private val cacheLock = Any()
    private val itemCache = lru<ItemDetail>(48)
    private val childrenCache = lru<List<ItemSummary>>(48)
    /** Id-er vi vet er sesonger: detaljsiden kan da hente episodene samtidig med selve sesongen. */
    private val knownSeasons = object : LinkedHashMap<String, Boolean>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Boolean>?): Boolean = size > 400
    }
    @Volatile private var lastMutationAt = 0L

    /**
     * Sist noe ble endret: en handling her (sett, favoritt, sletting …) eller fremdrift fra spilleren. Skjermer som
     * lastet før dette, bør hente på nytt når de vises igjen.
     */
    val lastChangeAt: Long get() = maxOf(lastMutationAt, graph.progress.lastReportAt)

    private fun cacheOwner(): String = session.current.let { "${it.serverId ?: it.enteredUrl}|${it.token}" }

    private fun <T> fresh(entry: Cached<T>?, maxAgeMs: Long): T? {
        entry ?: return null
        val now = System.currentTimeMillis()
        if (entry.owner != cacheOwner() || now - entry.at > maxAgeMs || entry.at < lastChangeAt) return null
        return entry.value
    }

    /** Detaljene fra bufferen hvis de er ferske nok, ellers null. Henter ingenting. */
    fun cachedItem(id: String, maxAgeMs: Long = CACHE_TTL_MS): ItemDetail? =
        fresh(synchronized(cacheLock) { itemCache[id] }, maxAgeMs)

    /** Barna (sesonger/episoder) fra bufferen hvis de er ferske nok, ellers null. Henter ingenting. */
    fun cachedChildren(id: String, maxAgeMs: Long = CACHE_TTL_MS): List<ItemSummary>? =
        fresh(synchronized(cacheLock) { childrenCache[id] }, maxAgeMs)

    /** True når vi har sett at [id] er en sesong (fra en sesongliste). */
    fun isKnownSeason(id: String): Boolean = synchronized(cacheLock) { knownSeasons[id] == true }

    private fun rememberSeasons(items: List<ItemSummary>?) {
        if (items.isNullOrEmpty()) return
        synchronized(cacheLock) { items.forEach { if (it.type == ItemType.SEASON) knownSeasons[it.id] = true } }
    }

    /** Glem bufferen etter en endring (kalles også av skjermer som endrer noe utenom repoet, f.eks. vurdering). */
    fun invalidateCache() {
        lastMutationAt = System.currentTimeMillis()
        synchronized(cacheLock) {
            itemCache.clear()
            childrenCache.clear()
        }
    }

    // ---- server / auth

    /** Accepts "192.168.1.10", "nas.local:7979", "https://skjold.example.com" ... */
    fun candidateUrls(input: String): List<String> {
        val raw = input.trim().trimEnd('/')
        if (raw.isEmpty()) return emptyList()
        if (raw.startsWith("http://") || raw.startsWith("https://")) return listOf(raw)
        val hostPart = raw.substringBefore('/')
        val hasPort = hostPart.contains(':')
        return buildList {
            if (!hasPort) add("http://$hostPart:7979" + raw.removePrefix(hostPart))
            add("https://$raw")
            add("http://$raw")
        }.distinct()
    }

    /** Probes the candidates and stores the first that answers. */
    suspend fun connect(input: String): Pair<String, SystemInfo> {
        var lastError: Throwable = IOException("Ugyldig adresse")
        for (url in candidateUrls(input)) {
            try {
                val info = graph.apiClient.probe(url)
                session.setServer(url, info)
                return url to info
            } catch (t: Throwable) {
                lastError = t
            }
        }
        throw lastError
    }

    suspend fun skjoldApps() = api.skjoldApps()

    suspend fun systemInfo(): SystemInfo = api.systemInfo().also { session.setInfo(it) }

    /** Wi-Fi vs. mobile data (or remote access) default quality. */
    fun preferredQuality(): String =
        graph.connectivity.preferredQuality(session.current.user?.preferences, session.current.isRemote)

    suspend fun changePassword(current: String, new: String) = api.changePassword(ChangePasswordRequest(current, new))

    suspend fun devices(): List<Device> = api.devices()

    suspend fun login(username: String, password: String): User {
        val auth = api.login(LoginRequest(username.trim(), password, graph.deviceName, graph.deviceType))
        session.setAuth(auth)
        return auth.user
    }

    suspend fun setup(username: String, password: String, serverName: String?, tmdbKey: String?): User {
        val auth: AuthResponse = api.setup(
            SetupRequest(username.trim(), password, serverName?.takeIf { it.isNotBlank() }, tmdbKey?.takeIf { it.isNotBlank() }),
        )
        session.setAuth(auth)
        return auth.user
    }

    // ---- passwordless sign-in (v2)

    /**
     * «Logg inn med kode» on this (new) device: starts a request, then polls every `interval` seconds until another
     * device approves (→ the session is stored and [DeviceLoginState.SignedIn] emitted), denies or the code expires.
     * Cancel the collector to stop polling.
     */
    fun deviceLogin(): Flow<DeviceLoginState> = flow {
        emit(DeviceLoginState.Starting)
        val start = try {
            api.deviceStart(DeviceStartRequest(graph.deviceName, graph.deviceType))
        } catch (e: CancellationException) {
            throw e
        } catch (e: HttpException) {
            emit(
                DeviceLoginState.Failed(
                    if (e.code() == 404) "Serveren støtter ikke innlogging med kode ennå. Logg inn med passord." else e.userMessage(),
                ),
            )
            return@flow
        } catch (e: Throwable) {
            emit(DeviceLoginState.Failed(e.userMessage()))
            return@flow
        }
        val expiresAt = DeviceCode.parseExpiry(start.expiresAt) ?: (System.currentTimeMillis() + 10 * 60_000L)
        emit(
            DeviceLoginState.Waiting(
                code = start.code,
                displayCode = start.displayCode.ifBlank { DeviceCode.display(start.code) },
                qrUrl = start.qrUrl.ifBlank { start.code },
                linkAddress = DeviceCode.linkAddress(start.qrUrl, session.current.serverUrl),
                expiresAtMillis = expiresAt,
            ),
        )
        val intervalMs = (start.interval.coerceAtLeast(1.0) * 1000).toLong()
        var failures = 0
        while (true) {
            delay(intervalMs)
            if (System.currentTimeMillis() >= expiresAt) {
                emit(DeviceLoginState.Expired)
                return@flow
            }
            val poll = try {
                api.devicePoll(start.pollToken).also { failures = 0 }
            } catch (e: CancellationException) {
                throw e
            } catch (e: HttpException) {
                if (e.code() == 404 || e.code() == 410) {
                    emit(DeviceLoginState.Expired)
                    return@flow
                }
                failures++
                if (failures >= 15) {
                    emit(DeviceLoginState.Failed(e.userMessage()))
                    return@flow
                }
                continue
            } catch (e: Throwable) {
                failures++
                if (failures >= 15) {
                    emit(DeviceLoginState.Failed(e.userMessage()))
                    return@flow
                }
                continue
            }
            when (poll.status.lowercase()) {
                "approved" -> {
                    val token = poll.token
                    if (token.isNullOrBlank()) {
                        emit(DeviceLoginState.Failed("Serveren godkjente innloggingen, men sendte ingen nøkkel. Lag en ny kode."))
                        return@flow
                    }
                    emit(DeviceLoginState.Approving)
                    try {
                        val user = poll.user ?: api.meWithToken("Bearer $token")
                        session.setAuth(AuthResponse(token, user))
                        emit(DeviceLoginState.SignedIn(user))
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        emit(DeviceLoginState.Failed(e.userMessage()))
                    }
                    return@flow
                }
                "denied" -> {
                    emit(DeviceLoginState.Denied)
                    return@flow
                }
                "expired" -> {
                    emit(DeviceLoginState.Expired)
                    return@flow
                }
                else -> Unit // pending
            }
        }
    }

    /** Approving device: what is asking to sign in. */
    suspend fun deviceLinkInfo(code: String): DeviceLinkInfo = api.deviceInfo(DeviceCode.normalize(code))

    suspend fun approveDevice(code: String) {
        val response = api.deviceApprove(DeviceCode.normalize(code))
        if (!response.isSuccessful) throw HttpException(response)
    }

    suspend fun denyDevice(code: String) {
        val response = api.deviceDeny(DeviceCode.normalize(code))
        if (!response.isSuccessful) throw HttpException(response)
    }

    /** One-time code from the browser flow (`skjold://auth?code=…`) → session. */
    suspend fun exchange(code: String): User {
        val auth = api.exchange(ExchangeRequest(code, graph.deviceName, graph.deviceType))
        session.setAuth(auth)
        return auth.user
    }

    /**
     * Skjold går rett til serverens OIDC-start. Lokale passkeys bruker fortsatt /auth/app.
     * Med [universalPasskey] (serveren er koblet til Skjold Cloud) går passkey rett til
     * `/api/auth/skjold/start?passkey=1`, så Skjold Cloud starter passkeyen med en gang.
     */
    fun webSignInUrl(method: String, universalPasskey: Boolean = false): String? {
        val base = session.current.serverUrl?.toHttpUrlOrNull() ?: return null
        if (method in listOf("skjold", "qr", "passord", "reset")) {
            return base.newBuilder().addPathSegments("api/auth/skjold/start")
                .addQueryParameter("redirect", "skjold://auth")
                .apply { if (method != "skjold") addQueryParameter("metode", method) }.build().toString()
        }
        if (method == "passkey" && universalPasskey) {
            return base.newBuilder()
                .addPathSegments("api/auth/skjold/start")
                .addQueryParameter("redirect", "skjold://auth")
                .addQueryParameter("passkey", "1")
                .build()
                .toString()
        }
        return base.newBuilder()
            .addPathSegments("auth/app")
            .addQueryParameter("redirect", "skjold://auth")
            .addQueryParameter("deviceName", graph.deviceName)
            .addQueryParameter("deviceType", graph.deviceType)
            .addQueryParameter("method", method)
            .build()
            .toString()
    }

    suspend fun logout() {
        // Fremdrift som venter, hører til denne brukeren: send den med brukerens eget token før det blir ugyldig
        // (som ved profilbytte). Høyst noen sekunder, så «Logg ut» ikke henger når serveren er nede.
        withTimeoutOrNull(5_000) { runCatching { graph.progress.flush() } }
        runCatching { api.logout() }
        session.clearAuth()
    }

    suspend fun refreshUser(): User? = runCatching {
        val expected = session.current
        api.me().also { session.setUser(it, expected) }.takeIf { expected.token == session.current.token }
    }.getOrNull()

    /** PATCH a subset of preferences. Values: String, Boolean, Number or null. */
    suspend fun updatePreferences(changes: Map<String, Any?>): User {
        val body = buildJsonObject {
            changes.forEach { (key, value) ->
                put(
                    key,
                    when (value) {
                        null -> JsonNull
                        is String -> JsonPrimitive(value)
                        is Boolean -> JsonPrimitive(value)
                        is Number -> JsonPrimitive(value)
                        else -> JsonPrimitive(value.toString())
                    },
                )
            }
        }
        val expected = session.current
        val user = api.updatePreferences(body, no.skjold.core.OfflineOwner.forSession(expected))
        session.setUser(user, expected)
        return user
    }

    suspend fun qualities(): List<Quality> {
        cachedQualities?.let { return it }
        return runCatching { api.qualities() }.getOrNull()?.takeIf { it.isNotEmpty() }
            ?.also { cachedQualities = it } ?: Qualities.defaults
    }

    // ---- browsing

    suspend fun home(): HomeResponse = api.home().also { saveHome(it) }

    // ---- Hjem fra disk ved kald start
    //
    // Siste svar fra /api/home lagres i cacheDir (per server og bruker), så Hjem på telefon og nettbrett vises med en
    // gang appen starter mens det ferske svaret hentes. Glemmes ved utlogging og bytte av server (se [HomeCache.clear]).

    @Volatile private var lastSavedHome: Pair<String, HomeResponse>? = null

    private fun homeOwner(): String? = session.current.let { s ->
        val user = s.user?.id ?: return null
        val server = s.serverId ?: s.enteredUrl ?: return null
        "$server|$user"
    }

    /** Hjem slik det var sist for denne serveren og brukeren, eller null. Leses fra disk utenfor hovedtråden. */
    suspend fun cachedHome(): HomeResponse? {
        if (graph.isTv) return null
        val owner = homeOwner() ?: return null
        return withContext(Dispatchers.IO) { HomeCache.read(graph.context, owner) }
    }

    private fun saveHome(home: HomeResponse) {
        if (graph.isTv) return
        val owner = homeOwner() ?: return
        graph.appScope.launch {
            // Uendret svar (vanlig ved stille oppdateringer) skrives ikke på nytt; sammenligningen skjer her, ikke på hovedtråden.
            if (lastSavedHome?.let { it.first == owner && it.second == home } == true) return@launch
            // Logget ut eller byttet bruker mens svaret var på vei: ikke lagre.
            if (homeOwner() != owner) return@launch
            HomeCache.write(graph.context, owner, home)
            lastSavedHome = owner to home
        }
    }

    /**
     * «Noe nytt i biblioteket»: tallet fra GET /api/libraries/changes hvert 30. sekund så lenge noen samler (Hjem
     * samler bare mens appen er i forgrunnen). Når tallet endrer seg, lastes Hjem på nytt i stillhet. Feil hoppes over.
     */
    fun libraryVersions(intervalMs: Long = 30_000): Flow<Long> = flow {
        while (true) {
            val version = try {
                api.libraryChanges().version
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                null
            }
            if (version != null) emit(version)
            delay(intervalMs)
        }
    }
    suspend fun items(query: ItemsQuery): ItemsPage = api.items(query.toMap())
    /** Henter alltid fra serveren, og legger svaret i bufferen (se [cachedItem]). */
    suspend fun item(id: String): ItemDetail {
        // Tiden og eieren tas før kallet: endres noe mens det pågår, regnes svaret som gammelt.
        val at = System.currentTimeMillis()
        val owner = cacheOwner()
        return api.item(id).also { detail ->
            synchronized(cacheLock) { itemCache[id] = Cached(detail, at, owner) }
            rememberSeasons(detail.seasons)
        }
    }

    /** Henter alltid fra serveren, og legger svaret i bufferen (se [cachedChildren]). */
    suspend fun children(id: String): List<ItemSummary> {
        val at = System.currentTimeMillis()
        val owner = cacheOwner()
        return api.children(id).also { list ->
            synchronized(cacheLock) { childrenCache[id] = Cached(list, at, owner) }
            rememberSeasons(list)
        }
    }
    suspend fun mediaInfo(id: String): MediaInfo = api.mediaInfo(id)
    suspend fun similar(id: String): List<ItemSummary> = runCatching { api.similar(id) }.getOrDefault(emptyList())
    suspend fun genres(type: String): List<Genre> = runCatching { api.genres(type) }.getOrDefault(emptyList())
    /** Radene i «Anbefalt» for filmer eller serier (`GET /api/recommended?layout=extended`). */
    suspend fun libraryRows(type: String): List<no.skjold.core.model.LibraryRow> = api.recommended(type, "extended").rows
    suspend fun search(query: String): SearchResults = api.search(query)
    suspend fun person(id: String): PersonDetail = api.person(id)

    suspend fun setPlayed(id: String, played: Boolean): UserData =
        (if (played) api.markPlayed(id) else api.markUnplayed(id)).also { invalidateCache() }

    suspend fun setFavorite(id: String, favorite: Boolean): UserData =
        (if (favorite) api.addFavorite(id) else api.removeFavorite(id)).also { invalidateCache() }

    suspend fun hideResume(id: String): UserData = api.hideResume(id).also { invalidateCache() }

    /** «Fjern fra Nylig sett»: tittelen (og serien til en episode) tas ut av radene til den sees igjen. */
    suspend fun hideWatched(id: String) {
        val r = api.hideWatched(id)
        invalidateCache()
        if (!r.isSuccessful) throw HttpException(r)
    }

    // ---- admin

    suspend fun identifySearch(id: String, query: String?, year: Int?): List<IdentifyResult> =
        api.identifySearch(id, query?.takeIf { it.isNotBlank() }, year)

    suspend fun identify(id: String, tmdbId: Long): ItemDetail =
        api.identify(id, IdentifyRequest(tmdbId)).also { invalidateCache() }
    suspend fun refreshMetadata(id: String): ItemDetail = api.refresh(id).also { invalidateCache() }

    /** «Slett filer»: sletter filene til elementet fra disken (alle versjonene). */
    suspend fun deleteItemMedia(id: String) {
        try {
            api.deleteItemMedia(id).ensureSuccess()
        } finally {
            invalidateCache()
        }
    }
    suspend fun segments(id: String): List<MediaSegment> = api.segments(id)

    suspend fun saveSegments(id: String, segments: List<SegmentInput>) =
        api.putSegments(id, SegmentsUpdate(segments))

    suspend fun detectSegments(id: String): String = api.detectSegments(id).taskId

    suspend fun uploadSubtitle(id: String, name: String, language: String, content: String) =
        api.uploadSubtitle(id, no.skjold.core.model.SubtitleUpload(name, language, content))

    suspend fun searchSubtitles(id: String, languages: List<String>): List<SubtitleSearchResult> =
        api.searchSubtitles(id, languages.joinToString(",").ifBlank { null })

    suspend fun downloadSubtitle(id: String, result: SubtitleSearchResult): SubtitleTrack =
        api.downloadSubtitle(id, SubtitleDownloadRequest(result.provider, result.id, result.language, result.release, result.hearingImpaired, result.forced))

    // ---- Direkte-TV (docs/DIREKTE-TV.md)

    suspend fun liveChannels(): List<no.skjold.core.model.LiveChannel> = api.liveChannels()

    suspend fun liveGuide(fromMillis: Long, toMillis: Long): no.skjold.core.model.LiveGuide =
        api.liveGuide(no.skjold.core.model.LiveTime.iso(fromMillis), no.skjold.core.model.LiveTime.iso(toMillis))

    suspend fun liveProgram(id: String): no.skjold.core.model.LiveProgram = api.liveProgram(id)

    /** Direkte via Skjold først ([direct]); `direct = false` + [fallbackReason] = Jellyfin (grunnen logges på serveren). */
    suspend fun livePlayback(channelId: String, direct: Boolean, fallbackReason: String? = null): no.skjold.core.model.LivePlayback =
        api.livePlayback(channelId, no.skjold.core.model.LivePlayRequest(preferredQuality(), direct, fallbackReason))

    suspend fun liveRecordings(): no.skjold.core.model.LiveRecordingsOverview = api.liveRecordings()

    /** «Ta opp dette programmet» eller «Ta opp serien» (alle sendinger med samme tittel på kanalen). */
    suspend fun liveRecord(programId: String, series: Boolean, newOnly: Boolean = true, keepCount: Int? = null, keepDays: Int? = null) =
        api.liveRecord(
            if (series) {
                no.skjold.core.model.LiveRecordRequest(programId, series = true, newOnly = newOnly, keepCount = keepCount, keepDays = keepDays)
            } else {
                no.skjold.core.model.LiveRecordRequest(programId)
            },
        ).overview

    suspend fun liveCancelRecording(id: String) = api.liveCancelRecording(id)
    suspend fun liveDeleteRecording(id: String) = api.liveDeleteRecording(id)
    suspend fun liveDeleteRule(id: String) = api.liveDeleteRule(id)

    // ---- calendar (docs/ARR.md §2)

    /** @param from/to `YYYY-MM-DD`, @param scope [no.skjold.core.model.CalendarScope]. */
    // Dagene i brukerens tidssone, ikke datoen hos TV-kanalen
    suspend fun calendar(from: String, to: String, scope: String): CalendarResponse =
        api.calendar(from, to, scope, java.util.TimeZone.getDefault().id)

    // ---- Sonarr / Radarr (docs/ARR.md)

    /** @param type movie | show | all */
    suspend fun arrSearch(query: String, type: String = "all"): ArrSearchResults = api.arrSearch(query.trim(), type)

    suspend fun arrShow(tvdbId: Long, season: Int? = null): ArrShowDetail = api.arrShow(tvdbId, season)
    suspend fun prepareShow(id: Long) = api.prepare(id).ensureSuccess()
    suspend fun releases(id: Long, season: Int?, episode: Int?) = api.releases(buildJsonObject {
        put("kind", if (season == null) "radarr" else "sonarr")
        put("externalId", id)
        season?.let { put("season", it) }
        episode?.let { put("episode", it) }
    })
    suspend fun grab(id: String) = api.grab(id).ensureSuccess()
    suspend fun torrents() = api.torrents()
    suspend fun torrent(hash: String) = api.torrent(hash)
    suspend fun controlTorrent(hash: String, start: Boolean) = api.control(hash, if (start) "start" else "stop").ensureSuccess()

    suspend fun requestMovie(tmdbId: Long): ArrRequest = createRequest(
        buildJsonObject {
            put("kind", "movie")
            put("tmdbId", tmdbId)
        },
    )

    suspend fun requestShow(tvdbId: Long, seasons: SeasonSelection): ArrRequest = createRequest(
        buildJsonObject {
            put("kind", "show")
            put("tvdbId", tvdbId)
            when (seasons) {
                SeasonSelection.All -> put("seasons", "all")
                SeasonSelection.Future -> put("seasons", "future")
                is SeasonSelection.Seasons -> putJsonArray("seasons") { seasons.numbers.distinct().sorted().forEach { add(it) } }
            }
        },
    )

    suspend fun requestEpisodes(tvdbId: Long, episodes: List<EpisodeRef>): ArrRequest = createRequest(
        buildJsonObject {
            put("kind", "episodes")
            put("tvdbId", tvdbId)
            putJsonArray("episodes") {
                episodes.distinct().forEach { ep ->
                    addJsonObject {
                        put("season", ep.season)
                        put("episode", ep.episode)
                    }
                }
            }
        },
    )

    /** The server may answer with the request itself or `{ request: … }`; anything else → a request without status. */
    private suspend fun createRequest(body: JsonObject): ArrRequest {
        val element = api.createArrRequest(body)
        val obj = (element as? JsonObject)?.let { (it["request"] as? JsonObject) ?: it } ?: return ArrRequest()
        return runCatching { SkjoldJson.decodeFromJsonElement(ArrRequest.serializer(), obj) }.getOrDefault(ArrRequest())
    }

    /** @param mine true → `?mine=1` (own requests); false → everyone's (admin). */
    suspend fun arrRequests(mine: Boolean): List<ArrRequest> {
        val element = api.arrRequests(if (mine) 1 else null)
        val array: JsonArray = when (element) {
            is JsonArray -> element
            is JsonObject -> (element["requests"] ?: element["items"]) as? JsonArray ?: JsonArray(emptyList())
            else -> JsonArray(emptyList())
        }
        return array.mapNotNull { runCatching { SkjoldJson.decodeFromJsonElement(ArrRequest.serializer(), it) }.getOrNull() }
    }

    suspend fun approveRequest(id: String) = api.approveArrRequest(id).ensureSuccess()
    suspend fun declineRequest(id: String) = api.declineArrRequest(id).ensureSuccess()
    suspend fun cancelRequest(id: String) = api.deleteArrRequest(id).ensureSuccess()

    suspend fun arrQueue(): List<ArrQueueItem> = api.arrQueue()
    suspend fun removeFromQueue(kind: String, id: String) = api.deleteArrQueueItem(kind, id).ensureSuccess()

    // ---- household profiles (docs/PROFILES.md)

    /**
     * Profiles of the household. Also records whether this is a household device: the server only answers on one
     * (403/401 otherwise → [no.skjold.core.session.Session.householdDevice] = false and the error is rethrown).
     */
    suspend fun profiles(): List<Profile> {
        try {
            return api.profiles().also { session.setHouseholdDevice(true) }
        } catch (e: HttpException) {
            if (e.code() == 401 || e.code() == 403 || e.code() == 404) session.setHouseholdDevice(false)
            throw e
        }
    }

    /**
     * Switches this device to [profileId]. The server issues a new token for the same device (the old one becomes
     * invalid), which replaces the stored token. Throws [ProfilePinException] for a wrong PIN or while locked.
     */
    suspend fun switchProfile(profileId: String, pin: String?): User {
        runCatching { graph.progress.flush() } // progress of the previous profile goes out with its own token
        val auth = try {
            api.switchProfile(profileId, ProfileSwitchRequest(pin?.takeIf { it.isNotBlank() }))
        } catch (e: HttpException) {
            when (e.code()) {
                401 -> throw ProfilePinException(false, if (pin.isNullOrBlank()) "Profilen krever PIN-kode." else "Feil PIN-kode. Prøv igjen.")
                423, 429 -> throw ProfilePinException(true, "For mange feil forsøk. Vent ett minutt og prøv igjen.")
                else -> throw e
            }
        }
        session.setAuth(auth)
        cachedQualities = null
        return auth.user
    }

    suspend fun createProfile(name: String, avatar: ProfileAvatar?, isKid: Boolean, maxRating: String?, pin: String?): Profile =
        api.createProfile(
            CreateProfileRequest(
                name = name.trim(),
                avatar = avatar,
                isKid = isKid,
                maxRating = maxRating?.takeIf { isKid && it.isNotBlank() },
                pin = pin?.takeIf { it.length == 4 },
            ),
        )

    /** PATCH a subset (`name`, `avatar`, `isKid`, `maxRating`, `pin` – null removes the PIN). */
    suspend fun updateProfile(id: String, changes: JsonObject): Profile = api.updateProfile(id, changes)

    suspend fun deleteProfile(id: String) = api.deleteProfile(id).ensureSuccess()

    /** «Del enheten med husstanden» (admin token). */
    suspend fun setHouseholdDevice(enabled: Boolean) {
        api.setHouseholdDevice(HouseholdDeviceRequest(enabled)).ensureSuccess()
        session.setHouseholdDevice(enabled)
    }

    private fun retrofit2.Response<Unit>.ensureSuccess() {
        if (!isSuccessful) throw HttpException(this)
    }

    suspend fun <T> io(block: suspend () -> T): T = withContext(Dispatchers.IO) { block() }

    companion object {
        /** Så lenge et svar i bufferen vises uten å vente på serveren (siden hentes likevel på nytt i bakgrunnen). */
        const val CACHE_TTL_MS = 60_000L
    }
}

/** Siste /api/home på disk (`cacheDir/home-cache.json`), merket med server og bruker. */
internal object HomeCache {
    private const val FILE = "home-cache.json"
    /** Eldre enn en uke: ikke vis det, vent på serveren som før. */
    private const val MAX_AGE_MS = 7L * 24 * 60 * 60 * 1000
    private val lock = Any()

    @Serializable
    private class Entry(val owner: String, val savedAt: Long, val home: HomeResponse)

    private fun file(context: Context) = File(context.cacheDir, FILE)

    fun read(context: Context, owner: String): HomeResponse? {
        return runCatching {
            val f = file(context)
            if (!f.exists()) return null
            val entry = SkjoldJson.decodeFromString(Entry.serializer(), f.readText())
            entry.home.takeIf { entry.owner == owner && System.currentTimeMillis() - entry.savedAt in 0..MAX_AGE_MS }
        }.getOrNull()
    }

    fun write(context: Context, owner: String, home: HomeResponse) {
        synchronized(lock) {
            runCatching {
                val tmp = File(context.cacheDir, "$FILE.tmp")
                tmp.writeText(SkjoldJson.encodeToString(Entry.serializer(), Entry(owner, System.currentTimeMillis(), home)))
                if (!tmp.renameTo(file(context))) tmp.delete()
            }
        }
    }

    /** Utlogging og ny server: Hjem fra forrige innlogging skal ikke ligge igjen på disk. */
    fun clear(context: Context) {
        synchronized(lock) { runCatching { file(context).delete() } }
    }
}
