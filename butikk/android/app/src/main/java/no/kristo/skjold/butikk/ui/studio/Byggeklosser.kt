package no.kristo.skjold.butikk.ui.studio

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import no.kristo.skjold.butikk.R
import no.kristo.skjold.butikk.ui.rememberHaptikk
import no.kristo.skjold.butikk.ui.roligBevegelse
import no.kristo.skjold.butikk.ui.trykkSkala
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** Fargene på innloggingssidene i fasiten (Innlogging.html, .compact/.phoneLogin), i lys og mørk modus (.night). */
internal class StudioStil(val mork: Boolean) {
    val tekst = if (mork) Color.White else Color(0xFF17171D)
    val dempet = if (mork) Color(0xFFBCBCC6) else Color(0xFF615D66)
    val flate = if (mork) Color(0xFF29292F) else Color(0x6BFFFFFF)
    val felt = if (mork) Color(0xFF29292F) else Color(0xDCFFFFFF)
    val kant = if (mork) Color(0x14FFFFFF) else Color(0x22222222)
    val primaer = if (mork) Color(0xFFFAFAFA) else Color(0xFF202127)
    val paaPrimaer = if (mork) Color(0xFF17171B) else Color.White
    val varsel = if (mork) Color(0xFFFFAFA6) else Color(0xFF9B2435)
    val tilbake = if (mork) Color(0x10FFFFFF) else bland(StudioFarge.Aksent, .09f, Color(0xCFFFFFFF))
    val tilbakeKant = if (mork) Color(0x18FFFFFF) else Color(0x15161622)
    val spor = if (mork) Color(0x20FFFFFF) else Color(0x11000000)
    val kunst = if (mork) bland(StudioFarge.Aksent, .15f, StudioFarge.Natt) else bland(StudioFarge.Aksent, .18f, Color.White)
    val paaKunst = if (mork) bland(StudioFarge.Aksent, .65f, Color.White) else StudioFarge.Scene
    val hjelp = if (mork) Color(0xFFBCBCC6) else Color(0xFF66636C)
    val kode = StudioFarge.Aksent.copy(alpha = .2f)
}

/** ease-in-out i CSS. */
internal val MykInnUt = CubicBezierEasing(.42f, 0f, .58f, 1f)

/** En verdi som går 0 → 1 → 0 uten stopp, med [ms] hver vei. Står stille på 0 når animasjoner er slått av. */
@Composable
internal fun pendel(ms: Int, merke: String): Float {
    if (roligBevegelse()) return 0f
    val overgang = rememberInfiniteTransition(label = merke)
    val v by overgang.animateFloat(0f, 1f, infiniteRepeatable(tween(ms, easing = MykInnUt), RepeatMode.Reverse), label = merke)
    return v
}

/** En verdi som går jevnt 0 → 1 om og om igjen, med [ms] per runde. Står stille på 0 når animasjoner er slått av. */
@Composable
internal fun runde(ms: Int, merke: String): Float {
    if (roligBevegelse()) return 0f
    val overgang = rememberInfiniteTransition(label = merke)
    val v by overgang.animateFloat(0f, 1f, infiniteRepeatable(tween(ms, easing = LinearEasing)), label = merke)
    return v
}

/**
 * Rammen rundt en innloggingsside: omslaget med Torget-scenen øverst (helt ut bak statusfeltet), innholdet i en
 * rullbar kolonne innenfor de trygge områdene, og en liten fotnote nederst. Bakgrunnen fyller hele vinduet.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun StudioSide(
    stil: StudioStil,
    fot: String,
    onHjem: () -> Unit,
    innhold: @Composable ColumnScope.() -> Unit,
) {
    val bakgrunn = if (stil.mork) {
        Brush.linearGradient(.45f to StudioFarge.Natt, 1f to bland(StudioFarge.Aksent, .1f, StudioFarge.Natt))
    } else SolidColor(StudioFarge.Dag)
    BoxWithConstraints(Modifier.fillMaxSize().background(bakgrunn)) {
        val u = minOf(maxWidth, 480.dp) / 100
        val trygg = WindowInsets.safeDrawing.asPaddingValues()
        val topp = trygg.calculateTopPadding()
        val tastatur = WindowInsets.isImeVisible
        val lavt = maxHeight <= 700.dp
        // .appCover: clamp(168px, 54cqw, 260px), men aldri mer enn en knapp tredel av lave vinduer.
        val omslag = (u * 54).coerceIn(168.dp, 260.dp).coerceAtMost(maxHeight * .3f) + topp
        Column(Modifier.fillMaxSize().imePadding()) {
            if (!tastatur || !lavt) Omslag(omslag, topp, trygg, u, onHjem)
            Column(
                Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                if (tastatur && lavt) Spacer(Modifier.height(topp))
                Column(Modifier.widthIn(max = 480.dp).fillMaxWidth(.88f).padding(top = 22.dp, bottom = 20.dp), content = innhold)
            }
            if (!tastatur) {
                Text(
                    fot,
                    Modifier.fillMaxWidth().padding(horizontal = 24.dp).padding(bottom = trygg.calculateBottomPadding() + 14.dp, top = 6.dp),
                    color = stil.dempet, fontFamily = Manrope, fontSize = 12.sp, textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/**
 * .appCover i fasiten: scenefarget flate med to tynne ringer, appikonene som svever og navnemerket. Fasiten har også
 * en temaknapp; den er utelatt fordi appene skal følge systemets lyse eller mørke tema.
 */
