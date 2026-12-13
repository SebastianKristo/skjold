@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package no.kristo.skjold.huske.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.huske.tolker.Bit
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens

/* Byggeklossene i Huske-designet (huske-design/project/Kjerne.dc.html og huske.css). */

/** Strek-ikonene fra designet (24 × 24, strek 1,8). */
object Ik {
    const val na = "M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"
    const val fremover = "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15h6"
    const val merket = "M7 3h10v18l-5-4-5 4z"
    const val meg = "M12 12a4 4 0 1 0 0-8a4 4 0 1 0 0 8M4.5 21c1-4 4.2-6 7.5-6s6.5 2 7.5 6"
    const val alt = "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"
    const val gjort = "M4.5 12.5l4.5 4.5L19.5 6.5"
    const val pluss = "M12 5v14M5 12h14"
    const val tilbake = "M15 5l-7 7 7 7"
    const val mer = "M5 12h.01M12 12h.01M19 12h.01"
    const val gnist = "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"
    const val sted = "M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5"
    const val gjenta = "M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4"
    const val klokke = "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18M12 7v5l3 2"
    const val bjelle = "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"
    const val del = "M16 8a3 3 0 1 0 0-6a3 3 0 0 0 0 6M6 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6M16 22a3 3 0 1 0 0-6a3 3 0 0 0 0 6M8.6 13.5l4.8 2.9M13.4 7.6l-4.8 2.9"
    const val dra = "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"
    const val pil = "M9 6l6 6-6 6"
    const val ned = "M6 9l6 6 6-6"
    const val lukk = "M6 6l12 12M18 6L6 18"
    const val sol = "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
    const val tannhjul = "M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
    const val sky = "M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8zM4 4l16 16"
    const val soppel = "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"

    fun forFast(id: String) = when (id) { "na" -> na; "fremover" -> fremover; "merket" -> merket; "meg" -> meg; "alt" -> alt; else -> gjort }
}

@Composable
fun Ikon(d: String, farge: Color, modifier: Modifier = Modifier, storrelse: Dp = 20.dp, strek: Float = 1.8f) {
    val v = remember(d, strek) {
        ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
            .addPath(pathData = addPathNodes(d), fill = null, stroke = SolidColor(Color.White), strokeLineWidth = strek,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round).build()
    }
    Image(rememberVectorPainter(v), contentDescription = null, modifier = modifier.size(storrelse), colorFilter = ColorFilter.tint(farge))
}

/** Faste farger for de faste listene (tokens.huske.felles). */
fun fastFarge(id: String): Color = when (id) {
    "na" -> HuskeTokens.Felles.now
    "fremover" -> HuskeTokens.Felles.upcoming
    "merket" -> HuskeTokens.Felles.flagged
    "meg" -> HuskeTokens.Felles.mine
    "alt" -> HuskeTokens.Felles.everything
    else -> HuskeTokens.Felles.finished
}

/** Skjold-merket: fem stolper under en bjelke, midtstolpen i gull. */
@Composable
fun Logo(farge: Color, modifier: Modifier = Modifier, bredde: Dp = 26.dp) {
    Canvas(modifier.size(bredde, bredde * 24f / 28f)) {
        val s = size.width / 28f
        fun stolpe(x: Float, y: Float, w: Float, h: Float, c: Color) =
            drawRoundRect(c, topLeft = Offset(x * s, y * s), size = Size(w * s, h * s), cornerRadius = CornerRadius(1.3f * s))
        stolpe(1f, 1f, 26f, 2.6f, farge)
        stolpe(3.7f, 5f, 2.6f, 9f, farge)
        stolpe(8.5f, 5f, 2.6f, 13f, farge)
        stolpe(12.7f, 5f, 2.6f, 17f, HuskeTokens.Felles.now)
        stolpe(16.9f, 5f, 2.6f, 13f, farge)
        stolpe(21.7f, 5f, 2.6f, 9f, farge)
    }
}

/**
 * Stolpemåleren ved listenavnet: en strek øverst og fem stolper (8, 12, 16, 12, 8). [verdi] 0–5 er andelen gjort (serveren
 * regner den ut). Stolpene som er nådd, er blekk; den midterste er gull.
 */
@Composable
fun Stolpemaaler(verdi: Int, modifier: Modifier = Modifier) {
    val f = H.f
    val hoyder = listOf(8f, 12f, 16f, 12f, 8f)
    Canvas(modifier.size(width = 32.dp, height = 22.dp).semantics { contentDescription = "$verdi av 5" }) {
        val dp = size.height / 22f
        drawRect(f.muted, topLeft = Offset(0f, 0f), size = Size(size.width, 2.5f * dp))
        val w = 4f * dp
        val gap = (size.width - 5 * w) / 4f
        hoyder.forEachIndexed { i, h ->
            val c = if (i < verdi) (if (i == 2) f.gold else f.ink) else f.line
            drawRoundRect(c, topLeft = Offset(i * (w + gap), 5.5f * dp), size = Size(w, h * dp), cornerRadius = CornerRadius(2f * dp))
        }
    }
}

