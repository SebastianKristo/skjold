package no.kristo.skjold.torden.widget

import android.graphics.Bitmap
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import no.kristo.skjold.torden.ui.tegnVaer
import kotlin.math.max
import kotlin.math.min

/* ---------------- Skjold Torden: bildene i widgetene ----------------
   Widgetene på Android kan ikke tegne selv, så værsymbolene (de samme som i appen, ui/Symboler.kt), bakgrunnene,
   temperaturstolpene, farevarselmerket og Glimt-figurene tegnes til små bilder her. Små bilder, så widgetene holder
   seg under grensen for hvor mye de kan sende til hjemskjermen. */

object Bilder {
    private val lager = HashMap<String, Bitmap>()

    private fun tegn(b: Int, h: Int, blokk: DrawScope.() -> Unit): Bitmap {
        val bmp = Bitmap.createBitmap(b, h, Bitmap.Config.ARGB_8888)
        CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, androidx.compose.ui.graphics.Canvas(bmp.asImageBitmap()),
            Size(b.toFloat(), h.toFloat()), blokk)
        return bmp
    }

    private fun husk(n: String, lag: () -> Bitmap): Bitmap = synchronized(lager) { lager.getOrPut(n, lag) }

    /** Værsymbolet for en WMO-kode. */
    fun ikon(kode: Int, dag: Boolean): Bitmap = husk("i$kode$dag") { tegn(72, 72) { tegnVaer(kode, dag) } }

    /** Loddrett fargeovergang (bakgrunnene). */
    fun overgang(farger: List<Color>): Bitmap = husk("o${farger.joinToString { it.value.toString() }}") {
        tegn(8, 160) { drawRect(Brush.verticalGradient(farger)) }
    }

    /** Bakgrunnen for været: mørk himmel som følger været og tiden på døgnet (som TordenWidgetBakgrunn). */
    fun himmel(t: WTime?): Bitmap {
        val dag = t?.dag ?: true
        val kode = t?.kode ?: 2
        val farger = when {
            !dag -> listOf(Color(0.06f, 0.08f, 0.16f), Color(0.03f, 0.04f, 0.08f))
            kode >= 51 || kode == 3 || kode == 45 || kode == 48 -> listOf(Color(0.27f, 0.31f, 0.38f), Color(0.15f, 0.18f, 0.24f))
            else -> listOf(Color(0.2f, 0.42f, 0.68f), Color(0.1f, 0.24f, 0.45f))
        }
        return overgang(farger)
    }

    /** Studioet til Glimt: himmelen, mørkere gulv og et svakt lys bak verten (som GlimtVertStudio). */
    fun studio(t: WTime?, b: Int, h: Int): Bitmap = husk("s${t?.kode}${t?.dag}$b$h") {
        val bg = himmel(t)
        tegn(b, h) {
            drawImage(bg.asImageBitmap(), dstSize = androidx.compose.ui.unit.IntSize(b, h))
            drawRect(Brush.verticalGradient(0.6f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.35f)))
            drawRect(Brush.radialGradient(listOf(Color.White.copy(alpha = 0.14f), Color.Transparent),
                center = Offset(size.width * 0.2f, size.height * 0.7f), radius = 140f * (b / 330f) * 2f))
        }
    }

    /** Farevarslenes bakgrunn: mørk bunn med en svak farge øverst. */
    fun varselBakgrunn(nivaa: String?): Bitmap = husk("v$nivaa") {
        val f = nivaa?.let { fare(it) } ?: Color(0.2f, 0.42f, 0.68f)
        tegn(8, 160) {
            drawRect(Color(0.06f, 0.08f, 0.13f))
            drawRect(Brush.verticalGradient(listOf(f.copy(alpha = 0.28f), Color.Transparent)))
        }
    }

    fun fare(nivaa: String): Color = when (nivaa.lowercase()) {
        "rødt" -> Color(0.92f, 0.34f, 0.34f)
        "oransje" -> Color(0.95f, 0.58f, 0.29f)
        else -> Color(0.95f, 0.81f, 0.29f)
    }

    /** Stolpen for temperaturspennet en dag (som TordenWidgetSpenn). */
    fun spenn(lav: Double, hoy: Double, minst: Double, maks: Double): Bitmap =
        husk("p${lav.toInt()},${hoy.toInt()},${minst.toInt()},${maks.toInt()}") {
            tegn(240, 10) {
                val w = size.width
                val spenn = max(1.0, maks - minst)
                val x0 = (w * ((lav - minst) / spenn)).toFloat()
                val x1 = (w * ((hoy - minst) / spenn)).toFloat()
                val minste = min(18f * 240f / 110f, w)
                val bredde = max(minste, x1 - x0)
                val start = min(max(0f, (x0 + x1) / 2 - bredde / 2), w - bredde)
                val r = CornerRadius(size.height / 2, size.height / 2)
                drawRoundRect(Color.Black.copy(alpha = 0.25f), cornerRadius = r)
                drawRoundRect(
                    Brush.horizontalGradient(listOf(Color(0.5f, 0.84f, 0.96f), Color(0.94f, 0.77f, 0.42f)), startX = start, endX = start + bredde),
                    topLeft = Offset(start, 0f), size = Size(bredde, size.height), cornerRadius = r,
                )
            }
        }

    /** Det fargede merket med et trekantet varseltegn. */
    fun merke(nivaa: String): Bitmap = husk("m$nivaa") {
        tegn(60, 60) {
            drawRoundRect(fare(nivaa), cornerRadius = CornerRadius(60 * 0.26f, 60 * 0.26f))
            trekant(Offset(30f, 31f), 15f, Color(0xFF1A1A1A), fare(nivaa))
        }
    }

    fun DrawScope.trekant(c: Offset, r: Float, farge: Color, hull: Color) {
        val p = Path().apply {
            moveTo(c.x, c.y - r); lineTo(c.x + r * 1.05f, c.y + r * 0.8f); lineTo(c.x - r * 1.05f, c.y + r * 0.8f); close()
        }
        drawPath(p, farge, style = Stroke(width = r * 0.28f, join = StrokeJoin.Round))
        drawPath(p, farge)
        // Utropstegnet i fargen under.
        drawLine(hull, Offset(c.x, c.y - r * 0.35f), Offset(c.x, c.y + r * 0.2f), strokeWidth = r * 0.2f, cap = StrokeCap.Round)
        drawCircle(hull, r * 0.11f, Offset(c.x, c.y + r * 0.52f))
    }

    /** Skjoldet med hake for «Ingen farevarsler». */
    fun ingenVarsler(): Bitmap = husk("ingen") {
        tegn(56, 56) {
            val gronn = Color(0.43f, 0.86f, 0.55f)
            val p = Path().apply {
                moveTo(28f, 4f); lineTo(48f, 11f); lineTo(48f, 26f)
                cubicTo(48f, 40f, 38f, 48f, 28f, 53f); cubicTo(18f, 48f, 8f, 40f, 8f, 26f); lineTo(8f, 11f); close()
            }
            drawPath(p, gronn)
            val h = Path().apply { moveTo(18f, 28f); lineTo(25f, 35f); lineTo(39f, 20f) }
            drawPath(h, Color(0.06f, 0.08f, 0.13f), style = Stroke(width = 5f, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }

    /** Værskjermen i studioet: en blank, mørkeblå flate med en tynn kant (som GlimtVertSkjermFlate). */
    fun skjerm(b: Int, h: Int): Bitmap = husk("k$b,$h") {
        tegn(b, h) {
            val r = CornerRadius(28f, 28f)
            drawRoundRect(Brush.linearGradient(listOf(Color(0.16f, 0.34f, 0.62f).copy(alpha = 0.85f), Color(0.07f, 0.16f, 0.34f).copy(alpha = 0.85f)),
                start = Offset.Zero, end = Offset(size.width, size.height)), cornerRadius = r)
            drawRoundRect(Color.White.copy(alpha = 0.18f), cornerRadius = r, style = Stroke(2f))
        }
    }

    /** En Glimt-figur, stillestående: glad når det er fint, snakker ellers og sover om natta. */
    fun figur(id: String, humor: Humor): Bitmap = husk("f$id$humor") {
        tegn(160, 160) { GlimtFigur.tegn(this, id, humor) }
    }
}

enum class Humor { GLAD, SNAKKER, SOVER }
