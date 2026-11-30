package no.skjold.player

import android.os.SystemClock
import androidx.media3.common.Player
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import no.skjold.core.api.userMessage
import no.skjold.core.party.PartyRoom
import no.skjold.core.party.PartySession
import kotlin.math.abs

/**
 * Lar et «Se sammen»-rom bestemme over brukerens handlinger i [PlayerController]. Returnerer true når handlingen er
 * tatt hånd om her (eller stoppet) – da gjør spilleren ingenting selv.
 */
interface PlaybackGate {
    fun beforeToggle(wantsPlay: Boolean, position: Double): Boolean
    fun beforeSeek(target: Double): Boolean
    fun beforeNext(nextId: String): Boolean
    /** Et medlem som følger verten: ingen neste episode, ingen automatisk hopp eller nedtelling. */
    val followsHost: Boolean
}

/** Hvor godt vi følger rommet. */
enum class PartySyncState { Synced, Catching, Paused, Waiting }

data class PartySyncUi(
    val room: PartyRoom? = null,
    /** Rommet viser det spilleren spiller nå. */
    val onItem: Boolean = false,
    val state: PartySyncState = PartySyncState.Waiting,
    val connected: Boolean = false,
)

/**
 * «Se sammen» i spilleren (som `usePartySync` på nettet). Alle strømmer hver for seg; bare tidslinjen følger rommet.
 *  · Medlemmer spoler når de er mer enn 1,5 s unna, og justerer farten (0,95× / 1,05×) for mindre avvik.
 *  · Verten er klokka: avspill / pause / spoling går til rommet, og når vertens egen video glir fra tidslinjen
 *    (bufring, treg start) settes den på nytt («sync»). I et «Alle stemmer»-rom kan alle styre.
 *  · I et «Verten velger»-rom sendes ikke medlemmenes pause / spoling – spilleren forklarer hvorfor.
 *  · Verten bytter episode for alle; alle spillere følger rommet til ny tittel.
 */
