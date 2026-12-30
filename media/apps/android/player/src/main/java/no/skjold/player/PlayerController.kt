package no.skjold.player

import android.content.Context
import android.net.Uri
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import coil3.SingletonImageLoader
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import no.skjold.core.Skjold
import no.skjold.core.api.SkjoldJson
import no.skjold.core.api.userMessage
import no.skjold.core.download.OfflineItem
import no.skjold.core.model.AudioTrack
import no.skjold.core.model.DeviceProfile
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.MediaSegment
import no.skjold.core.model.PlaybackInfo
import no.skjold.core.model.ProgressReport
import no.skjold.core.model.SegmentType
import no.skjold.core.model.SubtitleTrack
import no.skjold.core.model.Trickplay
import no.skjold.core.model.UserPreferences
import no.skjold.core.model.toSummary
import no.skjold.core.util.languageName
import no.skjold.core.util.episodeName
import kotlin.math.ceil

data class PlayerUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val itemId: String? = null,
    val itemType: String = ItemType.MOVIE,
    val title: String = "",
    val subtitle: String? = null,
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val positionSec: Double = 0.0,
    val durationSec: Double = 0.0,
    val bufferedSec: Double = 0.0,
    val method: String = "direct",
    /** Why the server remuxes/transcodes (Norwegian, from the server). */
    val transcodeReasons: List<String> = emptyList(),
    val quality: String = "original",
    /** null = automatic (Wi-Fi / mobile data preference). */
    val qualityOverride: String? = null,
    val audioTracks: List<AudioTrack> = emptyList(),
    val subtitleTracks: List<SubtitleTrack> = emptyList(),
    val selectedAudioIndex: Int? = null,
    val selectedSubtitleId: String? = null,
    /** User adjustment on top of the track's stored offset. */
    val subtitleOffsetMs: Int = 0,
    /** Intro/recap segment the playhead is in → "Hopp over intro". */
    val skipSegment: MediaSegment? = null,
    val nextEpisode: ItemSummary? = null,
    val showNextCard: Boolean = false,
    /** Seconds until the next episode starts, null when not counting down. */
    val nextCountdown: Int? = null,
    /** Tre episoder har startet av seg selv på rad: bare «Spill av neste», videoen stopper på slutten ([AutoNextChain]). */
    val nextWaitsForUser: Boolean = false,
    val ended: Boolean = false,
    val offline: Boolean = false,
    /** Intro/recap/credits zones (seconds) – coloured on the TV scrubber. */
    val segments: List<MediaSegment> = emptyList(),
    /** The episode's or movie's own title (TV header: «Tittel» over «S1 · E1 · Serie · 41 minutter»). */
    val itemTitle: String = "",
    val showTitle: String? = null,
    /** Serien og sesongen (tittelen i spilleren er lenker dit, se [titleLinks]). */
    val showId: String? = null,
    val seasonId: String? = null,
    val seasonNumber: Int? = null,
    val episodeNumber: Int? = null,
    val year: Int? = null,
    /** Miniatyrark for tidslinjen (null = ingen ennå). */
    val trickplay: Trickplay? = null,
    /** TV: målet for ◀ / ▶-trykk som ikke er sendt ennå (vises på tidslinjen med miniatyr). */
    val scrubTargetSec: Double? = null,
    /** Aldersgrensen (filmer: «2019 • 15 • 112 minutter» under tittelen på telefon og nettbrett). */
    val officialRating: String? = null,
    /** Spilletiden fra serveren (sekunder), til «43 minutter» i spilleren. */
    val runtimeSec: Double? = null,
    /**
     * «Spillekø» (telefon og nettbrett, som Apple): episoden som spilles, resten av sesongen og neste sesong.
     * Tom for filmer og nedlastede filer.
     */
    val queue: List<ItemSummary> = emptyList(),
    /** «Etter avspilling» er åpen (bare med [PlayerController.usesPostPlay]). */
    val postPlay: PostPlayContent? = null,
    /** Avspillingshastigheten brukeren har valgt (1 = normal). */
    val speed: Float = 1f,
)

/**
 * Wraps an [ExoPlayer] and implements the Skjold playback protocol: `/playback` negotiation with
 * a [DeviceProfile], side-loaded WebVTT subtitles, track/quality switching, subtitle offset,
 * progress reporting every 10 s and intro/credits segment handling. Must be used on the main thread.
 */
class PlayerController(private val context: Context, private val scope: CoroutineScope) {
    private val graph = Skjold.graph

