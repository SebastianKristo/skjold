package no.kristo.finanshub.ui

import android.view.HapticFeedbackConstants
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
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
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sign
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.Easing
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.font.FontFamily
import no.kristo.felles.nyheter.HvaErNytt.Nyhet
import no.kristo.finanshub.ui.designsystem.DsMotion
import no.kristo.finanshub.ui.designsystem.DsSkjoldKonto

/** Farger fra designtokenene (DsSkjoldKonto i shared/design/tokens.json): mørk flate og Skjold-gull i alle temaer. */
private object HenF {
    val flate: Color = DsSkjoldKonto.secondarySurface
    val ark: Color = lerp(DsSkjoldKonto.secondarySurface, DsSkjoldKonto.secondaryText, 0.06f)
    val tekst: Color = DsSkjoldKonto.secondaryText
    val gull: Color = DsSkjoldKonto.fillStart
    val gull2: Color = DsSkjoldKonto.fillEnd
    val paaGull: Color = DsSkjoldKonto.onFill
    val skrift: FontFamily = FontFamily.Default
    val tittelVekt: FontWeight = FontWeight.Bold
}

/** Bevegelse fra tokenene (DsMotion, docs/bevegelse.md). */
private object HenM {
    const val RASK: Int = DsMotion.FAST
    const val NORMAL: Int = DsMotion.NORMAL
    const val SIDE: Int = DsMotion.PAGE
    const val REDUSERT: Int = DsMotion.REDUCED_FADE
    const val TRYKK_NED: Int = DsMotion.PRESS
    const val SKALA_INN: Float = DsMotion.SCALE_SHEET
    const val TRYKK: Float = DsMotion.SCALE_PRESS
    val Inn: Easing = DsMotion.EmphasizedEasing
    val Ut: Easing = DsMotion.ExitEasing
    fun <T> fjaer(): AnimationSpec<T> = DsMotion.spring()
}

/*
 * «Hva er nytt»: arket som forteller om nyheter én gang etter en oppdatering (lista er shared/hva-er-nytt.json, reglene :felles HvaErNytt.kt og lagringen HvaErNyttLager.kt).
 * Samme utseende og oppførsel som i Skjold Notat og de andre Skjold-appene (docs/nyheter.md):
 * mørk flate, tegning på gull øverst, tittel og tekst, prikker og en gull knapp («Neste» / «Skjønner»).
 * Telefon: legger seg nederst i nesten full høyde og dras ned for å lukkes. Bredt vindu (nettbrett): står midt på skjermen.
 * Bla sideveis med fingeren (motstand i endene) eller med knappen. Tilbake lukker arket.
 * Farger og bevegelse fra appens tokens (DsSkjoldKonto og DsMotion). «Fjern animasjoner» gir bare korte toninger.
 */
