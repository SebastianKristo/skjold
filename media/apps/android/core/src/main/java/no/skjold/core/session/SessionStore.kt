package no.skjold.core.session

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.skjold.core.api.SkjoldJson
import no.skjold.core.repo.HomeCache
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer
import no.skjold.core.model.ArrInfo
import no.skjold.core.model.AuthResponse
import no.skjold.core.model.ServerEndpoints
import no.skjold.core.model.SystemInfo
import no.skjold.core.model.User
import java.util.UUID

private val Context.sessionDataStore: DataStore<Preferences> by preferencesDataStore(name = "skjold_session")

/** Hvilken av serverens adresser som brukes nå (lokal forbindelse, net/ServerRoutes.kt). */
enum class RouteKind { LOCAL, REMOTE, ENTERED }

data class Session(
    /**
     * Adressen forespørslene går til nå. Lokal forbindelse velger den blant [enteredUrl], [remoteUrl] og [localUrls]
     * (net/ServerRoutes.kt); uten serverId er det den innskrevne.
     */
    val serverUrl: String? = null,
    /** Adressen brukeren skrev inn (lagret). */
    val enteredUrl: String? = null,
    /** Fast id fra `/api/system/info` – en lokal adresse godtas bare når den svarer med samme id. */
    val serverId: String? = null,
    /** Lokale adresser fra `/api/system/endpoints`, f.eks. http://192.168.1.20:7979. */
    val localUrls: List<String> = emptyList(),
    /**
     * Lokale adresser appen fant selv på hjemmenettet (net/LocalDiscovery.kt), når serveren ikke kjente noen. Holdes
     * for seg: [localUrls] erstattes av serverens liste ved hver `/api/system/endpoints`.
     */
    val foundLocalUrls: List<String> = emptyList(),
    val routeKind: RouteKind = RouteKind.ENTERED,
    /** Siste sjekk av rutene fant ingen adresse som svarte. */
    val routeUnreachable: Boolean = false,
    val routeChecking: Boolean = false,
    /** «Foretrekk lokal forbindelse» (på som standard). */
    val preferLocal: Boolean = true,
    val serverName: String? = null,
    val remoteUrl: String? = null,
    /** Last `/api/system/info` said we reach the server via internet/Cloudflare (in memory only). */
    val isRemote: Boolean = false,
    val token: String? = null,
    val user: User? = null,
    val deviceId: String = "",
    /** Last `/api/system/info` (feature flags: `arr`, `profiles`). Persisted so features show at once on start. */
    val info: SystemInfo? = null,
    /**
     * This device is shared with the household (docs/PROFILES.md): `true` once `/api/profiles` answered or the admin
     * switched «Del enheten med husstanden» on, `false` when the server refused, `null` = not known yet.
     */
    val householdDevice: Boolean? = null,
) {
    val hasServer: Boolean get() = serverUrl != null
    val isLoggedIn: Boolean get() = serverUrl != null && token != null
    val isAdmin: Boolean get() = user?.isAdmin == true

    /** Sonarr/Radarr features – hidden when the server doesn't announce `arr`. */
    val arr: ArrInfo? get() = info?.arr?.takeIf { it.any }
    val profilesEnabled: Boolean get() = info?.profiles?.enabled == true

    /** Direkte-TV: bare når serveren har kanaler (som web). */
    val liveTvEnabled: Boolean get() = (info?.liveTv?.channels ?: 0) > 0

    /** Opptak: ikke for barneprofiler (serveren svarer 403). */
    val canRecordLiveTv: Boolean get() = liveTvEnabled && user?.isKid != true

    /** Lokale adresser: serverens og de appen fant selv, uten like. */
    val localCandidates: List<String> get() = (localUrls + foundLocalUrls).distinctBy { it.trimEnd('/').lowercase() }

    /** Alle adressene til serveren, uten like. */
    val allUrls: List<String> get() = listOfNotNull(enteredUrl) + localCandidates + listOfNotNull(remoteUrl)
}

/**
 * Server URL + auth token persisted in DataStore, mirrored in memory so that OkHttp
 * interceptors and URL helpers can read it synchronously.
 */
class SessionStore(private val context: Context) {
    private val _state = MutableStateFlow(Session())
    val state: StateFlow<Session> = _state.asStateFlow()
    val current: Session get() = _state.value

    private val _unauthorized = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    /** Emits when the server rejected our token (401). */
    val unauthorized: SharedFlow<Unit> = _unauthorized.asSharedFlow()

