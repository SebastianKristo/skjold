package no.kristo.skjold.torden.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import no.kristo.skjold.torden.data.BadSted
import no.kristo.skjold.torden.data.BadSvar
import no.kristo.skjold.torden.data.Ekstra
import no.kristo.skjold.torden.data.Farevarsel
import no.kristo.skjold.torden.data.Luft
import no.kristo.skjold.torden.data.NedborPunkt
import no.kristo.skjold.torden.data.OSLO
import no.kristo.skjold.torden.data.Sted
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.TordenFeil
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.naa
import java.time.Instant
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/* ---------------- Skjold Torden: kortene og arkene fra MET utenom værsiden ----------------
   Farevarslene, nedbør den neste timen, luftkvaliteten, badetemperaturen og MET mot ECMWF som felt, og de animerte
   værsymbolene i dagslista og timesraden. Som TVDagVarsel.swift, TVTimer.swift, TVFelter.swift og TVBad.swift. */

private val nb: Locale = Locale.forLanguageTag("nb-NO")

private fun tidFra(ms: Double): ZonedDateTime = Instant.ofEpochMilli(ms.toLong()).atZone(OSLO)
private fun tekst(t: ZonedDateTime, m: String): String = t.format(DateTimeFormatter.ofPattern(m, nb))

/* ---------- animerte værsymboler ---------- */

/** Klokka (sekunder) for de animerte symbolene på siden, eller null når de står stille. */
val LocalSymbolTid = compositionLocalOf<State<Float>?> { null }

/** Gir symbolene på en side én felles klokke (30 bilder i sekundet, 20 ved strømsparing, stille i bakgrunnen). */
@Composable
fun SymbolKlokke(stille: Boolean, innhold: @Composable () -> Unit) {
    val tid = animasjonsKlokke(!stille)
    CompositionLocalProvider(LocalSymbolTid provides if (stille) null else tid) { innhold() }
}

private data class SymbolDeler(val antall: Int, val type: Int, val lyn: Boolean) // type: 0 regn, 1 sludd, 2 snø

private fun partikler(code: Int): SymbolDeler? = when (code) {
    51, 53, 55 -> SymbolDeler(2, 0, false)
    56, 57, 66, 67 -> SymbolDeler(3, 1, false)
    61, 80 -> SymbolDeler(3, 0, false)
    63, 81 -> SymbolDeler(4, 0, false)
    65, 82 -> SymbolDeler(5, 0, false)
    71, 77, 85 -> SymbolDeler(3, 2, false)
    73 -> SymbolDeler(4, 2, false)
    75, 86 -> SymbolDeler(5, 2, false)
    95, 96, 99 -> SymbolDeler(4, 0, true)
    else -> null
}

/**
 * Værsymbolet med nedbør som faller: regnstreker, sludd og snø som svaier, og lyn som blinker ved torden
 * (TVAnimertSymbol). Uten nedbør, eller når animasjonene står stille, er det det vanlige symbolet.
 */
@Composable
fun AnimertSymbol(code: Int, dag: Boolean, storrelse: Dp, modifier: Modifier = Modifier) {
    val p = partikler(code)
    val klokke = LocalSymbolTid.current
    if (p == null || klokke == null) {
        VaerIkon(code, dag, storrelse, modifier)
        return
    }
    Canvas(modifier.size(storrelse).semantics { contentDescription = F.beskrivelse(code) }) {
        val t = klokke.value.toDouble()
        val s = size.minDimension
        tegnVaer(code, dag, utenNedbor = true)
        // Partiklene faller i en boks under skya (1,3 × 0,95 av symbolet, fra 0,62 ned), skalert til symbolet.
        val k = s / 1.55f
        val bredde = k * 1.3f * 0.62f
        val hoyde = k * 0.95f * 0.5f
        val x0 = s / 2 - bredde / 2
        val y0 = s * 0.6f
        val fart = if (p.type == 2) 0.55 else 1.5
        for (i in 0 until p.antall) {
            val fase = ((t * fart + i * 0.37 + code * 0.11) % 1.0).toFloat()
            val x = x0 + bredde * (i + 0.5f) / p.antall
            val y = y0 + hoyde * fase
            val a = when { fase < 0.15f -> fase / 0.15f; fase > 0.8f -> (1 - fase) / 0.2f; else -> 1f }
            val snoHer = p.type == 2 || (p.type == 1 && i % 2 == 1)
            if (snoHer) {
                val sving = (sin(t * 2.2 + i * 1.7) * s * 0.03).toFloat()
                drawCircle(Color.White.copy(alpha = a), s * 0.045f, Offset(x + sving, y))
            } else {
                drawLine(T.regnBla.copy(alpha = a), Offset(x + s * 0.02f, y), Offset(x - s * 0.03f, y + s * 0.12f), s * 0.06f, StrokeCap.Round)
            }
        }
        if (p.lyn) {
            val f = ((t + code) % 3.1)
            if (f < 0.12 || (f > 0.22 && f < 0.3)) {
                val bolt = androidx.compose.ui.graphics.Path().apply {
                    moveTo(s * 0.56f, s * 0.56f); lineTo(s * 0.42f, s * 0.78f); lineTo(s * 0.52f, s * 0.78f)
                    lineTo(s * 0.44f, s * 0.98f); lineTo(s * 0.66f, s * 0.7f); lineTo(s * 0.55f, s * 0.7f); lineTo(s * 0.62f, s * 0.56f); close()
                }
                drawPath(bolt, Color(0xFFFFD54A))
            }
        }
    }
}

