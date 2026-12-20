package no.kristo.skjold.torden.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.torden.data.Time
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.lesDato
import no.kristo.skjold.torden.data.lesTid
import no.kristo.skjold.torden.data.naa
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/* ---------------- Skjold Torden: arkene ----------------
   Detaljarket (dag for dag, med graf og forklaring), dagsvarselet (fire perioder eller time for time), månen, sola og
   MET mot ECMWF. Arkene glir opp nedenfra (TVDetaljArk.swift, TVDagVarsel.swift, TVMaaneArk.swift). */

enum class Maal(val navn: String, val ikon: Glyf) {
    FORHOLD("Forhold", Glyf.TERMOMETER),
    UV("UV-indeks", Glyf.UV),
    VIND("Vind", Glyf.VIND),
    NEDBOR("Nedbør", Glyf.DRAAPE),
    FUKT("Fuktighet", Glyf.DRAAPE),
    SIKT("Sikt", Glyf.OYE),
    TRYKK("Lufttrykk", Glyf.TRYKK),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArkVisning(a: Ark, w: Vaer, lukk: () -> Unit) {
    val tilstand = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = lukk, sheetState = tilstand, containerColor = T.ark, contentColor = Color.White,
        dragHandle = { Box(Modifier.padding(vertical = 10.dp).size(40.dp, 5.dp).background(Color.White.copy(alpha = 0.3f), CircleShape)) },
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp).navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            when (a) {
                is Ark.Detalj -> DetaljArk(w, a)
                is Ark.DagVarsel -> DagVarselArk(w, a.dag)
                Ark.Maane -> MaaneArk(w)
                Ark.Sol -> SolArk(w)
                Ark.Sammenlign -> SammenlignArk(w)
                // Farevarsel, luftkvalitet, bading og 21 dager fyller skjermen (se VaerRot).
                else -> {}
            }
            Text("Data fra MET Norway (CC BY 4.0) og Open-Meteo.", style = sora(12.sp, farge = T.svak),
                modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun ArkTittel(ikon: Glyf, tittel: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FeltIkon(ikon, feltAksent(ikon), 38.dp)
        Text(tittel, style = sora(24.sp, FontWeight.SemiBold))
    }
}

/** Dagene øverst i arket: ukedagens forbokstav og datoen i en sirkel. */
@Composable
private fun DagVelger(w: Vaer, valgt: Int, velg: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        w.dager.forEachIndexed { i, d ->
            val dato = lesDato(d.date)
            Column(Modifier.width(52.dp).kort(radius = 22.dp, tone = if (i == valgt) T.gullLys else T.kort)
                .trykk { velg(i) }.padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(F.ukedag(d.date), style = sora(11.sp, FontWeight.SemiBold, if (i == valgt) T.paGull else T.dempet))
                Text("${dato?.dayOfMonth ?: ""}", style = sora(20.sp, FontWeight.SemiBold, if (i == valgt) T.paGull else Color.White))
            }
        }
    }
}

/* ---------- detaljarket ---------- */

private class Serie(val verdier: List<Double?>, val farge: Color, val stolper: Boolean = false, val stiplet: Boolean = false)