class PartySync(
    private val controller: PlayerController,
    val session: PartySession,
    private val scope: CoroutineScope,
) : PlaybackGate {
    val code: String get() = session.code

    private val _ui = MutableStateFlow(PartySyncUi())
    val ui: StateFlow<PartySyncUi> = _ui.asStateFlow()

    private val _notices = MutableSharedFlow<String>(extraBufferCapacity = 4)
    /** Korte forklaringer («Bare verten kan spole i dette rommet») og feil. */
    val notices: SharedFlow<String> = _notices.asSharedFlow()

    private var appliedSeq = -1L
    private var lastLocal = 0L
    private var lastSync = 0L
    private var lastHardSeek = 0L
    private var seekCost = 0.2
    private var seekStarted = 0L
    private var openedFor: String? = null
    private var job: Job? = null

    /** Måler hvor lang tid en spoling tar (en HLS-omkoding kan starte på nytt), så neste harde spoling sikter litt foran. */
    private val listener = object : Player.Listener {
        override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
            if (reason == Player.DISCONTINUITY_REASON_SEEK) seekStarted = SystemClock.elapsedRealtime()
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            if (playbackState == Player.STATE_READY && seekStarted != 0L) {
                seekCost = ((SystemClock.elapsedRealtime() - seekStarted) / 1000.0).coerceIn(0.1, 5.0)
                seekStarted = 0L
            }
        }
    }

    fun start() {
        if (job != null) return
        controller.gate = this
        controller.player.addListener(listener)
        job = scope.launch {
            while (isActive) {
                tick()
                delay(500)
            }
        }
    }

    /** «Slutt å følge» / spilleren lukkes: tilbake til vanlig fart. */
    fun stop() {
        job?.cancel()
        job = null
        if (controller.gate === this) controller.gate = null
        controller.player.removeListener(listener)
        controller.setSyncSpeed(1f)
    }

    private fun notice(text: String) {
        _notices.tryEmit(text)
    }

    private fun currentItemId(): String? = controller.state.value.itemId

    /** Rommet, når det viser det spilleren spiller. */
    private fun roomOnItem(): PartyRoom? {
        val r = session.state.value.room ?: return null
        return r.takeIf { it.item != null && it.item?.id == currentItemId() }
    }

    override val followsHost: Boolean
        get() = roomOnItem()?.let { !it.isHost } == true

    private fun send(action: String, position: Double, playing: Boolean? = null) {
        scope.launch {
            try {
                session.playback(action, position, playing)
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                notice(e.userMessage())
            }
        }
    }

    override fun beforeToggle(wantsPlay: Boolean, position: Double): Boolean {
        val r = roomOnItem() ?: return false
        // Tar igjen et rom som allerede spiller: bare spill av her.
        if (wantsPlay && r.playback.playing) return false
        if (!r.canControl) {
            notice(if (wantsPlay) "Verten har satt visningen på pause" else "Verten styrer avspillingen i dette rommet")
            return true
        }
        lastLocal = System.currentTimeMillis()
        send(if (wantsPlay) "play" else "pause", position)
        return false
    }

    override fun beforeSeek(target: Double): Boolean {
        val r = roomOnItem() ?: return false
        if (!r.canControl) {
            notice("Bare verten kan spole i dette rommet")
            return true
        }
        lastLocal = System.currentTimeMillis()
        send("seek", target.coerceAtLeast(0.0))
        return false
    }

    override fun beforeNext(nextId: String): Boolean {
        val r = roomOnItem() ?: return false
        if (!r.isHost) {
            notice("Verten bytter episode for hele rommet")
            return true
        }
        // Verten flytter rommet til neste episode; alle spillere (også denne) følger rommet dit.
        scope.launch {
            try {
                session.setItem(nextId)
                session.startPlayback(0.0)
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                notice(e.userMessage())
            }
        }
        return true
    }

    private fun publish(state: PartySyncState, room: PartyRoom?, onItem: Boolean) {
        val connected = session.state.value.connected
        val next = PartySyncUi(room, onItem, state, connected)
        if (_ui.value != next) _ui.value = next
    }

    private fun tick() {
        val snap = session.state.value
        val r = snap.room
        if (r == null || snap.closed != null || snap.error != null) {
            publish(PartySyncState.Waiting, r, false)
            return
        }
        val item = r.item
        if (item == null) {
            publish(PartySyncState.Waiting, r, false)
            return
        }
        // Rommet viser noe annet: følg det (alle, også verten – f.eks. når en avstemning valgte ny tittel).
        if (item.id != currentItemId()) {
            val key = "${item.id}:${r.playback.seq}"
            if (r.started && openedFor != key) {
                openedFor = key
                controller.setSyncSpeed(1f)
                controller.load(item.id, session.expectedPosition(r))
            }
            publish(PartySyncState.Waiting, r, false)
            return
        }
        val p = controller.player
        val ui = controller.state.value
        if (ui.loading || ui.error != null || p.playbackState != Player.STATE_READY) {
            publish(PartySyncState.Waiting, r, true)
            return
        }
        val pb = r.playback
        val exp = session.expectedPosition(r)
        val pos = p.currentPosition / 1000.0
        val fresh = pb.seq != appliedSeq
        val now = System.currentTimeMillis()

        if (r.isHost) {
            if (fresh) {
                appliedSeq = pb.seq
                // Noen andre spilte av / pauset / spolte (avstemningsrom): gjør det her også.
                if (pb.by != r.you && pb.action != "sync") {
                    if (abs(pos - exp) > 0.5) controller.syncSeekTo(exp)
                    if (pb.playing && !p.playWhenReady) controller.play()
                    if (!pb.playing && p.playWhenReady) controller.pause()
                    lastLocal = now
                    publish(if (pb.playing) PartySyncState.Synced else PartySyncState.Paused, r, true)
                    return
                }
            }
            val playing = p.playWhenReady
            if (now - lastLocal >= 1500 && now - lastSync >= 4000) {
                val drifted = if (playing) abs(pos - exp) > HOST_DRIFT else abs(pos - pb.position) > HOST_DRIFT
                if (playing != pb.playing || drifted) {
                    lastSync = now
                    send("sync", pos, playing)
                }
            }
            publish(if (playing) PartySyncState.Synced else PartySyncState.Paused, r, true)
            return
        }

        if (fresh) appliedSeq = pb.seq
        if (!pb.playing) {
            if (p.playWhenReady) controller.pause()
            if (abs(pos - exp) > 0.75) controller.syncSeekTo(exp)
            controller.setSyncSpeed(1f)
            publish(PartySyncState.Paused, r, true)
            return
        }
        if (!p.playWhenReady) controller.play()
        val drift = pos - exp
        when {
            abs(drift) > HARD_DRIFT && now - lastHardSeek > 2500 -> {
                lastHardSeek = now
                controller.setSyncSpeed(1f)
                controller.syncSeekTo((exp + seekCost).coerceAtLeast(0.0))
                publish(PartySyncState.Catching, r, true)
            }
            abs(drift) > SOFT_DRIFT -> {
                controller.setSyncSpeed(if (drift > 0) 0.95f else 1.05f)
                publish(PartySyncState.Catching, r, true)
            }
            else -> {
                controller.setSyncSpeed(1f)
                publish(PartySyncState.Synced, r, true)
            }
        }
    }

    private companion object {
        const val HARD_DRIFT = 1.5
        const val SOFT_DRIFT = 0.25
        const val HOST_DRIFT = 1.0
    }
}
