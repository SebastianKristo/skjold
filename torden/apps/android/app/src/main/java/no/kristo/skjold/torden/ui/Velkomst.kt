package no.kristo.skjold.torden.ui

import android.content.Context
import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.InnloggingKontrakt.Feil
import no.kristo.skjold.torden.data.Innloggingslag
import no.kristo.skjold.torden.data.OsParing
import no.kristo.skjold.torden.data.Tilstand
import no.kristo.skjold.torden.data.Torden
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin

/* ---------------- Skjold Torden: velkomst og «Logg inn med Skjold» ----------------
   Bygd i Compose etter Studio-fasiten (Skjold-OS/Studio/Velkomst.html og Innlogging.html, appen Torden):
   mørk og lys velkomst med overskriften «Været der du er», skyveknappen «Logg inn med Skjold» og
   «Andre måter å komme i gang på». Skyveknappen går til «Finn din Skjold Cloud», der appen pares med
   Skjold OS med en kode som godkjennes i systemnettleseren (data/OsParing.kt).
   Bakgrunnen går helt ut bak statusfeltet og navigasjonslinja. Innholdet holder seg innenfor de trygge områdene. */

/** Fargene for Torden i fasiten: aksent, scene og blekk. */
private object V {
    val aksent = Color(0xFF339CFF)
    val scene = Color(0xFF215892)
    val natt = Color(0xFF090B14)
    val blekk = Color(0xFF11131A)
    val lysArk = Color(0xFFFFFCF8)
    val lysTekst = Color(0xFF141419)
    val lysDempet = Color(0xFF535362)
    val gull = Color(0xFFF0C46A)
    val sol = Color(0xFFFFB12E)
    val sky = Color(0xFFC7E5FF)
    val solLys = Color(0xFFFFDB79)
}

/** Fargene på arkene i fasiten, i lyst og mørkt. */
internal class StudioFarger(val ark: Color, val tekst: Color, val dempet: Color, val felt: Color, val hoved: Color, val paHoved: Color, val aksent: Color)

@Composable
internal fun studioFarger(): StudioFarger = if (isSystemInDarkTheme())
    StudioFarger(Color(0xFF18191E), Color.White, Color(0xFFB5BAC6), Color(0xFF2B2C32), Color(0xFFFAFAFA), Color(0xFF141419), V.aksent)
else StudioFarger(Color.White, Color(0xFF171822), Color(0xFF575866), Color(0xFFEFF0F3), Color(0xFF17181F), Color.White, V.aksent)

/** Innlogging og oppsett: velkomsten først, så paringen eller de andre valgene. */
@Composable
fun Oppkobling() {
    val kontekst = LocalContext.current
    // Rekkefølgen i kontrakten: uten domene kommer velkomsten og domenefeltet. Med domene kommer innloggingsvalgene.
    // En kjent server går rett til «Velkommen tilbake» eller «Opprett konto».
    // Domenet deles mellom Skjold-appene på enheten, og leses før første side tegnes (null til svaret er her).
    val kjentServer = Torden.tilstand != Tilstand.SERVER
    val scope = rememberCoroutineScope()
    var domene by remember { mutableStateOf(if (kjentServer) Innloggingslag.domene(kontekst) else null) }
    var side by rememberSaveable { mutableStateOf(if (kjentServer) "valg" else null) }
    val harDomene = !domene.isNullOrEmpty()
    fun bruk(d: String) {
        val nytt = d.isNotEmpty() && domene.isNullOrEmpty()
        domene = d
        side = when {
            side == null -> if (d.isEmpty()) "velkomst" else "valg"
            // Domenet ble skrevet i en annen Skjold-app i mellomtiden: ikke spør om det her.
            nytt && (side == "velkomst" || side == "domene") -> "valg"
            else -> side
        }
    }
    // Kjører også første gang. Under en innlogging røres ikke domenet.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        if (Innloggingslag.opptatt) { if (domene == null) bruk(Innloggingslag.domene(kontekst)) }
        else scope.launch { bruk(Innloggingslag.oppdaterDomene(kontekst)) }
    }
    when (if (domene == null) null else side) {
        null -> Box(Modifier.fillMaxSize().background(studioFarger().ark))
        "domene", "par" -> {
            BackHandler { side = if (harDomene) "valg" else "velkomst" }
            androidx.compose.runtime.key(side) {
                SkjoldServerSide(
                    tilbake = { side = if (harDomene) "valg" else "velkomst" }, lokal = { side = "lokal" },
                    ferdig = { domene = Innloggingslag.domene(kontekst); side = "valg" }, par = side == "par",
                )
            }
        }
        "valg", "lokal" -> {
            BackHandler(enabled = !harDomene) { side = "velkomst" }
            // «lokal» starter på «Bruk lokal server». Nøkkelen gir en ny skjerm når startsiden byttes.
            androidx.compose.runtime.key(side) {
                InnloggingSkjerm(
                    tilbake = if (harDomene) null else ({ side = "velkomst" }), start = if (side == "lokal") "lokal" else "start",
                    skjoldServer = { side = "domene" }, par = { side = if (harDomene) "par" else "domene" }, harDomene = harDomene,
                )
            }
        }
        else -> Velkomst(skjold = { side = "domene" }, andre = { side = "valg" })
    }
}

