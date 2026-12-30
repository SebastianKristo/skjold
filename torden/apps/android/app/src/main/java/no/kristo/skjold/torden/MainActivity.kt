package no.kristo.skjold.torden

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import no.kristo.skjold.torden.data.SkjoldInnlogging
import no.kristo.skjold.torden.data.Tilstand
import no.kristo.skjold.torden.data.Torden
import no.kristo.skjold.torden.ui.Rot
import no.kristo.skjold.torden.ui.TordenTema

/* ---------------- Skjold Torden for Android ----------------
   Været for stedene dine, fra din egen Torden-server. Data fra MET Norway (CC BY 4.0). Samme sider og samme himmel som
   appen for iPhone, iPad og Mac (torden/apps/apple/). */

class MainActivity : ComponentActivity() {
    private companion object { var started = false }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        )
        Torden.init(applicationContext)
        if (Torden.tilstand == Tilstand.STARTER) {
            Torden.start()
            no.kristo.skjold.torden.data.Innloggingslag.oppdaterDomeneIBakgrunnen(applicationContext)
        }
        aapneLenke(intent)
        val cold = !started
        started = true
        setContent { TordenTema { androidx.compose.foundation.layout.Box { Rot(); if (cold) WeatherStart() } } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        aapneLenke(intent)
    }

    /** Fra widgetene: torden://sted/<id> åpner stedet (som i iOS-appen). */
    private fun aapneLenke(i: Intent?) {
        val u = i?.data ?: return
        if (SkjoldInnlogging.motta(u)) return
        if (u.scheme != "torden" || u.host != "sted") return
        val id = u.pathSegments.firstOrNull() ?: return
        Torden.velg(id)
    }

    override fun onResume() {
        super.onResume()
        // Tilbake i appen etter en stund: hent været på nytt for stedet du ser på (gammelt vær hentes, nytt beholdes).
        if (Torden.tilstand == Tilstand.KLAR) {
            Torden.sider.firstOrNull { it.id == Torden.valgt }?.let { Torden.hent(it) }
            Torden.oppdaterPosisjon(applicationContext)
        }
    }
}
