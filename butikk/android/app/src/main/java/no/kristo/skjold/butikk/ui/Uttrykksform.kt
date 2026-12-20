package no.kristo.skjold.butikk.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.unit.dp
import kotlin.math.*

@Composable
internal fun Oppdateringsmerke(ferdig: Boolean, modifier: Modifier) {
    Canvas(modifier.aspectRatio(1f)) {
        val r = size.minDimension / 2
        val blekk = Color(0xFF39260E)
        val blomst = Path()
        for (i in 0..240) {
            val a = 2 * PI * i / 240
            val d = r * (.81f + .075f * cos(12 * a).toFloat())
            val p = center + Offset(cos(a).toFloat(), sin(a).toFloat()) * d
            if (i == 0) blomst.moveTo(p.x, p.y) else blomst.lineTo(p.x, p.y)
        }
        drawPath(blomst, if (ferdig) Farge.Gronn else Color(0xFFFF996D))
        rotate(-12f) {
            drawRoundRect(blekk, center - Offset(r, r) * .52f, Size(r, r) * 1.04f, CornerRadius(r * .34f))
            fun strek(x: Float, y: Float, dx: Float, dy: Float) {
                drawLine(Farge.Gull, center + Offset(x, y)*r, center + Offset(dx, dy)*r, r*.085f, StrokeCap.Round)
            }
            if (ferdig) {
                strek(-.24f, 0f, -.07f, .17f)
                strek(-.07f, .17f, .26f, -.19f)
            } else {
                strek(0f, -.32f, 0f, .14f)
                strek(-.20f, -.06f, 0f, .14f)
                strek(.20f, -.06f, 0f, .14f)
                strek(-.21f, .32f, .21f, .32f)
            }
        }
        for (k in listOf(-1f, 1f)) {
            val p = center + Offset(.73f, .65f) * (r*k)
            val d = r*.19f
            drawPath(Path().apply {
                moveTo(p.x, p.y-d)
                quadraticTo(p.x,p.y,p.x+d,p.y)
                quadraticTo(p.x,p.y,p.x,p.y+d)
                quadraticTo(p.x,p.y,p.x-d,p.y)
                quadraticTo(p.x,p.y,p.x,p.y-d)
            }, blekk)
        }
    }
}

@Composable
internal fun Bolge() {
    Canvas(Modifier.fillMaxWidth().height(10.dp)) {
        val steg = 12.dp.toPx()
        drawPath(Path().apply {
            moveTo(0f,center.y)
            var x = 0f
            while (x < size.width) {
                quadraticTo(x + steg/2, -center.y, x+steg, center.y)
                quadraticTo(x + steg*1.5f, size.height+center.y, x+2*steg, center.y)
                x += 2*steg
            }
        }, Farge.Gull.copy(alpha=.5f), style = Stroke(2.dp.toPx()))
    }
}