@Composable
private fun Omslag(hoyde: Dp, topp: Dp, trygg: PaddingValues, u: Dp, onHjem: () -> Unit) {
    val retning = LocalLayoutDirection.current
    Box(
        Modifier.fillMaxWidth().height(hoyde).clip(RoundedCornerShape(bottomStart = 32.dp, bottomEnd = 32.dp)).drawBehind {
            drawRect(Brush.linearGradient(listOf(StudioFarge.Scene, bland(StudioFarge.Scene, .32f, Color(0xFF0D101D))), Offset(0f, 0f), Offset(size.width, size.height)))
            // radial-gradient(ellipse at 40% 105%, c, transparent 76%)
            val rx = size.width * .6f * 1.414f * .76f
            val ry = size.height * 1.05f * 1.414f * .76f
            scale(1f, ry / rx, pivot = Offset(size.width * .4f, size.height * 1.05f)) {
                drawCircle(
                    Brush.radialGradient(listOf(StudioFarge.Aksent, StudioFarge.Aksent.copy(alpha = 0f)), Offset(size.width * .4f, size.height * 1.05f), rx),
                    rx, Offset(size.width * .4f, size.height * 1.05f),
                )
            }
            val ring = Color(0x25FFFFFF)
            rotate(-16f) {
                drawOval(ring, Offset(-size.width * .25f, size.height * .2f), Size(size.width * 1.5f, size.height * 1.05f), style = Stroke(1.dp.toPx()))
            }
            rotate(19f) {
                drawOval(ring, Offset(-size.width * .2f, size.height * .1f), Size(size.width * 1.4f, size.height * 1.35f), style = Stroke(1.dp.toPx()))
            }
        },
    ) {
        Box(Modifier.align(Alignment.BottomCenter).padding(bottom = u * 4).clearAndSetSemantics { }) { Appscene(minOf(u * 100, (hoyde - topp) * 2.3f)) }
        val merke = Color(0xA8090916)
        Row(
            Modifier.align(Alignment.TopStart)
                .padding(start = u * 5 + trygg.calculateStartPadding(retning), top = topp + 8.dp)
                .clip(RoundedCornerShape(40.dp)).background(merke)
                .clickable(onClickLabel = "Til velkomsten", role = Role.Button, onClick = onHjem)
                .padding(start = 9.dp, top = 6.dp, end = 14.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TorgetMerke(Modifier.size(28.dp))
            Spacer(Modifier.width(8.dp))
            Text("Torget", color = Color.White, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp, letterSpacing = (-.05).em)
        }
    }
}

/**
 * Torget-scenen i fasiten (illustration('Torget'), viewBox 0 0 320 110): fem Skjold-apper på mørke fliser som
 * svever tre sekunder hver vei, forskjøvet 0,45 s fra hverandre.
 */
@Composable
private fun Appscene(bredde: Dp) {
    val k = bredde / 320
    val fase = runde(6000, "scene")
    val ikoner = intArrayOf(R.drawable.studio_huske, R.drawable.studio_bilder, R.drawable.studio_musikk, R.drawable.studio_drive, R.drawable.studio_glimt)
    val y = intArrayOf(44, 29, 17, 29, 44)
    val rolig = roligBevegelse()
    Box(Modifier.size(bredde, k * 110)) {
        for (i in 0 until 5) {
            Image(
                painterResource(ikoner[i]), contentDescription = null,
                modifier = Modifier.offset(k * (29 + i * 54), k * y[i]).size(k * 46).graphicsLayer {
                    if (rolig) return@graphicsLayer
                    val t = (fase * 6f + .45f * i) % 6f
                    val p = MykInnUt.transform(if (t < 3f) t / 3f else 2f - t / 3f)
                    translationY = -5f * k.toPx() * p
                    rotationZ = 3f * p
                },
            )
        }
    }
}

/** «Tilbake» øverst på hver side. */
@Composable
internal fun Tilbakeknapp(stil: StudioStil, onClick: () -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    Row(
        Modifier.trykkSkala(kilde, .96f).heightIn(min = 44.dp).clip(RoundedCornerShape(24.dp)).background(stil.tilbake)
            .border(1.dp, stil.tilbakeKant, RoundedCornerShape(24.dp))
            .clickable(kilde, null, role = Role.Button, onClick = onClick)
            .padding(start = 12.dp, end = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Strekikon(Strek.TILBAKE, stil.tekst, Modifier.size(19.dp), 2f)
        Text("Tilbake", color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 14.sp)
    }
}

/** «Skjold Torget · 1 av 2» med streker for hvert trinn. */
@Composable
internal fun Framdrift(stil: StudioStil, trinn: Int, av: Int) {
    Text(
        "Skjold Torget · $trinn av $av", Modifier.padding(bottom = 10.dp), color = stil.dempet, fontFamily = Manrope,
        fontWeight = FontWeight.Bold, fontSize = 12.sp, letterSpacing = .04.em,
    )
    Row(Modifier.fillMaxWidth().padding(bottom = 17.dp).clearAndSetSemantics { }, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        for (i in 1..av) Box(Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(5.dp)).background(if (i <= trinn) StudioFarge.Aksent else stil.spor))
    }
}

/** Overskrift og ingress på en side. */
@Composable
internal fun Sidetittel(stil: StudioStil, tittel: String, tekst: String) {
    Text(
        tittel, Modifier.semantics { heading() }, color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold,
        fontSize = 30.sp, lineHeight = 33.sp, letterSpacing = (-.055).em,
    )
    Text(tekst, Modifier.padding(top = 9.dp, bottom = 18.dp), color = stil.dempet, fontFamily = Manrope, fontSize = 15.sp, lineHeight = 23.sp)
}

/** Hovedknappen på siden. [merke] legger Skjold-kontomerket foran teksten, [pil] en pil etter. */
@Composable
internal fun Hovedknapp(stil: StudioStil, tekst: String, onClick: () -> Unit, aktiv: Boolean = true, pil: Boolean = false, merke: Boolean = false) {
    val kilde = remember { MutableInteractionSource() }
    val haptikk = rememberHaptikk()
    val form = RoundedCornerShape(40.dp)
    Row(
        Modifier.fillMaxWidth().trykkSkala(kilde).graphicsLayer { alpha = if (aktiv) 1f else .6f }
            .shadow(12.dp, form, ambientColor = StudioFarge.Aksent, spotColor = StudioFarge.Aksent)
            .heightIn(min = 56.dp).clip(form).background(stil.primaer)
            .clickable(kilde, null, enabled = aktiv, role = Role.Button) { haptikk.lett(); onClick() }
            .padding(horizontal = 20.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (merke) {
            Kontomerke(stil.paaPrimaer, Modifier.size(26.dp, 18.dp))
            Spacer(Modifier.width(9.dp))
        }
        Text(tekst, color = stil.paaPrimaer, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 16.sp, textAlign = TextAlign.Center, modifier = Modifier.weight(1f, fill = false))
        if (pil) {
            Spacer(Modifier.width(8.dp))
            Strekikon(Strek.PIL, stil.paaPrimaer, Modifier.size(16.dp), 2f)
        }
    }
}

/** Stille tekstknapp under hovedknappen. */
@Composable
internal fun Tekstknapp(stil: StudioStil, tekst: String, onClick: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(RoundedCornerShape(22.dp)).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 12.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) { Text(tekst, color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 14.sp, textAlign = TextAlign.Center) }
}

/** Valgkort med ikon, tittel og hjelpetekst (.choice.musicCard.guided). Uten [ikon] blir det en enkel valglinje. */
@Composable
internal fun Valgkort(stil: StudioStil, tittel: String, hjelp: String?, ikon: String?, onClick: () -> Unit) {
    val kilde = remember { MutableInteractionSource() }
    val haptikk = rememberHaptikk()
    val form = RoundedCornerShape(20.dp)
    Row(
        Modifier.fillMaxWidth().trykkSkala(kilde, .985f).heightIn(min = if (ikon == null) 54.dp else 66.dp).clip(form).background(stil.flate)
            .border(BorderStroke(1.dp, stil.kant), form)
            .clickable(kilde, null, role = Role.Button) { haptikk.lett(); onClick() }
            .padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (ikon != null) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(14.dp)).background(stil.kunst), contentAlignment = Alignment.Center) {
                Strekikon(ikon, stil.paaKunst, Modifier.size(23.dp))
            }
            Spacer(Modifier.width(15.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(tittel, color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            if (hjelp != null) Text(hjelp, Modifier.padding(top = 3.dp), color = stil.hjelp, fontFamily = Manrope, fontSize = 12.sp, lineHeight = 16.sp)
        }
        Strekikon(Strek.FRAM, stil.tekst.copy(alpha = .6f), Modifier.size(20.dp), 2f)
    }
}

/** Tekstfelt med ledetekst over (.entry label og input). */
@Composable
internal fun Tekstfelt(stil: StudioStil, etikett: String, verdi: String, plassholder: String, onEndre: (String) -> Unit, onFerdig: () -> Unit, forstavelse: String? = null) {
    var fokus by remember { mutableStateOf(false) }
    val form = RoundedCornerShape(16.dp)
    Text(etikett, Modifier.padding(bottom = 7.dp), color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.Bold, fontSize = 13.sp)
    BasicTextField(
        value = verdi,
        onValueChange = { if (it.length <= 254) onEndre(it.filterNot(Char::isWhitespace)) },
        modifier = Modifier.fillMaxWidth().onFocusChanged { fokus = it.isFocused }.semantics { contentDescription = etikett },
        singleLine = true,
        textStyle = TextStyle(color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.Normal, fontSize = 16.sp),
        cursorBrush = SolidColor(StudioFarge.Aksent),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
        keyboardActions = KeyboardActions(onGo = { onFerdig() }),
        decorationBox = { felt ->
            Box(
                Modifier.fillMaxWidth().heightIn(min = 54.dp).clip(form).background(stil.felt)
                    .border(if (fokus) 2.dp else 1.dp, if (fokus) StudioFarge.Aksent else stil.kant, form)
                    .padding(horizontal = 18.dp, vertical = 15.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    // .domainBox: protokollen står fast foran feltet.
                    if (forstavelse != null) Text(forstavelse, Modifier.clearAndSetSemantics { }, color = stil.dempet, fontFamily = Manrope, fontSize = 16.sp)
                    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (verdi.isEmpty()) Text(plassholder, color = stil.dempet.copy(alpha = .75f), fontFamily = Manrope, fontSize = 16.sp, maxLines = 1)
                        felt()
                    }
                }
            }
        },
    )
}