// ── velkomsten ───────────────────────────────────────────────────────────────

@Composable
fun Velkomst(skjold: () -> Unit, andre: () -> Unit) {
    val mork = isSystemInDarkTheme()
    val pa = animasjonerPa()
    val puls = rememberInfiniteTransition(label = "velkomst")
    val pust by puls.animateFloat(0f, 1f, infiniteRepeatable(tween(7000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "pust")
    val driv by puls.animateFloat(0f, 1f, infiniteRepeatable(tween(5000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "driv")
    val p = if (pa) pust else 0f
    val d = if (pa) driv else 0.5f

    Box(Modifier.fillMaxSize().background(if (mork) V.natt else V.lysArk)) {
        if (mork) Canvas(Modifier.fillMaxSize()) {
            // linear-gradient(170deg, natt, scene 65 %, natt) og et lysskjær i appfargen som puster.
            drawRect(Brush.verticalGradient(0f to V.natt, 0.65f to V.scene, 1f to V.natt))
            val senter = Offset(size.width * (0.6f - 0.07f * p), size.height * (0.62f + 0.05f * p))
            drawRect(Brush.radialGradient(listOf(V.aksent.copy(alpha = 0.52f * (1f - 0.27f * p)), Color.Transparent),
                center = senter, radius = size.minDimension * 0.62f * (1f + 0.13f * p)))
        }
        BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing), contentAlignment = Alignment.TopCenter) {
            val b = minOf(maxWidth, 460.dp)
            val h = maxHeight
            if (mork) Column(Modifier.width(b).fillMaxSize().padding(horizontal = b * 0.06f)) {
                Spacer(Modifier.height(b * 0.05f))
                Merkerad(b * 0.09f, Color.White)
                Spacer(Modifier.height(b * 0.07f))
                Overskrift(b * 0.88f)
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                    Ark(minOf(b * 0.55f, h * 0.26f), d)
                }
                Tekstknapp("Andre måter å komme i gang på", Color.White, andre)
                Spacer(Modifier.height(8.dp))
                Skyveknapp(b * 0.88f, Color.White.copy(alpha = 0.2f), Color.White, skjold)
                Spacer(Modifier.height(b * 0.06f))
            } else Column(Modifier.width(b).fillMaxSize()) {
                // Lys: bildet øverst i appfargen, så teksten, skyveknappen og de andre valgene.
                val bilde = minOf(b * 1.05f, h * 0.5f)
                Box(
                    Modifier.fillMaxWidth().height(bilde).padding(horizontal = 8.dp)
                        .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp, bottomStart = b * 0.09f, bottomEnd = b * 0.09f))
                        .background(Brush.linearGradient(listOf(V.aksent, lerp(V.aksent, V.scene, 0.4f)))),
                    contentAlignment = Alignment.Center,
                ) {
                    Ark(minOf(b * 0.5f, bilde * 0.5f), d)
                    Row(
                        Modifier.align(Alignment.TopStart).padding(b * 0.05f).background(V.blekk.copy(alpha = 0.92f), CircleShape)
                            .padding(start = 8.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) { Merkerad(b * 0.07f, Color.White, liten = true) }
                }
                Column(Modifier.weight(1f).fillMaxWidth().padding(horizontal = b * 0.06f), verticalArrangement = Arrangement.Center) {
                    Text("Været der du er", style = sora(34.sp, FontWeight.SemiBold, V.lysTekst).copy(letterSpacing = (-1.4).sp, lineHeight = 36.sp),
                        modifier = Modifier.semantics { heading() })
                    Spacer(Modifier.height(10.dp))
                    Text("Se været nå og planlegg dagen time for time.", style = sora(15.sp, farge = V.lysDempet).copy(lineHeight = 22.sp))
                }
                Box(Modifier.padding(horizontal = b * 0.06f)) { Skyveknapp(b * 0.88f, Color(0xFF202127), Color.White, skjold) }
                Tekstknapp("Andre måter å komme i gang på", V.lysTekst, andre)
                Spacer(Modifier.height(b * 0.03f))
            }
        }
    }
}

