package no.kristo.skjold.torden.ui

import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.kristo.skjold.torden.data.Api
import no.kristo.skjold.torden.data.KartPunkt
import no.kristo.skjold.torden.data.KartTime
import no.kristo.skjold.torden.data.Konto
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.data.TordenFeil
import no.kristo.skjold.torden.data.naa
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.tan

/* ---------------- Skjold Torden: værkartet ----------------
   Eget, enkelt flisekart (ingen kartbibliotek): flisene fra serverens oppsett (/api/oppstart → kart.fliser, OpenStreetMap
   som standard) og værlagene fra /api/kart (Open-Meteo, et rutenett av punkter). Lagene nedbør, temperatur, vind og skyer,
   og en tidslinje for de neste 12 timene (TordenVaerkart.swift). */

enum class KartLag(val navn: String, val ikon: Glyf) {
    NEDBOR("Nedbør", Glyf.DRAAPE),
    TEMPERATUR("Temperatur", Glyf.TERMOMETER),
    VIND("Vind", Glyf.VIND),
    SKYER("Skyer", Glyf.SOL),
}

private const val STANDARD_FLISER = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"

/** Flisene: et lite lager i minnet og høyst én henting per flis. */
private object Fliser {
    val lager = object : LruCache<String, ImageBitmap>(160) {}
    val henter = HashSet<String>()
    val feilet = HashSet<String>()

    fun mal(): String = Torden.oppstart?.kartFliser?.takeIf { it.isNotBlank() } ?: STANDARD_FLISER

    fun adresse(z: Int, x: Int, y: Int): String {
        val m = mal()
        return Api.fullAdresse(m.replace("{z}", "$z").replace("{x}", "$x").replace("{y}", "$y").replace("{s}", "a").replace("{r}", ""))
    }

    suspend fun last(n: String): ImageBitmap? = withContext(Dispatchers.IO) {
        try {
            val c = URL(n).openConnection() as HttpURLConnection
            c.connectTimeout = 10000
            c.readTimeout = 15000
            c.setRequestProperty("User-Agent", Api.USER_AGENT)
            // Fliser fra Torden-serveren selv trenger økta.
            if (Konto.adresse.isNotEmpty() && n.startsWith(Konto.adresse)) Konto.okt?.let { c.setRequestProperty("Cookie", "${Konto.OKT_NAVN}=$it") }
            try {
                if (c.responseCode !in 200..299) return@withContext null
                c.inputStream.use { BitmapFactory.decodeStream(it) }?.asImageBitmap()
            } finally {
                c.disconnect()
            }
        } catch (_: Exception) {
            null
        }
    }
}

/* Web Mercator i «verdenspiksler» på et gitt zoomnivå (256 per flis). */
private fun xFra(lon: Double, z: Double) = (lon + 180) / 360 * 256 * 2.0.pow(z)
private fun yFra(lat: Double, z: Double): Double {
    val r = lat.coerceIn(-85.0, 85.0) * PI / 180
    return (1 - ln(tan(r) + 1 / kotlin.math.cos(r)) / PI) / 2 * 256 * 2.0.pow(z)
}
private fun lonFra(x: Double, z: Double) = x / (256 * 2.0.pow(z)) * 360 - 180
private fun latFra(y: Double, z: Double): Double {
    val n = PI - 2 * PI * y / (256 * 2.0.pow(z))
    return 180 / PI * atan(0.5 * (exp(n) - exp(-n)))
}

/** Fargen for nedbør (mm i timen), som i web-appen. */
fun nedborFarge(mm: Double): Color = when {
    mm < 0.5 -> Color(0xFF2F7CF6)
    mm < 2.5 -> Color(0xFF8A4CF0)
    mm < 5 -> Color(0xFFE04BD0)
    mm < 10 -> Color(0xFFF5D84B)
    else -> Color(0xFFFFF6C4)
}