    val player: ExoPlayer = ExoPlayer.Builder(context)
        .setMediaSourceFactory(
            // Egen OkHttp-kø for video, så bilder og API-kall aldri holder igjen segmentene.
            DefaultMediaSourceFactory(DefaultDataSource.Factory(context, OkHttpDataSource.Factory(graph.apiClient.mediaHttp))),
        )
        // Start når ett sekund ligger klart (i stedet for 2,5), og kom raskere i gang igjen etter en spoling eller et
        // avbrudd. Bufferen fylles videre opp mot ett minutt mens filmen går.
        .setLoadControl(
            DefaultLoadControl.Builder()
                .setBufferDurationsMs(MIN_BUFFER_MS, MAX_BUFFER_MS, START_BUFFER_MS, REBUFFER_MS)
                .build(),
        )
        .setAudioAttributes(
            AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),
            true,
        )
        .setHandleAudioBecomingNoisy(true)
        .setSeekBackIncrementMs(10_000)
        .setSeekForwardIncrementMs(10_000)
        .build()

    private val _state = MutableStateFlow(PlayerUiState())
    val state: StateFlow<PlayerUiState> = _state.asStateFlow()

    private var info: PlaybackInfo? = null
    private var detail: ItemDetail? = null
    private var offlineItem: OfflineItem? = null
    private var segments: List<MediaSegment> = emptyList()
    private val skippedSegments = mutableSetOf<String>()
    private var creditsDismissed = false
    private var countdownDeadline: Long? = null
    /** Hva kortet «Neste episode» gjør, bestemt når det kommer (null = kortet vises ikke). */
    private var nextMode: AutoNextMode? = null
    /** Når kortet kom (TV ignorerer «Spill av» det første sekundet). */
    private var nextShownAt = 0L
    private var pendingAudio = false
    private var pendingSubtitle = false
    private var burnedSubtitleId: String? = null
    private var reportedStart = false
    private var fallbackTried = false
    private var released = false
    private var loadJob: Job? = null
    private var offsetJob: Job? = null
    private var scrubJob: Job? = null
    private var scrubTarget: Double? = null
    private var scrubPresses = 0
    private var lastProgressReport = 0L

    private val prefs: UserPreferences get() = graph.session.current.user?.preferences ?: UserPreferences()

    /** «Se sammen»: rommet bestemmer over brukerens avspill/pause/spoling og neste episode ([PartySync]). */
    var gate: PlaybackGate? = null

    /** Følger verten (ingen neste episode / automatisk hopp her – rommet bestemmer). */
    private val followsHost: Boolean get() = gate?.followsHost == true

    /**
     * Telefon og nettbrett (som Apple og Plex): kortet «Neste episode» kommer når rulleteksten starter uten nedtelling,
     * og de siste ~10 sekundene tar helsiden «Etter avspilling» ([PlayerUiState.postPlay]) over med nedtellingen.
     * Av (TV): kortet teller ned som før.
     */
    var usesPostPlay = false

    /** Minispilleren: helsiden vises ikke mens spilleren er minimert; kortet teller ned som på TV. */
    var postPlaySuspended = false
        set(value) {
            field = value
            if (value) closePostPlayState()
        }

    private val postPlayActive: Boolean get() = usesPostPlay && !postPlaySuspended && gate == null
    private var postPlayJob: Job? = null
    /** Brukeren sveipet helsiden bort: den kommer ikke igjen i denne episoden (før man spoler tilbake). */
    private var postPlayClosed = false
    /** «Lukk» på helsiden eller kortet: ingen nedtelling på slutten av denne episoden. */
    private var autoplayCancelled = false
    private var onDeckItems: List<ItemSummary>? = null
    private var onDeckJob: Job? = null
    private var queueJob: Job? = null
    private var queueFor: String? = null

    private val listener = object : Player.Listener {
        override fun onTracksChanged(tracks: Tracks) {
            if (pendingAudio) applyAudioSelection()
            if (pendingSubtitle) applySubtitleSelection()
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            when (playbackState) {
                Player.STATE_READY -> if (!reportedStart) {
                    reportedStart = true
                    report("start")
                    prefetchTrickplay()
                }
                Player.STATE_ENDED -> handleEnded()
                else -> Unit
            }
            _state.update { it.copy(isBuffering = playbackState == Player.STATE_BUFFERING) }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            _state.update { it.copy(isPlaying = isPlaying) }
            if (!isPlaying && player.playbackState == Player.STATE_READY && reportedStart) report(null, paused = true)
        }

        override fun onPlayerError(error: PlaybackException) = handleError(error)
    }

    init {
        player.addListener(listener)
        scope.launch {
            while (isActive) {
                delay(500)
                tick()
            }
        }
    }

    // ------------------------------------------------------------------ loading

    /**
     * @param startPosition seconds; null = from the beginning.
     * @param preferOffline play the downloaded copy when one exists (always used when offline).
     */
    fun load(itemId: String, startPosition: Double? = null, preferOffline: Boolean = false) {
        // Noe brukeren startet selv (ikke neste episode av seg selv): telleren for «Neste episode» begynner på null.
        Remote.player = this
        AutoNextChain.itemStarted(itemId)
        loadJob?.cancel()
        stopCurrent()
        resetItemState()
        val override = _state.value.qualityOverride
        // «Spillekø»: står episoden i køen, beholdes køen fra den og videre (den hentes på nytt når detaljen kommer).
        val oldQueue = _state.value.queue
        val keptQueue = oldQueue.indexOfFirst { it.id == itemId }.let { if (it >= 0) oldQueue.drop(it) else emptyList() }
        val speed = _state.value.speed
        _state.value = PlayerUiState(loading = true, itemId = itemId, qualityOverride = override, queue = keptQueue, speed = speed)

        loadJob = scope.launch {
            val offline = graph.downloads.completed(itemId)
            if (offline != null && (preferOffline || !graph.connectivity.isOnline)) {
                playOffline(offline, startPosition)
                return@launch
            }
            try {
                val detailAsync = async { runCatching { graph.api.item(itemId) }.getOrNull() }
                val start = startPosition ?: 0.0
                val pb = requestPlayback(itemId, currentQuality(), start, audioIndex = null, subtitleSpecified = false, subtitleId = null, burn = false)
                // Start strømmen med en gang; titler og markører fra detaljen fylles inn når den kommer.
                if (detailAsync.isCompleted) detail = detailAsync.await()
                applyPlayback(pb, start)
                if (detail == null) detailAsync.await()?.let(::applyDetail)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (offline != null) playOffline(offline, startPosition)
                else _state.update { it.copy(loading = false, error = e.userMessage()) }
            }
        }
    }

    /** Detaljen kom etter at avspillingen startet: titler, og markører hvis serveren ikke sendte noen. */
    private fun applyDetail(d: ItemDetail) {
        if (_state.value.itemId != d.id) return
        detail = d
        if (segments.isEmpty()) segments = d.segments
        _state.update {
            it.copy(
                itemType = d.type,
                title = titleFor(d),
                subtitle = subtitleFor(d),
                segments = segments,
                itemTitle = d.title,
                showTitle = d.showTitle,
                showId = d.showId,
                seasonId = d.seasonId,
                seasonNumber = d.seasonNumber,
                episodeNumber = d.episodeNumber,
                year = d.year,
                officialRating = d.officialRating,
                runtimeSec = d.runtime,
            )
        }
        loadQueue(d)
    }

    private fun currentQuality(): String = _state.value.qualityOverride ?: graph.repo.preferredQuality()

    private suspend fun requestPlayback(
        itemId: String,
        quality: String,
        start: Double,
        audioIndex: Int?,
        subtitleSpecified: Boolean,
        subtitleId: String?,
        burn: Boolean,
    ): PlaybackInfo {
        val profile = DeviceProfiles.get(context, graph.isTv)
        val sameItemSource = info?.takeIf { _state.value.itemId == itemId }?.mediaSourceId?.takeIf { it.isNotBlank() }
        val body = buildJsonObject {
            if (sameItemSource != null) put("mediaSourceId", sameItemSource)
            put("quality", quality)
            put("startPosition", start)
            if (audioIndex != null) put("audioIndex", audioIndex)
            if (subtitleSpecified) put("subtitleId", if (subtitleId != null) JsonPrimitive(subtitleId) else JsonNull)
            if (burn) put("burnSubtitles", true)
            put("device", SkjoldJson.encodeToJsonElement(DeviceProfile.serializer(), profile))
        }
        return graph.api.playback(itemId, body)
    }

    private fun applyPlayback(pb: PlaybackInfo, requestedStart: Double) {
        val previous = info
        if (previous != null && previous.isHls && previous.sessionId != pb.sessionId) stopHls(previous.sessionId)
        info = pb
        offlineItem = null
        segments = pb.segments.ifEmpty { detail?.segments.orEmpty() }
        val itemId = _state.value.itemId ?: return
        val url = graph.urls.resolve(pb.url) ?: run {
            _state.update { it.copy(loading = false, error = "Ingen server valgt") }
            return
        }
        val selectedSub = burnedSubtitleId ?: pb.selectedSubtitleId
        if (pb.subtitleBurnedIn && pb.selectedSubtitleId != null) burnedSubtitleId = pb.selectedSubtitleId
        // A burned-in subtitle must not also be side-loaded.
        val sideLoaded = if (pb.subtitleBurnedIn) pb.subtitleTracks.filterNot { it.id == pb.selectedSubtitleId } else pb.subtitleTracks
        val mediaItem = buildMediaItem(itemId, url, pb.isHls, sideLoaded, selectedSub) { track, offset ->
            graph.urls.resolve(track.url, if (offset != null) mapOf("offsetMs" to offset.toString()) else emptyMap())?.let(Uri::parse)
        }
        val startSec = if (pb.startPosition > 0) pb.startPosition else requestedStart
        resetTrackOverrides()
        pendingAudio = pb.method == "direct" && pb.selectedAudioIndex != null
        pendingSubtitle = true
        player.setMediaItem(mediaItem, (startSec * 1000).toLong())
        player.prepare()
        player.playWhenReady = true

        val d = detail
        _state.update {
            it.copy(
                loading = false,
                error = null,
                itemType = d?.type ?: it.itemType,
                title = titleFor(d),
                subtitle = subtitleFor(d),
                method = pb.method,
                transcodeReasons = pb.transcodeReasons,
                quality = pb.quality,
                audioTracks = pb.audioTracks,
                subtitleTracks = pb.subtitleTracks,
                selectedAudioIndex = pb.selectedAudioIndex,
                selectedSubtitleId = selectedSub,
                nextEpisode = pb.nextEpisode,
                durationSec = pb.duration,
                offline = false,
                ended = false,
                segments = segments,
                itemTitle = d?.title ?: it.itemTitle,
                showTitle = d?.showTitle,
                showId = d?.showId,
                seasonId = d?.seasonId,
                seasonNumber = d?.seasonNumber,
                episodeNumber = d?.episodeNumber,
                year = d?.year,
                trickplay = pb.trickplay,
                officialRating = d?.officialRating,
                runtimeSec = d?.runtime,
            )
        }
        d?.let(::loadQueue)
    }

    private fun playOffline(item: OfflineItem, startPosition: Double?) {
        val video = item.videoFile ?: return
        offlineItem = item
        info = null
        val d = graph.downloads.readDetail(item.itemId)
        detail = d
        segments = d?.segments.orEmpty()
        val subs = item.subtitles.filter { it.vttFile != null }.map { s ->
            SubtitleTrack(
                id = s.id, language = s.language, title = s.title, format = "vtt", source = "downloaded",
                forced = s.forced, textBased = true, url = Uri.fromFile(java.io.File(s.vttFile!!)).toString(),
            )
        }
        val selected = pickDefaultSubtitle(subs)
        val mediaItem = buildMediaItem(item.itemId, Uri.fromFile(java.io.File(video)).toString(), false, subs, selected) { track, _ ->
            track.url?.let(Uri::parse)
        }
        val start = startPosition ?: item.position
        resetTrackOverrides()
        pendingSubtitle = true
        player.setMediaItem(mediaItem, (start * 1000).toLong())
        player.prepare()
        player.playWhenReady = true
        _state.update {
            it.copy(
                loading = false,
                error = null,
                itemType = item.item.type,
                title = titleFor(d).ifBlank { item.item.showTitle ?: item.item.title },
                subtitle = subtitleFor(d) ?: if (item.item.showTitle != null) item.item.title else null,
                method = "offline",
                quality = item.quality,
                audioTracks = emptyList(),
                subtitleTracks = subs,
                selectedSubtitleId = selected,
                nextEpisode = null,
                durationSec = item.item.runtime ?: 0.0,
                offline = true,
                ended = false,
                segments = segments,
                itemTitle = d?.title ?: item.item.title,
                showTitle = d?.showTitle ?: item.item.showTitle,
                showId = d?.showId ?: item.item.showId,
                seasonId = d?.seasonId ?: item.item.seasonId,
                seasonNumber = d?.seasonNumber ?: item.item.seasonNumber,
                episodeNumber = d?.episodeNumber ?: item.item.episodeNumber,
                year = d?.year ?: item.item.year,
                trickplay = null,
                officialRating = d?.officialRating ?: item.item.officialRating,
                runtimeSec = d?.runtime ?: item.item.runtime,
                queue = emptyList(),
            )
        }
    }

    /** Local equivalent of the server's subtitle preference logic, for offline playback. */
    private fun pickDefaultSubtitle(subs: List<SubtitleTrack>): String? {
        val p = prefs
        val lang = p.subtitleLanguage ?: return null
        return when (p.subtitleMode) {
            "off" -> null
            "forcedOnly" -> subs.firstOrNull { it.forced && it.language == lang }?.id
            else -> subs.firstOrNull { it.language == lang && !it.forced }?.id ?: subs.firstOrNull { it.language == lang }?.id
        }
    }

    private fun buildMediaItem(
        itemId: String,
        uri: String,
        hls: Boolean,
        subtitles: List<SubtitleTrack>,
        selectedSubtitleId: String?,
        subtitleUri: (SubtitleTrack, Int?) -> Uri?,
    ): MediaItem {
        val delta = _state.value.subtitleOffsetMs
        val configs = subtitles.filter { it.textBased && it.url != null }.mapNotNull { track ->
            val offset = if (track.id == selectedSubtitleId && delta != 0) track.offsetMs + delta else null
            val subUri = subtitleUri(track, offset) ?: return@mapNotNull null
            MediaItem.SubtitleConfiguration.Builder(subUri)
                .setId(track.id)
                .setMimeType(MimeTypes.TEXT_VTT)
                .setLanguage(track.language)
                .setLabel(subtitleLabel(track))
                .setSelectionFlags(if (track.id == selectedSubtitleId) C.SELECTION_FLAG_DEFAULT else 0)
                .build()
        }
        return MediaItem.Builder()
            .setUri(uri)
            .setMediaId(itemId)
            .apply { if (hls) setMimeType(MimeTypes.APPLICATION_M3U8) }
            .setSubtitleConfigurations(configs)
            .build()
    }

    private fun resetItemState() {
        info = null
        detail = null
        offlineItem = null
        segments = emptyList()
        skippedSegments.clear()
        creditsDismissed = false
        countdownDeadline = null
        nextMode = null
        nextShownAt = 0L
        burnedSubtitleId = null
        scrubJob?.cancel()
        scrubJob = null
        scrubTarget = null
        scrubPresses = 0
        reportedStart = false
        fallbackTried = false
        pendingAudio = false
        pendingSubtitle = false
        postPlayJob?.cancel()
        postPlayJob = null
        postPlayClosed = false
        autoplayCancelled = false
        onDeckJob?.cancel()
        onDeckJob = null
        onDeckItems = null
        queueJob?.cancel()
        queueJob = null
        queueFor = null
    }

    private fun resetTrackOverrides() {
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .clearOverrides()
            .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
            .build()
    }

    // ------------------------------------------------------------------ tracks

    private fun applyAudioSelection() {
        val pb = info ?: run { pendingAudio = false; return }
        val index = _state.value.selectedAudioIndex ?: run { pendingAudio = false; return }
        val groups = player.currentTracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO }
        if (groups.isEmpty()) return // wait for tracks
        val ordinal = pb.audioTracks.indexOfFirst { it.index == index }
        if (ordinal >= 0 && groups.size == pb.audioTracks.size) {
            player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
                .setOverrideForType(TrackSelectionOverride(groups[ordinal].mediaTrackGroup, 0))
                .build()
        }
        pendingAudio = false
    }

    private fun applySubtitleSelection() {
        val id = _state.value.selectedSubtitleId
        val track = _state.value.subtitleTracks.firstOrNull { it.id == id }
        val builder = player.trackSelectionParameters.buildUpon()
        if (id == null || track == null || !track.textBased || id == burnedSubtitleId) {
            // Off, or image subtitle burned in by the server.
            builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
        } else {
            val label = subtitleLabel(track)
            var match: Pair<Tracks.Group, Int>? = null
            for (group in player.currentTracks.groups) {
                if (group.type != C.TRACK_TYPE_TEXT) continue
                for (i in 0 until group.length) {
                    if (formatMatches(group.getTrackFormat(i), track.id, label)) {
                        match = group to i
                        break
                    }
                }
                if (match != null) break
            }
            if (match == null) return // tracks not known yet; keep pending
            builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                .setOverrideForType(TrackSelectionOverride(match.first.mediaTrackGroup, match.second))
        }
        player.trackSelectionParameters = builder.build()
        pendingSubtitle = false
    }

    private fun formatMatches(format: Format, id: String, label: String): Boolean {
        val fid = format.id
        return fid == id || fid?.endsWith(":$id") == true || (format.label != null && format.label == label)
    }

    fun selectAudio(index: Int) {
        val pb = info ?: return
        if (index == _state.value.selectedAudioIndex) return
        _state.update { it.copy(selectedAudioIndex = index) }
        val groups = player.currentTracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO }
        if (pb.method == "direct" && groups.size == pb.audioTracks.size && groups.size > 1) {
            pendingAudio = true
            applyAudioSelection()
        } else {
            reload(audioIndex = index)
        }
    }

    val hasSeries: Boolean get() = detail?.showId != null && !_state.value.offline
    fun rememberSeriesTrack() {
        val series = detail?.showId ?: return
        val s = _state.value
        val track = s.subtitleTracks.firstOrNull { it.id == s.selectedSubtitleId }
        scope.launch {
            val result = try {
                val language = if (track == null) "" else requireNotNull(track.language)
                graph.api.seriesSubtitles(buildJsonObject {
                    put("series",series)
                    put("language",language)
                    put("forced",track?.forced == true)
                    put("hearingImpaired",track?.hearingImpaired == true)
                })
                if (track == null) "Serievalg fjernet" else "Lagret for serien"
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (_: Exception) { "Kunne ikke lagre tekstsporet" }
            android.widget.Toast.makeText(context,result,android.widget.Toast.LENGTH_SHORT).show()
        }
    }

    fun selectSubtitle(id: String?) {
        val track = _state.value.subtitleTracks.firstOrNull { it.id == id }
        if (track != null && !track.textBased && offlineItem == null) {
            burnedSubtitleId = id
            _state.update { it.copy(selectedSubtitleId = id, subtitleOffsetMs = 0) }
            reload(subtitleId = id, burn = true)
            return
        }
        if (burnedSubtitleId != null) {
            burnedSubtitleId = null
            _state.update { it.copy(selectedSubtitleId = id, subtitleOffsetMs = 0) }
            reload(subtitleId = id, burn = false)
            return
        }
        _state.update { it.copy(selectedSubtitleId = id, subtitleOffsetMs = 0) }
        pendingSubtitle = true
        applySubtitleSelection()
    }

    /** After downloading a subtitle from an online provider: re-negotiate so it appears, and select it. */
    fun onSubtitleAdded(subtitleId: String) {
        if (offlineItem != null) return
        _state.update { it.copy(selectedSubtitleId = subtitleId, subtitleOffsetMs = 0) }
        burnedSubtitleId = null
        reload(subtitleId = subtitleId, burn = false)
    }

    /** @param quality null = automatic. */
    fun selectQuality(quality: String?) {
        _state.update { it.copy(qualityOverride = quality) }
        if (offlineItem != null) return
        reload(quality = quality ?: graph.repo.preferredQuality())
    }

    /** Shifts the selected text subtitle; applied (debounced) by reloading the VTT with `?offsetMs=`. */
    fun adjustSubtitleOffset(deltaMs: Int) {
        if (offlineItem != null || _state.value.selectedSubtitleId == null) return
        _state.update { it.copy(subtitleOffsetMs = it.subtitleOffsetMs + deltaMs) }
        scheduleSubtitleReload()
    }

    fun resetSubtitleOffset() {
        if (_state.value.subtitleOffsetMs == 0) return
        _state.update { it.copy(subtitleOffsetMs = 0) }
        scheduleSubtitleReload()
    }

    private fun scheduleSubtitleReload() {
        offsetJob?.cancel()
        offsetJob = scope.launch {
            delay(700)
            val pb = info ?: return@launch
            val itemId = _state.value.itemId ?: return@launch
            val url = graph.urls.resolve(pb.url) ?: return@launch
            val selected = _state.value.selectedSubtitleId
            val tracks = if (pb.subtitleBurnedIn) pb.subtitleTracks.filterNot { it.id == pb.selectedSubtitleId } else pb.subtitleTracks
            val item = buildMediaItem(itemId, url, pb.isHls, tracks, selected) { track, offset ->
                graph.urls.resolve(track.url, if (offset != null) mapOf("offsetMs" to offset.toString()) else emptyMap())?.let(Uri::parse)
            }
            val pos = player.currentPosition
            val wasPlaying = player.playWhenReady
            pendingSubtitle = true
            pendingAudio = pb.method == "direct" && _state.value.selectedAudioIndex != null
            player.setMediaItem(item, pos)
            player.prepare()
            player.playWhenReady = wasPlaying
        }
    }

    /** Calls `/playback` again at the current position (audio / quality / burn-in changes). */
    private fun reload(
        audioIndex: Int? = _state.value.selectedAudioIndex,
        subtitleId: String? = _state.value.selectedSubtitleId,
        burn: Boolean = burnedSubtitleId != null,
        quality: String = currentQuality(),
    ) {
        val itemId = _state.value.itemId ?: return
        val pos = player.currentPosition / 1000.0
        loadJob?.cancel()
        loadJob = scope.launch {
            _state.update { it.copy(isBuffering = true) }
            try {
                val pb = requestPlayback(itemId, quality, pos, audioIndex, subtitleSpecified = true, subtitleId = subtitleId, burn = burn)
                applyPlayback(pb, pos)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(isBuffering = false, error = e.userMessage()) }
            }
        }
    }

    // ------------------------------------------------------------------ transport

    /** Brukeren gjorde noe i spilleren (trykk, tast, knapp på fjernkontrollen): «Neste episode»-telleren nullstilles. */
    fun noteUserActivity() = AutoNextChain.userActed()

    fun togglePlayPause() {
        noteUserActivity()
        val ended = player.playbackState == Player.STATE_ENDED
        val wantsPlay = ended || !player.playWhenReady
        if (gate?.beforeToggle(wantsPlay, player.currentPosition / 1000.0) == true) return
        if (ended) player.seekTo(0)
        player.playWhenReady = !player.playWhenReady
    }

    /** Uten «Se sammen»-regler (livssyklus, Chromecast-overlevering, synkronisering). */
    fun play() { player.play() }
    fun pause() { player.pause() }

    /** Brukerens avspill / pause (medietaster): følger rommets regler. */
    fun requestPlay() {
        if (player.playWhenReady && player.playbackState != Player.STATE_ENDED) return
        togglePlayPause()
    }

    fun requestPause() {
        if (!player.playWhenReady) return
        togglePlayPause()
    }

    /** Brukerens spoling: følger rommets regler. */
    fun seekTo(seconds: Double) {
        noteUserActivity()
        val target = seconds.coerceAtLeast(0.0)
        if (gate?.beforeSeek(target) == true) return
        seekWith(SEEK_FAST, target)
    }

    /** Spoling uten regler (synkroniseringen bruker denne) – eksakt, rommet sammenligner posisjoner. */
    fun syncSeekTo(seconds: Double) {
        seekWith(SeekParameters.EXACT, seconds)
    }

    /**
     * Litt slingringsmonn lar ExoPlayer lande på et nøkkelbilde i nærheten i stedet for å dekode seg frem til eksakt
     * tid (over HLS: fra starten av segmentet). Merkbart raskere, særlig for 4K.
     */
    private fun seekWith(parameters: SeekParameters, seconds: Double) {
        if (player.seekParameters != parameters) player.setSeekParameters(parameters)
        player.seekTo((seconds.coerceAtLeast(0.0) * 1000).toLong())
        tick()
    }

    /**
     * Fjernkontrollen (◀ / ▶, spol frem/tilbake): hvert trykk flytter et mål på tidslinjen, og spolingen sendes først
     * når trykkene stopper. Mange raske trykk blir én spoling (én ny forespørsel til serveren i stedet for én per
     * trykk), og holder man knappen inne går det fortere jo lenger man holder.
     */
    fun nudgeSeek(deltaSec: Double) {
        noteUserActivity()
        val duration = _state.value.durationSec
        val base = scrubTarget ?: (player.currentPosition / 1000.0)
        scrubPresses++
        val step = when {
            scrubPresses > 16 -> deltaSec * 6
            scrubPresses > 6 -> deltaSec * 3
            else -> deltaSec
        }
        val upper = if (duration > 1) duration - 1 else Double.MAX_VALUE
        val target = (base + step).coerceIn(0.0, upper)
        scrubTarget = target
        _state.update { it.copy(scrubTargetSec = target) }
        scrubJob?.cancel()
        scrubJob = scope.launch {
            delay(SCRUB_COMMIT_MS)
            commitScrub()
        }
    }

    private fun commitScrub() {
        val target = scrubTarget ?: return
        scrubTarget = null
        scrubPresses = 0
        scrubJob = null
        seekTo(target)
        _state.update { it.copy(scrubTargetSec = null) }
    }

    /** Fart for å ta igjen / vente på rommet (0,95 / 1 / 1,05). */
    fun setSyncSpeed(speed: Float) {
        if (player.playbackParameters.speed != speed) player.setPlaybackSpeed(speed)
    }

    fun seekBy(seconds: Double) = seekTo(player.currentPosition / 1000.0 + seconds)

    fun skipSegment() {
        val seg = _state.value.skipSegment ?: return
        noteUserActivity()
        skippedSegments += segmentKey(seg)
        if (gate?.beforeSeek(seg.end) == true) return
        seekWith(SEEK_FORWARD, seg.end)
    }

    /** «Spill av nå» / «Spill av neste» (knapp, medietast): brukeren valgte selv. */
    fun playNext() {
        noteUserActivity()
        startNext()
    }

    /**
     * Knappen på kortet. På TV får den fokus når kortet kommer, så et trykk det første sekundet (ment for spilleren)
     * gjør ingenting – neste episode starter ikke ved et uhell.
     */
    fun playNextFromCard(tv: Boolean) {
        if (tv && System.currentTimeMillis() - nextShownAt < AutoNextChain.TV_PRESS_GUARD_MS) return
        playNext()
    }

    /** Nedtellingen nådde 0: neste episode starter av seg selv (teller med i [AutoNextChain]). */
    private fun autoAdvance() {
        val next = info?.nextEpisode ?: return
        if (followsHost) return
        AutoNextChain.autoAdvanced(next.id)
        startNext()
    }

    private fun startNext() {
        val next = info?.nextEpisode ?: return
        if (gate?.beforeNext(next.id) == true) return
        val start = next.userData.position.takeIf { !next.userData.played && it > 0 } ?: 0.0
        load(next.id, start)
    }

    /** «Lukk» – stopper nedtellingen og skjuler kortet (det kommer tilbake uten nedtelling når episoden er ferdig). */
    fun dismissNext() {
        noteUserActivity()
        creditsDismissed = true
        countdownDeadline = null
        nextMode = null
        _state.update { it.copy(showNextCard = false, nextCountdown = null, nextWaitsForUser = false) }
    }

    // ------------------------------------------------------------------ spillekø og hastighet (telefon og nettbrett)

    /** «Spillekø»: spill av en annen episode i køen – samme vei som «Neste episode» (også i «Se sammen»). */
    fun playFromQueue(item: ItemSummary) {
        if (item.id == _state.value.itemId) return
        noteUserActivity()
        if (gate?.beforeNext(item.id) == true) return
        val start = item.userData.position.takeIf { !item.userData.played && it > 0 } ?: 0.0
        load(item.id, start)
    }

    /**
     * «Avspillingshastighet» (0,5–2). Gjelder videre for neste episode. I «Se sammen» følger farten rommet: da gjør
     * den ingenting og svarer false.
     */
    fun setSpeed(speed: Float): Boolean {
        if (gate != null) return false
        player.setPlaybackSpeed(speed)
        _state.update { it.copy(speed = speed) }
        return true
    }

    /** Episoden og resten av sesongen, så neste sesong (som Chromecast-køen og Apple). Ikke for filmer eller offline. */
    private fun loadQueue(d: ItemDetail) {
        val seasonId = d.seasonId
        if (d.type != ItemType.EPISODE || seasonId == null || offlineItem != null) {
            _state.update { it.copy(queue = emptyList()) }
            return
        }
        if (queueFor == d.id) return
        queueFor = d.id
        queueJob?.cancel()
        queueJob = scope.launch {
            val current = d.id
            val list = runCatching { graph.repo.children(seasonId) }.getOrNull() ?: return@launch
            if (_state.value.itemId != current) return@launch
            val episodes = sortedEpisodes(list)
            val index = episodes.indexOfFirst { it.id == current }
            if (index < 0) return@launch
            val upcoming = episodes.drop(index)
            _state.update { it.copy(queue = upcoming) }
            // Neste sesong (etter sesongnummer; spesialepisoder i sesong 0 kommer først).
            val showId = d.showId ?: return@launch
            val seasons = runCatching { graph.repo.children(showId) }.getOrNull() ?: return@launch
            val sorted = seasons.filter { it.type == ItemType.SEASON }.sortedBy { it.seasonNumber ?: 0 }
            val seasonIndex = sorted.indexOfFirst { it.id == seasonId }
            if (seasonIndex < 0 || seasonIndex + 1 >= sorted.size) return@launch
            val next = runCatching { graph.repo.children(sorted[seasonIndex + 1].id) }.getOrNull() ?: return@launch
            if (_state.value.itemId != current) return@launch
            _state.update { it.copy(queue = upcoming + sortedEpisodes(next)) }
        }
    }

    private fun sortedEpisodes(list: List<ItemSummary>): List<ItemSummary> =
        list.filter { it.type == ItemType.EPISODE }.sortedBy { it.episodeNumber ?: 0 }

    // ------------------------------------------------------------------ etter avspilling (telefon og nettbrett)

    /**
     * Åpner helsiden: videoen settes på pause bak, og «Neste» teller ned hvis autoavspilling gjelder (ikke etter tre
     * episoder på rad av seg selv, se [AutoNextChain] – da må brukeren trykke). Uten detalj (ingen tittel å vise)
     * lukkes ingenting her; skjermen gjør som før.
     */
    private fun openPostPlay(): Boolean {
        val current = detail?.toSummary() ?: offlineItem?.item ?: return false
        val next = info?.nextEpisode
        val auto = next != null && !autoplayCancelled &&
            AutoNextChain.mode(prefs.autoPlayNext, followsHost) == AutoNextMode.COUNTDOWN
        // Ikke pause() via brukerens vei: det ville nullstilt telleren for «tre på rad».
        if (player.playWhenReady) player.pause()
        val content = PostPlayContent(
            justPlayed = current,
            next = next,
            nextOverview = next?.overview,
            countdown = if (auto) AutoNextChain.COUNTDOWN_SECONDS else null,
            onDeck = onDeckItems?.let(::onDeckFiltered).orEmpty(),
        )
        countdownDeadline = null
        _state.update { it.copy(postPlay = content, showNextCard = false, nextCountdown = null, nextWaitsForUser = false) }
        if (onDeckItems == null) loadOnDeck()
        if (auto) startPostPlayCountdown()
        return true
    }

    private fun startPostPlayCountdown() {
        postPlayJob?.cancel()
        postPlayJob = scope.launch {
            while (isActive) {
                delay(1_000)
                val content = _state.value.postPlay ?: return@launch
                val left = content.countdown ?: return@launch
                if (left <= 1) {
                    closePostPlayState()
                    autoAdvance()
                    return@launch
                }
                _state.update { it.copy(postPlay = content.copy(countdown = left - 1)) }
            }
        }
    }

    private fun closePostPlayState() {
        postPlayJob?.cancel()
        postPlayJob = null
        if (_state.value.postPlay != null) _state.update { it.copy(postPlay = null) }
    }

    /** «På dekk»: «Fortsett å se» og neste episoder i andre serier, fra Hjem. */
    private fun loadOnDeck() {
        if (onDeckJob != null || offlineItem != null) return
        val current = _state.value.itemId
        onDeckJob = scope.launch {
            val home = runCatching { graph.repo.home() }.getOrNull()
            if (_state.value.itemId != current) return@launch
            val items = home?.let { it.continueWatching + it.nextUp }.orEmpty()
            onDeckItems = items
            _state.value.postPlay?.let { content ->
                _state.update { it.copy(postPlay = content.copy(onDeck = onDeckFiltered(items))) }
            }
        }
    }

    /** Uten det som nettopp ble spilt, neste episode og resten av samme serie (de står allerede på siden). */
    private fun onDeckFiltered(items: List<ItemSummary>): List<ItemSummary> {
        val skip = setOfNotNull(_state.value.itemId, info?.nextEpisode?.id)
        val show = detail?.showId
        val seen = mutableSetOf<String>()
        return items.filter { it.id !in skip && (show == null || it.showId != show) && seen.add(it.id) }.take(12)
    }

    /** «Neste» på helsiden: neste episode med en gang. */
    fun playNextFromPostPlay() {
        closePostPlayState()
        playNext()
    }

    /** «Nettopp avspilt»: samme tittel fra start. */
    fun replayFromPostPlay() {
        closePostPlayState()
        noteUserActivity()
        autoplayCancelled = false
        creditsDismissed = false
        postPlayClosed = false
        _state.update { it.copy(ended = false) }
        seekTo(0.0)
        player.play()
    }

    /** «På dekk»: spill av en annen tittel (fra der brukeren slapp). */
    fun playFromPostPlay(item: ItemSummary) {
        if (item.id == _state.value.itemId) {
            replayFromPostPlay()
            return
        }
        closePostPlayState()
        noteUserActivity()
        if (gate?.beforeNext(item.id) == true) return
        val start = item.userData.position.takeIf { !item.userData.played && it > 0 } ?: 0.0
        load(item.id, start)
    }

    /** Sveip ned: siden lukkes, og videoen står på pause der den var. Ingen nedtelling senere i denne episoden. */
    fun closePostPlay() {
        if (_state.value.postPlay == null) return
        noteUserActivity()
        autoplayCancelled = true
        postPlayClosed = true
        closePostPlayState()
    }

    fun retry() {
        val id = _state.value.itemId ?: return
        load(id, player.currentPosition / 1000.0)
    }

    /**
     * Legger trickplay-arkene i bildebufferen på disk når filmen har startet (ikke før – de skal ikke konkurrere med de
     * første segmentene), så miniatyrene kommer med en gang man spoler. Ikke i minnet: et ark er flere MB dekodet.
     */
    private fun prefetchTrickplay() {
        val trickplay = info?.trickplay ?: return
        if (trickplay.count <= 0) return
        val itemId = _state.value.itemId
        val perSheet = (trickplay.columns * trickplay.rows).coerceAtLeast(1)
        val sheets = ((trickplay.count + perSheet - 1) / perSheet).coerceAtMost(40)
        scope.launch {
            delay(3_000)
            if (released || _state.value.itemId != itemId) return@launch
            val loader = SingletonImageLoader.get(context)
            for (sheet in 0 until sheets) {
                val url = graph.urls.resolve(trickplay.sheetPath(sheet)) ?: continue
                loader.enqueue(
                    ImageRequest.Builder(context).data(url).memoryCachePolicy(CachePolicy.DISABLED).build(),
                )
            }
        }
    }

    // ------------------------------------------------------------------ periodic work

    private fun tick() {
        if (released) return
        val pos = player.currentPosition / 1000.0
        val playerDur = player.duration
        val dur = if (playerDur != C.TIME_UNSET && playerDur > 0) playerDur / 1000.0 else _state.value.durationSec
        val p = prefs

        // Intro / recap, og reklamepauser i opptak («Hopp over reklame»).
        // «Hopp automatisk» / «Vis knapp» / «Av» per type – brukerens valg, likt i alle klientene.
        val modeOf = { type: String ->
            when (type) {
                SegmentType.INTRO -> p.introMode
                SegmentType.RECAP -> p.recapMode
                SegmentType.COMMERCIAL -> p.skipCommercials
                else -> "off"
            }
        }
        val introLike = segments.firstOrNull {
            (it.type == SegmentType.INTRO || it.type == SegmentType.RECAP || it.type == SegmentType.COMMERCIAL) &&
                modeOf(it.type) != "off" && pos >= it.start && pos < it.end - 0.5
        }
        var skip: MediaSegment? = introLike
        if (introLike != null) {
            val key = segmentKey(introLike)
            val auto = modeOf(introLike.type) == "auto"
            if (auto && key !in skippedSegments && player.isPlaying && !followsHost) {
                skippedSegments += key
                if (player.seekParameters != SEEK_FORWARD) player.setSeekParameters(SEEK_FORWARD)
                player.seekTo((introLike.end * 1000).toLong())
                skip = null
            }
        }

        // Rulletekst (eller slutten av episoden uten rulletekst-segment) → kortet «Neste episode». Kortet bestemmer seg
        // når det kommer: nedtelling, eller bare «Spill av neste» etter tre på rad av seg selv (AutoNextChain).
        val next = info?.nextEpisode
        val ended = _state.value.ended
        // «Rulletekst» = Av: rulleteksten spilles, kortet kommer først på slutten. = Hopp automatisk: rett videre.
        val creditsMode = p.creditsMode
        val credits = if (creditsMode == "off") null else segments.firstOrNull { it.type == SegmentType.CREDITS && pos >= it.start && pos < it.end }
        var showNext = false
        var countdown: Int? = null
        if (postPlayActive) {
            // Telefon og nettbrett (som Apple): kortet kommer når rulleteksten starter, uten nedtelling («Spill av» /
            // «Lukk»). De siste ~10 sekundene tar helsiden «Etter avspilling» over og teller ned.
            val postShown = _state.value.postPlay != null
            if (next != null && dur > 0 && !postShown && !ended) {
                val lastCredits = if (creditsMode == "off") null else segments.filter { it.type == SegmentType.CREDITS }.maxByOrNull { it.start }
                val creditsStart = lastCredits?.start ?: maxOf(dur - 30, dur * 0.96)
                if (pos < dur - POST_PLAY_LEAD_SEC - 1) postPlayClosed = false
                if (pos < creditsStart) {
                    creditsDismissed = false
                    autoplayCancelled = false
                } else if (!creditsDismissed) {
                    // «Rulletekst» = Hopp automatisk: rett videre (ikke etter tre på rad, og ikke når brukeren har sagt nei).
                    if (lastCredits != null && creditsMode == "auto" && !autoplayCancelled && player.isPlaying &&
                        AutoNextChain.mode(p.autoPlayNext, followsHost) == AutoNextMode.COUNTDOWN
                    ) {
                        autoAdvance()
                        return
                    }
                    if (nextShownAt == 0L) nextShownAt = System.currentTimeMillis()
                    showNext = true
                    if (pos >= dur - POST_PLAY_LEAD_SEC && !postPlayClosed && openPostPlay()) showNext = false
                }
            }
            countdownDeadline = null
            nextMode = null
        } else if (next != null && (credits != null || ended) && !creditsDismissed && !followsHost) {
            showNext = true
            val mode = nextMode ?: AutoNextChain.mode(p.autoPlayNext, followsHost).also {
                nextMode = it
                nextShownAt = System.currentTimeMillis()
            }
            if (mode == AutoNextMode.COUNTDOWN && (player.isPlaying || ended)) {
                val now = System.currentTimeMillis()
                val wait = if (credits != null && creditsMode == "auto") 0L else COUNTDOWN_MS
                val deadline = countdownDeadline ?: (now + wait).also { countdownDeadline = it }
                val remaining = ceil((deadline - now) / 1000.0).toInt()
                if (remaining <= 0) {
                    countdownDeadline = null
                    autoAdvance()
                    return
                }
                countdown = remaining
            } else if (countdownDeadline != null) {
                countdown = _state.value.nextCountdown // paused: freeze
                countdownDeadline = countdownDeadline?.plus(500)
            }
        } else if (credits == null && !ended) {
            countdownDeadline = null
            nextMode = null
        }

        _state.update {
            it.copy(
                positionSec = pos,
                durationSec = dur,
                bufferedSec = player.bufferedPosition / 1000.0,
                isPlaying = player.isPlaying,
                skipSegment = skip,
                showNextCard = showNext || (it.ended && next != null && !followsHost),
                nextCountdown = countdown,
                nextWaitsForUser = showNext && nextMode == AutoNextMode.MANUAL,
            )
        }

        val now = System.currentTimeMillis()
        if (player.isPlaying && now - lastProgressReport >= PROGRESS_INTERVAL_MS) report("progress")
    }

    private fun handleEnded() {
        val next = info?.nextEpisode
        if (postPlayActive && _state.value.postPlay == null) {
            // Telefon og nettbrett: helsiden etter avspilling (også for filmer og siste episode) teller ned eller venter.
            report("stop", paused = true)
            _state.update { it.copy(ended = true) }
            if (openPostPlay()) return
            _state.update { it.copy(showNextCard = next != null, nextCountdown = null) }
            return
        }
        if (next != null && nextMode == AutoNextMode.COUNTDOWN && countdownDeadline != null && !creditsDismissed && !followsHost) {
            // Rulleteksten gikk helt til slutten mens vi talte ned: neste nå.
            autoAdvance()
        } else {
            // Uten rulletekst-segment teller kortet ned herfra (tick); etter tre på rad, med valget av eller etter «Lukk»
            // venter det på «Spill av neste».
            report("stop", paused = true)
            _state.update { it.copy(ended = true, showNextCard = next != null && !followsHost, nextCountdown = null) }
            tick()
        }
    }

    private fun handleError(error: PlaybackException) {
        val pb = info
        val itemId = _state.value.itemId
        val decodeProblem = error.errorCode in setOf(
            PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
            PlaybackException.ERROR_CODE_DECODING_FAILED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
            PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED,
        )
        if (pb != null && itemId != null && pb.method == "direct" && decodeProblem && !fallbackTried) {
            // Device claimed support but failed: ask the server to transcode instead.
            fallbackTried = true
            reload(quality = FALLBACK_QUALITY)
            return
        }
        if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW && pb != null) {
            reload()
            return
        }
        _state.update { it.copy(error = "Avspillingen feilet (${error.errorCodeName})", isBuffering = false) }
    }

    private fun report(event: String?, paused: Boolean = !player.isPlaying) {
        val itemId = _state.value.itemId ?: return
        val pos = player.currentPosition / 1000.0
        lastProgressReport = System.currentTimeMillis()
        val offline = offlineItem
        val report = ProgressReport(
            itemId = itemId,
            sessionId = if (offline == null) info?.sessionId else null,
            position = pos,
            paused = paused,
            event = event,
        )
        if (offline != null) graph.downloads.update(itemId, persist = event == "stop" || paused) { it.copy(position = pos) }
        graph.appScope.launch { graph.progress.report(report) }
        // «Slett etter sett»: sett ferdig (≥ 90 % eller rulleteksten har startet) → den lokale kopien slettes.
        if (event == "stop") {
            val dur = _state.value.durationSec
            val creditsStart = segments.filter { it.type == SegmentType.CREDITS }.maxOfOrNull { it.start }
            if (dur > 0 && (pos >= dur * 0.9 || (creditsStart != null && pos >= creditsStart))) {
                graph.appScope.launch { graph.downloadManager.watchedToEnd(itemId) }
            }
        }
    }

    private fun stopCurrent() {
        if (_state.value.itemId != null && reportedStart) report("stop", paused = true)
        info?.takeIf { it.isHls }?.let { stopHls(it.sessionId) }
    }

    private fun stopHls(sessionId: String) {
        graph.appScope.launch { runCatching { graph.api.stopHls(sessionId) } }
    }

    fun release() {
        if (Remote.player === this) Remote.player = null
        if (released) return
        stopCurrent()
        released = true
        loadJob?.cancel()
        offsetJob?.cancel()
        scrubJob?.cancel()
        player.removeListener(listener)
        player.release()
    }

    // ------------------------------------------------------------------ labels

    private fun titleFor(d: ItemDetail?): String = when {
        d == null -> ""
        d.type == ItemType.EPISODE -> d.showTitle ?: d.title
        else -> d.title
    }

    private fun subtitleFor(d: ItemDetail?): String? {
        if (d == null || d.type != ItemType.EPISODE) return d?.year?.toString()
        val code = if (d.seasonNumber != null && d.episodeNumber != null) "S${d.seasonNumber} E${d.episodeNumber}" else null
        // Generisk navn («Episode 3») gjentas ikke etter koden
        return listOfNotNull(code, d.episodeName()).joinToString(" · ")
    }

    private fun segmentKey(s: MediaSegment) = "${s.type}-${s.start}"

    companion object {
        private const val PROGRESS_INTERVAL_MS = 10_000L
        private const val COUNTDOWN_MS = AutoNextChain.COUNTDOWN_SECONDS * 1_000L

        /** Så mange sekunder før slutt åpnes helsiden etter avspilling (telefon og nettbrett). */
        private const val POST_PLAY_LEAD_SEC = 10.0
        private const val FALLBACK_QUALITY = "1080p-8"

        private const val MIN_BUFFER_MS = 30_000
        private const val MAX_BUFFER_MS = 60_000
        private const val START_BUFFER_MS = 1_000
        private const val REBUFFER_MS = 2_000

        /** Pause i fjernkontrolltrykkene før målet sendes som spoling. */
        private const val SCRUB_COMMIT_MS = 450L

        /** Brukerens spoling: et nøkkelbilde inntil 1,5 s unna er godt nok. */
        private val SEEK_FAST = SeekParameters(1_500_000, 1_500_000)

        /** «Hopp over intro»: aldri før slutten, gjerne litt etter. */
        private val SEEK_FORWARD = SeekParameters(0, 2_000_000)

        fun subtitleLabel(track: SubtitleTrack): String {
            val base = track.title?.takeIf { it.isNotBlank() } ?: languageName(track.language)
            val extras = buildList {
                if (track.forced) add("tvungen")
                if (!track.textBased) add(track.format.uppercase())
            }
            return if (extras.isEmpty()) base else "$base (${extras.joinToString(", ")})"
        }
    }
}