@Composable
internal fun DetaljArk(w: Vaer, a: Ark.Detalj) {
    var maal by remember { mutableStateOf(a.maal) }
    var dag by remember { mutableIntStateOf(a.dag.coerceIn(0, max(0, w.dager.size - 1))) }
    var foles by remember { mutableStateOf(a.foles) }
    // Timen du peker på i grafen (dra bortover). Null ellers.
    var pek by remember(dag, maal) { mutableStateOf<Int?>(null) }
    val d = w.dager.getOrNull(dag)
    val timer = d?.let { w.timer(it.date) } ?: emptyList()
    val iDag = dag == 0

    ArkTittel(maal.ikon, maal.navn)
    DagVelger(w, dag) { dag = it }
    Text(d?.let { F.langDato(it.date) } ?: "", style = sora(15.sp, FontWeight.SemiBold, T.dempet))

    // Det store tallet og linja under.
    val naaTime = if (iDag) w.timeNaa else null
    val (stor, under) = when (maal) {
        Maal.FORHOLD -> if (foles) (F.grad(naaTime?.feels ?: w.feels).takeIf { iDag } ?: "H:${F.grad(timer.maxOfOrNull { it.feels } ?: 0.0)}") to "Føles som"
        else (if (iDag) F.grad(w.temp) else "H:${F.grad(d?.hi ?: 0.0)}") to "H:${F.grad(d?.hi ?: 0.0)}  L:${F.grad(d?.lo ?: 0.0)}"
        Maal.UV -> "${(if (iDag) w.uv else d?.uvMax ?: 0.0).roundToInt()}" to F.uvNiva(if (iDag) w.uv else d?.uvMax ?: 0.0)
        Maal.VIND -> {
            val v = if (iDag) w.wind else timer.maxOfOrNull { it.wind } ?: 0.0
            "${F.vind(v)} ${F.vindEnhet}" to "Vindkast ${F.vind(if (iDag) w.gust else timer.maxOfOrNull { it.gust } ?: 0.0)} ${F.vindEnhet} · ${F.beaufortNavn[F.beaufort(v)]}"
        }
        Maal.NEDBOR -> F.mm(d?.let { w.dagsNedbor(it.date) } ?: 0.0) to "Sjanse for nedbør: ${F.prosent(d?.precipProb ?: 0.0)}"
        Maal.FUKT -> {
            val f = if (iDag) w.humidity else timer.mapNotNull { it.humidity }.takeIf { it.isNotEmpty() }?.average()
            (f?.let { F.prosent(it) } ?: "–") to (f?.let { "Duggpunkt ${F.grad(w.dew ?: F.duggpunkt(w.temp, it))}" } ?: "")
        }
        Maal.SIKT -> {
            val km = if (iDag) w.visibility?.let { if (it > 200) it / 1000 else it } else timer.mapNotNull { it.visibility }.minOrNull()
            (km?.let { F.sikt(it) } ?: "–") to (km?.let { F.siktTekst(it) } ?: "")
        }
        Maal.TRYKK -> {
            val p = if (iDag) w.pressure else timer.mapNotNull { it.pressure }.takeIf { it.isNotEmpty() }?.average()
            (p?.let { "${it.roundToInt()} hPa" } ?: "–") to when (w.pressureTrend) { "rising" -> "Stigende"; "falling" -> "Synkende"; else -> "Stabilt" }
        }
    }
    val peker = pek?.let { timer.getOrNull(it) }
    val (visStor, visUnder) = peker?.let { h ->
        when (maal) {
            Maal.FORHOLD -> F.grad(if (foles) h.feels else h.temp) to (if (foles) "Føles som" else F.beskrivelse(h.code))
            Maal.UV -> "${(h.uv ?: 0.0).roundToInt()}" to F.uvNiva(h.uv ?: 0.0)
            Maal.VIND -> "${F.vind(h.wind)} ${F.vindEnhet}" to "Vindkast ${F.vind(h.gust)} ${F.vindEnhet}"
            Maal.NEDBOR -> F.mm(h.precip) to "Sjanse for nedbør: ${F.prosent(h.precipProb)}"
            Maal.FUKT -> (h.humidity?.let { F.prosent(it) } ?: "–") to (h.humidity?.let { "Duggpunkt ${F.grad(F.duggpunkt(h.temp, it))}" } ?: "")
            Maal.SIKT -> (h.visibility?.let { F.sikt(it) } ?: "–") to (h.visibility?.let { F.siktTekst(it) } ?: "")
            Maal.TRYKK -> (h.pressure?.let { "${it.roundToInt()} hPa" } ?: "–") to ""
        }
    } ?: (stor to under)
    val aksent = feltAksent(maal.ikon)
    Column(Modifier.fillMaxWidth().kort(tone = T.kortMork).padding(18.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FeltIkon(maal.ikon, aksent)
            Text(peker?.let { F.klokke(it.tid) } ?: if (iDag) "Nå / i dag" else F.kortDag(d?.date ?: "", w.iDag),
                style = sora(13.sp, FontWeight.SemiBold, aksent))
        }
        Text(visStor, style = sora(38.sp, FontWeight.SemiBold, aksent))
        Text(visUnder, style = sora(15.sp, FontWeight.Medium, T.dempet))
    }

    // Grafen for dagen.
    val serier = when (maal) {
        Maal.FORHOLD -> listOf(
            Serie(timer.map { if (foles) it.feels else it.temp }, T.gullLys),
            Serie(timer.map { if (foles) it.temp else it.feels }, Color.White.copy(alpha = 0.4f), stiplet = true),
        )
        Maal.UV -> listOf(Serie(timer.map { it.uv }, Color(0xFFF5D84B)))
        Maal.VIND -> listOf(Serie(timer.map { F.vindVerdi(it.gust) }, T.vindTurkis.copy(alpha = 0.5f), stiplet = true), Serie(timer.map { F.vindVerdi(it.wind) }, T.vindTurkis))
        Maal.NEDBOR -> listOf(Serie(timer.map { it.precip }, T.regnBla, stolper = true))
        Maal.FUKT -> listOf(Serie(timer.map { it.humidity }, T.regnBla))
        Maal.SIKT -> listOf(Serie(timer.map { it.visibility }, Color.White))
        Maal.TRYKK -> listOf(Serie(timer.map { it.pressure }, T.lilla))
    }
    val vis: (Double) -> String = when (maal) {
        Maal.FORHOLD -> { v -> "${F.temp(v).roundToInt()}°" }
        Maal.NEDBOR -> { v -> F.f1(v) }
        Maal.FUKT -> { v -> "${v.roundToInt()} %" }
        Maal.SIKT -> { v -> "${v.roundToInt()} km" }
        else -> { v -> "${v.roundToInt()}" }
    }
    Column(Modifier.fillMaxWidth().kort().padding(12.dp)) {
        Graf(timer, serier, iDag, vis, nullBunn = maal in setOf(Maal.UV, Maal.VIND, Maal.NEDBOR, Maal.FUKT, Maal.SIKT),
            ikoner = maal == Maal.FORHOLD, modifier = Modifier.fillMaxWidth().height(220.dp), pek = pek) { pek = it }
    }
    if (maal == Maal.NEDBOR) {
        Row(Modifier.fillMaxWidth()) {
            timer.filterIndexed { i, _ -> i % 3 == 0 }.forEach { h ->
                Text(if (h.precipProb > 0) F.prosent(h.precipProb) else "", style = sora(11.sp, FontWeight.SemiBold, T.regnBla),
                    modifier = Modifier.weight(1f), textAlign = TextAlign.Center)
            }
        }
    }
    if (maal == Maal.FORHOLD) {
        Row(Modifier.trykk { foles = !foles }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(18.dp).background(if (foles) T.gull else Color.White.copy(alpha = 0.18f), RoundedCornerShape(5.dp)))
            Spacer(Modifier.width(8.dp))
            Text("Vis «føles som»", style = sora(15.sp))
        }
    }

    // Bytt måling.
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Maal.entries.forEach { m ->
            Row(
                Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(22.dp)).background(if (m == maal) T.gullLys else T.kort)
                    .trykk { maal = m }.padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                GlyfIkon(m.ikon, 14.dp, if (m == maal) T.paGull else Color.White)
                Text(m.navn, style = sora(14.sp, FontWeight.SemiBold, if (m == maal) T.paGull else Color.White))
            }
        }
    }

    Forklaring(maal, w)
}

