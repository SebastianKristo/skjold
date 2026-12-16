package no.kristo.skjold.torden.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/* ---------------- Skjold Torden: værsymbolene og de små ikonene ----------------
   Tegnet i kode, våre egne (ingen symboler fra andre værtjenester). Sol, måne, sky, regn, yr, sludd, snø, torden og tåke
   settes sammen ut fra værkoden (WMO), som iconOf i torden/src/vaerappen.js. */

private val solGul = Color(0xFFFFC93C)
private val solKjerne = Color(0xFFFFE07A)
private val skyLys = Color(0xFFF4F7FB)
private val skyGra = Color(0xFFB9C3D0)
private val skyMork = Color(0xFF8F9AA8)
private val maaneFarge = Color(0xFFE6E9F5)

/** Hva et symbol består av. */
private data class Deler(
    val sol: Boolean = false, val sky: Int = 0, val regn: Int = 0, val yr: Boolean = false, val sno: Int = 0,
    val torden: Boolean = false, val taake: Boolean = false, val mork: Boolean = false,
)

private fun deler(code: Int): Deler = when {
    code == 0 -> Deler(sol = true)
    code == 1 -> Deler(sol = true, sky = 1)
    code == 2 -> Deler(sol = true, sky = 2)
    code == 3 -> Deler(sky = 3)
    code == 45 || code == 48 -> Deler(sky = 3, taake = true)
    code in 51..55 -> Deler(sky = 3, yr = true)
    code == 56 || code == 57 || code == 66 || code == 67 -> Deler(sky = 3, regn = 1, sno = 1, mork = true)
    code == 61 -> Deler(sky = 3, regn = 1)
    code == 63 -> Deler(sky = 3, regn = 2, mork = true)
    code == 65 -> Deler(sky = 3, regn = 3, mork = true)
    code in 71..77 -> Deler(sky = 3, sno = if (code == 75) 3 else 2)
    code == 80 -> Deler(sol = true, sky = 2, regn = 1)
    code == 81 -> Deler(sol = true, sky = 2, regn = 2)
    code == 82 -> Deler(sky = 3, regn = 3, mork = true)
    code == 85 -> Deler(sol = true, sky = 2, sno = 2)
    code == 86 -> Deler(sky = 3, sno = 3)
    code >= 95 -> Deler(sky = 3, regn = 2, torden = true, mork = true)
    else -> Deler(sky = 3)
}

/** Værsymbolet for en WMO-kode. `dag = false` gir månen i stedet for sola. */
@Composable
fun VaerIkon(code: Int, dag: Boolean, storrelse: Dp = 28.dp, modifier: Modifier = Modifier) {
    Canvas(modifier.size(storrelse).semantics { contentDescription = F.beskrivelse(code) }) { tegnVaer(code, dag) }
}