/** Selve kartflaten. Med «interaktiv» kan du dra og knipe. */
@Composable
fun KartFlate(
    lat: Double, lon: Double, startZoom: Double, interaktiv: Boolean, lag: KartLag, steg: Double, modifier: Modifier = Modifier,
    tegnPunkter: Boolean = true,
) {
    val tetthet = LocalDensity.current.density
    // Kartet tegnes med fliser på 256 dp: verdenspiksler ganges med tettheten.
    var midtX by remember(lat, lon) { mutableDoubleStateOf(xFra(lon, startZoom)) }
    var midtY by remember(lat, lon) { mutableDoubleStateOf(yFra(lat, startZoom)) }
    var zoom by remember(lat, lon) { mutableDoubleStateOf(startZoom) }
    var storrelse by remember { mutableStateOf(IntSize.Zero) }
    var versjon by remember { mutableIntStateOf(0) }
    var punkter by remember { mutableStateOf<List<KartPunkt>>(emptyList()) }
    val scope = rememberCoroutineScope()
    val maler = rememberTextMeasurer()
    val etikett = sora(12.sp, FontWeight.SemiBold)

    // Punktene for utsnittet hentes når kartet har stått stille litt.
    val b = storrelse.width / tetthet
    val h = storrelse.height / tetthet
    val nokkel = if (b <= 0) null else listOf(
        (latFra(midtY - h / 2, zoom) * 4).roundToInt(), (latFra(midtY + h / 2, zoom) * 4).roundToInt(),
        (lonFra(midtX - b / 2, zoom) * 4).roundToInt(), (lonFra(midtX + b / 2, zoom) * 4).roundToInt(),
    )
    if (tegnPunkter) LaunchedEffect(nokkel) {
        if (nokkel == null) return@LaunchedEffect
        delay(450)
        var nord = latFra(midtY - h / 2, zoom); var sor = latFra(midtY + h / 2, zoom)
        var vest = lonFra(midtX - b / 2, zoom); var ost = lonFra(midtX + b / 2, zoom)
        // Serveren godtar høyst 30 breddegrader og 60 lengdegrader.
        if (nord - sor > 29) { val m = (nord + sor) / 2; nord = m + 14.5; sor = m - 14.5 }
        if (ost - vest > 59) { val m = (ost + vest) / 2; ost = m + 29.5; vest = m - 29.5 }
        try {
            punkter = Torden.kartPunkter(nord, sor, ost, vest)
        } catch (_: TordenFeil) { }
    }

    var gest = Modifier.onSizeChanged { storrelse = it }
    if (interaktiv) gest = gest.pointerInput(lat, lon) {
        detectTransformGestures { sentrum, flytt, knip, _ ->
            val gammel = zoom
            val ny = (zoom + ln(knip.toDouble()) / ln(2.0)).coerceIn(3.0, 13.0)
            val k = 2.0.pow(ny - gammel)
            // Punktet under fingrene blir liggende der.
            val fx = (sentrum.x - size.width / 2) / tetthet
            val fy = (sentrum.y - size.height / 2) / tetthet
            midtX = (midtX + fx) * k - fx - flytt.x / tetthet
            midtY = (midtY + fy) * k - fy - flytt.y / tetthet
            zoom = ny
        }
    }.pointerInput(lat, lon) {
        detectTapGestures(onDoubleTap = {
            val ny = (zoom + 1).coerceAtMost(13.0); val k = 2.0.pow(ny - zoom)
            midtX *= k; midtY *= k; zoom = ny
        })
    }

    Canvas(modifier.background(Color(0xFF1A1D22)).then(gest)) {
        // Leser versjonen, så kartet tegnes på nytt når en flis er hentet.
        if (versjon < 0) return@Canvas
        val z = floor(zoom).toInt().coerceIn(0, 19)
        val skala = 2.0.pow(zoom - z) // verdenspiksler på zoom z → zoom
        val flis = (256 * skala * tetthet).toFloat()
        val venstre = (midtX / skala - size.width / 2 / tetthet / skala)
        val topp = (midtY / skala - size.height / 2 / tetthet / skala)
        val x0 = floor(venstre / 256).toInt()
        val y0 = floor(topp / 256).toInt()
        val nx = (size.width / flis).toInt() + 2
        val ny = (size.height / flis).toInt() + 2
        val antall = 1 shl z
        for (ix in x0..x0 + nx) for (iy in y0..y0 + ny) {
            if (iy < 0 || iy >= antall) continue
            val wx = ((ix % antall) + antall) % antall
            val px = ((ix * 256 - venstre) * skala * tetthet).toFloat()
            val py = ((iy * 256 - topp) * skala * tetthet).toFloat()
            val n = Fliser.adresse(z, wx, iy)
            val bilde = Fliser.lager.get(n)
            if (bilde != null) {
                drawImage(bilde, dstOffset = IntOffset(px.roundToInt(), py.roundToInt()), dstSize = IntSize(flis.roundToInt() + 1, flis.roundToInt() + 1))
            } else {
                drawRect(Color.White.copy(alpha = 0.04f), Offset(px + 1, py + 1), Size(flis - 2, flis - 2))
                synchronized(Fliser) {
                    if (n !in Fliser.henter && n !in Fliser.feilet) {
                        Fliser.henter += n
                        scope.launch {
                            val bm = Fliser.last(n)
                            synchronized(Fliser) { Fliser.henter -= n; if (bm == null) Fliser.feilet += n }
                            if (bm != null) { Fliser.lager.put(n, bm); versjon++ }
                        }
                    }
                }
            }
        }
        // Kartet mørkere, så værlaget synes.
        drawRect(Color.Black.copy(alpha = 0.28f))

        fun skjerm(la: Double, lo: Double): Offset = Offset(
            ((xFra(lo, zoom) - midtX) * tetthet + size.width / 2).toFloat(),
            ((yFra(la, zoom) - midtY) * tetthet + size.height / 2).toFloat(),
        )

        if (punkter.size > 1) {
            // Avstanden mellom punktene i rutenettet bestemmer hvor store flekkene er.
            val a = skjerm(punkter[0].lat, punkter[0].lon)
            val avstand = punkter.drop(1).map { val o = skjerm(it.lat, it.lon); (o - a).getDistance() }.filter { it > 4 }.minOrNull() ?: 80f
            for (p in punkter) tegnPunkt(p.ved(steg), skjerm(p.lat, p.lon), avstand, lag)
            if (lag == KartLag.TEMPERATUR || lag == KartLag.VIND) {
                for (p in punkter) {
                    val v = p.ved(steg)
                    val tekst = when (lag) {
                        KartLag.TEMPERATUR -> v.temp?.let { F.grad(it) }
                        else -> v.vind?.let { F.vind(it) }
                    } ?: continue
                    val m = maler.measure(tekst, etikett)
                    val o = skjerm(p.lat, p.lon)
                    val dy = if (lag == KartLag.VIND) 14.dp.toPx() else -m.size.height / 2f
                    drawText(m, topLeft = Offset(o.x - m.size.width / 2, o.y + dy))
                }
            }
        }

        // Stedet.
        val her = skjerm(lat, lon)
        drawCircle(Color.Black.copy(alpha = 0.4f), 9.dp.toPx(), her)
        drawCircle(Color.White, 7.dp.toPx(), her)
        drawCircle(T.gull, 4.5.dp.toPx(), her)
    }
}