/** En enkel graf for timene i en dag: linjer (eller stolper), aksene og streken for nå. */
@Composable
private fun Graf(
    timer: List<Time>, serier: List<Serie>, iDag: Boolean, vis: (Double) -> String, nullBunn: Boolean, ikoner: Boolean, modifier: Modifier,
    pek: Int? = null, endrePek: (Int?) -> Unit = {},
) {
    val alle = serier.flatMap { it.verdier.filterNotNull() }
    if (timer.isEmpty() || alle.isEmpty()) {
        Box(modifier.seksjon(), contentAlignment = Alignment.Center) { Text("Ingen data for denne dagen.", style = sora(14.sp, farge = T.dempet)) }
        return
    }
    var lo = if (nullBunn) 0.0 else alle.min()
    var hi = alle.max()
    if (hi - lo < 1) { hi += 0.5; lo = if (nullBunn) 0.0 else lo - 0.5 }
    val pad = (hi - lo) * 0.1
    if (!nullBunn) lo -= pad
    hi += pad
    Column(modifier.seksjon().padding(12.dp)) {
        if (ikoner) {
            Row(Modifier.fillMaxWidth().padding(end = 36.dp)) {
                timer.filterIndexed { i, _ -> i % 3 == 0 }.forEach { h ->
                    Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { VaerIkon(h.code, h.isDay, 20.dp) }
                }
            }
        }
        GrafTegning(timer, serier, iDag, vis, lo, hi, Modifier.fillMaxWidth().weight(1f), pek, endrePek)
    }
}

