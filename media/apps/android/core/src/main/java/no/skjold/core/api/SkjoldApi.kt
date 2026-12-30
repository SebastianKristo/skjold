package no.skjold.core.api

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import no.skjold.core.model.ArrQueueItem
import no.skjold.core.model.ArrSearchResults
import no.skjold.core.model.ArrShowDetail
import no.skjold.core.model.AuthResponse
import no.skjold.core.model.CalendarResponse
import no.skjold.core.model.CreateProfileRequest
import no.skjold.core.model.HouseholdDeviceRequest
import no.skjold.core.model.Profile
import no.skjold.core.model.ProfileSwitchRequest
import no.skjold.core.model.ChangePasswordRequest
import no.skjold.core.model.Device
import no.skjold.core.model.DeviceLinkInfo
import no.skjold.core.model.DevicePollResponse
import no.skjold.core.model.DeviceStartRequest
import no.skjold.core.model.DeviceStartResponse
import no.skjold.core.model.ExchangeRequest
import no.skjold.core.model.ServerEndpoints
import no.skjold.core.model.DownloadJob
import no.skjold.core.model.DownloadRequest
import no.skjold.core.model.Genre
import no.skjold.core.model.HomeResponse
import no.skjold.core.model.LibraryChanges
import no.skjold.core.model.IdentifyRequest
import no.skjold.core.model.IdentifyResult
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemsPage
import no.skjold.core.model.Library
import no.skjold.core.model.LiveChannel
import no.skjold.core.model.LiveGuide
import no.skjold.core.model.LivePlayRequest
import no.skjold.core.model.LivePlayback
import no.skjold.core.model.LiveProgram
import no.skjold.core.model.LiveRecordRequest
import no.skjold.core.model.LiveRecordingCreated
import no.skjold.core.model.LiveRecordingsOverview
import no.skjold.core.model.LoginRequest
import no.skjold.core.model.MediaInfo
import no.skjold.core.model.MediaSegment
import no.skjold.core.model.PersonDetail
import no.skjold.core.model.PlaybackInfo
import no.skjold.core.model.ProgressReport
import no.skjold.core.model.Quality
import no.skjold.core.model.SearchResults
import no.skjold.core.model.SegmentsUpdate
import no.skjold.core.model.SetupRequest
import no.skjold.core.model.SubtitleDownloadRequest
import no.skjold.core.model.SubtitleSearchResult
import no.skjold.core.model.SubtitleTrack
import no.skjold.core.model.SystemInfo
import no.skjold.core.model.TaskRef
import no.skjold.core.model.User
import no.skjold.core.model.UserData
import no.skjold.core.party.PartyCreateRequest
import no.skjold.core.party.PartyHeartbeat
import no.skjold.core.party.PartyHostRequest
import no.skjold.core.party.PartyItemRequest
import no.skjold.core.party.PartyOk
import no.skjold.core.party.PartyPlaybackRequest
import no.skjold.core.party.PartyRoom
import no.skjold.core.party.PartyStartRequest
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.QueryMap

/**
 * Retrofit definition of docs/API.md. Paths are relative; [ApiClient] rewrites the placeholder
 * host to the currently selected server and adds `Authorization: Bearer`.
 */
interface SkjoldApi {
    @PUT("api/me/series-subtitles")
    suspend fun seriesSubtitles(@Body body: JsonObject): JsonObject

    @POST("api/me/remote")
    suspend fun remote(@Body body: Peer): PeerReply

    @POST("api/me/remote/control")
    suspend fun remoteControl(@Body body: JsonObject): JsonObject

    @GET("api/tasks")
    suspend fun activityTasks(): List<no.skjold.core.model.ActivityTask>

    // --- system / auth
    @GET("api/apps")
    suspend fun skjoldApps(): JsonObject

    @GET("api/system/info")
    suspend fun systemInfo(): SystemInfo

    /** Lokal forbindelse: serverId, de lokale adressene og den eksterne. Krever innlogging; 404 på eldre servere. */
    @GET("api/system/endpoints")
    suspend fun endpoints(): ServerEndpoints

    @POST("api/setup")
    suspend fun setup(@Body body: SetupRequest): AuthResponse

    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponse

    @POST("api/auth/logout")
    suspend fun logout()

    // --- passwordless sign-in (v2)
    @POST("api/auth/device/start")
    suspend fun deviceStart(@Body body: DeviceStartRequest): DeviceStartResponse

    @GET("api/auth/device/poll")
    suspend fun devicePoll(@Query("pollToken") pollToken: String): DevicePollResponse

