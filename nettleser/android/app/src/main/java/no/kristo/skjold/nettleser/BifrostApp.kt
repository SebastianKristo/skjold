package no.kristo.skjold.nettleser

import android.app.ActivityManager
import android.app.Application
import android.os.Build
import android.os.Process
import no.kristo.skjold.nettleser.data.Lager
import no.kristo.skjold.nettleser.kjerne.Synk
import no.kristo.skjold.nettleser.motor.Faner
import no.kristo.skjold.nettleser.motor.Motor
import no.kristo.skjold.nettleser.oppdatering.Oppdaterer
import no.kristo.skjold.nettleser.synk.SynkTjeneste

/**
 * Skjold Bifrost: én instans av motoren, fanene, lageret, synken og oppdateringen for hele appen.
 * GeckoView sin motor kjører i egne prosesser; denne klassen lages bare i hovedprosessen.
 */
class BifrostApp : Application() {
    lateinit var lager: Lager private set
    lateinit var faner: Faner private set
    lateinit var synk: SynkTjeneste private set
    lateinit var oppdaterer: Oppdaterer private set

    override fun onCreate() {
        super.onCreate()
        // GeckoView kjører nettsidene i egne prosesser (…:tab0 osv.). Der skal ingenting av appen startes.
        if (!erHovedprosess()) return
        var fanerRef: Faner? = null
        lager = Lager(this) { fanerRef?.forSynk() ?: emptyList() }
        synk = SynkTjeneste(lager)
        faner = Faner(this, lager) { Motor.hent(this) }.also { fanerRef = it }
        oppdaterer = Oppdaterer(this, lager).also { Oppdaterer.gjeldende = it }

        lager.vedBokmerkeEndring = { synk.planlegg(Synk.Hva.ALT, 10_000) }
        faner.vedEndring = { synk.planlegg(Synk.Hva.FANER, 15_000) }
    }

    private fun erHovedprosess(): Boolean {
        val navn = if (Build.VERSION.SDK_INT >= 28) getProcessName() else {
            val am = getSystemService(ACTIVITY_SERVICE) as ActivityManager
            am.runningAppProcesses?.firstOrNull { it.pid == Process.myPid() }?.processName
        }
        return navn == null || navn == packageName
    }
}
