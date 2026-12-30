package no.kristo.skjold.torden

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import no.kristo.skjold.torden.data.DeltDomene
import no.kristo.skjold.torden.data.DeltDomene.Valg
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.concurrent.CountDownLatch

/** Domenet som deles mellom Skjold-appene (SKJOLD-DOMENE-23). */
class DeltDomeneTest {
    private val io = CoroutineScope(Dispatchers.IO)

    @Test fun domenetFraEnAnnenAppBrukes() = assertEquals(Valg("eksempel.no", false), DeltDomene.velg("", "eksempel.no"))

    @Test fun ingenAppHarDomenet() = assertEquals(Valg("", false), DeltDomene.velg("", ""))

    @Test fun byttetIEnAnnenAppGjelderVedNesteInnlogging() =
        assertEquals(Valg("ny.example.com", false), DeltDomene.velg("eksempel.no", "ny.example.com"))

    @Test fun tomtDeltLagerFarAppensDomene() = assertEquals(Valg("eksempel.no", true), DeltDomene.velg("eksempel.no", ""))

    @Test fun ugyldigVerdiIDetDelteLageretBrukesIkke() {
        assertEquals(Valg("", false), DeltDomene.velg("", "ikke et domene"))
        assertEquals("eksempel.no", DeltDomene.velg("eksempel.no", "https://x/y").domene)
    }

    @Test fun portOgIpBlirIAppen() {
        for (eget in listOf("eksempel.no:8443", "192.168.1.20", "192.168.1.20:8443")) {
            assertFalse(eget, DeltDomene.kanDeles(eget))
            assertEquals(Valg(eget, false), DeltDomene.velg(eget, "annet.example.com"))
            assertEquals(Valg(eget, false), DeltDomene.velg(eget, ""))
        }
        assertTrue(DeltDomene.kanDeles("Eksempel.no"))
    }

    @Test fun lagerSomIkkeSvarerStopperIkkeAppen() = runBlocking {
        val las = CountDownLatch(1)
        val svar = DeltDomene.vent(DeltDomene.les(io) { las.await(); "eksempel.no" }, frist = 50)
        las.countDown()
        assertNull(svar)
        assertEquals(Valg("eksempel.no", false), DeltDomene.velg("eksempel.no", svar))
        assertEquals(2_000L, DeltDomene.FRIST_MS)
    }

    @Test fun feilIDetDelteLageretGirUkjent() = runBlocking {
        assertNull(DeltDomene.vent(DeltDomene.les(io) { throw SecurityException() }))
        assertEquals("eksempel.no", DeltDomene.vent(DeltDomene.les(io) { "eksempel.no" }))
    }

    /** Det delte lageret slik den felles modulen fører det: nyeste tidspunkt vinner, og leggInn får det eldste. */
    private class Lager : DeltDomene.Lager {
        var domene = ""; var tid = 0L; var naa = 1_000L
        override fun lagre(domene: String) { this.domene = domene; tid = naa }
        override fun leggInn(domene: String) { if (this.domene.isEmpty()) { this.domene = domene; tid = 1 } }
    }

    @Test fun appensGamleDomeneOverstyrerIkkeDetNyereFraEnTregApp() {
        val treg = Lager().apply { lagre("nytt.example.com") }
        val torden = Lager().apply { naa = 2_000 }
        // Den trege appen rakk ikke å svare, så lageret så tomt ut.
        val valg = DeltDomene.velg("gammelt.example.com", "")
        assertTrue(valg.del)
        DeltDomene.skriv(torden, valg.domene, fraFor = true)
        assertEquals("gammelt.example.com", torden.domene)
        val nyest = listOf(torden, treg).maxByOrNull { it.tid }!!.domene
        assertEquals(Valg("nytt.example.com", false), DeltDomene.velg(torden.domene, nyest))
    }

    @Test fun detBrukerenSkriverGaarForanDeAndreAppene() {
        val annen = Lager().apply { lagre("gammelt.example.com") }
        val torden = Lager().apply { naa = 2_000 }
        DeltDomene.skriv(torden, "nytt.example.com", fraFor = false)
        assertEquals("nytt.example.com", listOf(annen, torden).maxByOrNull { it.tid }!!.domene)
        // En senere innlegging rører ikke det brukeren skrev.
        DeltDomene.skriv(torden, "gammelt.example.com", fraFor = true)
        assertEquals("nytt.example.com", torden.domene)
        // Port og IP skrives aldri.
        DeltDomene.skriv(torden, "192.168.1.20", fraFor = false)
        assertEquals("nytt.example.com", torden.domene)
    }

    /** Uten navnet under queries ser ikke Android appen, og domenet derfra blir ukjent. */
    @Test fun manifestetHarAlleAppeneIDenFellesModulen() {
        val navn = Regex("\"([^\"]+)\"").findAll(File("../../../../sdk/android-login/pakker.json").readText()).map { it.groupValues[1] }.toSet()
        val manifest = Regex("<package android:name=\"([^\"]+)\"").findAll(File("src/main/AndroidManifest.xml").readText()).map { it.groupValues[1] }.toSet()
        assertTrue(navn.size > 15)
        assertEquals(navn, manifest)
    }
}
