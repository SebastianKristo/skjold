package no.kristo.skjold.torden.ui

import android.content.Context
import android.os.PowerManager
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlin.math.max
import kotlin.math.min

/* ---------------- Skjold Torden: felles byggeklosser for værsiden ----------------
   Som TVKomponenter.swift i iOS-appen. Kortene er innhold (myk, mørk flate over himmelen, uten uskarphet: himmelen bak
   er animert, og en uskarp flate måtte regnes ut på nytt for hvert kort i hver frame). Knappene, velgerne og linja
   nederst er glass. Når det regner, har kortene dråper som har landet på dem, og nye dråper som lander mens du ser. */

/** Hvor mye det regner på siden (0 = ikke). Kortene får dråper. */
val LocalKortRegn = compositionLocalOf { 0f }

/** Tiden (sekunder) for dråpene som lander på kortene, eller null når de står stille. */
val LocalKortTid = compositionLocalOf<State<Float>?> { null }

/** Himmelen og partiklene står stille (under et ark, i kartet, mens lista ligger over). */
val LocalAnimasjonPause = compositionLocalOf { false }

/** Strømsparing: animasjonene går med 20 bilder i sekundet i stedet for 30. */
fun stromsparing(c: Context): Boolean = (c.getSystemService(Context.POWER_SERVICE) as? PowerManager)?.isPowerSaveMode == true

/**
 * En klokke for animasjoner som går med høyst 30 bilder i sekundet (20 ved strømsparing), og bare når appen er i
 * forgrunnen. Står stille når `aktiv` er false.
 */
@Composable
fun animasjonsKlokke(aktiv: Boolean): State<Float> {
    val c = LocalContext.current
    val tid = remember { mutableFloatStateOf(0f) }
    val livslop = LocalLifecycleOwner.current.lifecycle
    val pa = animasjonerPa()
    LaunchedEffect(aktiv, pa) {
        if (!aktiv || !pa) return@LaunchedEffect
        livslop.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var sist = 0L
            val start = System.nanoTime() - (tid.floatValue * 1e9).toLong()
            while (true) {
                withFrameNanos { ns ->
                    val minste = if (stromsparing(c)) 50_000_000L else 33_000_000L
                    if (ns - sist >= minste) {
                        sist = ns
                        tid.floatValue = ((System.nanoTime() - start) / 1e9).toFloat()
                    }
                }
            }
        }
    }
    return tid
}

/** Gir kortene på en side regnet og klokka for dråpene. */
@Composable
fun KortRegn(regn: Float, stille: Boolean, innhold: @Composable () -> Unit) {
    val tid = animasjonsKlokke(regn > 0.01f && !stille)
    CompositionLocalProvider(LocalKortRegn provides regn, LocalKortTid provides if (regn > 0.01f) tid else null) { innhold() }
}

/** Kortet på værsiden: avrundet, gjennomskinnelig flate over himmelen (og dråper når det regner). */
@Composable
fun Modifier.kort(radius: Dp = 22.dp): Modifier {
    val regn = LocalKortRegn.current
    val tid = LocalKortTid.current
    val f = RoundedCornerShape(radius)
    val tetthet = LocalDensity.current.density
    return this
        .clip(f)
        .background(Color(0.11f, 0.14f, 0.2f).copy(alpha = 0.42f), f)
        .then(
            if (regn > 0.01f) Modifier.drawWithContent {
                drawContent()
                KortDraaper.tegnFaste(this, regn, tetthet)
                tid?.let { t -> KortDraaper.tegnLevende(this, regn, t.value.toDouble(), tetthet) }
            } else Modifier,
        )
}

/** Flaten i detaljarkene (mørk grå, som en gruppert liste). */
fun Modifier.arkFlate(radius: Dp = 22.dp): Modifier = this.background(Color.White.copy(alpha = 0.07f), RoundedCornerShape(radius))

/** Regndråper på kortene. Samme regnestykke som TVKortDraaper og TVKortDrypp i iOS-appen. */
object KortDraaper {
    /** Dråper som har landet: flest langs toppen, færre lenger ned. Samme plass hver gang for samme størrelse. */
    fun tegnFaste(d: DrawScope, regn: Float, tetthet: Float) = with(d) {
        val b = size.width / tetthet
        val h = size.height / tetthet
        var tall: Long = (-0x61c8864680b583ebL) + Math.round(b.toDouble()) * 31 + Math.round(h.toDouble())
        fun neste(): Double {
            // Enkel, fast tallrekke (xorshift), så dråpene ligger likt hver gang.
            tall = tall xor (tall shl 13)
            tall = tall xor (tall ushr 7)
            tall = tall xor (tall shl 17)
            return java.lang.Long.remainderUnsigned(tall, 10_000).toDouble() / 10_000
        }
        val antall = ((b * h / 900) * (0.25 + 0.75 * regn)).toInt()
        for (i in 0 until min(antall, 160)) {
            val x = neste() * b
            val r = neste()
            val y = r * r * h
            val dd = 1.6 + neste() * 2.6 * (1 - r * 0.5)
            val lys = ((0.06 + neste() * 0.09) * (1 - r * 0.6)).toFloat()
            val hoy = dd * (1 + neste() * 0.35)
            drawOval(Color.White.copy(alpha = lys), Offset((x * tetthet).toFloat(), (y * tetthet).toFloat()),
                Size((dd * tetthet).toFloat(), (hoy * tetthet).toFloat()))
            if (dd > 2.6) {
                drawOval(Color.White.copy(alpha = min(1f, lys * 1.8f)), Offset(((x + dd * 0.2) * tetthet).toFloat(), ((y + dd * 0.15) * tetthet).toFloat()),
                    Size((dd * 0.35 * tetthet).toFloat(), (dd * 0.35 * tetthet).toFloat()))
            }
        }
    }

