package no.skjold.player

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.LiveChannel
import no.skjold.core.model.LivePlayback
import no.skjold.core.model.LiveProgram

/** Det spilleren viser: kanalene, kanalen som spilles, og om det laster, spiller, er pauset eller feilet. */
data class LiveUiState(
    val channels: List<LiveChannel> = emptyList(),
    val channelId: String = "",
    val loading: Boolean = true,
    val playing: Boolean = false,
    /** Pauset: man ser etter sendingen («Til direkte» vises, «DIREKTE» blir grått). */
    val behind: Boolean = false,
    val error: String? = null,
    /** «Ta opp» i spilleren: merket settes med en gang (programId → «program»/«series»). */
    val marks: Map<String, String> = emptyMap(),
) {
    val channel: LiveChannel? get() = channels.firstOrNull { it.id == channelId }
    val current: LiveProgram? get() = channel?.now?.let { p -> marks[p.id]?.let { p.copy(recording = it) } ?: p }
    val next: LiveProgram? get() = channel?.next
}

/**
 * Direkte-TV-spilleren for telefon, nettbrett og Android TV – som web (web/src/player/LivePlayer.tsx):
 * kanaler med H.264 + AAC spilles direkte via Skjold (`direct: true` → `directPlay.url`, Media3 HLS klarer MPEG-TS og
 * AES-128). Feiler det, eller kommer det ikke bilde innen 8 s, spør spilleren på nytt med `direct: false` og grunnen
 * (`fallbackReason`), og Jellyfin åpner strømmen. Ingen tidslinje: pause og «Til direkte». Kanalbytte med [zap].
 */
class LivePlayerController(context: Context, private val scope: CoroutineScope) {
    private val graph = Skjold.graph

    val player: ExoPlayer = ExoPlayer.Builder(context)
        .setMediaSourceFactory(DefaultMediaSourceFactory(DefaultDataSource.Factory(context, OkHttpDataSource.Factory(graph.apiClient.mediaHttp))))
        .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
        .setHandleAudioBecomingNoisy(true)
        .build()

    private val _state = MutableStateFlow(LiveUiState())
    val state: StateFlow<LiveUiState> = _state.asStateFlow()

    private var openJob: Job? = null
    private var watchdog: Job? = null
    private var refreshJob: Job? = null
    private var sessionId: String? = null
    private var direct = false
    private var fellBack = false
    private var pictureShown = false
    private var started = false

    private val listener = object : Player.Listener {
        override fun onRenderedFirstFrame() {
            pictureShown = true
            watchdog?.cancel()
            _state.update { it.copy(loading = false) }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            _state.update { it.copy(loading = playbackState == Player.STATE_BUFFERING || (playbackState == Player.STATE_IDLE && it.error == null && !pictureShown)) }
        }

        override fun onIsPlayingChanged(isPlaying: Boolean) {
            _state.update { it.copy(playing = isPlaying || player.playWhenReady) }
        }

        override fun onPlayerError(error: PlaybackException) {
            // Direkte via Skjold: en feil (før eller etter bildet) betyr Jellyfin
            if (direct && !fellBack) {
                fallback("ExoPlayer: ${error.errorCodeName}")
            } else if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                player.seekToDefaultPosition()
                player.prepare()
            } else {
                _state.update { it.copy(error = STOPPED, loading = false) }
            }
        }
    }

    init {
        player.addListener(listener)
    }

    /** Starter [channelId] én gang (trygt å kalle fra komposisjonen). [channels] vises med en gang; lista oppdateres hvert minutt. */
    fun start(channelId: String, channels: List<LiveChannel>) {
        if (started) return
        started = true
        _state.update { it.copy(channels = channels) }
        open(channelId)
        refreshJob = scope.launch {
            if (channels.isEmpty()) runCatching { graph.repo.liveChannels() }.getOrNull()?.let { list -> _state.update { it.copy(channels = list) } }
            while (isActive) {
                delay(60_000)
                runCatching { graph.repo.liveChannels() }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { list -> _state.update { it.copy(channels = list) } }
            }
        }
    }

    fun open(channelId: String) {
        openJob?.cancel()
        watchdog?.cancel()
        player.stop()
        player.clearMediaItems()
        endSession()
        fellBack = false
        pictureShown = false
        _state.update { it.copy(channelId = channelId, loading = true, error = null, behind = false) }
        openJob = scope.launch {
            try {
                attach(graph.repo.livePlayback(channelId, direct = true))
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(error = e.userMessage(), loading = false) }
            }
        }
    }

    /** Neste (+1) eller forrige (−1) kanal, rundt i listen. */
    fun zap(step: Int) {
        val list = _state.value.channels
        if (list.size < 2) return
        val index = list.indexOfFirst { it.id == _state.value.channelId }.coerceAtLeast(0)
        open(list[Math.floorMod(index + step, list.size)].id)
    }

    fun togglePlay() {
        if (player.playWhenReady) {
            player.pause()
            _state.update { it.copy(playing = false, behind = true) }
        } else {
            player.play()
            _state.update { it.copy(playing = true) }
        }
    }

    /** Tilbake til direktepunktet etter pause. */
    fun goLive() {
        player.seekToDefaultPosition()
        player.play()
        _state.update { it.copy(behind = false, playing = true) }
    }

    fun markRecording(programId: String, mark: String) {
        _state.update { it.copy(marks = it.marks + (programId to mark)) }
    }

    private fun attach(playback: LivePlayback) {
        sessionId = playback.sessionId
        direct = playback.isDirect
        val url = graph.urls.resolve(playback.url) ?: run {
            _state.update { it.copy(error = "Ugyldig adresse til strømmen.", loading = false) }
            return
        }
        player.setMediaItem(MediaItem.Builder().setUri(url).setMimeType(MimeTypes.APPLICATION_M3U8).build())
        player.prepare()
        player.playWhenReady = true
        _state.update { it.copy(playing = true) }
        if (direct) {
            // Direkte via Skjold: bilde innen 8 s, ellers Jellyfin
            watchdog = scope.launch {
                delay(DIRECT_PICTURE_MS)
                if (!pictureShown) fallback("ingen bilde etter 8 s")
            }
        }
    }

    private fun fallback(reason: String) {
        if (fellBack) return
        fellBack = true
        watchdog?.cancel()
        val channelId = _state.value.channelId
        player.stop()
        player.clearMediaItems()
        pictureShown = false
        _state.update { it.copy(loading = true, error = null) }
        openJob?.cancel()
        openJob = scope.launch {
            try {
                attach(graph.repo.livePlayback(channelId, direct = false, fallbackReason = reason))
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                _state.update { it.copy(error = e.userMessage(), loading = false) }
            }
        }
    }

    private fun endSession() {
        val sid = sessionId ?: return
        sessionId = null
        graph.appScope.launch { runCatching { graph.api.stopHls(sid) } }
    }

    fun release() {
        openJob?.cancel()
        watchdog?.cancel()
        refreshJob?.cancel()
        endSession()
        player.removeListener(listener)
        player.release()
    }

    companion object {
        const val DIRECT_PICTURE_MS = 8_000L
        const val STOPPED = "Sendingen stoppet. Kanalen kan være sperret utenfor sitt land, eller ikke sende akkurat nå."
    }
}

/** Eier [LivePlayerController] (og ExoPlayer) så lenge Direkte-TV-spilleren vises. */
class LivePlayerViewModel(application: Application) : AndroidViewModel(application) {
    val controller = LivePlayerController(application, viewModelScope)

    override fun onCleared() {
        controller.release()
    }
}
