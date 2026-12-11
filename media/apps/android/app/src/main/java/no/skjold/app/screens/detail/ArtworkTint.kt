package no.skjold.app.screens.detail

import android.content.Context
import android.graphics.Bitmap
import android.os.Build
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import coil3.SingletonImageLoader
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemType
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

// Fargefeltet bak detaljsiden (som ArtworkTint.swift i iOS-appen): fire hjørnefarger fra bildet, tonet ned til
// bakgrunnsfarger, og et felt der hvert hjørne lyser inn mot midten:
//     farge(x, y) = Σ hjørne_k · max(0, 1 − d_k / 1,05)^1,5
// Feltet ligger fast bak siden; bildet øverst ruller bort med innholdet.

/** sRGB-komponenter 0–1. */
data class Rgb(val r: Double, val g: Double, val b: Double) {
    operator fun plus(o: Rgb) = Rgb(r + o.r, g + o.g, b + o.b)
    operator fun times(k: Double) = Rgb(r * k, g * k, b * k)
    fun toColor(): Color = Color(r.toFloat().coerceIn(0f, 1f), g.toFloat().coerceIn(0f, 1f), b.toFloat().coerceIn(0f, 1f))
}

data class CornerPalette(val topLeading: Rgb, val topTrailing: Rgb, val bottomLeading: Rgb, val bottomTrailing: Rgb) {
    /** Fargen øverst på siden (snittet av de to øverste hjørnene), til båndet bak tittelen når siden er rullet. */
    val topColor: Color get() = ((topLeading + topTrailing) * 0.5).toColor()
}

class TintField(val palette: CornerPalette, val image: ImageBitmap)

object ArtworkTint {
    private val palettes = ConcurrentHashMap<String, CornerPalette>()
    private val fields = ConcurrentHashMap<CornerPalette, ImageBitmap>()

    /** Kullsvart før fargen er klar (som resten av iPad- og iPhone-appen). */
    val base = Color(0xFF111111)

    suspend fun field(context: Context, url: String?): TintField? {
        if (url == null) return null
        val palette = palettes[url] ?: run {
            val bitmap = load(context, url) ?: return null
            withContext(Dispatchers.Default) { cornerPalette(bitmap) }?.also { palettes[url] = it }
        } ?: return null
        val image = fields[palette] ?: withContext(Dispatchers.Default) { renderField(palette) }.also { fields[palette] = it }
        return TintField(palette, image)
    }