    @GET("api/auth/device/{code}")
    suspend fun deviceInfo(@Path("code") code: String): DeviceLinkInfo

    @POST("api/auth/device/{code}/approve")
    suspend fun deviceApprove(@Path("code") code: String): Response<Unit>

    @POST("api/auth/device/{code}/deny")
    suspend fun deviceDeny(@Path("code") code: String): Response<Unit>

    @POST("api/auth/exchange")
    suspend fun exchange(@Body body: ExchangeRequest): AuthResponse

    /** `/api/me` with an explicit token (used right after a code sign-in, before the session stores it). */
    @GET("api/me")
    suspend fun meWithToken(@Header("Authorization") authorization: String): User

    @GET("api/me")
    suspend fun me(): User

    /** Partial `Preferences` object. */
    @PATCH("api/me/preferences")
    suspend fun updatePreferences(@Body body: JsonObject, @retrofit2.http.Tag owner: no.skjold.core.OfflineOwner): User

    @POST("api/me/password")
    suspend fun changePassword(@Body body: ChangePasswordRequest)

    @GET("api/devices")
    suspend fun devices(): List<Device>

    @GET("api/qualities")
    suspend fun qualities(): List<Quality>

    // --- browsing
    @GET("api/home")
    suspend fun home(): HomeResponse

    @GET("api/libraries")
    suspend fun libraries(): List<Library>

    @GET("api/libraries/changes")
    suspend fun libraryChanges(): LibraryChanges

    @GET("api/items")
    suspend fun items(@QueryMap query: Map<String, String>): ItemsPage

    @GET("api/items/{id}")
    suspend fun item(@Path("id") id: String, @retrofit2.http.Tag owner: no.skjold.core.OfflineOwner? = null): ItemDetail

    @GET("api/items/{id}/children")
    suspend fun children(@Path("id") id: String): List<ItemSummary>

    /** «Medieinfo»: filer, spor og alle tekniske felt (docs/API.md › Medieinfo). */
    @GET("api/items/{id}/mediainfo")
    suspend fun mediaInfo(@Path("id") id: String): MediaInfo

    /** «Slett filer» (admin, krever «Tillat sletting av media»). */
    @DELETE("api/admin/items/{id}/media")
    suspend fun deleteItemMedia(@Path("id") id: String): Response<Unit>

    @GET("api/items/{id}/similar")
    suspend fun similar(@Path("id") id: String): List<ItemSummary>

    @GET("api/genres")
    suspend fun genres(@Query("type") type: String): List<Genre>

    /** «Anbefalt» på biblioteksidene (iPad-oppsettet på nettbrett). */
    @GET("api/recommended")
    suspend fun recommended(@Query("type") type: String, @Query("layout") layout: String): no.skjold.core.model.LibraryRowsResponse

    @GET("api/search")
    suspend fun search(@Query("q") query: String): SearchResults

    @GET("api/people/{id}")
    suspend fun person(@Path("id") id: String): PersonDetail

    @POST("api/items/{id}/played")
    suspend fun markPlayed(@Path("id") id: String): UserData

    @DELETE("api/items/{id}/played")
    suspend fun markUnplayed(@Path("id") id: String): UserData

    @POST("api/items/{id}/favorite")
    suspend fun addFavorite(@Path("id") id: String): UserData

    @DELETE("api/items/{id}/favorite")
    suspend fun removeFavorite(@Path("id") id: String): UserData

    /** «Fjern fra Fortsett å se»: glemmer den lagrede posisjonen. */
    @POST("api/items/{id}/hide-resume")
    suspend fun hideResume(@Path("id") id: String): UserData

    /** «Fjern fra Nylig sett» (docs/API.md): bare radene endres. */
    @POST("api/items/{id}/hide-watched")
    suspend fun hideWatched(@Path("id") id: String): Response<Unit>

    // --- admin: metadata
    @GET("api/items/{id}/identify")
    suspend fun identifySearch(
        @Path("id") id: String,
        @Query("q") query: String?,
        @Query("year") year: Int?,
    ): List<IdentifyResult>

    @POST("api/items/{id}/identify")
    suspend fun identify(@Path("id") id: String, @Body body: IdentifyRequest): ItemDetail

    @POST("api/items/{id}/refresh")
    suspend fun refresh(@Path("id") id: String): ItemDetail

    // --- playback
    @POST("api/items/{id}/playback")
    suspend fun playback(@Path("id") id: String, @Body body: JsonObject): PlaybackInfo

    @POST("api/playback/progress")
    suspend fun progress(@Body body: ProgressReport, @retrofit2.http.Tag owner: no.skjold.core.OfflineOwner)

