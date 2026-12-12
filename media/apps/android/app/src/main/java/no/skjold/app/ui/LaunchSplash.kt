package no.skjold.app.ui

import android.graphics.BlurMaskFilter
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.theme.SoraFamily
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

// Oppstartsanimasjonen «Vifte», lik på alle klienter (Apple: Shared/Design/LaunchAnimation.swift,
// web: web/src/components/LaunchSplash.tsx). Samme fil ligger i tv-modulen (no.skjold.tv.ui) med større logo.
//  1. Nesten svart bakgrunn med en svak, pustende lilla glød bak logoen.
//  2. De fem trekantene kommer én etter én (80 ms mellom), bakerst først: hver starter stablet på den gule,
//     litt mindre (0,92) og gjennomsiktig, og glir på plass (420 ms, myk fjær). Når den lander, blomstrer en
//     glød i dens egen farge bak den og sloknes til en svak glorie.
//  3. Når den hvite lander: ett mykt, diagonalt lysstreif over hele logoen (450 ms).
//  4. Holder til 1,44 s, så vokser logoen litt (1 → 1,05) og tones ut mens appen kommer frem (350 ms).
//     Er appen klar, begynner uttoningen allerede når lysstreifen er ferdig (1,2 s): hele animasjonen vises, bare
//     den stille pausen etterpå kortes ned, så appen kommer raskere frem.
// Er appen ikke klar, puster glorien videre til den er det (maks 4 s). Animasjoner av (animator-skala 0):
// statisk logo og en rask toning.

/** Timing in ms (same values on Apple and web). */
private object SplashTiming {
    const val STAGGER = 80f
    const val GLIDE = 420f
    const val BLOOM_DELAY = 180f
    const val BLOOM = 800f
    /** Navnet SKJOLD under logoen: start og varighet (ms) */
    const val NAME_START = 560f
    const val NAME = 520f
    const val SWEEP_START = 740f
    const val SWEEP = 450f
    const val HOLD_END = 1440f
    /** Tidligste uttoning når appen er klar: rett etter lysstreifen (SWEEP_START + SWEEP = 1190 ms). */
    const val READY_EXIT = 1200f
    const val EXIT = 350f
    const val CAP = 4000f
    const val BREATH_PERIOD = 1800f
    const val REDUCED_FADE_IN = 200f
    const val REDUCED_HOLD = 500f
    const val REDUCED_EXIT = 200f
}

/** Once per process (cold start), never again on navigation or when the activity is recreated. */
private object SplashMemory {
    var shown = false
}

private val splashBackground = Color(0xFF0B0B0C)
private val splashGlow = Color(0xFF3A0CA3)

/** Gradient (top, bottom) per triangle, back (yellow) to front (white) – brand/appikon/ikon-1-merke.svg. */
private val logoColors = listOf(
    Color(0xFFFFE66D) to Color(0xFFFFB627),
    Color(0xFFFFB627) to Color(0xFFFF7B00),
    Color(0xFFFF7096) to Color(0xFFFF3D6E),
    Color(0xFFC77DFF) to Color(0xFF9D4EDD),
    Color(0xFFFFFFFF) to Color(0xFFE7DCFF),
)

/**
 * Covers the app with the launch animation on a cold start. [isReady] = the first screen is known.
 * Place it last in a full-screen Box so it draws on top.
 */
@Composable
fun LaunchSplashOverlay(isReady: Boolean = true) {
    var visible by remember { mutableStateOf(!SplashMemory.shown) }
    LaunchedEffect(Unit) { SplashMemory.shown = true }
    if (visible) {
        LaunchSplash(isReady = isReady, onFinished = { visible = false })
    }
}