/* ---------- farevarsler ---------- */

object Fare {
    fun farge(nivaa: String?): Color = when (nivaa?.lowercase()) {
        "rødt", "rod", "red" -> T.rod
        "oransje", "orange" -> Color(0xFFF2954B)
        else -> Color(0xFFF2CF4B)
    }

    fun ikon(hendelse: String?): Glyf = when ((hendelse ?: "").lowercase()) {
        "wind", "gale", "polarlow" -> Glyf.VIND
        "rain", "rainflood", "flood" -> Glyf.PARAPLY
        "snow", "blowingsnow", "ice", "icing" -> Glyf.TERMOMETER
        "stormsurge" -> Glyf.BOLGER
        else -> Glyf.VARSEL
    }

    fun niva(nivaa: String?): String = when (nivaa?.lowercase()) {
        "rødt" -> "Rødt nivå"
        "oransje" -> "Oransje nivå"
        else -> "Gult nivå"
    }

    private fun dag(t: ZonedDateTime, lang: Boolean): String {
        val i = naa().toLocalDate()
        return when (t.toLocalDate()) {
            i -> "i dag"
            i.plusDays(1) -> "i morgen"
            else -> tekst(t, if (lang) "EEEE d. MMMM" else "EEEE d. MMM")
        }
    }

    /** «Fra i dag 14:00 til i morgen 06:00». */
    fun periode(v: Farevarsel): String {
        fun t(ms: Double?) = ms?.let { tidFra(it) }?.let { dag(it, false) + " " + tekst(it, "HH:mm") }
        val f = t(v.fra); val s = t(v.til)
        return when {
            f != null && s != null -> "Fra $f til $s"
            s != null -> "Til $s"
            f != null -> "Fra $f"
            else -> ""
        }
    }

    /** «Is, gult nivå. Ventes å vare til kl. 08:00 i morgen. Også varslet: kraftige vindkast.» */
    fun setning(liste: List<Farevarsel>): String {
        val v = liste.firstOrNull() ?: return ""
        fun tid(ms: Double): String { val d = tidFra(ms); return "kl. " + tekst(d, "HH:mm") + " " + dag(d, true) }
        var t = v.kortTittel + ", " + niva(v.nivaa).lowercase() + "."
        val nu = System.currentTimeMillis().toDouble()
        val fra = v.fra
        val til = v.til
        if (fra != null && fra > nu) t += " Gjelder fra " + tid(fra) + (til?.let { " til " + tid(it) } ?: "") + "."
        else if (til != null) t += " Ventes å vare til " + tid(til) + "."
        val andre = liste.drop(1).map { it.kortTittel }
        if (andre.isNotEmpty()) t += " Også varslet: " + andre.joinToString(", ").lowercase() + "."
        return t
    }
}

/** Trekant med utropstegn i nivåfargen. */
@Composable
fun FareTrekant(farge: Color, storrelse: Dp) {
    Canvas(Modifier.size(storrelse)) {
        val s = size.minDimension
        val p = androidx.compose.ui.graphics.Path().apply { moveTo(s * 0.5f, s * 0.06f); lineTo(s * 0.97f, s * 0.9f); lineTo(s * 0.03f, s * 0.9f); close() }
        drawPath(p, farge)
        drawLine(Color.Black.copy(alpha = 0.8f), Offset(s * 0.5f, s * 0.36f), Offset(s * 0.5f, s * 0.6f), s * 0.09f, StrokeCap.Round)
        drawCircle(Color.Black.copy(alpha = 0.8f), s * 0.055f, Offset(s * 0.5f, s * 0.74f))
    }
}

/** Kortet øverst: «⚠ Is og 1 til», én setning og kilden. Tomt når stedet ikke har farevarsler. */
@Composable
fun FarevarselKort(w: Vaer, apne: (String) -> Unit) {
    val liste = Ekstra.aktive(w.lat, w.lon)
    val forste = liste.firstOrNull() ?: return
    Column(
        Modifier.fillMaxWidth().kort(tone = T.fareTone).trykk { apne(forste.id) }.padding(horizontal = 16.dp, vertical = 14.dp)
            .semantics(mergeDescendants = true) {},
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FareTrekant(Fare.farge(forste.nivaa), 20.dp)
            Text(forste.kortTittel + (if (liste.size > 1) " og ${liste.size - 1} til" else ""), style = sora(20.sp, FontWeight.SemiBold),
                maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Chevron(Color.White.copy(alpha = 0.45f), 14.dp)
        }
        Text(Fare.setning(liste), style = sora(16.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.92f)))
        Text("MET Norway", style = sora(14.sp, FontWeight.Medium, Color.White.copy(alpha = 0.55f)))
    }
}