/** Merket (sol og sky) og appnavnet. */
@Composable
private fun Merkerad(storrelse: Dp, farge: Color, liten: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clearAndSetSemantics { contentDescription = "Skjold Torden" }) {
        Canvas(Modifier.size(storrelse)) { tordenMerke() }
        Spacer(Modifier.width(if (liten) 6.dp else 8.dp))
        Text("Torden", style = sora(if (liten) 17.sp else 21.sp, FontWeight.SemiBold, farge).copy(letterSpacing = (-0.6).sp))
    }
}

/** Sola og skya fra oppstarten (viewBox 0 0 100 100). */
private fun DrawScope.tordenMerke() {
    val u = size.minDimension / 100f
    drawCircle(V.sol, 16 * u, Offset(35 * u, 35 * u))
    drawRoundRect(V.sky, Offset(22 * u, 56 * u), Size(58 * u, 20 * u), CornerRadius(10 * u))
    drawCircle(V.sky, 13 * u, Offset(38 * u, 58 * u))
    drawCircle(V.sky, 17 * u, Offset(55 * u, 51 * u))
    drawCircle(V.sky, 11 * u, Offset(70 * u, 61 * u))
}

/** «Været ☀ / ☂ der du / er» med pillene fra fasiten. Pynteskrift: størrelsen følger bredden, ikke tekststørrelsen. */
@Composable
private fun Overskrift(bredde: Dp) {
    val tett = LocalDensity.current
    val skrift = with(tett) { (bredde * 0.16f).toSp() }
    val pille = bredde * 0.148f
    val stil = sora(skrift, FontWeight.SemiBold).copy(letterSpacing = skrift * -0.06f, lineHeight = skrift * 1.07f)
    Column(Modifier.clearAndSetSemantics { contentDescription = "Været der du er"; heading() }, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(bredde * 0.034f)) {
            Text("Været", style = stil, maxLines = 1, softWrap = false)
            Box(Modifier.size(bredde * 0.35f, pille).background(Color(0xFFF8F6FF), CircleShape), contentAlignment = Alignment.Center) {
                GlyfIkon(Glyf.SOL, pille * 0.62f, V.blekk)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(bredde * 0.034f)) {
            Box(Modifier.size(pille).background(V.aksent, CircleShape), contentAlignment = Alignment.Center) {
                GlyfIkon(Glyf.PARAPLY, pille * 0.58f, V.blekk)
            }
            Text("der du", style = stil, maxLines = 1, softWrap = false)
        }
        Text("er", style = stil, maxLines = 1, softWrap = false)
    }
}