private fun DrawScope.tegnPunkt(v: KartTime, o: Offset, avstand: Float, lag: KartLag) {
    val r = avstand * 0.85f
    when (lag) {
        KartLag.NEDBOR -> {
            val mm = v.nedbor ?: return
            if (mm < 0.05) return
            val f = nedborFarge(mm)
            drawCircle(Brush.radialGradient(listOf(f.copy(alpha = 0.7f), f.copy(alpha = 0f)), o, r), r, o)
        }
        KartLag.TEMPERATUR -> {
            val t = v.temp ?: return
            val f = TempFarge.farge(t)
            drawCircle(Brush.radialGradient(listOf(f.copy(alpha = 0.55f), f.copy(alpha = 0f)), o, r), r, o)
        }
        KartLag.SKYER -> {
            val s = (v.sky ?: return) / 100.0
            if (s < 0.05) return
            drawCircle(Brush.radialGradient(listOf(Color.White.copy(alpha = (0.65 * s).toFloat()), Color.White.copy(alpha = 0f)), o, r), r, o)
        }
        KartLag.VIND -> {
            val fart = v.vind ?: return
            val f = when {
                fart < 5 -> Color(0xFF7ED9B4)
                fart < 10 -> T.vindTurkis
                fart < 15 -> Color(0xFFF5D84B)
                fart < 20 -> Color(0xFFF5934B)
                else -> Color(0xFFEF5A4B)
            }
            drawCircle(Brush.radialGradient(listOf(f.copy(alpha = 0.4f), f.copy(alpha = 0f)), o, r), r, o)
            val retning = v.retning ?: return
            // Pila peker dit vinden blåser.
            rotate((retning + 180).toFloat(), o) {
                val l = 12.dp.toPx()
                drawLine(Color.White, Offset(o.x, o.y + l), Offset(o.x, o.y - l), 2.dp.toPx())
                val p = Path().apply {
                    moveTo(o.x, o.y - l - 3.dp.toPx()); lineTo(o.x - 5.dp.toPx(), o.y - l + 5.dp.toPx()); lineTo(o.x + 5.dp.toPx(), o.y - l + 5.dp.toPx()); close()
                }
                drawPath(p, Color.White)
            }
        }
    }
}

