package no.kristo.skjold.torden.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import no.kristo.skjold.torden.data.*
import kotlin.math.roundToInt

/** KI er et tillegg til værdataene, aldri en forutsetning for å vise været. */
@Composable
fun VaerSammendrag(w: Vaer) {
    val aktiv = !Torden.erLokal && Torden.oppstart?.kiSammendrag == true && !w.mock
    var apen by remember(w.stedId) { mutableStateOf(false) }
    var forsok by remember(w.stedId) { mutableIntStateOf(0) }
    var svar by remember(w.stedId, w.hentet, aktiv) { mutableStateOf<String?>(null) }
    var punkter by remember(w.stedId, w.hentet, aktiv) { mutableStateOf(emptyList<String>()) }
    var venter by remember(w.stedId, w.hentet, aktiv) { mutableStateOf(false) }
    var feil by remember(w.stedId, w.hentet, aktiv) { mutableStateOf(false) }
    val valgt = Torden.valgt == w.stedId || Torden.vaer[Torden.valgt] === w
    LaunchedEffect(w.stedId, w.hentet, aktiv, valgt, forsok) {
        if (!aktiv || !valgt || w.lat == null || w.lon == null || svar != null) return@LaunchedEffect
        venter = true; feil = false
        try {
            val j = Api.hentObjekt("/api/ki-sammendrag", mapOf("lat" to w.lat.toString(), "lon" to w.lon.toString()), tidsfrist = 45000)
            svar = j.tekst("sammendrag")?.takeIf { it.isNotBlank() && j.tekst("kilde") == "ollama" }
            val a = j.optJSONArray("punkter")
            punkter = if (a == null) emptyList() else (0 until minOf(a.length(), 4)).mapNotNull { a.optString(it).takeIf { tekst -> tekst.isNotBlank() } }
            feil = svar == null
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { feil = true }
        finally { venter = false }
    }
    val lokalt = "${F.beskrivelse(w.code)} nå, ${F.grad(w.temp)}. Føles som ${F.grad(w.feels)}."
    val iMorgen = w.dager.getOrNull(1)
    val lokalePunkter = listOfNotNull(
        w.hi?.let { "Dagens høyeste: ${F.grad(it)}." },
        "Vind: ${F.vind(w.wind)} ${F.vindEnhet}.",
        iMorgen?.let { "I morgen: ${F.grad(it.lo)} til ${F.grad(it.hi)}, ${F.beskrivelse(it.code).lowercase()}." },
    )
    Column(Modifier.fillMaxWidth().kort(radius = 26.dp, tone = T.kortMork).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 40.dp).semantics { stateDescription = if (apen) "Utvidet" else "Sammenfoldet" }
            .trykk { apen = !apen }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GlyfIkon(Glyf.GRAF, 22.dp, T.gullLys)
            Text(if (svar != null) "KI-sammendrag" else "Været kort fortalt", style = sora(16.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
            GlyfIkon(if (apen) Glyf.OPP else Glyf.NED, 16.dp, T.dempet)
        }
        Text(svar ?: lokalt, style = sora(15.sp), modifier = Modifier.fillMaxWidth().trykk { apen = !apen })
        if (venter) Text("Lager KI-sammendrag …", style = sora(12.sp, farge = T.dempet))
        if (apen) {
            (if (svar != null) punkter else lokalePunkter).forEach {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("•", style = sora(14.sp, farge = T.gullLys))
                    Text(it, style = sora(14.sp), modifier = Modifier.weight(1f))
                }
            }
            if (svar != null) Text("KI-generert av egen Ollama-server. Sjekk alltid selve varselet.", style = sora(12.sp, farge = T.dempet))
            else if (feil) Row(Modifier.fillMaxWidth().trykk { forsok++ }.padding(vertical = 8.dp)) {
                Text("KI utilgjengelig · Prøv igjen", style = sora(13.sp, FontWeight.SemiBold, T.gullLys))
            }
            else if (!aktiv) Text("Basert på værdata. KI kan aktiveres på Torden-serveren.", style = sora(12.sp, farge = T.dempet))
        }
    }
}

