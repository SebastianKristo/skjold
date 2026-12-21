package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** En liten Skjold Cloud i minnet, med samme regler for `forrige` og 409 som kontrakten. */
class FalskSky : Transport {
    data class Lagret(val data: String, val t: Long, val enhet: String)
    val blokker = linkedMapOf<String, Lagret>()
    var klokke = 1000L
    val kall = mutableListOf<String>()

    override fun kall(metode: String, url: String, hoder: Map<String, String>, kropp: String?): Pair<Int, String> {
        val sti = url.substringAfter("://").substringAfter('/').let { "/$it" }
        kall += "$metode $sti"
        if (hoder["Authorization"] != "Bearer skn_test") return 401 to "{}"
        return when {
            metode == "GET" && sti.startsWith("/api/nettleser/data") -> 200 to buildJsonObject {
                putJsonObject("blokker") {
                    for ((navn, b) in blokker) putJsonObject(navn) { put("data", b.data); put("t", b.t); put("enhet", b.enhet) }
                }
            }.toString()
            metode == "PUT" && sti.startsWith("/api/nettleser/data/") -> {
                val navn = sti.removePrefix("/api/nettleser/data/")
                val j = Innhold.json.parseToJsonElement(kropp!!).jsonObject
                val forrige = (j["forrige"] as? JsonPrimitive)?.longOrNull
                val har = blokker[navn]
                if (har != null && (forrige == null || forrige < har.t)) return 409 to """{"t":${har.t}}"""
                klokke += 1
                blokker[navn] = Lagret((j["data"] as JsonPrimitive).contentOrNull!!, klokke, "x")
                200 to """{"ok":true,"t":$klokke}"""
            }
            else -> 404 to "{}"
        }
    }
}

class MinneLager : SynkLager {
    var bm = listOf<Bokmerke>()
    var base = listOf<Bokmerke>()
    val hist = mutableListOf<Historikkpost>()
    var faner = listOf<Pair<Fane, Boolean>>()
    var sist: String? = null
    var andre = listOf<AndreFaner>()
    override fun bokmerker() = bm
    override fun settBokmerker(liste: List<Bokmerke>) { bm = liste }
    override fun bokmerkeBase() = base
    override fun settBokmerkeBase(liste: List<Bokmerke>) { base = liste }
    override fun historikk() = hist.toList()
    override fun leggTilHistorikk(poster: List<Historikkpost>) {
        for (p in poster) { hist.removeAll { it.url == p.url }; hist += p }
    }
    override fun aapneFaner() = faner
    override fun fanerSist() = sist
    override fun settFanerSist(signatur: String) { sist = signatur }
    override fun settAndreFaner(liste: List<AndreFaner>) { andre = liste }
}

class SynkTest {
    private val nokkel = Krypto.utledNokkel("korrekt hest", "a@eksempel.no", 10)

    private fun synk(sky: FalskSky, lager: MinneLager, enhet: String) =
        Synk(Sky("https://sky.eksempel.no", "skn_test", sky), nokkel, enhet, "Enhet $enhet", lager).kjor()

    @Test
    fun to_enheter_moter_hverandre() {
        val sky = FalskSky()
        val a = MinneLager().apply {
            bm = listOf(Bokmerke(listOf("Andre"), "A", "https://a/"))
            hist += Historikkpost("https://a/", "A", 10)
            faner = listOf(Fane("A", "https://a/") to false, Fane("Hemmelig", "https://h/") to true)
        }
        val b = MinneLager().apply {
            bm = listOf(Bokmerke(listOf("Meny"), "B", "https://b/"))
            faner = listOf(Fane("B", "https://b/") to false)
        }
        synk(sky, a, "a")
        synk(sky, b, "b")
        synk(sky, a, "a")
        assertEquals(setOf("https://a/", "https://b/"), a.bm.map { it.url }.toSet())
        assertEquals(a.bm.toSet(), b.bm.toSet())
        assertEquals(listOf("https://a/"), b.hist.map { it.url })
        assertEquals(listOf("Enhet b"), a.andre.map { it.navn })
        assertEquals(listOf("https://a/"), b.andre.single().faner.map { it.url }) // den private fanen er ikke med

        // Slettet på b → slettet på a.
        b.bm = b.bm.filter { it.url != "https://a/" }
        synk(sky, b, "b")
        synk(sky, a, "a")
        assertEquals(listOf("https://b/"), a.bm.map { it.url })
    }

    @Test
    fun fanene_lastes_ikke_opp_uten_endring() {
        val sky = FalskSky()
        val a = MinneLager().apply { faner = listOf(Fane("A", "https://a/") to false) }
        synk(sky, a, "a")
        val antall = sky.kall.count { it.startsWith("PUT /api/nettleser/data/faner-a") }
        synk(sky, a, "a")
        assertEquals(antall, sky.kall.count { it.startsWith("PUT /api/nettleser/data/faner-a") })
    }

    @Test
    fun konflikt_flettes() {
        val sky = FalskSky()
        val a = MinneLager().apply { bm = listOf(Bokmerke(listOf("Andre"), "A", "https://a/")) }
        synk(sky, a, "a")
        // En annen enhet skriver mens a ikke vet om det.
        val annen = MinneLager().apply { bm = listOf(Bokmerke(listOf("Andre"), "C", "https://c/")) }
        synk(sky, annen, "c")
        a.bm = a.bm + Bokmerke(listOf("Andre"), "D", "https://d/")
        synk(sky, a, "a")
        val iSky = Innhold.bokmerkerFraJson(Krypto.dekodBlokk(sky.blokker["bokmerker"]!!.data, nokkel))
        assertEquals(setOf("https://a/", "https://c/", "https://d/"), iSky.map { it.url }.toSet())
    }

    @Test
    fun feil_frase_oppdages() {
        val sky = FalskSky()
        synk(sky, MinneLager().apply { bm = listOf(Bokmerke(listOf("Andre"), "A", "https://a/")) }, "a")
        val blokker = Sky("https://sky.eksempel.no", "skn_test", sky).data()
        Synk.sjekkNokkel(blokker, nokkel)
        assertThrows(FeilNokkel::class.java) { Synk.sjekkNokkel(blokker, Krypto.utledNokkel("feil", "a@eksempel.no", 10)) }
        Synk.sjekkNokkel(emptyMap(), ByteArray(32)) // tom konto: alt er lov
    }

    @Test
    fun uten_token_gir_401() {
        val e = assertThrows(SkyFeil::class.java) { Sky("https://sky.eksempel.no", "skn_feil", FalskSky()).data() }
        assertEquals(401, e.status)
        assertTrue(e.message!!.contains("ikke koblet"))
    }

    @Test
    fun koblingsside() {
        assertEquals("https://hjem.example.org/nettleser/koble?kode=ABCD-EFGH", Sky.koblingsside("https://hjem.example.org/", "ABCD-EFGH"))
    }
}
