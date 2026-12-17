package no.kristo.skjold.torden.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import java.util.Locale

/* ---------------- Skjold Torden: Glimt presenterer været (widget) ----------------
   Som GlimtVertWidget i iOS-appen: en Glimt-figur står som værvert i et lite TV-studio. Værskjermen bak (symbol,
   temperatur og de neste timene), figuren foran og en tekstlinje nederst med det verten sier. Hver figur har sin måte å
   si det på: Sky er rolig, Ugle liker tall, Spire tenker på å være ute. Hold inne på widgeten for å velge sted og figur. */

class GlimtWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Responsive(setOf(LITEN, MIDDELS, STOR))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val wid = GlanceAppWidgetManager(context).getAppWidgetId(id)
        provideContent {
            val s = WidgetFil.velg(context, wid)
            val figur = WidgetValg.figur(context, wid)
            val naa = System.currentTimeMillis()
            val t = s?.time(naa)
            val f = familie()
            Box(
                GlanceModifier.fillMaxSize().appWidgetBackground().cornerRadius(22.dp)
                    .background(ImageProvider(Bilder.studio(t, if (f == Familie.LITEN) 160 else 330, if (f == Familie.STOR) 330 else 160)), ContentScale.FillBounds)
                    .clickable(aapne(context, s?.id)),
            ) {
                if (s == null || t == null) {
                    Text("Åpne Torden én gang, så presenterer ${GlimtFigur.navn(figur)} været her.", style = stil(14.sp, FontWeight.Bold),
                        modifier = GlanceModifier.padding(16.dp))
                } else when (f) {
                    Familie.LITEN -> Liten(s, t, figur, naa)
                    Familie.MIDDELS -> Middels(s, t, figur, naa)
                    Familie.STOR -> Stor(s, t, figur, naa)
                }
            }
        }
    }
}

class GlimtWidgetMottaker : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = GlimtWidget()

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        appWidgetIds.forEach { WidgetValg.glem(context, it) }
    }
}

/* ---------- Det verten sier ---------- */

object GlimtManus {
    fun hilsen(naa: Long): String {
        val t = WFormat.timeTall(naa)
        return when {
            t in 5..9 -> "God morgen"
            t in 17..22 -> "God kveld"
            t >= 23 || t < 5 -> "God natt"
            else -> "Hei"
        }
    }

    /** Første time med nedbør de neste 12 timene (når det er opphold nå), eller første time med opphold (når det regner). */
    fun skifte(s: WSted, naa: Long): Pair<Long, Boolean>? {
        val na = s.time(naa) ?: return null
        val vaatNaa = na.mm >= 0.1
        return s.timerEtter(naa, 12).firstOrNull { (it.mm >= 0.1) != vaatNaa }?.let { it.tid to !vaatNaa }
    }

    fun ord(t: WTime): String = if (t.kode in 71..86 || t.temp <= 0.5) "snø" else "regn"

