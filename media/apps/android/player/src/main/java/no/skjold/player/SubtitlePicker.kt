package no.skjold.player

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.skjold.core.api.userMessage

@Composable
fun rememberSubtitlePicker(onFile: suspend (String, String) -> Unit, onError: (String) -> Unit): () -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            try {
                val (name, text) = withContext(Dispatchers.IO) {
                    val resolver = context.contentResolver
                    val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                        if (it.moveToFirst()) it.getString(0) else null
                    } ?: "tekst.srt"
                    require(name.substringAfterLast('.').lowercase() in listOf("srt", "vtt", "ass", "ssa")) { "Velg SRT, VTT, ASS eller SSA" }
                    val bytes = resolver.openInputStream(uri)?.use { input ->
                        val out = java.io.ByteArrayOutputStream()
                        val buffer = ByteArray(8192)
                        while (true) {
                            val n = input.read(buffer)
                            if (n < 0) break
                            require(out.size() + n <= 5_000_000) { "Maksimal størrelse er 5 MB" }
                            out.write(buffer, 0, n)
                        }
                        out.toByteArray()
                    } ?: error("Kunne ikke åpne filen")
                    name to runCatching { bytes.decodeToString(throwOnInvalidSequence = true) }.getOrElse { String(bytes, Charsets.ISO_8859_1) }
                }
                onFile(name, text)
            } catch (e: Exception) { onError(e.userMessage()) }
        }
    }
    return { try { picker.launch(arrayOf("*/*")) } catch (_: android.content.ActivityNotFoundException) {
        onError("Ingen filvelger. Last opp teksten fra mobilen eller nettklienten.")
    } }
}