/** Gullstolpen: merket (hengemerket) henger ned fra toppen av raden, øverst til høyre. */
@Composable
fun Gullstolpe(modifier: Modifier = Modifier) {
    val f = H.f
    val fall by animateFloatAsState(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy), label = "stolpe")
    Box(modifier.width(7.dp).height((17 * fall).dp).clip(RoundedCornerShape(bottomStart = 3.5.dp, bottomEnd = 3.5.dp)).background(f.gold))
}

/** Den runde avkrysningen. Gull når den er krysset av. */
@Composable
fun Sjekk(gjort: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, storrelse: Dp = 24.dp) {
    val f = H.f
    val fyll by animateColorAsState(if (gjort) f.goldFill else Color.Transparent, label = "sjekk")
    val skala by animateFloatAsState(if (gjort) 1f else 0.6f, spring(dampingRatio = Spring.DampingRatioMediumBouncy), label = "hake")
    Box(
        modifier.size(storrelse).clip(CircleShape).background(fyll).border(1.75.dp, if (gjort) f.goldFill else f.muted, CircleShape)
            .clickable(onClick = onClick).semantics { contentDescription = if (gjort) "Gjort" else "Ikke gjort" },
        contentAlignment = Alignment.Center,
    ) {
        if (gjort) Ikon(Ik.gjort, f.onGold, Modifier.scale(skala), storrelse = storrelse * 0.65f, strek = 2.6f)
    }
}

private val avatarFarger = listOf(HuskeTokens.Felles.now, HuskeTokens.Felles.flagged, HuskeTokens.Felles.upcoming, HuskeTokens.Felles.everything, HuskeTokens.Felles.mine)

/** Rund avatar med forbokstav. Fargen følger navnet (eller fargen serveren gir medlemmet). */
@Composable
fun Avatar(navn: String, farge: String? = null, storrelse: Dp = 22.dp) {
    val f = H.f
    val bunn = farge(farge, avatarFarger[(navn.hashCode() and 0x7fffffff) % avatarFarger.size])
    Box(Modifier.size(storrelse).clip(CircleShape).background(bunn).border(2.dp, f.bg, CircleShape), contentAlignment = Alignment.Center) {
        Text(navn.trim().take(1).uppercase(), style = H.knapp.copy(fontSize = (storrelse.value * 0.45f).sp), color = HuskeTokens.Felles.onAvatar)
    }
}

/** Avatarene i en stabel (delte lister). */
@Composable
fun Avatarer(navn: List<Pair<String, String?>>, storrelse: Dp = 22.dp) {
    Row {
        navn.take(4).forEachIndexed { i, (n, c) -> Box(Modifier.offset(x = (-6 * i).dp)) { Avatar(n, c, storrelse) } }
    }
}

/** Profilknappen med Skjold-ringen. */
@Composable
fun Profil(initialer: String, onClick: () -> Unit) {
    val f = H.f
    val ring = Brush.sweepGradient(listOf(HuskeTokens.Felles.now, HuskeTokens.Felles.ringCoral, HuskeTokens.Felles.ringPink, HuskeTokens.Felles.ringIndigo, HuskeTokens.Felles.ringTeal, HuskeTokens.Felles.now))
    Box(Modifier.size(36.dp).clip(CircleShape).background(ring).padding(2.5.dp).clickable(onClick = onClick), contentAlignment = Alignment.Center) {
        Box(Modifier.size(31.dp).clip(CircleShape).background(Brush.linearGradient(listOf(f.avatarStart, f.avatarEnd))).border(2.dp, f.bg, CircleShape), contentAlignment = Alignment.Center) {
            Text(initialer.take(2), style = H.knapp.copy(fontSize = 12.sp), color = HuskeTokens.Felles.onAvatar)
        }
    }
}

/** En fast liste som flis (Nå 3, Fremover 7 …). Valgt = gull. */
@Composable
fun Flis(id: String, navn: String, antall: Int, valgt: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val f = H.f
    val bunn = if (valgt) f.goldFill else f.surfaceRaised
    val tekst = if (valgt) f.onGold else f.ink
    Column(
        modifier.clip(RoundedCornerShape(22.dp)).background(bunn).clickable(onClick = onClick).padding(start = 12.dp, end = 12.dp, top = 11.dp, bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(28.dp).clip(CircleShape).background(if (valgt) f.onGold else fastFarge(id)), contentAlignment = Alignment.Center) {
                Ikon(Ik.forFast(id), if (valgt) HuskeTokens.Felles.now else HuskeTokens.Felles.onAvatar, storrelse = 16.dp)
            }
            Spacer(Modifier.weight(1f))
            Text("$antall", style = H.tall, color = tekst)
        }
        Text(navn, style = H.knapp, color = tekst, maxLines = 1)
    }
}

