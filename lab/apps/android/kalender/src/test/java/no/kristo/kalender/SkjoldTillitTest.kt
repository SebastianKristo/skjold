package no.kristo.kalender

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

/** Sertifikatlåsingen (SkjoldTillit.kt): kjennemerket, visningen, hvilke adresser som låses, og lik og ulik utsteder. */
class SkjoldTillitTest {
    private val tomt = "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"

    @Test fun kjennemerketErSha256OverDer() {
        assertEquals(tomt, kjennemerke(ByteArray(0)))
        assertEquals("sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", kjennemerke("abc".toByteArray()))
    }

    @Test fun kortFormErTjueTegnIGrupperPaFire() {
        assertEquals("E3B0 C442 98FC 1C14 9AFB", kjennemerkeKort(tomt))
        assertEquals("", kjennemerkeKort(null))
        assertEquals("", kjennemerkeKort("sha256:abc"))
    }

    @Test fun likOgUlikUtsteder() {
        val utsteder = "utsteder".toByteArray()
        val blad = "blad".toByteArray()
        assertEquals(true, utstederIKjede(listOf(blad, utsteder), kjennemerke(utsteder)).contentEquals(utsteder))
        assertEquals(null, utstederIKjede(listOf(blad, "annen".toByteArray()), kjennemerke(utsteder)))
        assertEquals(null, utstederIKjede(emptyList(), kjennemerke(utsteder)))
    }

    @Test fun bareLokaleAdresserLaases() {
        for (vert in listOf("192.168.1.20", "10.0.0.5", "172.16.0.1", "172.31.255.254", "skjold.local", "SKJOLD.local"))
            assertEquals(vert, true, skalLaases(vert, tomt))
        for (vert in listOf("sky.eksempel.no", "172.32.0.1", "8.8.8.8", "192.169.1.1", "nas.local", "256.1.1.1", "", "10.0.0"))
            assertEquals(vert, false, skalLaases(vert, tomt))
    }

    @Test fun utenKjennemerkeIngenLaas() {
        assertEquals(false, skalLaases("192.168.1.20", null))
        assertEquals(false, skalLaases("192.168.1.20", "sha256:kort"))
        assertEquals(null, tillit(JSONObject("{\"trust\":null}")))
        assertEquals(null, tillit(JSONObject("{}")))
        assertEquals(null, tillit(JSONObject("{\"trust\":{\"pin\":\"feil\"}}")))
        assertEquals(tomt, tillit(JSONObject("{\"trust\":{\"pin\":\"$tomt\",\"short\":\"E3B0\"}}")))
    }

    private fun sert(navn: String): java.security.cert.X509Certificate =
        javaClass.getResourceAsStream("/tillit/$navn.pem")!!.use {
            java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(it) as java.security.cert.X509Certificate
        }

    private fun avvist(blokk: () -> Unit): Boolean = try { blokk(); false } catch (e: java.security.cert.CertificateException) { true }

    /** Ekte testsertifikater (bare offentlige deler ligger i repoet): en kjede låses til utstederen, ikke til serversertifikatet. */
    @Test fun kjedenGodtasBareUnderLaastUtsteder() {
        val ca = sert("ca"); val annen = sert("annen"); val blad = sert("blad"); val falsk = sert("falsk")
        val pin = kjennemerke(ca.encoded)
        kontrollerKjede(arrayOf(blad, ca), "RSA", pin)
        // Annen utsteder, også når den riktige utstederen legges ved en kjede den ikke har signert.
        assertEquals(true, avvist { kontrollerKjede(arrayOf(falsk, annen), "RSA", pin) })
        assertEquals(true, avvist { kontrollerKjede(arrayOf(falsk, ca), "RSA", pin) })
        // Utstederen mangler i kjeden.
        assertEquals(true, avvist { kontrollerKjede(arrayOf(blad), "RSA", pin) })
        assertEquals(true, avvist { kontrollerKjede(arrayOf(blad, ca), "RSA", kjennemerke(annen.encoded)) })
    }
}
