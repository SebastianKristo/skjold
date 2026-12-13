package no.skjold.app.ui

import android.content.Context
import android.view.HapticFeedbackConstants
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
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
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.SoraFamily
import kotlin.math.abs
import kotlin.math.min

/*
 * «Hva er nytt i Skjold Media»: nyhetene som vises i et ark etter en oppdatering (media/docs/nyheter.md).
 *
 * Slik legger du til en nyhet:
 * 1. Legg den øverst i [Nyheter.alle]. `id` må være unik og aldri endres (den lagres som sett på enheten).
 * 2. Bruk samme id på web (web/src/nyheter/nyheter.ts) og i Apple-appen (apps/apple/Shared/App/Nyheter.swift)
 *    hvis nyheten gjelder der også.
 * 3. `tegning` er navnet på en tegning i [tegn] nederst i filen. Lag en ny der, eller bruk en som finnes.
 * Listen gjelder telefon og nettbrett (Android TV har ikke arket). Bare skriv om ting som finnes. Korte setninger.
 */

data class Nyhet(val id: String, val tittel: String, val tekst: String, val tegning: String)

object Nyheter {
    val alle = listOf(
        Nyhet(
            id = "android-store-skjermer",
            tittel = "Bedre på store skjermer",
            tekst = "På nettbrett og sammenleggbare telefoner er spilleren ikke lenger låst til liggende. Står telefonen halvveis åpen, legger videoen seg over bretten.",
            tegning = "brett",
        ),
        Nyhet(
            id = "logg-inn-med-skjold",
            tittel = "Logg inn med Skjold",
            tekst = "Innloggingen har fått knappen «Logg inn med Skjold». Har serveren slått det på, bruker du Skjold-kontoen din i stedet for et eget passord.",
            tegning = "innlogging",
        ),
        Nyhet(
            id = "oppsettveiviser",
            tittel = "Oppsettveiviser for serveren",
            tekst = "Er du administrator, går veiviseren gjennom serveren steg for steg: avspilling, biblioteker, metadata og tilgang. Du kan kjøre den igjen fra innstillingene for serveren.",
            tegning = "veiviser",
        ),
        Nyhet(
            id = "mykere-bevegelser",
            tittel = "Mykere bevegelser",
            tekst = "Knapper og kort gir litt etter når du trykker. Ark og menyer glir mykt inn og ut. Har du slått av animasjoner, blir det bare en rolig toning.",
            tegning = "bevegelse",
        ),
    )

    private const val FIL = "skjold_nyheter"
    private const val SETT = "sett"

    private fun prefs(context: Context) = context.getSharedPreferences(FIL, Context.MODE_PRIVATE)
    private fun sett(context: Context): Set<String>? = prefs(context).getStringSet(SETT, null)

    /**
     * Kalles én gang ved oppstart (MainActivity), før appen lagrer noe. [fantesFraFor] = appen var i bruk før
     * (en lagret server). Ny installasjon: alt regnes som sett, så arket ikke vises.
     */
    fun start(context: Context, fantesFraFor: Boolean) {
        if (sett(context) != null) return
        val ids = if (fantesFraFor) emptySet() else alle.map { it.id }.toSet()
        prefs(context).edit().putStringSet(SETT, ids).apply()
    }

    /** Nyhetene brukeren ikke har sett ennå. */
    fun usette(context: Context): List<Nyhet> {
        val sett = sett(context) ?: return emptyList()
        return alle.filter { it.id !in sett }
    }

    fun merkSett(context: Context, ids: List<String>) {
        val sett = (sett(context) ?: emptySet()).toMutableSet()
        sett.addAll(ids)
        prefs(context).edit().putStringSet(SETT, sett).apply()
    }
}

private val Lys = Color(0xFFF2F2EE)