/**
 * Kartet i fullskjerm (TVKart): lukkeknapp og fargeforklaringen øverst til venstre, lag og posisjon i en tonal kapsel til
 * høyre, og den tonale tidslinja nederst med avspilling, 1t/12t og glidebryter.
 */
@Composable
fun Kart(navn: String, lat: Double, lon: Double, lukk: () -> Unit) {
    var lag by remember { mutableStateOf(KartLag.NEDBOR) }
    var steg by remember { mutableStateOf(0.0) }
    var spiller by remember { mutableStateOf(false) }
    // «1t» glir i ti minutters steg den neste timen, «12t» viser time for time.
    var omfang by remember { mutableStateOf("12t") }
    var lagMeny by remember { mutableStateOf(false) }
    // Midten av kartet: stedet, eller der du er etter et trykk på posisjonsknappen.
    var senter by remember { mutableStateOf(lat to lon) }
    val maks = if (omfang == "1t") 1.0 else 12.0
    val trinn = if (omfang == "1t") 1.0 / 6.0 else 1.0
    val rolig = !animasjonerPa()

    LaunchedEffect(spiller, omfang) {
        while (spiller) {
            delay(if (rolig) 900 else 450)
            if (steg + trinn > maks + 0.0001) { spiller = false; break }
            steg = minOf(maks, steg + trinn)
        }
    }

    Box(Modifier.fillMaxSize().background(Color(0xFF0D1520))) {
        KartFlate(senter.first, senter.second, 7.0, interaktiv = true, lag = lag, steg = steg, modifier = Modifier.fillMaxSize())

        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp), verticalAlignment = Alignment.Top) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                LukkKnapp(lukk)
                if (lag == KartLag.NEDBOR) {
                    Column(Modifier.background(Color.Black.copy(alpha = 0.45f), RoundedCornerShape(16.dp)).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Nedbør", style = sora(16.sp, FontWeight.SemiBold))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.size(5.dp, 108.dp).background(Brush.verticalGradient(NEDBOR_STOPP.reversed()), CircleShape))
                            Column {
                                for (t in listOf("Ekstrem", "Kraftig", "Moderat", "Lett")) Box(Modifier.height(27.dp), contentAlignment = Alignment.CenterStart) {
                                    Text(t, style = sora(15.sp, FontWeight.Medium, Color.White.copy(alpha = 0.7f)))
                                }
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.weight(1f))
            Column(Modifier.tonalFlate(CircleShape).background(Color.Black.copy(alpha = 0.25f), CircleShape), horizontalAlignment = Alignment.CenterHorizontally) {
                Box {
                    Box(Modifier.size(50.dp).trykk { lagMeny = true }, contentAlignment = Alignment.Center) { GlyfIkon(lag.ikon, 20.dp) }
                    androidx.compose.material3.DropdownMenu(lagMeny, { lagMeny = false }, containerColor = Color(0xFF2A2A2E), shape = RoundedCornerShape(14.dp)) {
                        KartLag.entries.forEach { l ->
                            androidx.compose.material3.DropdownMenuItem(
                                text = { Text(l.navn, style = sora(16.sp)) },
                                leadingIcon = { GlyfIkon(l.ikon, 16.dp) },
                                trailingIcon = if (l == lag) ({ GlyfIkon(Glyf.HAKE, 14.dp, T.gullLys) }) else null,
                                onClick = { lag = l; lagMeny = false },
                            )
                        }
                    }
                }
                Box(Modifier.size(28.dp, 1.dp).background(Color.White.copy(alpha = 0.18f)))
                Box(Modifier.size(50.dp).trykk {
                    val g = Torden.gps
                    val gl = g?.lat; val gn = g?.lon
                    if (gl != null && gn != null) senter = gl to gn
                    else {
                        Torden.vis(if (Torden.posisjonPa) "Fikk ikke posisjonen din. Viser stedet." else "Torden har ikke lov til å se posisjonen. Slå på Min posisjon i lista.")
                        senter = lat to lon
                    }
                }, contentAlignment = Alignment.Center) { GlyfIkon(Glyf.POSISJON, 19.dp, if (senter != lat to lon) T.gullLys else Color.White) }
            }
        }

        // Tidslinja.
        Column(
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 12.dp).widthIn(max = 560.dp).fillMaxWidth()
                .tonalFlate(RoundedCornerShape(28.dp)).background(Color.Black.copy(alpha = 0.35f), RoundedCornerShape(28.dp)).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(44.dp).background(Color.White.copy(alpha = 0.16f), CircleShape).trykk {
                    if (!spiller && steg >= maks) steg = 0.0
                    spiller = !spiller
                }, contentAlignment = Alignment.Center) {
                    Text(if (spiller) "❚❚" else "▶", style = sora(16.sp, FontWeight.SemiBold))
                }
                Column(Modifier.weight(1f)) {
                    val tid = naa().plusMinutes((steg * 60).roundToInt().toLong())
                    Text(if (steg == 0.0) "Nå" else "Varsel", style = sora(18.sp, FontWeight.SemiBold))
                    Text(F.tekst(tid, "EEEE HH:mm").replaceFirstChar { it.uppercase() }, style = sora(15.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f)))
                }
                // 1t / 12t.
                Row(Modifier.width(110.dp).height(32.dp).background(Color.White.copy(alpha = 0.12f), RoundedCornerShape(9.dp)).padding(2.dp)) {
                    for (o in listOf("1t", "12t")) Box(
                        Modifier.weight(1f).fillMaxHeight().background(if (o == omfang) Color.White.copy(alpha = 0.3f) else Color.Transparent, RoundedCornerShape(7.dp))
                            .trykk { if (o != omfang) { omfang = o; spiller = false; steg = 0.0 } },
                        contentAlignment = Alignment.Center,
                    ) { Text(o, style = sora(14.sp, FontWeight.SemiBold)) }
                }
            }
            val antall = (maks / trinn).roundToInt()
            Slider(
                value = steg.toFloat(), onValueChange = { steg = (it / trinn).roundToInt() * trinn; spiller = false }, valueRange = 0f..maks.toFloat(), steps = antall - 1,
                colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = Color.White, inactiveTrackColor = Color.White.copy(alpha = 0.25f),
                    activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent),
                modifier = Modifier.height(28.dp),
            )
            Row {
                val st = sora(13.sp, FontWeight.SemiBold, Color.White.copy(alpha = 0.6f))
                Text("Nå", style = st)
                Spacer(Modifier.weight(1f))
                Text(F.klokke(naa().plusMinutes((maks / 2 * 60).toLong())), style = st)
                Spacer(Modifier.weight(1f))
                Text(F.klokke(naa().plusMinutes((maks * 60).toLong())), style = st)
            }
            if (lag != KartLag.NEDBOR) Forklaring(lag)
            Text(
                (Torden.oppstart?.kartKreditering ?: "© OpenStreetMap-bidragsytere") + " · Modelldata fra Open-Meteo",
                style = sora(11.sp, farge = T.svak), maxLines = 2,
            )
        }
    }
}

