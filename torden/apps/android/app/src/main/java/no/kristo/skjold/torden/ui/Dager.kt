package no.kristo.skjold.torden.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.torden.data.Dag
import no.kristo.skjold.torden.data.Time
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.naa
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/* ---------------- Skjold Torden: dagslista og tabellen for en dag ----------------
   «Varsel for 7 dager» (TVDagsliste): trykk på en dag, så foldes tabellen for dagen ut rett under den (seks-timers-
   bolker, og «Detaljer» med én rad per time), og siden ruller dagen opp under overskriften. Trykk igjen, så lukkes den
   og siden ruller tilbake dit du var. «Vis flere dager» åpner 21 dager. Som TVTimer.swift og TVDagVarsel.swift. */

/** Én rad i tabellen: en bolk på seks timer, eller én time. */
data class DagRad(
    val id: String, val etikett: String, val kode: Int, val erDag: Boolean, val temp: Double, val mm: Double,
    val sno: Double, val vind: Double, val kast: Double, val retning: Double?,
)

object DagRegning {
    /** Timene for dagen. I dag hoppes timene som er over. */
    fun timer(w: Vaer, dag: String): List<Time> {
        val alle = w.timer(dag)
        if (dag != w.iDag) return alle
        val nu = naa()
        return alle.filter { it.tid.plusHours(1).isAfter(nu) }
    }

    /** De fire bolkene på seks timer. Bolker uten timer er ikke med. */
    fun bolker(timer: List<Time>): List<DagRad> {
        val etiketter = listOf("00–06", "06–12", "12–18", "18–00")
        return (0 until 4).mapNotNull { b -> rad(timer.filter { it.timeTall / 6 == b }, "bolk-$b", etiketter[b]) }
    }

    fun timeRader(timer: List<Time>): List<DagRad> = timer.mapNotNull { h -> rad(listOf(h), "time-" + h.t, h.t.drop(11).take(2)) }

    /** Symbolet til den mest alvorlige timen (ellers den midterste), høyeste temperatur, sum nedbør, snittvind og sterkeste kast. */
    fun rad(del: List<Time>, id: String, etikett: String): DagRad? {
        if (del.isEmpty()) return null
        val midt = del[del.size / 2]
        var valgt = midt
        for (h in del) if (h.code > valgt.code && h.code >= 45) valgt = h
        var maks = del[0].temp
        var mm = 0.0; var sno = 0.0; var vind = 0.0; var kast = 0.0
        for (h in del) {
            maks = max(maks, h.temp); mm += h.precip
            if (h.erSno) sno += h.precip
            vind += h.wind; kast = max(kast, max(h.gust, h.wind))
        }
        return DagRad(id, etikett, valgt.code, midt.isDay, maks, mm, sno, vind / del.size, kast, snittRetning(del))
    }

    /** Snittet av vindretningene (som vektorer, så 350° og 10° blir 0°). */
    fun snittRetning(del: List<Time>): Double? {
        var x = 0.0; var y = 0.0; var n = 0
        for (h in del) {
            val d = h.windDir ?: continue
            val r = d * Math.PI / 180
            x += sin(r); y += cos(r); n++
        }
        if (n == 0) return null
        var g = atan2(x, y) * 180 / Math.PI
        if (g < 0) g += 360
        return g
    }

    /** Hele dagen som én rad (for dager uten timevarsel). */
    fun dagsRad(d: Dag): DagRad = DagRad("dag-" + d.date, "Døgn", d.code, true, d.hi, d.precipSum,
        if (d.code in 71..77 || d.code == 85 || d.code == 86) d.precipSum else 0.0, d.windMax, d.windMax, null)

    /** «Onsdag 16. desember» (uten år). */
    fun tittel(dag: String): String {
        val d = no.kristo.skjold.torden.data.lesDato(dag) ?: return dag
        return d.format(java.time.format.DateTimeFormatter.ofPattern("EEEE d. MMMM", java.util.Locale.forLanguageTag("nb-NO")))
            .replaceFirstChar { it.uppercase() }
    }
}