    private suspend fun load(context: Context, url: String): Bitmap? = runCatching {
        val request = ImageRequest.Builder(context).data(url).allowHardware(false).build()
        val result = SingletonImageLoader.get(context).execute(request) as? SuccessResult ?: return null
        val bitmap = result.image.toBitmap()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && bitmap.config == Bitmap.Config.HARDWARE) {
            bitmap.copy(Bitmap.Config.ARGB_8888, false)
        } else bitmap
    }.getOrNull()

    /** 16 × 16 punkter; hvert hjørne er et vektet snitt av pikslene rundt (nærmere hjørnet og mer fargerikt teller mer). */
    fun cornerPalette(source: Bitmap): CornerPalette? = runCatching {
        val side = 16
        val small = Bitmap.createScaledBitmap(source, side, side, true)
        val pixels = IntArray(side * side)
        small.getPixels(pixels, 0, side, 0, 0, side, side)
        fun corner(cx: Double, cy: Double): Rgb {
            var r = 0.0
            var g = 0.0
            var b = 0.0
            var total = 0.0
            for (y in 0 until side) for (x in 0 until side) {
                val p = pixels[y * side + x]
                val pr = ((p shr 16) and 0xFF) / 255.0
                val pg = ((p shr 8) and 0xFF) / 255.0
                val pb = (p and 0xFF) / 255.0
                val d = sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy))
                val near = max(0.0, 1 - d / 13)
                if (near <= 0) continue
                val hi = max(pr, max(pg, pb))
                val lo = min(pr, min(pg, pb))
                val saturation = if (hi > 0) (hi - lo) / hi else 0.0
                val weight = near * near * (0.15 + 2 * saturation * saturation)
                r += pr * weight
                g += pg * weight
                b += pb * weight
                total += weight
            }
            return if (total > 0) tone(Rgb(r / total, g / total, b / total)) else Rgb(0.1, 0.1, 0.1)
        }
        val last = (side - 1).toDouble()
        CornerPalette(corner(0.0, 0.0), corner(last, 0.0), corner(0.0, last), corner(last, last))
    }.getOrNull()

    /** Metning × 1,35 (høyst 0,82), lysstyrke 0,08 + 0,62 × lysstyrken (0,15–0,62), samme kulør. */
    fun tone(c: Rgb): Rgb {
        val hi = max(c.r, max(c.g, c.b))
        val lo = min(c.r, min(c.g, c.b))
        if (hi <= 0.001) return Rgb(0.18, 0.18, 0.18)
        val saturation = min(0.82, (hi - lo) / hi * 1.35)
        val brightness = min(0.62, max(0.15, 0.08 + 0.62 * hi))
        val spread = hi - lo
        fun channel(v: Double): Double {
            val t = if (spread > 0.0001) (hi - v) / spread else 0.0
            return brightness * (1 - saturation * t)
        }
        return Rgb(channel(c.r), channel(c.g), channel(c.b))
    }

    /** Feltet som et lite bilde (96 × 66) som strekkes over hele siden. */
    fun renderField(palette: CornerPalette, width: Int = 96, height: Int = 66): ImageBitmap {
        val corners = listOf(
            Triple(0.0, 0.0, palette.topLeading), Triple(1.0, 0.0, palette.topTrailing),
            Triple(0.0, 1.0, palette.bottomLeading), Triple(1.0, 1.0, palette.bottomTrailing),
        )
        val pixels = IntArray(width * height)
        for (y in 0 until height) {
            val v = y.toDouble() / (height - 1)
            for (x in 0 until width) {
                val u = x.toDouble() / (width - 1)
                var c = Rgb(0.0, 0.0, 0.0)
                for ((cu, cv, color) in corners) {
                    val d = sqrt((u - cu) * (u - cu) + (v - cv) * (v - cv))
                    val w = max(0.0, 1 - d / 1.05)
                    c += color * w.pow(1.5)
                }
                fun byte(value: Double) = (value * 255).roundToInt().coerceIn(0, 255)
                pixels[y * width + x] = (0xFF shl 24) or (byte(c.r) shl 16) or (byte(c.g) shl 8) or byte(c.b)
            }
        }
        return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888).asImageBitmap()
    }

    /** Bildet fargen hentes fra: sesongsiden bruker sesongplakaten (som iOS), ellers bakgrunnsbildet. */
    fun source(item: BaseItem): String? {
        val path = if (item.type == ItemType.SEASON) item.posterUrl ?: item.backdropUrl ?: item.thumbUrl
        else item.backdropUrl ?: item.posterUrl ?: item.thumbUrl
        return Skjold.graph.urls.image(path, 300)
    }
}

/** Fargefeltet for [item], regnet ut utenfor hovedtråden og bufret per bilde. */
@Composable
fun rememberTintField(item: BaseItem): TintField? {
    val context = LocalContext.current
    val url = ArtworkTint.source(item)
    var field by remember { mutableStateOf<TintField?>(null) }
    LaunchedEffect(url) { ArtworkTint.field(context, url)?.let { field = it } }
    return field
}

/** Den faste bakgrunnen bak hele detaljsiden: fargefeltet strukket over flaten. Et nytt felt tones inn over det gamle. */
@Composable
fun TintBackground(field: TintField?, modifier: Modifier = Modifier) {
    val reduced = rememberReducedMotion()
    Box(modifier.fillMaxSize().background(ArtworkTint.base)) {
        Crossfade(field, animationSpec = tween(if (reduced) 0 else 700), label = "tint") { f ->
            if (f != null) {
                Image(
                    f.image,
                    contentDescription = null,
                    contentScale = ContentScale.FillBounds,
                    filterQuality = FilterQuality.High,
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
    }
}
