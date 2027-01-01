package no.kristo.kalender

import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

/** Google Kalender gjennom Skjold OS (SkjoldGoogle.kt), mot en etterligning av POST /api/app-gcal. Aldri mot Google. */
class SkjoldGoogleTest {
    private val noekkel = "skm_" + "a1".repeat(32)
    private fun okt(server: String = "https://sky.eksempel.no:18585", via: String = "skjold-os", token: String = noekkel) = KalSession(server, token, "1", "Test", via)

    /** Svarer som Skjold OS, med de samme reglene for feltene. */
    private class Etterligning {
        val kalendere = mutableListOf(
            JSONObject().put("id", "ferie@group.eksempel").put("name", "Ferie").put("color", "#33b679").put("write", false).put("primary", false),
            JSONObject().put("id", "meg@eksempel.no").put("name", "Meg").put("color", "#4285f4").put("write", true).put("primary", true),
        )
        val avtaler = HashMap<String, MutableList<JSONObject>>()
        val spurt = ArrayList<JSONObject>()
        var feil: KalApiException? = null
        var feilFor: String? = null
        private var nr = 0
        private val id = Regex("[A-Za-z0-9_.@#-]{1,200}")
        private val dag = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val naar = Regex("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2})?(Z|[+-]\\d{2}:\\d{2})")

        fun legg(kal: String, id: String, start: String, slutt: String, tittel: String = "Avtale", sted: String = "", notat: String = "", gjentas: Boolean = false) {
            avtaler.getOrPut(kal) { ArrayList() } += JSONObject().put("id", id).put("title", tittel).put("place", sted).put("note", notat)
                .put("allDay", start.length == 10).put("start", start).put("end", slutt).put("updated", "v1").put("cancelled", false).put("repeats", gjentas)
        }

        private fun nei(t: String): Nothing = throw KalApiException(t, 400)
        private fun felt(e: JSONObject): JSONObject {
            if (e.optString("title").isBlank()) nei("Avtalen mangler tittel")
            val r = if (e.getBoolean("allDay")) dag else naar
            if (!r.matches(e.getString("start")) || !r.matches(e.getString("end"))) nei("Ugyldig start eller slutt")
            return JSONObject(e.toString())
        }

        suspend fun svar(o: JSONObject): String {
            spurt += o
            feil?.let { throw it }
            val kal = o.optString("calendar")
            if (o.has("calendar") && !id.matches(kal)) nei("Ugyldig navn på kalender eller avtale")
            if (feilFor == kal && kal.isNotEmpty()) nei("Google svarte med en feil (500)")
            val l = avtaler.getOrPut(kal) { ArrayList() }
            return when (o.getString("op")) {
                "calendars" -> JSONObject().put("calendars", JSONArray(kalendere))
                "events" -> { require(dag.matches(o.getString("from")) && dag.matches(o.getString("to"))); JSONObject().put("events", JSONArray(l)) }
                "create" -> JSONObject().put("event", felt(o.getJSONObject("event")).put("id", "ny${++nr}").put("updated", "v1").put("cancelled", false).put("repeats", false).also { l += it })
                "update" -> {
                    val i = l.indexOfFirst { it.getString("id") == o.getString("id") }
                    if (i < 0) nei("Fant ikke avtalen eller kalenderen hos Google")
                    l[i] = felt(o.getJSONObject("event")).put("id", o.getString("id")).put("updated", "v2").put("cancelled", false).put("repeats", l[i].getBoolean("repeats"))
                    JSONObject().put("event", l[i])
                }
                "delete" -> { l.removeAll { it.getString("id") == o.getString("id") }; JSONObject() }
                else -> nei("Ukjent valg")
            }.toString()
        }
    }

    private val g = Etterligning()
    private val k = SkjoldGoogleKlient { g.svar(it) }
    private val fra = LocalDate.of(2026, 1, 1)
    private val til = LocalDate.of(2026, 12, 31)
    private fun meg() = runBlocking { k.kalendere() }.first()
    private fun hent() = runBlocking { SkjoldGoogle.hent(k, fra, til, emptySet()) }
    private fun data() = SkjoldGoogle.flett(KData(events = listOf(KEv("l1", "Lokal", "p", fra, 600, 660))), hent())
    private fun en(id: String) = data().events.first { it.id.endsWith("|$id") }

