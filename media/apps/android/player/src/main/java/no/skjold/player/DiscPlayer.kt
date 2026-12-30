package no.skjold.player

import androidx.compose.foundation.interaction.collectIsFocusedAsState
import android.graphics.BitmapFactory
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.*
import no.skjold.core.Skjold
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.DataInputStream
import java.util.UUID

@Composable
fun DiscPlayer(item: String, source: String, close: () -> Unit) {
    val id = remember(item, source) { UUID.randomUUID().toString() }
    val scope = rememberCoroutineScope()
    var image by remember(id) { mutableStateOf<ImageBitmap?>(null) }
    var ended by remember(id) { mutableStateOf(false) }
    var paused by remember(id) { mutableStateOf(false) }
    fun post(path: String, json: JSONObject) = Skjold.graph.apiClient.okHttp.newCall(
        Request.Builder().url("http://skjold.invalid/api/$path")
            .post(json.toString().toRequestBody("application/json".toMediaType())).build()
    )
    fun send(action: String, x: Float = 0f, y: Float = 0f) {
        val command = JSONObject().put("action", action).put("x", x.toDouble()).put("y", y.toDouble())
        scope.launch(Dispatchers.IO) {
            runCatching { post("dvd/$id/control", command).execute().close() }
        }
    }
    val call = remember(id) {
        post("items/$item/dvd", JSONObject().put("session", id).put("sourceId", source))
    }
    DisposableEffect(id) { onDispose { call.cancel() } }
    LaunchedEffect(id) {
        withContext(Dispatchers.IO) {
            try {
                call.execute().use { response ->
                    check(response.isSuccessful)
                    val input = DataInputStream(checkNotNull(response.body).byteStream().buffered())
                    val channels = AudioFormat.CHANNEL_OUT_STEREO
                    val format = AudioFormat.ENCODING_PCM_16BIT
                    val size = maxOf(48000, AudioTrack.getMinBufferSize(48000, channels, format))
                    @Suppress("DEPRECATION")
                    val audio = AudioTrack(AudioManager.STREAM_MUSIC, 48000, channels, format, size, AudioTrack.MODE_STREAM)
                    try {
                        audio.play()
                        while (isActive) {
                            val kind = input.readUnsignedByte()
                            val length = input.readInt()
                            check(kind in 0..2 && length in 0..4194304)
                            val packet = ByteArray(length)
                            input.readFully(packet)
                            when (kind) {
                                1 -> image = BitmapFactory.decodeByteArray(packet, 0, length)?.asImageBitmap()
                                2 -> audio.write(packet, 0, length)
                            }
                        }
                    } finally { audio.release() }
                }
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { ended = true }
        }
    }
    Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(Color.Black), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                val frame = image
                if (ended || frame == null) {
                    BasicText(if (ended) "Avsluttet. Sjekk at DVD-en er ukryptert." else "Åpner DVD …", style = TextStyle(color = Color.White))
                } else {
                    Image(frame, "DVD", Modifier.aspectRatio(frame.width.toFloat() / frame.height)
                        .pointerInput(id) {
                            detectTapGestures { send("click", it.x / size.width, it.y / size.height) }
                        })
                }
            }
            for (row in listOf(
                listOf("Meny" to "root", "Titler" to "title", "Lyd" to "audio", "Tekst" to "subtitles", "Lukk" to "close"),
                listOf("←" to "left", "↑" to "up", "OK" to "enter", "↓" to "down", "→" to "right",
                    if (paused) "Spill" to "play" else "Pause" to "pause")
            )) {
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    for ((label, action) in row) {
                        val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                        val focused by interaction.collectIsFocusedAsState()
                        BasicText(label, Modifier.padding(2.dp).background(if (focused) Color.White else Color.DarkGray)
                            .clickable(interactionSource = interaction, indication = LocalIndication.current) {
                                if (action == "close") close() else {
                                    if (action == "play" || action == "pause") paused = !paused
                                    send(action)
                                }
                            }.padding(14.dp), style = TextStyle(color = if (focused) Color.Black else Color.White))
                    }
                }
            }
        }
    }
}
