package no.kristo.skjold.torden.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Time
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.lesTid
import no.kristo.skjold.torden.data.naa
import java.time.ZonedDateTime
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/* ---------------- Skjold Torden: siden for ett sted ----------------
   Stort stedsnavn, stor tynn temperatur, værtekst og H/L. Overskriften toner ut når du ruller, og en kompakt overskrift
   («Oslo / 0° | Tåke») tones inn. Deretter: Forhold / Nedbør / Vind med timesraden, dagslista, nedbørskartet, feltene,
   MET mot ECMWF og kilden nederst (TVSide.swift). */

/** Forhold / Nedbør / Vind. Felles for alle sidene. */
object Modus {
    const val FORHOLD = "temp"
    const val NEDBOR = "rain"
    const val VIND = "wind"
    var valgt by mutableStateOf(FORHOLD)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Side(sted: Sted, apne: (Ark) -> Unit, apneKart: () -> Unit) {
    val w = Torden.vaer[sted.id]
    val f = Torden.feil[sted.id]
    val rull = rememberScrollState()
    val scope = rememberCoroutineScope()
    var oppdaterer by remember { mutableStateOf(false) }
    val tetthet = LocalContext.current.resources.displayMetrics.density

    LaunchedEffect(sted.id) { Torden.hent(sted) }

    PullToRefreshBox(
        isRefreshing = oppdaterer,
        onRefresh = { scope.launch { oppdaterer = true; Torden.hentNaa(sted); oppdaterer = false } },
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rull).statusBarsPadding().padding(horizontal = 16.dp)
                .padding(bottom = 120.dp).navigationBarsPadding(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Hode(sted, w) { rull.value / tetthet }
            when {
                w != null -> Column(Modifier.fillMaxWidth().widthIn(max = 700.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Innhold(w, apne, apneKart)
                }
                f != null -> Feil(f) { Torden.hent(sted, tving = true) }
                else -> CircularProgressIndicator(Modifier.padding(top = 60.dp), color = Color.White)
            }
        }
        // Den kompakte overskriften tones inn når den store er rullet bort.
        val kompakt = ((rull.value / tetthet - 150f) / 40f).coerceIn(0f, 1f)
        if (kompakt > 0f) {
            Column(
                Modifier.fillMaxWidth().alpha(kompakt).background(Color.Black.copy(alpha = 0.25f * kompakt)).statusBarsPadding().padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(w?.stedNavn ?: sted.navn, style = sora(26.sp), maxLines = 1)
                Text(w?.let { F.grad(it.temp) + " | " + F.beskrivelse(it.code) } ?: "", style = sora(18.sp, FontWeight.SemiBold))
            }
        }
    }
}

@Composable
private fun Hode(sted: Sted, w: Vaer?, rullet: () -> Float) {
    Column(
        Modifier.fillMaxWidth().height(300.dp).padding(top = 36.dp).semantics(mergeDescendants = true) { heading() },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (sted.id == Sted.GPS) {
            Row(Modifier.graphicsLayer { alpha = max(0f, 1 - rullet() / 60f) }, verticalAlignment = Alignment.CenterVertically) {
                GlyfIkon(Glyf.POSISJON, 12.dp)
                Spacer(Modifier.width(4.dp))
                Text("MIN POSISJON", style = sora(13.sp, FontWeight.SemiBold).copy(letterSpacing = 0.6.sp))
            }
        }
        Text(w?.stedNavn ?: sted.navn, style = sora(36.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            w?.let { F.grad(it.temp) } ?: "–",
            style = sora(100.sp).copy(lineHeight = 108.sp),
            modifier = Modifier.padding(start = 24.dp).graphicsLayer {
                val k = max(0f, 1 - rullet() / 110f)
                alpha = k; scaleX = 0.85f + 0.15f * k; scaleY = scaleX
            },
        )
        val fade = Modifier.graphicsLayer { alpha = max(0f, 1 - rullet() / 110f) }
        Text(w?.let { F.beskrivelse(it.code) } ?: " ", style = sora(22.sp, FontWeight.SemiBold), modifier = fade)
        Text(w?.let { "H:${F.gradValgfri(it.hi)}  L:${F.gradValgfri(it.lo)}" } ?: " ", style = sora(20.sp, FontWeight.SemiBold), modifier = fade)
    }
}

@Composable
private fun Innhold(w: Vaer, apne: (Ark) -> Unit, apneKart: () -> Unit) {
    val modus = Modus.valgt
    TimeKort(w, modus) {
        apne(Ark.Detalj(when (modus) { Modus.NEDBOR -> Maal.NEDBOR; Modus.VIND -> Maal.VIND; else -> Maal.FORHOLD }))
    }
    Dagsliste(w, modus) { i -> apne(Ark.DagVarsel(i)) }
    w.ski?.let { s ->
        Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            KortTittel(Glyf.TERMOMETER, "SKIFØRE")
            Text(s, style = sora(16.sp))
        }
    }
    RadarKort(w, apneKart)
    Felter(w) { k ->
        when (k) {
            "vind" -> apne(Ark.Detalj(Maal.VIND))
            "maane" -> apne(Ark.Maane)
            "sol" -> apne(Ark.Sol)
            "uv" -> apne(Ark.Detalj(Maal.UV))
            "foles" -> apne(Ark.Detalj(Maal.FORHOLD, foles = true))
            "snitt" -> apne(Ark.Detalj(Maal.FORHOLD))
            "nedbor" -> apne(Ark.Detalj(Maal.NEDBOR))
            "sikt" -> apne(Ark.Detalj(Maal.SIKT))
            "fukt" -> apne(Ark.Detalj(Maal.FUKT))
            "trykk" -> apne(Ark.Detalj(Maal.TRYKK))
        }
    }
    SammenlignKort(w) { apne(Ark.Sammenlign) }
    Bunntekst(w)
}

@Composable
private fun Bunntekst(w: Vaer) {
    val c = LocalContext.current
    Column(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.fillMaxWidth().padding(vertical = 6.dp).height(1.dp).background(Color.White.copy(alpha = 0.2f)))
        Text("Været for ${w.stedNavn}", style = sora(17.sp, FontWeight.SemiBold))
        Text(
            if (w.mock) "Eksempeldata – serveren fikk ikke kontakt med MET." else "Oppdatert " + F.klokke(
                java.time.Instant.ofEpochMilli(w.hentet).atZone(no.kristo.skjold.torden.data.OSLO)),
            style = sora(14.sp, farge = Color.White.copy(alpha = 0.7f)),
        )
        Text(
            "Data fra MET Norway (CC BY 4.0) og Open-Meteo ↗",
            style = sora(13.sp, farge = Color.White.copy(alpha = 0.75f)).copy(textDecoration = TextDecoration.Underline),
            modifier = Modifier.trykk { runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(w.kildeUrl))) } },
        )
    }
}

