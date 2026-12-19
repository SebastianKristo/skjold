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
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.IconButtonDefaults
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
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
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
   Android bruker egne, tonale Material 3-flater. Himmelen er fortsatt animert med Tordens egen værmotor. */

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

/** Fylte værkort. Den levende himmelen ligger bak kortene; dataflaten er rolig og ugjennomsiktig. */
@Composable
fun Modifier.kort(radius: Dp = 28.dp, tone: Color = T.kort, form: Shape = RoundedCornerShape(radius)): Modifier =
    this.clip(form).background(tone, form)

/** Flaten i detaljarkene (mørk grå, som en gruppert liste). */
fun Modifier.arkFlate(radius: Dp = 26.dp): Modifier = this.clip(RoundedCornerShape(radius)).background(T.kort)

/** Samme målefarge i kort, ark og menyer. Fargen er støtte; etiketter bærer betydningen. */
fun feltAksent(ikon: Glyf): Color = when (ikon) {
    Glyf.VIND, Glyf.OYE -> T.vindLys
    Glyf.UV, Glyf.MAANE -> T.uvLys
    Glyf.DRAAPE, Glyf.PARAPLY, Glyf.BOLGER -> T.regnBla
    Glyf.LUFT -> T.fuktLys
    Glyf.SOL_OPP, Glyf.SOL_NED, Glyf.SOL, Glyf.TERMOMETER -> T.gullLys
    Glyf.TRYKK -> T.kald
    Glyf.VARSEL -> T.rod
    else -> T.gullLys
}

/** Skjolds egen tonale ikonbrikke. Brukes både i dataflater og innstillinger. */
@Composable
fun FeltIkon(ikon: Glyf, aksent: Color = feltAksent(ikon), storrelse: Dp = 30.dp) {
    Box(Modifier.size(storrelse).background(aksent.copy(alpha = 0.15f), RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
        GlyfIkon(ikon, 16.dp, aksent)
    }
}

/** Overskriften i et kort: ikon i en tonal brikke og lesbar tekst. */
@Composable
fun KortTittel(ikon: Glyf, tekst: String, aksent: Color = feltAksent(ikon)) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FeltIkon(ikon, aksent, 28.dp)
        Text(tekst, style = sora(14.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.94f)))
    }
}

/** Material-valg med tydelig valgt tilstand og tilgjengelige etiketter. */
@Composable
fun TonalVelger(valg: String, valgene: List<Pair<String, Glyf>>, bredde: Dp = 48.dp, endre: (String) -> Unit) {
    Row(Modifier.background(T.kontroll, RoundedCornerShape(24.dp)).padding(2.dp),
        verticalAlignment = Alignment.CenterVertically) {
        valgene.forEach { (id, g) ->
            val etikett = when (id) {
                "temp" -> "Forhold"; "rain" -> "Nedbør"; "wind" -> "Vind"
                else -> id
            }
            IconToggleButton(
                checked = id == valg, onCheckedChange = { if (id != valg) endre(id) },
                modifier = Modifier.size(bredde, 48.dp).semantics { contentDescription = etikett },
                colors = IconButtonDefaults.iconToggleButtonColors(
                    containerColor = Color.Transparent, contentColor = Color.White,
                    checkedContainerColor = T.gullLys, checkedContentColor = T.paGull),
            ) {
                GlyfIkon(g, 18.dp, if (id == valg) T.paGull else Color.White)
            }
        }
    }
}

/** Tonal lukkeknapp øverst til venstre i arkene. */
@Composable
fun LukkKnapp(handling: () -> Unit) {
    TonalKnapp(44.dp, "Lukk", handling) { GlyfIkon(Glyf.KRYSS, 15.dp) }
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
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        LukkKnapp(lukk)
        ikon?.let { FeltIkon(it, if (ikonFarge == Color.White) feltAksent(it) else ikonFarge, 36.dp) }
        Text(tittel, style = sora(22.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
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
        drawRoundRect(T.gullLys, cornerRadius = androidx.compose.ui.geometry.CornerRadius(radius.toPx()),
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
