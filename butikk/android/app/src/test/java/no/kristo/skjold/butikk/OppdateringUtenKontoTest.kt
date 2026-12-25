package no.kristo.skjold.butikk

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Torget oppdaterer seg selv og de andre appene. Katalogen, nedlastingen, installasjonen og bakgrunnssjekken skal
 * aldri være avhengig av kontoen eller sertifikatlåsen, og låsen skal aldri settes for hele appen.
 */
class OppdateringUtenKontoTest {
    private val rot = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "app/src/main/java").isDirectory }.let { File(it, "app/src/main/java/no/kristo/skjold/butikk") }
    private fun kt(mappe: File) = mappe.walkTopDown().filter { it.extension == "kt" }.toList()

    @Test fun `katalog og installasjon bruker ikke konto eller laas`() {
        val filer = listOf("data", "installasjon", "varsel").flatMap { kt(File(rot, it)) }
        assertTrue(filer.map { it.name }.containsAll(listOf("Butikk.kt", "Installerer.kt", "SjekkArbeider.kt")))
        val forbudt = Regex("""butikk\.konto|innlogging|Skjoldnett|Kjennemerke|sslSocketFactory|SSLContext""", RegexOption.IGNORE_CASE)
        assertEquals(emptyList<String>(), filer.filter { forbudt.containsMatchIn(it.readText()) }.map { it.name })
    }

    @Test fun `laasen settes aldri for hele appen`() {
        val global = Regex("setDefault(SSLSocketFactory|HostnameVerifier)|SSLContext\\.setDefault")
        assertEquals(emptyList<String>(), kt(rot).filter { global.containsMatchIn(it.readText()) }.map { it.name })
    }

    @Test fun `innloggingen lages ikke naar appen starter`() {
        val app = File(rot, "TorgetApp.kt").readText()
        assertTrue("val innlogging: Innlogging by lazy" in app)
        assertTrue("nnlogging" !in app.substringAfter("override fun onCreate"))
    }
}
