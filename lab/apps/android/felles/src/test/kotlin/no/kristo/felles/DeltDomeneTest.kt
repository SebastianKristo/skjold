package no.kristo.felles

import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import no.kristo.felles.nett.DeltDomene
import no.kristo.felles.nett.Domenebok
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Domenet skrives én gang per enhet: hva appen bruker, hva den deler, og hva som skjer når lageret ikke svarer. */
class DeltDomeneTest {
    private class Enhet(var delt: String = "", eget: String = "", sett: String? = null) {
        val skrevet = ArrayList<String>()
        val lager = object : Domenebok.Lager {
            override var eget = eget
            override var sett = sett
        }
        val lagring = DeltDomene(les = { delt }, skriv = { delt = it; skrevet += it; true })
        val bok = Domenebok(lagring, lager) { "https://$it" }
        fun apne(innlogget: Boolean = false) = bok.oppdater { innlogget }
    }

    /** Et domene fra før legges inn på en annen måte enn et brukeren skriver nå, så det ikke går foran et nyere. */
    @Test fun domeneFraForLeggesInnUtenNyttTidspunkt() {
        val kall = ArrayList<String>()
        val e = Enhet(eget = "https://eksempel.no")
        val bok = Domenebok(DeltDomene(les = { "" }, skriv = { kall += "skriv $it"; true }, leggInn = { kall += "leggInn $it"; true }), e.lager) { "https://$it" }
        bok.oppdater { false }
        bok.skriv("https://eksempel.org")
        assertEquals(listOf("leggInn eksempel.no", "skriv eksempel.org"), kall)
    }

    @Test fun annenAppHarDomenet() {
        val e = Enhet(delt = "eksempel.no")
        assertEquals("https://eksempel.no", e.apne())
        assertEquals(emptyList<String>(), e.skrevet)
    }

    @Test fun ingenHarDomenetOgDetSkrivesEnGang() {
        val e = Enhet()
        assertEquals("", e.apne())
        e.bok.skriv("https://sky.eksempel.no")
        assertEquals("sky.eksempel.no", e.delt)
        assertEquals("https://sky.eksempel.no", e.apne())
        assertEquals(listOf("sky.eksempel.no"), e.skrevet)
    }

    @Test fun tomtLagerFarAppensDomeneOgsaMensBrukerenErInnlogget() {
        for (innlogget in listOf(false, true)) {
            val e = Enhet(eget = "https://sky.eksempel.no")
            assertEquals("https://sky.eksempel.no", e.apne(innlogget))
            assertEquals("sky.eksempel.no", e.delt)
        }
    }

    @Test fun oppdateringenBytterIkkeDomenetAppenAltBruker() {
        val e = Enhet(delt = "eksempel.no", eget = "https://os.eksempel.no")
        assertEquals("https://os.eksempel.no", e.apne())
        assertEquals("eksempel.no", e.delt)
        e.delt = "eksempel.org"
        assertEquals("https://eksempel.org", e.apne())
    }

    @Test fun endringIAnnenAppBrukesForstVedNesteInnlogging() {
        val e = Enhet(delt = "eksempel.no", eget = "https://eksempel.no")
        e.apne(innlogget = true)
        e.delt = "eksempel.org"
        assertEquals("https://eksempel.no", e.apne(innlogget = true))
        assertEquals("https://eksempel.org", e.apne())
    }

    @Test fun portOgIpBlirIAppen() {
        for (adresse in listOf("https://192.168.1.20", "https://192.168.1.20:8443", "https://sky.eksempel.no:8443")) {
            val e = Enhet(delt = "eksempel.no")
            e.bok.skriv(adresse)
            assertEquals("eksempel.no", e.delt)
            assertEquals(adresse, e.apne())
            e.delt = ""
            assertEquals(adresse, e.apne())
            assertEquals("", e.delt)
        }
    }

    @Test fun ugyldigVerdiKanIkkeDeles() {
        for (t in listOf("", "eksempel", "eksempel.no/sti", "http://eksempel.no", "bruker@eksempel.no", "eks empel.no", "-a.no", "192.168.1.20", "eksempel.no:443", "a".repeat(250) + ".no"))
            assertNull(t, DeltDomene.delbart(t))
        assertEquals("sky.eksempel.no", DeltDomene.delbart(" HTTPS://Sky.Eksempel.no/ "))
    }

    @Test fun lagerSomIkkeSvarerErUkjentOgSperrerIkke() {
        val slipp = CountDownLatch(1)
        val lesinger = AtomicInteger()
        val lagring = DeltDomene(fristMs = 60, les = { lesinger.incrementAndGet(); slipp.await(); "eksempel.no" }, skriv = { throw IllegalStateException() })
        assertNull(lagring.hent())
        assertNull(lagring.hent())
        assertEquals(1, lesinger.get())
        assertFalse(lagring.lagre("eksempel.no"))
        val e = Enhet(eget = "https://sky.eksempel.no")
        val bok = Domenebok(lagring, e.lager) { "https://$it" }
        assertEquals("https://sky.eksempel.no", bok.oppdater { false })
        assertNull(e.lager.sett)
        slipp.countDown()
        assertTrue(generateSequence { lagring.hent() }.first() == "eksempel.no")
    }

    @Test fun lagerSomFeilerErUkjent() =
        assertNull(DeltDomene(les = { throw SecurityException() }, skriv = { true }).hent())

    /** Lesingen startet før brukeren skrev et nytt domene, og svarer etterpå med det gamle. */
    @Test fun sentSvarOverskriverIkkeDetBrukerenSkrev() {
        val leser = CountDownLatch(1)
        val slipp = CountDownLatch(1)
        val e = Enhet(eget = "https://eksempel.no", sett = "gammel.eksempel.no")
        val bok = Domenebok(DeltDomene(les = { leser.countDown(); slipp.await(); "annet.eksempel.no" }, skriv = { true }), e.lager) { "https://$it" }
        val t = thread { bok.oppdater { false } }
        leser.await()
        val skriver = thread { bok.skriv("https://ny.eksempel.no") }
        while (e.lager.eget != "https://ny.eksempel.no") Thread.sleep(1)
        slipp.countDown()
        t.join()
        skriver.join()
        assertEquals("https://ny.eksempel.no", e.lager.eget)
        assertEquals("ny.eksempel.no", e.lager.sett)
    }

    /** Innloggingen startet mens lageret ble lest: domenet står fast. */
    @Test fun innloggingSomStartetUnderveisBeholderDomenet() {
        var pagar = false
        val e = Enhet(eget = "https://eksempel.no", sett = "eksempel.no")
        val bok = Domenebok(DeltDomene(les = { pagar = true; "eksempel.org" }, skriv = { true }), e.lager) { "https://$it" }
        assertEquals("https://eksempel.no", bok.oppdater { pagar })
        assertEquals("https://eksempel.org", bok.oppdater { false })
    }
}