@Composable
private fun GrafTegning(
    timer: List<Time>, serier: List<Serie>, iDag: Boolean, vis: (Double) -> String, lo: Double, hi: Double, modifier: Modifier,
    pek: Int? = null, endrePek: (Int?) -> Unit = {},
) {
    val maleren = androidx.compose.ui.text.rememberTextMeasurer()
    val stil = sora(11.sp, FontWeight.SemiBold, T.dempet)
    val tetthet = androidx.compose.ui.platform.LocalDensity.current.density
    // Dra bortover i grafen for å peke på en time (som å holde og dra i iOS-appen).
    fun indeks(x: Float, bredde: Float): Int {
        val b = bredde - 36 * tetthet
        return ((x / b) * (timer.size - 1)).roundToInt().coerceIn(0, max(0, timer.size - 1))
    }
    Canvas(modifier.padding(top = 8.dp).pointerInput(timer) {
        detectHorizontalDragGestures(
            onDragStart = { o -> endrePek(indeks(o.x, size.width.toFloat())) },
            onHorizontalDrag = { e, _ -> e.consume(); endrePek(indeks(e.position.x, size.width.toFloat())) },
            onDragEnd = { endrePek(null) }, onDragCancel = { endrePek(null) },
        )
    }) {
        val venstre = 0f
        val hoyreMarg = 36.dp.toPx()
        val bunnMarg = 20.dp.toPx()
        val b = size.width - hoyreMarg - venstre
        val h = size.height - bunnMarg
        val n = max(1, timer.size - 1).toFloat()
        fun x(i: Int) = venstre + b * i / n
        fun y(v: Double) = (h - (v - lo) / (hi - lo) * h).toFloat()
        // Hjelpelinjer og tallene til høyre.
        for (k in 0..3) {
            val v = lo + (hi - lo) * k / 3
            val yy = y(v)
            drawLine(Color.White.copy(alpha = 0.12f), Offset(venstre, yy), Offset(venstre + b, yy), 1f)
            val t = maleren.measure(vis(v), stil)
            drawText(t, topLeft = Offset(venstre + b + 6.dp.toPx(), yy - t.size.height / 2))
        }
        // Timene under.
        timer.forEachIndexed { i, tm ->
            if (tm.timeTall % 6 == 0) {
                val t = maleren.measure(F.tekst(tm.tid, "HH"), stil)
                drawText(t, topLeft = Offset((x(i) - t.size.width / 2).coerceIn(0f, size.width - t.size.width), h + 4.dp.toPx()))
            }
        }
        for (s in serier) {
            if (s.stolper) {
                val bredde = b / timer.size * 0.7f
                s.verdier.forEachIndexed { i, v ->
                    if (v == null || v <= 0) return@forEachIndexed
                    val yy = min(y(v), h - 2.dp.toPx())
                    drawRoundRect(s.farge, Offset(x(i) - bredde / 2, yy), Size(bredde, h - yy), CornerRadius(3.dp.toPx()))
                }
            } else {
                val p = Path()
                var start = true
                s.verdier.forEachIndexed { i, v ->
                    if (v == null) { start = true; return@forEachIndexed }
                    if (start) p.moveTo(x(i), y(v)) else p.lineTo(x(i), y(v))
                    start = false
                }
                drawPath(p, s.farge, style = Stroke(3.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round,
                    pathEffect = if (s.stiplet) PathEffect.dashPathEffect(floatArrayOf(8f, 8f)) else null))
            }
        }
        pek?.let { i ->
            val xx = x(i)
            drawLine(Color.White, Offset(xx, 0f), Offset(xx, h), 1.5.dp.toPx())
            val linje = serier.lastOrNull { !it.stolper } ?: serier.lastOrNull()
            linje?.verdier?.getOrNull(i)?.let { v ->
                val yy = y(v).coerceIn(0f, h)
                drawCircle(Color.White, 10.dp.toPx(), Offset(xx, yy))
                drawCircle(Color.Black.copy(alpha = 0.7f), 10.dp.toPx(), Offset(xx, yy), style = Stroke(2.dp.toPx()))
            }
        }
        if (iDag && pek == null) {
            val nu = naa()
            val i = timer.indexOfLast { !it.tid.isAfter(nu) }
            if (i >= 0) {
                val brok = (nu.minute / 60f)
                val xx = x(i) + (if (i < timer.size - 1) b / n * brok else 0f)
                drawRect(Color.Black.copy(alpha = 0.25f), Offset(venstre, 0f), Size(xx - venstre, h))
                drawLine(Color.White, Offset(xx, 0f), Offset(xx, h), 1.5.dp.toPx())
                serier.lastOrNull { !it.stolper }?.verdier?.getOrNull(i)?.let { v ->
                    drawCircle(Color.Black, 6.dp.toPx(), Offset(xx, y(v))); drawCircle(Color.White, 4.dp.toPx(), Offset(xx, y(v)))
                }
            }
        }
    }
}

