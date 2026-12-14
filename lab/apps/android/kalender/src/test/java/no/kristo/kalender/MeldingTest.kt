package no.kristo.kalender

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * shared/testvektorer/innlimte-meldinger.json mot den lokale regelen for innlimte meldinger (Melding.kt), den samme fasiten
 * som serveren (test/kalender-innlimt-melding.test.js) og iOS (InnlimtMeldingTests.swift). Datoen sjekkes ikke her: appen
 * bruker sin egen dato-tolker (parseQuick, datoer.json).
 */
class MeldingTest {
    private val rot: File = generateSequence(File("").absoluteFile) { it.parentFile }
        .firstOrNull { File(it, "shared/testvektorer/innlimte-meldinger.json").isFile } ?: error("Fant ikke shared/testvektorer")

    @Test fun vektorene() {
        val a = JSONObject(File(rot, "shared/testvektorer/innlimte-meldinger.json").readText()).getJSONArray("vektorer")
        assertTrue(a.length() >= 5)
        for (i in 0 until a.length()) {
            val v = a.getJSONObject(i)
            val id = v.getString("id")
            val tekst = v.getString("tekst")
            val f = v.getJSONObject("forventet")
            val melding = f.getBoolean("melding")
            assertEquals("$id: melding", melding, Melding.erMelding(tekst))
            if (!melding) continue
            val m = Melding.tolk(tekst)
            assertEquals("$id: tittel", f.getString("title"), m.title)
            assertEquals("$id: adresse", if (f.isNull("address")) null else f.getString("address"), m.address)
            assertEquals("$id: klokkeslett", if (f.isNull("start")) null else f.getString("start"), m.start?.let(Melding::hm))
            assertEquals("$id: telefon", if (f.isNull("phone")) null else f.getString("phone"), m.phone)
            val has = f.optJSONArray("noteHas")
            if (has != null) for (k in 0 until has.length()) assertTrue("$id: notatet har «${has.getString(k)}»", m.note.contains(has.getString(k)))
            assertTrue("$id: hele meldingen i notatet", m.note.contains(tekst))
        }
    }
}