    /** Én eller to korte setninger i figurens stil. */
    fun replikk(s: WSted, naa: Long, f: String, kort: Boolean): String {
        val t = s.time(naa) ?: return ""
        val tekst = WKode.tekst(t.kode).lowercase()
        val grad = WFormat.grad(t.temp)
        val i = WFormat.dato(naa)
        val dag = s.dager.firstOrNull { it.dato == i } ?: s.dager.firstOrNull()
        val neste = skifte(s, naa)
        fun kl(ms: Long) = "kl. " + WFormat.time(ms)
        val varsel = s.aktiveVarsler(naa).firstOrNull()
        when (f) {
            "ugle" -> {
                // Tallknuseren: temperaturer, mengder og prosent.
                var r = "$grad nå"
                if (dag != null) r += ", ${WFormat.grad(dag.hoy)} på det varmeste"
                r += "."
                if (kort) return r
                val mm = s.timer.filter { WFormat.dato(it.tid) == i }.sumOf { it.mm }
                r += if (mm >= 0.1) " ${String.format(Locale.ROOT, "%.1f", mm).replace(".", ",")} mm i dag, ${Math.round(dag?.sjanse ?: 0.0)} % sjanse."
                else " 0 mm nedbør. Hoo!"
                return r
            }
            "spire" -> {
                // Ut og lek: er det fint å være ute?
                if (neste != null && neste.second) {
                    return if (kort) "Ut før ${kl(neste.first)}!" else "Ut og lek før ${kl(neste.first)}! Da kommer ${ord(t)}."
                }
                if (t.mm >= 0.1) {
                    if (neste != null) return if (kort) "Opphold ${kl(neste.first)}." else "Regntøy på! Opphold fra ${kl(neste.first)}."
                    return if (kort) "Regntøy på!" else "Regntøy og støvler i dag. Hopp i sølepyttene!"
                }
                return if (kort) "Fint ute nå!" else "$grad og $tekst. Perfekt for en tur ute!"
            }
            else -> {
                // Rolig og vennlig (Sky og de andre).
                if (kort) return "$grad og $tekst."
                var r = "${hilsen(naa)}, ${s.navn}! Nå er det $tekst og $grad."
                if (varsel != null) r += " Husk farevarselet: ${varsel.tittel.lowercase()}."
                else if (neste != null) r += if (neste.second) " ${ord(t).replaceFirstChar { it.uppercase() }} fra ${kl(neste.first)}." else " Opphold fra ${kl(neste.first)}."
                else if (dag != null) r += " Opptil ${WFormat.grad(dag.hoy)} i dag."
                return r
            }
        }
    }

    /** Glad når det er fint (klart eller lettskyet og tørt), ellers snakker figuren. Sover om natta. */
    fun humor(t: WTime?, naa: Long): Humor {
        val h = WFormat.timeTall(naa)
        if (h >= 23 || h < 6) return Humor.SOVER
        if (t == null) return Humor.SNAKKER
        return if (t.kode <= 1 && t.mm < 0.1) Humor.GLAD else Humor.SNAKKER
    }
}

/* ---------- Visningen ---------- */

@Composable
private fun Figur(id: String, t: WTime, naa: Long, str: Int) {
    Image(ImageProvider(Bilder.figur(id, GlimtManus.humor(t, naa))), GlimtFigur.navn(id), GlanceModifier.size(str.dp))
}

/** Lysstripa nederst med «TORDEN · VÆRET», stedet og det verten sier. */
@Composable
private fun Tekstlinje(s: WSted, figur: String, naa: Long, kort: Boolean, linjer: Int) {
    Column(GlanceModifier.fillMaxWidth().background(Color.Black.copy(alpha = 0.45f)).padding(horizontal = 12.dp, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("TORDEN · VÆRET", style = stil(9.sp, FontWeight.Bold),
                modifier = GlanceModifier.background(Color(0.93f, 0.36f, 0.27f)).cornerRadius(3.dp).padding(horizontal = 5.dp, vertical = 2.dp))
            Spacer(GlanceModifier.width(6.dp))
            Text(s.navn.uppercase(), style = stil(10.sp, FontWeight.Bold, 0.85f), maxLines = 1)
        }
        Spacer(GlanceModifier.height(3.dp))
        Text(GlimtManus.replikk(s, naa, figur, kort), style = stil(if (kort) 12.sp else 13.sp, FontWeight.Bold), maxLines = linjer)
    }
}

/** Værskjermen bak verten: symbolet og temperaturen nå. */
@Composable
private fun Skjerm(t: WTime, stor: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Image(ImageProvider(Bilder.ikon(t.kode, t.dag)), WKode.tekst(t.kode), GlanceModifier.size(if (stor) 40.dp else 30.dp))
        Spacer(GlanceModifier.width(6.dp))
        Text(WFormat.grad(t.temp), style = stil(if (stor) 42.sp else 32.sp, FontWeight.Normal), maxLines = 1)
    }
}

