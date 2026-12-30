package no.skjold.core.model

import kotlinx.serialization.Serializable

// Models mirror docs/API.md. All fields have defaults so that a missing/new field on the
// server never breaks decoding (Json is configured with ignoreUnknownKeys + coerceInputValues).

@Serializable
data class SystemInfo(
    val name: String = "Skjold",
    val version: String = "",
    /** Fast id for serveren. Lokal forbindelse (net/ServerRoutes.kt) godtar en lokal adresse bare med samme id. */
    val serverId: String? = null,
    val setupRequired: Boolean = false,
    val remoteUrl: String? = null,
    /** The request reached the server via Cloudflare/internet → treat like mobile data. */
    val isRemote: Boolean = false,
    /** Passwordless sign-in methods (API v2). Defaults to "nothing" on older servers. */
    val auth: AuthMethods = AuthMethods(),
    /** Sonarr/Radarr (docs/ARR.md). Missing on servers without it → calendar releases, «Søk og last ned» and the server queue stay hidden. */
    val arr: ArrInfo? = null,
    /** Household profiles (docs/PROFILES.md). Missing → «Hvem ser på?» stays hidden. */
    val profiles: ProfilesInfo? = null,
    /** Direkte-TV (docs/DIREKTE-TV.md). Missing or 0 channels → «Direkte-TV» stays hidden. */
    val liveTv: LiveTvInfo? = null,
)

/** `GET /api/system/endpoints` (krever innlogging): adressene til serveren, for lokal forbindelse. */
@Serializable
data class ServerEndpoints(
    val serverId: String,
    val localUrls: List<String> = emptyList(),
    val remoteUrl: String? = null,
)

@Serializable
data class AuthMethods(
    val passkeys: Boolean = false,
    val deviceLogin: Boolean = false,
    val skjoldId: SkjoldIdInfo = SkjoldIdInfo(),
)

@Serializable
data class SkjoldIdInfo(
    val enabled: Boolean = false,
    val label: String = "",
    /** Koblet til Skjold Cloud: «Logg inn med passkey» bruker den universelle Skjold-passkeyen (login_hint=passkey). */
    val passkey: Boolean = false,
    /** `<cloud>/konto/?side=sikkerhet` – der den universelle passkeyen administreres. */
    val passkeyAccountUrl: String? = null,
)

// ---- «Logg inn med kode» / «Koble til en enhet» / browser exchange (docs/API.md «Innlogging uten passord»)

@Serializable
data class DeviceStartRequest(val deviceName: String, val deviceType: String)

@Serializable
data class DeviceStartResponse(
    val code: String = "",
    val displayCode: String = "",
    val qrUrl: String = "",
    val pollToken: String = "",
    /** Seconds between polls. */
    val interval: Double = 2.0,
    /** ISO 8601 string or epoch (s/ms) – parsed by [no.skjold.core.auth.DeviceCode.parseExpiry]. */
    val expiresAt: kotlinx.serialization.json.JsonElement? = null,
)

@Serializable
data class DevicePollResponse(
    val status: String = "pending", // pending | approved | denied | expired
    val token: String? = null,
    val user: User? = null,
)

@Serializable
data class DeviceLinkInfo(
    val code: String = "",
    val deviceName: String = "",
    val deviceType: String = "",
    val createdAt: String? = null,
    val ip: String? = null,
)

@Serializable
data class ExchangeRequest(val code: String, val deviceName: String, val deviceType: String)

@Serializable
data class SetupRequest(
    val username: String,
    val password: String,
    val serverName: String? = null,
    val tmdbApiKey: String? = null,
)

@Serializable
data class LoginRequest(
    val username: String,
    val password: String,
    val deviceName: String? = null,
    val deviceType: String? = null,
)

@Serializable
data class AuthResponse(val token: String, val user: User)

