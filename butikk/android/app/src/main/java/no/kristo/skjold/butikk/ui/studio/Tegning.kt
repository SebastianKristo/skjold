package no.kristo.skjold.butikk.ui.studio

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import no.kristo.skjold.butikk.R

/**
 * Fargene og tegningene fra Studio-fasiten (Skjold-OS/Studio/Oppstart.html, Velkomst.html og Innlogging.html) for
 * Torget. Verdiene er hentet derfra; endre dem bare når fasiten endres.
 */
internal object StudioFarge {
    /** Appfargen (--c). */
    val Aksent = Color(0xFFE0705A)

    /** Scenefargen (--bg og --scene). */
    val Scene = Color(0xFF743149)
    val Gull = Color(0xFFF0C46A)
    val Stolpe = Color(0xFFF2F2EE)
    val Natt = Color(0xFF17171B)
    val Dag = Color(0xFFFFFBF7)
}

/** Fargeblanding som color-mix(in srgb, a andel, b) i fasiten. */
internal fun bland(a: Color, andel: Float, b: Color): Color = lerp(b, a, andel)

/**
 * Manrope fra Studio-fasiten. Filen er halvfet (600) og er lagt inn som normal vekt, slik fasiten gjør, så fete
 * overskrifter tegnes med samme syntetiske fete som i nettleseren.
 */
internal val Manrope = FontFamily(Font(R.font.manrope_semibold, FontWeight.Normal))

/**
 * Torget-merket (viewBox 0 0 200 200): hank, kurv og fem stolper. [r] gir hvert lags utslag i oppstartsanimasjonen
 * (0 = i ro): hanken flyttes 13/136 av merket ned, stolpene skaleres om merkets midte. [farge] tegner hele merket i
 * én farge (til skyggen).
 */
internal fun DrawScope.torgetMerke(r: (Int) -> Float = { 0f }, farge: Color? = null) {
    val u = size.minDimension / 200f
    val hank = Path().apply {
        moveTo(78 * u, 70 * u)
        lineTo(78 * u, 58 * u)
        arcTo(Rect(78 * u, 36 * u, 122 * u, 80 * u), 180f, 180f, false)
        lineTo(122 * u, 70 * u)
    }
    translate(top = size.minDimension * 13f / 136f * r(0)) {
        drawPath(hank, farge ?: StudioFarge.Gull, style = Stroke(10 * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
    val kurv = Path().apply {
        moveTo(50 * u, 72 * u)
        lineTo(150 * u, 72 * u)
        lineTo(144 * u, 152 * u)
        quadraticTo(143 * u, 164 * u, 131 * u, 164 * u)
        lineTo(69 * u, 164 * u)
        quadraticTo(57 * u, 164 * u, 56 * u, 152 * u)
        close()
    }
    val kurvfarge = farge ?: StudioFarge.Aksent.copy(alpha = 0.95f)
    drawPath(kurv, kurvfarge)
    if (farge == null) drawPath(kurv, kurvfarge, style = Stroke(6 * u, join = StrokeJoin.Round))
    if (farge != null) return
    val hoyder = floatArrayOf(18.2f, 28f, 36.4f, 28f, 18.2f)
    for (i in 0 until 5) {
        scale(1f - 0.35f * r(i + 2)) {
            drawRoundRect(
                color = if (i == 2) StudioFarge.Gull else StudioFarge.Stolpe,
                topLeft = Offset((64.3f + i * 15.4f) * u, 92 * u),
                size = Size(9.8f * u, hoyder[i] * u),
                cornerRadius = CornerRadius(4.9f * u),
            )
        }
    }
}

@Composable
internal fun TorgetMerke(modifier: Modifier = Modifier) {
    Canvas(modifier) { torgetMerke() }
}

/** Skjold-kontomerket på «Logg inn med Skjold» (viewBox 0 0 169.12 117.65): fem stolper, den midterste i gull. */
@Composable
internal fun Kontomerke(stolpe: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val u = size.width / 169.12f
        val topp = (size.height - 117.65f * u) / 2f
        val hoyder = floatArrayOf(58.82f, 88.24f, 117.65f, 88.24f, 58.82f)
        for (i in 0 until 5) {
            drawRoundRect(
                color = if (i == 2) StudioFarge.Gull else stolpe,
                topLeft = Offset(i * 36.765f * u, topp),
                size = Size(22.06f * u, hoyder[i] * u),
                cornerRadius = CornerRadius(11.03f * u),
            )
        }
    }
}

/** Strekikonene fra fasiten (viewBox 0 0 24 24), som SVG-banedata. */
internal object Strek {
    const val TILBAKE = "M20 12H4m7-7-7 7 7 7"
    const val FRAM = "M9 6l6 6-6 6"
    const val PIL = "M5 12h14m-6-6 6 6-6 6"
    const val SOL = "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"
    const val MAANE = "M21 14A9 9 0 0 1 10 3a9 9 0 0 0 11 11Z"
    const val GNIST = "M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594zM20 2v4M22 4h-4M4 18a2 2 0 1 0 0 4a2 2 0 1 0 0-4"
    const val RUTER = "M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1zM4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z"
    const val BJELLE = "M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"
    const val FORNY = "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"
    const val KRYSS = "M6 6l12 12M18 6 6 18"
}

@Composable
internal fun Strekikon(bane: String, farge: Color, modifier: Modifier = Modifier, tykkelse: Float = 1.8f) {
    val form = remember(bane) { PathParser().parsePathString(bane).toPath() }
    Canvas(modifier) {
        val s = size.minDimension / 24f
        scale(s, s, pivot = Offset.Zero) {
            drawPath(form, farge, style = Stroke(tykkelse, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}
