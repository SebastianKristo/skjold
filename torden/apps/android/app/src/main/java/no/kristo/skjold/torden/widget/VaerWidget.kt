package no.kristo.skjold.torden.widget

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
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
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import no.kristo.skjold.torden.MainActivity

/* ---------------- Skjold Torden: værwidgeten ----------------
   Som TordenVaerWidget i iOS-appen: liten (stedet, temperaturen og været), middels (pluss de neste seks timene) og stor
   (pluss de neste seks dagene). Leser været appen har lagret (WidgetData.kt), og viser det time for time fra varselet,
   uten nett. Hold inne på widgeten for å velge sted. Data fra MET Norway. */

internal val LITEN = DpSize(110.dp, 110.dp)
internal val MIDDELS = DpSize(250.dp, 110.dp)
internal val STOR = DpSize(250.dp, 250.dp)

internal enum class Familie { LITEN, MIDDELS, STOR }

@Composable
internal fun familie(): Familie {
    val s = LocalSize.current
    return when {
        s.width < 200.dp -> Familie.LITEN
        s.height < 200.dp -> Familie.MIDDELS
        else -> Familie.STOR
    }
}

internal fun hvit(a: Float = 1f) = ColorProvider(Color.White.copy(alpha = a))

internal fun stil(str: TextUnit, vekt: FontWeight = FontWeight.Medium, a: Float = 1f, midt: Boolean = false) =
    TextStyle(color = hvit(a), fontSize = str, fontWeight = vekt, textAlign = if (midt) TextAlign.Center else TextAlign.Start)

/** Åpner stedet i appen (torden://sted/<id>). */
internal fun aapne(c: Context, id: String?) = actionStartActivity(
    Intent(Intent.ACTION_VIEW, Uri.parse(if (id == null) "torden://" else "torden://sted/${Uri.encode(id)}"), c, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
)

class VaerWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Responsive(setOf(LITEN, MIDDELS, STOR))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val wid = GlanceAppWidgetManager(context).getAppWidgetId(id)
        provideContent {
            val s = WidgetFil.velg(context, wid)
            val naa = System.currentTimeMillis()
            val t = s?.time(naa)
            Box(
                GlanceModifier.fillMaxSize().appWidgetBackground().cornerRadius(22.dp)
                    .background(ImageProvider(Bilder.himmel(t)), ContentScale.FillBounds)
                    .clickable(aapne(context, s?.id)).padding(16.dp),
            ) {
                if (s == null || t == null) {
                    Column {
                        Image(ImageProvider(Bilder.ikon(2, true)), "Delvis skyet", GlanceModifier.size(30.dp))
                        Spacer(GlanceModifier.height(6.dp))
                        Text("Åpne Torden én gang, så kommer været her.", style = stil(14.sp))
                    }
                } else when (familie()) {
                    Familie.LITEN -> Liten(s, t, naa)
                    Familie.MIDDELS -> Column(GlanceModifier.fillMaxSize()) {
                        Topp(s, t, naa)
                        Strek(8)
                        Timer(s, naa)
                    }
                    Familie.STOR -> Stor(s, t, naa)
                }
            }
        }
    }
}

class VaerWidgetMottaker : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = VaerWidget()

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        appWidgetIds.forEach { WidgetValg.glem(context, it) }
    }
}

private fun hl(s: WSted, naa: Long): String {
    val d = s.dager.firstOrNull { it.dato == WFormat.dato(naa) } ?: return ""
    return "H:${WFormat.grad(d.hoy)}  L:${WFormat.grad(d.lav)}"
}

@Composable
private fun Navn(s: WSted) {
    // «Min posisjon» får en liten pil etter navnet (samme farge som navnet).
    Text(if (s.gps) "${s.navn} ➤" else s.navn, style = stil(15.sp, FontWeight.Bold), maxLines = 1)
}