/** Hele varselet. Alle varslene for stedet, det du trykket på først. */
@Composable
fun FarevarselArk(w: Vaer, forst: String?, lukk: () -> Unit) {
    val alle = Ekstra.aktive(w.lat, w.lon)
    val liste = alle.filter { it.id == forst } + alle.filter { it.id != forst }
    HeltArk(if (liste.size > 1) "Farevarsler" else "Farevarsel", Glyf.VARSEL, lukk, Fare.farge(liste.firstOrNull()?.nivaa), avstand = 28.dp) {
        if (liste.isEmpty()) TekstBoks("Varselet gjelder ikke lenger.")
        for (v in liste) Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(44.dp).background(Fare.farge(v.nivaa), RoundedCornerShape(11.dp)), contentAlignment = Alignment.Center) {
                    GlyfIkon(Fare.ikon(v.hendelse), 22.dp, Color.Black.copy(alpha = 0.8f))
                }
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(Fare.niva(v.nivaa).uppercase(), style = sora(12.sp, FontWeight.SemiBold, Fare.farge(v.nivaa)).copy(letterSpacing = 0.6.sp))
                    Text(v.kortTittel, style = sora(22.sp, FontWeight.SemiBold))
                }
            }
            val periode = Fare.periode(v)
            val omrade = v.omrade ?: ""
            if (periode.isNotEmpty() || omrade.isNotEmpty()) {
                Column(Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(22.dp))) {
                    if (periode.isNotEmpty()) TabellRad("Når", periode, sisteRad = omrade.isEmpty())
                    if (omrade.isNotEmpty()) TabellRad("Område", omrade, sisteRad = true)
                }
            }
            v.beskrivelse?.takeIf { it.isNotEmpty() }?.let { Seksjon("Hva som ventes") { TekstBoks(it) } }
            v.konsekvens?.takeIf { it.isNotEmpty() }?.let { Seksjon("Mulige konsekvenser") { TekstBoks(it) } }
            v.raad?.takeIf { it.isNotEmpty() }?.let { Seksjon("Råd") { TekstBoks(it) } }
        }
        Text("Farevarsler fra MET Norway (CC BY 4.0). Følg alltid råd fra myndighetene.", style = sora(13.sp, farge = Color.White.copy(alpha = 0.5f)))
    }
}

/* ---------- nedbør den neste timen ---------- */

object NaaNedbor {
    /** Fra 0,1 mm/t regnes det som nedbør. */
    const val GRENSE = 0.1

    fun punkter(w: Vaer): List<NedborPunkt>? {
        val la = w.lat ?: return null
        val lo = w.lon ?: return null
        val n = Ekstra.nedbor[Ekstra.nokkel(la, lo)] ?: return null
        if (n.dekning == false) return null
        val nu = System.currentTimeMillis().toDouble()
        return n.punkter.filter { it.tid >= nu - 5 * 60_000 && it.tid <= nu + 95 * 60_000 }
    }

    /** Det regner eller snør nå, eller nedbør er på vei de neste 90 minuttene. */
    fun relevant(w: Vaer): Boolean = punkter(w)?.any { (it.mm ?: 0.0) >= GRENSE } == true
}

