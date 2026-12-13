package no.kristo.skjold.nettleser.ui

import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView

/**
 * Felles bevegelse for Skjold-appene (docs/bevegelse.md). Varigheter i millisekunder; ut er ca. 70 % av inn.
 * Bruk disse overalt i stedet for egne tall.
 */
object Bevegelse {
    const val KORT = 120
    const val MIDDELS = 220
    const val LANG = 340
    const val KORT_UT = 90
    const val MIDDELS_UT = 150
    const val LANG_UT = 240

    /** For det som kommer inn (bremser mykt). */
    val Inn = CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)
    /** For det som går ut (akselererer bort). */
    val Ut = CubicBezierEasing(0.4f, 0f, 1f, 1f)

    /** Fjær for det som følger fingeren eller slippes: stivhet 380, demping 34 (nesten ingen overskyting). */
    const val STIVHET = 380f
    const val DEMPING = 0.87f

    const val TRYKK = 0.97f
    const val TRYKK_STOR = 0.985f
    const val SKALA_INN = 0.96f

    fun <T> fjaer(): FiniteAnimationSpec<T> = spring(dampingRatio = DEMPING, stiffness = STIVHET)
    fun <T> inn(ms: Int = MIDDELS, forsinkelse: Int = 0): FiniteAnimationSpec<T> = tween(ms, forsinkelse, Inn)
    fun <T> ut(ms: Int = MIDDELS_UT): FiniteAnimationSpec<T> = tween(ms, easing = Ut)
}

/**
 * «Fjern animasjoner» i Android (tilgjengelighet) setter animasjonsskalaen til 0. Da bytter vi flytt og skala med
 * en kort toning. Compose korter selv ned varighetene etter skalaen.
 */
@Composable
fun roligBevegelse(): Boolean {
    val ctx = LocalContext.current
    return remember(ctx) {
        runCatching { Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }.getOrDefault(false)
    }
}

/**
 * Trykk: flaten krymper med en gang fingeren treffer (0,97, store kort 0,985) og slippes med fjær.
 * Animerer bare i tegnelaget (graphicsLayer), så ingenting komponeres på nytt per bilde.
 */
@Composable
fun Modifier.trykkSkala(kilde: InteractionSource, skala: Float = Bevegelse.TRYKK): Modifier {
    val trykket by kilde.collectIsPressedAsState()
    val rolig = roligBevegelse()
    val spec: AnimationSpec<Float> = if (trykket) tween(80, easing = Bevegelse.Inn) else Bevegelse.fjaer()
    val s by animateFloatAsState(if (trykket && !rolig) skala else 1f, spec, label = "trykk")
    return this.graphicsLayer { scaleX = s; scaleY = s }
}

/** Haptikk: lett ved valg, middels ved start av dra og langt trykk, suksess ved lagret, advarsel ved slett. Strupet. */
class Haptikk(private val view: View) {
    private var sist = 0L
    private fun gi(konstant: Int) {
        val naa = SystemClock.uptimeMillis()
        if (naa - sist < 60) return
        sist = naa
        view.performHapticFeedback(konstant)
    }
    fun lett() = gi(HapticFeedbackConstants.CONTEXT_CLICK)
    fun middels() = gi(HapticFeedbackConstants.LONG_PRESS)
    fun suksess() = gi(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.CONTEXT_CLICK)
    fun advarsel() = gi(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS)
}

@Composable
fun rememberHaptikk(): Haptikk {
    val v = LocalView.current
    return remember(v) { Haptikk(v) }
}
