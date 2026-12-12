package no.skjold.app.ui

import android.view.HapticFeedbackConstants
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.TweenSpec
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
 * Skjolds bevegelsesspråk (likt på alle klienter): mikrointeraksjoner 120–200 ms, innganger og overganger
 * 250–400 ms, fjærer uten synlig sprett, bare alfa/skala/forflytning (graphicsLayer), aldri ved en dataoppdatering.
 * Er animasjoner slått av på enheten, faller alt tilbake til ingen bevegelse eller en kort toning.
 */
object Motion {
    const val MICRO = 160
    const val ENTER = 320
    const val EXIT = 200

    /** Forskjøvet første visning: høyst så mange kort, med så langt mellomrom. */
    const val STAGGER_MAX = 8
    const val STAGGER_STEP_MS = 35L

    /** Bremsende kurve for det som kommer inn. */
    val EaseOut = CubicBezierEasing(0.2f, 0f, 0f, 1f)

    /** Akselererende kurve for det som forsvinner. */
    val EaseIn = CubicBezierEasing(0.3f, 0f, 1f, 1f)

    /** Trykk, av/på og fokus: legger seg raskt, uten synlig sprett. */
    fun <T> spring(): SpringSpec<T> = baseSpring(dampingRatio = 0.85f, stiffness = 400f)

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
 * Inngang for kort: toner inn og løftes 12 dp, [index] × 35 ms etter at listen vises. Bare de første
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
        if (!reduced) translationY = (1f - p) * 12.dp.toPx()
    }
}

/** Trykkrespons: krymper til [pressedScale] mens den holdes inne, fjærer tilbake når den slippes. */
@Composable
fun Modifier.pressScale(interactionSource: InteractionSource, pressedScale: Float = 0.97f, haptikk: Boolean = true): Modifier {
    val pressed by interactionSource.collectIsPressedAsState()
    val reduced = rememberReducedMotion()
    // Lett dunk når fingeren treffer (følger systemets innstilling for berøringsvibrasjon)
    val view = LocalView.current
    LaunchedEffect(pressed) { if (pressed && haptikk) view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) }
    val scale by animateFloatAsState(if (pressed && !reduced) pressedScale else 1f, Motion.spring(), label = "press")
    return graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/**
 * Som `clickable`, men med samme trykkfølelse som resten av Skjold: krymper mens den holdes (store rader mindre enn
 * små knapper), fjærer tilbake, ripple og et lett dunk. Brukes i stedet for `clickable(onClick = …)`.
 */
@Composable
fun Modifier.trykkbar(
    enabled: Boolean = true,
    onClickLabel: String? = null,
    role: Role? = null,
    onClick: () -> Unit,
): Modifier {
    val interaction = remember { MutableInteractionSource() }
    var bredde by remember { mutableStateOf(0) }
    val view = LocalView.current
    val dp = view.resources.displayMetrics.density
    val skala = when {
        bredde > 260 * dp -> 0.985f
        bredde > 120 * dp -> 0.965f
        else -> 0.92f
    }
    return this
        .onSizeChanged { bredde = it.width }
        .pressScale(interaction, skala, haptikk = enabled)
        .clickable(interactionSource = interaction, indication = LocalIndication.current, enabled = enabled, onClickLabel = onClickLabel, role = role, onClick = onClick)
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