@Composable
fun NaaNedborKort(w: Vaer) {
    val p = NaaNedbor.punkter(w) ?: return
    if (p.none { (it.mm ?: 0.0) >= NaaNedbor.GRENSE }) return
    val la = w.lat ?: return
    val n = Ekstra.nedbor[Ekstra.nokkel(la, w.lon ?: return)] ?: return
    val sno = w.timeNaa?.let { it.erSno || it.temp <= 0.5 } ?: (w.temp <= 0.5)
    val vat = p.map { (it.mm ?: 0.0) >= NaaNedbor.GRENSE }
    val ord = if (sno) "Snø" else "Regn"
    val tittel = when {
        vat.isEmpty() -> ord
        !vat[0] -> "$ord på vei"
        vat.indexOf(false) < 0 -> "$ord den neste timen"
        vat.drop(vat.indexOf(false)).contains(true) -> "Kort opphold"
        else -> (if (sno) "Snøen" else "Regnet") + " gir seg"
    }
    val topp = max(3.0, (p.mapNotNull { it.mm }.maxOrNull() ?: 0.0) * 1.1)
    val farge = if (sno) Color.White else T.regnBla
    val start = p.first().tid
    Column(Modifier.fillMaxWidth().kort().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(tittel, style = sora(19.sp, FontWeight.SemiBold))
        n.tekst?.takeIf { it.isNotEmpty() }?.let { Text(it, style = sora(16.sp)) }
        Row(Modifier.fillMaxWidth().height(96.dp)) {
            Column(Modifier.weight(1f)) {
                Canvas(Modifier.fillMaxWidth().weight(1f).semantics { contentDescription = "Nedbøren de neste 90 minuttene" }) {
                    val spenn = 100 * 60_000.0
                    fun x(t: Double) = ((t - start) / spenn * size.width).toFloat()
                    fun y(v: Double) = (size.height - v / topp * size.height).toFloat()
                    for (r in listOf(1.0, 3.0)) drawLine(Color.White.copy(alpha = 0.18f), Offset(0f, y(r)), Offset(size.width, y(r)), 1.dp.toPx(),
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 3.dp.toPx())))
                    val b = 5.dp.toPx()
                    for (pt in p) {
                        val mm = min(pt.mm ?: 0.0, topp)
                        if (mm <= 0) continue
                        val h = max(b, size.height - y(mm))
                        drawRoundRect(Brush.verticalGradient(listOf(farge, farge.copy(alpha = 0.7f)), startY = size.height - h, endY = size.height),
                            Offset(x(pt.tid) - b / 2, size.height - h), Size(b, h), CornerRadius(b / 2))
                    }
                }
                androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().height(16.dp)) {
                    for (m in listOf(0, 15, 30, 45, 60, 75, 90)) {
                        Text(if (m == 0) "Nå" else "$m min", style = sora(10.sp, farge = Color.White.copy(alpha = 0.6f)), maxLines = 1, softWrap = false,
                            modifier = Modifier.offset(x = (maxWidth * (m / 100f) - (if (m == 0) 0.dp else 14.dp)).coerceAtLeast(0.dp)))
                    }
                }
            }
            Box(Modifier.width(52.dp).height(80.dp)) {
                for (v in listOf(0.5, 2.0, min(topp, 4.5))) {
                    val y = (80 - v / topp * 80).toFloat()
                    Text(if (v < 1) "Lett" else if (v < 3) "Moderat" else "Kraftig", style = sora(10.sp, farge = Color.White.copy(alpha = 0.5f)),
                        modifier = Modifier.padding(start = 6.dp).offset(y = max(0f, y - 7).dp), maxLines = 1)
                }
            }
        }
        Text("Fra radaren til MET Norway", style = sora(12.sp, farge = Color.White.copy(alpha = 0.45f)))
    }
}

/* ---------- luftkvalitet ---------- */

object LuftNiva {
    val farger = listOf(Color(0xFF3DC173), Color(0xFFE0D23A), Color(0xFFEFA23A), Color(0xFFE85A44), Color(0xFF9B3FC0))

    fun data(w: Vaer): Luft? = Ekstra.luft(w.lat, w.lon)
    fun niva(aqi: Double): String = if (aqi < 2) "Lav" else if (aqi < 3) "Moderat" else if (aqi < 4) "Høy" else "Svært høy"
    fun farge(aqi: Double): Color = farger[if (aqi < 2) 0 else if (aqi < 3) 1 else if (aqi < 4) 2 else if (aqi < 5) 3 else 4]
    fun andel(aqi: Double): Float = ((aqi - 1) / 4).coerceIn(0.0, 1.0).toFloat()
    fun tall(aqi: Double): String = F.f1(aqi)

    fun helse(aqi: Double): String = when {
        aqi < 2 -> "Lufta er god. Du kan være ute som vanlig."
        aqi < 3 -> "De fleste merker ingenting. Noen med astma, hjerte- eller lungesykdom kan merke det, særlig nær trafikk."
        aqi < 4 -> "Har du astma, hjerte- eller lungesykdom, bør du unngå hard trening ute og lange turer langs trafikkerte veier. Andre kan kjenne det i halsen."
        else -> "Alle bør begrense tid ute nær trafikk. Har du astma, hjerte- eller lungesykdom, bør du helst holde deg inne."
    }

    /** Hva som skjer det neste døgnet, i én setning. */
    fun utsikt(l: Luft): String {
        val na = l.aqi ?: return ""
        val naaNiva = niva(na)
        val nu = System.currentTimeMillis().toDouble()
        val senere = l.neste.filter { (it.tid ?: 0.0) > nu }
        val opp = senere.firstOrNull { niva(it.aqi ?: na) != naaNiva && (it.aqi ?: na) > na }
            ?: senere.firstOrNull { niva(it.aqi ?: na) != naaNiva }
        if (opp?.tid != null) return "Blir ${niva(opp.aqi ?: na).lowercase()} rundt kl. ${tekst(tidFra(opp.tid), "HH")}."
        return "Holder seg ${naaNiva.lowercase()} det neste døgnet."
    }
}