    suspend fun load() {
        val prefs = context.sessionDataStore.data.first()
        val deviceId: String = prefs[KEY_DEVICE_ID] ?: UUID.randomUUID().toString().also { id ->
            context.sessionDataStore.edit { it[KEY_DEVICE_ID] = id }
        }
        val user = prefs[KEY_USER]?.let { raw ->
            runCatching { SkjoldJson.decodeFromString(User.serializer(), raw) }.getOrNull()
        }
        val info = prefs[KEY_INFO]?.let { raw ->
            runCatching { SkjoldJson.decodeFromString(SystemInfo.serializer(), raw) }.getOrNull()
        }
        val entered = prefs[KEY_SERVER_URL]
        val localUrls = prefs[KEY_LOCAL_URLS]?.let { raw ->
            runCatching { SkjoldJson.decodeFromString(ListSerializer(String.serializer()), raw) }.getOrNull()
        } ?: emptyList()
        val foundUrls = prefs[KEY_FOUND_LOCAL_URLS]?.let { raw ->
            runCatching { SkjoldJson.decodeFromString(ListSerializer(String.serializer()), raw) }.getOrNull()
        } ?: emptyList()
        val remote = prefs[KEY_REMOTE_URL]
        // Den sist brukte adressen, hvis den hører til settet (ellers den innskrevne).
        val known = listOfNotNull(entered) + localUrls + foundUrls + listOfNotNull(remote)
        val active = prefs[KEY_ACTIVE_URL]?.takeIf { a -> known.any { sameUrl(it, a) } } ?: entered
        _state.value = Session(
            info = info,
            householdDevice = prefs[KEY_HOUSEHOLD]?.let { it == "1" },
            serverUrl = active,
            enteredUrl = entered,
            serverId = prefs[KEY_SERVER_ID] ?: info?.serverId,
            localUrls = localUrls,
            foundLocalUrls = foundUrls,
            routeKind = kindOf(active, entered, remote, localUrls + foundUrls),
            preferLocal = prefs[KEY_PREFER_LOCAL] != "0",
            serverName = prefs[KEY_SERVER_NAME],
            remoteUrl = prefs[KEY_REMOTE_URL],
            token = prefs[KEY_TOKEN],
            user = user,
            deviceId = deviceId,
        )
    }

    suspend fun setServer(url: String, info: SystemInfo) {
        val cur = current
        // Samme server på en adresse vi alt kjenner (samme serverId): behold innloggingen og de lokale adressene. En ny
        // adresse som bare påstår å ha samme serverId, regnes som en ny server (logg inn på nytt).
        val sameServer = info.serverId != null && info.serverId == cur.serverId && cur.allUrls.any { sameUrl(it, url) }
        val changed = !sameUrl(url, cur.enteredUrl) && !sameServer
        val keepLocal = info.serverId != null && info.serverId == cur.serverId
        val localUrls = if (keepLocal) cur.localUrls else emptyList()
        val foundUrls = if (keepLocal) cur.foundLocalUrls else emptyList()
        context.sessionDataStore.edit {
            it[KEY_SERVER_URL] = url
            it[KEY_ACTIVE_URL] = url
            it[KEY_SERVER_NAME] = info.name
            if (info.remoteUrl != null) it[KEY_REMOTE_URL] = info.remoteUrl else it.remove(KEY_REMOTE_URL)
            if (info.serverId != null) it[KEY_SERVER_ID] = info.serverId else it.remove(KEY_SERVER_ID)
            it[KEY_LOCAL_URLS] = SkjoldJson.encodeToString(ListSerializer(String.serializer()), localUrls)
            it[KEY_FOUND_LOCAL_URLS] = SkjoldJson.encodeToString(ListSerializer(String.serializer()), foundUrls)
            it[KEY_INFO] = SkjoldJson.encodeToString(SystemInfo.serializer(), info)
            if (changed) {
                it.remove(KEY_TOKEN)
                it.remove(KEY_USER)
                it.remove(KEY_HOUSEHOLD)
            }
        }
        if (changed) clearHomeCache()
        _state.update {
            it.copy(
                serverUrl = url,
                enteredUrl = url,
                serverId = info.serverId,
                localUrls = localUrls,
                foundLocalUrls = foundUrls,
                routeKind = RouteKind.ENTERED,
                routeUnreachable = false,
                serverName = info.name,
                remoteUrl = info.remoteUrl,
                isRemote = info.isRemote,
                info = info,
                token = if (changed) null else it.token,
                user = if (changed) null else it.user,
                householdDevice = if (changed) null else it.householdDevice,
            )
        }
    }