/** Mest snø: minst halvparten av nedbøren er snø. */
fun erMestSno(mm: Double, sno: Double): Boolean = mm > 0 && sno >= mm * 0.5

/** «1,5 cm» når det er mest snø, ellers «1,5 mm». */
fun nedborTekst(mm: Double, sno: Double): String = if (erMestSno(mm, sno)) F.cm(mm) else F.mm(mm)

/** Nedbøren for en dag, og hvor mye av den som er snø (mm vann). */
fun Vaer.dagsNedborDelt(dag: String): Pair<Double, Double> {
    val t = timer(dag)
    if (t.isEmpty()) {
        val d = dager.firstOrNull { it.date == dag } ?: return 0.0 to 0.0
        return d.precipSum to if (d.code in 71..77 || d.code == 85 || d.code == 86) d.precipSum else 0.0
    }
    return t.sumOf { it.precip } to t.filter { it.erSno }.sumOf { it.precip }
}

/** Hvilken nedbør en time har: snø, sludd eller regn (fargen på stolpene og symbolet). */
enum class NedborType(val farge: Color) {
    REGN(T.regnBla), SLUDD(Color(0xFF8F86FF)), SNO(Color.White);

    companion object {
        fun fra(h: Time): NedborType = when {
            h.code in listOf(56, 57, 66, 67) -> SLUDD
            h.erSno -> SNO
            // Rundt null grader faller det ofte som sludd.
            h.precip > 0 && h.temp > 0.5 && h.temp <= 1.5 -> SLUDD
            else -> REGN
        }
    }
}

private object Kol {
    val tid = 58.dp
    val ikon = 36.dp
    val temp = 52.dp
    val mm = 64.dp
    val vind = 78.dp
}

/** Tabellen for én dag: kolonnehodene, bolkene og «Detaljer» (én rad per time). */
@Composable
fun DagTabell(w: Vaer, dag: Dag, detaljerEndret: ((Boolean) -> Unit)? = null) {
    var detaljer by remember { mutableStateOf(false) }
    val timer = DagRegning.timer(w, dag.date)
    val rader = when {
        timer.isEmpty() -> if (dag.date == w.iDag) emptyList() else listOf(DagRegning.dagsRad(dag))
        detaljer -> DagRegning.timeRader(timer)
        else -> DagRegning.bolker(timer)
    }
    val strek = @Composable { Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.12f))) }
    Column(Modifier.fillMaxWidth()) {
        val hode = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.5f))
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Tid", style = hode, modifier = Modifier.width(Kol.tid))
            Spacer(Modifier.width(Kol.ikon))
            Spacer(Modifier.weight(1f))
            Text(F.tempEnhet, style = hode, modifier = Modifier.width(Kol.temp), textAlign = TextAlign.End)
            Text("Nedbør", style = hode, modifier = Modifier.width(Kol.mm), textAlign = TextAlign.End)
            Text(F.vindEnhet, style = hode, modifier = Modifier.width(Kol.vind), textAlign = TextAlign.End)
        }
        strek()
        for (r in rader) {
            DagRadVisning(r, Modifier.padding(horizontal = 16.dp))
            strek()
        }
        if (rader.isEmpty()) {
            Box(Modifier.padding(horizontal = 16.dp).heightIn(min = 48.dp), contentAlignment = Alignment.CenterStart) {
                Text("Resten av dagen er over.", style = sora(15.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.55f)))
            }
        }
        if (timer.isNotEmpty()) {
            val vri by animateFloatAsState(if (detaljer) 180f else 0f, spring(dampingRatio = 0.86f, stiffness = 300f), label = "pil")
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp).trykk { detaljer = !detaljer; detaljerEndret?.invoke(detaljer) },
                horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(if (detaljer) "Lukk" else "Detaljer", style = sora(16.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.75f)))
                Spacer(Modifier.width(8.dp))
                GlyfIkon(Glyf.NED, 13.dp, Color.White.copy(alpha = 0.75f), modifier = Modifier.rotate(vri))
            }
        }
    }
}

