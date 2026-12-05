package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import no.kristo.skjold.nettleser.kjerne.Vektorer.heltall
import no.kristo.skjold.nettleser.kjerne.Vektorer.str
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FlettTest {
    private val flett = Vektorer.alle["flett"]!!.jsonObject

    @Test
    fun bokmerker_som_node() {
        for (t in flett["bokmerker"]!!.jsonArray) {
            val o = t.jsonObject
            val ut = Flett.flettBokmerker(Vektorer.bokmerker(o["lokal"]!!), Vektorer.bokmerker(o["sky"]!!), Vektorer.bokmerker(o["base"]!!))
            assertEquals(t.str("navn"), Vektorer.bokmerker(o["ut"]!!), ut)
        }
    }

    @Test
    fun historikk_som_node() {
        for (t in flett["historikk"]!!.jsonArray) {
            val o = t.jsonObject
            val ut = Flett.flettHistorikk(Vektorer.historikk(o["lokal"]!!), Vektorer.historikk(o["sky"]!!), t.heltall("maks"))
            assertEquals(t.str("navn"), Vektorer.historikk(o["ut"]!!), ut)
        }
    }

    @Test
    fun ny_historikk_og_like_lister() {
        val lokal = listOf(Historikkpost("https://a/", "", 5))
        val flettet = listOf(Historikkpost("https://a/", "", 9), Historikkpost("https://b/", "", 1), Historikkpost("https://c/", "", 5))
        assertEquals(listOf("https://a/", "https://b/", "https://c/"), Flett.nyHistorikk(lokal, flettet).map { it.url })
        assertTrue(Flett.sammeHistorikk(flettet, flettet.toList()))
        assertFalse(Flett.sammeHistorikk(flettet, flettet.reversed()))
    }

    @Test
    fun faner_uten_private_og_uten_annet_enn_web() {
        val b = Flett.lagFaner(
            listOf(
                Fane("A", "https://a/") to false,
                Fane("", "https://tom/") to false,
                Fane("Privat", "https://p/") to true,
                Fane("Start", "about:blank") to false,
            ),
            "Skjold Bifrost på Pixel", 7,
        )
        assertEquals(listOf(Fane("A", "https://a/"), Fane("https://tom/", "https://tom/")), b.faner)
        assertEquals(b, Innhold.fanerFraJson(Innhold.fanerTilJson(b)))
    }

    @Test
    fun like_bokmerker() {
        val a = listOf(Bokmerke(listOf("Andre"), "A", "https://a/"))
        assertTrue(Flett.sammeBokmerker(a, listOf(Bokmerke(listOf("Andre"), "A", "https://a/", 99))))
        assertFalse(Flett.sammeBokmerker(a, listOf(Bokmerke(listOf("Andre"), "B", "https://a/"))))
        assertFalse(Flett.sammeBokmerker(a, listOf(Bokmerke(listOf("Meny"), "A", "https://a/"))))
    }

    @Test
    fun grense_halverer() {
        val nokkel = ByteArray(32)
        val poster = (1..2000).map { Historikkpost("https://eksempel.no/${java.util.UUID.randomUUID()}", "x".repeat(50), it.toLong()) }
        val (data, n) = Flett.kodInnenforGrense({ Innhold.historikkTilJson(poster.take(it)) }, poster.size, nokkel, grense = 20_000)
        assertTrue(data.length <= 20_000)
        assertTrue(n < poster.size)
    }
}