/** Tegner værsymbolet i hele flaten (også brukt til bildene i widgetene). */
fun DrawScope.tegnVaer(code: Int, dag: Boolean) {
    val d = deler(code)
    run {
        val s = size.minDimension
        val harSky = d.sky > 0
        if (d.sol) {
            if (harSky) {
                if (dag) tegnSol(Offset(s * 0.36f, s * 0.34f), s * 0.17f) else tegnMaane(Offset(s * 0.36f, s * 0.32f), s * 0.17f)
            } else {
                if (dag) tegnSol(Offset(s * 0.5f, s * 0.5f), s * 0.22f) else tegnMaane(Offset(s * 0.5f, s * 0.48f), s * 0.25f)
            }
        }
        if (harSky) {
            val nedover = d.regn > 0 || d.sno > 0 || d.yr || d.torden
            val y = if (nedover) s * 0.42f else s * 0.56f
            val farge = when {
                d.mork -> Brush.verticalGradient(listOf(skyGra, skyMork), startY = y - s * 0.3f, endY = y + s * 0.2f)
                d.sky >= 3 -> Brush.verticalGradient(listOf(skyLys, skyGra), startY = y - s * 0.3f, endY = y + s * 0.2f)
                else -> Brush.verticalGradient(listOf(Color.White, skyLys), startY = y - s * 0.3f, endY = y + s * 0.2f)
            }
            val bredde = if (d.sky == 1) 0.62f else 0.8f
            val x = if (d.sky == 1) s * 0.6f else s * 0.52f
            tegnSky(Offset(x, y), s * bredde, farge)
        }
        val bunn = s * 0.62f
        if (d.regn > 0) {
            val antall = d.regn + 1
            for (i in 0 until antall) {
                val x = s * (0.32f + 0.36f * i / maxOf(1, antall - 1).toFloat())
                drawLine(T.regnBla, Offset(x, bunn), Offset(x - s * 0.06f, bunn + s * 0.22f), strokeWidth = s * 0.065f, cap = StrokeCap.Round)
            }
        }
        if (d.yr) for (i in 0..2) {
            val x = s * (0.32f + 0.18f * i)
            drawCircle(T.regnBla, s * 0.04f, Offset(x, bunn + s * 0.1f + (i % 2) * s * 0.08f))
        }
        if (d.sno > 0) {
            val antall = d.sno + 1
            for (i in 0 until antall) {
                val x = s * (0.3f + 0.4f * i / maxOf(1, antall - 1).toFloat()) + (if (d.regn > 0) s * 0.08f else 0f)
                tegnFnugg(Offset(x, bunn + s * 0.12f + (i % 2) * s * 0.1f), s * 0.07f)
            }
        }
        if (d.torden) {
            val p = Path().apply {
                moveTo(s * 0.56f, s * 0.56f); lineTo(s * 0.42f, s * 0.78f); lineTo(s * 0.52f, s * 0.78f)
                lineTo(s * 0.44f, s * 0.98f); lineTo(s * 0.66f, s * 0.7f); lineTo(s * 0.55f, s * 0.7f); lineTo(s * 0.62f, s * 0.56f); close()
            }
            drawPath(p, solGul)
        }
        if (d.taake) for (i in 0..2) {
            val y = s * (0.7f + 0.11f * i)
            drawLine(skyLys.copy(alpha = 0.85f), Offset(s * (0.16f + 0.06f * (i % 2)), y), Offset(s * (0.84f - 0.06f * (i % 2)), y),
                strokeWidth = s * 0.06f, cap = StrokeCap.Round)
        }
    }
}

fun DrawScope.tegnSol(c: Offset, r: Float) {
    for (i in 0 until 8) {
        val a = i * PI / 4
        val fra = Offset(c.x + cos(a).toFloat() * r * 1.35f, c.y + sin(a).toFloat() * r * 1.35f)
        val til = Offset(c.x + cos(a).toFloat() * r * 1.75f, c.y + sin(a).toFloat() * r * 1.75f)
        drawLine(solGul, fra, til, strokeWidth = r * 0.28f, cap = StrokeCap.Round)
    }
    drawCircle(Brush.radialGradient(listOf(solKjerne, solGul), center = Offset(c.x - r * 0.3f, c.y - r * 0.3f), radius = r * 1.4f), r, c)
}

fun DrawScope.tegnMaane(c: Offset, r: Float) {
    val p = Path().apply {
        addOval(androidx.compose.ui.geometry.Rect(c, r))
    }
    val skygge = Path().apply { addOval(androidx.compose.ui.geometry.Rect(Offset(c.x + r * 0.55f, c.y - r * 0.35f), r * 0.95f)) }
    val sigd = Path().apply { op(p, skygge, androidx.compose.ui.graphics.PathOperation.Difference) }
    drawPath(sigd, maaneFarge)
}

fun DrawScope.tegnSky(c: Offset, bredde: Float, farge: Brush) {
    val h = bredde * 0.34f
    val venstre = c.x - bredde / 2
    drawRoundRect(farge, Offset(venstre, c.y - h / 2), Size(bredde, h), CornerRadius(h / 2))
    drawCircle(farge, bredde * 0.2f, Offset(venstre + bredde * 0.3f, c.y - h * 0.4f))
    drawCircle(farge, bredde * 0.26f, Offset(venstre + bredde * 0.58f, c.y - h * 0.62f))
}

