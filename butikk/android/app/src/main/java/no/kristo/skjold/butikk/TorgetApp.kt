package no.kristo.skjold.butikk

import android.app.Application
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.installasjon.Installerer
import no.kristo.skjold.butikk.varsel.SjekkArbeider
import no.kristo.skjold.butikk.varsel.Varsler

/** Skjold Torget: app-butikken for Skjold-appene. Holder katalogen og installereren for hele appen. */
class TorgetApp : Application() {
    lateinit var butikk: Butikk
        private set
    lateinit var installerer: Installerer
        private set

    override fun onCreate() {
        super.onCreate()
        butikk = Butikk(this)
        installerer = Installerer(this, butikk)
        Installerer.gjeldende = installerer
        Varsler.lagKanal(this)
        SjekkArbeider.planlegg(this)
    }
}
