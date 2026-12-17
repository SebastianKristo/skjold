package no.kristo.skjold.torden.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.torden.data.Vaer
import no.kristo.skjold.torden.data.lesTid
import no.kristo.skjold.torden.data.naa
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/* ---------------- Skjold Torden: feltene ----------------
   Rutenettet under dagslista (TVFelter.swift): vind med kompass, månen, sola, UV, føles som, gjennomsnitt, nedbør, sikt,
   fuktighet og lufttrykk. Hvert felt åpner sitt ark. */

@Composable
fun Felter(w: Vaer, apne: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // Vinden får hele bredden.
        Felt(Glyf.VIND, "Vind", Modifier.fillMaxWidth().trykk { apne("vind") }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    VindRad("Vind", F.vind(w.wind) + " " + F.vindEnhet)
                    VindRad("Vindkast", F.vind(w.gust) + " " + F.vindEnhet)
                    VindRad("Retning", w.windDir?.let { "${it.roundToInt()}° ${F.retning(it)}" } ?: "–")
                }
                Kompass(w.wind, w.windDir, Modifier.size(120.dp))
            }
        }
        val felt = listOf("maane", "sol", "uv", "foles", "snitt", "nedbor", "sikt", "fukt", "trykk")
        felt.chunked(2).forEach { par ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                par.forEach { k -> FeltFor(k, w, Modifier.weight(1f).height(170.dp).trykk { apne(k) }) }
                if (par.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun FeltFor(k: String, w: Vaer, m: Modifier) {
    when (k) {
        "maane" -> MaaneFelt(w, m)
        "sol" -> SolFelt(w, m)
        "uv" -> UvFelt(w, m)
        "foles" -> FolesFelt(w, m)
        "snitt" -> SnittFelt(w, m)
        "nedbor" -> NedborFelt(w, m)
        "sikt" -> SiktFelt(w, m)
        "fukt" -> FuktFelt(w, m)
        "trykk" -> TrykkFelt(w, m)
    }
}

@Composable
fun Felt(ikon: Glyf, tittel: String, modifier: Modifier, innhold: @Composable ColumnScope.() -> Unit) {
    Column(modifier.kort().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        KortTittel(ikon, tittel)
        innhold()
    }
}

@Composable
private fun VindRad(navn: String, verdi: String) {
    Row(Modifier.fillMaxWidth().padding(end = 12.dp)) {
        Text(navn, style = sora(16.sp), modifier = Modifier.weight(1f))
        Text(verdi, style = sora(16.sp, FontWeight.SemiBold, T.dempet))
    }
}

/** Kompasset: N/Ø/S/V, streker og pila som viser hvor vinden blåser. */
@Composable
fun Kompass(fart: Double, retning: Double?, modifier: Modifier) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val r = size.minDimension / 2
            val c = center
            for (i in 0 until 72) {
                val v = i * 5.0 * PI / 180
                val lang = i % 18 == 0
                val a = r - (if (lang) 9.dp.toPx() else 5.dp.toPx())
                drawLine(Color.White.copy(alpha = if (lang) 0.9f else 0.35f),
                    Offset(c.x + (sin(v) * a).toFloat(), c.y - (cos(v) * a).toFloat()),
                    Offset(c.x + (sin(v) * r).toFloat(), c.y - (cos(v) * r).toFloat()), 1.2.dp.toPx())
            }
            if (retning != null) {
                rotate((retning + 180).toFloat(), c) {
                    val topp = Offset(c.x, c.y - r + 12.dp.toPx())
                    val bunn = Offset(c.x, c.y + r - 12.dp.toPx())
                    drawLine(Color.White, bunn, Offset(c.x, c.y + 22.dp.toPx()), 2.5.dp.toPx(), StrokeCap.Round)
                    drawLine(Color.White, Offset(c.x, c.y - 22.dp.toPx()), topp, 2.5.dp.toPx(), StrokeCap.Round)
                    drawCircle(Color.White, 4.dp.toPx(), bunn)
                    val p = Path().apply {
                        moveTo(topp.x, topp.y - 4.dp.toPx())
                        lineTo(topp.x - 6.dp.toPx(), topp.y + 8.dp.toPx())
                        lineTo(topp.x + 6.dp.toPx(), topp.y + 8.dp.toPx()); close()
                    }
                    drawPath(p, Color.White)
                }
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(F.vind(fart), style = sora(22.sp, FontWeight.SemiBold))
            Text(F.vindEnhet, style = sora(11.sp, FontWeight.SemiBold, T.dempet))
        }
        Text("N", style = sora(10.sp, FontWeight.SemiBold, T.dempet), modifier = Modifier.align(Alignment.TopCenter).padding(top = 10.dp))
    }
}

@Composable
private fun Stor(tekst: String) = Text(tekst, style = sora(30.sp, FontWeight.SemiBold))

@Composable
private fun Liten(tekst: String) = Text(tekst, style = sora(14.sp, farge = Color.White.copy(alpha = 0.85f)), maxLines = 3)

