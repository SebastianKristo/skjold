package no.kristo.skjold.butikk.ui

import android.animation.ValueAnimator
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.butikk.kjerne.Oppstartsbilde
import no.kristo.skjold.butikk.ui.studio.Manrope
import no.kristo.skjold.butikk.ui.studio.StudioFarge
import no.kristo.skjold.butikk.ui.studio.torgetMerke

/**
 * Oppstartsanimasjonen for Torget, bilde for bilde etter Skjold-OS/Studio/Oppstart.html. Regningen ligger i
 * kjerne/Oppstart.kt (testet mot fasitens formler): 1350 ms, eller en toning på 180 ms når animasjoner er slått av.
 */
@Composable
internal fun SkjoldLaunch(name: String, accent: Color, logo: @Composable (Oppstartsbilde) -> Unit) {
    val dark = isSystemInDarkTheme()
    val reduced = remember { !ValueAnimator.areAnimatorsEnabled() }
    val duration = if (reduced) Oppstartsbilde.ROLIG_MS else Oppstartsbilde.VARIGHET_MS
    var ms by remember { mutableFloatStateOf(0f) }
    LaunchedEffect(Unit) {
        val start = withFrameNanos { it }
        while (ms < duration) ms = withFrameNanos { (it - start) / 1_000_000f }
    }
    if (ms >= duration) return
    val frame = Oppstartsbilde(ms, reduced)
    // .glow i fasiten: farget skive på 380 px med myk maske, 18 % i mørk og 12 % i lys modus.
    val glow = remember(accent, dark) {
        val styrke = if (dark) .18f else .12f
        Brush.radialGradient(0f to accent.copy(alpha = styrke), .37f to accent.copy(alpha = styrke * .504f), 1f to accent.copy(alpha = 0f))
    }
    Box(
        Modifier.fillMaxSize().graphicsLayer { alpha = 1 - frame.toning }
            .background(if (dark) Color(0xff0c0c0e) else Color.White)
            .clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.requiredSize(380.dp).background(glow))
        Box(Modifier.graphicsLayer { scaleX = frame.skala; scaleY = frame.skala }) { logo(frame) }
        Row(Modifier.offset(y = 91.dp).graphicsLayer { alpha = frame.navn; translationY = 9.dp.toPx() * (1 - frame.navn) }) {
            Text("SKJOLD ", color = if (dark) Color.White else Color(0xff151519), fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 16.sp, letterSpacing = 3.sp)
            Text(name.uppercase(), color = accent, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 16.sp, letterSpacing = 3.sp)
        }
    }
}

private var played = false

/** Vises én gang per kaldstart, over resten av appen. */
@Composable
internal fun ShopStart() {
    val cold = remember { !played }
    LaunchedEffect(Unit) { played = true }
    if (!cold) return
    SkjoldLaunch("Torget", StudioFarge.Aksent) { f ->
        Canvas(Modifier.size(136.dp)) {
            torgetMerke(r = { lag -> f.lag(Oppstartsbilde.torgetStart(lag)) })
        }
    }
}