/** Én rad: tid, symbol, temperatur, nedbør og vind med pil. */
@Composable
fun DagRadVisning(r: DagRad, modifier: Modifier = Modifier) {
    val sno = erMestSno(r.mm, r.sno)
    Row(modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(r.etikett, style = sora(17.sp, FontWeight.SemiBold), modifier = Modifier.width(Kol.tid), maxLines = 1)
        Box(Modifier.width(Kol.ikon), contentAlignment = Alignment.Center) { VaerIkon(r.kode, r.erDag, 26.dp) }
        Spacer(Modifier.weight(1f))
        Text(F.grad(r.temp), style = sora(18.sp, FontWeight.SemiBold, if (r.temp >= 0) Color(1f, 0.55f, 0.25f) else T.regnBla),
            modifier = Modifier.width(Kol.temp), textAlign = TextAlign.End)
        Text(if (r.mm < 0.05) "" else F.f1(r.mm) + if (sno) " cm" else " mm", style = sora(15.sp, FontWeight.SemiBold, if (sno) Color.White else T.regnBla),
            modifier = Modifier.width(Kol.mm), textAlign = TextAlign.End, maxLines = 1)
        Row(Modifier.width(Kol.vind), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
            Text(F.vind(r.vind) + " (" + F.vind(r.kast) + ")", style = sora(16.sp, FontWeight.SemiBold), maxLines = 1)
            r.retning?.let {
                Spacer(Modifier.width(5.dp))
                // Retningen er der vinden kommer fra, så pila snus 180°.
                GlyfIkon(Glyf.PIL, 12.dp, Color.White.copy(alpha = 0.8f), rotasjon = (it + 180).toFloat())
            }
        }
    }
}

/* ---------- Dagslista ---------- */

/**
 * Dagslista. `rull(radTopp, maal)`: ruller siden så raden (toppen i skjermpunkter, px) havner på `maal` (px fra toppen
 * av siden), eller rett under den kompakte overskriften når `maal` er null.
 */