private data class PollenGruppe(val navn: String, val arter: List<String>, val verdier: List<Double?>) {
    val verdi: Double? get() = verdier.filterNotNull().maxOrNull()
    // EEA/CAMS' SILAM-grenser for sesong og toppnivå. Ikke en medisinsk risikovurdering.
    val trinn: Int? get() = arter.zip(verdier).mapNotNull { (art, v) ->
        v?.let { val lav = if (art == "grass" || art == "ragweed") 3 else 10
            val topp = if (art == "grass" || art == "ragweed") 50 else 100
            when { it >= topp -> 3; it >= lav -> 2; it > 0 -> 1; else -> 0 }
        }
    }.maxOrNull()
}

@Composable
fun PollenKort(w: Vaer) {
    var svar by remember(w.lat, w.lon) { mutableStateOf<org.json.JSONObject?>(null) }
    var gammel by remember(w.lat, w.lon) { mutableStateOf(false) }
    var venter by remember(w.lat, w.lon) { mutableStateOf(true) }
    LaunchedEffect(w.lat, w.lon, w.hentet) {
        if (w.mock || w.lat == null || w.lon == null) { venter = false; return@LaunchedEffect }
        venter = true
        try {
            val j = Api.hentObjekt("/api/pollen", mapOf("lat" to w.lat.toString(), "lon" to w.lon.toString()))
            svar = j.obj("pollen"); gammel = j.sann("gammel") == true
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { gammel = svar != null }
        finally { venter = false }
    }
    val grupper = listOf("Gress" to listOf("grass"), "Trær" to listOf("alder", "birch", "olive"), "Urter" to listOf("mugwort", "ragweed"))
        .map { (n, arter) -> PollenGruppe(n, arter, arter.map { svar.tall(it)?.takeIf { v -> v >= 0 && v.isFinite() } }) }
    Column(Modifier.fillMaxWidth().kort(radius = 32.dp, tone = T.kortMork).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        KortTittel(Glyf.LUFT, "Pollen", T.fuktLys)
        val innhold: @Composable (PollenGruppe, Modifier) -> Unit = { g, m ->
            val t = g.trinn
            val farge = when (t) { 0, 1 -> T.fuktLys; 2 -> T.gullLys; 3 -> T.varm; else -> T.svak }
            Column(m, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Box(Modifier.fillMaxWidth().heightIn(min = 80.dp).aspectRatio(1f), contentAlignment = Alignment.Center) {
                    Canvas(Modifier.matchParentSize()) {
                        val strek = 7.dp.toPx(); val r = size.minDimension / 2 - strek
                        if (r > 0) for (i in 0..2) drawArc(if (t != null && i < t) farge else T.kontroll,
                            136f + i * 92f, 80f, false, Offset(center.x - r, center.y - r), Size(r * 2, r * 2),
                            style = Stroke(strek, cap = StrokeCap.Round))
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(g.verdi?.let { if (it in 0.0..0.99 && it > 0) "<1" else it.roundToInt().toString() } ?: "–", style = sora(23.sp, FontWeight.SemiBold, farge))
                        Text(g.navn, style = sora(12.sp, FontWeight.SemiBold), textAlign = TextAlign.Center)
                    }
                }
                Text(when (t) { 0 -> "0 i prognosen"; 1 -> "Under sesong"; 2 -> "Sesong"; 3 -> "Toppnivå"; else -> "Ingen data" },
                    style = sora(11.sp, farge = T.dempet), textAlign = TextAlign.Center)
            }
        }
        if (androidx.compose.ui.platform.LocalDensity.current.fontScale >= 1.4f) {
            grupper.forEach { innhold(it, Modifier.widthIn(max = 160.dp).fillMaxWidth()) }
        } else Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            grupper.forEach { innhold(it, Modifier.weight(1f)) }
        }
        Text(when {
            venter && svar == null -> "Henter pollenprognose …"
            svar == null -> "Pollenprognosen er ikke tilgjengelig for stedet."
            gammel -> "Viser tidligere prognose."
            grupper.any { it.verdier.any { v -> v == null } } -> "Delvis dekning. Høyeste tilgjengelige art per gruppe."
            else -> "Høyeste konsentrasjon per gruppe · pollenkorn/m³."
        }, style = sora(12.sp, farge = T.dempet))
        Text("CAMS / Open-Meteo · sesonggrenser fra EEA", style = sora(11.sp, farge = T.dempet))
    }
}