    /** Latest `/api/system/info` from the selected server. Lærer også serverId og den eksterne adressen. */
    suspend fun setInfo(info: SystemInfo) {
        val cur = current
        val newId = info.serverId?.takeIf { it != cur.serverId }
        // Lokale adresser fra en annen server hører ikke til denne.
        val otherServer = newId != null && cur.serverId != null
        val localUrls = if (otherServer) emptyList() else cur.localUrls
        val foundUrls = if (otherServer) emptyList() else cur.foundLocalUrls
        val remote = info.remoteUrl ?: cur.remoteUrl
        context.sessionDataStore.edit {
            it[KEY_INFO] = SkjoldJson.encodeToString(SystemInfo.serializer(), info)
            if (newId != null) {
                it[KEY_SERVER_ID] = newId
                it[KEY_LOCAL_URLS] = SkjoldJson.encodeToString(ListSerializer(String.serializer()), localUrls)
                it[KEY_FOUND_LOCAL_URLS] = SkjoldJson.encodeToString(ListSerializer(String.serializer()), foundUrls)
            }
            if (remote != null) it[KEY_REMOTE_URL] = remote
        }
        _state.update {
            it.copy(
                info = info,
                isRemote = info.isRemote,
                serverId = newId ?: it.serverId,
                localUrls = localUrls,
                foundLocalUrls = foundUrls,
                remoteUrl = remote,
            )
        }
    }

    /** `/api/system/endpoints`. Gir true når de lokale adressene ble endret. */
    suspend fun setEndpoints(endpoints: ServerEndpoints): Boolean {
        val cur = current
        if (cur.serverId != null && cur.serverId != endpoints.serverId) return false
        val local = endpoints.localUrls.mapNotNull { normalizeUrl(it) }.distinctBy { it.lowercase() }
        val remote = normalizeUrl(endpoints.remoteUrl)
        val changed = local != cur.localUrls
        context.sessionDataStore.edit {
            it[KEY_SERVER_ID] = endpoints.serverId
            it[KEY_LOCAL_URLS] = SkjoldJson.encodeToString(ListSerializer(String.serializer()), local)
            if (remote != null) it[KEY_REMOTE_URL] = remote else it.remove(KEY_REMOTE_URL)
        }
        _state.update { it.copy(serverId = endpoints.serverId, localUrls = local, remoteUrl = remote) }
        return changed
    }

    /**
     * Appen fant serveren selv på hjemmenettet (net/LocalDiscovery.kt). Huskes til serverId byttes, så den prøves
     * først neste gang. Gjelder bare serveren med [serverId].
     */
    suspend fun addFoundLocalUrl(url: String, serverId: String) {
        val norm = normalizeUrl(url) ?: return
        val cur = current
        if (cur.serverId != serverId) return
        val found = (listOf(norm) + cur.foundLocalUrls).distinctBy { it.lowercase() }.take(MAX_FOUND_LOCAL)
        context.sessionDataStore.edit {
            it[KEY_FOUND_LOCAL_URLS] = SkjoldJson.encodeToString(ListSerializer(String.serializer()), found)
        }
        _state.update { it.copy(foundLocalUrls = found) }
    }

    /** Lokal forbindelse valgte en adresse (svaret derfra gir riktig `isRemote`). */
    suspend fun setActiveRoute(url: String, kind: RouteKind, info: SystemInfo?) {
        context.sessionDataStore.edit {
            it[KEY_ACTIVE_URL] = url
            if (info != null) it[KEY_INFO] = SkjoldJson.encodeToString(SystemInfo.serializer(), info)
        }
        _state.update {
            it.copy(
                serverUrl = url,
                routeKind = kind,
                routeUnreachable = false,
                info = info ?: it.info,
                isRemote = info?.isRemote ?: it.isRemote,
            )
        }
    }

    fun setRouteChecking(checking: Boolean) {
        _state.update { it.copy(routeChecking = checking) }
    }

    fun setRouteUnreachable(unreachable: Boolean) {
        _state.update { it.copy(routeUnreachable = unreachable) }
    }

    suspend fun setPreferLocal(value: Boolean) {
        context.sessionDataStore.edit { it[KEY_PREFER_LOCAL] = if (value) "1" else "0" }
        _state.update { it.copy(preferLocal = value) }
    }

    suspend fun setHouseholdDevice(value: Boolean?) {
        context.sessionDataStore.edit {
            if (value == null) it.remove(KEY_HOUSEHOLD) else it[KEY_HOUSEHOLD] = if (value) "1" else "0"
        }
        _state.update { it.copy(householdDevice = value) }
    }

