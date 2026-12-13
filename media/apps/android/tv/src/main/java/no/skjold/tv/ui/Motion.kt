package no.skjold.tv.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.TweenSpec
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import no.skjold.core.ui.animationsOff
import androidx.compose.animation.core.spring as baseSpring

/**
 * Skjolds bevegelsesspråk (likt i alle Skjold-appene, se media/docs/bevegelse.md): kort 120 ms (trykk, fokus, farge),
 * middels 220 ms (menyer, faner), lang 340 ms (ark, sider); ut ≈ 70 % av inn. Fjærer uten synlig sprett, bare
 * alfa/skala/forflytning (graphicsLayer), aldri ved en dataoppdatering.
 * Er animasjoner slått av på enheten, faller alt tilbake til ingen bevegelse eller en kort toning.
 */
object Motion {
    const val MICRO = 120
    const val MEDIUM = 220
    const val MEDIUM_EXIT = 150
    const val ENTER = 340
    const val EXIT = 240

    /** Trykkskala: knapper og små flater, og store kort. */
    const val PRESS = 0.97f
    const val PRESS_LARGE = 0.985f

    /** Forskjøvet første visning: høyst så mange kort, med så langt mellomrom. */
    const val STAGGER_MAX = 8
    const val STAGGER_STEP_MS = 25L

    /** Bremsende kurve for det som kommer inn (samme som web: cubic-bezier(.2,.8,.2,1)). */
    val EaseOut = CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)

    /** Akselererende kurve for det som forsvinner (cubic-bezier(.4,0,1,1)). */
    val EaseIn = CubicBezierEasing(0.4f, 0f, 1f, 1f)

    /** Trykk, av/på og fokus: legger seg raskt, uten synlig sprett. */
    fun <T> spring(): SpringSpec<T> = baseSpring(dampingRatio = 0.85f, stiffness = 400f)

    /** Noe som følger fingeren og slippes (ark som dras ned): fjær tilbake uten sprett. */
    fun <T> settle(): SpringSpec<T> = baseSpring(dampingRatio = 0.9f, stiffness = 380f)

    fun <T> enter(delayMillis: Int = 0): TweenSpec<T> = tween(ENTER, delayMillis, EaseOut)
    fun <T> exit(): TweenSpec<T> = tween(EXIT, easing = EaseIn)
    fun <T> micro(): TweenSpec<T> = tween(MICRO, easing = EaseOut)
}

/** Sann når brukeren har slått av animasjoner på enheten. */
@Composable
fun rememberReducedMotion(): Boolean {
    val context = LocalContext.current
    return remember(context) { context.animationsOff() }
}

/**
 * «Vis inngangen én gang» for en liste/skjerm: sann bare første gang den tegnes, usann etter en oppdatering,
 * når man ruller tilbake eller kommer tilbake til skjermen (lagres med navigasjonsoppføringen).
 */
@Composable
fun rememberFirstAppearance(): Boolean {
    var seen by rememberSaveable { mutableStateOf(false) }
    var playing by remember { mutableStateOf(!seen) }
    LaunchedEffect(Unit) {
        seen = true
        // Etter inngangsvinduet vises kort som rulles inn senere med en gang (ingen ny animasjon).
        delay(Motion.STAGGER_MAX * Motion.STAGGER_STEP_MS + Motion.ENTER)
        playing = false
    }
    return playing
}

/**
 * Inngang for kort: toner inn og løftes 8 dp, [index] × 25 ms etter at listen vises. Bare de første
 * [Motion.STAGGER_MAX] kortene og bare når [play] (se [rememberFirstAppearance]); alt annet vises med en gang.
 */
@Composable
fun Modifier.staggeredEntrance(index: Int, play: Boolean): Modifier {
    // Avgjøres én gang per kort (som før). Skal kortet ikke animeres, lages verken Animatable, effekt eller lag:
    // de fleste kort (alt etter de første, og alt etter første visning) koster da ingenting ekstra.
    val animate = remember { play && index < Motion.STAGGER_MAX }
    if (!animate) return this
    val reduced = rememberReducedMotion()
    val progress = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        if (progress.value < 1f) {
            if (!reduced) delay(index * Motion.STAGGER_STEP_MS)
            progress.animateTo(1f, if (reduced) Motion.micro() else Motion.enter())
        }
    }
    return graphicsLayer {
        val p = progress.value
        alpha = p
        if (!reduced) translationY = (1f - p) * 8.dp.toPx()
    }
}

/**
 * Fokusløft for kort: skalerer til [focusedScale] med en myk fjær (i stedet for tv-material sin faste tween).
 * Fokus må alltid synes, så med animasjoner av hopper kortet rett til full størrelse. Legg `zIndex` på det
 * ytterste elementet i listen, så det løftede kortet tegnes over naboene.
 */
@Composable
fun Modifier.focusLift(focused: Boolean, focusedScale: Float = 1.06f): Modifier {
    val reduced = rememberReducedMotion()
    val scale by animateFloatAsState(
        targetValue = if (focused) focusedScale else 1f,
        animationSpec = if (reduced) snap() else Motion.spring(),
        label = "focus-lift",
    )
    return graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/** Skjermen toner inn og løftes 16 dp første gang den vises (ikke når man kommer tilbake fra avspilleren). */
@Composable
fun Modifier.entranceOnce(): Modifier {
    var seen by rememberSaveable { mutableStateOf(false) }
    val reduced = rememberReducedMotion()
    val progress = remember { Animatable(if (seen) 1f else 0f) }
    LaunchedEffect(Unit) {
        seen = true
        if (progress.value < 1f) progress.animateTo(1f, if (reduced) Motion.micro() else Motion.enter())
    }
    return graphicsLayer {
        val p = progress.value
        alpha = p
        if (!reduced) translationY = (1f - p) * 16.dp.toPx()
    }
}

/** Diskret lysstreif over en plassholder mens bildet lastes (av når animasjoner er slått av). */
@Composable
fun Modifier.shimmer(active: Boolean): Modifier {
    if (!active || rememberReducedMotion()) return this
    val transition = rememberInfiniteTransition(label = "shimmer")
    val sweep by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1400, easing = LinearEasing)),
        label = "shimmer-sweep",
    )
    return drawBehind {
        val band = size.width * 0.8f
        val x = -band + (size.width + 2 * band) * sweep
        drawRect(
            Brush.linearGradient(
                0f to Color.Transparent,
                0.5f to Color.White.copy(alpha = 0.06f),
                1f to Color.Transparent,
                start = Offset(x, 0f),
                end = Offset(x + band, size.height),
            ),
        )
    }
}