/** Arket som svever: «☀ 18°» og fire linjer, med et ark i appfargen bak. */
@Composable
private fun Ark(bredde: Dp, driv: Float) {
    val hoyde = bredde * 0.98f
    Box(
        Modifier.size(bredde * 1.2f, hoyde * 1.15f)
            .graphicsLayer { translationY = (0.02f - 0.04f * driv) * bredde.toPx() * 1.8f; rotationZ = -4f + 7f * driv }
            .clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(bredde, hoyde).rotate(9f).background(V.aksent.copy(alpha = 0.24f), RoundedCornerShape(bredde * 0.09f)))
        Column(
            Modifier.size(bredde, hoyde).rotate(-8f).background(Color.White, RoundedCornerShape(bredde * 0.09f)).padding(bredde * 0.11f),
            verticalArrangement = Arrangement.spacedBy(bredde * 0.07f),
        ) {
            val tett = LocalDensity.current
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(bredde * 0.06f)) {
                GlyfIkon(Glyf.SOL, bredde * 0.13f, Color(0xFF161728))
                Text("18°", style = sora(with(tett) { (bredde * 0.12f).toSp() }, FontWeight.SemiBold, Color(0xFF161728)))
            }
            for (andel in listOf(1f, 0.77f, 1f, 0.55f)) {
                Box(Modifier.fillMaxWidth(andel).height(bredde * 0.045f).background(Color(0x31191726), CircleShape))
            }
        }
    }
}

/** Skjold-merket i knappen: fem staver, den midterste i gull. */
@Composable
internal fun Kontomerke(hoyde: Dp, farge: Color) {
    Canvas(Modifier.size(hoyde * (169.12f / 117.65f), hoyde)) {
        val sk = size.height / 117.65f
        listOf(58.82f, 88.24f, 117.65f, 88.24f, 58.82f).forEachIndexed { i, h ->
            drawRoundRect(if (i == 2) V.gull else farge, Offset(i * 36.765f * sk, 0f), Size(22.06f * sk, h * sk), CornerRadius(11.03f * sk))
        }
    }
}