@Composable
fun Dagsliste(w: Vaer, modus: String, apneAlle: (Int) -> Unit, rull: (Float, Float?) -> Unit) {
    val dager = w.dager.take(10)
    var apen by remember(w.stedId) { mutableStateOf<String?>(null) }
    val plass = remember { HashMap<String, Float>() }
    var start by remember { mutableStateOf<Float?>(null) }

    fun brett(dag: String) {
        val lukker = apen == dag
        // Første dag som åpnes: husk hvor den sto. Bytter du til en annen dag, beholdes stedet du startet fra.
        if (apen == null) start = plass[dag]
        apen = if (lukker) null else dag
        val y = plass[dag] ?: return
        if (lukker) { start?.let { rull(y, it) }; start = null } else rull(y, null)
    }

    Column(Modifier.fillMaxWidth().kort(radius = 32.dp).padding(horizontal = 6.dp, vertical = 6.dp)) {
        Box(Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp)) { KortTittel(Glyf.KALENDER, "Varsel for ${dager.size} dager") }
        val vannrett = modus == Modus.FORHOLD && LocalDensity.current.fontScale < 1.4f
        if (vannrett) {
            // Ti plasser: de første ni dagene og en knapp i den tiende. Kortere varsler beholdes hele.
            val kortDager = if (dager.size == 10) dager.dropLast(1) else dager
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).height(IntrinsicSize.Min)
                .padding(horizontal = 10.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                kortDager.forEachIndexed { i, d ->
                    val valgt = d.date == apen
                    Column(Modifier.width(72.dp).fillMaxHeight().clip(RoundedCornerShape(28.dp))
                        .background(if (valgt) T.skyTone else T.kortMork).semantics { selected = valgt }
                        .trykk { apen = if (valgt) null else d.date }.padding(horizontal = 5.dp, vertical = 14.dp),
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(F.grad(d.hi), style = sora(16.sp, FontWeight.SemiBold))
                        Text(F.grad(d.lo), style = sora(14.sp, farge = T.dempet))
                        Spacer(Modifier.height(9.dp))
                        AnimertSymbol(d.code, true, 36.dp)
                        Text(F.prosent(d.precipProb), style = sora(12.sp, FontWeight.SemiBold, T.regnBla))
                        Text(F.kortDag(d.date, w.iDag), style = sora(13.sp, FontWeight.SemiBold, if (i == 0) T.gullLys else Color.White), maxLines = 1)
                    }
                }
                // Samme størrelse som dagskortene; dag 10 finnes fortsatt i 21-dagersarket.
                Column(Modifier.width(72.dp).fillMaxHeight().clip(RoundedCornerShape(28.dp))
                    .background(T.skyTone).trykk { apneAlle(kortDager.size) }
                    .padding(horizontal = 5.dp, vertical = 14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center) {
                    Box(Modifier.size(42.dp).background(T.kontroll, RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
                        GlyfIkon(Glyf.HOYRE, 20.dp, T.gullLys)
                    }
                    Spacer(Modifier.height(10.dp))
                    Text("Vis flere dager", style = sora(13.sp, FontWeight.SemiBold), textAlign = TextAlign.Center)
                }
            }
            kortDager.firstOrNull { it.date == apen }?.let { d -> DagTabell(w, d) }
        } else dager.forEachIndexed { i, d ->
            Row(
                Modifier.fillMaxWidth().heightIn(min = 58.dp).clip(RoundedCornerShape(20.dp))
                    .background(if (apen == d.date || i == 0) T.skyTone else Color.Transparent)
                    .trykk { brett(d.date) }.padding(horizontal = 10.dp)
                    .onGloballyPositioned { plass[d.date] = it.positionInRoot().y },
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(F.kortDag(d.date, w.iDag), style = sora(16.sp, FontWeight.SemiBold, if (i == 0) T.gullLys else Color.White), modifier = Modifier.width(48.dp), maxLines = 1)
                when (modus) {
                    Modus.NEDBOR -> NedborRad(w, d)
                    Modus.VIND -> VindRad(w, d)
                    else -> TempRad(w, d, i)
                }
            }
            AnimatedVisibility(
                apen == d.date,
                enter = fadeIn(spring(stiffness = 300f)) + expandVertically(spring(dampingRatio = 0.88f, stiffness = 250f)),
                exit = fadeOut(spring(stiffness = 400f)) + shrinkVertically(spring(dampingRatio = 0.88f, stiffness = 300f)),
            ) {
                Column {
                    Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.12f)))
                    Spacer(Modifier.height(8.dp))
                    DagTabell(w, d) { ut ->
                        val y = plass[d.date] ?: return@DagTabell
                        if (ut) { if (start == null) start = y; rull(y, null) } else start?.let { rull(y, it) }
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
        }
        // Ved stor systemtekst eller andre moduser er dagslista loddrett.
        if (!vannrett) Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).trykk { apneAlle(dager.size) },
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Vis flere dager", style = sora(16.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.75f)))
            Spacer(Modifier.width(8.dp))
            GlyfIkon(Glyf.HOYRE, 13.dp, Color.White.copy(alpha = 0.75f))
        }
    }
}

