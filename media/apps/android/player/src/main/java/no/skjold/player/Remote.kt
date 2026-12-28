package no.skjold.player

import androidx.compose.runtime.*
import java.util.UUID
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import no.skjold.core.Skjold
import no.skjold.core.api.Peer
import no.skjold.core.session.Session

object Remote {
    private val id = UUID.randomUUID().toString()
    private val prefs get() = Skjold.graph.context.getSharedPreferences("remote", 0)
    private fun key(s: Session) = (s.serverId ?: s.serverUrl.orEmpty()) + "|" + s.user?.id
    private var owner by mutableStateOf(prefs.getString("owner", null))
    var peers by mutableStateOf(emptyList<Peer>())
        private set
    var player: PlayerController? = null
    var error by mutableStateOf("")
        private set

    fun isLocal(peer: Peer) = peer.id == id
    fun enabled(s: Session) = s.isLoggedIn && s.user != null && owner == key(s)
    fun enable(s: Session, on: Boolean) {
        owner = if (on) key(s) else null
        prefs.edit().putString("owner",owner).apply()
        peers = emptyList()
    }
    suspend fun send(target: Peer, action: String, change: Double = 0.0, source: Peer? = null) {
        try {
            Skjold.graph.api.remoteControl(buildJsonObject {
                put("target", target.id)
                put("action", action)
                put("position", maxOf(0.0,target.position + change))
                source?.let { put("source",it.id) }
            })
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { error = "Kunne ikke styre enheten" }
    }
    @Composable
    fun Receiver(s: Session, allowed: Boolean, open: (String,Double)->Unit) {
        val graph = Skjold.graph
        val start by rememberUpdatedState(open)
        LaunchedEffect(enabled(s),key(s),allowed) {
            peers = emptyList()
            if (!allowed || !enabled(s)) return@LaunchedEffect
            while (isActive) {
                var nextPoll = 2000L
                val p = player
                val state = p?.state?.value
                if (state?.offline != true && p?.gate == null) {
                    try {
                        val reply = graph.api.remote(Peer(id, if(graph.isTv) "Android TV" else android.os.Build.MODEL,
                            state?.itemId.orEmpty(),state?.title.orEmpty(),p?.player?.isPlaying != true,
                            maxOf(0.0,(p?.player?.currentPosition ?: 0L)/1000.0)))
                        ensureActive()
                        if (p === player && key(s) == key(graph.session.current) && enabled(s) && p?.gate == null) {
                            peers = reply.devices
                            error = ""
                            reply.command?.let { c ->
                                if (c.action == "open") {
                                    if (p == null) start(c.itemId,c.position) else p.load(c.itemId,c.position)
                                } else if (p != null && c.itemId == p.state.value.itemId) {
                                    nextPoll = 200L
                                    when(c.action) {
                                        "play" -> p.play()
                                        "pause" -> p.pause()
                                        "seek" -> p.seekTo(c.position)
                                        else -> Unit
                                    }
                                }
                            }
                        }
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { error = "Ingen forbindelse"; peers = emptyList() }
                }
                delay(nextPoll)
            }
        }
    }
}
