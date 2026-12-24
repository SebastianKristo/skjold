package no.kristo.skjold.butikk.ui

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.core.content.ContextCompat
import no.kristo.skjold.butikk.TorgetApp
import no.kristo.skjold.butikk.nyheter.HvaErNytt
import no.kristo.skjold.butikk.nyheter.Nyhet
import no.kristo.skjold.butikk.ui.studio.StudioInngang
import no.kristo.skjold.butikk.varsel.Varsler

class MainActivity : ComponentActivity() {
    private val app get() = application as TorgetApp

    /** Endres når brukeren kommer tilbake fra innstillingene («Tillat fra denne kilden»). */
    private val harTillatelse = mutableStateOf(false)

    /** Følger med når apper installeres, oppdateres eller fjernes, så knappene stemmer. */
    private val pakkeEndring = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) = app.butikk.lesInstallerte()
    }

    /** «Hva er nytt»: nyhetene arket viser nå (tom = arket er lukket). */
    private val nyheter = mutableStateOf<List<Nyhet>>(emptyList())

    /** Studio-inngangen åpnet fra forsiden (kontoknappen). Første gang vises den av seg selv. */
    private val visKonto = mutableStateOf(false)

    private val spoerOmVarsler = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        harTillatelse.value = app.installerer.harTillatelse()
        // «Hva er nytt»: én gang etter en oppdatering med noe nytt, aldri etter en ny installasjon (nyheter/HvaErNytt.kt).
        runCatching { HvaErNytt.start(this) }
        if (savedInstanceState == null) nyheter.value = runCatching { HvaErNytt.usette(this) }.getOrDefault(emptyList())
        setContent {
            TorgetTema {
                Box(Modifier.fillMaxSize()) {
                    TorgetSkjerm(
                        aktivitet = this@MainActivity,
                        butikk = app.butikk,
                        installerer = app.installerer,
                        harTillatelse = harTillatelse.value,
                        onHvaErNytt = { nyheter.value = HvaErNytt.NYHETER },
                        onKonto = { visKonto.value = true },
                    )
                    StudioInngang(app.innlogging, app.butikk, visKonto.value) { visKonto.value = false }
                    ShopStart()
                    val vis = nyheter.value
                    if (vis.isNotEmpty()) HvaErNyttArk(vis, "Skjold Torget") {
                        HvaErNytt.merkSett(this@MainActivity, vis)
                        nyheter.value = emptyList()
                    }
                }
            }
        }
        if (Build.VERSION.SDK_INT >= 33 && !app.butikk.spurtOmVarsler) {
            app.butikk.spurtOmVarsler = true
            spoerOmVarsler.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED)
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_REPLACED)
            addDataScheme("package")
        }
        ContextCompat.registerReceiver(this, pakkeEndring, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    override fun onResume() {
        super.onResume()
        harTillatelse.value = app.installerer.harTillatelse()
        app.butikk.lesInstallerte()
        app.butikk.hentHvisGammel()
        Varsler.fjern(this)
    }

    override fun onStop() {
        unregisterReceiver(pakkeEndring)
        super.onStop()
    }
}
