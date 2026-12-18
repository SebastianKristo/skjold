package no.kristo.skjold.torden.widget

import android.content.Context
import androidx.compose.runtime.Composable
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

/* ---------------- Skjold Torden: farevarslene (widget) ----------------
   Som TordenFarevarselWidget i iOS-appen: liten (det farligste varselet) og middels (opptil tre). «Ingen farevarsler»
   når stedet ikke har noen. Varslene som er over, forsvinner av seg selv. Farevarsler fra MET Norway. */

class FarevarselWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Responsive(setOf(LITEN, MIDDELS))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val wid = GlanceAppWidgetManager(context).getAppWidgetId(id)
        provideContent {
            val s = WidgetFil.velg(context, wid)
            val naa = System.currentTimeMillis()
            val varsler = s?.aktiveVarsler(naa) ?: emptyList()
            Box(
                GlanceModifier.fillMaxSize().appWidgetBackground().cornerRadius(22.dp)
                    .background(ImageProvider(Bilder.varselBakgrunn(varsler.firstOrNull()?.nivaa)), ContentScale.FillBounds)
                    .clickable(aapne(context, s?.id)).padding(16.dp),
            ) {
                if (familie() == Familie.LITEN) Liten(s, varsler, naa) else Middels(s, varsler, naa)
            }
        }
    }
}

class FarevarselWidgetMottaker : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = FarevarselWidget()

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        appWidgetIds.forEach { WidgetValg.glem(context, it) }
    }
}

object Fare {
    fun niva(nivaa: String): String = when (nivaa.lowercase()) {
        "rødt" -> "Rødt"
        "oransje" -> "Oransje"
        else -> "Gult"
    }

    /** «Til i morgen 06» eller «Fra 14». */
    fun naar(v: WVarsel, naa: Long): String {
        val idag = WFormat.sone(naa).toLocalDate()
        fun t(ms: Long): String {
            val d = WFormat.sone(ms).toLocalDate()
            val dag = when (d) {
                idag -> ""
                idag.plusDays(1) -> "i morgen "
                else -> WFormat.ukedag(d.toString()).lowercase() + " "
            }
            return dag + WFormat.time(ms)
        }
        val f = v.fra
        if (f != null && f > naa) return "Fra " + t(f)
        val s = v.til ?: return ""
        return "Til " + t(s)
    }
}

@Composable
private fun Navn(s: WSted?) {
    Text(s?.navn ?: "Torden", style = stil(15.sp, FontWeight.Bold), maxLines = 1)
}

private fun WSted?.bekreftet(naa: Long): Boolean =
    this?.fareSjekket?.let { naa - it in 0L until 900_000L } == true

@Composable
private fun TomListe(s: WSted?, naa: Long) {
    Column {
        val tid = s?.fareSjekket
        if (tid != null && s.bekreftet(naa)) {
            Image(ImageProvider(Bilder.ingenVarsler()), null, GlanceModifier.size(26.dp))
            Spacer(GlanceModifier.height(6.dp))
            Text("Ingen farevarsler kl. " + android.text.format.DateFormat.format("HH:mm", tid), style = stil(15.sp, FontWeight.Bold))
        } else {
            Text("Farevarsler ikke bekreftet", style = stil(15.sp, FontWeight.Bold))
        }
    }
}

@Composable
private fun Liten(s: WSted?, varsler: List<WVarsel>, naa: Long) {
    Column(GlanceModifier.fillMaxSize()) {
        Navn(s)
        Spacer(GlanceModifier.defaultWeight())
        val v = varsler.firstOrNull()
        if (v == null) TomListe(s, naa) else {
            if (!s.bekreftet(naa)) Text("Sist kjent", style = stil(12.sp, FontWeight.Bold))
            Image(ImageProvider(Bilder.merke(v.nivaa)), "${Fare.niva(v.nivaa)} farevarsel", GlanceModifier.size(30.dp))
            Spacer(GlanceModifier.height(6.dp))
            Text(v.tittel, style = stil(14.sp, FontWeight.Bold), maxLines = 3)
            Text(Fare.naar(v, naa), style = stil(12.sp, FontWeight.Medium, 0.7f), maxLines = 1)
            if (varsler.size > 1) Text("+${varsler.size - 1} til", style = stil(12.sp, FontWeight.Bold, 0.7f))
        }
    }
}

@Composable
private fun Middels(s: WSted?, varsler: List<WVarsel>, naa: Long) {
    Column(GlanceModifier.fillMaxSize()) {
        Row(GlanceModifier.fillMaxWidth()) {
            Box(GlanceModifier.defaultWeight()) { Navn(s) }
            Text(if (varsler.isNotEmpty() && !s.bekreftet(naa)) "Sist kjent" else "Farevarsler", style = stil(13.sp, FontWeight.Bold, 0.7f))
        }
        Spacer(GlanceModifier.height(8.dp))
        if (varsler.isEmpty()) {
            Spacer(GlanceModifier.defaultWeight())
            TomListe(s, naa)
            Spacer(GlanceModifier.defaultWeight())
        } else {
            for (v in varsler.take(3)) {
                Row(GlanceModifier.fillMaxWidth().padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Image(ImageProvider(Bilder.merke(v.nivaa)), "${Fare.niva(v.nivaa)} farevarsel", GlanceModifier.size(26.dp))
                    Spacer(GlanceModifier.width(10.dp))
                    Column {
                        Text(v.tittel, style = stil(14.sp, FontWeight.Bold), maxLines = 1)
                        Text(Fare.naar(v, naa) + if (v.omrade.isEmpty()) "" else " · " + v.omrade, style = stil(12.sp, FontWeight.Medium, 0.7f), maxLines = 1)
                    }
                }
            }
            Spacer(GlanceModifier.defaultWeight())
        }
    }
}