@Composable
private fun MaaneFelt(w: Vaer, m: Modifier) = Felt(Glyf.MAANE, w.maaneNavn.ifEmpty { "Månen" }, m) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Belyst", style = sora(12.sp, farge = T.dempet))
            Text(F.prosent(w.maaneBelyst), style = sora(16.sp, FontWeight.SemiBold))
            Text("Fullmåne", style = sora(12.sp, farge = T.dempet))
            Text(w.nesteFull?.let { F.kortDato(it) } ?: "–", style = sora(16.sp, FontWeight.SemiBold))
        }
        MaaneFase(w.maaneFase, Modifier.size(56.dp))
    }
}

/** Månen med riktig fase (0 = ny, 0,5 = full). */
@Composable
fun MaaneFase(fase: Double, modifier: Modifier) {
    Canvas(modifier) {
        val r = size.minDimension / 2
        val c = center
        drawCircle(Color.White.copy(alpha = 0.14f), r, c)
        val belyst = (1 - cos(2 * PI * fase)) / 2
        if (belyst < 0.01) return@Canvas
        // Den lyse delen: en halvsirkel og en ellipse som skifter side.
        val voksende = fase < 0.5
        val k = (cos(2 * PI * fase)).toFloat() // 1 ved ny, -1 ved full
        val p = Path()
        val steg = 48
        for (i in 0..steg) {
            val v = -PI / 2 + PI * i / steg
            val x = (cos(v) * r).toFloat() * (if (voksende) 1 else -1)
            val y = (sin(v) * r).toFloat()
            if (i == 0) p.moveTo(c.x + x, c.y + y) else p.lineTo(c.x + x, c.y + y)
        }
        for (i in steg downTo 0) {
            val v = -PI / 2 + PI * i / steg
            val x = (cos(v) * r).toFloat() * k * (if (voksende) 1 else -1)
            val y = (sin(v) * r).toFloat()
            p.lineTo(c.x + x, c.y + y)
        }
        p.close()
        drawPath(p, Brush.radialGradient(listOf(Color(0xFFFFF6DA), Color(0xFFE6DCC0)), c, r))
    }
}

@Composable
private fun SolFelt(w: Vaer, m: Modifier) {
    val nu = naa()
    val opp = w.oppgang
    val ned = w.nedgang
    val nesteErNed = opp != null && ned != null && nu.isAfter(opp) && nu.isBefore(ned)
    Felt(if (nesteErNed) Glyf.SOL_NED else Glyf.SOL_OPP, if (nesteErNed) "Solnedgang" else "Soloppgang", m) {
        val neste = if (nesteErNed) ned else if (opp != null && nu.isBefore(opp)) opp else lesTid(w.dager.getOrNull(1)?.sunrise)
        Stor(F.klokke(neste))
        SolBue(opp, ned, Modifier.fillMaxWidth().height(36.dp))
        Liten(if (nesteErNed) "Soloppgang: ${F.klokke(opp)}" else "Solnedgang: ${F.klokke(ned)}")
    }
}

/** Sola som en bue over horisonten, med prikken der sola er nå. */
@Composable
fun SolBue(opp: java.time.ZonedDateTime?, ned: java.time.ZonedDateTime?, modifier: Modifier) {
    Canvas(modifier) {
        val hz = size.height * 0.62f
        val p = Path()
        for (i in 0..60) {
            val x = size.width * i / 60
            val y = hz - (sin(2 * PI * (i / 60.0 - 0.25)) * hz * 0.9).toFloat()
            if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
        }
        drawPath(p, Color.White.copy(alpha = 0.45f), style = Stroke(2.dp.toPx()))
        drawLine(Color.White.copy(alpha = 0.4f), Offset(0f, hz), Offset(size.width, hz), 1.dp.toPx())
        if (opp != null && ned != null) {
            val nu = naa()
            val dag = java.time.Duration.between(opp, ned).seconds.toDouble().coerceAtLeast(1.0)
            // Bølgen går fra midnatt til midnatt: soloppgang ved 0,25 og solnedgang ved 0,75.
            val fra = java.time.Duration.between(opp, nu).seconds / dag
            val x = (0.25 + 0.5 * fra).coerceIn(0.0, 1.0)
            val y = hz - (sin(2 * PI * (x - 0.25)) * hz * 0.9).toFloat()
            drawCircle(Color.White, 5.dp.toPx(), Offset((size.width * x).toFloat(), y))
        }
    }
}

@Composable
private fun UvFelt(w: Vaer, m: Modifier) = Felt(Glyf.UV, "UV-indeks", m) {
    Stor("${w.uv.roundToInt()}")
    Text(F.uvNiva(w.uv), style = sora(18.sp, FontWeight.SemiBold))
    Canvas(Modifier.fillMaxWidth().height(6.dp)) {
        drawRoundRect(Brush.horizontalGradient(listOf(Color(0xFF4FC58A), Color(0xFFF5D84B), Color(0xFFF5934B), Color(0xFFEF5A4B), Color(0xFFA77BF3))),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.height / 2))
        val x = (w.uv / 11).toFloat().coerceIn(0f, 1f) * size.width
        drawCircle(Color.Black.copy(alpha = 0.5f), size.height, Offset(x, size.height / 2))
        drawCircle(Color.White, size.height * 0.7f, Offset(x, size.height / 2))
    }
    val maks = w.dager.firstOrNull()?.uvMax ?: 0.0
    Liten(if (maks < 3) "Lav resten av dagen." else "Høyest ${maks.roundToInt()} i dag. Bruk solkrem.")
}