@Composable
private fun Forklaring(maal: Maal, w: Vaer) {
    val (tittel, tekst) = when (maal) {
        Maal.FORHOLD -> "Om temperatur" to "Temperaturen måles i skyggen, to meter over bakken. «Føles som» tar med vind og fuktighet, og sier hvor kaldt eller varmt det kjennes ute."
        Maal.UV -> "Om UV-indeksen" to "UV-indeksen sier hvor sterk solstrålingen er. Fra 3 og oppover bør du bruke solkrem og ta pauser i skyggen midt på dagen."
        Maal.VIND -> "Om vind" to "Vinden er snittet over ti minutter, ti meter over bakken. Vindkast er de sterkeste kastene. Navnene under følger Beauforts skala."
        Maal.NEDBOR -> "Om nedbør" to "Nedbøren er oppgitt i millimeter vann. Når det er snø, gir én millimeter vann omtrent én centimeter snø. Prosenten er sjansen for nedbør i timen."
        Maal.FUKT -> "Om fuktighet" to "Relativ fuktighet sier hvor mye vanndamp lufta holder, sett mot hvor mye den kan holde. Duggpunktet er temperaturen der lufta blir mettet og det dannes dugg."
        Maal.SIKT -> "Om sikt" to "Sikten sier hvor langt du kan se klart. Tåke, dis, regn og snø gjør sikten kortere."
        Maal.TRYKK -> "Om lufttrykk" to "Lufttrykket ved havnivå i hektopascal. Synkende trykk betyr ofte mer vind og nedbør, stigende trykk ofte roligere vær."
    }
    Column(Modifier.fillMaxWidth().seksjon().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(tittel, style = sora(16.sp, FontWeight.SemiBold))
        Text(tekst, style = sora(14.sp, farge = Color.White.copy(alpha = 0.85f)))
        if (maal == Maal.VIND) {
            Spacer(Modifier.height(4.dp))
            val grenser = listOf(0.0, 0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7)
            val naa = F.beaufort(w.wind)
            F.beaufortNavn.forEachIndexed { i, navn ->
                val fra = F.vind(grenser[i])
                val til = grenser.getOrNull(i + 1)?.let { F.vind(it) }
                Row(Modifier.fillMaxWidth().background(if (i == naa) Color.White.copy(alpha = 0.12f) else Color.Transparent, RoundedCornerShape(8.dp)).padding(horizontal = 8.dp, vertical = 3.dp)) {
                    Text("$i", style = mono(13.sp, T.dempet), modifier = Modifier.width(28.dp))
                    Text(navn, style = sora(14.sp), modifier = Modifier.weight(1f))
                    Text(if (til != null) "$fra–$til ${F.vindEnhet}" else "over $fra ${F.vindEnhet}", style = sora(13.sp, farge = T.dempet))
                }
            }
        }
    }
}

