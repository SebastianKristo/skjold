package no.kristo.skjold.butikk.ui.studio

import android.os.Build
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import kotlinx.coroutines.launch
import no.kristo.skjold.butikk.ui.rememberHaptikk
import no.kristo.skjold.butikk.ui.roligBevegelse
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin

private val Blekk = Color(0xFF11131A)
private val Ord = listOf("Finn", "din neste", "app")
private const val INGRESS = "Oppdag nye apper til Skjold."

/**
 * Velkomsten for Torget etter Skjold-OS/Studio/Velkomst.html (mobil, mørk og lys). Fasiten måler i prosent av
 * bredden (cqw); her er [u] én slik prosent av en kolonne på høyst 480 dp. Bakgrunnen fyller hele vinduet, også bak
 * statusfelt og navigasjonsfelt, og alt som kan trykkes ligger innenfor de trygge områdene.
 */
@Composable
internal fun Velkomst(mork: Boolean, onLoggInn: () -> Unit, onAndre: () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val u = minOf(maxWidth / 100, 4.8.dp, maxHeight / 150)
        val trygg = WindowInsets.safeDrawing.asPaddingValues()
        // Stor tekst på enheten følges, men overskriften er tegnet etter bredden og får bare vokse litt.
        val fontskala = LocalDensity.current.fontScale
        val stor = fontskala.coerceIn(.85f, 1.2f)
        val merkelapp = fontskala.coerceIn(.85f, 1.35f)
        if (mork) Mork(u, trygg, stor, merkelapp, onLoggInn, onAndre) else Lys(u, maxHeight, trygg, stor, merkelapp, onLoggInn, onAndre)
    }
}

@Composable
private fun fast(dp: Dp, skala: Float): TextUnit = with(LocalDensity.current) { (dp * skala).toSp() }

@Composable
private fun Mork(u: Dp, trygg: PaddingValues, stor: Float, merkelapp: Float, onLoggInn: () -> Unit, onAndre: () -> Unit) {
    val pust = pendel(7000, "pust")
    Box(
        Modifier.fillMaxSize().drawBehind {
            // linear-gradient(170deg, #090b14, --bg 65%, #090b14)
            drawRect(
                Brush.linearGradient(
                    0f to Color(0xFF090B14), .65f to StudioFarge.Scene, 1f to Color(0xFF090B14),
                    start = Offset(size.width * .59f, 0f), end = Offset(size.width * .41f, size.height),
                ),
            )
            // section:before: radial-gradient(ellipse at 60% 62%, c 52 %, transparent 52%) som «puster» i sju sekunder.
            val rx = size.width * .6f * 1.414f * .52f
            val ry = size.height * .62f * 1.414f * .52f
            val midt = Offset(size.width * .6f, size.height * .62f)
            translate(-size.width * .07f * pust, size.height * .05f * pust) {
                scale(1f + .13f * pust, pivot = center) {
                    scale(1f, ry / rx, pivot = midt) {
                        drawCircle(
                            Brush.radialGradient(listOf(StudioFarge.Aksent.copy(alpha = .52f), StudioFarge.Aksent.copy(alpha = 0f)), midt, rx),
                            rx, midt, alpha = 1f - .27f * pust,
                        )
                    }
                }
            }
        },
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(Modifier.widthIn(max = 480.dp).fillMaxSize().padding(trygg)) {
            Row(Modifier.padding(start = u * 6, top = u * 5).heightIn(min = u * 9), verticalAlignment = Alignment.CenterVertically) {
                TorgetMerke(Modifier.size(u * 9))
                Spacer(Modifier.width(u * 2))
                Text("Torget", color = Color.White, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = fast(u * 5.6f, stor), letterSpacing = (-.05).em)
            }
            Spacer(Modifier.height(u * 7))
            Overskrift(u, stor)
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) { Svevemerke(u) }
            Annet(Color.White, fast(u * 3.7f, merkelapp), onAndre)
            Spacer(Modifier.height(u * 2))
            Skyveknapp(u, merkelapp, Color(0x52FFFFFF), Color.White, onLoggInn, Modifier.padding(horizontal = u * 6))
            Spacer(Modifier.height(u * 8))
        }
    }
}