/**
 * Arket: legger seg nederst i nesten full høyde (på nettbrett høyst 560 dp bredt). Bla med fingeren (motstand i
 * endene), med prikkene eller med «Neste» / «Fortsett». Dra ned eller tilbake lukker. [onFerdig] kalles når arket
 * er lukket, uansett hvordan; da regnes nyhetene som sett.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NyheterArk(nyheter: List<Nyhet>, onFerdig: () -> Unit) {
    if (nyheter.isEmpty()) return
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val reduced = rememberReducedMotion()
    val view = LocalView.current
    val pager = rememberPagerState { nyheter.size }
    val siste = pager.currentPage >= nyheter.size - 1

    // Lett dunk når en ny nyhet legger seg på plass
    LaunchedEffect(pager) {
        snapshotFlow { pager.settledPage }.distinctUntilChanged().drop(1).collect {
            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        }
    }

    fun til(side: Int) {
        val ny = side.coerceIn(0, nyheter.size - 1)
        scope.launch {
            if (reduced) pager.scrollToPage(ny)
            else pager.animateScrollToPage(ny, animationSpec = tween(Motion.ENTER, easing = Motion.EaseOut))
        }
    }

    fun lukk() {
        scope.launch { sheetState.hide() }.invokeOnCompletion { onFerdig() }
    }

    ModalBottomSheet(
        onDismissRequest = onFerdig,
        sheetState = sheetState,
        sheetMaxWidth = 560.dp,
        containerColor = Brand.card,
        contentColor = Lys,
        shape = RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .fillMaxHeight(0.94f)
                .navigationBarsPadding()
                .semantics { contentDescription = "Nytt i Skjold Media" },
        ) {
            HorizontalPager(state = pager, modifier = Modifier.weight(1f).fillMaxWidth()) { side ->
                NyhetSide(
                    nyhet = nyheter[side],
                    modifier = Modifier.graphicsLayer {
                        // Den som glir bort, tones litt ned
                        val avstand = abs((pager.currentPage - side) + pager.currentPageOffsetFraction)
                        alpha = 1f - min(0.5f, avstand)
                    },
                )
            }
            if (nyheter.size > 1) {
                Row(
                    Modifier
                        .align(Alignment.CenterHorizontally)
                        .padding(top = 12.dp),
                    horizontalArrangement = Arrangement.Center,
                ) {
                    nyheter.forEachIndexed { k, _ ->
                        val valgt = k == pager.currentPage
                        val skala by animateFloatAsState(
                            if (valgt && !reduced) 1.3f else 1f,
                            tween(Motion.MEDIUM, easing = Motion.EaseOut),
                            label = "prikk",
                        )
                        Box(
                            Modifier
                                .size(22.dp)
                                .trykkbar(onClickLabel = "Nyhet ${k + 1} av ${nyheter.size}") { til(k) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(
                                Modifier
                                    .size(7.dp)
                                    .graphicsLayer {
                                        scaleX = skala
                                        scaleY = skala
                                    }
                                    .clip(CircleShape)
                                    .background(if (valgt) Brand.goldLight else Lys.copy(alpha = 0.28f)),
                            )
                        }
                    }
                }
            }
            Button(
                onClick = { if (siste) lukk() else til(pager.currentPage + 1) },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 22.dp, end = 22.dp, top = 16.dp, bottom = 18.dp)
                    .height(52.dp),
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(containerColor = Brand.goldLight, contentColor = Brand.background),
            ) {
                Text(
                    if (siste) "Fortsett" else "Neste",
                    fontFamily = SoraFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 16.sp,
                )
            }
        }
    }
}

/** Én nyhet: tegningen øverst, så tittel og tekst. */
@Composable
private fun NyhetSide(nyhet: Nyhet, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxSize()) {
        Box(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(10.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(Brand.background)
                .background(
                    Brush.radialGradient(
                        listOf(Brand.goldLight.copy(alpha = 0.22f), Color.Transparent),
                        center = Offset(Float.POSITIVE_INFINITY, 0f),
                        radius = 900f,
                    ),
                )
                .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(24.dp)),
            contentAlignment = Alignment.Center,
        ) {
            NyhetTegning(nyhet.tegning, Modifier.padding(32.dp).fillMaxSize())
            Text(
                "NYTT I SKJOLD MEDIA",
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(start = 18.dp, top = 16.dp),
                fontFamily = PlexMonoFamily,
                fontWeight = FontWeight.Medium,
                fontSize = 11.sp,
                letterSpacing = 1.sp,
                color = Brand.goldLight,
            )
        }
        Column(Modifier.padding(start = 28.dp, end = 28.dp, top = 6.dp)) {
            Text(
                nyhet.tittel,
                fontFamily = SoraFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = 24.sp,
                lineHeight = 29.sp,
                color = Lys,
            )
            Text(
                nyhet.tekst,
                modifier = Modifier.padding(top = 8.dp),
                fontSize = 16.sp,
                lineHeight = 24.sp,
                color = Lys.copy(alpha = 0.64f),
            )
        }
    }
}