/* ---------- dagsvarselet ---------- */

@Composable
private fun DagVarselArk(w: Vaer, start: Int) {
    var dag by remember { mutableIntStateOf(start.coerceIn(0, max(0, w.dager.size - 1))) }
    var timevis by remember { mutableStateOf(false) }
    val d = w.dager.getOrNull(dag) ?: return
    val timer = w.timer(d.date)

    ArkTittel(Glyf.KALENDER, F.langDato(d.date))
    DagVelger(w, dag) { dag = it }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        VaerIkon(d.code, true, 44.dp)
        Column {
            Text(F.beskrivelse(d.code), style = sora(19.sp, FontWeight.SemiBold))
            Text("H:${F.grad(d.hi)}  L:${F.grad(d.lo)} · ${F.mm(w.dagsNedbor(d.date))} · ${F.prosent(d.precipProb)}", style = sora(14.sp, farge = T.dempet))
        }
    }
    Row(Modifier.height(38.dp).tonalFlate(CircleShape).padding(3.dp)) {
        listOf(false to "Perioder", true to "Time for time").forEach { (v, navn) ->
            Box(
                Modifier.height(32.dp).background(if (v == timevis) Color.White.copy(alpha = 0.28f) else Color.Transparent, CircleShape)
                    .trykk { timevis = v }.padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) { Text(navn, style = sora(14.sp, FontWeight.SemiBold)) }
        }
    }
    Column(Modifier.fillMaxWidth().seksjon().animateContentSize()) {
        if (timer.isEmpty()) {
            Text("Ingen timer for denne dagen ennå.", style = sora(14.sp, farge = T.dempet), modifier = Modifier.padding(16.dp))
        } else if (!timevis) {
            val navn = listOf("Natt", "Morgen", "Ettermiddag", "Kveld")
            for (b in 0 until 4) {
                val del = timer.filter { it.timeTall / 6 == b }
                if (del.isEmpty()) continue
                // Den «tyngste» koden i perioden (torden over snø over regn over skyer).
                val kode = del.maxByOrNull { vekt(it.code) }?.code ?: 0
                VarselRad(
                    tittel = "${navn[b]}  ${"%02d".format(b * 6)}–${"%02d".format(b * 6 + 6)}",
                    kode = kode, dagLys = del.any { it.isDay },
                    temp = "${F.grad(del.minOf { it.temp })} / ${F.grad(del.maxOf { it.temp })}",
                    mm = del.sumOf { it.precip }, vind = del.maxOf { it.wind }, retning = del.firstNotNullOfOrNull { it.windDir },
                )
                if (b < 3) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(T.linje))
            }
        } else {
            timer.forEachIndexed { i, h ->
                VarselRad(F.tekst(h.tid, "HH:mm"), h.code, h.isDay, F.grad(h.temp), h.precip, h.wind, h.windDir)
                if (i < timer.size - 1) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(T.linje))
            }
        }
    }
}