@Serializable
data class User(
    val id: String,
    val username: String,
    val isAdmin: Boolean = false,
    val preferences: UserPreferences = UserPreferences(),
    // Household profiles (docs/PROFILES.md) – optional, older servers send none of these.
    val name: String? = null,
    val avatarUrl: String? = null,
    val avatar: ProfileAvatar? = null,
    val isKid: Boolean = false,
    val maxRating: String? = null,
    val skjoldSession: Boolean = false,
    val skjoldLinked: Boolean = false,
    val source: String? = null,
) {
    val showsSkjoldRing: Boolean get() = skjoldSession || skjoldLinked || source == "skjold"
    val displayName: String get() = name?.takeIf { it.isNotBlank() } ?: username
}

/** `Preferences` in API.md. */
@Serializable
data class UserPreferences(
    val subtitleLanguage: String? = null,
    val subtitleMode: String = "auto", // off | auto | always | forcedOnly
    val audioLanguage: String? = null,
    val qualityWifi: String = "original",
    val qualityCellular: String = "720p-3",
    val autoSkipIntro: Boolean = false,
    val autoPlayNext: Boolean = true,
    val metadataLanguage: String = "nb-NO",
    /** Reklame i opptak: "ask" (knappen «Hopp over reklame»), "auto" (hopper over selv) eller "off" */
    val skipCommercials: String = "ask",
    /**
     * «Hopp over» per bruker, likt i alle klientene: "auto" (Hopp automatisk), "ask" (Vis knapp) eller "off" (Av).
     * Null fra eldre servere – da gjelder `autoSkipIntro`.
     */
    val skipIntro: String? = null,
    val skipRecap: String? = null,
    val skipCredits: String? = null,
    /** «Slett etter sett»: standardvalget for nye nedlastinger */
    val downloadsDeleteWatched: Boolean = false,
) {
    private fun legacy() = if (autoSkipIntro) "auto" else "ask"
    val introMode: String get() = skipIntro?.takeIf { it in SKIP_MODES } ?: legacy()
    val recapMode: String get() = skipRecap?.takeIf { it in SKIP_MODES } ?: legacy()
    val creditsMode: String get() = skipCredits?.takeIf { it in SKIP_MODES } ?: "ask"

    companion object {
        val SKIP_MODES = setOf("ask", "auto", "off")
    }
}

@Serializable
data class Quality(
    val id: String,
    val label: String,
    val maxHeight: Int? = null,
    val videoBitrate: Int? = null,
    val audioBitrate: Int? = null,
)

object Qualities {
    const val ORIGINAL = "original"

    /** Fallback if `/api/qualities` is unreachable. */
    val defaults = listOf(
        Quality("original", "Original"),
        Quality("1080p-8", "1080p (8 Mbps)", 1080, 8000, 192),
        Quality("1080p-4", "1080p (4 Mbps)", 1080, 4000, 160),
        Quality("720p-3", "720p (3 Mbps)", 720, 3000, 128),
        Quality("720p-1.5", "720p (1,5 Mbps)", 720, 1500, 128),
        Quality("480p-1", "480p (1 Mbps)", 480, 1000, 96),
        Quality("360p-0.5", "360p (0,5 Mbps)", 360, 500, 64),
    )

    fun label(id: String?): String = defaults.firstOrNull { it.id == id }?.label ?: (id ?: "Original")
}

@Serializable
data class UserData(
    val played: Boolean = false,
    val position: Double = 0.0,
    val progress: Double = 0.0,
    val lastPlayedAt: String? = null,
    val favorite: Boolean = false,
    val playCount: Int = 0,
)

object ItemType {
    const val MOVIE = "movie"
    const val SHOW = "show"
    const val SEASON = "season"
    const val EPISODE = "episode"
}

/** Common fields of [ItemSummary] and [ItemDetail] so UI components accept both. */
interface BaseItem {
    val id: String
    val type: String
    val title: String
    val year: Int?
    val posterUrl: String?
    val backdropUrl: String?
    val thumbUrl: String?
    val logoUrl: String?
    val rating: Double?
    val officialRating: String?
    val runtime: Double?
    val genres: List<String>
    val showId: String?
    val showTitle: String?
    val seasonId: String?
    val seasonNumber: Int?
    val episodeNumber: Int?
    /** Episoder: tittelen er bare «Episode 3» (serveren fant ikke noe ekte navn). null fra eldre servere – se episodeTitle(). */
    val titleIsGeneric: Boolean?
    val childCount: Int?
    val unplayedCount: Int?
    val userData: UserData
}

