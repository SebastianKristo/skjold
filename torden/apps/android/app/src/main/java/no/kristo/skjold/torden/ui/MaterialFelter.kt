package no.kristo.skjold.torden.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.torden.data.Vaer
import kotlin.math.*

val materialMaal = setOf("nedbor", "vind", "sol", "uv", "luft", "sikt", "fukt", "trykk")

/** Kvadratiske målefelt deler samme modul, men får egne visuelle målere i Tordens fargepalett. */
@Composable
fun MaterialMaal(nokkel: String, w: Vaer, side: Dp) {
    val rund = nokkel in setOf("vind", "sikt", "trykk")
    val form = if (rund) CircleShape else RoundedCornerShape(if (nokkel == "uv") 40.dp else 27.dp)
    val tone = when (nokkel) { "uv" -> T.uvTone; "sol" -> T.solTone; else -> T.kortMork }
    val (ikon, tittel) = when (nokkel) {
        "nedbor" -> Glyf.DRAAPE to "Nedbør"
        "vind" -> Glyf.VIND to "Vind"
        "sol" -> Glyf.SOL_OPP to "Sol"
        "uv" -> Glyf.UV to "UV-indeks"
        "luft" -> Glyf.LUFT to "Luftkvalitet"
        "sikt" -> Glyf.OYE to "Sikt"
        "fukt" -> Glyf.DRAAPE to "Fuktighet"
        else -> Glyf.TRYKK to "Lufttrykk"
    }
    val aksent = feltAksent(ikon)
    val stor = if (side >= 170.dp) 34.sp else 27.sp
    val kompakt = side < 155.dp
    Box(Modifier.fillMaxWidth().height(side).clip(form).background(tone)) {
        if (nokkel == "vind") Canvas(Modifier.matchParentSize()) {
            val r = size.minDimension * .34f
            rotate((w.windDir ?: 0.0).toFloat()) {
                val p = Path().apply {
                    moveTo(center.x, center.y - r * 1.05f)
                    cubicTo(center.x + r * .8f, center.y - r * .45f, center.x + r, center.y + r * .65f, center.x + r * .55f, center.y + r * .72f)
                    quadraticTo(center.x, center.y + r * .42f, center.x - r * .55f, center.y + r * .72f)
                    cubicTo(center.x - r, center.y + r * .65f, center.x - r * .8f, center.y - r * .45f, center.x, center.y - r * 1.05f)
                    close()
                }
                drawPath(p, T.vindTone)
            }
        }
        if (nokkel == "sikt") Canvas(Modifier.matchParentSize()) {
            val r = size.minDimension * .39f
            drawCircle(T.vindTone, r)
            val sikt = w.visibility?.let { if (it > 200) it / 1000 else it }
            if (sikt != null) drawArc(T.vindLys.copy(alpha = .7f), -90f, (sikt / 20).toFloat().coerceIn(0f,1f)*360,
                false, Offset(center.x-r, center.y-r), Size(r*2,r*2), style = Stroke(3.dp.toPx(), cap = StrokeCap.Round))
        }
        if (nokkel == "fukt") Canvas(Modifier.matchParentSize()) {
            val f = w.humidity
            if (f != null) {
                val y = size.height * (1f - (f/100).toFloat().coerceIn(0f,1f))
                val a = minOf(6.dp.toPx(), y, size.height-y)
                val p = Path().apply {
                    moveTo(0f,y)
                    for (i in 0..3) {
                        val x = size.width*i/4
                        quadraticTo(x+size.width/8, y+if (i%2==0) -a else a, x+size.width/4, y)
                    }
                    lineTo(size.width,size.height); lineTo(0f,size.height); close()
                }
                drawPath(p,T.fuktTone)
            }
        }
        if (nokkel == "trykk") Canvas(Modifier.matchParentSize()) {
            val r = size.minDimension / 2 - 9.dp.toPx()
            val tl = Offset(center.x-r,center.y-r); val sz = Size(r*2,r*2); val st = Stroke(6.dp.toPx(), cap=StrokeCap.Round)
            drawArc(T.kontroll,135f,270f,false,tl,sz,style=st)
            w.pressure?.let { drawArc(T.kald,135f,((it-960)/90).toFloat().coerceIn(0f,1f)*270f,false,tl,sz,style=st) }
        }
        Column(Modifier.fillMaxSize().padding(if (rund) 18.dp else 12.dp),
            horizontalAlignment = if (rund || nokkel == "uv") Alignment.CenterHorizontally else Alignment.Start,
            verticalArrangement = Arrangement.SpaceEvenly) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                GlyfIkon(ikon, 15.dp, aksent)
                Text(tittel, style = sora(if (kompakt) 11.sp else 13.sp, FontWeight.SemiBold))
            }
            when (nokkel) {
                "nedbor" -> {
                    val (regn, sno) = w.sisteDogn
                    Text(if (sno > regn) F.cm(sno) else F.mm(regn), style = sora(stor, FontWeight.SemiBold))
                    Text("Siste 24 t", style = sora(12.sp, farge = T.dempet))
                    val (r, sn) = w.nesteDogn
                    Text((if (sn > r) F.cm(sn) else F.mm(r)) + " neste døgn", style = sora(11.sp, farge = T.dempet))
                }
                "vind" -> {
                    Text(F.vind(w.wind), style = sora(stor, FontWeight.SemiBold, T.vindLys))
                    Text(F.vindEnhet, style = sora(13.sp, FontWeight.SemiBold))
                    Text("Kast ${F.vind(w.gust)} · " + (w.windDir?.let { F.retning(it) } ?: "–"), style = sora(11.sp, farge = T.dempet))
                }
                "sol" -> {
                    SolBue(w.oppgang, w.nedgang, Modifier.fillMaxWidth().height(if (kompakt) 30.dp else 43.dp))
                    Text("Opp  ${F.klokke(w.oppgang)}", style = sora(13.sp, FontWeight.SemiBold))
                    Text("Ned  ${F.klokke(w.nedgang)}", style = sora(13.sp, FontWeight.SemiBold))
                }
                "uv" -> {
                    Text(w.uv.roundToInt().toString(), style = sora(stor, FontWeight.SemiBold, T.uvLys))
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        val aktiv = when { w.uv < 3 -> 0; w.uv < 6 -> 1; w.uv < 8 -> 2; w.uv < 11 -> 3; else -> 4 }
                        listOf(T.gronn,T.gullLys,T.varm,T.rod,T.lilla).forEachIndexed { i,c ->
                            Box(Modifier.size(if (i == aktiv) 10.dp else 7.dp).background(c.copy(alpha = if (i == aktiv) 1f else .3f), CircleShape))
                        }
                    }
                    Text(F.uvNiva(w.uv), style = sora(12.sp, FontWeight.SemiBold))
                }
                "luft" -> {
                    val l = LuftNiva.data(w); val a = l?.aqi
                    Text(a?.let { LuftNiva.tall(it) } ?: "–", style = sora(stor, FontWeight.SemiBold, a?.let { LuftNiva.farge(it) } ?: T.dempet))
                    if (a != null) LuftStolpe(a, Modifier.fillMaxWidth())
                    Text(a?.let { LuftNiva.niva(it) } ?: "Ingen data", style = sora(12.sp, farge = T.dempet))
                }
                "sikt" -> {
                    val km = w.visibility?.let { if (it > 200) it / 1000 else it }
                    Text(km?.let { F.sikt(it) } ?: "–", style = sora(if (kompakt) 23.sp else 28.sp, FontWeight.SemiBold, T.vindLys), textAlign = TextAlign.Center)
                    Text(km?.let { F.siktTekst(it) } ?: "Ingen data", style = sora(11.sp, farge = T.dempet), textAlign = TextAlign.Center)
                }
                "fukt" -> {
                    val f = w.humidity
                    Text(f?.let { F.prosent(it) } ?: "–", style = sora(stor, FontWeight.SemiBold, T.fuktLys))
                    val dugg = w.dew ?: f?.let { F.duggpunkt(w.temp,it) }
                    Text(dugg?.let { "Duggpunkt ${F.grad(it)}" } ?: "Ingen data", style = sora(12.sp, farge = T.dempet))
                }
                "trykk" -> {
                    Text(w.pressure?.let { F.f1(it) } ?: "–", style = sora(if (kompakt) 22.sp else 28.sp, FontWeight.SemiBold, T.kald))
                    Text("hPa", style = sora(12.sp))
                    Text(when(w.pressureTrend) { "rising" -> "Stigende"; "falling" -> "Synkende"; else -> if (w.pressure == null) "Ingen data" else "Stabilt" }, style = sora(11.sp, farge = T.dempet))
                }
            }
        }
    }
}