    @Test fun tilgangenGaarBareTilVertenTelefonenErParetMed() {
        val d = "https://sky.eksempel.no"
        assertEquals(d, SkjoldGoogle.adresse(d, okt()))
        assertEquals("$d:8443", SkjoldGoogle.adresse("$d:8443", okt()))
        assertNull("annen vert", SkjoldGoogle.adresse("https://annen.eksempel.no", okt()))
        assertNull("uten https", SkjoldGoogle.adresse(d, okt(server = "http://sky.eksempel.no:18585")))
        assertNull("annen innlogging", SkjoldGoogle.adresse(d, okt(via = "login")))
        assertNull("annet token", SkjoldGoogle.adresse(d, okt(token = "abc")))
        assertNull("ingen server", SkjoldGoogle.adresse("", okt()))
        // Tjenesten kan ha en annen vert enn Skjold OS. Da gjelder adressen økten ble paret med, ikke domenet i feltet.
        val ny = okt(server = "https://kalender.eksempel.no").copy(os = d)
        assertEquals(d, SkjoldGoogle.adresse("https://eksempel.no", ny))
        assertEquals(d, SkjoldGoogle.adresse("https://annen.eksempel.no", ny))
        assertNull(SkjoldGoogle.adresse(d, ny.copy(via = "login")))
        assertNull(SkjoldGoogle.adresse(d, ny.copy(os = "http://sky.eksempel.no")))
    }

    @Test fun kalenderneFaarGooglesFargerOgHovedkalenderenForst() {
        val l = runBlocking { k.kalendere() }
        assertEquals(listOf("Meg", "Ferie"), l.map { it.n })
        assertEquals(0xFF4285F4, l[0].c)
        assertEquals(listOf(true, false), l.map { it.writable })
        assertFalse(l[0].removable)
        assertFalse(Kal39.canRemove(l[0]))
        // De slås ikke sammen med de fire, heller ikke når bufferen leses inn igjen.
        val alle = Kal39.normalize(KCALS + l, null)
        assertEquals(l.map { it.id }, alle.filter(SkjoldGoogle::er).map { it.id })
        assertEquals(l[0].id, Kal46Prefs.pick(alle, ""))
        assertEquals("p", Kal46Prefs.pick(alle, "p"))
    }

    @Test fun tiderVisesINorskTidSommerOgVinter() {
        g.legg("meg@eksempel.no", "s", "2026-07-01T10:00:00Z", "2026-07-01T11:30:00Z")
        g.legg("meg@eksempel.no", "v", "2026-01-15T10:00:00Z", "2026-01-15T11:00:00Z")
        g.legg("meg@eksempel.no", "ny", "2026-03-01T18:00:00-05:00", "2026-03-01T18:30:00-05:00")
        assertEquals(listOf(720, 810), en("s").let { listOf(it.s, it.e) })
        assertEquals(660, en("v").s)
        assertEquals(LocalDate.of(2026, 3, 2) to 0, en("ny").let { it.d to it.s })
    }

    @Test fun heldagOverFlereDagerFramOgTilbake() {
        g.legg("meg@eksempel.no", "f", "2026-07-06", "2026-07-11", "Hytta")
        val e = en("f")
        assertTrue(e.all); assertEquals(5, e.days)
        val b = SkjoldGoogle.kropp(e.copy(d = e.d.plusDays(1)))
        assertEquals("2026-07-07|2026-07-12|true", listOf(b["start"], b["end"], b["allDay"]).joinToString("|"))
    }

    @Test fun uendretTidSendesSlikGoogleGaDen() {
        g.legg("meg@eksempel.no", "natt", "2026-05-01T22:00:00+02:00", "2026-05-02T02:00:00+02:00")
        g.legg("meg@eksempel.no", "kort", "2026-05-03T09:00:00+02:00", "2026-05-03T09:05:00+02:00")
        val n = en("natt")
        assertEquals(1439, n.e)
        SkjoldGoogle.kropp(n.copy(t = "Nytt navn")).let { assertEquals("2026-05-02T02:00:00+02:00", it["end"]) }
        // Flyttet to timer fram: varer fortsatt fire timer.
        SkjoldGoogle.kropp(n.copy(s = 1200, e = 1200 + 119)).let { assertEquals("2026-05-01T20:00:00+02:00/2026-05-02T00:00:00+02:00", "${it["start"]}/${it["end"]}") }
        // Ny slutt valgt av brukeren gjelder.
        SkjoldGoogle.kropp(n.copy(e = 1380)).let { assertEquals("2026-05-01T23:00:00+02:00", it["end"]) }
        SkjoldGoogle.kropp(en("kort").copy(e = 555)).let { assertEquals("2026-05-03T09:05:00+02:00", it["end"]) }
    }

    @Test fun nyEndreOgSlett() = runBlocking {
        val c = meg()
        val e = k.ny(c, KEv("u1", " Tannlege ", c.id, LocalDate.of(2026, 1, 20), 870, 930, loc = "Storgata 1", note = "Husk kort"))
        assertEquals("Tannlege", e.t); assertEquals(c.id, e.cal); assertEquals(870 to 930, e.s to e.e); assertFalse(e.pending)
        assertEquals("2026-01-20T14:30:00+01:00", g.spurt.last().getJSONObject("event")["start"])
        assertEquals(e.id, k.finnLik(c, KEv("u1", "Tannlege", c.id, e.d, 870, 930, loc = "Storgata 1"))?.id)
        val m = k.lagre(c, e.copy(t = "Tannlegen", s = 900, e = 960), uansett = false)
        assertEquals(e.id, m.id); assertEquals("Husk kort", m.note); assertEquals(900, m.s)
        k.slett(m.id)
        assertEquals(0, g.avtaler["meg@eksempel.no"]!!.size)
    }