/** «Glimt forstår: fre 18. des · kl 10:00 …» under skrivefeltet. */
@Composable
fun Forstaar(bits: List<Bit>, lokal: Boolean, modifier: Modifier = Modifier) {
    val f = H.f
    if (bits.isEmpty()) return
    androidx.compose.foundation.layout.FlowRow(modifier.padding(horizontal = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(if (lokal) "Forstår (uten nett):" else "Glimt forstår:", style = H.mono, color = f.muted, modifier = Modifier.padding(vertical = 3.dp))
        bits.forEach { b ->
            Text(b.text, style = H.mono.copy(fontWeight = FontWeight.Medium), color = f.ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clip(RoundedCornerShape(7.dp)).background(f.selected).padding(horizontal = 8.dp, vertical = 3.dp))
        }
    }
}

/** Skrivefeltet nederst: «Ny oppgave, f.eks. «melk i morgen»» med gnisten og den runde gullknappen. */
@Composable
fun Skrivefelt(tekst: String, onEndre: (String) -> Unit, onSend: () -> Unit, modifier: Modifier = Modifier, hint: String = "Ny oppgave, f.eks. «melk i morgen»") {
    val f = H.f
    var fokus by remember { mutableStateOf(false) }
    Row(
        modifier.fillMaxWidth().heightIn(min = 50.dp).clip(RoundedCornerShape(20.dp)).background(f.surfaceRaised)
            .border(1.dp, if (fokus) f.gold else Color.Transparent, RoundedCornerShape(20.dp)).padding(start = 14.dp, end = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Ikon(Ik.gnist, f.goldText, storrelse = 18.dp)
        Spacer(Modifier.width(10.dp))
        Box(Modifier.weight(1f).padding(vertical = 12.dp)) {
            if (tekst.isEmpty()) Text(hint, style = H.brod, color = f.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            BasicTextField(
                value = tekst, onValueChange = onEndre, textStyle = H.brod.copy(color = f.ink), cursorBrush = SolidColor(f.gold),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { onSend() }),
                modifier = Modifier.fillMaxWidth().onFocusChanged { fokus = it.isFocused },
            )
        }
        Box(Modifier.size(36.dp).clip(CircleShape).background(f.goldFill).clickable(enabled = tekst.isNotBlank(), onClick = onSend).semantics { contentDescription = "Legg til" },
            contentAlignment = Alignment.Center) { Ikon(Ik.pluss, f.onGold, storrelse = 18.dp, strek = 2.2f) }
    }
}

/** Liten kapsel (Del, Utsett …). */
@Composable
fun Kapsel(tekst: String, ikon: String? = null, aktiv: Boolean = false, onClick: () -> Unit) {
    val f = H.f
    Row(
        Modifier.height(32.dp).clip(RoundedCornerShape(50)).background(if (aktiv) f.goldFill else Color.Transparent)
            .border(1.dp, if (aktiv) f.goldFill else f.line, RoundedCornerShape(50)).clickable(onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (ikon != null) { Ikon(ikon, if (aktiv) f.onGold else f.ink, storrelse = 15.dp); Spacer(Modifier.width(6.dp)) }
        Text(tekst, style = H.knapp.copy(fontSize = 12.5.sp), color = if (aktiv) f.onGold else f.ink)
    }
}

/** Meta-linjen under en oppgave (dato, gjentakelse, sted, underoppgaver) i IBM Plex Mono. */
@Composable
fun MetaTekst(tekst: String, ikon: String?, farge: Color) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (ikon != null) { Ikon(ikon, farge, storrelse = 12.dp); Spacer(Modifier.width(4.dp)) }
        Text(tekst, style = H.mono, color = farge, maxLines = 1)
    }
}

/** Overskrift i små versaler (FAMILIEN, GJORT · 1). */
@Composable
fun Smaoverskrift(tekst: String, farge: Color = H.f.muted, modifier: Modifier = Modifier) {
    Text(tekst.uppercase(), style = H.overskrift, color = farge, modifier = modifier)
}

/** Tittel med gjennomstreking når den er gjort. */
@Composable
fun OppgaveTittel(tekst: String, gjort: Boolean) {
    val f = H.f
    Text(tekst, style = H.brod, color = if (gjort) f.muted else f.ink, textDecoration = if (gjort) TextDecoration.LineThrough else null)
}