@Composable
private fun Liten(s: WSted, t: WTime, naa: Long) {
    Column(GlanceModifier.fillMaxSize()) {
        Navn(s)
        Text(WFormat.grad(t.temp), style = stil(42.sp, FontWeight.Normal), maxLines = 1)
        Spacer(GlanceModifier.defaultWeight())
        Image(ImageProvider(Bilder.ikon(t.kode, t.dag)), WKode.tekst(t.kode), GlanceModifier.size(22.dp))
        Text(WKode.tekst(t.kode), style = stil(14.sp, FontWeight.Bold), maxLines = 1)
        Text(hl(s, naa), style = stil(13.sp, FontWeight.Bold), maxLines = 1)
    }
}

@Composable
private fun Topp(s: WSted, t: WTime, naa: Long) {
    Row(GlanceModifier.fillMaxWidth()) {
        Column(GlanceModifier.defaultWeight()) {
            Navn(s)
            Text(WFormat.grad(t.temp), style = stil(38.sp, FontWeight.Normal), maxLines = 1)
        }
        Column(horizontalAlignment = Alignment.End) {
            Image(ImageProvider(Bilder.ikon(t.kode, t.dag)), WKode.tekst(t.kode), GlanceModifier.size(24.dp))
            Text(WKode.tekst(t.kode), style = stil(14.sp, FontWeight.Bold), maxLines = 1)
            Text(hl(s, naa), style = stil(14.sp, FontWeight.Bold), maxLines = 1)
        }
    }
}

@Composable
internal fun Strek(luft: Int) {
    Spacer(GlanceModifier.height(luft.dp))
    Box(GlanceModifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.18f))) {}
    Spacer(GlanceModifier.height(luft.dp))
}

@Composable
private fun Timer(s: WSted, naa: Long) {
    Row(GlanceModifier.fillMaxWidth()) {
        for (t in s.timerEtter(naa, 6)) {
            Column(GlanceModifier.defaultWeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(WFormat.time(t.tid), style = stil(13.sp, FontWeight.Bold, 0.7f, midt = true))
                Spacer(GlanceModifier.height(4.dp))
                Image(ImageProvider(Bilder.ikon(t.kode, t.dag)), WKode.tekst(t.kode), GlanceModifier.size(22.dp))
                Spacer(GlanceModifier.height(4.dp))
                Text(WFormat.grad(t.temp), style = stil(15.sp, FontWeight.Bold, midt = true))
            }
        }
    }
}

@Composable
private fun Stor(s: WSted, t: WTime, naa: Long) {
    val idag = WFormat.dato(naa)
    val dager = s.dager.filter { it.dato >= idag }.drop(1).take(6)
    val lavest = dager.minOfOrNull { it.lav } ?: 0.0
    val hoyest = dager.maxOfOrNull { it.hoy } ?: 1.0
    Column(GlanceModifier.fillMaxSize()) {
        Topp(s, t, naa)
        Strek(10)
        Timer(s, naa)
        Strek(10)
        for (d in dager) {
            Row(GlanceModifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(WFormat.ukedag(d.dato), style = stil(15.sp, FontWeight.Bold), modifier = GlanceModifier.width(44.dp))
                Image(ImageProvider(Bilder.ikon(d.kode, true)), WKode.tekst(d.kode), GlanceModifier.size(20.dp))
                Text(WFormat.grad(d.lav), style = TextStyle(color = hvit(0.55f), fontSize = 15.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.End),
                    modifier = GlanceModifier.width(40.dp))
                Spacer(GlanceModifier.width(8.dp))
                Image(ImageProvider(Bilder.spenn(d.lav, d.hoy, lavest, hoyest)), null, GlanceModifier.defaultWeight().height(5.dp),
                    contentScale = ContentScale.FillBounds)
                Text(WFormat.grad(d.hoy), style = TextStyle(color = hvit(), fontSize = 15.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.End),
                    modifier = GlanceModifier.width(40.dp))
            }
        }
        Spacer(GlanceModifier.defaultWeight())
    }
}
