package no.kristo.skjold.huske

import no.kristo.skjold.huske.tolker.TListe
import no.kristo.skjold.huske.tolker.TPerson
import no.kristo.skjold.huske.tolker.TSted
import no.kristo.skjold.huske.tolker.TolkValg
import no.kristo.skjold.huske.tolker.Tolker
import no.kristo.skjold.huske.tolker.Tolking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.OffsetDateTime
import java.time.ZoneId

/**
 * Tolkeren uten nett mot den samme fasiten som serveren: lab/shared/testvektorer/huske-tolker.json
 * (test/huske-tolker.test.js kjører den mot server/gjoremal/tolker.js). Felt som ikke står i «forventet», sjekkes ikke.
 */
class TolkerTest {
    private fun repo(): File {
        System.getProperty("homelab.repo")?.let { return File(it) }
        var d: File? = File("").absoluteFile
        while (d != null && !File(d, "shared/testvektorer").isDirectory) d = d.parentFile
        return d ?: error("Fant ikke lab/shared/testvektorer")
    }

    private val fasit by lazy { JSONObject(File(repo(), "shared/testvektorer/huske-tolker.json").readText()) }

    private fun valg(v: JSONObject): TolkValg {
        val o = fasit.getJSONObject("oppsett")
        val t = OffsetDateTime.parse(v.getString("naa")).atZoneSameInstant(ZoneId.of("Europe/Oslo"))
        fun arr(n: String): List<JSONObject> = o.optJSONArray(n)?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } } ?: emptyList()
        return TolkValg(
            idag = t.toLocalDate().toString(),
            naaMin = t.hour * 60 + t.minute,
            lister = arr("lister").map { TListe(it.getString("id"), it.getString("name")) },
            personer = arr("personer").map { TPerson(it.getString("id"), it.getString("name"), it.optString("username").ifBlank { null }) },
            steder = arr("steder").map { TSted(it.getString("id"), it.getString("name"), it.optDouble("lat"), it.optDouble("lon"), it.optInt("radius", 150), it.optString("place").ifBlank { null }) },
            aktivListe = v.optString("aktivListe").ifBlank { null },
            standardListe = o.optString("standardListe").ifBlank { null },
            standardVarsel = o.optString("standardVarsel", "1h"),
        )
    }

    private fun faktisk(r: Tolking, k: String): Any? = when (k) {
        "title" -> r.title
        "due" -> r.due
        "time" -> r.time
        "rep" -> r.rep
        "early" -> r.early
        "flag" -> r.flag
        "place" -> r.place
        "list" -> r.list?.id
        "assignee" -> r.assignee?.id
        "geoPa" -> r.geo?.on
        "items" -> r.items
        "edit" -> r.edit?.let { e -> listOfNotNull(e.due?.let { "due" to it }, e.time?.let { "time" to it }, e.flag?.let { "flag" to it }).toMap() }
        else -> error("Ukjent felt i fasiten: $k")
    }

    private fun forventet(v: Any?): Any? = when (v) {
        JSONObject.NULL, null -> null
        is JSONArray -> (0 until v.length()).map { v.getString(it) }
        is JSONObject -> v.keys().asSequence().associateWith { v.get(it) }
        else -> v
    }

    @Test
    fun fasiten() {
        val vektorer = fasit.getJSONArray("vektorer")
        val feil = mutableListOf<String>()
        for (i in 0 until vektorer.length()) {
            val v = vektorer.getJSONObject(i)
            val r = Tolker.tolk(v.getString("tekst"), valg(v))
            val f = v.getJSONObject("forventet")
            for (k in f.keys()) {
                val want = forventet(f.get(k))
                val got = faktisk(r, k)
                if (want != got) feil += "${v.getString("id")} «${v.getString("tekst")}» $k: ventet $want, fikk $got ($r)"
            }
            if (!r.chips.all { it.kind.isNotBlank() && it.text.isNotBlank() }) feil += "${v.getString("id")}: tom bit"
        }
        assertTrue("Avvik fra fasiten (${feil.size}):\n" + feil.joinToString("\n"), feil.isEmpty())
    }

    @Test
    fun datotekst() {
        assertEquals("I dag", Tolker.kortDato("2026-12-13", "2026-12-13"))
        assertEquals("I morgen", Tolker.kortDato("2026-12-14", "2026-12-13"))
        assertEquals("I går", Tolker.kortDato("2026-12-12", "2026-12-13"))
        assertEquals("fre 18. des", Tolker.kortDato("2026-12-18", "2026-12-13"))
        assertEquals("man 4. jan 2027", Tolker.kortDato("2027-01-04", "2026-12-13"))
        assertEquals("I morgen, man 14. des", Tolker.langDato("2026-12-14", "2026-12-13"))
        assertEquals("", Tolker.kortDato("tull", "2026-12-13"))
    }

    @Test
    fun gjentakelseOgVarsel() {
        assertEquals("Hver fredag", Tolker.gjentasTekst("weekly", "2026-12-18"))
        assertEquals("Hver måned den 15.", Tolker.gjentasTekst("monthly", "2026-12-15"))
        assertEquals("Gjentas ikke", Tolker.gjentasTekst("none", null))
        assertEquals("5m", Tolker.narmesteVarsel(10.0))
        assertEquals("15m", Tolker.narmesteVarsel(20.0))
        assertEquals("1h", Tolker.narmesteVarsel(90.0))
        assertEquals("2d", Tolker.narmesteVarsel(3 * 1440.0))
    }

    @Test
    fun stammeOgTittel() {
        assertEquals(Tolker.stamme("Handleliste"), Tolker.stamme("handlelista"))
        assertEquals(Tolker.stamme("hytte"), Tolker.stamme("Hytta"))
        assertEquals("Tannlege", Tolker.ryddTittel("  tannlege på  "))
    }
}