    @DELETE("api/hls/{sessionId}")
    suspend fun stopHls(@Path("sessionId") sessionId: String)

    // --- Direkte-TV (docs/API.md § Direkte-TV og § Opptak)
    @GET("api/livetv/channels")
    suspend fun liveChannels(): List<LiveChannel>

    @GET("api/livetv/guide")
    suspend fun liveGuide(@Query("from") from: String, @Query("to") to: String): LiveGuide

    @GET("api/livetv/programs/{id}")
    suspend fun liveProgram(@Path("id") id: String): LiveProgram

    @POST("api/livetv/channels/{id}/playback")
    suspend fun livePlayback(@Path("id") channelId: String, @Body body: LivePlayRequest): LivePlayback

    @GET("api/livetv/recordings")
    suspend fun liveRecordings(): LiveRecordingsOverview

    @POST("api/livetv/recordings")
    suspend fun liveRecord(@Body body: LiveRecordRequest): LiveRecordingCreated

    @POST("api/livetv/recordings/{id}/cancel")
    suspend fun liveCancelRecording(@Path("id") id: String): LiveRecordingsOverview

    @DELETE("api/livetv/recordings/{id}")
    suspend fun liveDeleteRecording(@Path("id") id: String): LiveRecordingsOverview

    @DELETE("api/livetv/recordings/rules/{id}")
    suspend fun liveDeleteRule(@Path("id") id: String): LiveRecordingsOverview

    // --- segments
    @GET("api/items/{id}/segments")
    suspend fun segments(@Path("id") id: String): List<MediaSegment>

    @PUT("api/items/{id}/segments")
    suspend fun putSegments(@Path("id") id: String, @Body body: SegmentsUpdate)

    @POST("api/items/{id}/detect-segments")
    suspend fun detectSegments(@Path("id") id: String): TaskRef

    // --- subtitles
    @POST("api/items/{id}/subtitles")
    suspend fun uploadSubtitle(@Path("id") id: String, @Body body: no.skjold.core.model.SubtitleUpload): SubtitleTrack

    @GET("api/items/{id}/subtitles/search")
    suspend fun searchSubtitles(@Path("id") id: String, @Query("language") languages: String?): List<SubtitleSearchResult>

    @POST("api/items/{id}/subtitles/download")
    suspend fun downloadSubtitle(@Path("id") id: String, @Body body: SubtitleDownloadRequest): SubtitleTrack

    // --- downloads
    /** Returns a single `DownloadJob` or an array (season/show). */
    @POST("api/downloads")
    suspend fun createDownload(@Body body: DownloadRequest, @retrofit2.http.Tag owner: no.skjold.core.OfflineOwner): JsonElement

    @GET("api/downloads")
    suspend fun downloads(): List<DownloadJob>

    @GET("api/downloads/{id}")
    suspend fun download(@Path("id") id: String, @retrofit2.http.Tag owner: no.skjold.core.OfflineOwner): DownloadJob

    @DELETE("api/downloads/{id}")
    suspend fun deleteDownload(@Path("id") id: String, @retrofit2.http.Tag owner: no.skjold.core.OfflineOwner)

    // --- calendar (docs/API.md + docs/ARR.md §2)
    @GET("api/calendar")
    suspend fun calendar(
        @Query("from") from: String,
        @Query("to") to: String,
        @Query("scope") scope: String,
        @Query("tz") tz: String,
    ): CalendarResponse

    // --- Sonarr / Radarr through Skjold (docs/ARR.md)
    @GET("api/arr/search")
    suspend fun arrSearch(@Query("q") query: String, @Query("type") type: String): ArrSearchResults

    @GET("api/arr/show/{tvdbId}")
    suspend fun arrShow(@Path("tvdbId") tvdbId: Long, @Query("season") season: Int? = null): ArrShowDetail

    @POST("api/arr/show/{id}/prepare")
    suspend fun prepare(@Path("id") id: Long): Response<Unit>

    @POST("api/arr/releases")
    suspend fun releases(@Body body: JsonObject): List<no.skjold.core.model.ReleaseChoice>

    @POST("api/arr/releases/{id}")
    suspend fun grab(@Path("id") id: String): Response<Unit>

    @GET("api/arr/torrents")
    suspend fun torrents(): List<no.skjold.core.model.TransferRow>

    @GET("api/arr/torrents/{hash}")
    suspend fun torrent(@Path("hash") hash: String): no.skjold.core.model.TransferInfo