// ---------------------------------------------------------------- tegningene
// Egne, enkle motiver i Skjold-stil (samme som på web, web/src/nyheter/Tegning.tsx). Tegnet i et rom på 240 × 200.

private val Flate = Color(0xFF1C1C1E)
private val Flate2 = Color(0xFF2A2A2C)
private val Flate3 = Color(0xFF3A3A3C)

@Composable
private fun NyhetTegning(navn: String, modifier: Modifier = Modifier) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxWidth().aspectRatio(240f / 200f)) {
            val s = min(size.width / 240f, size.height / 200f)
            translate(left = (size.width - 240f * s) / 2f, top = (size.height - 200f * s) / 2f) {
                scale(s, pivot = Offset.Zero) { tegn(navn) }
            }
        }
    }
}

private fun DrawScope.rr(x: Float, y: Float, w: Float, h: Float, r: Float, farge: Color) =
    drawRoundRect(farge, topLeft = Offset(x, y), size = Size(w, h), cornerRadius = CornerRadius(r, r))

private fun DrawScope.rrStrek(x: Float, y: Float, w: Float, h: Float, r: Float, farge: Color, bredde: Float = 2f) =
    drawRoundRect(farge, topLeft = Offset(x, y), size = Size(w, h), cornerRadius = CornerRadius(r, r), style = Stroke(width = bredde))

private fun linje(vararg punkter: Offset, lukket: Boolean = false) = Path().apply {
    moveTo(punkter[0].x, punkter[0].y)
    for (p in punkter.drop(1)) lineTo(p.x, p.y)
    if (lukket) close()
}

private fun DrawScope.strek(path: Path, farge: Color, bredde: Float = 3f) =
    drawPath(path, farge, style = Stroke(width = bredde, cap = StrokeCap.Round, join = StrokeJoin.Round))