/** Stripa fra grønn til lilla med en prikk for verdien. */
@Composable
fun LuftStolpe(aqi: Double, modifier: Modifier = Modifier) {
    Canvas(modifier.fillMaxWidth().height(18.dp)) {
        val h = 9.dp.toPx()
        val y = (size.height - h) / 2
        val gap = 3.dp.toPx()
        val del = ((size.width - 4 * gap) / 5).coerceAtLeast(0f)
        LuftNiva.farger.forEachIndexed { i, farge ->
            drawRoundRect(farge, Offset(i * (del + gap), y), Size(del, h), CornerRadius(minOf(del, h) / 2))
        }
        val d = minOf(15.dp.toPx(), size.width)
        val x = (size.width * LuftNiva.andel(aqi)).coerceIn(d / 2, size.width - d / 2)
        drawCircle(Color.White, d / 2, Offset(x, size.height / 2))
        drawCircle(T.kortMork, d / 2, Offset(x, size.height / 2), style = Stroke(2.dp.toPx()))
    }
}

@Composable
fun ColumnScope.LuftInnhold(w: Vaer) {
    val l = LuftNiva.data(w)
    val aqi = l?.aqi
    if (aqi == null) {
        StorVerdi("–", farge = T.fuktLys)
        FeltTekst("Ingen luftmåling tilgjengelig.")
        return
    }
    Text(LuftNiva.tall(aqi), style = sora(34.sp, FontWeight.SemiBold, LuftNiva.farge(aqi)))
    Text(LuftNiva.niva(aqi), style = sora(16.sp, FontWeight.SemiBold))
    LuftStolpe(aqi, Modifier.padding(vertical = 6.dp))
    l?.let { FeltTekst(LuftNiva.utsikt(it)) }
}

@Composable
fun LuftArk(w: Vaer, lukk: () -> Unit) {
    val l = LuftNiva.data(w)
    val aqi = l?.aqi
    HeltArk("Luftkvalitet", Glyf.LUFT, lukk) {
        if (aqi == null) {
            TekstBoks("Ingen luftmåling tilgjengelig for stedet.")
            Text("Data fra MET Norway (CC BY 4.0).", style = sora(13.sp, farge = T.dempet))
            return@HeltArk
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(LuftNiva.tall(aqi), style = sora(46.sp, FontWeight.Medium))
                Text(LuftNiva.niva(aqi), style = sora(24.sp, FontWeight.SemiBold), modifier = Modifier.padding(bottom = 8.dp))
            }
            Text("Skala: MET sin luftkvalitetsindeks (AQI)", style = sora(15.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.55f)))
        }
        Column(Modifier.fillMaxWidth().arkFlate().padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(l?.let { LuftNiva.utsikt(it) } ?: "", style = sora(17.sp))
            LuftStolpe(aqi)
            Row {
                for (t in listOf("Lav", "Moderat", "Høy", "Svært høy")) Text(t, style = sora(12.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.5f)), modifier = Modifier.weight(1f))
            }
        }
        val neste = l?.neste?.filter { it.tid != null && it.aqi != null } ?: emptyList()
        if (neste.size > 2) Seksjon("De neste timene") {
            Column(Modifier.fillMaxWidth().arkFlate().padding(16.dp)) { LuftGraf(neste.map { it.tid!! to it.aqi!! }) }
        }
        Seksjon("Helse") { TekstBoks(LuftNiva.helse(aqi)) }
        if (l != null) {
            Seksjon("Stoffene", l.stasjon?.takeIf { it.isNotEmpty() }?.let { "Beregnet for $it" }) {
                Column(Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(22.dp))) {
                    Stoff("PM2,5", "Svevestøv under 2,5 µm", l.pm25)
                    Stoff("PM10", "Svevestøv under 10 µm", l.pm10)
                    Stoff("NO₂", "Nitrogendioksid", l.no2)
                    Stoff("O₃", "Ozon", l.o3, siste = true)
                }
            }
            TekstBoks("Svevestøv kommer mest fra veistøv, vedfyring og eksos. Nitrogendioksid kommer fra eksos, særlig fra diesel. Ozon dannes i sollys og er høyest om våren og sommeren.")
        }
        Text("Luftkvalitet fra MET Norway (CC BY 4.0). Varselet er beregnet, ikke målt.", style = sora(13.sp, farge = Color.White.copy(alpha = 0.5f)))
    }
}

