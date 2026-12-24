package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ParingTest {
    private val ref = "0123456789abcdef0123456789abcdef"
    private val bevis = "a".repeat(64)
    private val tilgang = "skm_" + "b".repeat(64)

    @Test fun `domenet deles slik brukeren skrev det`() {
        assertEquals("sky.example.org", Paring.tilDelt("https://sky.example.org"))
        // Port kan ikke deles: de andre appene godtar bare vertsnavn.
        assertNull(Paring.tilDelt("https://skjold.local:8443"))
        assertEquals("https://sky.example.org", Paring.fraDelt("sky.example.org"))
        assertNull(Paring.fraDelt("ikke et domene"))
        assertNull(Paring.fraDelt(""))
        assertNull(Paring.fraDelt(null))
    }

    @Test
    fun `servervalget blir et https-opphav med vert og port`() {
        assertEquals("https://skjold.local:8443", Paring.opphav(" https://Skjold.local:8443/ "))
        assertEquals("https://sky.example.org", Paring.opphav("sky.example.org"))
        assertEquals("https://10.0.0.5:8443", Paring.opphav("10.0.0.5:8443"))
        assertEquals("https://sky.example.org", Paring.opphav("https://sky.example.org:443"))
    }

    @Test
    fun `adresser med sti, brukernavn, annen protokoll eller ugyldig port avvises`() {
        for (adresse in listOf(
            "", "http://sky.example.org", "https://sky.example.org/mobil", "https://eier@sky.example.org",
            "sky.example.org?x=1", "sky.example.org#pair", "sky.example.org:0", "sky.example.org:70000",
            "sky..example.org", ".example.org", "sky example.org", "ftp://sky.example.org",
        )) assertNull(adresse, Paring.opphav(adresse))
    }

    @Test
    fun `godkjenningslenken bærer bare referansen`() {
        val lenke = Paring.godkjenning("https://skjold.local:8443", ref)
        assertEquals("https://skjold.local:8443/mobil/Torget#pair-$ref", lenke)
        assertEquals("https://skjold.local:8443/mobil/Torget#connect", Paring.nettleser("https://skjold.local:8443"))
        assertEquals("https://skjold.local:8443/", Paring.opprettKonto("https://skjold.local:8443"))
        assertEquals("https://skjold.local:8443/", Paring.glemtPassord("https://skjold.local:8443"))
        assertEquals("skjold.local:8443", Paring.vert("https://skjold.local:8443"))
    }

    @Test
    fun `forespørslene sender appnøkkelen og deretter referanse og bevis`() {
        assertEquals("""{"app":"torget"}""", Paring.startKropp())
        assertEquals("""{"ref":"$ref","proof":"$bevis"}""", Paring.hentKropp(Paring.Start(ref, bevis, "004217")))
    }

    @Test
    fun `startsvaret må ha referanse, bevis og seks sifre`() {
        val start = Paring.lesStart("""{"ref":"$ref","proof":"$bevis","code":"004217"}""")
        assertEquals(Paring.Start(ref, bevis, "004217"), start)
        assertNull(Paring.lesStart("""{"ref":"$ref","proof":"$bevis","code":"4217"}"""))
        assertNull(Paring.lesStart("""{"ref":"$ref","proof":"$bevis","code":4217}"""))
        assertNull(Paring.lesStart("""{"ref":"../$ref","proof":"$bevis","code":"004217"}"""))
        assertNull(Paring.lesStart("""{"ref":"$ref","code":"004217"}"""))
        assertNull(Paring.lesStart("ikke json"))
        assertNull(Paring.lesStart("[]"))
    }

    @Test
    fun `tilgangen godtas bare når den er utstedt til Torget`() {
        assertEquals(tilgang, Paring.lesTilgang("""{"token":"$tilgang","app":"torget"}"""))
        assertNull(Paring.lesTilgang("""{"token":"$tilgang","app":"kalender"}"""))
        assertNull(Paring.lesTilgang("""{"token":"$tilgang"}"""))
        assertNull(Paring.lesTilgang("""{"token":"skm_kort","app":"torget"}"""))
        assertNull(Paring.lesTilgang("{}"))
    }

    @Test
    fun `nedtellingen runder opp til hele sekunder`() {
        assertEquals("3:00", Paring.nedtelling(180_000))
        assertEquals("2:07", Paring.nedtelling(126_001))
        assertEquals("0:01", Paring.nedtelling(1))
        assertEquals("0:00", Paring.nedtelling(-50))
    }
}
