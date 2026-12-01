package no.skjold.player

import android.content.Context
import android.hardware.display.DisplayManager
import android.media.MediaCodecList
import android.view.Display
import androidx.media3.common.C
import androidx.media3.exoplayer.audio.AudioCapabilities
import no.skjold.core.model.DeviceProfile

/** Builds the [DeviceProfile] sent to `POST /api/items/:id/playback` from the device's decoders. */
object DeviceProfiles {
    @Volatile
    private var cached: DeviceProfile? = null

    /**
     * Dekoderne endrer seg ikke, så den delen huskes. Lyd som kan sendes uendret til TV-en / forsterkeren (HDMI)
     * sjekkes hver gang – forsterkeren kan ha blitt slått av eller på.
     */
    fun get(context: Context, isTv: Boolean): DeviceProfile {
        val base = cached ?: create(context, isTv).also { cached = it }
        if (!isTv) return base
        val passthrough = passthroughCodecs(context).filterNot { it in base.audioCodecs }
        if (passthrough.isEmpty()) return base
        // DTS og TrueHD bare som fil (MKV/MP4) – ikke inne i HLS-segmenter fra serveren.
        val hls = base.audioCodecs + passthrough.filter { it == "ac3" || it == "eac3" }
        return base.copy(audioCodecs = base.audioCodecs + passthrough, hlsAudioCodecs = hls)
    }

    /**
     * Android TV: Dolby og DTS som ExoPlayer kan sende rett ut over HDMI (samme sjekk som ExoPlayer selv gjør).
     * Uten dette omkoder serveren lyden – og dermed hele filen til HLS – for filer med DTS eller TrueHD, som
     * starter og spoler mye tregere enn direkte avspilling.
     */
    private fun passthroughCodecs(context: Context): List<String> = runCatching {
        @Suppress("DEPRECATION")
        val caps = AudioCapabilities.getCapabilities(context)
        buildList {
            if (caps.supportsEncoding(C.ENCODING_AC3)) add("ac3")
            if (caps.supportsEncoding(C.ENCODING_E_AC3) || caps.supportsEncoding(C.ENCODING_E_AC3_JOC)) add("eac3")
            if (caps.supportsEncoding(C.ENCODING_DTS) || caps.supportsEncoding(C.ENCODING_DTS_HD)) add("dts")
            if (caps.supportsEncoding(C.ENCODING_DOLBY_TRUEHD)) add("truehd")
        }
    }.getOrDefault(emptyList())

    private fun create(context: Context, isTv: Boolean): DeviceProfile {
        val decoderMimes: Set<String> = runCatching {
            MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos
                .filter { !it.isEncoder }
                .flatMap { info -> info.supportedTypes.map { it.lowercase() } }
                .toSet()
        }.getOrDefault(setOf("video/avc", "audio/mp4a-latm"))

        val video = buildList {
            if ("video/avc" in decoderMimes) add("h264")
            if ("video/hevc" in decoderMimes) add("hevc")
            if ("video/x-vnd.on2.vp9" in decoderMimes) add("vp9")
            if ("video/av01" in decoderMimes) add("av1")
            if (isEmpty()) add("h264")
        }
        // ExoPlayer ships software decoders/extractors for these; ac3/eac3 only if a decoder exists
        // (or passthrough on TV – most Android TV devices expose a decoder for them).
        val audio = buildList {
            addAll(listOf("aac", "mp3", "opus", "flac", "vorbis"))
            if ("audio/ac3" in decoderMimes) add("ac3")
            if ("audio/eac3" in decoderMimes) add("eac3")
        }
        val hdr = runCatching {
            val dm = context.getSystemService(DisplayManager::class.java)
            val display = dm.getDisplay(Display.DEFAULT_DISPLAY)
            display?.hdrCapabilities?.supportedHdrTypes?.isNotEmpty() == true
        }.getOrDefault(false)

        return DeviceProfile(
            name = if (isTv) "androidtv" else "android",
            containers = listOf("mp4", "mkv", "webm", "mov", "ts"),
            videoCodecs = video,
            audioCodecs = audio,
            maxHeight = null,
            supportsHdr = hdr && "video/hevc" in decoderMimes,
        )
    }
}
