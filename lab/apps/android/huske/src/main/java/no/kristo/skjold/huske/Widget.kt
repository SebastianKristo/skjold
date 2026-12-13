package no.kristo.skjold.huske

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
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
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens
import org.json.JSONObject

/*
 * Hjemskjerm-widget «Nå»: forfalt og i dag fra den siste oversikten (hurtiglageret, så den virker uten nett). Oppdateres når
 * appen henter oversikten og av HuskeArbeider hvert 15. minutt. Trykk åpner appen på Nå.
 */
object Widget {
    suspend fun oppdater(ctx: Context) { runCatching { NaWidget().updateAll(ctx) } }
}

class NaWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val okt = Konto.okt(context)
        val o = okt?.let { k -> runCatching { Lager.oversikt(context, k.konto)?.let { Oversikt.fra(JSONObject(it)) } }.getOrNull() }
        val ids = o?.views?.get("na").orEmpty().flatMap { it.ids }
        val rader = ids.mapNotNull { o?.items?.get(it) }.filter { !it.done }
        val over = o?.views?.get("na").orEmpty().find { it.key == "over" }?.ids?.toSet().orEmpty()
        provideContent { Innhold(rader.take(6), over, okt != null) }
    }

    @Composable
    private fun Innhold(rader: List<Oppgave>, over: Set<Long>, innlogget: Boolean) {
        val bg = ColorProvider(HuskeTokens.lys.surface, HuskeTokens.mork.bg)
        val ink = ColorProvider(HuskeTokens.lys.ink, HuskeTokens.mork.ink)
        val muted = ColorProvider(HuskeTokens.lys.muted, HuskeTokens.mork.muted)
        val gull = ColorProvider(HuskeTokens.lys.goldText, HuskeTokens.mork.goldText)
        val rod = ColorProvider(HuskeTokens.lys.danger, HuskeTokens.mork.danger)
        val apne = actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse("huske://na")).setPackage("no.kristo.skjold.huske"))
        Column(GlanceModifier.fillMaxSize().background(bg).cornerRadius(22.dp).padding(14.dp).clickable(apne)) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = GlanceModifier.fillMaxWidth()) {
                Box(GlanceModifier.size(8.dp).cornerRadius(4.dp).background(ColorProvider(HuskeTokens.Felles.now, HuskeTokens.Felles.now))) {}
                Spacer(GlanceModifier.width(8.dp))
                Text("Nå", style = TextStyle(color = ink, fontSize = 16.sp, fontWeight = FontWeight.Bold))
                Spacer(GlanceModifier.defaultWeight())
                Text("${rader.size}", style = TextStyle(color = muted, fontSize = 13.sp))
            }
            Spacer(GlanceModifier.height(8.dp))
            when {
                !innlogget -> Text("Logg inn i Huske", style = TextStyle(color = muted, fontSize = 13.sp))
                rader.isEmpty() -> Text("Ingenting nå. God dag!", style = TextStyle(color = muted, fontSize = 13.sp))
                else -> rader.forEach { r ->
                    Column(GlanceModifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Text(r.title, maxLines = 1, style = TextStyle(color = ink, fontSize = 14.sp, fontWeight = FontWeight.Medium))
                        r.dueText?.let { Text(it, maxLines = 1, style = TextStyle(color = if (r.id in over) rod else gull, fontSize = 11.sp)) }
                    }
                }
            }
        }
    }
}

class NaWidgetMottaker : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = NaWidget()
}