/** Skyveknappen. Dra håndtaket minst 80 % av veien, eller trykk på den. */
@Composable
private fun Skyveknapp(bredde: Dp, spor: Color, pil: Color, ferdig: () -> Unit) {
    val tett = LocalDensity.current
    val haptikk = LocalHapticFeedback.current
    val pa = animasjonerPa()
    val hoyde = (bredde * 0.19f).coerceIn(56.dp, 70.dp)
    val luft = 5.dp
    val handtak = (bredde - luft * 2) * 0.72f
    val vei = with(tett) { (bredde - luft * 2 - handtak).toPx() }
    var dratt by remember { mutableFloatStateOf(0f) }
    var hakk by remember { mutableIntStateOf(0) }
    val hint = rememberInfiniteTransition(label = "hint")
    val t by hint.animateFloat(0f, 1f, infiniteRepeatable(tween(2300, easing = LinearEasing)), label = "t")
    val andel = (dratt / vei).coerceIn(0f, 1f)

    Box(
        Modifier.width(bredde).height(hoyde).background(spor, CircleShape)
            .then(if (hakk == 3) Modifier.border(2.dp, Color.White.copy(alpha = 0.52f), CircleShape) else Modifier)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClickLabel = "Logg inn med Skjold", onClick = ferdig)
            .pointerInput(vei) {
                detectHorizontalDragGestures(
                    onDragStart = { dratt = 0f; hakk = 0 },
                    onDragEnd = {
                        val fullfort = dratt >= vei * 0.8f
                        dratt = 0f; hakk = 0
                        if (fullfort) ferdig()
                    },
                    onDragCancel = { dratt = 0f; hakk = 0 },
                ) { _, dx ->
                    dratt = (dratt + dx).coerceIn(0f, vei)
                    val a = dratt / vei
                    val ny = when { a >= 0.8f -> 3; a >= 0.48f -> 2; a >= 0.16f -> 1; else -> 0 }
                    if (ny > hakk) {
                        hakk = ny
                        haptikk.performHapticFeedback(if (ny == 3) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove)
                    }
                }
            }
            .padding(luft),
        contentAlignment = Alignment.CenterStart,
    ) {
        // Tre piler til høyre. De blinker etter tur til du drar, og følger hånden mens du drar.
        Row(Modifier.align(Alignment.CenterEnd).padding(end = 18.dp).clearAndSetSemantics { }, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            for (i in 0..2) {
                val fase = ((andel - i * 0.24f) / 0.32f).coerceIn(0f, 1f)
                val lys = if (!pa) 0.8f else {
                    val x = ((t - i * 0.078f) % 1f + 1f) % 1f
                    if (x < 0.34f) 0.42f + 0.58f * sin(x / 0.34f * PI).toFloat() else 0.42f
                }
                Canvas(Modifier.size(11.dp).graphicsLayer {
                    alpha = if (dratt > 0f) 1f - fase * fase else lys
                    translationX = fase * 8.dp.toPx()
                    val s = 1f + 0.24f * sin(fase * PI).toFloat() - 0.4f * fase
                    scaleX = s; scaleY = s
                }) {
                    val w = size.width
                    val strek = w * 0.22f
                    drawLine(pil, Offset(w * 0.3f, w * 0.12f), Offset(w * 0.74f, w * 0.5f), strek, StrokeCap.Round)
                    drawLine(pil, Offset(w * 0.74f, w * 0.5f), Offset(w * 0.3f, w * 0.88f), strek, StrokeCap.Round)
                }
            }
        }
        Row(
            Modifier.offset { IntOffset(dratt.roundToInt(), 0) }.width(handtak).fillMaxSize().background(Color.White, CircleShape),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
        ) {
            Kontomerke(18.dp, Color(0xFF111219))
            Spacer(Modifier.width(9.dp))
            Text("Logg inn med Skjold", style = sora(16.sp, FontWeight.SemiBold, Color(0xFF101014)).copy(letterSpacing = (-0.5).sp), maxLines = 1)
        }
    }
}

@Composable
internal fun Tekstknapp(tekst: String, farge: Color, handling: () -> Unit) {
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = handling), contentAlignment = Alignment.Center) {
        Text(tekst, style = sora(15.sp, FontWeight.SemiBold, farge), textAlign = TextAlign.Center)
    }
}

// ── «Finn din Skjold Cloud» og koden ─────────────────────────────────────────

/**
 * «Finn din Skjold Cloud»: Skjold-domenet (F5), og med [par] koden som godkjennes i nettleseren (F1).
 * Ingen passord skrives her. Domenet lagres av innloggingslaget.
 */