private fun vekt(code: Int): Int = when {
    code >= 95 -> 9
    code in 71..86 -> 8
    code in 61..67 || code in 80..82 -> 7
    code in 51..57 -> 6
    code == 45 || code == 48 -> 5
    else -> code
}

@Composable
private fun VarselRad(tittel: String, kode: Int, dagLys: Boolean, temp: String, mm: Double, vind: Double, retning: Double?) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(tittel, style = sora(14.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
        VaerIkon(kode, dagLys, 26.dp)
        Text(temp, style = sora(15.sp, FontWeight.SemiBold), modifier = Modifier.width(76.dp), textAlign = TextAlign.End)
        Text(if (mm > 0) F.mm(mm) else "", style = sora(13.sp, FontWeight.SemiBold, T.regnBla), modifier = Modifier.width(56.dp), textAlign = TextAlign.End)
        Row(Modifier.width(58.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            retning?.let { GlyfIkon(Glyf.PIL, 10.dp, T.dempet, rotasjon = (it + 180).toFloat()) }
            Spacer(Modifier.width(3.dp))
            Text(F.vind(vind), style = sora(14.sp, FontWeight.SemiBold))
        }
    }
}

/* ---------- månen og sola ---------- */

@Composable
private fun MaaneArk(w: Vaer) {
    ArkTittel(Glyf.MAANE, "Månen")
    Row(Modifier.fillMaxWidth().kort(tone = T.skyTone).padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(w.maaneNavn.ifEmpty { "Månefase" }, style = sora(20.sp, FontWeight.SemiBold))
            Linje("Belyst", F.prosent(w.maaneBelyst))
            Linje("Neste fullmåne", w.nesteFull?.let { F.kortDato(it) + " (" + F.ukedag(it) + ")" } ?: "–")
            Linje("Neste nymåne", w.nesteNy?.let { F.kortDato(it) + " (" + F.ukedag(it) + ")" } ?: "–")
        }
        Spacer(Modifier.width(12.dp))
        MaaneFase(w.maaneFase, Modifier.size(110.dp))
    }
    if (w.solMaane.isNotEmpty()) {
        Column(Modifier.fillMaxWidth().seksjon().padding(vertical = 6.dp)) {
            w.solMaane.forEach { s ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(F.kortDag(s.date, w.iDag), style = sora(15.sp, FontWeight.SemiBold), modifier = Modifier.width(64.dp))
                    MaaneFase(s.fase, Modifier.size(24.dp))
                    Spacer(Modifier.width(10.dp))
                    Text(s.navn, style = sora(14.sp), modifier = Modifier.weight(1f))
                    Text(F.prosent(s.belyst), style = sora(14.sp, FontWeight.SemiBold, T.dempet))
                }
            }
        }
    }
}

@Composable
private fun SolArk(w: Vaer) {
    ArkTittel(Glyf.SOL, "Sola")
    Column(Modifier.fillMaxWidth().kort(tone = T.solTone).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SolBue(w.oppgang, w.nedgang, Modifier.fillMaxWidth().height(90.dp))
        Linje("Soloppgang", F.klokke(w.oppgang))
        Linje("Solnedgang", F.klokke(w.nedgang))
        Linje("Dagslys", w.daylight?.let { F.varighet(it) } ?: "–")
        val i0 = w.solMaane.getOrNull(0)?.daylight
        val i1 = w.solMaane.getOrNull(1)?.daylight
        if (i0 != null && i1 != null) {
            val d = i1 - i0
            Text(if (d >= 0) "I morgen blir dagen $d min lengre." else "I morgen blir dagen ${-d} min kortere.", style = sora(14.sp, farge = T.dempet))
        }
    }
    if (w.solMaane.isNotEmpty()) {
        Column(Modifier.fillMaxWidth().seksjon().padding(vertical = 6.dp)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
                Text("", modifier = Modifier.width(64.dp))
                listOf("Opp", "Ned", "Dagslys").forEach { Text(it, style = sora(12.sp, FontWeight.SemiBold, T.svak), modifier = Modifier.weight(1f), textAlign = TextAlign.End) }
            }
            w.solMaane.forEach { s ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Text(F.kortDag(s.date, w.iDag), style = sora(15.sp, FontWeight.SemiBold), modifier = Modifier.width(64.dp))
                    Text(F.klokke(lesTid(s.sunrise)), style = sora(14.sp), modifier = Modifier.weight(1f), textAlign = TextAlign.End)
                    Text(F.klokke(lesTid(s.sunset)), style = sora(14.sp), modifier = Modifier.weight(1f), textAlign = TextAlign.End)
                    Text(s.daylight?.let { F.varighet(it) } ?: "–", style = sora(14.sp, farge = T.dempet), modifier = Modifier.weight(1f), textAlign = TextAlign.End)
                }
            }
        }
    }
}

