package no.kristo.skjold.butikk.kjerne

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

/** Hovedadressen først, reserven når den svikter, og feil bare når begge svikter. */
class KatalogkildeTest {
    private val sha = "a".repeat(64)
    private val sertifikat = "b".repeat(64)
    private val gammelSha = "c".repeat(64)

    /** En oppføring slik den nye katalogen har den: APK i skjold-os-apper, tidligere bygg i arkivet i skjold. */
    private val hoved = """{"format":1,"apper":[{"id":"drive","navn":"Skjold Drive","pakke":"no.kristo.skjold.drive",
        "apk":"https://github.com/SebastianKristo/skjold-os-apper/releases/download/torget/SkjoldDrive.apk",
        "versjonskode":200,"versjon":"1.0.200","storrelse":10,"sha256":"$sha","sertifikat":"$sertifikat",
        "historikk":[{"versjonskode":100,"versjon":"1.0.100","storrelse":9,"sha256":"$gammelSha","sertifikat":"$sertifikat","oppdatert":"2026-12-01",
        "apk":"https://github.com/SebastianKristo/skjold/releases/download/torget-arkiv-2026-12/drive-100-$gammelSha.apk"}]}]}"""
    private val reserve = """{"format":1,"apper":[{"id":"kalender","navn":"Skjold Kalender","pakke":"no.kristo.kalender"}]}"""

    private val spurt = mutableListOf<String>()
    private fun hent(hovedsvar: () -> String, reservesvar: () -> String) = runBlocking {
        Katalogkilde.hent { adresse ->
            spurt += adresse
            if (adresse == Katalogkilde.HOVED) hovedsvar() else reservesvar()
        }
    }

    @Test fun `hovedadressen brukes alene naar den virker`() {
        val svar = hent({ hoved }, { error("skal ikke kalles") })
        assertEquals("drive", svar.katalog.apper.single().id)
        assertEquals(hoved, svar.tekst)
        assertEquals(listOf(Katalogkilde.HOVED), spurt)
    }

    @Test fun `reserven brukes ved HTTP-feil og nettfeil`() {
        for (feil in listOf(IllegalStateException("GitHub svarte 503."), IOException("nett"), java.net.SocketTimeoutException())) {
            spurt.clear()
            val svar = hent({ throw feil }, { reserve })
            assertEquals("kalender", svar.katalog.apper.single().id)
            assertEquals(reserve, svar.tekst)
            assertEquals(listOf(Katalogkilde.HOVED, Katalogkilde.RESERVE), spurt)
        }
    }

    @Test fun `reserven brukes ved ugyldig eller tom katalog`() {
        for (ugyldig in listOf("", "<html>", "{}", """{"format":0,"apper":[]}""", """{"format":1,"apper":[]}""")) {
            assertEquals(ugyldig, "kalender", hent({ ugyldig }, { reserve }).katalog.apper.single().id)
        }
    }

    @Test fun `feilen vises bare naar begge svikter`() {
        val forste = IOException("hoved")
        val andre = IOException("reserve")
        val feil = assertThrows(IOException::class.java) { hent({ throw forste }, { throw andre }) }
        assertEquals("reserve", feil.message)
        assertSame(forste, feil.suppressed.single())
        assertThrows(IllegalStateException::class.java) { hent({ "{}" }, { "{}" }) }
        // Samme feil fra begge skal ikke gi en ny feil.
        assertSame(forste, assertThrows(IOException::class.java) { hent({ throw forste }, { throw forste }) })
    }

    @Test fun `avbrudd utloser ikke reserven`() {
        assertThrows(CancellationException::class.java) { hent({ throw CancellationException("avbrutt") }, { reserve }) }
        assertEquals(listOf(Katalogkilde.HOVED), spurt)
    }

    @Test fun `app fra skjold-os-apper kan installeres og beholder historikken`() {
        val app = hent({ hoved }, { reserve }).katalog.apper.single()
        assertTrue(app.kanInstalleres)
        val tidligere = app.tidligere().single()
        assertEquals(100L, tidligere.versjonskode)
        assertTrue(tidligere.kanInstalleres)
        assertTrue(Status.kanAutooppdatere(app, Installert(100, "1.0.100", setOf(sertifikat))))
        // En annen nøkkel stopper fortsatt oppdateringen.
        assertTrue(!Status.kanAutooppdatere(app, Installert(100, "1.0.100", setOf("d".repeat(64)))))
    }

    @Test fun `begge adressene er https og ulike`() {
        assertTrue(Katalogkilde.HOVED.startsWith("https://github.com/SebastianKristo/skjold-os-apper/"))
        assertTrue(Katalogkilde.RESERVE.startsWith("https://github.com/SebastianKristo/skjold/"))
    }
}
