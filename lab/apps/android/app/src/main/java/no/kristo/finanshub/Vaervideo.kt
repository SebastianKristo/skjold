package no.kristo.finanshub

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/*
 * «Vær nå» som levende bakgrunn. Serveren velger videoen (værtype × tid på døgnet i Oslo) og sender video {key, url} i
 * /api/background når den er lastet ned (server/backgrounds/video.js). Appen henter fila én gang med innloggingen til
 * cacheDir/vaervideo/<nøkkel>.mp4 og spiller den dempet i løkke over bildet (ui/VideoLoop.kt). Bildet står som reserve.
 * Ingen nye nedlastinger på mobilnett med «Kun på Wi-Fi»; da står forrige video eller bildet.
 */
object Vaervideo {
    /** Lokal fil som spilles nå. null = bare bildet. */
    var fil by mutableStateOf<File?>(null)
    internal var laster: String? = null
}

private val NOKKEL = Regex("^[a-z_]+$")

/** Henter svaret fra /api/background og laster ned videoen som mangler. Kalles fra loadPhoto og hvert 10. minutt. */
fun AppViewModel.oppdaterVaervideo() {
    if (photoKind != "weather" || !bgAnimate) { Vaervideo.fil = null; return }
    viewModelScope.launch {
        val dm = getApplication<Application>().resources.displayMetrics
        val raw = runCatching { api46 { hlGet("/background?type=weather&w=${minOf(dm.widthPixels, 2560)}&dpr=1", timeout = 8000) } }.getOrNull() ?: return@launch
        val v = runCatching { JSONObject(raw).optJSONObject("video") }.getOrNull()
        val key = v?.optString("key").orEmpty()
        val url = v?.optString("url").orEmpty()
        if (!NOKKEL.matches(key) || !url.startsWith("/api/background/video/")) { Vaervideo.fil = null; return@launch }
        val dir = File(getApplication<Application>().cacheDir, "vaervideo")
        val f = File(dir, "$key.mp4")
        if (f.length() > 0) { if (photoKind == "weather") Vaervideo.fil = f; return@launch }
        if (bgCacheOnly() || Vaervideo.laster == key) return@launch
        Vaervideo.laster = key
        try {
            val data = bytes(url) ?: return@launch
            if (data.size < 1000) return@launch
            withContext(Dispatchers.IO) {
                dir.mkdirs()
                val tmp = File(dir, ".$key.tmp")
                tmp.writeBytes(data)
                tmp.renameTo(f)
            }
            if (photoKind == "weather") Vaervideo.fil = f
        } finally { Vaervideo.laster = null }
    }
}
