package no.kristo.skjold

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Skjold-ringen rundt profilbilder, samme ring som i web-appen (skjold/app/src/ring.ts) og SkjoldRing i iOS-appen.
 * Fem buer på 72° med 7° åpning mellom, første bue sentrert øverst, med klokka.
 * Ringen er `max(2, round(size/18))` tykk. Mellom ring og bilde er det `max(1.5, round(size/28))` luft i [background].
 * Innholdet (bilde eller forbokstav) klippes rundt og fyller midten.
 */
@Composable
fun SkjoldRing(
    size: Dp,
    modifier: Modifier = Modifier,
    background: Color = C.bg,
    content: @Composable BoxScope.() -> Unit,
) {
    val px = size.value
    val tykk = max(2f, (px / 18f).roundToInt().toFloat()).dp
    val luft = max(1.5f, (px / 28f).roundToInt().toFloat()).dp
    Box(
        modifier.size(size).drawBehind {
            val t = tykk.toPx()
            val del = 360f / C.ring.size
            val apning = 7f
            C.ring.forEachIndexed { i, farge ->
                // drawArc starter klokka tre. −90° er toppen, og første bue skal stå midt på den.
                drawArc(
                    color = farge,
                    startAngle = -90f - del / 2 + i * del + apning / 2,
                    sweepAngle = del - apning,
                    useCenter = false,
                    topLeft = Offset(t / 2, t / 2),
                    size = Size(this.size.width - t, this.size.height - t),
                    style = Stroke(width = t, cap = StrokeCap.Butt),
                )
            }
        },
        contentAlignment = Alignment.Center,
    ) {
        // Luften mellom ring og bilde, i bakgrunnsfargen.
        Box(
            Modifier.fillMaxSize().padding(tykk).clip(CircleShape).background(background).padding(luft).clip(CircleShape),
            contentAlignment = Alignment.Center,
            content = content,
        )
    }
}