    /** Fast «tilfeldig» tall 0–1 for plass og runde. */
    private fun tilfeldig(a: Int, b: Int, c: Int): Double {
        var h = (a.toLong() * 73_856_093L) xor (b.toLong() * 19_349_663L) xor (c.toLong() * 83_492_791L)
        h = h xor (h ushr 33)
        h *= -0xae502812aa7333L
        h = h xor (h ushr 33)
        return java.lang.Long.remainderUnsigned(h, 10_000).toDouble() / 10_000
    }

    /** Dråper som lander mens du ser: treffet med en liten ring, blir liggende en stund og tørker bort. */
    fun tegnLevende(d: DrawScope, regn: Float, t: Double, tetthet: Float) = with(d) {
        val b = size.width / tetthet
        val h = size.height / tetthet
        val plasser = 3 + Math.round(5 * regn)
        for (i in 0 until plasser) {
            val periode = 3.5 + tilfeldig(i, 1, 7) * 4.5
            val forskyvning = tilfeldig(i, 2, 7) * periode
            val tidIRunden = t + forskyvning
            val runde = (tidIRunden / periode).toInt()
            val alder = tidIRunden - runde * periode
            val liv = periode * 0.8
            if (alder > liv) continue
            val x = tilfeldig(i, runde, 3) * b
            val r = tilfeldig(i, runde, 4)
            val y = r * r * h * 0.85 + 2
            val dd0 = 2.4 + tilfeldig(i, runde, 5) * 2.8
            val inn = min(1.0, alder / 0.24)
            val ut = if (alder > liv - 1.2) max(0.0, (liv - alder) / 1.2) else 1.0
            val styrke = (0.14 * inn * ut).toFloat()
            val dd = dd0 * (0.4 + 0.6 * inn)
            val x0 = x - dd / 2
            val y0 = y - dd / 2
            drawOval(Color.White.copy(alpha = styrke), Offset((x0 * tetthet).toFloat(), (y0 * tetthet).toFloat()),
                Size((dd * tetthet).toFloat(), (dd * 1.12 * tetthet).toFloat()))
            if (dd > 2.6) {
                drawOval(Color.White.copy(alpha = min(1f, styrke * 1.7f)), Offset(((x0 + dd * 0.2) * tetthet).toFloat(), ((y0 + dd * 0.15) * tetthet).toFloat()),
                    Size((dd * 0.34 * tetthet).toFloat(), (dd * 0.34 * tetthet).toFloat()))
            }
            if (alder < 0.4) {
                val p = alder / 0.4
                val rr = dd0 * (0.6 + 1.7 * p)
                drawOval(Color.White.copy(alpha = (0.14 * inn * (1 - p)).toFloat()), Offset(((x - rr) * tetthet).toFloat(), ((y - rr * 0.8) * tetthet).toFloat()),
                    Size((rr * 2 * tetthet).toFloat(), (rr * 1.6 * tetthet).toFloat()), style = Stroke(tetthet))
            }
        }
    }
}

/** Overskriften i et kort: ikon og tekst i store bokstaver, dempet. */
@Composable
fun KortTittel(ikon: Glyf, tekst: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        GlyfIkon(ikon, 13.dp, Color.White.copy(alpha = 0.6f))
        Text(tekst.uppercase(), style = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)).copy(letterSpacing = 0.4.sp))
    }
}

/**
 * Velgeren med ikoner (Forhold / Nedbør / Vind). Det valgte er en myk, lys pille som glir mellom valgene, og en tynn
 * strek står mellom to valg som ikke er valgt (TVGlassVelger).
 */