@Serializable
data class ItemSummary(
    override val id: String,
    override val type: String = ItemType.MOVIE,
    override val title: String = "",
    override val year: Int? = null,
    override val posterUrl: String? = null,
    override val backdropUrl: String? = null,
    override val thumbUrl: String? = null,
    override val logoUrl: String? = null,
    override val rating: Double? = null,
    override val officialRating: String? = null,
    override val runtime: Double? = null,
    override val genres: List<String> = emptyList(),
    override val showId: String? = null,
    override val showTitle: String? = null,
    override val seasonId: String? = null,
    override val seasonNumber: Int? = null,
    override val episodeNumber: Int? = null,
    override val titleIsGeneric: Boolean? = null,
    override val childCount: Int? = null,
    override val unplayedCount: Int? = null,
    override val userData: UserData = UserData(),
    /** Multi-episode files (S01E01E02). */
    val episodeEnd: Int? = null,
    val premiereDate: String? = null,
    val addedAt: String? = null,
    val badges: List<String> = emptyList(),
    /** Only present in `/api/people/:id` items. */
    val role: String? = null,
    /** Episodes only (for episode lists). */
    val overview: String? = null,
    /** Personsiden: biblioteket tittelen ligger i («Mediebiblioteker»). */
    val libraryId: String? = null,
) : BaseItem

@Serializable
data class ExternalIds(
    val tmdb: Long? = null,
    val imdb: String? = null,
    val tvdb: Long? = null,
)

@Serializable
data class Credit(
    val personId: String,
    val name: String = "",
    val role: String = "",
    val profileUrl: String? = null,
    /** Episodes: guest star of this episode (the show's regulars come first). */
    val guest: Boolean = false,
)

@Serializable
data class VideoInfo(
    val codec: String = "",
    val width: Int = 0,
    val height: Int = 0,
    val profile: String? = null,
    val hdr: String = "SDR", // SDR | HDR10 | HLG | DV
    val bitDepth: Int = 8,
)

@Serializable
data class AudioTrack(
    val index: Int,
    val language: String? = null,
    val title: String? = null,
    val codec: String = "",
    val channels: Int = 2,
    val default: Boolean = false,
)

@Serializable
data class SubtitleTrack(
    val id: String,
    val language: String? = null,
    val title: String? = null,
    val format: String = "",
    val source: String = "embedded",
    val forced: Boolean = false,
    val default: Boolean = false,
    val textBased: Boolean = true,
    val hearingImpaired: Boolean = false,
    val offsetMs: Int = 0,
    val edited: Boolean = false,
    val url: String? = null,
)

@Serializable
data class MediaSource(
    val id: String,
    val path: String = "",
    val container: String = "",
    val size: Long = 0,
    val duration: Double = 0.0,
    val bitrate: Double = 0.0,
    val video: VideoInfo? = null,
    val audioTracks: List<AudioTrack> = emptyList(),
    val subtitleTracks: List<SubtitleTrack> = emptyList(),
)

object SegmentType {
    const val INTRO = "intro"
    const val RECAP = "recap"
    const val CREDITS = "credits"
    const val PREVIEW = "preview"
    /** Reklamepause i opptak fra Direkte-TV (Comskip eller svart bilde + stillhet) */
    const val COMMERCIAL = "commercial"
}

@Serializable
data class MediaSegment(
    val id: String = "",
    val type: String,
    val start: Double,
    val end: Double,
    val source: String = "manual",
)

