package no.kristo.skjold.butikk

import android.app.Application
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.installasjon.Installerer
import no.kristo.skjold.butikk.kjerne.Innlogging
import no.kristo.skjold.butikk.konto.Skjoldkonto
import no.kristo.skjold.butikk.konto.Skjoldnett
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import no.kristo.skjold.butikk.varsel.SjekkArbeider
import no.kristo.skjold.butikk.varsel.Varsler

/** Skjold Torget: app-butikken for Skjold-appene. Holder katalogen og installereren for hele appen. */
class TorgetApp : Application() {
    lateinit var butikk: Butikk
        private set
    lateinit var installerer: Installerer
        private set

    /**
     * Innloggingslaget (den frivillige koblingen til Skjold OS). Katalog, installasjon og oppdatering bruker det ikke.
     * Lages først når skjermen trenger det, så bakgrunnssjekken og selvoppdateringen aldri er avhengig av kontoen.
     */
    val innlogging: Innlogging by lazy {
        Innlogging(Skjoldkonto(this), Skjoldnett, CoroutineScope(SupervisorJob() + Dispatchers.Main), SystemClock::elapsedRealtime)
    }

    override fun onCreate() {
        super.onCreate()
        butikk = Butikk(this)
        installerer = Installerer(this, butikk)
        Installerer.gjeldende = installerer
        Varsler.lagKanal(this)
        SjekkArbeider.planlegg(this)
    }
}