/** Symbolet, sjansen for nedbør og (når det kommer noe) mengden for døgnet. */
@Composable
private fun DagIkon(w: Vaer, d: Dag) {
    val (mm, s) = w.dagsNedborDelt(d.date)
    val sno = erMestSno(mm, s)
    Column(Modifier.width(50.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        AnimertSymbol(d.code, true, 26.dp)
        if (d.precipProb >= 20) Text(F.prosent(d.precipProb), style = sora(11.sp, FontWeight.SemiBold, T.regnBla), maxLines = 1)
        if (mm >= 0.1) Text(F.f1(mm) + if (sno) " cm" else " mm", style = sora(11.sp, FontWeight.SemiBold,
            if (sno) Color.White.copy(alpha = 0.85f) else T.regnBla.copy(alpha = 0.8f)), maxLines = 1)
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.TempRad(w: Vaer, d: Dag, i: Int) {
    val (lo, hi) = w.tempSpenn
    DagIkon(w, d)
    Text(F.grad(d.lo), style = sora(19.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.55f)), modifier = Modifier.width(42.dp), textAlign = TextAlign.End)
    SpennStolpe(d.lo, d.hi, lo, hi, if (i == 0) w.temp else null, Modifier.weight(1f))
    Text(F.grad(d.hi), style = sora(19.sp, FontWeight.SemiBold), modifier = Modifier.width(42.dp), textAlign = TextAlign.End)
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.NedborRad(w: Vaer, d: Dag) {
    val timer = w.timer(d.date)
    val (mm, s) = w.dagsNedborDelt(d.date)
    val sno = if (mm > 0) erMestSno(mm, s) else d.code in 71..86
    val typer = timer.filter { it.precip > 0 }.map { NedborType.fra(it) }.toSet()
    val blandet = NedborType.SLUDD in typer || (NedborType.SNO in typer && NedborType.REGN in typer)
    val ingen = d.precipProb < 1 && mm < 0.05
    MiniSoyler(timer, d.date == w.iDag, Modifier.weight(1f).height(30.dp))
    Text(nedborTekst(mm, s), style = sora(17.sp, FontWeight.SemiBold, Color.White.copy(alpha = if (ingen) 0.35f else 0.65f)),
        modifier = Modifier.width(62.dp), textAlign = TextAlign.End, maxLines = 1)
    Row(Modifier.width(70.dp).alpha(if (ingen) 0.35f else 1f), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
        if (!ingen) { NedborMerke(sno || NedborType.SNO in typer, blandet); Spacer(Modifier.width(3.dp)) }
        Text(F.prosent(d.precipProb), style = sora(17.sp, FontWeight.SemiBold))
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.VindRad(w: Vaer, d: Dag) {
    val timer = w.timer(d.date)
    val lo = timer.minOfOrNull { it.wind } ?: 0.0
    val hi = timer.maxOfOrNull { it.wind } ?: d.windMax
    val maks = max(4.0, w.timer.maxOfOrNull { it.gust } ?: 4.0)
    MiniVind(timer, maks, d.date == w.iDag, Modifier.weight(1f).height(30.dp))
    Row(Modifier.width(104.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.Bottom) {
        Text("${F.vind(lo)}–${F.vind(hi)}", style = sora(18.sp, FontWeight.SemiBold), maxLines = 1)
        Spacer(Modifier.width(3.dp))
        Text(F.vindEnhet, style = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)))
    }
}

/** Snøfnugg (snø), dråpe (regn), eller snøfnugg med en liten blå dråpe (sludd eller blandet). */
@Composable
fun NedborMerke(sno: Boolean, blandet: Boolean) {
    when {
        blandet -> Box(Modifier.size(17.dp, 16.dp)) {
            Text("❄", style = sora(13.sp, FontWeight.SemiBold), modifier = Modifier.align(Alignment.TopStart))
            GlyfIkon(Glyf.DRAAPE, 8.dp, T.regnBla, modifier = Modifier.align(Alignment.BottomEnd))
        }
        sno -> Text("❄", style = sora(14.sp, FontWeight.SemiBold))
        else -> GlyfIkon(Glyf.DRAAPE, 12.dp, T.regnBla)
    }
}

/** Temperaturspennet for en dag på skalaen for alle dagene, med prikken for nå (TVSpennStolpe). */
@Composable
fun SpennStolpe(lo: Double, hi: Double, minAlle: Double, maxAlle: Double, naa: Double?, modifier: Modifier = Modifier, farge: Color? = null) {
    Canvas(modifier.height(5.dp)) {
        val r = size.height / 2
        drawRoundRect(Color.Black.copy(alpha = 0.22f), cornerRadius = CornerRadius(r))
        val spenn = max(0.1, maxAlle - minAlle)
        val x0 = (size.width * (lo - minAlle) / spenn).toFloat()
        val x1 = (size.width * (hi - minAlle) / spenn).toFloat()
        val b = max(size.height, x1 - x0)
        if (farge != null) drawRoundRect(farge, Offset(x0, 0f), Size(b, size.height), CornerRadius(r))
        else drawRoundRect(TempFarge.gradient(lo, hi), Offset(x0, 0f), Size(b, size.height), CornerRadius(r))
        naa?.let {
            val xn = (size.width * (min(max(it, lo), hi) - minAlle) / spenn).toFloat()
            val rr = (size.height + 3.dp.toPx()) / 2
            drawCircle(Color.White, rr, Offset(xn, r))
            drawCircle(Color.Black.copy(alpha = 0.35f), rr, Offset(xn, r), style = Stroke(1.5.dp.toPx()))
        }
    }
}

/**
 * Stolpene for nedbøren gjennom døgnet (tolv toer-timer). Tomme spor der det ikke kommer noe, en tynn strek for spor av
 * nedbør, fargen etter typen og et lysere bånd midt på dagen. Timen nå har en kant (TVMiniSoyler).
 */
@Composable
fun MiniSoyler(timer: List<Time>, iDag: Boolean, modifier: Modifier) {
    val nu = naa()
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        for (b in 0 until 12) {
            val blokk = timer.filter { it.timeTall / 2 == b }
            val mm = blokk.sumOf { it.precip }
            val type = blokk.maxByOrNull { it.precip }?.let { NedborType.fra(it) } ?: NedborType.REGN
            val forbi = iDag && (blokk.lastOrNull()?.tid?.plusHours(1)?.isBefore(nu) ?: false)
            val naaBlokk = iDag && blokk.any { !it.tid.isAfter(nu) && it.tid.plusHours(1).isAfter(nu) }
            Canvas(Modifier.weight(1f).fillMaxHeight().alpha(if (forbi) 0.4f else 1f)) {
                val r = CornerRadius(size.width / 2)
                drawRoundRect(Color.White.copy(alpha = if (b in 5..7) 0.16f else 0.08f), cornerRadius = r)
                if (mm >= 0.05) {
                    val h = max(size.width, size.height * min(1.0, mm / 3).toFloat())
                    drawRoundRect(type.farge, Offset(0f, size.height - h), Size(size.width, h), r)
                } else if (mm > 0) {
                    val h = 2.5.dp.toPx()
                    drawRoundRect(type.farge, Offset(0f, size.height - h), Size(size.width, h), CornerRadius(h / 2))
                }
                if (naaBlokk) drawRoundRect(Color.White, cornerRadius = r, style = Stroke(1.5.dp.toPx()))
            }
        }
    }
}

/** Minigraf for vinden gjennom dagen: kast som flate, fart som linje. */
@Composable
fun MiniVind(timer: List<Time>, maks: Double, iDag: Boolean, modifier: Modifier) {
    Canvas(modifier.clip(RoundedCornerShape(4.dp)).background(Color.Black.copy(alpha = 0.12f))) {
        if (timer.size < 2) return@Canvas
        val n = (timer.size - 1).toFloat()
        fun y(v: Double) = (size.height - v / maks * size.height).toFloat()
        val flate = Path().apply {
            moveTo(0f, size.height)
            timer.forEachIndexed { i, h -> lineTo(size.width * i / n, y(h.gust)) }
            lineTo(size.width, size.height); close()
        }
        drawPath(flate, T.vindTurkis.copy(alpha = 0.3f))
        val linje = Path().apply { timer.forEachIndexed { i, h -> if (i == 0) moveTo(0f, y(h.wind)) else lineTo(size.width * i / n, y(h.wind)) } }
        drawPath(linje, T.vindTurkis, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        if (iDag) {
            val nu = naa()
            val i = timer.indexOfFirst { it.tid.plusHours(1).isAfter(nu) }
            if (i >= 0) drawCircle(Color.White, 4.dp.toPx(), Offset(size.width * i / n, y(timer[i].wind)))
        }
    }
}

/* ---------- 21 dager ---------- */

/** Én rad i «21 dager», fra værsiden eller langtidsvarselet. */
data class TjueEnDag(val dato: String, val lav: Double?, val hoy: Double?, val sjanse: Double?, val usikker: Boolean)

/** «Vis flere dager»: 21 dager fra i dag, uke for uke (TVDagVarselArk). */
@Composable
fun TjueEnDagerArk(w: Vaer, lukk: () -> Unit) {
    var langtid by remember { mutableStateOf<List<no.kristo.skjold.torden.data.LangDag>?>(null) }
    var henter by remember { mutableStateOf(true) }
    var aapen by remember { mutableStateOf<String?>(null) }
    androidx.compose.runtime.LaunchedEffect(w.lat, w.lon) {
        val la = w.lat; val lo = w.lon
        if (la != null && lo != null) langtid = no.kristo.skjold.torden.data.Ekstra.hentLangtid(la, lo)
        henter = false
    }
    val rader = remember(w, langtid) {
        val ut = w.dager.filter { it.date >= w.iDag }.map { TjueEnDag(it.date, it.lo, it.hi, it.precipProb, false) }.toMutableList()
        for (d in langtid ?: emptyList()) if (ut.none { it.dato == d.dato }) ut += TjueEnDag(d.dato, d.tmin, d.tmaks, d.sjanse, d.kilde == "ensemble")
        ut.sortedBy { it.dato }.take(21)
    }
    val uker = remember(rader) {
        val wf = java.time.temporal.WeekFields.ISO
        val ut = mutableListOf<Pair<Int, MutableList<TjueEnDag>>>()
        for (r in rader) {
            val nr = no.kristo.skjold.torden.data.lesDato(r.dato)?.get(wf.weekOfWeekBasedYear()) ?: 0
            if (ut.isNotEmpty() && ut.last().first == nr) ut.last().second += r else ut += nr to mutableListOf(r)
        }
        ut
    }
    val lo = rader.mapNotNull { it.lav }.minOrNull() ?: -5.0
    val hi = max(rader.mapNotNull { it.hoy }.maxOrNull() ?: 5.0, lo + 1)
    Column(
        Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color(0.07f, 0.12f, 0.23f), Color(0.03f, 0.05f, 0.12f)))),
    ) {
        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 14.dp, bottom = 10.dp)) {
            Box(Modifier.align(Alignment.CenterStart)) { LukkKnapp(lukk) }
            Column(Modifier.align(Alignment.Center).padding(horizontal = 56.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(w.stedNavn, style = sora(19.sp, FontWeight.SemiBold), maxLines = 1)
                Text("21 dager", style = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)))
            }
        }
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 2.dp, bottom = 40.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (rader.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(vertical = 30.dp), contentAlignment = Alignment.Center) {
                    if (henter) androidx.compose.material3.CircularProgressIndicator(color = Color.White)
                    else Text("Fant ikke flere dager for dette stedet.", style = sora(15.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)))
                }
            }
            for ((nr, dager) in uker) {
                Text("Uke $nr", style = sora(16.sp, FontWeight.Medium, Color.White.copy(alpha = 0.7f)), modifier = Modifier.padding(start = 4.dp, top = 8.dp))
                Column(Modifier.fillMaxWidth().kort(radius = 28.dp, tone = T.kort)) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp)) {
                        val st = sora(14.sp, FontWeight.Medium, Color.White.copy(alpha = 0.65f))
                        Spacer(Modifier.width(56.dp))
                        Text("Temp. lav/høy", style = st, modifier = Modifier.weight(1f), textAlign = TextAlign.Center, maxLines = 1)
                        Text("Nedbørsjanse", style = st, modifier = Modifier.width(112.dp), textAlign = TextAlign.End, maxLines = 1)
                    }
                    for (r in dager) {
                        Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.08f)))
                        val timeDag = w.dager.firstOrNull { it.date == r.dato }
                        val kanApnes = timeDag != null && DagRegning.timer(w, timeDag.date).isNotEmpty()
                        TjueEnRad(r, w.iDag, lo, hi, Modifier.trykk { if (kanApnes) aapen = if (aapen == r.dato) null else r.dato }.padding(horizontal = 16.dp))
                        AnimatedVisibility(aapen == r.dato && timeDag != null, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
                            if (timeDag != null) DagTabell(w, timeDag)
                        }
                    }
                }
            }
            if (rader.isNotEmpty()) {
                Text(
                    if (rader.any { it.usikker }) "Data fra MET Norway og modelldata fra Open-Meteo (CC BY 4.0). Jo lenger fram, jo mer usikkert. Dagene fra Open-Meteo er svakere."
                    else "Data fra MET Norway (CC BY 4.0). Jo lenger fram, jo mer usikkert.",
                    style = sora(12.sp, FontWeight.Medium, Color.White.copy(alpha = 0.5f)), modifier = Modifier.padding(horizontal = 4.dp).padding(top = 6.dp),
                )
            }
        }
    }
}