@Composable
private fun TimeRad(s: WSted, naa: Long, antall: Int) {
    Row(GlanceModifier.fillMaxWidth()) {
        for (h in s.timerEtter(naa, antall)) {
            Column(GlanceModifier.defaultWeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(WFormat.time(h.tid), style = stil(11.sp, FontWeight.Bold, 0.75f, midt = true))
                Image(ImageProvider(Bilder.ikon(h.kode, h.dag)), null, GlanceModifier.size(18.dp))
                Text(WFormat.grad(h.temp), style = stil(13.sp, FontWeight.Bold, midt = true))
            }
        }
    }
}

@Composable
private fun Liten(s: WSted, t: WTime, figur: String, naa: Long) {
    Column(GlanceModifier.fillMaxSize()) {
        Row(GlanceModifier.fillMaxWidth().defaultWeight().padding(start = 12.dp, top = 10.dp, end = 6.dp)) {
            Box(GlanceModifier.defaultWeight()) { Skjerm(t, false) }
            Column(GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.Bottom, horizontalAlignment = Alignment.End) {
                Figur(figur, t, naa, 58)
            }
        }
        Tekstlinje(s, figur, naa, kort = true, linjer = 2)
    }
}

@Composable
private fun Middels(s: WSted, t: WTime, figur: String, naa: Long) {
    Column(GlanceModifier.fillMaxSize()) {
        Row(GlanceModifier.fillMaxWidth().defaultWeight().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Figur(figur, t, naa, 78)
            Spacer(GlanceModifier.width(10.dp))
            Column(GlanceModifier.defaultWeight().background(ImageProvider(Bilder.skjerm(300, 200)), ContentScale.FillBounds).padding(10.dp)) {
                Skjerm(t, false)
                Spacer(GlanceModifier.height(6.dp))
                TimeRad(s, naa, 4)
            }
        }
        Tekstlinje(s, figur, naa, kort = false, linjer = 2)
    }
}

@Composable
private fun Stor(s: WSted, t: WTime, figur: String, naa: Long) {
    Column(GlanceModifier.fillMaxSize()) {
        Column(GlanceModifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 12.dp)) {
            Column(GlanceModifier.fillMaxWidth().background(ImageProvider(Bilder.skjerm(300, 260)), ContentScale.FillBounds).padding(12.dp)) {
                Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Box(GlanceModifier.defaultWeight()) { Skjerm(t, true) }
                    Column(horizontalAlignment = Alignment.End) {
                        Text(WKode.tekst(t.kode), style = stil(15.sp, FontWeight.Bold))
                        s.dager.firstOrNull()?.let { d ->
                            Text("H:${WFormat.grad(d.hoy)}  L:${WFormat.grad(d.lav)}", style = stil(13.sp, FontWeight.Bold, 0.8f))
                        }
                    }
                }
                Spacer(GlanceModifier.height(10.dp))
                TimeRad(s, naa, 6)
                Spacer(GlanceModifier.height(10.dp))
                Box(GlanceModifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.15f))) {}
                for (d in s.dager.drop(1).take(3)) {
                    Row(GlanceModifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(WFormat.ukedag(d.dato), style = stil(14.sp, FontWeight.Bold), modifier = GlanceModifier.width(46.dp))
                        Image(ImageProvider(Bilder.ikon(d.kode, true)), null, GlanceModifier.size(20.dp))
                        Spacer(GlanceModifier.defaultWeight())
                        Text("${WFormat.grad(d.lav)} / ${WFormat.grad(d.hoy)}", style = TextStyle(color = ColorProvider(Color.White), fontSize = 14.sp, fontWeight = FontWeight.Bold))
                    }
                }
            }
        }
        Spacer(GlanceModifier.defaultWeight())
        Row(GlanceModifier.fillMaxWidth().padding(start = 14.dp, bottom = 4.dp)) { Figur(figur, t, naa, 96) }
        Tekstlinje(s, figur, naa, kort = false, linjer = 3)
    }
}