/** Feilmelding på siden. Leses opp når den dukker opp. */
@Composable
internal fun Varsel(stil: StudioStil, tekst: String) {
    if (tekst.isEmpty()) return
    Text(
        tekst, Modifier.padding(top = 10.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = stil.varsel, fontFamily = Manrope,
        fontWeight = FontWeight.Bold, fontSize = 14.sp, lineHeight = 20.sp,
    )
}

/** Den store koden brukeren skriver inn i Skjold OS (.matchCode). */
@Composable
internal fun Kodefelt(stil: StudioStil, kode: String) {
    val fontskala = LocalDensity.current.fontScale
    Box(
        Modifier.fillMaxWidth().heightIn(min = 122.dp).clip(RoundedCornerShape(24.dp)).background(stil.kode)
            .semantics { contentDescription = "Koden er " + kode.toCharArray().joinToString(" ") },
        contentAlignment = Alignment.Center,
    ) {
        // Sifrene skal alltid få plass på én linje, også med stor tekst.
        Text(
            kode, Modifier.clearAndSetSemantics { }, color = stil.tekst, fontFamily = Manrope, fontWeight = FontWeight.ExtraBold,
            fontSize = (48f / fontskala.coerceAtLeast(1f) * fontskala.coerceIn(1f, 1.15f)).sp, letterSpacing = .1.em, maxLines = 1,
        )
    }
}
