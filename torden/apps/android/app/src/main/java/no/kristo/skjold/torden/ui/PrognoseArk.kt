package no.kristo.skjold.torden.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.Time
import java.util.Locale

/** Egen Torden-flate: systemfeltene og detaljsiden har samme bakgrunn, uavhengig av været. */
@Composable
private fun PrognoseFlate(tittel: String, lukk: () -> Unit, innhold: @Composable ColumnScope.() -> Unit) {
    SymbolKlokke(false) {
        Column(Modifier.fillMaxSize().background(T.bunn).statusBarsPadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TonalKnapp(44.dp, "Tilbake", lukk) { GlyfIkon(Glyf.HOYRE, 20.dp, rotasjon = 180f) }
                Text(tittel, style = sora(22.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
            }
            Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.TopCenter) {
                Column(Modifier.widthIn(max = 920.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp), content = innhold)
            }
        }
    }
}

/** Samme dagvalg som på hovedsiden, men med eget, tydelig valgt kort i Skjolds farger. */
@Composable
private fun PrognoseDagvelger(w: Vaer, antall: Int, valgt: Int, velg: (Int) -> Unit) {
    val dager = w.dager.take(antall)
    val skala = LocalDensity.current.fontScale.coerceIn(1f, 1.7f)
    val liste = rememberLazyListState(initialFirstVisibleItemIndex = valgt.coerceIn(0, (dager.size - 1).coerceAtLeast(0)))
    LazyRow(state = liste, modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        itemsIndexed(dager, key = { _, d -> d.date }) { i, d ->
            val aktiv = i == valgt
            val form = RoundedCornerShape(22.dp)
            Column(Modifier.width(72.dp * skala).clip(form).background(if (aktiv) T.gullLys else T.skyTone)
                .semantics { selected = aktiv }.trykk { velg(i) }.padding(horizontal = 5.dp, vertical = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(F.grad(d.hi), style = sora(17.sp, FontWeight.SemiBold, if (aktiv) T.paGull else Color.White))
                Text(F.grad(d.lo), style = sora(14.sp, farge = if (aktiv) T.paGull.copy(alpha = .8f) else T.dempet))
                AnimertSymbol(d.code, true, 36.dp)
                Text(F.prosent(d.precipProb), style = sora(12.sp, FontWeight.SemiBold, if (aktiv) T.paGull else T.regnBla))
                Text(F.kortDag(d.date, w.iDag), style = sora(13.sp, FontWeight.SemiBold, if (aktiv) T.paGull else Color.White))
            }
        }
    }
}

@Composable
fun DagsprognoseArk(w: Vaer, start: Int, lukk: () -> Unit, apneNedbor: (Int) -> Unit, apneAlle: () -> Unit) {
    val dager = w.dager.take(10)
    var valgt by rememberSaveable(w.stedId, start) { mutableIntStateOf(start) }
    val indeks = valgt.coerceIn(0, (dager.size - 1).coerceAtLeast(0))
    val dag = dager.getOrNull(indeks)
    PrognoseFlate("Varsel for ${dager.size} dager", lukk) {
        if (dag == null) {
            Text("Ingen dagsprognose tilgjengelig.", style = sora(15.sp, farge = T.dempet))
        } else {
            PrognoseDagvelger(w, 10, indeks) { valgt = it }
            Column(Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(F.langDato(dag.date), style = sora(15.sp, FontWeight.SemiBold, T.gullLys))
                Text(w.stedNavn, style = sora(25.sp, FontWeight.SemiBold))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(F.grad(dag.hi), style = sora(48.sp, FontWeight.SemiBold))
                        Text("Lav ${F.grad(dag.lo)}", style = sora(18.sp, farge = T.dempet))
                    }
                    AnimertSymbol(dag.code, true, 66.dp)
                }
                Text(F.beskrivelse(dag.code), style = sora(18.sp, FontWeight.SemiBold))
            }
            val timer = DagRegning.timer(w, dag.date)
            if (timer.isNotEmpty()) TimeprognoseKort(timer, dag.date == w.iDag)
            else Text("Timevarselet er ikke tilgjengelig for denne dagen.", style = sora(14.sp, farge = T.dempet))
            // Dagsverdier, ikke måleverdiene fra været akkurat nå.
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f).kort(radius = 24.dp).trykk { apneNedbor(indeks) }.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    KortTittel(Glyf.DRAAPE, "Nedbør")
                    Text(prognoseMm(w.dagsNedbor(dag.date)) + " mm", style = sora(25.sp, FontWeight.SemiBold))
                    Text(F.prosent(dag.precipProb) + " sjanse", style = sora(12.sp, farge = T.dempet))
                }
                Column(Modifier.weight(1f).kort(radius = 24.dp, tone = T.vindTone).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    KortTittel(Glyf.VIND, "Vind")
                    Text(F.vind(dag.windMax) + " " + F.vindEnhet, style = sora(25.sp, FontWeight.SemiBold))
                    Text("Maks. vind", style = sora(12.sp, farge = T.dempet))
                }
            }
            Column(Modifier.fillMaxWidth().kort(radius = 24.dp).padding(vertical = 12.dp)) {
                Box(Modifier.padding(horizontal = 14.dp, vertical = 4.dp)) { KortTittel(Glyf.KLOKKE, "Detaljert dagsvarsel") }
                // Den opprinnelige tabellen beholdes. Gi kolonnene plass også på smale skjermer.
                BoxWithConstraints(Modifier.fillMaxWidth()) {
                    val bredde = maxWidth.coerceAtLeast(390.dp)
                    Box(Modifier.horizontalScroll(rememberScrollState()).width(bredde)) {
                        key(dag.date) { DagTabell(w, dag) }
                    }
                }
            }
            TextButton(onClick = apneAlle, modifier = Modifier.align(Alignment.End)) {
                Text("Vis flere dager", style = sora(14.sp, FontWeight.SemiBold, T.gullLys))
                Spacer(Modifier.width(6.dp))
                GlyfIkon(Glyf.HOYRE, 13.dp, T.gullLys)
            }
        }
        PrognoseKilde()
    }
}