    @POST("api/arr/torrents/{hash}/{action}")
    suspend fun control(@Path("hash") hash: String, @Path("action") action: String): Response<Unit>

    /** `{kind:'movie', tmdbId}` · `{kind:'show', tvdbId, seasons}` · `{kind:'episodes', tvdbId, episodes}`. */
    @POST("api/arr/requests")
    suspend fun createArrRequest(@Body body: JsonObject): JsonElement

    /** `mine=1` → own requests; admins without it get everyone's. */
    @GET("api/arr/requests")
    suspend fun arrRequests(@Query("mine") mine: Int?): JsonElement

    @POST("api/arr/requests/{id}/approve")
    suspend fun approveArrRequest(@Path("id") id: String): Response<Unit>

    @POST("api/arr/requests/{id}/decline")
    suspend fun declineArrRequest(@Path("id") id: String): Response<Unit>

    @DELETE("api/arr/requests/{id}")
    suspend fun deleteArrRequest(@Path("id") id: String): Response<Unit>

    @GET("api/arr/queue")
    suspend fun arrQueue(): List<ArrQueueItem>

    @DELETE("api/arr/queue/{kind}/{id}")
    suspend fun deleteArrQueueItem(@Path("kind") kind: String, @Path("id") id: String): Response<Unit>

    // --- household profiles (docs/PROFILES.md)
    @GET("api/profiles")
    suspend fun profiles(): List<Profile>

    /** New token for this device; the old one becomes invalid. Wrong PIN → `401 { error: "pin" }`. */
    @POST("api/profiles/{id}/switch")
    suspend fun switchProfile(@Path("id") id: String, @Body body: ProfileSwitchRequest): AuthResponse

    @POST("api/profiles")
    suspend fun createProfile(@Body body: CreateProfileRequest): Profile

    @PATCH("api/profiles/{id}")
    suspend fun updateProfile(@Path("id") id: String, @Body body: JsonObject): Profile

    @DELETE("api/profiles/{id}")
    suspend fun deleteProfile(@Path("id") id: String): Response<Unit>

    @PATCH("api/me/device")
    suspend fun setHouseholdDevice(@Body body: HouseholdDeviceRequest): Response<Unit>

    // --- «Se sammen» (docs/API.md › Se sammen). Hendelsene (SSE) hentes med OkHttp i PartySession.
    @GET("api/party")
    suspend fun parties(): List<PartyRoom>

    @POST("api/party")
    suspend fun createParty(@Body body: PartyCreateRequest): PartyRoom

    @GET("api/party/{code}")
    suspend fun party(@Path("code") code: String): PartyRoom

    @POST("api/party/{code}/join")
    suspend fun joinParty(@Path("code") code: String, @Body body: JsonObject = JsonObject(emptyMap())): PartyRoom

    @POST("api/party/{code}/leave")
    suspend fun leaveParty(@Path("code") code: String, @Body body: JsonObject = JsonObject(emptyMap())): PartyOk

    @POST("api/party/{code}/heartbeat")
    suspend fun partyHeartbeat(@Path("code") code: String, @Body body: JsonObject = JsonObject(emptyMap())): PartyHeartbeat

    @POST("api/party/{code}/item")
    suspend fun partyItem(@Path("code") code: String, @Body body: PartyItemRequest): PartyRoom

    @POST("api/party/{code}/start")
    suspend fun partyStart(@Path("code") code: String, @Body body: PartyStartRequest): PartyRoom

    @POST("api/party/{code}/playback")
    suspend fun partyPlayback(@Path("code") code: String, @Body body: PartyPlaybackRequest): PartyRoom

    @POST("api/party/{code}/host")
    suspend fun partyHost(@Path("code") code: String, @Body body: PartyHostRequest): PartyRoom

    @POST("api/party/{code}/suggest")
    suspend fun partySuggest(@Path("code") code: String, @Body body: PartyItemRequest): PartyRoom

    @POST("api/party/{code}/vote")
    suspend fun partyVote(@Path("code") code: String, @Body body: PartyItemRequest): PartyRoom

    @DELETE("api/party/{code}/suggestions/{itemId}")
    suspend fun partyRemoveSuggestion(@Path("code") code: String, @Path("itemId") itemId: String): PartyRoom

    @POST("api/party/{code}/winner")
    suspend fun partyWinner(@Path("code") code: String, @Body body: JsonObject = JsonObject(emptyMap())): PartyRoom

    @POST("api/party/{code}/end")
    suspend fun endParty(@Path("code") code: String, @Body body: JsonObject = JsonObject(emptyMap())): PartyOk
}