    fun setRemote(isRemote: Boolean) {
        _state.update { it.copy(isRemote = isRemote) }
    }

    suspend fun setAuth(auth: AuthResponse) {
        context.sessionDataStore.edit {
            it[KEY_TOKEN] = auth.token
            it[KEY_USER] = SkjoldJson.encodeToString(User.serializer(), auth.user)
        }
        _state.update { it.copy(token = auth.token, user = auth.user) }
    }

    suspend fun setUser(user: User, expected: Session) {
        val token = expected.token ?: return
        if (expected.user != null && expected.user.id != user.id) return
        context.sessionDataStore.edit {
            if (it[KEY_TOKEN] == token) it[KEY_USER] = SkjoldJson.encodeToString(User.serializer(), user)
        }
        _state.update { if (it.token == token) it.copy(user = user) else it }
    }

    suspend fun clearAuth() {
        clearHomeCache()
        context.sessionDataStore.edit {
            it.remove(KEY_TOKEN)
            it.remove(KEY_USER)
            it.remove(KEY_HOUSEHOLD)
        }
        _state.update { it.copy(token = null, user = null, householdDevice = null) }
    }

    suspend fun forgetServer() {
        clearHomeCache()
        context.sessionDataStore.edit {
            it.remove(KEY_TOKEN)
            it.remove(KEY_USER)
            it.remove(KEY_SERVER_URL)
            it.remove(KEY_SERVER_NAME)
            it.remove(KEY_REMOTE_URL)
            it.remove(KEY_INFO)
            it.remove(KEY_HOUSEHOLD)
            it.remove(KEY_SERVER_ID)
            it.remove(KEY_LOCAL_URLS)
            it.remove(KEY_FOUND_LOCAL_URLS)
            it.remove(KEY_ACTIVE_URL)
        }
        _state.update { Session(deviceId = it.deviceId, preferLocal = it.preferLocal) }
    }

    /** Hjem fra forrige innlogging (repo/SkjoldRepository.kt, [HomeCache]) slettes ved utlogging og ny server. */
    private suspend fun clearHomeCache() = withContext(Dispatchers.IO) { HomeCache.clear(context) }

    fun notifyUnauthorized() {
        _unauthorized.tryEmit(Unit)
    }

    companion object {
        /** Samme adresse (uten / til slutt, uten forskjell på store og små bokstaver). */
        fun sameUrl(a: String?, b: String?): Boolean =
            a != null && b != null && a.trimEnd('/').equals(b.trimEnd('/'), ignoreCase = true)

        /** `http(s)://vert[:port]` uten / til slutt, eller null. */
        fun normalizeUrl(raw: String?): String? {
            val text = raw?.trim()?.trimEnd('/') ?: return null
            if (!(text.startsWith("http://", true) || text.startsWith("https://", true))) return null
            return text.takeIf { it.substringAfter("://").isNotBlank() }
        }

        fun kindOf(url: String?, entered: String?, remote: String?, local: List<String>): RouteKind = when {
            url == null -> RouteKind.ENTERED
            local.any { sameUrl(it, url) } -> RouteKind.LOCAL
            sameUrl(remote, url) -> RouteKind.REMOTE
            else -> RouteKind.ENTERED
        }

        private val KEY_SERVER_ID = stringPreferencesKey("server_id")
        private val KEY_LOCAL_URLS = stringPreferencesKey("local_urls")
        private val KEY_FOUND_LOCAL_URLS = stringPreferencesKey("found_local_urls")
        /** Høyst så mange funne adresser (f.eks. hjemme og på hytta). */
        private const val MAX_FOUND_LOCAL = 4
        private val KEY_ACTIVE_URL = stringPreferencesKey("active_url")
        private val KEY_PREFER_LOCAL = stringPreferencesKey("prefer_local")
        private val KEY_SERVER_URL = stringPreferencesKey("server_url")
        private val KEY_SERVER_NAME = stringPreferencesKey("server_name")
        private val KEY_REMOTE_URL = stringPreferencesKey("remote_url")
        private val KEY_TOKEN = stringPreferencesKey("token")
        private val KEY_USER = stringPreferencesKey("user")
        private val KEY_DEVICE_ID = stringPreferencesKey("device_id")
        private val KEY_INFO = stringPreferencesKey("system_info")
        private val KEY_HOUSEHOLD = stringPreferencesKey("household_device")
    }
}
