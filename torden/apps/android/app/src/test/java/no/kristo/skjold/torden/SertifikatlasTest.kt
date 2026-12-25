package no.kristo.skjold.torden

import no.kristo.skjold.torden.data.Sertifikatlas
import no.kristo.skjold.torden.data.SkjoldPlassholder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.security.cert.CertificateException

/** Låsen til installasjonens utsteder. Sertifikatene i test/resources/sertifikat er laget for testen, uten nøkler. */
class SertifikatlasTest {
    private fun fil(navn: String) = requireNotNull(javaClass.getResourceAsStream("/sertifikat/$navn")).use { it.readBytes() }
    private val utstederA get() = Sertifikatlas.sertifikat(fil("utsteder-a.crt"))
    private val utstederB get() = Sertifikatlas.sertifikat(fil("utsteder-b.crt"))
    private val server get() = Sertifikatlas.sertifikat(fil("server.crt"))
    /** Regnet ut med openssl: openssl x509 -outform der | sha256sum. */
    private val pinA = "sha256:3169c86bb7b3a43a9dcfd5365063f55c3e069b88e6d9a49a982cbb1dcae3752a"

    @Test fun kjennemerketErSha256OverDer() {
        assertEquals(pinA, Sertifikatlas.pin(utstederA.encoded))
        assertTrue(Sertifikatlas.gyldigPin(pinA))
    }

    @Test fun kortFormErTjueTegnIGrupperPaFire() {
        assertEquals("3169 C86B B7B3 A43A 9DCF", Sertifikatlas.kort(pinA))
    }

    @Test fun ingenKjennemerkeGirIngenting() {
        assertNull(Sertifikatlas.kort(null))
        assertNull(Sertifikatlas.kort(""))
        assertNull(Sertifikatlas.kort("sha256:abc"))
        assertFalse(Sertifikatlas.skalLases("192.168.1.20", null))
        assertNull(Sertifikatlas.fabrikk("sha256:abc", utstederA.encoded))
    }

    @Test fun likUtstederGodtas() {
        Sertifikatlas.tillit(utstederA).checkServerTrusted(arrayOf(server), "RSA")
        assertNotNull(Sertifikatlas.fabrikk(pinA, utstederA.encoded))
    }

    @Test fun ulikUtstederAvvises() {
        try {
            Sertifikatlas.tillit(utstederB).checkServerTrusted(arrayOf(server), "RSA")
            fail("En annen utsteder skal ikke godtas")
        } catch (_: CertificateException) { }
        // Et lagret sertifikat som ikke passer til kjennemerket, gir ingen lås å bruke.
        assertNull(Sertifikatlas.fabrikk(pinA, utstederB.encoded))
    }

    @Test fun bareLokaleAdresserLases() {
        for (lokal in listOf("192.168.1.20", "10.0.0.5", "172.16.4.1", "skjold.local", "192.168.1.20:8443")) {
            assertTrue(lokal, Sertifikatlas.skalLases(lokal, pinA))
        }
        for (offentlig in listOf("sky.eksempel.no", "8.8.8.8", "172.32.0.1", "hjem.eksempel.no")) {
            assertFalse(offentlig, Sertifikatlas.skalLases(offentlig, pinA))
            assertFalse(offentlig, SkjoldPlassholder.erLokalAdresse(offentlig))
        }
    }
}