@Composable
private fun Feil(tekst: String, igjen: () -> Unit) {
    Column(Modifier.padding(top = 40.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Fikk ikke hentet været", style = sora(17.sp, FontWeight.SemiBold))
        Text(tekst, style = sora(14.sp, farge = Color.White.copy(alpha = 0.8f)), textAlign = TextAlign.Center)
        Box(Modifier.height(40.dp).glass(CircleShape).trykk(igjen).padding(horizontal = 18.dp), contentAlignment = Alignment.Center) {
            Text("Prøv igjen", style = sora(15.sp, FontWeight.SemiBold))
        }
    }
}

@Composable
fun KortTittel(ikon: Glyf, tekst: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        GlyfIkon(ikon, 13.dp, Color.White.copy(alpha = 0.6f))
        Text(tekst.uppercase(), style = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)).copy(letterSpacing = 0.4.sp))
    }
}

/* ---------- Forhold / Nedbør / Vind med timesraden ---------- */

/** Et element i timesraden: en time, eller soloppgang/solnedgang. */
private class TimePunkt(val id: String, val tid: ZonedDateTime, val time: Time?, val sol: String?)

private fun punkter(w: Vaer): List<TimePunkt> {
    val timer = w.neste24
    val forste = timer.firstOrNull()?.tid ?: return emptyList()
    val siste = timer.last().tid
    val hendelser = w.dager.take(2).flatMap { d -> listOfNotNull(lesTid(d.sunrise)?.let { it to "opp" }, lesTid(d.sunset)?.let { it to "ned" }) }
    val ut = mutableListOf<TimePunkt>()
    timer.forEachIndexed { i, h ->
        ut += TimePunkt(h.t, h.tid, h, null)
        val slutt = h.tid.plusHours(1)
        for ((t, s) in hendelser) if (!t.isBefore(h.tid) && t.isBefore(slutt) && t.isAfter(forste) && !t.isAfter(siste.plusHours(1))) ut += TimePunkt("$s$i", t, null, s)
    }
    return ut
}