/** Fargene for nedbøren: lett (blå), moderat (lilla), kraftig (gul), ekstrem (hvit-gul). */
private val NEDBOR_STOPP = listOf(Color(0xFF2F7CF6), Color(0xFF8A4CF0), Color(0xFFE04BD0), Color(0xFFF5D84B), Color(0xFFFFF6C4))

@Composable
private fun Forklaring(lag: KartLag) {
    val (farger, tekst) = when (lag) {
        KartLag.NEDBOR -> listOf(Color(0xFF2F7CF6), Color(0xFF8A4CF0), Color(0xFFE04BD0), Color(0xFFF5D84B), Color(0xFFFFF6C4)) to listOf("Lett", "", "", "", "Kraftig")
        KartLag.TEMPERATUR -> listOf(-15.0, -5.0, 5.0, 15.0, 25.0).map { TempFarge.farge(it) } to listOf(F.grad(-15.0), "", F.grad(5.0), "", F.grad(25.0))
        KartLag.VIND -> listOf(Color(0xFF7ED9B4), T.vindTurkis, Color(0xFFF5D84B), Color(0xFFF5934B), Color(0xFFEF5A4B)) to listOf("Svak", "", "", "", "Storm")
        KartLag.SKYER -> listOf(Color.White.copy(alpha = 0.1f), Color.White.copy(alpha = 0.3f), Color.White.copy(alpha = 0.5f), Color.White.copy(alpha = 0.7f), Color.White) to listOf("Klart", "", "", "", "Overskyet")
    }
    Column {
        Box(Modifier.fillMaxWidth().height(6.dp).background(Brush.horizontalGradient(farger), CircleShape))
        Row(Modifier.fillMaxWidth()) {
            Text(tekst.first(), style = sora(11.sp, farge = T.dempet))
            Spacer(Modifier.weight(1f))
            Text(tekst.last(), style = sora(11.sp, farge = T.dempet))
        }
    }
}