@Serializable
data class ItemDetail(
    override val id: String,
    override val type: String = ItemType.MOVIE,
    override val title: String = "",
    override val year: Int? = null,
    override val posterUrl: String? = null,
    override val backdropUrl: String? = null,
    override val thumbUrl: String? = null,
    override val logoUrl: String? = null,
    override val rating: Double? = null,
    override val officialRating: String? = null,
    override val runtime: Double? = null,
    override val genres: List<String> = emptyList(),
    override val showId: String? = null,
    override val showTitle: String? = null,
    override val seasonId: String? = null,
    override val seasonNumber: Int? = null,
    override val episodeNumber: Int? = null,
    override val titleIsGeneric: Boolean? = null,
    override val childCount: Int? = null,
    override val unplayedCount: Int? = null,
    override val userData: UserData = UserData(),
    val originalTitle: String? = null,
    val overview: String? = null,
    val tagline: String? = null,
    val premiereDate: String? = null,
    val studios: List<String> = emptyList(),
    val status: String? = null,
    val externalIds: ExternalIds = ExternalIds(),
    val cast: List<Credit> = emptyList(),
    val crew: List<Credit> = emptyList(),
    val mediaSources: List<MediaSource> = emptyList(),
    val seasons: List<ItemSummary>? = null,
    val nextUp: ItemSummary? = null,
    val segments: List<MediaSegment> = emptyList(),
    val lockedFields: List<String> = emptyList(),
    val trailerUrl: String? = null,
    /** 0–100 (kritikerne, bare Jellyfin-motoren): rosetten ved siden av stjernen på detaljsiden. */
    val criticRating: Double? = null,
) : BaseItem

fun BaseItem.toSummary(): ItemSummary = this as? ItemSummary ?: ItemSummary(
    id = id, type = type, title = title, year = year, posterUrl = posterUrl, backdropUrl = backdropUrl,
    thumbUrl = thumbUrl, logoUrl = logoUrl, rating = rating, officialRating = officialRating, runtime = runtime,
    genres = genres, showId = showId, showTitle = showTitle, seasonId = seasonId, seasonNumber = seasonNumber,
    episodeNumber = episodeNumber, titleIsGeneric = titleIsGeneric, childCount = childCount, unplayedCount = unplayedCount, userData = userData,
    overview = (this as? ItemDetail)?.overview,
)

fun BaseItem.withUserData(data: UserData): BaseItem = when (this) {
    is ItemDetail -> copy(userData = data)
    is ItemSummary -> copy(userData = data)
    else -> toSummary().copy(userData = data)
}

@Serializable
data class HomeRow(
    val title: String = "",
    val reason: String = "",
    val items: List<ItemSummary> = emptyList(),
)

/** GET /api/libraries/changes: `version` endres når serveren fikk noe nytt i biblioteket. Sammenlign bare for likhet. */
@Serializable
data class LibraryChanges(
    val version: Long = 0,
    val changedAt: String? = null,
    val summary: String? = null,
)

@Serializable
data class HomeResponse(
    val continueWatching: List<ItemSummary> = emptyList(),
    val nextUp: List<ItemSummary> = emptyList(),
    val recentMovies: List<ItemSummary> = emptyList(),
    val recentShows: List<ItemSummary> = emptyList(),
    /** «Nylig utgitte episoder»: utgitt de siste 60 dagene, nyeste først, sette og usette (nyere servere). */
    val recentlyReleasedEpisodes: List<ItemSummary> = emptyList(),
    /** «Nylig utgitte filmer»: samme utvalg for filmer (nyere servere). */
    val recentlyReleasedMovies: List<ItemSummary> = emptyList(),
    val featured: List<ItemDetail> = emptyList(),
    val rows: List<HomeRow> = emptyList(),
    /** «Populært på serveren» (valgfritt; nyere servere). */
    val popular: List<ItemSummary> = emptyList(),
)

@Serializable
data class Library(
    val id: String,
    val name: String = "",
    val type: String = "movies",
    val paths: List<String> = emptyList(),
    val itemCount: Int = 0,
    val lastScanAt: String? = null,
)

