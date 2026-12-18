package no.kristo.skjold

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo

/**
 * Brettbare telefoner (Jetpack WindowManager): hvor hengselen er, og om telefonen står i bordstilling
 * (halvveis åpen, hengselen vannrett) eller bokstilling (halvveis åpen, hengselen loddrett).
 * Avstandene er i dp fra vinduets øvre venstre hjørne. Appen tegner kant til kant, så de passer med Compose-roten.
 */
data class Fold(
    val tabletop: Boolean = false,
    val book: Boolean = false,
    /** Hengselen deler innholdet (halvveis åpen, eller to skjermer). Da skal ingenting legges over den. */
    val separating: Boolean = false,
    val vertical: Boolean = false,
    val left: Dp = 0.dp,
    val top: Dp = 0.dp,
    val right: Dp = 0.dp,
    val bottom: Dp = 0.dp,
)

private fun Context.activity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}

/** Hengselen akkurat nå. Uten brettbar skjerm (eller før første svar) er alt av. */
@Composable
fun rememberFold(): Fold {
    val activity = LocalContext.current.activity() ?: return Fold()
    val flow = remember(activity) { WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity) }
    val info by flow.collectAsState<WindowLayoutInfo, WindowLayoutInfo?>(null)
    val f = info?.displayFeatures?.filterIsInstance<FoldingFeature>()?.firstOrNull() ?: return Fold()
    val half = f.state == FoldingFeature.State.HALF_OPENED
    val vertical = f.orientation == FoldingFeature.Orientation.VERTICAL
    val b = f.bounds
    return with(LocalDensity.current) {
        Fold(
            tabletop = half && !vertical,
            book = half && vertical,
            separating = f.isSeparating,
            vertical = vertical,
            left = b.left.toDp(),
            top = b.top.toDp(),
            right = b.right.toDp(),
            bottom = b.bottom.toDp(),
        )
    }
}