@Composable
private fun TimeprognoseKort(timer: List<Time>, iDag: Boolean) {
    val skala = LocalDensity.current.fontScale.coerceIn(1f, 1.7f)
    Column(Modifier.fillMaxWidth().kort(radius = 25.dp).padding(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        KortTittel(Glyf.KLOKKE, "Time for time")
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            itemsIndexed(timer, key = { _, h -> h.t }) { i, h ->
                Column(Modifier.width(48.dp * skala), horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Box(Modifier.heightIn(min = 34.dp).clip(RoundedCornerShape(12.dp))
                        .background(if (iDag && i == 0) T.kald else Color.Transparent).padding(5.dp),
                        contentAlignment = Alignment.Center) {
                        Text(F.grad(h.temp), style = sora(15.sp, FontWeight.SemiBold, if (iDag && i == 0) T.paGull else Color.White))
                    }
                    AnimertSymbol(h.code, h.isDay, 28.dp)
                    Text(F.prosent(h.precipProb), style = sora(11.sp, FontWeight.SemiBold, T.regnBla))
                    Text(if (iDag && i == 0) "Nå" else F.klokke(h.tid), style = sora(11.sp, farge = T.dempet))
                }
            }
        }
    }
}

/** Vis små nedbørsmengder uten å runde dem til null. */
private fun prognoseMm(mm: Double): String =
    if (mm == 0.0) "0" else if (mm < .01) "<0,01" else String.format(Locale.forLanguageTag("nb-NO"), "%.2f", mm).trimEnd('0').trimEnd(',')