@Serializable
data class ItemsPage(
    val items: List<ItemSummary> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class Genre(
    val name: String,
    val count: Int = 0,
    val backdropUrl: String? = null,
    /** Dempet farge til flisen i «Kategorier» («#386270»). Mangler hos eldre servere. */
    val color: String? = null,
)

/** En rad i «Anbefalt» på biblioteksidene (`GET /api/recommended?layout=extended`). */
@Serializable
data class LibraryRow(
    val key: String = "",
    val title: String = "",
    /** Spørrestreng til «Se alle» («?tab=library&sort=added&order=desc»). */
    val seeAll: String? = null,
    val items: List<ItemSummary> = emptyList(),
)

@Serializable
data class LibraryRowsResponse(val rows: List<LibraryRow> = emptyList())

@Serializable
data class Person(
    val id: String,
    val name: String = "",
    val profileUrl: String? = null,
    val knownFor: String? = null,
)

@Serializable
data class PersonDetail(
    val id: String,
    val name: String = "",
    val profileUrl: String? = null,
    val knownFor: String? = null,
    val biography: String? = null,
    val birthday: String? = null,
    val deathday: String? = null,
    val placeOfBirth: String? = null,
    val items: List<ItemSummary> = emptyList(),
)

@Serializable
data class SearchResults(
    val movies: List<ItemSummary> = emptyList(),
    val shows: List<ItemSummary> = emptyList(),
    val episodes: List<ItemSummary> = emptyList(),
    val people: List<Person> = emptyList(),
) {
    val isEmpty: Boolean get() = movies.isEmpty() && shows.isEmpty() && episodes.isEmpty() && people.isEmpty()
}

@Serializable
data class IdentifyResult(
    val tmdbId: Long,
    val title: String = "",
    val year: Int? = null,
    val overview: String? = null,
    val posterUrl: String? = null, // absolute TMDB url
    val type: String = ItemType.MOVIE,
)

@Serializable
data class IdentifyRequest(val tmdbId: Long)

@Serializable
data class DeviceProfile(
    val name: String,
    val containers: List<String>,
    val videoCodecs: List<String>,
    val audioCodecs: List<String>,
    val maxHeight: Int? = null,
    val supportsHdr: Boolean? = null,
    /** Lyd ExoPlayer tar i HLS fra serveren (null = som [audioCodecs]). */
    val hlsAudioCodecs: List<String>? = null,
)

@Serializable
data class PlaybackInfo(
    val sessionId: String,
    val method: String = "direct", // direct | remux | transcode
    val url: String,
    val isHls: Boolean = false,
    val duration: Double = 0.0,
    val startPosition: Double = 0.0,
    val mediaSourceId: String = "",
    val quality: String = Qualities.ORIGINAL,
    val audioTracks: List<AudioTrack> = emptyList(),
    val subtitleTracks: List<SubtitleTrack> = emptyList(),
    val selectedAudioIndex: Int? = null,
    val selectedSubtitleId: String? = null,
    /** Image subtitle burned into the video – don't render it client side. */
    val subtitleBurnedIn: Boolean = false,
    val segments: List<MediaSegment> = emptyList(),
    val nextEpisode: ItemSummary? = null,
    /** Human readable (Norwegian), e.g. "lydkodek dts støttes ikke". */
    val transcodeReasons: List<String> = emptyList(),
    val trickplayUrl: String? = null,
    /** Miniatyrark for tidslinjen (null til serveren har laget dem). */
    val trickplay: Trickplay? = null,
    // Casting (docs/API.md «Casting») – absolute URLs, the receiver fetches them itself.
    val castTarget: String? = null,
    /** "hls" = text subtitles inside the HLS stream, otherwise "sidecar". */
    val subtitleDelivery: String? = null,
    val castBaseUrl: String? = null,
    val castUrl: String? = null,
    /** "ts" | "fmp4". */
    val hlsSegmentFormat: String? = null,
    val castSubtitles: List<CastSubtitle> = emptyList(),
)

/**
 * Trickplay-ark (docs/API.md «Trickplay»): `columns × rows` miniatyrer per ark, én per `interval` sekund.
 * `sheetUrl` har `{index}` for arknummeret.
 */
@Serializable
data class Trickplay(
    val interval: Double = 10.0,
    val width: Double = 320.0,
    val height: Double = 180.0,
    val columns: Int = 10,
    val rows: Int = 10,
    val count: Int = 0,
    val sheetUrl: String = "",
) {
    /** Ark, kolonne og rad for miniatyren ved [seconds]. */
    fun position(seconds: Double): Triple<Int, Int, Int> {
        val index = (seconds / interval.coerceAtLeast(1.0)).toInt().coerceIn(0, (count - 1).coerceAtLeast(0))
        val perSheet = (columns * rows).coerceAtLeast(1)
        val inSheet = index % perSheet
        return Triple(index / perSheet, inSheet % columns.coerceAtLeast(1), inSheet / columns.coerceAtLeast(1))
    }

    fun sheetPath(sheet: Int): String = sheetUrl.replace("{index}", sheet.toString())
}

/** Sidecar WebVTT for a cast receiver (absolute URL, no auth, CORS). */
@Serializable
data class CastSubtitle(
    val id: String,
    val language: String? = null,
    val title: String? = null,
    val forced: Boolean = false,
    val url: String,
)

@Serializable
data class ProgressReport(
    val itemId: String,
    val sessionId: String? = null,
    val position: Double,
    val paused: Boolean,
    val event: String? = null, // start | progress | stop
)

@Serializable
data class SegmentInput(val type: String, val start: Double, val end: Double)

@Serializable
data class SegmentsUpdate(val segments: List<SegmentInput>)

@Serializable
data class TaskRef(val taskId: String = "")

@Serializable
data class DownloadRequest(
    val itemId: String,
    /** Et reisevalg (original / high / medium / small) eller en kvalitets-id */
    val quality: String,
    val audioIndex: Int? = null,
    /** «Slett etter sett»; null = brukerens standard på serveren */
    val deleteWatched: Boolean? = null,
)

/** «Last ned for reise»: de fire valgene, likt på web og Apple (GET /api/downloads/presets). */
object TravelPresets {
    data class Preset(val id: String, val label: String, val quality: String)

    val ALL = listOf(
        Preset("original", "Original", "original"),
        Preset("high", "Høy (1080p)", "1080p-8"),
        Preset("medium", "Middels (720p)", "720p-3"),
        Preset("small", "Liten (480p)", "480p-1"),
    )

    /** Reisevalgene først (med sine navn), så de andre kvalitetene fra serveren. */
    fun order(qualities: List<Quality>): List<Quality> {
        val byId = qualities.associateBy { it.id }
        val presets = ALL.mapNotNull { p -> byId[p.quality]?.copy(label = p.label) }
        val used = ALL.map { it.quality }.toSet()
        return presets + qualities.filter { it.id !in used }
    }
}

object DownloadStatus {
    const val QUEUED = "queued"
    const val PROCESSING = "processing"
    const val READY = "ready"
    const val FAILED = "failed"
}

@Serializable
data class DownloadJob(
    val id: String,
    val itemId: String,
    val quality: String = Qualities.ORIGINAL,
    val status: String = DownloadStatus.QUEUED,
    val progress: Double = 0.0,
    val size: Long? = null,
    val fileUrl: String? = null,
    val item: ItemSummary,
    val subtitles: List<SubtitleTrack> = emptyList(),
    /** «Slett etter sett» (null fra eldre servere) */
    val deleteWatched: Boolean? = null,
)

@Serializable
data class ChangePasswordRequest(val currentPassword: String, val newPassword: String)

@Serializable
data class Device(
    val id: String,
    val name: String = "",
    val type: String = "",
    val createdAt: String? = null,
    val lastSeenAt: String? = null,
    val current: Boolean = false,
    /** «Del enheten med husstanden» (docs/PROFILES.md). Null on older servers. */
    val householdDevice: Boolean? = null,
)

@Serializable
data class SubtitleSearchResult(
    val forced: Boolean = false,
    val provider: String,
    val id: String,
    val language: String? = null,
    val release: String? = null,
    val downloads: Int? = null,
    val rating: Double? = null,
    val hearingImpaired: Boolean = false,
    val fileName: String? = null,
)

@Serializable
data class SubtitleDownloadRequest(val provider: String, val id: String, val language: String? = null, val release: String? = null, val hearingImpaired: Boolean = false, val forced: Boolean = false)

@Serializable
data class SubtitleUpload(val fileName: String, val language: String, val content: String)

@Serializable
data class ActivityTask(
    val label: String = "",
    val title: String = "",
    val status: String = "",
    val progress: Double = 0.0,
    val item: String? = null,
    val result: String? = null,
)
