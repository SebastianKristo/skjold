package no.kristo.skjold.torden.widget

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.appwidget.GlanceAppWidgetManager
import kotlinx.coroutines.launch
import no.kristo.skjold.torden.ui.T
import no.kristo.skjold.torden.ui.TordenTema
import no.kristo.skjold.torden.ui.tonalFlate
import no.kristo.skjold.torden.ui.sora
import no.kristo.skjold.torden.ui.trykk

/* ---------------- Skjold Torden: velg sted (og figur) for en widget ----------------
   Vises når du legger til en widget, og når du holder inne på den og velger «Endre» (som «Velg sted» på iPhone). Stedene
   er de appen har lagret for widgetene. «Glimt presenterer været» velger også figuren. */

class WidgetOppsett : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val wid = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            ?: AppWidgetManager.INVALID_APPWIDGET_ID
        setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wid))
        if (wid == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
        val info = AppWidgetManager.getInstance(this).getAppWidgetInfo(wid)
        val glimt = info?.provider?.className == GlimtWidgetMottaker::class.java.name
        val steder = WidgetFil.les(this)
        setContent {
            TordenTema {
                val scope = rememberCoroutineScope()
                var sted by remember { mutableStateOf(WidgetValg.sted(this, wid) ?: steder.firstOrNull()?.id) }
                var figur by remember { mutableStateOf(WidgetValg.figur(this, wid)) }
                fun ferdig() {
                    WidgetValg.lagre(this, wid, sted, if (glimt) figur else null)
                    scope.launch {
                        try {
                            val g = GlanceAppWidgetManager(this@WidgetOppsett).getGlanceIdBy(wid)
                            when (info?.provider?.className) {
                                GlimtWidgetMottaker::class.java.name -> GlimtWidget().update(this@WidgetOppsett, g)
                                FarevarselWidgetMottaker::class.java.name -> FarevarselWidget().update(this@WidgetOppsett, g)
                                else -> VaerWidget().update(this@WidgetOppsett, g)
                            }
                        } catch (_: Exception) { }
                        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, wid))
                        finish()
                    }
                }
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0xFF232A35), Color(0xFF1A1F27))))) {
                    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 20.dp)) {
                        Text(if (glimt) "Glimt presenterer været" else "Velg sted", style = sora(30.sp, FontWeight.SemiBold))
                        Spacer(Modifier.height(6.dp))
                        Text("Stedet widgeten viser været for.", style = sora(15.sp, farge = T.dempet))
                        Spacer(Modifier.height(18.dp))
                        if (steder.isEmpty()) {
                            Text("Åpne Torden én gang, så kommer stedene dine her.", style = sora(16.sp, FontWeight.SemiBold))
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (s in steder) Valg(if (s.gps) "Min posisjon" else s.navn, s.id == sted) { sted = s.id }
                        }
                        if (glimt) {
                            Spacer(Modifier.height(22.dp))
                            Text("Figur", style = sora(20.sp, FontWeight.SemiBold))
                            Spacer(Modifier.height(10.dp))
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                for ((id, navn) in GlimtFigur.alle) Valg(navn, id == figur) { figur = id }
                            }
                        }
                        Spacer(Modifier.height(24.dp))
                        Box(
                            Modifier.fillMaxWidth().height(54.dp).background(Color.White, CircleShape).trykk { ferdig() },
                            contentAlignment = Alignment.Center,
                        ) { Text("Ferdig", style = sora(17.sp, FontWeight.SemiBold, Color.Black)) }
                        Spacer(Modifier.height(14.dp))
                        Text("Data fra MET Norway (CC BY 4.0).", style = sora(13.sp, farge = T.svak))
                    }
                }
            }
        }
    }
}

@androidx.compose.runtime.Composable
private fun Valg(tekst: String, valgt: Boolean, velg: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().tonalFlate(RoundedCornerShape(18.dp)).trykk(velg).padding(horizontal = 18.dp, vertical = 15.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(tekst, style = sora(17.sp, FontWeight.SemiBold), modifier = Modifier.weight(1f))
        Box(
            Modifier.size(22.dp).background(if (valgt) T.gull else Color.White.copy(alpha = 0.12f), CircleShape),
            contentAlignment = Alignment.Center,
        ) { if (valgt) Text("✓", style = sora(13.sp, FontWeight.SemiBold, T.paGull)) }
    }
}