@Composable
fun NedborsprognoseArk(w: Vaer, start: Int, lukk: () -> Unit) {
    var valgt by rememberSaveable(w.stedId, start) { mutableIntStateOf(start) }
    var avansert by rememberSaveable(w.stedId) { mutableStateOf(false) }
    val indeks = valgt.coerceIn(0, (w.dager.size - 1).coerceAtLeast(0))
    val dag = w.dager.getOrNull(indeks)
    val skala = LocalDensity.current.fontScale.coerceIn(1f, 1.7f)
    PrognoseFlate("Nedbør", lukk) {
        if (dag == null) {
            Text("Ingen nedbørsprognose tilgjengelig.", style = sora(15.sp, farge = T.dempet))
        } else {
            Text(w.stedNavn, style = sora(16.sp, FontWeight.SemiBold, T.dempet))
            PrognoseDagvelger(w, w.dager.size, indeks) { valgt = it; avansert = false }
            val timer = DagRegning.timer(w, dag.date)
            val maks = (timer.maxOfOrNull { it.precip } ?: 0.0).coerceAtLeast(1.0)
            Column(Modifier.fillMaxWidth().kort(radius = 25.dp, tone = T.skyTone).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(if (dag.date == w.iDag) "Dagens nedbør" else F.langDato(dag.date), style = sora(14.sp, FontWeight.SemiBold, T.gullLys))
                Text(prognoseMm(w.dagsNedbor(dag.date)) + " mm", style = sora(38.sp, FontWeight.SemiBold))
                Text("Forventet totalt · ${F.prosent(dag.precipProb)} nedbørsjanse", style = sora(13.sp, farge = T.dempet))
                if (timer.isEmpty()) Text("Ingen timeprognose tilgjengelig for denne dagen.", style = sora(13.sp, farge = T.dempet))
                else key(dag.date) {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        itemsIndexed(timer, key = { _, h -> h.t }) { i, h ->
                            Column(Modifier.width(55.dp * skala), horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                AnimertSymbol(h.code, h.isDay, 30.dp)
                                Canvas(Modifier.width(36.dp).height(90.dp)) {
                                    val hPx = (size.height * (h.precip / maks).toFloat().coerceIn(0f, 1f)).coerceAtLeast(2.dp.toPx())
                                    drawRoundRect(if (h.precip > 0) NedborType.fra(h).farge else T.svak,
                                        topLeft = Offset(0f, size.height - hPx), size = Size(size.width, hPx),
                                        cornerRadius = CornerRadius(5.dp.toPx()))
                                }
                                Text(prognoseMm(h.precip), style = sora(13.sp, FontWeight.SemiBold))
                                Text(F.prosent(h.precipProb), style = sora(12.sp, farge = T.regnBla))
                                Text(if (dag.date == w.iDag && i == 0) "Nå" else F.klokke(h.tid),
                                    style = sora(12.sp, farge = T.dempet))
                            }
                        }
                    }
                }
            }
            Text("Søylene viser forventet nedbør i millimeter per time (vannmengde, også for snø og sludd). Prosenttallet viser sannsynligheten for nedbør. I dag vises de gjenværende timene, mens totalen gjelder hele døgnet.", style = sora(14.sp, farge = T.dempet))
            TextButton(onClick = { avansert = !avansert }, modifier = Modifier.align(Alignment.End)) {
                Text(if (avansert) "Skjul flere detaljer" else "Flere detaljer", style = sora(14.sp, FontWeight.SemiBold, T.gullLys))
            }
            // Behold det eksisterende detaljerte diagrammet og valgene.
            if (avansert) key(dag.date) { DetaljArk(w, Ark.Detalj(Maal.NEDBOR, indeks)) }
        }
        PrognoseKilde()
    }
}

@Composable
private fun PrognoseKilde() {
    Text("Data fra MET Norway (CC BY 4.0) og Open-Meteo.", style = sora(11.sp, farge = T.svak),
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), textAlign = TextAlign.Center)
}