fun DrawScope.tegnFnugg(c: Offset, r: Float) {
    for (i in 0 until 3) {
        val a = i * PI / 3
        val dx = cos(a).toFloat() * r; val dy = sin(a).toFloat() * r
        drawLine(Color.White, Offset(c.x - dx, c.y - dy), Offset(c.x + dx, c.y + dy), strokeWidth = r * 0.38f, cap = StrokeCap.Round)
    }
}

/* ---------- små ikoner som ikke finnes i Material-pakken ---------- */

enum class Glyf { KART, LISTE, DRAAPE, VIND, TERMOMETER, SOL_OPP, SOL_NED, POSISJON, PIL, KALENDER, OYE, TRYKK, UV, MAANE, SOL }

@Composable
fun GlyfIkon(g: Glyf, storrelse: Dp = 18.dp, farge: Color = Color.White, rotasjon: Float = 0f, modifier: Modifier = Modifier) {
    Canvas(modifier.size(storrelse)) {
        val s = size.minDimension
        val strek = Stroke(width = s * 0.1f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        rotate(rotasjon) {
            when (g) {
                Glyf.KART -> {
                    val p = Path().apply {
                        moveTo(s * 0.1f, s * 0.22f); lineTo(s * 0.36f, s * 0.12f); lineTo(s * 0.64f, s * 0.24f); lineTo(s * 0.9f, s * 0.14f)
                        lineTo(s * 0.9f, s * 0.78f); lineTo(s * 0.64f, s * 0.88f); lineTo(s * 0.36f, s * 0.76f); lineTo(s * 0.1f, s * 0.86f); close()
                    }
                    drawPath(p, farge, style = strek)
                    drawLine(farge, Offset(s * 0.36f, s * 0.12f), Offset(s * 0.36f, s * 0.76f), strokeWidth = s * 0.08f)
                    drawLine(farge, Offset(s * 0.64f, s * 0.24f), Offset(s * 0.64f, s * 0.88f), strokeWidth = s * 0.08f)
                }
                Glyf.LISTE -> for (i in 0..2) {
                    val y = s * (0.25f + 0.25f * i)
                    drawCircle(farge, s * 0.06f, Offset(s * 0.14f, y))
                    drawLine(farge, Offset(s * 0.32f, y), Offset(s * 0.9f, y), strokeWidth = s * 0.1f, cap = StrokeCap.Round)
                }
                Glyf.DRAAPE -> {
                    val p = Path().apply {
                        moveTo(s * 0.5f, s * 0.08f)
                        cubicTo(s * 0.62f, s * 0.3f, s * 0.82f, s * 0.48f, s * 0.82f, s * 0.64f)
                        cubicTo(s * 0.82f, s * 0.84f, s * 0.66f, s * 0.94f, s * 0.5f, s * 0.94f)
                        cubicTo(s * 0.34f, s * 0.94f, s * 0.18f, s * 0.84f, s * 0.18f, s * 0.64f)
                        cubicTo(s * 0.18f, s * 0.48f, s * 0.38f, s * 0.3f, s * 0.5f, s * 0.08f); close()
                    }
                    drawPath(p, farge)
                }
                Glyf.VIND -> {
                    val a = Path().apply { moveTo(s * 0.08f, s * 0.36f); lineTo(s * 0.66f, s * 0.36f); cubicTo(s * 0.92f, s * 0.36f, s * 0.86f, s * 0.06f, s * 0.66f, s * 0.12f) }
                    val b = Path().apply { moveTo(s * 0.08f, s * 0.58f); lineTo(s * 0.78f, s * 0.58f); cubicTo(s * 1.0f, s * 0.58f, s * 0.96f, s * 0.9f, s * 0.74f, s * 0.86f) }
                    drawPath(a, farge, style = strek); drawPath(b, farge, style = strek)
                }
                Glyf.TERMOMETER -> {
                    drawRoundRect(farge, Offset(s * 0.4f, s * 0.06f), Size(s * 0.2f, s * 0.6f), CornerRadius(s * 0.1f), style = Stroke(s * 0.08f))
                    drawCircle(farge, s * 0.17f, Offset(s * 0.5f, s * 0.76f))
                    drawLine(farge, Offset(s * 0.5f, s * 0.36f), Offset(s * 0.5f, s * 0.7f), strokeWidth = s * 0.08f)
                }
                Glyf.SOL_OPP, Glyf.SOL_NED -> {
                    drawLine(farge, Offset(s * 0.06f, s * 0.78f), Offset(s * 0.94f, s * 0.78f), strokeWidth = s * 0.08f, cap = StrokeCap.Round)
                    drawArc(solGul, 180f, 180f, true, Offset(s * 0.28f, s * 0.56f), Size(s * 0.44f, s * 0.44f))
                    val opp = g == Glyf.SOL_OPP
                    val y0 = if (opp) s * 0.44f else s * 0.12f
                    val y1 = if (opp) s * 0.12f else s * 0.44f
                    drawLine(farge, Offset(s * 0.5f, y0), Offset(s * 0.5f, y1), strokeWidth = s * 0.08f, cap = StrokeCap.Round)
                    drawLine(farge, Offset(s * 0.38f, y1 + (if (opp) s * 0.12f else -s * 0.12f)), Offset(s * 0.5f, y1), strokeWidth = s * 0.08f, cap = StrokeCap.Round)
                    drawLine(farge, Offset(s * 0.62f, y1 + (if (opp) s * 0.12f else -s * 0.12f)), Offset(s * 0.5f, y1), strokeWidth = s * 0.08f, cap = StrokeCap.Round)
                }
                Glyf.POSISJON -> {
                    val p = Path().apply { moveTo(s * 0.9f, s * 0.1f); lineTo(s * 0.12f, s * 0.46f); lineTo(s * 0.48f, s * 0.52f); lineTo(s * 0.54f, s * 0.88f); close() }
                    drawPath(p, farge)
                }
                Glyf.PIL -> {
                    // Peker opp (nord). Roter med vindretningen + 180 for å vise hvor vinden blåser.
                    val p = Path().apply { moveTo(s * 0.5f, s * 0.06f); lineTo(s * 0.84f, s * 0.9f); lineTo(s * 0.5f, s * 0.7f); lineTo(s * 0.16f, s * 0.9f); close() }
                    drawPath(p, farge)
                }
                Glyf.KALENDER -> {
                    drawRoundRect(farge, Offset(s * 0.1f, s * 0.16f), Size(s * 0.8f, s * 0.74f), CornerRadius(s * 0.12f), style = Stroke(s * 0.08f))
                    drawLine(farge, Offset(s * 0.1f, s * 0.38f), Offset(s * 0.9f, s * 0.38f), strokeWidth = s * 0.08f)
                    drawLine(farge, Offset(s * 0.32f, s * 0.06f), Offset(s * 0.32f, s * 0.24f), strokeWidth = s * 0.08f, cap = StrokeCap.Round)
                    drawLine(farge, Offset(s * 0.68f, s * 0.06f), Offset(s * 0.68f, s * 0.24f), strokeWidth = s * 0.08f, cap = StrokeCap.Round)
                }
                Glyf.OYE -> {
                    val p = Path().apply { moveTo(s * 0.06f, s * 0.5f); quadraticTo(s * 0.5f, s * 0.04f, s * 0.94f, s * 0.5f); quadraticTo(s * 0.5f, s * 0.96f, s * 0.06f, s * 0.5f); close() }
                    drawPath(p, farge, style = strek)
                    drawCircle(farge, s * 0.14f, Offset(s * 0.5f, s * 0.5f))
                }
                Glyf.TRYKK -> {
                    drawArc(farge, 150f, 240f, false, Offset(s * 0.1f, s * 0.1f), Size(s * 0.8f, s * 0.8f), style = strek)
                    drawLine(farge, Offset(s * 0.5f, s * 0.5f), Offset(s * 0.72f, s * 0.3f), strokeWidth = s * 0.1f, cap = StrokeCap.Round)
                }
                Glyf.UV -> tegnSol(Offset(s * 0.5f, s * 0.5f), s * 0.2f)
                Glyf.MAANE -> tegnMaane(Offset(s * 0.5f, s * 0.5f), s * 0.36f)
                Glyf.SOL -> tegnSol(Offset(s * 0.5f, s * 0.5f), s * 0.22f)
            }
        }
    }
}