@Composable
fun ModusVelger(valgt: String, sno: Boolean, endre: (String) -> Unit) {
    Row(Modifier.height(38.dp).glass(CircleShape).padding(3.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        listOf(Modus.FORHOLD to Glyf.TERMOMETER, Modus.NEDBOR to Glyf.DRAAPE, Modus.VIND to Glyf.VIND).forEach { (id, g) ->
            Box(
                Modifier.size(44.dp, 32.dp).background(if (id == valgt) Color.White.copy(alpha = 0.28f) else Color.Transparent, CircleShape).trykk { endre(id) },
                contentAlignment = Alignment.Center,
            ) { GlyfIkon(g, 16.dp, Color.White.copy(alpha = if (id == valgt) 1f else 0.75f)) }
        }
    }
}

@Composable
private fun TimeKort(w: Vaer, modus: String, apne: () -> Unit) {
    val p = remember(w, Torden.fahrenheit, Torden.kmt) { punkter(w) }
    val sno = w.snoNeste()
    val celle = 58.dp
    Column(Modifier.fillMaxWidth().kort().animateContentSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 14.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f).trykk(apne)) {
                Text(when (modus) { Modus.NEDBOR -> "Nedbør"; Modus.VIND -> "Vind"; else -> "Forhold" }, style = tittelStil)
                Text(
                    when (modus) {
                        Modus.NEDBOR -> "Mengde · Sjanse for " + (if (sno) "snø" else "nedbør")
                        Modus.VIND -> "Fart (${F.vindEnhet}) · Vindkast"
                        else -> "Temperatur (${F.tempEnhet})"
                    },
                    style = sora(14.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.7f)), maxLines = 1,
                )
            }
            ModusVelger(modus, sno) { Modus.valgt = it }
        }
        Box(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 8.dp).padding(bottom = 6.dp)) {
            Row(Modifier.height(136.dp)) {
                p.forEachIndexed { i, pt ->
                    Column(Modifier.width(celle).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(if (i == 0) "Nå" else F.tekst(pt.tid, if (pt.sol == null) "HH" else "HH:mm"), style = sora(16.sp, FontWeight.SemiBold),
                            modifier = Modifier.height(28.dp), maxLines = 1)
                        val h = pt.time
                        when {
                            pt.sol != null -> {
                                Box(Modifier.height(34.dp), contentAlignment = Alignment.Center) { GlyfIkon(if (pt.sol == "opp") Glyf.SOL_OPP else Glyf.SOL_NED, 24.dp) }
                                Spacer(Modifier.height(16.dp))
                                Text(if (pt.sol == "opp") "Sol opp" else "Sol ned", style = sora(12.sp, FontWeight.SemiBold), maxLines = 1)
                            }
                            h == null -> {}
                            modus == Modus.NEDBOR -> NedborCelle(h)
                            modus == Modus.VIND -> VindCelle(h)
                            else -> {
                                Box(Modifier.height(34.dp), contentAlignment = Alignment.Center) { VaerIkon(h.code, h.isDay, 28.dp) }
                                Text(if (h.precipProb >= 20) F.prosent(h.precipProb) else " ", style = sora(12.sp, FontWeight.SemiBold, T.regnBla))
                                Text(F.grad(h.temp), style = sora(19.sp, FontWeight.SemiBold), modifier = Modifier.padding(top = 4.dp))
                            }
                        }
                    }
                }
            }
            if (modus == Modus.VIND) VindLinje(p, Modifier.align(Alignment.BottomStart).width(celle * p.size).height(40.dp))
        }
    }
}

