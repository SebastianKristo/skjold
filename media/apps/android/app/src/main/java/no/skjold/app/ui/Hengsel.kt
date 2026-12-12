package no.skjold.app.ui

import androidx.compose.material3.adaptive.currentWindowAdaptiveInfo
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Hengselen på brettbare telefoner (material3-adaptive, bygger på Jetpack WindowManager).
 * [finnes]: enheten har en hengsel i vinduet (brettet ut, flat eller halvveis åpen).
 * [bordstilling]: halvveis åpen med vannrett hengsel, som en liten bærbar på bordet.
 * [topp] og [bunn] er hengselens øvre og nedre kant i dp fra toppen av vinduet (appen tegner kant til kant).
 */
data class Hengsel(val finnes: Boolean = false, val bordstilling: Boolean = false, val topp: Dp = 0.dp, val bunn: Dp = 0.dp)

@Composable
fun rememberHengsel(): Hengsel {
    val stilling = currentWindowAdaptiveInfo().windowPosture
    val h = stilling.hingeList.firstOrNull() ?: return Hengsel()
    return with(LocalDensity.current) {
        Hengsel(finnes = true, bordstilling = stilling.isTabletop, topp = h.bounds.top.toDp(), bunn = h.bounds.bottom.toDp())
    }
}