private fun DrawScope.tegn(navn: String) {
    val gull = Brand.gold
    val gullLys = Brand.goldLight
    val dempet = Brand.muted
    val svart = Brand.background
    when (navn) {
        "bevegelse" -> {
            // Et kort som trykkes ned (to omriss bak) og et ark som glir opp
            rrStrek(34f, 40f, 92f, 124f, 14f, dempet.copy(alpha = 0.35f))
            rrStrek(40f, 46f, 80f, 112f, 12f, dempet.copy(alpha = 0.6f))
            rr(46f, 52f, 68f, 100f, 10f, Flate2)
            rr(46f, 52f, 68f, 64f, 10f, gull)
            drawPath(linje(Offset(72f, 74f), Offset(72f, 94f), Offset(89f, 84f), lukket = true), svart)
            rr(54f, 126f, 44f, 6f, 3f, Lys)
            rr(54f, 138f, 30f, 5f, 2.5f, dempet)
            rr(140f, 78f, 72f, 104f, 16f, Flate2)
            rr(166f, 86f, 20f, 4f, 2f, dempet)
            rr(152f, 102f, 48f, 6f, 3f, Lys)
            rr(152f, 114f, 36f, 5f, 2.5f, dempet)
            rr(152f, 154f, 48f, 14f, 7f, gullLys)
            strek(linje(Offset(176f, 66f), Offset(176f, 44f)), gullLys)
            strek(linje(Offset(168f, 52f), Offset(176f, 44f), Offset(184f, 52f)), gullLys)
        }
        "innlogging" -> {
            // Skjold-merket på en knapp, med et felt over
            rr(40f, 36f, 160f, 128f, 20f, Flate2)
            rr(58f, 56f, 124f, 22f, 8f, Flate)
            rrStrek(58f, 56f, 124f, 22f, 8f, dempet.copy(alpha = 0.5f), 1f)
            drawCircle(dempet, radius = 4f, center = Offset(72f, 67f))
            rr(82f, 64f, 54f, 6f, 3f, dempet)
            rr(58f, 96f, 124f, 28f, 14f, Lys)
            val hoyder = floatArrayOf(7f, 11f, 14f, 11f, 7f)
            for (k in 0 until 5) rr(76f + k * 6f, 103f, 4f, hoyder[k], 1f, if (k == 2) gull else svart)
            rr(112f, 107f, 54f, 6f, 3f, svart)
            rr(86f, 138f, 68f, 5f, 2.5f, dempet)
        }
        "veiviser" -> {
            // Steg med haker langs en linje
            rr(30f, 98f, 180f, 4f, 2f, Flate2)
            rr(30f, 98f, 104f, 4f, 2f, gull)
            listOf(44f, 88f, 132f, 176f).forEachIndexed { k, x ->
                drawCircle(if (k < 2) gull else if (k == 2) Flate else Flate2, radius = 15f, center = Offset(x, 100f))
                if (k == 2) drawCircle(gullLys, radius = 15f, center = Offset(x, 100f), style = Stroke(width = 3f))
                if (k < 2) strek(linje(Offset(x - 6f, 100.5f), Offset(x - 2f, 104.5f), Offset(x + 6f, 95.5f)), svart)
            }
            rr(62f, 134f, 116f, 7f, 3.5f, Lys)
            rr(80f, 148f, 80f, 5f, 2.5f, dempet)
            rr(88f, 50f, 64f, 22f, 11f, Flate2)
            rr(100f, 58f, 40f, 6f, 3f, gullLys)
        }
        "brett" -> {
            // Sammenleggbar telefon halvveis åpen: video øverst, kontroller nederst
            drawPath(linje(Offset(60f, 112f), Offset(88f, 30f), Offset(178f, 30f), Offset(150f, 112f), lukket = true), Flate)
            drawPath(linje(Offset(66f, 108f), Offset(91f, 36f), Offset(171f, 36f), Offset(146f, 108f), lukket = true), Color.Black)
            drawPath(linje(Offset(80f, 94f), Offset(98f, 44f), Offset(160f, 44f), Offset(142f, 94f), lukket = true), gull.copy(alpha = 0.9f))
            drawPath(linje(Offset(114f, 62f), Offset(114f, 82f), Offset(128f, 72f), lukket = true), svart)
            rr(60f, 112f, 120f, 66f, 8f, Flate)
            rr(66f, 118f, 108f, 54f, 5f, Flate2)
            rr(76f, 130f, 88f, 4f, 2f, Flate3)
            rr(76f, 130f, 52f, 4f, 2f, gullLys)
            drawCircle(Lys, radius = 8f, center = Offset(120f, 154f))
            rr(117f, 150f, 2.4f, 8f, 1f, svart)
            rr(121f, 150f, 2.4f, 8f, 1f, svart)
            drawCircle(dempet, radius = 4f, center = Offset(96f, 154f))
            drawCircle(dempet, radius = 4f, center = Offset(144f, 154f))
        }
        else -> {
            // Skjold-merket
            val hoyder = floatArrayOf(40f, 60f, 80f, 60f, 40f)
            for (k in 0 until 5) rr(78f + k * 18f, 60f, 12f, hoyder[k], 2f, if (k == 2) gull else Lys)
        }
    }
}