@Composable
fun SkjoldServerSide(tilbake: () -> Unit, lokal: () -> Unit, ferdig: () -> Unit, par: Boolean = false) {
    val kontekst = LocalContext.current
    val fokus = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    val mork = isSystemInDarkTheme()
    val ark = if (mork) Color(0xFF18191E) else Color.White
    val tekst = if (mork) Color.White else Color(0xFF171822)
    val dempet = if (mork) Color(0xFFB5BAC6) else Color(0xFF575866)
    val felt = if (mork) Color(0xFF2B2C32) else Color(0xFFEFF0F3)
    val hoved = if (mork) Color(0xFFFAFAFA) else Color(0xFF17181F)
    val paHoved = if (mork) Color(0xFF141419) else Color.White

    var adresse by rememberSaveable { mutableStateOf(Innloggingslag.domene(kontekst)) }
    var feil by remember { mutableStateOf<String?>(null) }
    var arbeider by remember { mutableStateOf(false) }
    var utfordring by remember { mutableStateOf<OsParing.Utfordring?>(null) }
    var apnet by remember { mutableStateOf(false) }
    var igjen by remember { mutableIntStateOf(0) }
    var jobb by remember { mutableStateOf<Job?>(null) }

    fun avbryt() {
        Innloggingslag.avbrytParing()
        jobb?.cancel(); jobb = null
        utfordring = null; apnet = false; arbeider = false
    }

    fun fortsett() {
        if (arbeider) return
        if (Innloggingslag.settDomene(kontekst, adresse) == null) { feil = innloggingsmelding(Feil.UGYLDIG_ADRESSE); return }
        fokus.clearFocus()
        feil = null
        if (!par) { ferdig(); return }
        arbeider = true
        jobb = scope.launch {
            try {
                val (u, start) = Innloggingslag.startParing(kontekst)
                if (u == null) { feil = innloggingsmelding(start.feil ?: return@launch); return@launch }
                utfordring = u; apnet = false; arbeider = false
                while (true) {
                    igjen = u.sekunderIgjen
                    if (igjen > 0) delay(if (apnet) 2400 else 500)
                    // Spør først når brukeren har åpnet Skjold OS for å godkjenne koden. Etter fristen er svaret «utløpt».
                    if (!apnet && u.sekunderIgjen > 0) continue
                    val svar = Innloggingslag.hentParing(u)
                    if (svar.venter) continue
                    // «Lagring feilet» betyr innlogget, men bare til appen lukkes. Si fra, og la appen gå videre.
                    if (svar.feil == Feil.LAGRING_FEILET) { Torden.vis(innloggingsmelding(Feil.LAGRING_FEILET)); return@launch }
                    svar.feil?.let { utfordring = null; feil = innloggingsmelding(it) }
                    return@launch
                }
            } finally {
                arbeider = false
            }
        }
    }

    // Med lagret domene starter «Logg inn med Skjold» paringen med en gang.
    LaunchedEffect(par) { if (par) fortsett() }

    Box(Modifier.fillMaxSize().background(ark)) {
        Column(
            Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).imePadding().verticalScroll(rememberScrollState())
                .padding(horizontal = 22.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.widthIn(max = 460.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Box(
                    Modifier.size(48.dp).background(felt, CircleShape).clip(CircleShape)
                        .clickable(role = Role.Button, onClickLabel = "Tilbake") { avbryt(); tilbake() }
                        .semantics { contentDescription = "Tilbake" },
                    contentAlignment = Alignment.Center,
                ) { GlyfIkon(Glyf.HOYRE, 20.dp, tekst, rotasjon = 180f) }
                Vaerscene()
                val u = utfordring
                if (u == null) {
                    Text("Finn din Skjold Cloud", style = sora(28.sp, FontWeight.SemiBold, tekst).copy(letterSpacing = (-1).sp),
                        modifier = Modifier.semantics { heading() })
                    Text("Skriv inn domenet du fikk av servereieren. Innloggingen går mot dette domenet, og Skjold-appene dine husker det.",
                        style = sora(15.sp, farge = dempet).copy(lineHeight = 22.sp))
                    Text("Skjold-domene", style = sora(13.sp, FontWeight.SemiBold, dempet))
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 56.dp).background(felt, RoundedCornerShape(16.dp))
                            .then(if (feil != null) Modifier.border(1.4.dp, T.rod, RoundedCornerShape(16.dp)) else Modifier)
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("https://", style = sora(16.sp, farge = dempet))
                        Box(Modifier.weight(1f)) {
                            if (adresse.isEmpty()) Text("sky.eksempel.no", style = sora(16.sp, farge = dempet.copy(alpha = 0.6f)))
                            BasicTextField(
                                value = adresse, onValueChange = { adresse = it.removePrefix("https://").take(160); feil = null }, singleLine = true,
                                textStyle = sora(16.sp, farge = tekst), cursorBrush = SolidColor(V.aksent),
                                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false,
                                    keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
                                keyboardActions = KeyboardActions(onGo = { fortsett() }),
                                modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Skjold-domene" },
                            )
                        }
                    }
                    feil?.let { Text(it, style = sora(14.sp, FontWeight.SemiBold, T.rod), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
                    Hovedknapp("Fortsett", hoved, paHoved, arbeider) { fortsett() }
                    Tekstknapp("Bruk lokal server", tekst) { avbryt(); lokal() }
                } else {
                    Text("Koden din er", style = sora(28.sp, FontWeight.SemiBold, tekst).copy(letterSpacing = (-1).sp), modifier = Modifier.semantics { heading() })
                    Text(u.kode.chunked(3).joinToString(" "), style = mono(44.sp, tekst).copy(letterSpacing = 4.sp),
                        modifier = Modifier.semantics { contentDescription = "Koden er " + u.kode.toCharArray().joinToString(" ") })
                    Text("Skriv inn koden på ${u.visning} og gå tilbake til Torden innen tre minutter.",
                        style = sora(15.sp, farge = dempet).copy(lineHeight = 22.sp))
                    // Bare på lokal adresse med egen utsteder. Skal være likt det nettleseren viser.
                    u.kjennemerke?.let { Text("Serverens kjennemerke: $it", style = mono(13.sp, dempet)) }
                    Text(if (apnet) "Venter på godkjenning · ${igjen / 60}:${(igjen % 60).toString().padStart(2, '0')}"
                         else "Koden gjelder i ${igjen / 60}:${(igjen % 60).toString().padStart(2, '0')}",
                        style = sora(13.sp, FontWeight.SemiBold, dempet))
                    Hovedknapp("Åpne Skjold OS", hoved, paHoved, false) {
                        runCatching { kontekst.startActivity(Intent(Intent.ACTION_VIEW, u.lenke)) }
                            .onSuccess { apnet = true }
                            .onFailure { avbryt(); feil = "Kunne ikke åpne nettleseren." }
                    }
                    Tekstknapp("Avbryt", tekst) { avbryt(); if (par) tilbake() }
                }
            }
        }
    }
}