@Composable
fun GlassVelger(valg: String, valgene: List<Pair<String, Glyf>>, bredde: Dp = 52.dp, endre: (String) -> Unit) {
    val i = valgene.indexOfFirst { it.first == valg }.coerceAtLeast(0)
    val x by animateFloatAsState(i.toFloat(), spring(dampingRatio = 0.9f, stiffness = 900f), label = "pille")
    Box(Modifier.background(Color.Black.copy(alpha = 0.12f), CircleShape).padding(4.dp)) {
        // Pillen under ikonene.
        Box(Modifier.offset(x = (bredde + 1.dp) * x).size(bredde, 34.dp).background(Color.White.copy(alpha = 0.2f), CircleShape))
        Row(verticalAlignment = Alignment.CenterVertically) {
            valgene.forEachIndexed { n, (id, g) ->
                if (n > 0) {
                    val strek = valgene[n - 1].first != valg && id != valg
                    Box(Modifier.size(1.dp, 18.dp).background(Color.White.copy(alpha = if (strek) 0.22f else 0f)))
                }
                Box(Modifier.size(bredde, 34.dp).clip(CircleShape).trykk { if (id != valg) endre(id) }, contentAlignment = Alignment.Center) {
                    GlyfIkon(g, 17.dp)
                }
            }
        }
    }
}

/** Lukkeknappen av glass øverst til venstre i arkene. */
@Composable
fun LukkKnapp(handling: () -> Unit) {
    GlassKnapp(44.dp, "Lukk", handling) { GlyfIkon(Glyf.KRYSS, 15.dp) }
}

/** Rad i en tabell (navn til venstre, verdi til høyre) med skillelinje. */
@Composable
fun TabellRad(navn: String, verdi: String, enhet: String? = null, sisteRad: Boolean = false) {
    Column {
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp), verticalAlignment = Alignment.Bottom) {
            Text(navn, style = sora(17.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
            Text(verdi, style = sora(17.sp, farge = Color.White.copy(alpha = 0.6f)))
            enhet?.let { Spacer(Modifier.width(3.dp)); Text(it, style = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f))) }
        }
        if (!sisteRad) Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
    }
}

/** Overskrift og innhold i detaljarkene. */
@Composable
fun Seksjon(tittel: String, undertittel: String? = null, innhold: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(tittel, style = sora(22.sp, FontWeight.SemiBold))
            undertittel?.let { Text(it, style = sora(15.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.55f))) }
        }
        innhold()
    }
}

/** Tekst i en avrundet boks. */
@Composable
fun TekstBoks(tekst: String) {
    Text(tekst, style = sora(17.sp), modifier = Modifier.fillMaxWidth().arkFlate().padding(18.dp))
}

/** Overskriften i et ark: lukkeknapp til venstre og tittel (med ikon) i midten. */
@Composable
fun ArkTopp(tittel: String, ikon: Glyf? = null, ikonFarge: Color = Color.White, lukk: () -> Unit) {
    Box(Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 10.dp)) {
        Box(Modifier.align(Alignment.CenterStart)) { LukkKnapp(lukk) }
        Row(Modifier.align(Alignment.Center), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ikon?.let { GlyfIkon(it, 18.dp, ikonFarge) }
            Text(tittel, style = sora(19.sp, FontWeight.SemiBold))
        }
    }
}

/** Liten tegnet pil i en sirkel (brukes der iOS-appen har «chevron.right»). */
@Composable
fun Chevron(farge: Color = Color.White.copy(alpha = 0.6f), storrelse: Dp = 13.dp, ned: Boolean = false) {
    GlyfIkon(if (ned) Glyf.NED else Glyf.HOYRE, storrelse, farge)
}

/** Ingenting å tegne: tomt felt med samme størrelse som et symbol. */
@Composable
fun Tomrom(b: Dp, h: Dp = 1.dp) = Spacer(Modifier.size(b, h))

/** Tegner en tynn ring rundt et kort (valgt sted i den brede lista). */
fun Modifier.valgtRamme(pa: Boolean, radius: Dp = 22.dp): Modifier =
    if (!pa) this else this.drawWithContent {
        drawContent()
        drawRoundRect(Color.White.copy(alpha = 0.85f), cornerRadius = androidx.compose.ui.geometry.CornerRadius(radius.toPx()),
            style = Stroke(2.dp.toPx()))
    }

/**
 * Et ark som fyller skjermen: lukkeknapp og tittel øverst, og innholdet under som ruller (farevarsel, luftkvalitet,
 * badetemperatur). Mørk grå bakgrunn og høyst 720 bredt, som arkene i iOS-appen.
 */
@Composable
fun HeltArk(
    tittel: String, ikon: Glyf?, lukk: () -> Unit, ikonFarge: Color = Color.White, avstand: Dp = 22.dp,
    bakgrunn: Color = Color(0.11f, 0.11f, 0.12f), innhold: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    Column(Modifier.fillMaxSize().background(bakgrunn).statusBarsPadding()) {
        ArkTopp(tittel, ikon, ikonFarge, lukk)
        Box(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), contentAlignment = Alignment.TopCenter) {
            Column(
                Modifier.widthIn(max = 720.dp).fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 40.dp).navigationBarsPadding(),
                verticalArrangement = Arrangement.spacedBy(avstand),
            ) { innhold() }
        }
    }
}