@Composable
fun HvaErNyttArk(nyheter: List<Nyhet>, appNavn: String, onFerdig: () -> Unit) {
    if (nyheter.isEmpty()) return
    val rolig = henRolig()
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    var i by remember { mutableIntStateOf(0) }
    var retning by remember { mutableIntStateOf(1) }
    var lukker by remember { mutableStateOf(false) }
    var dx by remember { mutableFloatStateOf(0f) }
    var dy by remember { mutableFloatStateOf(0f) }
    val vist = remember { Animatable(0f) }
    val siste = i >= nyheter.size - 1
    val n = nyheter[min(i, nyheter.size - 1)]

    LaunchedEffect(Unit) { vist.animateTo(1f, tween(if (rolig) HenM.REDUSERT else HenM.SIDE, easing = HenM.Inn)) }
    fun bla(d: Int) {
        val ny = (i + d).coerceIn(0, nyheter.size - 1)
        if (ny == i) return
        retning = if (ny > i) 1 else -1
        i = ny
        view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
    }
    fun lukk() {
        if (lukker) return
        lukker = true
        scope.launch {
            vist.animateTo(0f, tween(if (rolig) HenM.REDUSERT else HenM.NORMAL, easing = HenM.Ut))
            onFerdig()
        }
    }
    BackHandler { lukk() }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val bred = maxWidth >= 700.dp
        val hoyde = constraints.maxHeight.toFloat()
        // Bakgrunnen toner inn og lukker arket ved trykk.
        Box(
            Modifier.fillMaxSize().graphicsLayer { alpha = vist.value }.background(HenF.flate.copy(alpha = 0.55f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { lukk() },
        )
        val plass = if (bred) {
            Modifier.align(Alignment.Center).width(min(maxWidth.value - 32f, 440f).dp).height(min(maxHeight.value - 64f, 720f).dp)
                .graphicsLayer {
                    alpha = vist.value
                    val s = if (rolig) 1f else HenM.SKALA_INN + (1f - HenM.SKALA_INN) * vist.value
                    scaleX = s; scaleY = s
                }
        } else {
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(start = 8.dp, end = 8.dp, top = 14.dp, bottom = 8.dp)
                .graphicsLayer {
                    if (rolig) alpha = vist.value else translationY = (1f - vist.value) * (hoyde + 40f) + dy
                }
        }
        Column(
            plass
                .shadow(24.dp, RoundedCornerShape(40.dp))
                .clip(RoundedCornerShape(40.dp))
                .background(HenF.ark)
                .border(0.5.dp, HenF.tekst.copy(alpha = 0.08f), RoundedCornerShape(40.dp))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { }
                .semantics { contentDescription = "Nytt i $appNavn" }
                // Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned, telefon).
                .pointerInput(bred, nyheter.size, rolig) {
                    awaitEachGesture {
                        val ned = awaitFirstDown(requireUnconsumed = false)
                        val fart = VelocityTracker()
                        fart.addPosition(ned.uptimeMillis, ned.position)
                        var modus = 0 // 0 ukjent, 1 bla, 2 lukk, 3 ingenting
                        var sum = Offset.Zero
                        while (true) {
                            val e = awaitPointerEvent()
                            val c = e.changes.firstOrNull { it.id == ned.id } ?: break
                            if (!c.pressed) break
                            sum += c.positionChange()
                            fart.addPosition(c.uptimeMillis, c.position)
                            if (modus == 0 && sum.getDistance() > viewConfiguration.touchSlop) {
                                modus = if (abs(sum.x) > abs(sum.y)) 1 else if (!bred && sum.y > 0) 2 else 3
                            }
                            if (modus == 1 || modus == 2) c.consume()
                            if (rolig) continue
                            if (modus == 1) {
                                val kant = (sum.x > 0 && i == 0) || (sum.x < 0 && i >= nyheter.size - 1)
                                dx = if (kant) sign(sum.x) * henGummi(abs(sum.x), 50f * density) else sum.x
                            } else if (modus == 2) {
                                dy = if (sum.y >= 0) sum.y else -henGummi(-sum.y, 30f * density)
                            }
                        }
                        val v = fart.calculateVelocity()
                        val grense = 60f * density
                        when (modus) {
                            1 -> {
                                val d = if ((sum.x < -grense || v.x < -450f * density) && i < nyheter.size - 1) 1
                                else if ((sum.x > grense || v.x > 450f * density) && i > 0) -1 else 0
                                if (d != 0) { dx = 0f; bla(d) } else if (dx != 0f) scope.launch {
                                    animate(dx, 0f, animationSpec = HenM.fjaer()) { verdi, _ -> dx = verdi }
                                }
                            }
                            2 -> {
                                if (sum.y > min(140f * density, hoyde * 0.3f) || (v.y > 550f * density && sum.y > 10f * density)) {
                                    lukk()
                                    if (!rolig) scope.launch { animate(dy, hoyde, animationSpec = tween(HenM.NORMAL, easing = HenM.Ut)) { verdi, _ -> dy = verdi } }
                                } else if (dy != 0f) scope.launch {
                                    animate(dy, 0f, animationSpec = HenM.fjaer()) { verdi, _ -> dy = verdi }
                                }
                            }
                        }
                    }
                },
        ) {
            AnimatedContent(
                targetState = i,
                transitionSpec = {
                    if (rolig) fadeIn(tween(HenM.REDUSERT)) togetherWith fadeOut(tween(HenM.REDUSERT))
                    else (slideInHorizontally(tween(HenM.NORMAL, easing = HenM.Inn)) { w -> retning * w / 6 } + fadeIn(tween(HenM.NORMAL, easing = HenM.Inn))) togetherWith
                        fadeOut(tween(HenM.RASK, easing = HenM.Ut))
                },
                modifier = Modifier.weight(1f).fillMaxWidth().graphicsLayer {
                    translationX = dx
                    alpha = 1f - min(0.5f, abs(dx) / (400f * density))
                },
                label = "hvaErNytt",
            ) { k ->
                HenSide(nyheter[min(k, nyheter.size - 1)], appNavn)
            }
            if (nyheter.size > 1) {
                Row(Modifier.fillMaxWidth().padding(top = 14.dp), horizontalArrangement = Arrangement.Center) {
                    nyheter.forEachIndexed { k, _ ->
                        val s by animateFloatAsState(if (k == i) 1.25f else 1f, if (rolig) tween(0) else tween(HenM.NORMAL, easing = HenM.Inn), label = "prikk")
                        Box(
                            Modifier.padding(4.dp).size(7.dp).graphicsLayer { scaleX = s; scaleY = s }
                                .clip(CircleShape).background(if (k == i) HenF.tekst else HenF.tekst.copy(alpha = 0.24f))
                                .clickable(role = Role.Button) { bla(k - i) }
                                .semantics { contentDescription = "Nyhet ${k + 1} av ${nyheter.size}" },
                        )
                    }
                }
            }
            val kilde = remember { MutableInteractionSource() }
            val trykket by kilde.collectIsPressedAsState()
            val ks by animateFloatAsState(
                if (trykket && !rolig) HenM.TRYKK else 1f,
                if (trykket) tween(HenM.TRYKK_NED, easing = HenM.Inn) else HenM.fjaer(),
                label = "knapp",
            )
            Box(
                Modifier.padding(start = 22.dp, end = 22.dp, top = 20.dp, bottom = 18.dp).fillMaxWidth().height(56.dp)
                    .graphicsLayer { scaleX = ks; scaleY = ks; alpha = if (trykket && rolig) 0.85f else 1f }
                    .clip(RoundedCornerShape(28.dp))
                    .background(Brush.verticalGradient(listOf(HenF.gull, HenF.gull2)))
                    .clickable(interactionSource = kilde, indication = null, role = Role.Button) {
                        if (siste) lukk() else bla(1)
                    },
                contentAlignment = Alignment.Center,
            ) {
                Text(if (siste) "Skjønner" else "Neste", style = TextStyle(fontFamily = HenF.skrift, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, color = HenF.paaGull))
            }
        }
    }
}

@Composable
private fun HenSide(n: Nyhet, appNavn: String) {
    Column(Modifier.fillMaxSize()) {
        Box(
            Modifier.weight(1f).fillMaxWidth().padding(10.dp).clip(RoundedCornerShape(32.dp))
                .background(Brush.linearGradient(listOf(HenF.gull, HenF.gull2))),
            contentAlignment = Alignment.Center,
        ) {
            HvaErNyttTegning(n.illustrasjon, Modifier.widthIn(max = 240.dp).fillMaxWidth(0.62f).aspectRatio(1f))
            Row(Modifier.align(Alignment.TopStart).padding(start = 20.dp, top = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(26.dp).clip(CircleShape).background(HenF.flate), contentAlignment = Alignment.Center) { HenMerke() }
                Text(
                    "Nytt i $appNavn" + if (n.versjon.isBlank()) "" else " ${n.versjon}",
                    Modifier.padding(start = 8.dp),
                    style = TextStyle(fontFamily = HenF.skrift, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = HenF.paaGull),
                )
            }
        }
        Column(Modifier.fillMaxWidth().padding(start = 28.dp, end = 28.dp, top = 14.dp)) {
            Text(n.tittel, style = TextStyle(fontFamily = HenF.skrift, fontWeight = HenF.tittelVekt, fontSize = 24.sp, lineHeight = 29.sp, color = HenF.tekst))
            Text(
                n.tekst,
                Modifier.padding(top = 10.dp),
                style = TextStyle(fontFamily = HenF.skrift, fontSize = 17.sp, lineHeight = 24.sp, color = HenF.tekst.copy(alpha = 0.62f)),
            )
        }
    }
}

/** Skjold-kontomerket i liten størrelse: fem stolper som henger fra en felles topp, den midterste i gull. */
@Composable
private fun HenMerke() {
    Canvas(Modifier.size(12.dp, 9.dp)) {
        val k = size.height / 117.65f
        listOf(0f to 58.82f, 36.76f to 88.24f, 73.53f to 117.65f, 110.29f to 88.24f, 147.06f to 58.82f).forEachIndexed { n, (x, h) ->
            drawRoundRect(if (n == 2) HenF.gull else HenF.tekst, Offset(x * k, 0f), Size(22.06f * k, h * k), CornerRadius(11.03f * k, 11.03f * k))
        }
    }
}

/** Motstand forbi kanten: jo lenger du drar, jo mindre flytter det seg. */
private fun henGummi(d: Float, maks: Float): Float = maks * (1f - 1f / (d / maks * 0.55f + 1f))

/** «Fjern animasjoner» i systemet (animasjonsskala 0): bare korte toninger. */
@Composable
private fun henRolig(): Boolean {
    val ctx = LocalContext.current
    return remember(ctx) {
        runCatching { android.provider.Settings.Global.getFloat(ctx.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }.getOrDefault(false)
    }
}

/* ---------------- Tegningene ---------------- */
// Egne, enkle motiver i Skjold-stil, tegnet i et rutenett på 240 × 240 (samme som de andre klientene).
// m = mørk flate, m2 = litt lysere mørk, l = lys tekst, g = gull.

@Composable
fun HvaErNyttTegning(navn: String, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val s = min(size.width, size.height) / 240f
        translate((size.width - 240f * s) / 2f, (size.height - 240f * s) / 2f) {
            HenTegner(this, s).tegn(navn)
        }
    }
}

private class HenTegner(private val d: DrawScope, private val s: Float) {
    private val m = HenF.flate
    private val l = HenF.tekst
    private val g = HenF.gull

    private fun rr(x: Float, y: Float, w: Float, h: Float, r: Float, c: Color, o: Float = 1f) =
        d.drawRoundRect(c.copy(alpha = c.alpha * o), Offset(x * s, y * s), Size(w * s, h * s), CornerRadius(r * s, r * s))
    private fun rr2(x: Float, y: Float, w: Float, h: Float, r: Float) { rr(x, y, w, h, r, m); rr(x, y, w, h, r, l, 0.16f) }
    private fun sirkel(x: Float, y: Float, r: Float, c: Color, o: Float = 1f) = d.drawCircle(c.copy(alpha = c.alpha * o), r * s, Offset(x * s, y * s))
    private fun strek(c: Color, bredde: Float, vararg p: Pair<Float, Float>) {
        val sti = Path().apply { p.forEachIndexed { k, (x, y) -> if (k == 0) moveTo(x * s, y * s) else lineTo(x * s, y * s) } }
        d.drawPath(sti, c, style = Stroke(width = bredde * s, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
    private fun skraa(x: Float, y: Float, w: Float, h: Float, grader: Float, c: Color) =
        d.rotate(grader, Offset((x + w / 2) * s, (y + h / 2) * s)) { drawRoundRect(c, Offset(x * s, y * s), Size(w * s, h * s), CornerRadius(w / 2 * s, w / 2 * s)) }

    fun tegn(navn: String) {
        when (navn) {
            "skjold-konto" -> {
                rr(40f, 34f, 160f, 176f, 28f, m)
                rr2(58f, 62f, 124f, 24f, 12f); sirkel(72f, 74f, 5f, g); rr(84f, 71f, 58f, 6f, 3f, l, 0.55f)
                rr2(58f, 96f, 124f, 24f, 12f); sirkel(72f, 108f, 5f, g); rr(84f, 105f, 40f, 6f, 3f, l, 0.55f)
                rr(58f, 144f, 124f, 42f, 21f, g)
                listOf(103f to 10f, 111f to 15f, 119f to 20f, 127f to 15f, 135f to 10f).forEach { (x, h) -> rr(x, 156f, 5f, h, 2.5f, m) }
            }
            "bevegelse" -> {
                rr(26f, 74f, 112f, 88f, 20f, l, 0.16f)
                rr(50f, 74f, 112f, 88f, 20f, l, 0.32f)
                rr(80f, 64f, 128f, 108f, 22f, m)
                rr(100f, 86f, 56f, 10f, 5f, g); rr(100f, 108f, 88f, 7f, 3.5f, l, 0.6f); rr(100f, 124f, 64f, 7f, 3.5f, l, 0.6f)
                sirkel(176f, 190f, 30f, m, 0.18f); sirkel(176f, 190f, 16f, m)
            }
            "vaer" -> {
                sirkel(150f, 82f, 34f, l)
                sirkel(96f, 132f, 30f, m); sirkel(132f, 118f, 38f, m); sirkel(168f, 138f, 26f, m); rr(66f, 132f, 128f, 32f, 16f, m)
                listOf(92f to 178f, 118f to 188f, 144f to 178f, 170f to 188f).forEach { (x, y) -> skraa(x, y, 6f, 20f, 14f, l) }
            }
            "invitasjon" -> {
                rr(40f, 80f, 156f, 110f, 18f, m)
                strek(l, 7f, 48f to 92f, 118f to 142f, 188f to 92f)
                sirkel(186f, 78f, 28f, l)
                strek(m, 7f, 173f to 78f, 182f to 87f, 199f to 69f)
            }
            "familieplan" -> {
                rr(28f, 52f, 184f, 140f, 24f, m); rr(48f, 72f, 72f, 10f, 5f, g)
                for (k in 0 until 7) rr2(48f + k * 21f, 98f, 16f, 76f, 8f)
                listOf(Triple(56f, 112f, g), Triple(77f, 140f, l), Triple(119f, 118f, g), Triple(140f, 156f, l), Triple(182f, 128f, g)).forEach { (x, y, c) -> sirkel(x, y, 6f, c) }
            }
            else -> {
                sirkel(120f, 120f, 60f, m)
                listOf(92f to 20f, 106f to 30f, 120f to 40f, 134f to 30f, 148f to 20f).forEach { (x, h) -> rr(x - 5f, 100f, 10f, h, 5f, if (x == 120f) g else l) }
            }
        }
    }
}