@Composable
private fun Stoff(kort: String, navn: String, verdi: Double?, siste: Boolean = false) {
    Column {
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(kort, style = sora(17.sp, FontWeight.Medium, Color.White.copy(alpha = 0.55f)), modifier = Modifier.width(58.dp))
            Text(navn, style = sora(17.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
            Text(verdi?.let { "${it.roundToInt()} µg/m³" } ?: "–", style = sora(17.sp, farge = Color.White.copy(alpha = 0.6f)))
        }
        if (!siste) Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
    }
}

@Composable
private fun LuftGraf(punkter: List<Pair<Double, Double>>) {
    val topp = max(3.0, (punkter.maxOfOrNull { it.second } ?: 1.0) + 0.5)
    val fra = punkter.first().first
    val til = max(punkter.last().first, fra + 3600_000.0)
    Row(Modifier.fillMaxWidth().height(170.dp)) {
        Column(Modifier.weight(1f)) {
            Canvas(Modifier.fillMaxWidth().weight(1f)) {
                fun y(v: Double) = (size.height - v / topp * size.height).toFloat()
                for (v in 1..4) if (v <= topp) drawLine(Color.White.copy(alpha = 0.12f), Offset(0f, y(v.toDouble())), Offset(size.width, y(v.toDouble())), 1f)
                val b = size.width / (punkter.size + 1) * 0.7f
                punkter.forEachIndexed { i, (t, a) ->
                    val x = ((t - fra) / (til - fra) * (size.width - b)).toFloat()
                    drawRoundRect(LuftNiva.farge(a), Offset(x, y(a)), Size(b, size.height - y(a)), CornerRadius(2.dp.toPx()))
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                val steg = punkter.filter { tidFra(it.first).hour % 6 == 0 }.take(5)
                for ((t, _) in steg) Text(tekst(tidFra(t), "HH"), style = sora(11.sp, farge = Color.White.copy(alpha = 0.6f)), modifier = Modifier.weight(1f))
            }
        }
        Column(Modifier.width(22.dp).padding(bottom = 18.dp), verticalArrangement = Arrangement.SpaceBetween, horizontalAlignment = Alignment.End) {
            for (v in listOf(4, 3, 2, 1, 0)) if (v <= topp) Text(if (v == 0) "" else "$v", style = sora(11.sp, farge = Color.White.copy(alpha = 0.6f)))
        }
    }
}

/* ---------- badetemperatur ---------- */

object Bad {
    /** «12,4°» med én desimal under 10 grader, ellers hele grader. */
    fun grad(t: Double): String = if (t < 10) F.f1(t) + "°" else "${t.roundToInt()}°"

    fun folelse(t: Double): String = when {
        t < 10 -> "Iskaldt. Bare for de tøffeste."
        t < 15 -> "Kaldt. En rask dukkert."
        t < 18 -> "Friskt å bade."
        t < 21 -> "Godt å bade."
        else -> "Varmt og deilig."
    }

    /** «Målt i dag 10:00» / «Målt 12. juli». */
    fun maalt(ms: Double?): String? {
        val d = tidFra(ms ?: return null)
        return if (d.toLocalDate() == naa().toLocalDate()) "Målt i dag " + tekst(d, "HH:mm") else "Målt " + tekst(d, "d. MMMM")
    }

    fun farge(t: Double): Color = if (t < 12) Color(0xFF7FB2FF) else if (t < 18) Color(0xFF5FD3DC) else Color(0xFFFFB05C)

    /** Den beste temperaturen i et svar: nærmeste badeplass, ellers sjøen. */
    fun temp(s: BadSvar?): Double? = s?.badeplasser?.firstOrNull()?.temp ?: s?.sjo?.temp
}

@Composable
fun ColumnScope.BadInnhold(w: Vaer) {
    LaunchedEffect(w.lat, w.lon) {
        val la = w.lat; val lo = w.lon
        if (la != null && lo != null) Ekstra.hentBad(la, lo)
        Ekstra.badSteder.firstOrNull()?.let { Ekstra.hentBad(it.lat, it.lon) }
    }
    val s = Ekstra.badFor(w.lat, w.lon)
    val naermest = s?.badeplasser?.firstOrNull()
    val mitt = Ekstra.badSteder.firstOrNull()
    val mittT = mitt?.let { Bad.temp(Ekstra.badFor(it.lat, it.lon)) }
    when {
        naermest != null -> {
            StorVerdi(Bad.grad(naermest.temp))
            Text(naermest.navn, style = sora(15.sp, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            FeltTekst(Bad.folelse(naermest.temp))
        }
        s?.sjo != null -> {
            StorVerdi(Bad.grad(s.sjo.temp))
            Text("Sjøen", style = sora(15.sp, FontWeight.SemiBold))
            FeltTekst(Bad.folelse(s.sjo.temp))
        }
        mitt != null && mittT != null -> {
            StorVerdi(Bad.grad(mittT))
            Text(mitt.navn, style = sora(15.sp, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
            FeltTekst("Ingen målinger her. Fra Mine badesteder.")
        }
        else -> {
            Spacer(Modifier.weight(1f))
            FeltTekst(if (s == null) "Henter …" else "Ingen målinger i nærheten. Trykk for å søke etter et badested.")
        }
    }
}

@Composable
fun BadArk(w: Vaer, lukk: () -> Unit) {
    var sok by remember { mutableStateOf("") }
    var treff by remember { mutableStateOf<List<Sted>>(emptyList()) }
    var soker by remember { mutableStateOf(false) }
    var fjern by remember { mutableStateOf<BadSted?>(null) }
    LaunchedEffect(Unit) {
        val la = w.lat; val lo = w.lon
        if (la != null && lo != null) Ekstra.hentBad(la, lo)
        for (s in Ekstra.badSteder.toList()) Ekstra.hentBad(s.lat, s.lon)
    }
    LaunchedEffect(sok) {
        val t = sok.trim()
        if (t.length < 2) { treff = emptyList(); return@LaunchedEffect }
        delay(300)
        soker = true
        treff = try { Torden.sok(t) } catch (_: TordenFeil) { emptyList() }
        soker = false
    }
    val her = Ekstra.badFor(w.lat, w.lon)
    HeltArk("Badetemperatur", Glyf.BOLGER, lukk) {
        // Søkefeltet.
        Row(Modifier.fillMaxWidth().height(46.dp).background(Color.White.copy(alpha = 0.1f), CircleShape).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlyfIkon(Glyf.SOK, 16.dp, Color.White.copy(alpha = 0.6f))
            Box(Modifier.weight(1f)) {
                if (sok.isEmpty()) Text("Søk etter et badested", style = sora(17.sp, farge = Color.White.copy(alpha = 0.5f)))
                BasicTextField(sok, { sok = it }, singleLine = true, textStyle = sora(17.sp), cursorBrush = SolidColor(Color.White), modifier = Modifier.fillMaxWidth())
            }
            if (sok.isNotEmpty()) Box(Modifier.size(28.dp).trykk { sok = "" }, contentAlignment = Alignment.Center) {
                GlyfIkon(Glyf.KRYSS, 12.dp, Color.White.copy(alpha = 0.5f))
            }
        }
        if (sok.trim().isNotEmpty()) {
            when {
                soker && treff.isEmpty() -> Box(Modifier.fillMaxWidth().padding(top = 20.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Color.White) }
                treff.isEmpty() -> Text("Ingen treff.", style = sora(17.sp, farge = Color.White.copy(alpha = 0.6f)), modifier = Modifier.fillMaxWidth().padding(top = 20.dp), textAlign = TextAlign.Center)
                else -> Column(Modifier.fillMaxWidth().background(Color.White.copy(alpha = 0.06f), RoundedCornerShape(22.dp))) {
                    treff.forEachIndexed { i, p ->
                        Row(
                            Modifier.fillMaxWidth().trykk {
                                val la = p.lat; val lo = p.lon
                                if (la != null && lo != null) {
                                    Ekstra.leggTilBad(BadSted(p.navn, p.region, la, lo))
                                    sok = ""
                                    Ekstra.hentBad(la, lo)
                                }
                            }.padding(horizontal = 18.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(p.navn, style = sora(17.sp, FontWeight.SemiBold))
                                if (p.region.isNotEmpty()) Text(p.region, style = sora(14.sp, farge = Color.White.copy(alpha = 0.55f)), maxLines = 1)
                            }
                            Box(Modifier.size(22.dp).background(Color.White.copy(alpha = 0.85f), CircleShape), contentAlignment = Alignment.Center) {
                                GlyfIkon(Glyf.PLUSS, 12.dp, Color.Black)
                            }
                        }
                        if (i < treff.size - 1) Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
                    }
                }
            }
        } else {
            BadSeksjon("Ved ${w.stedNavn.ifEmpty { "stedet" }}") {
                if (her == null) BadRad("Henter …", null, null, true)
                else {
                    val plasser = her.badeplasser
                    if (plasser.isEmpty() && her.sjo == null) BadRad("Ingen målinger i nærheten", "Søk etter et badested i nærheten.", null, true)
                    plasser.forEachIndexed { i, b ->
                        val avstand = b.km?.let { String.format(nb, "%.1f km unna", it) }
                        BadRad(b.navn, listOfNotNull(avstand, Bad.maalt(b.tid)).joinToString(" · "), b.temp, her.sjo == null && i == plasser.size - 1)
                    }
                    her.sjo?.let { sjo ->
                        val km = sjo.km?.let { if (it >= 1) ", ${it.roundToInt()} km unna" else "" } ?: ""
                        BadRad("Sjøen", "Beregnet av ${sjo.kilde ?: "MET Norway"}$km", sjo.temp, true)
                    }
                }
            }
            if (Ekstra.badSteder.isNotEmpty()) BadSeksjon("Mine badesteder") {
                Ekstra.badSteder.forEachIndexed { i, s ->
                    val d = Ekstra.badFor(s.lat, s.lon)
                    val under = when {
                        d == null -> "Henter …"
                        Bad.temp(d) == null -> "Ingen målinger her"
                        else -> d.badeplasser.firstOrNull()?.let { "Målt ved ${it.navn}" } ?: "Sjøen, beregnet"
                    }
                    Box(Modifier.trykkLenge { fjern = s }) { BadRad(s.navn, under, Bad.temp(d), i == Ekstra.badSteder.size - 1) }
                }
            }
            fjern?.let { s ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(Modifier.weight(1f).height(46.dp).tonalFlate(CircleShape).trykk { fjern = null }, contentAlignment = Alignment.Center) {
                        Text("Avbryt", style = sora(16.sp, FontWeight.SemiBold))
                    }
                    Box(Modifier.weight(1f).height(46.dp).background(T.rod, CircleShape).trykk { Ekstra.fjernBad(s); fjern = null }, contentAlignment = Alignment.Center) {
                        Text("Fjern ${s.navn}", style = sora(16.sp, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            TekstBoks("Sjøtemperaturen er beregnet for nærmeste punkt i sjøen. Badeplassene er målt der, ofte av kommunen eller frivillige. Søk etter en strand, et vann eller en by for å legge til et badested. Hold inne på et badested for å fjerne det.")
            Text(her?.kreditering?.takeIf { it.isNotEmpty() } ?: "Data fra MET Norway og Open-Meteo (CC BY 4.0)", style = sora(13.sp, farge = Color.White.copy(alpha = 0.5f)))
        }
    }
}

@Composable
private fun BadSeksjon(tittel: String, innhold: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(tittel, style = sora(22.sp, FontWeight.SemiBold))
        Column(Modifier.fillMaxWidth().background(Color.White.copy(alpha = 0.06f), RoundedCornerShape(22.dp))) { innhold() }
    }
}

@Composable
private fun BadRad(navn: String, under: String?, temp: Double?, siste: Boolean) {
    Column(Modifier.semantics(mergeDescendants = true) {}) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(navn, style = sora(17.sp, FontWeight.SemiBold), maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (!under.isNullOrEmpty()) Text(under, style = sora(14.sp, farge = Color.White.copy(alpha = 0.55f)), maxLines = 2)
            }
            temp?.let { Text(Bad.grad(it), style = sora(26.sp, FontWeight.Medium, Bad.farge(it))) }
        }
        if (!siste) Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
    }
}

/* ---------- MET og ECMWF som 1×1-felt ---------- */

@Composable
fun ColumnScope.SammenlignInnhold(w: Vaer) {
    val s = w.sammenligning
    val d = s?.dager?.firstOrNull()
    val farge = when (s?.enighet) { "good" -> T.gronn; "mid" -> T.gullLys; "bad" -> T.rod; else -> Color(0xFF9AA3AE) }
    val tittel = when {
        s == null -> "Henter …"
        s.dager.isEmpty() -> "ECMWF svarte ikke"
        else -> when (s.enighet) { "good" -> "God enighet"; "mid" -> "Middels enighet"; "bad" -> "Lite enighet"; else -> "Enighet" }
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(8.dp).background(farge, CircleShape))
        Text(tittel, style = sora(14.sp, FontWeight.SemiBold), maxLines = 2)
    }
    Spacer(Modifier.weight(1f))
    if (d != null) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            for ((navn, f, mx, mn) in listOf(Quad("MET", Color(0xFF7FD6F5), d.metMaks, d.metMin), Quad("ECMWF", Color(0xFFFFB27A), d.ecMaks, d.ecMin))) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(8.dp).background(f, CircleShape))
                    Text(navn, style = sora(14.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f), maxLines = 1)
                    Text("${F.gradValgfri(mx)} / ${F.gradValgfri(mn)}", style = sora(15.sp, FontWeight.SemiBold), maxLines = 1)
                }
            }
        }
        val y = d.metMaks; val p = d.ecMaks
        if (y != null && p != null) {
            val avvik = (y - p).roundToInt()
            Text(if (avvik == 0) "Helt enige i dag" else "Avvik i dag ${if (avvik > 0) "+" else ""}$avvik°",
                style = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.7f)))
        }
    }
}

private data class Quad(val a: String, val b: Color, val c: Double?, val d: Double?)

/* ---------- felles i feltene ---------- */

/** Stor verdi i et felt. */
@Composable
fun StorVerdi(tekst: String, enhet: String? = null, farge: Color = Color.White) {
    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(tekst, style = sora(32.sp, FontWeight.SemiBold, farge), maxLines = 2, modifier = Modifier.weight(1f, fill = false))
        enhet?.let { Text(it, style = sora(18.sp, FontWeight.Medium, farge), maxLines = 1, modifier = Modifier.padding(bottom = 3.dp)) }
    }
}

/** Teksten nederst i et felt. */
@Composable
fun FeltTekst(tekst: String) = Text(tekst, style = sora(15.sp, FontWeight.Medium))
