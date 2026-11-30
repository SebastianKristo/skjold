package no.skjold.core.party

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import no.skjold.core.SkjoldGraph
import no.skjold.core.api.SkjoldJson
import no.skjold.core.api.userMessage
import okhttp3.Call
import okhttp3.Request
import retrofit2.HttpException
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Hva et rom viser akkurat nå (som `PartySnapshot` på nettet). */
data class PartySnapshot(
    val room: PartyRoom? = null,
    /** Strømmen kunne ikke åpnes / vi er ikke lenger med (norsk tekst). */
    val error: String? = null,
    /** Rommet er avsluttet (norsk grunn). */
    val closed: String? = null,
    /** Hendelsesstrømmen er åpen. */
    val connected: Boolean = false,
)

/**
 * Ett «Se sammen»-rom på denne enheten: én hendelsesstrøm (SSE over OkHttp) med ny tilkobling ved brudd, puls
 * (`heartbeat`) mens strømmen er nede, og serverens klokke (forskyvningen brukes til å regne ut hvor tidslinjen er nå).
 * REST-svar (velg, stem, pause …) vises med en gang med [apply]; strømmen tar igjen etterpå.
 */
class PartySession internal constructor(
    val code: String,
    private val graph: SkjoldGraph,
    private val scope: CoroutineScope,
    private val onGone: (PartySession) -> Unit,
) {
    private val api get() = graph.api
    private val _state = MutableStateFlow(PartySnapshot())
    val state: StateFlow<PartySnapshot> = _state.asStateFlow()

    private var streamJob: Job? = null
    private var heartbeatJob: Job? = null
    @Volatile private var call: Call? = null

    // ------------------------------------------------------------------ klokke

    private val samples = ArrayDeque<Long>()
    /** Serverens klokke minus vår (ms): den største av de siste målingene (den med minst nettverksforsinkelse). */
    @Volatile var clockOffsetMs: Long = 0
        private set

    @Synchronized
    private fun sample(serverTime: Long) {
        if (serverTime <= 0) return
        samples.addLast(serverTime - System.currentTimeMillis())
        while (samples.size > 12) samples.removeFirst()
        clockOffsetMs = samples.max()
    }

    fun serverNow(): Long = System.currentTimeMillis() + clockOffsetMs

    /** Posisjonen (sekunder) rommet venter seg akkurat nå. */
    fun expectedPosition(): Double = _state.value.room?.let { expectedPosition(it) } ?: 0.0

    /** Posisjonen (sekunder) [room] venter seg akkurat nå. */
    fun expectedPosition(room: PartyRoom): Double {
        val p = room.playback
        return if (p.playing) p.position + (serverNow() - p.at) / 1000.0 * p.rate else p.position
    }

    // ------------------------------------------------------------------ tilstand

    /** Et REST-svar: nyere enn det vi har → vis det nå. */
    fun apply(room: PartyRoom) {
        sample(room.serverTime)
        _state.update { cur ->
            val old = cur.room
            if (old != null && old.serverTime > room.serverTime && old.playback.seq >= room.playback.seq) cur
            else cur.copy(room = room, error = null)
        }
    }

    internal fun start() {
        if (streamJob?.isActive == true) return
        streamJob = scope.launch { streamLoop() }
        heartbeatJob = scope.launch { heartbeatLoop() }
    }

    internal fun stop(closedReason: String? = null) {
        streamJob?.cancel()
        heartbeatJob?.cancel()
        streamJob = null
        heartbeatJob = null
        call?.cancel()
        call = null
        if (closedReason != null) _state.update { it.copy(closed = it.closed ?: closedReason, connected = false) }
        else _state.update { it.copy(connected = false) }
    }

    private fun gone(patch: (PartySnapshot) -> PartySnapshot) {
        _state.update { patch(it).copy(connected = false) }
        heartbeatJob?.cancel()
        call?.cancel()
        onGone(this)
    }

    // ------------------------------------------------------------------ hendelsesstrømmen

    private suspend fun streamLoop() {
        var backoff = 1_000L
        while (scope.isActive && _state.value.closed == null && _state.value.error == null) {
            val outcome = try {
                withContext(Dispatchers.IO) { readStream { backoff = 1_000L } }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                StreamEnd.Dropped
            }
            _state.update { it.copy(connected = false) }
            when (outcome) {
                StreamEnd.Finished -> return
                is StreamEnd.Refused -> {
                    // Ikke medlem / ukjent kode: spør API-et hvorfor.
                    try {
                        apply(api.party(code))
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        if (e is HttpException && (e.code() == 403 || e.code() == 404)) {
                            gone { it.copy(error = e.userMessage()) }
                            return
                        }
                    }
                }
                StreamEnd.Dropped -> Unit
            }
            delay(backoff)
            backoff = (backoff * 2).coerceAtMost(15_000L)
        }
    }

    private sealed interface StreamEnd {
        data object Dropped : StreamEnd
        data object Finished : StreamEnd
        data class Refused(val status: Int) : StreamEnd
    }

    /** Leser strømmen linje for linje til den brytes. */
    private fun readStream(onOpen: () -> Unit): StreamEnd {
        val url = graph.urls.resolve("/api/party/$code/events") ?: throw IOException("Ingen server er valgt")
        val client = graph.apiClient.okHttp.newBuilder()
            // Serveren sender «ping» hvert 15. sekund – stille lenger enn dette betyr en død forbindelse.
            .readTimeout(40, TimeUnit.SECONDS)
            .callTimeout(0, TimeUnit.SECONDS)
            .build()
        val request = Request.Builder().url(url).header("Accept", "text/event-stream").header("Cache-Control", "no-cache").build()
        val c = client.newCall(request)
        call = c
        c.execute().use { resp ->
            if (resp.code == 403 || resp.code == 404) return StreamEnd.Refused(resp.code)
            if (!resp.isSuccessful) return StreamEnd.Dropped
            val source = resp.body?.source() ?: return StreamEnd.Dropped
            onOpen()
            var event = "message"
            val data = StringBuilder()
            while (true) {
                val line = source.readUtf8Line() ?: return StreamEnd.Dropped
                when {
                    line.isEmpty() -> {
                        if (data.isNotEmpty()) {
                            if (dispatch(event, data.toString())) return StreamEnd.Finished
                        }
                        event = "message"
                        data.setLength(0)
                    }
                    line.startsWith(":") -> Unit // kommentar
                    line.startsWith("event:") -> event = line.substring(6).trim()
                    line.startsWith("data:") -> {
                        if (data.isNotEmpty()) data.append('\n')
                        data.append(line.substring(5).removePrefix(" "))
                    }
                    else -> Unit // retry:, id:
                }
            }
        }
    }

    /** @return true når rommet er slutt for oss (strømmen skal ikke åpnes igjen). */
    private fun dispatch(event: String, data: String): Boolean {
        when (event) {
            "state" -> {
                val room = runCatching { SkjoldJson.decodeFromString(PartyRoom.serializer(), data) }.getOrNull() ?: return false
                sample(room.serverTime)
                _state.update { it.copy(room = room, error = null, connected = true) }
            }
            "ping" -> {
                serverTimeOf(data)?.let(::sample)
                _state.update { it.copy(connected = true) }
            }
            "closed" -> {
                gone { it.copy(closed = reasonOf(data) ?: "Rommet er stengt") }
                return true
            }
            "removed" -> {
                gone { it.copy(error = reasonOf(data) ?: "Du er ikke lenger med i rommet") }
                return true
            }
        }
        return false
    }

    private fun serverTimeOf(data: String): Long? =
        runCatching { SkjoldJson.parseToJsonElement(data).jsonObject["serverTime"]?.jsonPrimitive?.longOrNull }.getOrNull()

    private fun reasonOf(data: String): String? =
        runCatching { SkjoldJson.parseToJsonElement(data).jsonObject["reason"]?.jsonPrimitive?.content }.getOrNull()

    /** Holder oss i rommet mens strømmen er nede (serveren fjerner medlemmer som er borte i 45 s). */
    private suspend fun heartbeatLoop() {
        while (scope.isActive) {
            delay(10_000)
            if (_state.value.connected) continue
            try {
                sample(api.partyHeartbeat(code).serverTime)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Throwable) {
                // Strømmen finner ut av det (ny tilkobling eller «ikke medlem»).
            }
        }
    }

    // ------------------------------------------------------------------ handlinger

    private suspend fun act(block: suspend () -> PartyRoom): PartyRoom = block().also(::apply)

    suspend fun setItem(itemId: String) = act { api.partyItem(code, PartyItemRequest(itemId)) }
    suspend fun startPlayback(position: Double? = 0.0) = act { api.partyStart(code, PartyStartRequest(position)) }
    suspend fun playback(action: String, position: Double, playing: Boolean? = null) =
        act { api.partyPlayback(code, PartyPlaybackRequest(action, position.coerceAtLeast(0.0), playing)) }
    suspend fun makeHost(userId: String) = act { api.partyHost(code, PartyHostRequest(userId)) }
    suspend fun suggest(itemId: String) = act { api.partySuggest(code, PartyItemRequest(itemId)) }
    /** `null` tar stemmen tilbake. */
    suspend fun vote(itemId: String?) = act { api.partyVote(code, PartyItemRequest(itemId)) }
    suspend fun removeSuggestion(itemId: String) = act { api.partyRemoveSuggestion(code, itemId) }
    suspend fun startWinner() = act { api.partyWinner(code) }
}