@Composable
internal fun Hovedknapp(tekst: String, flate: Color, farge: Color, laster: Boolean, handling: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).background(flate, CircleShape).clip(CircleShape)
            .clickable(enabled = !laster, role = Role.Button, onClick = handling),
        contentAlignment = Alignment.Center,
    ) {
        if (laster) CircularProgressIndicator(Modifier.size(18.dp), color = farge, strokeWidth = 2.dp)
        else Text(tekst, style = sora(16.sp, FontWeight.SemiBold, farge))
    }
}

/** Illustrasjonen for Torden i fasiten: sol med stråler og en sky som driver, på scenefargen. */
@Composable
internal fun Vaerscene() {
    val pa = animasjonerPa()
    val gang = rememberInfiniteTransition(label = "scene")
    val driv by gang.animateFloat(0f, 1f, infiniteRepeatable(tween(6000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "driv")
    val snurr by gang.animateFloat(0f, 30f, infiniteRepeatable(tween(9000, easing = LinearEasing)), label = "snurr")
    val x = if (pa) driv else 0.5f
    val vinkel = if (pa) snurr else 0f
    Canvas(Modifier.fillMaxWidth().height(132.dp).clip(RoundedCornerShape(26.dp)).background(V.scene).clearAndSetSemantics { }) {
        // Fasiten tegner i 320 × 110.
        val u = size.height / 110f
        val dx = (size.width - 320f * u) / 2f
        fun punkt(px: Float, py: Float) = Offset(dx + px * u, py * u)
        val sol = punkt(139f, 42f)
        drawCircle(V.solLys, 21f * u, sol)
        rotate(vinkel, sol) {
            for (i in 0 until 12) rotate(i * 30f, sol) {
                drawLine(V.solLys, Offset(sol.x, sol.y - 30f * u), Offset(sol.x, sol.y - 26f * u), 3f * u, StrokeCap.Round)
            }
        }
        val s = 18f + (x - 0.5f) * 12f
        drawCircle(Color.White, 16f * u, punkt(139f + s, 65f))
        drawCircle(Color.White, 22f * u, punkt(158f + s, 56f))
        drawCircle(Color.White, 17f * u, punkt(181f + s, 63f))
        drawRoundRect(Color.White, punkt(137f + s, 62f), Size(46f * u, 19f * u), CornerRadius(6f * u))
    }
}