@Composable
fun LaunchSplash(isReady: Boolean, onFinished: () -> Unit) {
    val context = LocalContext.current
    val reduced = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val ready by rememberUpdatedState(isReady)
    val finished by rememberUpdatedState(onFinished)
    var time by remember { mutableFloatStateOf(0f) }
    var exitAt by remember { mutableFloatStateOf(-1f) }

    // Our own frame clock (independent of the animator scale), so the timing matches the other clients.
    LaunchedEffect(Unit) {
        val start = withFrameNanos { it }
        val hold = if (reduced) SplashTiming.REDUCED_HOLD else SplashTiming.READY_EXIT
        val exitDuration = if (reduced) SplashTiming.REDUCED_EXIT else SplashTiming.EXIT
        while (true) {
            val t = withFrameNanos { (it - start) / 1_000_000f }
            time = t
            if (exitAt < 0f && t >= hold && (ready || t >= SplashTiming.CAP)) exitAt = t
            if (exitAt >= 0f && t >= exitAt + exitDuration) break
        }
        finished()
    }

    val exitDuration = if (reduced) SplashTiming.REDUCED_EXIT else SplashTiming.EXIT
    val e = if (exitAt < 0f) 0f else ((time - exitAt) / exitDuration).coerceIn(0f, 1f)
    val glowPaint = remember { android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG) }
    val layerPaint = remember { Paint() }

    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .graphicsLayer { alpha = 1f - Easing.inOut(e) }
            .background(splashBackground),
    ) {
        val logoHeight: Dp = (min(maxWidth.value, maxHeight.value) * 0.24f).coerceIn(88f, 132f).dp
        val logoPx = with(LocalDensity.current) { logoHeight.toPx() }
        Canvas(
            Modifier
                .fillMaxSize()
                .graphicsLayer {
                    val s = if (reduced) 1f else 1f + 0.05f * Easing.out(e)
                    scaleX = s
                    scaleY = s
                },
        ) {
            drawSplashFrame(time, logoPx, reduced, glowPaint, layerPaint)
        }
        // Navnet under logoen (eierens valg 30.11.2026, som på web og Apple): SKJOLD i Sora SemiBold, glir opp og
        // tones inn når viften er på plass. Logoen står fortsatt midt i bildet.
        val fontSize = logoHeight.value * 0.24f
        val n = if (reduced) 1f else Easing.out((time - SplashTiming.NAME_START) / SplashTiming.NAME)
        Text(
            text = "SKJOLD",
            modifier = Modifier
                .align(Alignment.Center)
                .offset(y = (logoHeight.value * 0.4167f + logoHeight.value * 0.2f + fontSize / 2f + (1f - n) * 10f).dp)
                .padding(start = (fontSize * 0.22f).dp)
                .graphicsLayer {
                    alpha = n
                    val s = if (reduced) 1f else 1f + 0.03f * Easing.out(e)
                    scaleX = s
                    scaleY = s
                },
            style = TextStyle(
                fontFamily = SoraFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = fontSize.sp,
                letterSpacing = (fontSize * 0.22f).sp,
                color = Color(0xFFF2F2EE),
            ),
        )
    }
}

private object Easing {
    fun out(p: Float): Float {
        val q = 1f - p.coerceIn(0f, 1f)
        return 1f - q * q * q
    }

    fun inOut(p: Float): Float {
        val x = p.coerceIn(0f, 1f)
        return if (x < 0.5f) 4f * x * x * x else 1f - (-2f * x + 2f).pow(3) / 2f
    }

    /** A soft spring: ease-out with about 3 % overshoot. */
    fun spring(p: Float): Float {
        val q = p.coerceIn(0f, 1f) - 1f
        return 1f + 1.9f * q * q * q + 0.9f * q * q
    }
}

/** Triangle [index] in its place in the fan; [s] = px per logo unit, ([ox], [oy]) = where (150, 222) lands. */
private fun trianglePath(index: Int, s: Float, ox: Float, oy: Float): Path {
    fun px(x: Float) = ox + (x - 150f) * s
    fun py(y: Float) = oy + (y - 222f) * s
    val x = 190f + index * 62f
    return Path().apply {
        moveTo(px(x), py(322f))
        quadraticBezierTo(px(x), py(262f), px(x + 51.56f), py(292.69f))
        lineTo(px(x + 368.44f), py(481.31f))
        quadraticBezierTo(px(x + 420f), py(512f), px(x + 368.44f), py(542.69f))
        lineTo(px(x + 51.56f), py(731.31f))
        quadraticBezierTo(px(x), py(762f), px(x), py(702f))
        close()
    }
}

/** Glow behind triangle [i]: blooms as it lands (peak 0.85), then settles to a faint halo (0.22). */
private fun bloom(i: Int, t: Float): Float {
    val u = (t - i * SplashTiming.STAGGER - SplashTiming.BLOOM_DELAY) / SplashTiming.BLOOM
    if (u <= 0f) return 0f
    if (u < 0.3f) return 0.85f * Easing.out(u / 0.3f)
    return 0.85f + (0.22f - 0.85f) * Easing.inOut((u - 0.3f) / 0.7f)
}