@Composable
private fun NedborCelle(h: Time) {
    val andel = min(1.0, h.precip / 4.0).toFloat()
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Canvas(Modifier.size(34.dp, 60.dp).clip(RoundedCornerShape(8.dp))) {
            drawRect(Color.White.copy(alpha = 0.12f))
            for (k in 1..2) drawLine(Color.White.copy(alpha = 0.25f), Offset(3f, size.height * k / 3), Offset(size.width - 3f, size.height * k / 3), 1f)
            if (h.precip > 0) {
                val hh = max(4.dp.toPx(), size.height * andel)
                drawRoundRect(if (h.erSno) Color.White else T.regnBla, Offset(0f, size.height - hh), Size(size.width, hh), CornerRadius(8.dp.toPx()))
            }
        }
        Text(F.prosent(h.precipProb), style = sora(13.sp, FontWeight.SemiBold, if (h.precipProb >= 20) T.regnBla else Color.White.copy(alpha = 0.5f)))
    }
}

@Composable
private fun VindCelle(h: Time) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.height(30.dp), contentAlignment = Alignment.Center) { Text(F.vind(h.wind), style = sora(19.sp, FontWeight.SemiBold)) }
        Text(F.vindEnhet, style = sora(12.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.75f)))
        Box(Modifier.height(18.dp), contentAlignment = Alignment.Center) {
            h.windDir?.let { GlyfIkon(Glyf.PIL, 10.dp, Color.White.copy(alpha = 0.7f), rotasjon = (it + 180).toFloat()) }
        }
    }
}

