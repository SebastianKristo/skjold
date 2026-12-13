package no.kristo.finanshub.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import no.kristo.finanshub.ui.designsystem.DsMotion

/**
 * Felles trykkrespons (docs/bevegelse.md): flata krymper til [DsMotion.SCALE_PRESS] (store kort: [DsMotion.SCALE_PRESS_CARD])
 * og blir litt svakere med en gang fingeren treffer (ned på [DsMotion.PRESS]), og fjærer tilbake med tokenfjæra når den slippes.
 * Samme følelse som KortTrykkStil på iOS og :active på web. «Fjern animasjoner»: ingen skala, bare opasitet.
 * skala = false: bare opasitet, for flater der bakgrunnen ligger før trykket i kjeden (da ville bare innholdet krympe).
 * Verdiene leses i graphicsLayer, så bare tegningen gjøres på nytt, ikke komposisjonen.
 */
@Composable
internal fun Modifier.trykkSkala(src: InteractionSource, kort: Boolean = false, alpha: Float = .85f, skala: Boolean = true): Modifier {
    val pressed by src.collectIsPressedAsState()
    val reduce = reduceMotion45()
    val mal = if (pressed && !reduce && skala) (if (kort) DsMotion.SCALE_PRESS_CARD else DsMotion.SCALE_PRESS) else 1f
    val sc by animateFloatAsState(mal, if (pressed) tween(DsMotion.PRESS, easing = DsMotion.EnterEasing) else DsMotion.spring(), label = "trykk")
    val a by animateFloatAsState(if (pressed) alpha else 1f, tween(if (pressed) DsMotion.PRESS else DsMotion.FAST), label = "trykkA")
    return this.graphicsLayer { scaleX = sc; scaleY = sc; this.alpha = a }
}
