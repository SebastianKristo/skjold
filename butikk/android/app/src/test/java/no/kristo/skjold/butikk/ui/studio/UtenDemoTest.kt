package no.kristo.skjold.butikk.ui.studio

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** INNLOGGING.md punkt 9: Android har ingen inngang til demo. Brukeren kommer inn med konto eller uten. */
class UtenDemoTest {
    private val kilder = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "app/src/main/java").isDirectory }
        .let { File(it, "app/src/main") }.walkTopDown().filter { it.isFile && it.extension in setOf("kt", "xml") }.toList()

    @Test fun `ingen skjerm eller side har demo`() {
        assertTrue(kilder.size > 10)
        val demo = Regex("demo", RegexOption.IGNORE_CASE)
        val treff = kilder.filter { fil -> fil.readLines().any { linje -> demo.containsMatchIn(linje) && !linje.trim().startsWith("*") && !linje.trim().startsWith("//") } }
        assertEquals(emptyList<String>(), treff.map { it.name })
    }
}
