package no.kristo.skjold.torden.data

import android.content.Context
import androidx.glance.appwidget.updateAll
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.kristo.skjold.torden.widget.FarevarselWidget
import no.kristo.skjold.torden.widget.GlimtWidget
import no.kristo.skjold.torden.widget.VaerWidget
import no.kristo.skjold.torden.widget.WSted
import no.kristo.skjold.torden.widget.WTime
import no.kristo.skjold.torden.widget.WDag
import no.kristo.skjold.torden.widget.WVarsel
import no.kristo.skjold.torden.widget.WidgetFil

/* ---------------- Skjold Torden: været til widgetene ----------------
   Som TVWidgetEksport i iOS-appen: skriver stedene og varselet (48 timer, 10 dager og farevarslene som gjelder) til en
   fil i appen, og ber widgetene tegne seg på nytt. Mange sider henter vær rett etter hverandre når du sveiper, så det
   lagres én gang, to sekunder etter den siste hentingen, og først når sidene står stille. Widgetene lastes høyst hvert
   femte minutt, unntatt når farevarslene har endret seg. */

object Widgets {
    private var app: Context? = null
    private var venter = false
    private var venterTving = false
    private var sist = 0L

    /** Om stedssidene sveipes akkurat nå (settes av sidene). Lagringer venter til sveipet er ferdig. */
    @Volatile var sveiper = false

    fun start(c: Context) {
        app = c.applicationContext
    }

    fun lagre(tving: Boolean = false) {
        venterTving = venterTving || tving
        if (venter) return
        venter = true
        Torden.scope.launch {
            delay(2000)
            while (sveiper) delay(300)
            val t = venterTving
            venter = false
            venterTving = false
            lagreNaa(t)
        }
    }

    private suspend fun lagreNaa(tving: Boolean) {
        val c = app ?: return
        val fra = naa().minusHours(1)
        val steder = Torden.sider.mapNotNull { s ->
            val w = Torden.vaer[s.id] ?: return@mapNotNull null
            WSted(
                id = s.id,
                navn = w.stedNavn.takeIf { it.isNotEmpty() && s.id != Sted.GPS } ?: s.navn,
                gps = s.id == Sted.GPS,
                oppdatert = w.hentet,
                fareSjekket = Ekstra.sjekket(w.lat, w.lon),
                timer = w.timer.filter { it.tid.isAfter(fra) }.take(48).map { h ->
                    WTime(h.tid.toInstant().toEpochMilli(), h.temp, h.code, h.isDay, h.precip, h.precipProb)
                },
                dager = w.dager.take(10).map { d -> WDag(d.date, d.code, d.hi, d.lo, d.precipProb) },
                varsler = Ekstra.aktive(w.lat, w.lon).map { v ->
                    WVarsel(v.id, v.kortTittel, v.nivaa ?: "gult", v.omrade ?: "", v.fra?.toLong(), v.til?.toLong())
                },
            )
        }
        if (steder.isEmpty()) return
        val last = tving || System.currentTimeMillis() - sist > 5 * 60_000
        if (last) sist = System.currentTimeMillis()
        withContext(Dispatchers.IO) { WidgetFil.skriv(c, steder) }
        if (last) oppdater(c)
    }

    /** Ber alle widgetene tegne seg på nytt. */
    suspend fun oppdater(c: Context) {
        try {
            VaerWidget().updateAll(c)
            FarevarselWidget().updateAll(c)
            GlimtWidget().updateAll(c)
        } catch (_: Exception) {
            // Ingen widgeter, eller systemet sa nei akkurat nå. Prøves igjen neste gang.
        }
    }
}
