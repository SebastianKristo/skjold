package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * INNLOGGING.md punkt 11: adresseregler, porter, Skjold-ruter og tjenestenavn står bare i Plassholder.kt. Da kan en
 * endring fra servertråden gjøres i den ene filen uten å røre resten av laget eller skjermene.
 */
class PlassholderTest {
    private val rot = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "kjerne/src/main").isDirectory }
    private val plassholder = File(rot, "kjerne/src/main/kotlin/no/kristo/skjold/butikk/kjerne/Plassholder.kt")
    private val kilder = listOf(File(rot, "kjerne/src/main"), File(rot, "app/src/main/java")).flatMap { mappe ->
        mappe.walkTopDown().filter { it.isFile && it.extension == "kt" && it != plassholder }.toList()
    }

    /** Filene som hører til innloggingen. Katalogen henter fra GitHub og har egne adresser som ikke gjelder Skjold. */
    private val innlogging = kilder.filter { fil ->
        fil.name in setOf("Innlogging.kt", "Paring.kt", "Kjennemerke.kt") || "/konto/" in fil.invariantSeparatorsPath || "/ui/studio/" in fil.invariantSeparatorsPath
    }

    private fun treff(filer: List<File>, monster: Regex) =
        filer.flatMap { fil -> fil.readLines().mapIndexedNotNull { nr, linje -> if (monster.containsMatchIn(linje)) "${fil.name}:${nr + 1}" else null } }

    @Test fun `plassholderfilen er merket og funnet`() {
        assertTrue(plassholder.isFile)
        assertTrue("PLASSHOLDER" in plassholder.readText())
        assertTrue(kilder.size > 10)
        assertEquals(setOf("Innlogging.kt", "Paring.kt"), innlogging.map { it.name }.toSet() intersect setOf("Innlogging.kt", "Paring.kt"))
        assertTrue(innlogging.any { it.name == "Inngang.kt" } && innlogging.any { it.name == "Skjoldkonto.kt" })
    }

    @Test fun `ingen annen fil har Skjold-ruter eller regelen med hjem foran`() {
        assertEquals(emptyList<String>(), treff(kilder, Regex("/api/|/session/|/mobil/|hjem\\.|\\.crt|\\.local|192\\.168")))
    }

    @Test fun `ingen annen innloggingsfil har adresser eller porter`() {
        assertEquals(emptyList<String>(), treff(innlogging, Regex("https?://|:[0-9]{2,5}\\b|\\b(443|8443|8080)\\b")))
    }

    @Test fun `ingen annen fil har tjenestenavnet`() {
        assertEquals(emptyList<String>(), treff(innlogging, Regex("\"torget\"")))
    }

    @Test fun `tomme plassholdere vises som mangler`() {
        assertNull(Plassholder.F2_PASSNOKKEL)
        assertNull(Plassholder.F3_QR)
        assertNull(Plassholder.F4_PASSORD)
        assertNull(Plassholder.tjeneste("sky.example.org"))
        assertNull(Plassholder.TJENESTEPORT)
        for (f in listOf(Innlogging.Funksjon.F2, Innlogging.Funksjon.F3, Innlogging.Funksjon.F4)) {
            assertEquals(Innlogging.Sted.MANGLER, Innlogging.KART.getValue(f).sted)
        }
    }

    @Test fun `adressene regnes ut fra domenet slik Torget gjor i dag`() {
        assertEquals("https://sky.example.org", Plassholder.skjoldOs("sky.example.org"))
        assertEquals("https://sky.example.org", Plassholder.skjoldCloud("sky.example.org"))
        assertEquals("/session/torget", Plassholder.F9_LOGG_UT)
        assertEquals("torget", Plassholder.TJENESTENAVN)
    }
}