/** «Finn [+]» / «[↗] din neste» / «app» med pillene fra fasiten. */
@Composable
private fun Overskrift(u: Dp, stor: Float) {
    val storrelse = fast(u * 14, stor)
    val linje = u * 15 * stor
    Column(Modifier.padding(start = u * 6).semantics(mergeDescendants = true) { heading() }) {
        Row(Modifier.height(linje), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(u * 3)) {
            Ordet(Ord[0], storrelse)
            Box(Modifier.size(u * 31, u * 13).clip(RoundedCornerShape(50)).background(Color(0xFFF8F6FF)), contentAlignment = Alignment.Center) {
                Strekikon("M12 6v12M6 12h12", Blekk, Modifier.size(u * 7), 2.6f)
            }
        }
        Row(Modifier.height(linje), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(u * 3)) {
            Box(Modifier.size(u * 13).clip(RoundedCornerShape(50)).background(StudioFarge.Aksent), contentAlignment = Alignment.Center) {
                Strekikon("M7 17 17 7M8.5 7H17v8.5", Blekk, Modifier.size(u * 8), 2.8f)
            }
            Ordet(Ord[1], storrelse)
        }
        Row(Modifier.height(linje), verticalAlignment = Alignment.CenterVertically) { Ordet(Ord[2], storrelse) }
    }
}

@Composable
private fun Ordet(tekst: String, storrelse: TextUnit) {
    Text(tekst, color = Color.White, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = storrelse, letterSpacing = (-.068).em, maxLines = 1, softWrap = false,
        // Linjene står tettere enn skriften er høy (line-height .9 i fasiten), så teksten får tegne utenfor raden.
        modifier = Modifier.wrapContentHeight(unbounded = true))
}

/** Torget-merket som svever (.float: fem sekunder hver vei, ±2 cqw og −4° til 3°) med myk skygge under. */
@Composable
private fun Svevemerke(u: Dp) {
    val driv = pendel(5000, "driv")
    val rolig = roligBevegelse()
    Box(
        Modifier.size(u * 58).graphicsLayer {
            if (rolig) return@graphicsLayer
            translationY = (u * (2f - 4f * driv)).toPx()
            rotationZ = -4f + 7f * driv
        }.clearAndSetSemantics { },
    ) {
        // drop-shadow(0 7cqw 6cqw #0006). Uskarphet finnes fra Android 12; eldre enheter får merket uten skygge.
        if (Build.VERSION.SDK_INT >= 31) {
            Canvas(Modifier.fillMaxSize().offset(y = u * 7).blur(u * 5)) { torgetMerke(farge = Color(0x66000000)) }
        }
        Canvas(Modifier.fillMaxSize()) { torgetMerke() }
    }
}

@Composable
private fun Annet(farge: Color, storrelse: TextUnit, onClick: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text("Andre måter å komme i gang på", color = farge, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = storrelse, textAlign = TextAlign.Center)
    }
}

