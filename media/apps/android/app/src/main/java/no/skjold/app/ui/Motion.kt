package no.skjold.app.ui

import android.view.HapticFeedbackConstants
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.ui.Alignment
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
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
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
 * Bevegelsene i Skjold Media for Android. Tider, kurve og avstander er hentet fra oppskriftene til transitions.dev
 * (se media/docs/bevegelse.md): trykk 80 ms ned og 150 ms opp, faner, menyer og rader 250 ms inn og 150 ms ut,
 * sidebytte 250 ms med 8 dp forflytning, ark 400 ms inn og 250 ms ut. Én bremsende kurve for alt, ingen sprett,
 * bare alfa, skala og forflytning (graphicsLayer), aldri ved en dataoppdatering.
 * Er animasjoner slått av på enheten, faller alt tilbake til ingen bevegelse eller en kort toning.
 */
object Motion {
    /** Farge, fokus og av/på. */
    const val MICRO = 120
    /** Faner, menyer, rader og dialoger. */
    const val MEDIUM = 250
    const val MEDIUM_EXIT = 150
    /** Ark og paneler som glir inn fra en kant. */
    const val ENTER = 400
    const val EXIT = 250
    /** Bytte mellom sider: toning og 8 dp forflytning på samme klokke. */
    const val PAGE = 250
    /** Sidebytte: den gamle siden tones mot bakgrunnen først, så tones den nye fram. Til sammen litt over [PAGE]. */
    const val PAGE_OUT = 90
    const val PAGE_IN = 210
    const val PAGE_DISTANCE_DP = 8
    /** Ikon som bytter tilstand (spill/pause, favoritt, sett): det nye kommer inn, det gamle går raskere ut. */
    const val ICON = 180
    const val ICON_EXIT = 90
    const val ICON_FROM = 0.86f
    /** Valgt fane: farge og fyll flytter seg på denne tiden. */
    const val TAB = 220
    /** Trykk: raskt ned, litt roligere opp. */
    const val PRESS_DOWN = 80
    const val PRESS_UP = 150
    /** Kort som kommer inn første gang: løftes så mange dp. */
    const val ROW_DISTANCE_DP = 4
    /** Kort som bygges ett per bilde når en side kommer inn. */
    const val STAGED_MAX = 12

    /** Trykkskala: knapper og små flater, og store kort. */
    const val PRESS = 0.97f
    const val PRESS_LARGE = 0.985f

    /** Forskjøvet første visning: høyst så mange kort, med så langt mellomrom. */
    const val STAGGER_MAX = 8
    const val STAGGER_STEP_MS = 25L

    /** Bremsende kurve for alt som beveger seg (transitions.dev: cubic-bezier(.22,1,.36,1)). */
    val EaseOut = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

    /** Akselererende kurve for det som forsvinner (cubic-bezier(.4,0,1,1)). */
    val EaseIn = CubicBezierEasing(0.4f, 0f, 1f, 1f)

    /** Trykk, av/på og fokus: legger seg raskt, uten synlig sprett. */
    fun <T> spring(): SpringSpec<T> = baseSpring(dampingRatio = 0.85f, stiffness = 400f)

    /** Noe som følger fingeren og slippes (ark som dras ned): fjær tilbake uten sprett. */
    fun <T> settle(): SpringSpec<T> = baseSpring(dampingRatio = 0.9f, stiffness = 380f)

    fun <T> enter(delayMillis: Int = 0): TweenSpec<T> = tween(ENTER, delayMillis, EaseOut)
    fun <T> exit(): TweenSpec<T> = tween(EXIT, easing = EaseOut)
    fun <T> micro(): TweenSpec<T> = tween(MICRO, easing = EaseOut)
    /** Menyer, rader og kontroller som kommer inn og går ut. */
    fun <T> medium(): TweenSpec<T> = tween(MEDIUM, easing = EaseOut)
    fun <T> mediumExit(): TweenSpec<T> = tween(MEDIUM_EXIT, easing = EaseOut)
    fun <T> tab(): TweenSpec<T> = tween(TAB, easing = EaseOut)
}

/**
 * Ikon som bytter tilstand på stedet (spill/pause, favoritt, sett, vurdert): det gamle toner ut, det nye toner og
 * vokser inn fra 0,86. Plassen endres ikke. Er animasjoner slått av, byttes ikonet uten bevegelse.
 */