@Composable
private fun Linje(navn: String, verdi: String) {
    Row(Modifier.fillMaxWidth()) {
        Text(navn, style = sora(15.sp, farge = T.dempet), modifier = Modifier.weight(1f))
        Text(verdi, style = sora(15.sp, FontWeight.SemiBold))
    }
}

/* ---------- MET mot ECMWF ---------- */

@Composable
private fun SammenlignArk(w: Vaer) {
    ArkTittel(Glyf.KALENDER, "MET mot ECMWF")
    val s = w.sammenligning
    if (s == null || s.dager.isEmpty()) {
        Text(s?.feil ?: "Sammenligningen er ikke tilgjengelig nå.", style = sora(15.sp, farge = T.dempet))
        return
    }
    Text(
        "Varselet fra MET Norway ved siden av ECMWF-modellen (fra Open-Meteo). Når de er enige, er varselet sikrere.",
        style = sora(14.sp, farge = Color.White.copy(alpha = 0.85f)),
    )
    Column(Modifier.fillMaxWidth().seksjon().padding(vertical = 6.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
            Text("", modifier = Modifier.width(56.dp))
            Text("MET", style = sora(12.sp, FontWeight.SemiBold, T.gullLys), modifier = Modifier.weight(1f), textAlign = TextAlign.Center)
            Text("ECMWF", style = sora(12.sp, FontWeight.SemiBold, T.lilla), modifier = Modifier.weight(1f), textAlign = TextAlign.Center)
            Text("Avvik", style = sora(12.sp, FontWeight.SemiBold, T.svak), modifier = Modifier.width(48.dp), textAlign = TextAlign.End)
        }
        s.dager.forEach { d ->
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(F.kortDag(d.date, w.iDag), style = sora(15.sp, FontWeight.SemiBold), modifier = Modifier.width(56.dp))
                Modellcelle(d.metKode, d.metMaks, d.metMin, d.metMm, Modifier.weight(1f))
                Modellcelle(d.ecKode, d.ecMaks, d.ecMin, d.ecMm, Modifier.weight(1f))
                val farge = when { d.avvik == null -> T.svak; d.avvik <= 1 -> T.gronn; d.avvik <= 3 -> T.gullLys; else -> T.rod }
                Text(d.avvik?.let { "$it°" } ?: "–", style = sora(14.sp, FontWeight.SemiBold, farge), modifier = Modifier.width(48.dp), textAlign = TextAlign.End)
            }
        }
    }
}

@Composable
private fun Modellcelle(kode: Int?, maks: Double?, min: Double?, mm: Double?, modifier: Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        kode?.let { VaerIkon(it, true, 20.dp) }
        Spacer(Modifier.width(4.dp))
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("${F.gradValgfri(maks)} / ${F.gradValgfri(min)}", style = sora(13.sp, FontWeight.SemiBold))
            if ((mm ?: 0.0) > 0) Text(F.mm(mm ?: 0.0), style = sora(11.sp, farge = T.regnBla))
        }
    }
}
