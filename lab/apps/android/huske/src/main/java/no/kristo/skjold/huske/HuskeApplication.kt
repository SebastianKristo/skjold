package no.kristo.skjold.huske

import android.app.Application

/** Lager varselkanalen og planlegger synk og oppdateringssjekk én gang ved oppstart. */
class HuskeApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Varsler.lagKanal(this)
        if (Konto.okt(this) != null) Synk.planlegg(this)
        Oppdatering.planlegg(this)
    }
}
