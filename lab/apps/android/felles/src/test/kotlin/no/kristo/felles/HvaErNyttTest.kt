package no.kristo.felles

import no.kristo.felles.nyheter.HvaErNytt
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** «Hva er nytt»: den innebygde lista er lik shared/hva-er-nytt.json, og reglene for ny installasjon og «sett» stemmer. */
class HvaErNyttTest {
    private val kilde: String get() = Repo.fil("shared/hva-er-nytt.json").readText()

    @Test fun innebygdKopiErLikKilden() {
        val tekst = HvaErNytt.innebygdTekst()
        assertNotNull("hva-er-nytt.json er ikke bygd inn i :felles (processResources)", tekst)
        assertEquals(kilde, tekst)
    }

    @Test fun hverAppHarNyheter() {
        for (app in listOf("skjoldlab", "kalender")) {
            val l = HvaErNytt.liste(app, kilde)
            assertTrue("$app har ingen nyheter på Android", l.size >= 2)
            assertEquals(l.size, l.map { it.id }.toSet().size)
            assertTrue(l.all { it.tittel.isNotBlank() && it.tekst.isNotBlank() })
        }
    }

    @Test fun nyInstallasjonHarSettAlt() {
        val l = HvaErNytt.liste("skjoldlab", kilde)
        val lagret = HvaErNytt.start(null, innlogget = false, liste = l)
        assertEquals(l.map { it.id }.toSet(), lagret)
        assertTrue(HvaErNytt.usette(l, lagret).isEmpty())
    }

    @Test fun oppdatertAppViserDetNye() {
        val l = HvaErNytt.liste("skjoldlab", kilde)
        val lagret = HvaErNytt.start(null, innlogget = true, liste = l)
        assertEquals(emptySet<String>(), lagret)
        assertEquals(l, HvaErNytt.usette(l, lagret))
        // Etterpå er alt sett, og start endrer ingenting.
        val sett = lagret!! + l.map { it.id }
        assertTrue(HvaErNytt.usette(l, sett).isEmpty())
        assertNull(HvaErNytt.start(sett, innlogget = true, liste = l))
    }

    @Test fun utenLagretValgVisesIngenting() {
        assertTrue(HvaErNytt.usette(HvaErNytt.liste("kalender", kilde), null).isEmpty())
    }

    @Test fun tolkingTalerRot() {
        assertTrue(HvaErNytt.tolk("ikke json").isEmpty())
        assertEquals(1, HvaErNytt.tolk("""{"nyheter":[{"id":"a","tittel":"A"},{"tittel":"uten id"}]}""").size)
    }
}