@Composable
private fun Lys(u: Dp, hoyde: Dp, trygg: PaddingValues, stor: Float, merkelapp: Float, onLoggInn: () -> Unit, onAndre: () -> Unit) {
    val retning = LocalLayoutDirection.current
    Column(Modifier.fillMaxSize().background(Color(0xFFFFFCF8)), horizontalAlignment = Alignment.CenterHorizontally) {
        // .light .art: farget felt øverst, helt ut bak statusfeltet.
        Box(
            Modifier.fillMaxWidth().height(minOf(u * 110, hoyde * .52f) + trygg.calculateTopPadding())
                .clip(RoundedCornerShape(bottomStart = u * 9, bottomEnd = u * 9))
                .drawBehind {
                    drawRect(Brush.linearGradient(listOf(StudioFarge.Aksent, bland(StudioFarge.Aksent, .6f, StudioFarge.Scene)), Offset(0f, 0f), Offset(size.width, size.height)))
                    val midt = Offset(size.width * .45f, size.height * .75f)
                    val rx = size.width * .55f * 1.414f * .65f
                    val ry = size.height * .75f * 1.414f * .65f
                    scale(1f, ry / rx, pivot = midt) {
                        drawCircle(Brush.radialGradient(listOf(Color(0x52FFFFFF), Color(0x00FFFFFF)), midt, rx), rx, midt)
                    }
                },
        ) {
            Row(
                Modifier.padding(start = trygg.calculateStartPadding(retning) + u * 6, top = trygg.calculateTopPadding() + u * 4)
                    .clip(RoundedCornerShape(50)).background(Color(0xEB111321))
                    .padding(start = u * 2, top = u * 1.6f, end = u * 3.5f, bottom = u * 1.6f),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TorgetMerke(Modifier.size(u * 7))
                Spacer(Modifier.width(u * 2))
                Text("Torget", color = Color.White, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = fast(u * 4.5f, stor), letterSpacing = (-.05).em)
            }
            Box(Modifier.fillMaxSize().padding(top = trygg.calculateTopPadding() + u * 10), contentAlignment = Alignment.Center) { Svevemerke(u) }
        }
        Column(Modifier.widthIn(max = 480.dp).fillMaxWidth().weight(1f).padding(bottom = trygg.calculateBottomPadding())) {
            Spacer(Modifier.height(u * 7))
            Text(
                Ord.joinToString(" "), Modifier.padding(horizontal = u * 6).semantics { heading() }, color = Color(0xFF141419), fontFamily = Manrope,
                fontWeight = FontWeight.ExtraBold, fontSize = fast(u * 8.5f, stor), lineHeight = fast(u * 8.8f, stor), letterSpacing = (-.05).em,
            )
            Text(
                INGRESS, Modifier.padding(horizontal = u * 6).padding(top = u * 3), color = Color(0xFF535362), fontFamily = Manrope,
                fontSize = fast(u * 3.7f, merkelapp), lineHeight = fast(u * 5.4f, merkelapp),
            )
            Spacer(Modifier.weight(1f))
            Skyveknapp(u, merkelapp, Color(0xFF202127), Color.White, onLoggInn, Modifier.padding(horizontal = u * 6))
            Spacer(Modifier.height(u * 2))
            Annet(Color(0xFF141419), fast(u * 3.7f, merkelapp), onAndre)
            Spacer(Modifier.height(u * 2))
        }
    }
}

/**
 * «Logg inn med Skjold» (.slide): dra den hvite knappen mot høyre, eller trykk på den. Pilene viser veien og
 * følger fingeren, med lett vibrasjon ved 16, 48 og 80 %. Fra 80 % regnes draget som fullført.
 */