object TjueEnFarger {
    /** Blå i minus, oransje i pluss (tallene). */
    fun tall(t: Double): Color = if (Math.round(t) <= 0) Color(0xFF7FB2FF) else Color(0xFFFF9A4D)

    /** Fargen i stolpen: blå i kulda, lilla rundt null, oransje og rød i varmen. */
    fun stolpe(t: Double): Color = when {
        t <= -8 -> Color(0xFF5B8CFF)
        t <= -2 -> Color(0xFF7F9CF0)
        t <= 1 -> Color(0xFFA58AC9)
        t <= 6 -> Color(0xFFE0705F)
        t <= 15 -> Color(0xFFFF8A4D)
        else -> Color(0xFFFF5A3C)
    }
}

@Composable
private fun TjueEnRad(r: TjueEnDag, iDag: String, lo: Double, hi: Double, modifier: Modifier) {
    val lav = r.lav ?: 0.0
    val hoy = r.hoy ?: lav
    val sjanse = (r.sjanse ?: 0.0).coerceIn(0.0, 100.0)
    val dato = no.kristo.skjold.torden.data.lesDato(r.dato)
    Row(modifier.fillMaxWidth().padding(vertical = 16.dp).alpha(if (r.usikker) 0.62f else 1f),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.width(48.dp)) {
            Text(if (r.dato == iDag) "I dag" else F.kortDag(r.dato, iDag), style = sora(16.sp, FontWeight.SemiBold), maxLines = 1)
            Text(dato?.dayOfMonth?.toString() ?: "", style = sora(15.sp, farge = Color.White.copy(alpha = 0.75f)))
        }
        Text(F.grad(lav), style = sora(19.sp, FontWeight.Medium, TjueEnFarger.tall(lav)), modifier = Modifier.width(44.dp), textAlign = TextAlign.End, maxLines = 1)
        Canvas(Modifier.weight(1f).height(11.dp)) {
            val rr = CornerRadius(size.height / 2)
            drawRoundRect(Color.White.copy(alpha = 0.09f), cornerRadius = rr)
            val span = max(hi - lo, 1.0)
            val x0 = ((lav - lo) / span * size.width).toFloat()
            val x1 = ((hoy - lo) / span * size.width).toFloat()
            val min14 = 14.dp.toPx()
            val b = max(min14, x1 - x0)
            val x = min(max(0f, x0), size.width - min14)
            drawRoundRect(Brush.horizontalGradient(listOf(TjueEnFarger.stolpe(lav), TjueEnFarger.stolpe(hoy)), startX = x, endX = x + b),
                Offset(x, 0f), Size(b, size.height), rr)
        }
        Text(F.grad(hoy), style = sora(19.sp, FontWeight.Medium, TjueEnFarger.tall(hoy)), modifier = Modifier.width(44.dp), maxLines = 1)
        Text("${Math.round(sjanse)} %", style = sora(15.sp, FontWeight.Medium), modifier = Modifier.width(48.dp), textAlign = TextAlign.End, maxLines = 1)
        Canvas(Modifier.size(44.dp, 11.dp)) {
            val rr = CornerRadius(size.height / 2)
            drawRoundRect(Color.White.copy(alpha = 0.09f), cornerRadius = rr)
            if (sjanse > 0) {
                val b = max(11.dp.toPx(), (size.width * sjanse / 100).toFloat())
                drawRoundRect(Brush.horizontalGradient(listOf(Color(0xFF3FA9B5), Color(0xFF8FE6EF)), endX = b), size = Size(b, size.height), cornerRadius = rr)
            }
        }
    }
}
