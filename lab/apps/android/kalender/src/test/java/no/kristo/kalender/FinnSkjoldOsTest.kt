package no.kristo.kalender

import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Hvordan appen finner Skjold OS og Kalender-tjenesten fra domenet (OS-027). Samme tilfeller som KalSkjoldOsTests.swift. */
class FinnSkjoldOsTest {
    private val pin = "sha256:" + "ab".repeat(32)
    private val tillit = """{"pin":"$pin","short":"ABAB ABAB ABAB ABAB ABAB","issuer":"/skjold-ca.crt"}"""
    private val rot = "https://eksempel.no"
    private val sky = "https://sky.eksempel.no"

    @Test fun proverAdressenSlikDenErSkrevetSaSky() {
        assertEquals(listOf(rot, sky), SkjoldPlassholder.osKandidater(rot))
        for (hel in listOf("sky.eksempel.no", "192.168.1.20", "8.8.8.8", "192.168.1.20:8443", "eksempel.no:8443", "skjold.local", "nas"))
            assertEquals(listOf("https://$hel"), SkjoldPlassholder.osKandidater("https://$hel"))
    }

    @Test fun bareSvaretFraSkjoldOsGodtas() {
        assertTrue(SkjoldPlassholder.erTillit(tillit))
        assertTrue(SkjoldPlassholder.erTillit("null\n"))
        for (feil in listOf("", "{}", "[]", "\"null\"", "<html>null</html>", """{"pin":"$pin"}""",
            """{"pin":"abc","short":"A","issuer":"/skjold-ca.crt"}""", """{"pin":"$pin","short":null,"issuer":null}"""))
            assertFalse(feil, SkjoldPlassholder.erTillit(feil))
    }

    /** Adressen som ble funnet, og adressene som ble spurt. Uten svar er det en nettfeil. */
    private fun finn(domene: String, svar: Map<String, String>): Pair<String?, List<String>> = runBlocking {
        val spurt = mutableListOf<String>()
        finnSkjoldOs(domene) { spurt += it; svar[it] ?: throw KalApiException("Ingen svar") } to spurt
    }

    @Test fun domenetSvarerSelv() = assertEquals(rot to listOf(rot), finn(rot, mapOf(rot to tillit, sky to tillit)))

    @Test fun bareSkySvarer() {
        assertEquals(sky to listOf(rot, sky), finn(rot, mapOf(sky to tillit)))
        // En vanlig nettside eller annen JSON på domenet er ikke Skjold OS.
        for (annet in listOf("<html></html>", "{}", "{\"ok\":true}")) assertEquals(sky to listOf(rot, sky), finn(rot, mapOf(rot to annet, sky to "null")))
    }

    @Test fun ingenSvarer() {
        assertEquals(null to listOf(rot, sky), finn(rot, emptyMap()))
        assertEquals(null to listOf(rot, sky), finn(rot, mapOf(rot to "{", sky to "{}")))
    }

    @Test fun ipOgLokaltNavnProvesBareSomDeErSkrevet() {
        for (hel in listOf("https://192.168.1.20:8443", "https://192.168.1.20", "https://skjold.local")) {
            assertEquals(hel to listOf(hel), finn(hel, mapOf(hel to tillit)))
            assertEquals(null to listOf(hel), finn(hel, emptyMap()))
        }
    }

    @Test fun tjenestenKommerFraSvaretPaaParingen() {
        val l = "https://192.168.1.20:18585"
        val u = "https://kalender.eksempel.no"
        fun adresser(lokal: Any?, ute: Any?) = JSONObject().put("local", lokal ?: JSONObject.NULL).put("external", ute ?: JSONObject.NULL)
        assertEquals(listOf(u, l), SkjoldPlassholder.tjenester(sky, adresser("$l/", "$u/")))
        assertEquals(listOf(l, u), SkjoldPlassholder.tjenester("https://192.168.1.20:8443", adresser(l, u)))
        assertEquals(listOf(l), SkjoldPlassholder.tjenester(sky, adresser(l, "")))
        for (ingen in listOf(adresser("", ""), adresser(null, null), adresser("http://192.168.1.20:18585", "https://a:b@eksempel.no")))
            assertEquals(emptyList<String>(), SkjoldPlassholder.tjenester(sky, ingen))
        // Eldre servere sier ingenting om adressene.
        assertEquals(listOf("https://192.168.1.20:18585"), SkjoldPlassholder.tjenester("https://192.168.1.20:8443", null))
        assertEquals(listOf("https://sky.eksempel.no:18585"), SkjoldPlassholder.tjenester(sky, null))
    }

    private fun tjeneste(vararg svar: Any): Any = runBlocking {
        val spurt = ArrayDeque(svar.toList())
        try {
            finnTjeneste(svar.indices.map { "https://t$it" }) { when (val s = spurt.removeFirst()) { is KalApiException -> throw s; else -> s as String } }
        } catch (e: TjenesteFeil) { e.feil }
    }

    @Test fun forsteTjenesteSomKjennerTilgangenBrukes() {
        val ok = """{"app":"kalender","id":"7"}"""
        assertEquals("https://t0" to "7", tjeneste(ok, ok))
        assertEquals("https://t1" to "7", tjeneste(KalApiException("Ingen svar"), ok))
        assertEquals("https://t1" to "7", tjeneste(KalApiException("Feil utsteder", utsteder = true), ok))
        assertEquals("https://t1" to "7", tjeneste("{}", ok))
        assertEquals(InnloggingFeil.IngenKontakt, tjeneste(KalApiException("Ingen svar")))
        assertEquals(InnloggingFeil.IngenKontakt, tjeneste())
        assertEquals(InnloggingFeil.UtstederStemmerIkke, tjeneste(KalApiException("Feil utsteder", utsteder = true)))
        // Et nei til tilgangen stopper letingen.
        assertEquals(InnloggingFeil.IngenTilgang, tjeneste(KalApiException("Nei", 401), ok))
        assertEquals(InnloggingFeil.IngenTilgang, tjeneste("""{"app":"drive","id":"7"}""", ok))
    }

    @Test fun nyParingBeholderKalenderenTilSammeKonto() {
        val s = KalSession("https://kalender.eksempel.no", "t", "7", "Test", "skjold-os", null, sky)
        assertEquals("7@sky.eksempel.no", s.acct)
        assertTrue(sammeSkjoldKonto("7@sky.eksempel.no:18585", s))
        assertTrue(sammeSkjoldKonto("7@kalender.eksempel.no", s))
        for (annen in listOf("8@sky.eksempel.no", "7@annen.eksempel.no", "sky.eksempel.no")) assertFalse(annen, sammeSkjoldKonto(annen, s))
        assertFalse(sammeSkjoldKonto("7@sky.eksempel.no", s.copy(via = "login")))
        assertFalse(sammeSkjoldKonto("7@sky.eksempel.no", s.copy(os = null)))
    }

    /** Regel 2: ingen gjettet «os.»- eller «hjem.»-adresse i Kalender. */
    @Test fun ingenGjettedeUnderdomener() {
        assertEquals("", Kal41.DEFAULT_BASE)
        val treff = java.io.File("src/main/java").walkTopDown().filter { it.isFile && it.extension == "kt" }
            .filter { f -> f.readText().let { t -> Regex("//(os|hjem)\\.|\"(os|hjem)\\.").containsMatchIn(t) || "Installasjon.server" in t || "Installasjon.adresse" in t } }.map { it.name }.toList()
        assertEquals(emptyList<String>(), treff)
    }
}