private fun DrawScope.drawSplashFrame(
    t: Float,
    logoPx: Float,
    reduced: Boolean,
    glowPaint: android.graphics.Paint,
    layerPaint: Paint,
) {
    val s = logoPx / 600f
    val center = Offset(size.width / 2f, size.height / 2f)
    // Centre the visual centre of the fan (x 524, y 512 in logo units).
    val ox = center.x - (524f - 150f) * s
    val oy = center.y - (512f - 222f) * s
    val breath = if (reduced) 0f else sin(2f * PI.toFloat() * t / 3200f)

    // 1 · the faint breathing purple glow
    val glowRadius = logoPx * (2.3f + 0.12f * breath)
    drawCircle(
        brush = Brush.radialGradient(
            listOf(splashGlow.copy(alpha = 0.25f + 0.04f * breath), splashGlow.copy(alpha = 0f)),
            center = center,
            radius = glowRadius,
        ),
        radius = glowRadius,
        center = center,
    )

    val everything = Rect(Offset.Zero, size)
    drawIntoCanvas { canvas ->
        layerPaint.alpha = if (reduced) Easing.out(t / SplashTiming.REDUCED_FADE_IN) else 1f
        canvas.saveLayer(everything, layerPaint)
    }

    // 2 · halos under all triangles (blurred copies in each one's own colour)
    val halo = if (!reduced && t > SplashTiming.HOLD_END) {
        1f + 0.45f * sin(2f * PI.toFloat() * (t - SplashTiming.HOLD_END) / SplashTiming.BREATH_PERIOD)
    } else {
        1f
    }
    glowPaint.maskFilter = BlurMaskFilter(max(30f * s, 1f), BlurMaskFilter.Blur.NORMAL)
    for (i in logoColors.indices) {
        val strength = ((if (reduced) 0.22f else bloom(i, t)) * halo).coerceIn(0f, 1f)
        if (strength <= 0.001f) continue
        glowPaint.color = logoColors[i].first.copy(alpha = strength).toArgb()
        drawIntoCanvas { it.nativeCanvas.drawPath(trianglePath(i, s, ox, oy).asAndroidPath(), glowPaint) }
    }

    // … and the triangles, back to front, gliding out of the stack into the fan
    for (i in logoColors.indices) {
        val p = if (reduced) 1f else (t - i * SplashTiming.STAGGER) / SplashTiming.GLIDE
        if (p <= 0f) continue
        val eased = if (reduced) 1f else Easing.spring(p)
        val dx = -i * 62f * s * (1f - eased)
        val sc = 0.92f + 0.08f * eased
        val alpha = if (reduced) 1f else Easing.out(p / 0.7f)
        val path = trianglePath(i, s, ox, oy)
        val left = ox + (190f + i * 62f - 150f) * s
        val pivot = Offset(left + 210f * s, oy + (512f - 222f) * s)
        val top = oy + 40f * s
        val bottom = oy + 540f * s
        withTransform({
            translate(left = dx, top = 0f)
            scale(scaleX = sc, scaleY = sc, pivot = pivot)
        }) {
            // drop shadow (as in the logo: 20 units down, 20 units soft, 40 % black)
            glowPaint.color = Color.Black.copy(alpha = 0.4f * alpha).toArgb()
            drawIntoCanvas { canvas ->
                canvas.nativeCanvas.save()
                canvas.nativeCanvas.translate(0f, 20f * s)
                canvas.nativeCanvas.drawPath(path.asAndroidPath(), glowPaint)
                canvas.nativeCanvas.restore()
            }
            val (c0, c1) = logoColors[i]
            drawPath(path, Brush.verticalGradient(listOf(c0, c1), startY = top, endY = bottom), alpha = alpha)
            drawPath(
                path,
                Brush.verticalGradient(
                    0f to Color.White.copy(alpha = 0.5f),
                    0.45f to Color.White.copy(alpha = 0.06f),
                    1f to Color.White.copy(alpha = 0f),
                    startY = top,
                    endY = bottom,
                ),
                alpha = alpha,
            )
        }
    }

    // 3 · one diagonal light sweep across the whole logo once the white one has landed
    val q = (t - SplashTiming.SWEEP_START) / SplashTiming.SWEEP
    if (!reduced && q > 0f && q < 1f) {
        val union = Path().apply { for (i in logoColors.indices) addPath(trianglePath(i, s, ox, oy)) }
        val band = 190f * s
        val from = ox + 20f * s - band
        val to = ox + 720f * s + band
        val x = from + Easing.inOut(q) * (to - from)
        val y = oy + 290f * s
        clipPath(union) {
            rotate(degrees = 20f, pivot = Offset(x, y)) {
                drawRect(
                    brush = Brush.horizontalGradient(
                        0f to Color.White.copy(alpha = 0f),
                        0.5f to Color.White.copy(alpha = 0.34f),
                        1f to Color.White.copy(alpha = 0f),
                        startX = x - band / 2f,
                        endX = x + band / 2f,
                    ),
                    topLeft = Offset(x - band / 2f, y - 500f * s),
                    size = Size(band, 1000f * s),
                    alpha = sin(PI.toFloat() * q) * 0.9f + 0.1f,
                )
            }
        }
    }

    drawIntoCanvas { it.restore() }
}