    @Test fun endretHosGoogleGirKonflikt() = runBlocking {
        g.legg("meg@eksempel.no", "a", "2026-05-01T10:00:00+02:00", "2026-05-01T11:00:00+02:00")
        val e = en("a")
        g.avtaler["meg@eksempel.no"]!![0].put("updated", "v9")
        assertEquals(409, runCatching { k.lagre(meg(), e.copy(t = "Min"), uansett = false) }.exceptionOrNull().let { (it as KalApiException).status })
        assertEquals("Avtale", g.avtaler["meg@eksempel.no"]!![0]["title"])
        assertEquals("Min", k.lagre(meg(), e.copy(t = "Min"), uansett = true).t)
    }

    @Test fun lesekalenderGjentakelseOgKuttedeFelter() = runBlocking {
        g.legg("ferie@group.eksempel", "x", "2026-05-01", "2026-05-02")
        g.legg("meg@eksempel.no", "r", "2026-05-01T10:00:00Z", "2026-05-01T11:00:00Z", gjentas = true)
        g.legg("meg@eksempel.no", "lang", "2026-05-01T10:00:00Z", "2026-05-01T11:00:00Z", notat = "x".repeat(4000))
        assertFalse(en("x").editable)
        // Bare denne avtalen kan endres, så valget «alle» skal ikke komme.
        assertTrue(en("r").editable); assertTrue(en("r").g!!.repeats); assertNull(en("r").x44)
        assertFalse("kuttet notat må ikke skrives tilbake", en("lang").editable)
        val kal = data().cals
        assertFalse("bare lesing", SkjoldGoogle.kanSlettes(en("x"), kal))
        assertTrue(SkjoldGoogle.kanSlettes(en("r"), kal))
        assertTrue("kan slettes selv om den ikke kan redigeres", SkjoldGoogle.kanSlettes(en("lang"), kal))
        k.slett(en("lang").id)
        assertEquals(1, g.avtaler["meg@eksempel.no"]!!.size)
        assertEquals(400, runCatching { SkjoldGoogle.kontroller(SkjoldGoogle.kropp(KEv("u", "T", "gkal|a", fra, 1, 60, note = "€".repeat(3900)))) }.exceptionOrNull().let { (it as KalApiException).status })
    }

    @Test fun ikkeKobletTilFjernerBareGoogle() {
        val d = data().let { it.copy(events = it.events + KEv("u9", "Venter", meg().id, fra, 1, 60, pending = true)) }
        g.feil = KalApiException("Google Kalender er ikke koblet til", 400)
        val s = hent()
        assertEquals(SkjoldGoogle.Tilstand.IkkeKoblet, s.status.tilstand)
        val e = SkjoldGoogle.flett(d, s)
        assertEquals(KCALS.map { it.id }, e.cals.map { it.id })
        assertEquals(listOf("l1", "u9"), e.events.map { it.id })
    }

    @Test fun feilBeholderDetSomVarHentet() {
        g.legg("meg@eksempel.no", "a", "2026-05-01", "2026-05-02")
        g.legg("ferie@group.eksempel", "b", "2026-05-01", "2026-05-02")
        val d = data()
        assertEquals(3, d.events.size)
        g.feilFor = "ferie@group.eksempel"
        g.avtaler["meg@eksempel.no"]!!.clear()
        val s = hent()
        assertEquals(SkjoldGoogle.Tilstand.Feil, s.status.tilstand)
        assertEquals(listOf("Lokal", "Avtale"), SkjoldGoogle.flett(d, s).events.map { it.t })
        g.feil = KalApiException("Fikk ikke kontakt")
        assertEquals(d, SkjoldGoogle.flett(d, hent()))
    }

    @Test fun bufferenBeholderGooglesTider() {
        g.legg("meg@eksempel.no", "a_20260501T080000Z", "2026-05-01T10:00:00+02:00", "2026-05-01T11:00:00+02:00", gjentas = true)
        val e = en("a_20260501T080000Z")
        assertEquals(e, KEv.fromJson(JSONObject(e.toJson().toString())))
        assertEquals("meg@eksempel.no" to "a_20260501T080000Z", SkjoldGoogle.del(e.id))
        assertNull(SkjoldGoogle.del("l1"))
    }

    @Test fun rutenStaarIPlassholderen() = assertEquals("/api/app-gcal", SkjoldPlassholder.GOOGLE)
}
