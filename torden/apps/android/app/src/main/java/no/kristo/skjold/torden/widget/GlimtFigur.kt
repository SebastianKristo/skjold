package no.kristo.skjold.torden.widget

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/* ---------------- Skjold Torden: Glimt-figurene i widgeten ----------------
   En enkel, stillestående utgave av figurene i «Glimt · ukas vær» i iOS-appen: Sky (hvit sky), Ugle (brun ugle),
   Spire (grønn spire), Glimt (krem fjes med gnist), Dråpe (blå dråpe) og Stjerne (oransje stjerne). Samme farger,
   tegnet på nytt i kode. */

object GlimtFigur {
    val alle = listOf("sky" to "Sky · den rolige", "ugle" to "Ugle · tallknuseren", "spire" to "Spire · ut og lek",
        "glimt" to "Glimt", "drape" to "Dråpe", "stjerne" to "Stjerne")

    fun navn(id: String): String = when (id) {
        "ugle" -> "Ugle"; "spire" -> "Spire"; "glimt" -> "Glimt"; "drape" -> "Dråpe"; "stjerne" -> "Stjerne"; else -> "Sky"
    }

    private fun c(v: Long, a: Float = 1f) = Color(0xFF000000 or v).copy(alpha = a)

    fun tegn(d: DrawScope, id: String, h: Humor) = with(d) {
        val s = size.minDimension
        when (id) {
            "ugle" -> {
                val br = c(0x8a5a3b); val bl = c(0xb07a52)
                val o = Path().apply { moveTo(s * 0.2f, s * 0.3f); lineTo(s * 0.24f, s * 0.1f); lineTo(s * 0.38f, s * 0.24f); close()
                    moveTo(s * 0.8f, s * 0.3f); lineTo(s * 0.76f, s * 0.1f); lineTo(s * 0.62f, s * 0.24f); close() }
                drawPath(o, br)
                drawOval(Brush.verticalGradient(listOf(bl, br)), Offset(s * 0.14f, s * 0.18f), Size(s * 0.72f, s * 0.78f))
                drawOval(c(0xf3e3c8), Offset(s * 0.3f, s * 0.52f), Size(s * 0.4f, s * 0.38f))
                for (x in listOf(0.36f, 0.64f)) {
                    drawCircle(c(0xf2c14e), s * 0.13f, Offset(s * x, s * 0.4f))
                    drawCircle(Color.White, s * 0.1f, Offset(s * x, s * 0.4f))
                }
                oyne(this, s, 0.4f, 0.28f, c(0x3a2616), h, 0.06f)
                val nebb = Path().apply { moveTo(s * 0.46f, s * 0.48f); lineTo(s * 0.54f, s * 0.48f); lineTo(s * 0.5f, s * 0.56f); close() }
                drawPath(nebb, c(0xf2a93b))
            }
            "spire" -> {
                drawRoundRect(c(0x3f8a4f), Offset(s * 0.46f, s * 0.12f), Size(s * 0.08f, s * 0.24f))
                drawOval(c(0x6fc28f), Offset(s * 0.54f, s * 0.08f), Size(s * 0.24f, s * 0.14f))
                drawOval(c(0x4fa86a), Offset(s * 0.24f, s * 0.12f), Size(s * 0.2f, s * 0.12f))
                drawOval(Brush.verticalGradient(listOf(c(0x8fd8a0), c(0x4fa86a))), Offset(s * 0.12f, s * 0.3f), Size(s * 0.76f, s * 0.64f))
                fjes(this, s, 0.56f, c(0x1f4a2a), h)
            }
            "glimt" -> {
                val ring = Brush.sweepGradient(listOf(c(0xff7a52), c(0xffd36a), c(0x7fd18f), c(0x6fb2ff), c(0xb48cff), c(0xff7a52)), Offset(s / 2, s * 0.56f))
                drawCircle(ring, s * 0.4f, Offset(s / 2, s * 0.56f))
                drawCircle(c(0xfff3dc), s * 0.34f, Offset(s / 2, s * 0.56f))
                gnist(this, Offset(s * 0.5f, s * 0.08f), s * 0.1f, c(0xff7a52))
                fjes(this, s, 0.56f, c(0x3a2e22), h)
            }
            "drape" -> {
                rotate(-45f, Offset(s / 2, s * 0.58f)) {
                    val r = s * 0.36f
                    val p = Path().apply {
                        addArc(Rect(Offset(s / 2, s * 0.58f), r), 90f, 270f)
                        lineTo(s / 2 - r, s * 0.58f - r)
                        close()
                    }
                    drawPath(p, Brush.linearGradient(listOf(c(0x9fd0f2), c(0x4f8fd0)), Offset(0f, 0f), Offset(s, s)))
                }
                fjes(this, s, 0.6f, c(0x1b3c6e), h)
            }
            "stjerne" -> {
                val p = Path()
                for (i in 0 until 10) {
                    val r = if (i % 2 == 0) s * 0.48f else s * 0.22f
                    val v = -PI / 2 + i * PI / 5
                    val x = s / 2 + r * cos(v).toFloat()
                    val y = s * 0.54f + r * sin(v).toFloat()
                    if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
                }
                p.close()
                drawPath(p, Brush.verticalGradient(listOf(c(0xffb38a), c(0xff6a3c))))
                drawCircle(Brush.radialGradient(listOf(Color.White.copy(alpha = 0.45f), Color.Transparent), Offset(s * 0.4f, s * 0.35f), s * 0.3f), s * 0.3f, Offset(s * 0.4f, s * 0.35f))
                gnist(this, Offset(s * 0.86f, s * 0.12f), s * 0.07f, c(0xffd36a))
                fjes(this, s, 0.56f, c(0x6a2414), h)
            }
            else -> {
                // Sky: hvit sky (kapsel og to runde topper).
                val hvit = Color.White
                drawRoundRect(hvit, Offset(s * 0.04f, s * 0.38f), Size(s * 0.92f, s * 0.5f), androidx.compose.ui.geometry.CornerRadius(s * 0.25f))
                drawCircle(hvit, s * 0.21f, Offset(s * 0.35f, s * 0.41f))
                drawCircle(hvit, s * 0.24f, Offset(s * 0.64f, s * 0.34f))
                drawRoundRect(c(0x2b5d8a, 0.12f), Offset(s * 0.1f, s * 0.76f), Size(s * 0.8f, s * 0.08f), androidx.compose.ui.geometry.CornerRadius(s * 0.04f))
                fjes(this, s, 0.6f, c(0x2b4a66), h)
                if (h == Humor.SNAKKER) for (i in 0..2) {
                    drawOval(c(0x7fb2e0, 0.8f - i * 0.2f), Offset(s * (0.3f + i * 0.18f), s * (0.92f + i * 0.02f)), Size(s * 0.05f, s * 0.08f))
                }
            }
        }
        if (h == Humor.SOVER) zz(this, s)
    }