@Composable
private fun Skyveknapp(u: Dp, merkelapp: Float, spor: Color, piler: Color, onFerdig: () -> Unit, modifier: Modifier = Modifier) {
    val ferdig by rememberUpdatedState(onFerdig)
    val haptikk = rememberHaptikk()
    val rolig = roligBevegelse()
    val omraade = rememberCoroutineScope()
    val drag = remember { Animatable(0f) }
    var vandring by remember { mutableFloatStateOf(0f) }
    var hakk by remember { mutableIntStateOf(0) }
    var drar by remember { mutableIntStateOf(0) }
    val innrykk = u * 1.2f
    val innrykkPx = with(LocalDensity.current) { innrykk.toPx() }
    val andel = if (vandring > 0f) (drag.value / vandring).coerceIn(0f, 1f) else 0f
    val hint = runde(2300, "hint")
    Box(
        modifier.fillMaxWidth().heightIn(min = maxOf(u * 17, 56.dp)).clip(RoundedCornerShape(50)).background(spor)
            .drawBehind { if (andel >= .8f) drawRoundRect(Color(0x85FFFFFF), style = Stroke(2.dp.toPx()), cornerRadius = CornerRadius(size.height / 2)) }
            .onSizeChanged { vandring = (it.width - 2 * innrykkPx) * .28f }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragStart = { hakk = 0; drar = 1 },
                    onDragCancel = { drar = 0; omraade.launch { drag.snapTo(0f) } },
                    onDragEnd = {
                        drar = 0
                        val fullfort = vandring > 0f && drag.value >= vandring * .8f
                        omraade.launch { if (rolig) drag.snapTo(0f) else drag.animateTo(0f, tween(240)) }
                        if (fullfort) { haptikk.suksess(); ferdig() }
                    },
                ) { endring, dx ->
                    endring.consume()
                    val ny = (drag.value + dx).coerceIn(0f, vandring)
                    omraade.launch { drag.snapTo(ny) }
                    val a = if (vandring > 0f) ny / vandring else 0f
                    val naa = if (a >= .8f) 3 else if (a >= .48f) 2 else if (a >= .16f) 1 else 0
                    if (naa > hakk) { hakk = naa; if (naa == 3) haptikk.middels() else haptikk.lett() }
                }
            }
            .clickable(onClickLabel = "Logg inn med Skjold", role = Role.Button) { haptikk.lett(); ferdig() }
            .padding(innrykk),
    ) {
        // Tre vinkler til høyre (.slide em span).
        Row(
            Modifier.align(Alignment.CenterEnd).padding(end = u * 4.3f).clearAndSetSemantics { },
            horizontalArrangement = Arrangement.spacedBy(u * 2.7f), verticalAlignment = Alignment.CenterVertically,
        ) {
            for (i in 0 until 3) {
                Canvas(
                    Modifier.size(u * 2.6f).graphicsLayer {
                        if (drar == 1 || andel > 0f) {
                            val fase = ((andel - i * .24f) / .32f).coerceIn(0f, 1f)
                            val storrelse = 1f + .24f * sin(fase * PI).toFloat() - .4f * fase
                            translationX = (u * (2f * fase)).toPx()
                            scaleX = storrelse; scaleY = storrelse
                            alpha = 1f - fase * fase
                        } else if (!rolig) {
                            // swipeHint: 42 % → 100 % ved 16 % av runden → 42 % ved 34 %, forskjøvet 0,18 s per pil.
                            val t = ((hint - i * .18f / 2.3f) % 1f + 1f) % 1f
                            alpha = when {
                                t < .16f -> .42f + .58f * (t / .16f)
                                t < .34f -> 1f - .58f * ((t - .16f) / .18f)
                                else -> .42f
                            }
                        }
                    },
                ) {
                    val s = size.minDimension
                    val vinkel = Path().apply {
                        moveTo(s * .25f, 0f); lineTo(s * .8f, s * .5f); lineTo(s * .25f, s)
                    }
                    drawPath(vinkel, piler, style = Stroke((u * .68f).toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
            }
        }
        Row(
            Modifier.fillMaxWidth(.72f).heightIn(min = maxOf(u * 14.6f, 50.dp))
                .offset { IntOffset(drag.value.roundToInt(), 0) }
                .clip(RoundedCornerShape(50)).background(Color.White).padding(horizontal = u * 3),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
        ) {
            Kontomerke(Color(0xFF111219), Modifier.size(u * 7.5f, u * 5.2f))
            Spacer(Modifier.width(u * 2))
            Text(
                "Logg inn med Skjold", color = Color(0xFF101014), fontFamily = Manrope, fontWeight = FontWeight.Bold,
                fontSize = fast(u * 4.25f, merkelapp), letterSpacing = (-.04).em, maxLines = 2, textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f, fill = false),
            )
        }
    }
}
