package no.kristo.skjold.torden.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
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
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.data.Ekstra
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Time
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.lesTid
import java.time.ZonedDateTime
import kotlin.math.max
import kotlin.math.min

/* ---------------- Skjold Torden: siden for ett sted ----------------
   Stort stedsnavn, stor tynn temperatur, værtekst, H/L og «Føles som». Overskriften krymper til «Oslo / 0° | Tåke» når du
   ruller, og kortene glir under den. Deretter: farevarsler og nedbør den neste timen øverst, Forhold / Nedbør / Vind med
   timesraden, dagslista, skiføret, feltene og kilden nederst. På brede skjermer står kortene i to kolonner (TVSide.swift). */

/** Forhold / Nedbør / Vind. Felles for alle sidene. */
object Modus {
    const val FORHOLD = "temp"
    const val NEDBOR = "rain"
    const val VIND = "wind"
    var valgt by mutableStateOf(FORHOLD)
}

/** Feltene redigeres (felles for sidene, så sveip ikke avbryter). */
object FeltRedigering {
    var pa by mutableStateOf(false)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Side(sted: Sted, apne: (Ark) -> Unit, apneKart: () -> Unit, bred: Boolean = false, stille: Boolean = false) {
    val w = Torden.vaer[sted.id]
    val f = Torden.feil[sted.id]
    val rull = rememberScrollState()
    val scope = rememberCoroutineScope()
    var oppdaterer by remember { mutableStateOf(false) }
    val tetthet = LocalDensity.current.density
    var visningTopp by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(sted.id) { Torden.hent(sted) }
    LaunchedEffect(w?.lat, w?.lon) { Ekstra.hentForSted(w?.lat, w?.lon) }

    // Bare hvor kompakt toppen er (0–1) leses av masken og den kompakte overskriften.
    val kompakt by remember { derivedStateOf { (((rull.value / tetthet) - 150f) / 40f).coerceIn(0f, 1f) } }
    SymbolKlokke(stille) {
        Box(Modifier.fillMaxSize()) {
            PullToRefreshBox(
                isRefreshing = oppdaterer,
                onRefresh = { scope.launch { oppdaterer = true; Torden.hentNaa(sted); oppdaterer = false } },
                modifier = Modifier.fillMaxSize().statusBarsPadding(),
            ) {
                Box(
                    Modifier.fillMaxSize().onGloballyPositioned { visningTopp = it.boundsInRoot().top }
                        // Kortene forsvinner under den kompakte overskriften (TVRulleMaske): 78 tett, så 18 med overgang.
                        .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                        .drawWithContent {
                            drawContent()
                            val k = kompakt
                            if (k > 0f) {
                                val a = 78.dp.toPx(); val b = 18.dp.toPx()
                                val synlig = 1 - k
                                drawRect(Color.Black.copy(alpha = synlig), size = Size(size.width, a), blendMode = BlendMode.DstIn)
                                drawRect(Brush.verticalGradient(listOf(Color.Black.copy(alpha = synlig), Color.Black), startY = a, endY = a + b),
                                    topLeft = Offset(0f, a), size = Size(size.width, b), blendMode = BlendMode.DstIn)
                            }
                        },
                ) {
                    Column(
                        Modifier.fillMaxSize().verticalScroll(rull).padding(horizontal = 16.dp).padding(bottom = 120.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (w == null) Hode(sted, null) { rull.value / tetthet }
                        when {
                            w != null -> Column(
                                Modifier.widthIn(max = if (bred) 1320.dp else 700.dp).fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                if (f != null) Text("Viser tidligere vær fra " +
                                    android.text.format.DateFormat.format("dd.MM. HH:mm", w.hentet), style = sora(15.sp, FontWeight.SemiBold))
                                Innhold(w, bred, apne, apneKart, hode = { Hode(sted, w) { rull.value / tetthet } }) { radTopp, maal ->
                                    // Uten mål: rett under den kompakte overskriften. Med: tilbake der dagen sto.
                                    val m = maal?.let { it - visningTopp } ?: (104 * tetthet)
                                    val ny = (rull.value + (radTopp - visningTopp) - m).toInt().coerceIn(0, rull.maxValue + 4000)
                                    scope.launch { rull.animateScrollTo(ny) }
                                }
                            }
                            f != null -> Feil(f) { Torden.hent(sted, tving = true) }
                            else -> CircularProgressIndicator(Modifier.padding(top = 60.dp), color = Color.White)
                        }
                    }
                }
                // Den kompakte overskriften tones inn når den store er rullet bort.
                if (kompakt > 0f) {
                    Column(
                        Modifier.fillMaxWidth().graphicsLayer { alpha = kompakt }.padding(top = 4.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(if (sted.id == Sted.GPS) sted.navn else w?.stedNavn ?: sted.navn, style = sora(30.sp), maxLines = 1)
                        Text(w?.let { F.grad(it.temp) + " | " + F.beskrivelse(it.code) } ?: "", style = sora(20.sp, FontWeight.SemiBold), maxLines = 1)
                    }
                }
            }
        }
    }
}

@Composable
private fun Hode(sted: Sted, w: Vaer?, rullet: () -> Float) {
    Column(
        Modifier.fillMaxWidth().padding(top = 22.dp, bottom = 16.dp).heightIn(min = 258.dp).semantics(mergeDescendants = true) { heading() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        fun Modifier.fade(over: Float, krymp: Boolean = false) = this.graphicsLayer {
            val k = max(0f, 1 - rullet() / over)
            alpha = k
            if (krymp) { scaleX = 0.92f + 0.08f * k; scaleY = scaleX }
        }
        if (sted.id == Sted.GPS && sted.navn != "Min posisjon") {
            Row(Modifier.fade(60f), verticalAlignment = Alignment.CenterVertically) {
                GlyfIkon(Glyf.POSISJON, 12.dp)
                Spacer(Modifier.width(4.dp))
                Text("Min posisjon", style = sora(13.sp, FontWeight.SemiBold))
            }
        }
        Text(if (sted.id == Sted.GPS) sted.navn else w?.stedNavn ?: sted.navn, style = sora(24.sp, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(w?.let { F.beskrivelse(it.code) } ?: " ", style = sora(20.sp, FontWeight.Normal), modifier = Modifier.fade(110f))
        BoxWithConstraints(Modifier.fillMaxWidth().fade(110f, krymp = true)) {
            val kompakt = maxWidth < 330.dp || LocalDensity.current.fontScale > 1.2f
            Row(Modifier.align(Alignment.Center), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(w?.let { F.grad(it.temp) } ?: "–",
                    style = sora(if (kompakt) 76.sp else 112.sp, FontWeight.SemiBold).copy(lineHeight = if (kompakt) 88.sp else 124.sp),
                    maxLines = 1)
                if (w != null) AnimertSymbol(w.code, w.isDay, if (kompakt) 46.dp else 74.dp)
            }
        }
        Text(w?.let { "Føles som ${F.grad(it.feels)}" } ?: " ",
            style = sora(16.sp, farge = Color.White.copy(alpha = 0.88f)), modifier = Modifier.fade(110f))
        Text(w?.let { "Høy ${F.gradValgfri(it.hi)}  ·  Lav ${F.gradValgfri(it.lo)}" } ?: " ",
            style = sora(14.sp, FontWeight.SemiBold), modifier = Modifier.fade(90f))
    }
}

@Composable
private fun Innhold(w: Vaer, bred: Boolean, apne: (Ark) -> Unit, apneKart: () -> Unit, hode: @Composable () -> Unit, rull: (Float, Float?) -> Unit) {
    val modus = Modus.valgt
    if (!bred) hode()
    // Farevarsler fra MET øverst, og nedbør den neste timen. Begge kan holdes inne for å flyttes ned eller skjules.
    // Tomme kort tegnes ikke (ellers ville de gitt luft mellom kortene).
    if (w.lat != null && w.lon != null) {
        Ekstra.varselFeil[Ekstra.nokkel(w.lat, w.lon)]?.let { melding ->
            Text(melding, style = sora(15.sp, FontWeight.SemiBold), modifier = Modifier.padding(12.dp))
        }
    }
    if (Ekstra.aktive(w.lat, w.lon).isNotEmpty()) ToppPlass("farevarsel") { FarevarselKort(w) { id -> apne(Ark.Farevarsel(id)) } }
    if (NaaNedbor.relevant(w)) ToppPlass("naanedbor") { NaaNedborKort(w) }
    val timer = @Composable {
        TimeKort(w, modus) { m -> apne(if (m == Modus.NEDBOR) Ark.NedborOversikt() else Ark.Detalj(if (m == Modus.VIND) Maal.VIND else Maal.FORHOLD)) }
    }
    val dager = @Composable { Dagsliste(w, modus, apneAlle = { i -> apne(Ark.TjueEn(i)) }, apneDag = { i -> apne(Ark.DagOversikt(i)) }, rull = rull) }
    val ski = @Composable {
        w.ski?.let { s ->
            Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                KortTittel(Glyf.TERMOMETER, "Skiføre")
                Text(s, style = sora(16.sp))
            }
        }
    }
    val felter = @Composable {
        Felter(w, FeltRedigering.pa, { FeltRedigering.pa = it }) { k ->
            when (k) {
                "kart" -> apneKart()
                "vind" -> apne(Ark.Detalj(Maal.VIND))
                "maane" -> apne(Ark.Maane)
                "sol" -> apne(Ark.Sol)
                "uv" -> apne(Ark.Detalj(Maal.UV))
                "foles" -> apne(Ark.Detalj(Maal.FORHOLD, foles = true))
                "snitt" -> apne(Ark.Detalj(Maal.FORHOLD))
                "nedbor" -> apne(Ark.NedborOversikt())
                "sikt" -> apne(Ark.Detalj(Maal.SIKT))
                "fukt" -> apne(Ark.Detalj(Maal.FUKT))
                "trykk" -> apne(Ark.Detalj(Maal.TRYKK))
                "luft" -> apne(Ark.Luft)
                "bad" -> apne(Ark.Bad)
                "sammenlign" -> apne(Ark.Sammenlign)
                else -> if (k.startsWith("farevarsel:")) apne(Ark.Farevarsel(k.removePrefix("farevarsel:")))
            }
        }
    }
    if (bred) {
        // Åpen foldbar skjerm: nåværet og prognosene til venstre, målefeltene ved siden av.
        Row(horizontalArrangement = Arrangement.spacedBy(24.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { hode(); VaerSammendrag(w); timer(); dager(); ski() }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { felter(); PollenKort(w) }
        }
    } else {
        VaerSammendrag(w); timer(); dager(); ski(); felter(); PollenKort(w)
    }
    Bunntekst(w)
}

@Composable
private fun Bunntekst(w: Vaer) {
    val c = LocalContext.current
    Column(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.fillMaxWidth().padding(vertical = 6.dp).height(1.dp).background(Color.White.copy(alpha = 0.2f)))
        Text("Været for ${w.stedNavn}", style = sora(17.sp, FontWeight.SemiBold), textAlign = TextAlign.Center)
        Text(
            if (w.mock) "Eksempeldata – fikk ikke kontakt med MET." else "Oppdatert " + F.klokke(
                java.time.Instant.ofEpochMilli(w.hentet).atZone(no.kristo.skjold.torden.data.OSLO)),
            style = sora(14.sp, farge = Color.White.copy(alpha = 0.7f)),
        )
        Text(
            // Utenfor Norden kommer været fra Open-Meteo (landets egen modell), ellers fra MET.
            if (w.kildeUrl.contains("open-meteo")) "Data fra Open-Meteo (CC BY 4.0), beste modell for stedet ↗"
            else "Data fra MET Norway (CC BY 4.0) og Open-Meteo ↗",
            style = sora(13.sp, farge = Color.White.copy(alpha = 0.75f)).copy(textDecoration = TextDecoration.Underline),
            textAlign = TextAlign.Center,
            modifier = Modifier.trykk { runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(w.kildeUrl))) } },
        )
    }
}

@Composable
private fun Feil(tekst: String, igjen: () -> Unit) {
    Column(Modifier.padding(top = 40.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Fikk ikke hentet været", style = sora(17.sp, FontWeight.SemiBold))
        Text(tekst, style = sora(14.sp, farge = Color.White.copy(alpha = 0.8f)), textAlign = TextAlign.Center)
        Box(Modifier.height(40.dp).tonalFlate(CircleShape).trykk(igjen).padding(horizontal = 18.dp), contentAlignment = Alignment.Center) {
            Text("Prøv igjen", style = sora(15.sp, FontWeight.SemiBold))
        }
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

/**
 * Timesraden med Forhold / Nedbør / Vind (TVTimeKort). Trykk hvor som helst på kortet (ikke velgeren) åpner detaljarket
 * for visningen. Alle tre visningene har samme høyde (136), så kortet ikke hopper når du bytter.
 */
@Composable
private fun TimeKort(w: Vaer, modus: String, apne: (String) -> Unit) {
    val p = remember(w, Torden.fahrenheit, Torden.kmt) { punkter(w) }
    // Snø (❄) når det meste av nedbøren de neste 24 timene er snø. Ellers regn (dråpe).
    val neste = w.neste24
    val sumMm = neste.sumOf { it.precip }
    val sumSno = neste.filter { it.erSno }.sumOf { it.precip }
    val sno = if (sumMm > 0) erMestSno(sumMm, sumSno) else w.code in 71..86
    val fontSkala = LocalDensity.current.fontScale.coerceAtLeast(1f)
    val celle = 53.dp * fontSkala.coerceAtMost(1.7f)
    Column(Modifier.fillMaxWidth().kort(radius = 32.dp).trykk { apne(modus) }, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 14.dp).padding(top = 14.dp)) {
            val overskrift = @Composable {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    KortTittel(when (modus) { Modus.NEDBOR -> Glyf.DRAAPE; Modus.VIND -> Glyf.VIND; else -> Glyf.KLOKKE },
                        when (modus) { Modus.NEDBOR -> "Nedbør"; Modus.VIND -> "Vind"; else -> "Timevarsel" })
                    Text(when (modus) {
                        Modus.NEDBOR -> "Mengde · Sjanse for " + (if (sno) "snø" else "nedbør")
                        Modus.VIND -> "Fart (${F.vindEnhet}) · Vindkast"
                        else -> "Temperatur (${F.tempEnhet})"
                    }, style = sora(12.sp, farge = T.dempet), maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            val velger = @Composable {
                TonalVelger(modus, listOf(Modus.FORHOLD to Glyf.SKY, Modus.NEDBOR to Glyf.DRAAPE, Modus.VIND to Glyf.VIND)) { Modus.valgt = it }
            }
            if (maxWidth < 315.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { overskrift(); velger() }
            } else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.weight(1f)) { overskrift() }
                    velger()
                }
            }
        }
        Box(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 8.dp).padding(bottom = 4.dp)) {
            Crossfade(modus, animationSpec = tween(140), label = "modus") { m ->
                Box {
                    Row(Modifier.height((if (m == Modus.FORHOLD) 114.dp else 136.dp) * fontSkala)) {
                        p.forEachIndexed { i, pt ->
                            Column(Modifier.width(celle).fillMaxHeight().padding(horizontal = 2.dp)
                                .clip(RoundedCornerShape(18.dp)).background(if (i == 0 && m != Modus.FORHOLD) T.skyTone else Color.Transparent)
                                .padding(top = 5.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                if (m != Modus.FORHOLD || pt.sol != null) Box(Modifier.height(28.dp * fontSkala), contentAlignment = Alignment.Center) {
                                    Text(if (i == 0) "Nå" else F.tekst(pt.tid, if (pt.sol == null) "HH" else "HH:mm"),
                                        style = sora(14.sp, FontWeight.SemiBold, if (i == 0) T.paGull else Color.White), maxLines = 1,
                                        modifier = if (i == 0) Modifier.background(T.gullLys, RoundedCornerShape(10.dp)).padding(horizontal = 9.dp, vertical = 3.dp) else Modifier)
                                }
                                val h = pt.time
                                when {
                                    pt.sol != null -> {
                                        Box(Modifier.height(34.dp), contentAlignment = Alignment.Center) { GlyfIkon(if (pt.sol == "opp") Glyf.SOL_OPP else Glyf.SOL_NED, 24.dp) }
                                        Spacer(Modifier.height(14.dp))
                                        Text(if (pt.sol == "opp") "Sol opp" else "Sol ned", style = sora(13.sp, FontWeight.SemiBold), maxLines = 1)
                                    }
                                    h == null -> {}
                                    m == Modus.NEDBOR -> NedborCelle(h)
                                    m == Modus.VIND -> VindCelle(h)
                                    else -> Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Box(Modifier.height(30.dp * fontSkala), contentAlignment = Alignment.Center) {
                                            // Bare den nåværende temperaturen markeres, over symbolet.
                                            if (i == 0) {
                                                Box(Modifier.widthIn(min = 40.dp * fontSkala).fillMaxHeight()
                                                    .background(T.kald, RoundedCornerShape(topStart = 12.dp, topEnd = 18.dp,
                                                        bottomEnd = 12.dp, bottomStart = 18.dp)).padding(horizontal = 4.dp),
                                                    contentAlignment = Alignment.Center) {
                                                    Text(F.grad(h.temp), style = sora(16.sp, FontWeight.SemiBold, T.paGull), maxLines = 1)
                                                }
                                            } else Text(F.grad(h.temp), style = sora(16.sp, FontWeight.SemiBold), maxLines = 1)
                                        }
                                        Box(Modifier.height(34.dp), contentAlignment = Alignment.Center) { AnimertSymbol(h.code, h.isDay, 28.dp) }
                                        Text(if (h.precipProb > 0) F.prosent(h.precipProb) else " ", style = sora(11.sp, FontWeight.SemiBold, T.regnBla))
                                        Text(if (i == 0) "Nå" else F.tekst(pt.tid, "HH"), style = sora(12.sp, farge = T.dempet))
                                    }
                                }
                            }
                        }
                    }
                    if (m == Modus.VIND) VindLinje(p, Modifier.align(Alignment.BottomStart).width(celle * p.size).height(40.dp))
                }
            }
        }
    }
}

@Composable
private fun NedborCelle(h: Time) {
    val andel = min(1.0, h.precip / 4.0).toFloat()
    val farge = NedborType.fra(h).farge
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Canvas(Modifier.size(34.dp, 60.dp).clip(RoundedCornerShape(8.dp))) {
            drawRect(Color.White.copy(alpha = 0.12f))
            for (k in 1..2) drawLine(Color.White.copy(alpha = 0.25f), Offset(3.dp.toPx(), size.height * k / 3), Offset(size.width - 3.dp.toPx(), size.height * k / 3), 1.dp.toPx())
            if (h.precip > 0) {
                val hh = max(4.dp.toPx(), size.height * andel)
                drawRoundRect(farge, Offset(0f, size.height - hh), Size(size.width, hh), CornerRadius(8.dp.toPx()))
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
            h.windDir?.let { GlyfIkon(Glyf.PIL, 12.dp, Color.White.copy(alpha = 0.8f), rotasjon = (it + 180).toFloat()) }
        }
        Spacer(Modifier.height(44.dp))
    }
}

/** Vindkurven nederst i timesraden: vindkast som flate, fart som linje, prikk for nå. */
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
        fart.firstOrNull()?.let { drawCircle(Color.White, 5.dp.toPx(), it); drawCircle(Color.Black, 5.dp.toPx(), it, style = Stroke(2.dp.toPx())) }
    }
}