/** Vindkurven nederst i timesraden: vindkast som flate, fart som linje. */
@Composable
private fun VindLinje(p: List<TimePunkt>, modifier: Modifier) {
    Canvas(modifier) {
        val celle = size.width / max(1, p.size)
        val maks = max(4.0, p.mapNotNull { it.time?.gust }.maxOrNull() ?: 4.0)
        val fart = mutableListOf<Offset>(); val kast = mutableListOf<Offset>()
        p.forEachIndexed { i, pt ->
            val h = pt.time ?: return@forEachIndexed
            val x = celle * (i + 0.5f)
            fart += Offset(x, (size.height - h.wind / maks * (size.height - 6) - 3).toFloat())
            kast += Offset(x, (size.height - h.gust / maks * (size.height - 6) - 3).toFloat())
        }
        if (kast.isEmpty()) return@Canvas
        val flate = Path().apply { moveTo(kast.first().x, size.height); kast.forEach { lineTo(it.x, it.y) }; lineTo(kast.last().x, size.height); close() }
        drawPath(flate, T.vindTurkis.copy(alpha = 0.28f))
        val linje = Path().apply { fart.forEachIndexed { i, o -> if (i == 0) moveTo(o.x, o.y) else lineTo(o.x, o.y) } }
        drawPath(linje, T.vindTurkis, style = Stroke(3.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        fart.firstOrNull()?.let { drawCircle(Color.Black, 6.dp.toPx(), it); drawCircle(Color.White, 4.dp.toPx(), it) }
    }
}

/* ---------- dagslista ---------- */

@Composable
private fun Dagsliste(w: Vaer, modus: String, apne: (Int) -> Unit) {
    var alle by remember { mutableStateOf(false) }
    val standard = 7
    val dager = if (alle || w.dager.size <= standard) w.dager else w.dager.take(standard)
    val flere = w.dager.size > standard
    Column(Modifier.fillMaxWidth().kort().animateContentSize().padding(bottom = 4.dp)) {
        Box(Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp)) { KortTittel(Glyf.KALENDER, "Varsel for ${dager.size} dager") }
        dager.forEachIndexed { i, d ->
            Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp).trykk { apne(i) }.padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(F.kortDag(d.date, w.iDag), style = sora(18.sp, FontWeight.SemiBold), modifier = Modifier.width(62.dp), maxLines = 1)
                when (modus) {
                    Modus.NEDBOR -> {
                        val timer = w.timer(d.date)
                        val sno = timer.any { it.erSno && it.precip > 0 } || d.code in 71..86
                        MiniSoyler(timer, d.date == w.iDag, Modifier.weight(1f).height(26.dp))
                        Text(F.mm(w.dagsNedbor(d.date)), style = sora(16.sp, FontWeight.SemiBold, T.regnBla), modifier = Modifier.width(64.dp), textAlign = TextAlign.End, maxLines = 1)
                        Row(Modifier.width(60.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                            if (d.precipProb >= 10) { if (sno) Text("❄", style = sora(12.sp)) else GlyfIkon(Glyf.DRAAPE, 11.dp); Spacer(Modifier.width(2.dp)) }
                            Text(F.prosent(d.precipProb), style = sora(16.sp, FontWeight.SemiBold))
                        }
                    }
                    Modus.VIND -> {
                        val timer = w.timer(d.date)
                        val lo = timer.minOfOrNull { it.wind } ?: 0.0
                        val hi = timer.maxOfOrNull { it.wind } ?: d.windMax
                        val maks = max(4.0, w.timer.maxOfOrNull { it.gust } ?: 4.0)
                        MiniVind(timer, maks, d.date == w.iDag, Modifier.weight(1f).height(30.dp))
                        Row(Modifier.width(104.dp), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.Bottom) {
                            Text("${F.vind(lo)}–${F.vind(hi)}", style = sora(17.sp, FontWeight.SemiBold), maxLines = 1)
                            Spacer(Modifier.width(3.dp))
                            Text(F.vindEnhet, style = sora(12.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)))
                        }
                    }
                    else -> {
                        val (lo, hi) = w.tempSpenn
                        Column(Modifier.width(40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            VaerIkon(d.code, true, 26.dp)
                            if (d.precipProb >= 20) Text(F.prosent(d.precipProb), style = sora(10.sp, FontWeight.SemiBold, T.regnBla), maxLines = 1)
                        }
                        Text(F.grad(d.lo), style = sora(18.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.55f)), modifier = Modifier.width(40.dp), textAlign = TextAlign.End)
                        SpennStolpe(d.lo, d.hi, lo, hi, if (i == 0) w.temp else null, Modifier.weight(1f))
                        Text(F.grad(d.hi), style = sora(18.sp, FontWeight.SemiBold), modifier = Modifier.width(40.dp), textAlign = TextAlign.End)
                    }
                }
            }
            if (i < dager.size - 1 || flere) Box(Modifier.padding(horizontal = 16.dp).fillMaxWidth().height(1.dp).background(T.linje))
        }
        if (flere) {
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).trykk { alle = !alle }, horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Text(if (alle) "Vis færre dager  ▴" else "Vis flere dager  ▾", style = sora(16.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.75f)))
            }
        }
    }
}

/** Temperaturspennet for en dag på skalaen for alle dagene, med prikken for nå. */
@Composable
fun SpennStolpe(lo: Double, hi: Double, minAlle: Double, maxAlle: Double, naa: Double?, modifier: Modifier = Modifier) {
    Canvas(modifier.height(6.dp)) {
        val r = size.height / 2
        drawRoundRect(Color.Black.copy(alpha = 0.25f), cornerRadius = CornerRadius(r))
        val spenn = (maxAlle - minAlle).coerceAtLeast(1.0)
        val a = ((lo - minAlle) / spenn).toFloat().coerceIn(0f, 1f) * size.width
        val b = ((hi - minAlle) / spenn).toFloat().coerceIn(0f, 1f) * size.width
        drawRoundRect(TempFarge.gradient(lo, hi), Offset(a, 0f), Size(max(size.height, b - a), size.height), CornerRadius(r))
        naa?.let {
            val x = ((it - minAlle) / spenn).toFloat().coerceIn(0f, 1f) * size.width
            drawCircle(Color.Black.copy(alpha = 0.5f), r * 1.6f, Offset(x, r)); drawCircle(Color.White, r * 1.1f, Offset(x, r))
        }
    }
}