    private fun gnist(d: DrawScope, c: Offset, r: Float, f: Color) = with(d) {
        val p = Path().apply {
            moveTo(c.x, c.y - r); quadraticTo(c.x, c.y, c.x + r, c.y); quadraticTo(c.x, c.y, c.x, c.y + r)
            quadraticTo(c.x, c.y, c.x - r, c.y); quadraticTo(c.x, c.y, c.x, c.y - r); close()
        }
        drawPath(p, f)
    }

    /** Øyne, kinn og munn. `y` er midten av fjeset (andel av høyden). */
    private fun fjes(d: DrawScope, s: Float, y: Float, blekk: Color, h: Humor) = with(d) {
        oyne(this, s, y - 0.06f, 0.2f, blekk, h, 0.05f)
        val kinn = Color(0xFFF29A8A).copy(alpha = 0.45f)
        drawOval(kinn, Offset(s * 0.24f, s * (y + 0.02f)), Size(s * 0.1f, s * 0.06f))
        drawOval(kinn, Offset(s * 0.66f, s * (y + 0.02f)), Size(s * 0.1f, s * 0.06f))
        when (h) {
            Humor.GLAD -> drawArc(blekk, 20f, 140f, false, Offset(s * 0.42f, s * (y - 0.02f)), Size(s * 0.16f, s * 0.12f),
                style = Stroke(s * 0.03f, cap = StrokeCap.Round))
            Humor.SNAKKER -> drawOval(blekk, Offset(s * 0.46f, s * (y + 0.04f)), Size(s * 0.08f, s * 0.07f))
            Humor.SOVER -> drawLine(blekk, Offset(s * 0.46f, s * (y + 0.07f)), Offset(s * 0.54f, s * (y + 0.07f)), s * 0.025f, StrokeCap.Round)
        }
    }

    private fun oyne(d: DrawScope, s: Float, y: Float, avstand: Float, blekk: Color, h: Humor, r: Float) = with(d) {
        for (px in listOf(0.5f - avstand / 2, 0.5f + avstand / 2)) {
            when (h) {
                Humor.GLAD -> drawArc(blekk, 200f, 140f, false, Offset(s * (px - r), s * (y - r * 0.4f)), Size(s * r * 2, s * r * 1.4f),
                    style = Stroke(s * 0.03f, cap = StrokeCap.Round))
                Humor.SOVER -> drawArc(blekk, 20f, 140f, false, Offset(s * (px - r), s * (y - r)), Size(s * r * 2, s * r * 1.2f),
                    style = Stroke(s * 0.025f, cap = StrokeCap.Round))
                Humor.SNAKKER -> {
                    drawOval(blekk, Offset(s * (px - r * 0.7f), s * (y - r)), Size(s * r * 1.4f, s * r * 2f))
                    drawCircle(Color.White, s * r * 0.3f, Offset(s * (px + r * 0.15f), s * (y - r * 0.4f)))
                }
            }
        }
    }

    private fun zz(d: DrawScope, s: Float) = with(d) {
        val f = Color(0xFF2B5D8A)
        for ((i, z) in listOf(0.1f to 0.09f, 0.0f to 0.06f).withIndex()) {
            val x = s * (0.78f + i * 0.1f)
            val y = s * (0.12f + z.first)
            val w = s * z.second
            val p = Path().apply { moveTo(x, y); lineTo(x + w, y); lineTo(x, y + w); lineTo(x + w, y + w) }
            drawPath(p, f, style = Stroke(s * 0.02f, cap = StrokeCap.Round))
        }
    }
}
