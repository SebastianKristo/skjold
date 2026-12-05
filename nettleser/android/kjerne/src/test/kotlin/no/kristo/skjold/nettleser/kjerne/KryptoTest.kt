package no.kristo.skjold.nettleser.kjerne

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import no.kristo.skjold.nettleser.kjerne.Krypto.hex
import no.kristo.skjold.nettleser.kjerne.Vektorer.heltall
import no.kristo.skjold.nettleser.kjerne.Vektorer.str
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class KryptoTest {
    @Test
    fun samme_nokkel_som_node() {
        for (v in Vektorer.alle["nokler"]!!.jsonArray) {
            val nokkel = Krypto.utledNokkel(v.str("frase"), v.str("epost"), v.heltall("runder"))
            assertEquals("Nøkkel for «${v.str("frase")}»", v.str("nokkel"), nokkel.hex())
        }
    }

    @Test
    fun pbkdf2_kjent_vektor() {
        // RFC 7914, kapittel 11: PBKDF2-HMAC-SHA256("passwd", "salt", 1, 64)
        val ut = Krypto.pbkdf2Sha256("passwd".toByteArray(), "salt".toByteArray(), 1, 64).hex()
        assertEquals(
            "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc" +
                "49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783",
            ut,
        )
    }

    @Test
    fun leser_blokker_fra_node() {
        for (v in Vektorer.alle["blokker"]!!.jsonArray) {
            val nokkel = Vektorer.hex(v.str("nokkel"))
            val klar = Krypto.dekodBlokk(v.str("data"), nokkel)
            assertEquals(v.jsonObject["innhold"], Innhold.json.parseToJsonElement(klar))
        }
    }

    @Test
    fun tolker_innholdet_fra_node() {
        val b = Vektorer.alle["blokker"]!!.jsonArray
        val nokkel = Vektorer.hex(b[0].str("nokkel"))
        val bokmerker = Innhold.bokmerkerFraJson(Krypto.dekodBlokk(b[0].str("data"), nokkel))
        assertEquals(listOf("Verktøylinje", "Mapper med æøå"), bokmerker[1].sti)
        assertEquals(1733400001000, bokmerker[1].lagt)
        val historikk = Innhold.historikkFraJson(Krypto.dekodBlokk(b[1].str("data"), nokkel))
        assertEquals("A – «sitat»", historikk[1].tittel)
        val faner = Innhold.fanerFraJson(Krypto.dekodBlokk(b[2].str("data"), nokkel))
        assertEquals("Skjold Nettleser på Mac", faner.navn)
        assertEquals(1, faner.faner.size)
    }

    @Test
    fun blokker_fra_kotlin_kan_leses_av_node() {
        // nettleser/utvidelse/test/android.test.js dekoder disse med kjerne.js. Her sjekker vi at de fortsatt
        // er like det Kotlin-koden leser, så fila ikke har blitt ødelagt.
        val liste = Vektorer.alle["fraKotlin"]!!.jsonArray
        assert(liste.isNotEmpty()) { "fraKotlin mangler i testvektorer.json" }
        for (v in liste) {
            val klar = Krypto.dekodBlokk(v.str("data"), Vektorer.hex(v.str("nokkel")))
            assertEquals(v.jsonObject["innhold"], Innhold.json.parseToJsonElement(klar))
        }
    }

    @Test
    fun rundtur_og_format() {
        val nokkel = Krypto.utledNokkel("en frase", "a@b.no", 10)
        val json = Innhold.bokmerkerTilJson(listOf(Bokmerke(listOf("Andre"), "Æ", "https://x/", 5)))
        val data = Krypto.kodBlokk(json, nokkel)
        assert(!data.contains('=') && !data.contains('+') && !data.contains('/'))
        assertEquals(json, Krypto.dekodBlokk(data, nokkel))
        // Tilfeldig IV: to kodinger blir ulike.
        assertNotEquals(data, Krypto.kodBlokk(json, nokkel))
        // Fast IV gir de 12 første bytene.
        val iv = ByteArray(12) { it.toByte() }
        assertArrayEquals(iv, Krypto.fraBase64url(Krypto.kodBlokk(json, nokkel, iv)).copyOf(12))
    }

    @Test
    fun feil_nokkel_kaster() {
        val v = Vektorer.alle["blokker"]!!.jsonArray[0]
        val feil = Krypto.utledNokkel("feil frase", "ola.nordmann@eksempel.no", 10)
        assertThrows(FeilNokkel::class.java) { Krypto.dekodBlokk(v.str("data"), feil) }
        assertThrows(FeilNokkel::class.java) { Krypto.dekodBlokk("abc", feil) }
    }

    @Test
    fun salt_er_epost_i_sma_bokstaver() {
        assertEquals("skjold-nettleser|ola@eksempel.no", Krypto.salt("Ola@Eksempel.NO"))
    }

    @Test
    fun versjonsfil() {
        val sha = "a".repeat(64)
        val v = Versjonsinfo.les("""{"versjonskode":3637089,"versjon":"1.0.3637089","apk":"https://x/SkjoldBifrost.apk","sha256":"$sha"}""")!!
        assertEquals(3637089, v.versjonskode)
        assert(v.erNyereEnn(3637088) && !v.erNyereEnn(3637089))
        assertEquals(null, Versjonsinfo.les("""{"versjonskode":1,"versjon":"1","apk":"http://x","sha256":"$sha"}"""))
        assertEquals(null, Versjonsinfo.les("ikke json"))
        assertEquals(null, Versjonsinfo.les("""{"versjonskode":1,"versjon":"1","apk":"https://x","sha256":"kort"}"""))
    }

    /** Skriver en ny «fraKotlin»-blokk. Kjøres for hånd: ./gradlew :kjerne:test -DlagKotlinVektor=true */
    @Test
    fun lag_kotlin_vektor() {
        if (System.getProperty("lagKotlinVektor") != "true") return
        val nokkelHex = Vektorer.alle["nokler"]!!.jsonArray[0].str("nokkel")
        val innhold = Innhold.historikkTilJson(listOf(Historikkpost("https://fra-kotlin.eksempel.no/æøå", "Laget av Kotlin – «Bifrost»", 1733400010000)))
        val data = Krypto.kodBlokk(innhold, Vektorer.hex(nokkelHex))
        println("FRA_KOTLIN " + JsonObject(mapOf(
            "nokkel" to kotlinx.serialization.json.JsonPrimitive(nokkelHex),
            "innhold" to Innhold.json.parseToJsonElement(innhold),
            "data" to kotlinx.serialization.json.JsonPrimitive(data),
        )))
    }
}