@Composable
private fun MiniSoyler(timer: List<Time>, iDag: Boolean, modifier: Modifier) {
    val nu = naa()
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        for (b in 0 until 12) {
            val blokk = timer.filter { it.timeTall / 2 == b }
            val mm = blokk.sumOf { it.precip }
            val sno = blokk.any { it.erSno && it.precip > 0 }
            val forbi = iDag && (blokk.lastOrNull()?.tid?.plusHours(1)?.isBefore(nu) ?: false)
            Canvas(Modifier.weight(1f).fillMaxHeight().alpha(if (forbi) 0.4f else 1f)) {
                drawRoundRect(Color.Black.copy(alpha = 0.22f), cornerRadius = CornerRadius(2.5.dp.toPx()))
                if (mm > 0) {
                    val h = max(3.dp.toPx(), size.height * min(1.0, mm / 3).toFloat())
                    drawRoundRect(if (sno) Color.White else T.regnBla, Offset(0f, size.height - h), Size(size.width, h), CornerRadius(2.5.dp.toPx()))
                }
            }
        }
    }
}

@Composable
private fun MiniVind(timer: List<Time>, maks: Double, iDag: Boolean, modifier: Modifier) {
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

/* ---------- nedbørskartet og MET mot ECMWF ---------- */

@Composable
private fun RadarKort(w: Vaer, apne: () -> Unit) {
    Column(Modifier.fillMaxWidth().kort().trykk(apne).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        KortTittel(Glyf.DRAAPE, "Nedbørskart")
        val tekst = w.nesteRegnT?.let { lesTid(it) }?.let { t ->
            val mm = w.nesteRegnMm ?: 0.0
            if (!t.isAfter(naa().plusMinutes(30))) "Nedbør nå (${F.mm(mm)} i timen)." else "Neste nedbør ${if (t.toLocalDate() == naa().toLocalDate()) "kl. " + F.klokke(t) else F.ukedag(t.toLocalDate().toString()).lowercase() + " kl. " + F.klokke(t)}."
        } ?: "Ingen nedbør de neste dagene."
        Text(tekst, style = sora(15.sp))
        Box(Modifier.fillMaxWidth().height(220.dp).clip(RoundedCornerShape(14.dp))) {
            KartFlate(w.lat ?: 59.91, w.lon ?: 10.75, startZoom = 6.5, interaktiv = false, lag = KartLag.NEDBOR, steg = 0, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
private fun SammenlignKort(w: Vaer, apne: () -> Unit) {
    val s = w.sammenligning ?: return
    Column(Modifier.fillMaxWidth().kort().trykk(apne).padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        KortTittel(Glyf.KALENDER, "MET mot ECMWF")
        if (s.dager.isEmpty()) {
            Text(s.feil ?: "ECMWF svarte ikke.", style = sora(15.sp, farge = T.dempet))
            return@Column
        }
        val enighet = when (s.enighet) { "good" -> "God enighet"; "mid" -> "Middels enighet"; "bad" -> "Lite enighet"; else -> "Enighet" }
        val farge = when (s.enighet) { "good" -> T.gronn; "mid" -> T.gullLys; "bad" -> T.rod; else -> Color.White }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(10.dp).background(farge, CircleShape))
            Text(enighet, style = sora(18.sp, FontWeight.SemiBold))
            s.snittAvvik?.let { Text("· snitt ${F.f1(it)}° avvik", style = sora(14.sp, farge = T.dempet)) }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            s.dager.take(7).forEach { d ->
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(F.kortDag(d.date, w.iDag).take(5), style = sora(11.sp, FontWeight.SemiBold, T.dempet))
                    Text(d.metMaks?.let { F.grad(it) } ?: "–", style = sora(14.sp, FontWeight.SemiBold))
                    Text(d.ecMaks?.let { F.grad(it) } ?: "–", style = sora(14.sp, farge = T.lilla))
                }
            }
        }
        Text("Øverst MET Norway, under ECMWF (Open-Meteo). Makstemperatur per dag.", style = sora(12.sp, farge = T.svak))
    }
}
