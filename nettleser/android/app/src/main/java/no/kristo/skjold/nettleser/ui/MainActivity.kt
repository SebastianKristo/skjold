package no.kristo.skjold.nettleser.ui

import android.app.SearchManager
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import no.kristo.skjold.nettleser.BifrostApp
import no.kristo.skjold.nettleser.kjerne.Synk
import no.kristo.skjold.nettleser.nyheter.HvaErNytt
import no.kristo.skjold.nettleser.oppdatering.Oppdaterer

/** Den eneste aktiviteten. Tar også imot lenker fra andre apper (standard nettleser), søk og «Del». */
class MainActivity : ComponentActivity() {
    private val app get() = application as BifrostApp

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) taImot(intent)
        // «Hva er nytt»: én gang etter en oppdatering med noe nytt, aldri etter en ny installasjon (nyheter/HvaErNytt.kt).
        runCatching { HvaErNytt.start(this) }
        if (savedInstanceState == null) HvaErNytt.vises.value = runCatching { HvaErNytt.usette(this) }.getOrDefault(emptyList())
        setContent {
            BifrostTema {
                Box(Modifier.fillMaxSize()) {
                    Hovedskjerm(app, this@MainActivity)
                    val vis = HvaErNytt.vises.value
                    if (vis.isNotEmpty()) HvaErNyttArk(vis, "Skjold Bifrost") {
                        HvaErNytt.merkSett(this@MainActivity, vis)
                        HvaErNytt.vises.value = emptyList()
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        taImot(intent)
    }

    override fun onStart() {
        super.onStart()
        app.synk.startPeriodisk()
        app.oppdaterer.sjekkHvisLengeSiden()
    }

    override fun onResume() {
        super.onResume()
        // Kommer brukeren tilbake fra «Installer ukjente apper» med tillatelsen gitt, fortsetter oppdateringen.
        val t = app.oppdaterer.tilstand.value
        if (t is Oppdaterer.Tilstand.TrengerTillatelse && (Build.VERSION.SDK_INT < 26 || packageManager.canRequestPackageInstalls())) {
            app.oppdaterer.installer()
        }
    }

    override fun onStop() {
        super.onStop()
        app.synk.stoppPeriodisk()
        app.synk.synk(Synk.Hva.FANER)
    }

    private fun taImot(intent: Intent?) {
        intent ?: return
        val tekst = when (intent.action) {
            Intent.ACTION_VIEW -> intent.dataString
            Intent.ACTION_WEB_SEARCH -> intent.getStringExtra(SearchManager.QUERY)
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            else -> null
        }?.trim()
        if (tekst.isNullOrEmpty()) return
        val faner = app.faner
        val valgt = faner.valgt
        if (valgt != null && valgt.erStartside && !valgt.privat) faner.last(valgt, tekst) else faner.ny(tekst)
    }
}
