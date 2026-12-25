package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

/** Sertifikatlåsing på lokal adresse. Bytene under er eksempler til testen, ikke ekte sertifikater. */
class KjennemerkeTest {
    private val der = "abc".toByteArray()
    private val merke = "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"

    @Test fun `kjennemerket er SHA-256 over DER`() {
        assertEquals(merke, Kjennemerke.fra(der))
        assertTrue(Kjennemerke.gyldig(merke))
        assertFalse(Kjennemerke.gyldig("sha256:abc"))
        assertFalse(Kjennemerke.gyldig(null))
    }

    @Test fun `utstederfilen leses som DER og som PEM`() {
        assertEquals(merke, Kjennemerke.fraFil(der))
        val pem = "-----BEGIN CERTIFICATE-----\n" + Base64.getEncoder().encodeToString(der) + "\n-----END CERTIFICATE-----\n"
        assertEquals(merke, Kjennemerke.fraFil(pem.toByteArray()))
        assertNull(Kjennemerke.fraFil(ByteArray(0)))
    }

    @Test fun `de forste tjue tegnene vises i grupper paa fire`() {
        assertEquals("BA78 16BF 8F01 CFEA 4141", Kjennemerke.kort(merke))
    }

    @Test fun `lik utsteder stemmer og ulik stemmer ikke`() {
        val blad = "blad".toByteArray()
        assertTrue(Kjennemerke.stemmer(merke, listOf(blad, der)))
        assertFalse(Kjennemerke.stemmer(merke, listOf(blad, "annen".toByteArray())))
        assertFalse(Kjennemerke.stemmer(merke, emptyList()))
        assertFalse(Kjennemerke.stemmer("sha256:abc", listOf(der)))
    }

    @Test fun `trust leses og null gir ingen laas`() {
        assertEquals(merke, Kjennemerke.lesTillit("""{"ref":"x","trust":{"pin":"$merke","short":"BA78","issuer":"/skjold-ca.crt"}}"""))
        assertNull(Kjennemerke.lesTillit("""{"ref":"x","trust":null}"""))
        assertNull(Kjennemerke.lesTillit("""{"ref":"x"}"""))
        assertNull(Kjennemerke.lesTillit("""{"trust":{"pin":"sha256:kort"}}"""))
        assertNull(Kjennemerke.lesTillit("ikke json"))
    }

    @Test fun `bare lokale adresser laases`() {
        for (lokal in listOf("skjold.local", "skjold.local:8443", "192.168.1.20", "10.0.0.5:8443", "172.16.4.1", "172.31.255.1", "169.254.1.1", "localhost")) {
            assertTrue(lokal, Plassholder.lokal(lokal))
        }
        for (offentlig in listOf("sky.example.org", "example.org:8443", "172.32.0.1", "11.0.0.1", "192.169.1.1", "local.example.org", "minlocal")) {
            assertFalse(offentlig, Plassholder.lokal(offentlig))
        }
        assertTrue(Paring.lokal("https://skjold.local:8443"))
        assertFalse(Paring.lokal("https://sky.example.org"))
        assertEquals("https://skjold.local:8443/skjold-ca.crt", Paring.utsteder("https://skjold.local:8443"))
    }
}