@Composable
fun <T> IkonBytte(tilstand: T, modifier: Modifier = Modifier, innhold: @Composable (T) -> Unit) {
    val reduced = rememberReducedMotion()
    AnimatedContent(
        tilstand,
        modifier,
        transitionSpec = {
            if (reduced) EnterTransition.None togetherWith ExitTransition.None
            else {
                val inn = fadeIn(tween(Motion.ICON, easing = Motion.EaseOut)) +
                    scaleIn(tween(Motion.ICON, easing = Motion.EaseOut), initialScale = Motion.ICON_FROM)
                (inn togetherWith fadeOut(tween(Motion.ICON_EXIT, easing = Motion.EaseOut))) using SizeTransform(clip = false)
            }
        },
        contentAlignment = Alignment.Center,
        label = "ikonbytte",
    ) { innhold(it) }
}

/** Sann når brukeren har slått av animasjoner på enheten. */
@Composable
fun rememberReducedMotion(): Boolean {
    val context = LocalContext.current
    return remember(context) { context.animationsOff() }
}

/**
 * Om siden er på vei inn i et sidebytte (settes i nav/SkjoldApp.kt). Et vanlig felt, ikke tilstand: det leses bare
 * én gang når en rad bygges ([rememberStagedCount]), og skal ikke bygge noe om når sidebyttet er ferdig.
 */
class PageEntering { var value: Boolean = false }

val LocalPageEntering = staticCompositionLocalOf { PageEntering() }

/**
 * Hvor mange av [total] kort en rad skal bygge nå. Bygges raden mens siden er på vei inn, starter den med ett kort
 * og legger til ett per bilde: på en Galaxy Z Fold7 tok det 15–24 ms å bygge 19–20 kort i ett bilde, omtrent 1 ms per
 * kort. Siden er usynlig de første [Motion.PAGE_OUT] ms av byttet, så kortene er på plass før den tones fram.
 * Rader som rulles inn senere, eller som har en lagret rulleposisjon ([atStart] usann), bygger alt med en gang.
 */
@Composable
fun rememberStagedCount(total: Int, atStart: Boolean): Int {
    val entering = LocalPageEntering.current
    val staged = remember { entering.value && atStart && total > 1 }
    if (!staged) return total
    var count by remember { mutableStateOf(1) }
    LaunchedEffect(Unit) {
        // Flere enn en rad viser sjelden; resten bygges av listen selv når de rulles inn.
        while (count < minOf(total, Motion.STAGED_MAX)) {
            withFrameNanos { }
            count++
        }
        count = Int.MAX_VALUE
    }
    return minOf(count, total)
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
 * Inngang for kort: toner inn og løftes 4 dp, [index] × 25 ms etter at listen vises. Bare de første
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
            progress.animateTo(1f, if (reduced) Motion.micro() else tween(Motion.MEDIUM, easing = Motion.EaseOut))
        }
    }
    return graphicsLayer {
        val p = progress.value
        alpha = p
        if (!reduced) translationY = (1f - p) * Motion.ROW_DISTANCE_DP.dp.toPx()
    }
}

/** Trykkrespons: krymper til [pressedScale] mens den holdes inne, fjærer tilbake når den slippes. */
@Composable
fun Modifier.pressScale(interactionSource: InteractionSource, pressedScale: Float = Motion.PRESS, haptikk: Boolean = true): Modifier {
    val pressed by interactionSource.collectIsPressedAsState()
    val reduced = rememberReducedMotion()
    // Lett dunk når fingeren treffer (følger systemets innstilling for berøringsvibrasjon)
    val view = LocalView.current
    LaunchedEffect(pressed) { if (pressed && haptikk) view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) }
    // Ned med en gang (kort tween, starter samme frame), opp igjen litt roligere, uten sprett.
    val scale by animateFloatAsState(
        if (pressed && !reduced) pressedScale else 1f,
        tween(if (pressed) Motion.PRESS_DOWN else Motion.PRESS_UP, easing = Motion.EaseOut),
        label = "press",
    )
    return graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/**
 * Som `clickable`, men med samme trykkfølelse som resten av Skjold: krymper mens den holdes (0,97; store rader
 * og kort 0,985), fjærer tilbake, ripple og et lett dunk. Brukes i stedet for `clickable(onClick = …)`.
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
    val skala = if (bredde > 260 * dp) Motion.PRESS_LARGE else Motion.PRESS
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