@Composable
private fun FolesFelt(w: Vaer, m: Modifier) = Felt(Glyf.TERMOMETER, "Føles som", m) {
    Stor(F.grad(w.feels))
    Spacer(Modifier.weight(1f))
    val d = w.feels - w.temp
    Liten(when {
        abs(d) < 1.5 -> "Omtrent som den faktiske temperaturen."
        d < 0 && w.wind > 3 -> "Vinden gjør at det føles kaldere."
        d < 0 -> "Føles kaldere enn det er."
        (w.humidity ?: 0.0) > 70 -> "Fuktigheten gjør at det føles varmere."
        else -> "Føles varmere enn det er."
    })
}

@Composable
private fun SnittFelt(w: Vaer, m: Modifier) = Felt(Glyf.KALENDER, "Gjennomsnitt", m) {
    val snitt = w.snittHoy
    val hi = w.hi
    if (snitt == null || hi == null) { Stor("–"); return@Felt }
    val d = hi - snitt
    Stor(F.gradForskjell(d))
    Liten(if (abs(d) < 1) "Dagens høyeste er omtrent som snittet for dagene rundt." else
        "Dagens høyeste er ${if (d > 0) "over" else "under"} snittet for dagene rundt.")
    Spacer(Modifier.weight(1f))
    Row { Text("I dag", style = sora(13.sp, farge = T.dempet), modifier = Modifier.weight(1f)); Text("H:${F.grad(hi)}", style = sora(13.sp, FontWeight.SemiBold)) }
    Row { Text("Snitt", style = sora(13.sp, farge = T.dempet), modifier = Modifier.weight(1f)); Text("H:${F.grad(snitt)}", style = sora(13.sp, FontWeight.SemiBold)) }
}

@Composable
private fun NedborFelt(w: Vaer, m: Modifier) = Felt(Glyf.DRAAPE, "Nedbør", m) {
    val (regn, sno) = w.sisteDogn
    val (nRegn, nSno) = w.nesteDogn
    if (sno > regn) Stor(F.cm(sno)) else Stor(F.mm(regn))
    Text("Siste 24 t", style = sora(15.sp, FontWeight.SemiBold))
    Spacer(Modifier.weight(1f))
    Liten(when {
        nRegn + nSno < 0.1 -> "Ingen nedbør ventet de neste 24 timene."
        nSno > nRegn -> "${F.cm(nSno)} snø ventet neste 24 t."
        else -> "${F.mm(nRegn)} ventet neste 24 t."
    })
}

@Composable
private fun SiktFelt(w: Vaer, m: Modifier) = Felt(Glyf.OYE, "Sikt", m) {
    val km = w.visibility?.let { if (it > 200) it / 1000 else it }
    Stor(km?.let { F.sikt(it) } ?: "–")
    Spacer(Modifier.weight(1f))
    Liten(km?.let { F.siktTekst(it) } ?: "Sikten er ikke kjent.")
}

@Composable
private fun FuktFelt(w: Vaer, m: Modifier) = Felt(Glyf.DRAAPE, "Fuktighet", m) {
    val f = w.humidity
    Stor(f?.let { F.prosent(it) } ?: "–")
    Spacer(Modifier.weight(1f))
    val dugg = w.dew ?: f?.let { F.duggpunkt(w.temp, it) }
    Liten(dugg?.let { "Duggpunktet er ${F.grad(it)} nå." } ?: "")
}

@Composable
private fun TrykkFelt(w: Vaer, m: Modifier) = Felt(Glyf.TRYKK, "Lufttrykk", m) {
    Box(Modifier.fillMaxWidth().height(110.dp), contentAlignment = Alignment.Center) {
        val p = w.pressure
        Canvas(Modifier.size(104.dp)) {
            val r = size.minDimension / 2 - 4.dp.toPx()
            drawArc(Color.White.copy(alpha = 0.25f), 135f, 270f, false, Offset(center.x - r, center.y - r), Size(r * 2, r * 2),
                style = Stroke(6.dp.toPx(), cap = StrokeCap.Round))
            if (p != null) {
                val k = ((p - 960) / 90).coerceIn(0.0, 1.0)
                val v = (135 + 270 * k) * PI / 180
                drawCircle(Color.White, 5.dp.toPx(), Offset(center.x + (cos(v) * r).toFloat(), center.y + (sin(v) * r).toFloat()))
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(when (w.pressureTrend) { "rising" -> "↑"; "falling" -> "↓"; else -> "=" }, style = sora(14.sp, FontWeight.SemiBold))
            Text(p?.roundToInt()?.toString() ?: "–", style = sora(22.sp, FontWeight.SemiBold))
            Text("hPa", style = sora(12.sp, farge = T.dempet))
        }
    }
}
