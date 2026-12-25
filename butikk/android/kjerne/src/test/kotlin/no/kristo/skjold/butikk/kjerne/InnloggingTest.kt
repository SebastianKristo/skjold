package no.kristo.skjold.butikk.kjerne

import kotlinx.coroutines.runBlocking
import no.kristo.skjold.butikk.kjerne.Innlogging.Feil
import no.kristo.skjold.butikk.kjerne.Innlogging.Funksjon
import no.kristo.skjold.butikk.kjerne.Innlogging.Sted
import no.kristo.skjold.butikk.kjerne.Innlogging.Svar
import no.kristo.skjold.butikk.kjerne.Innlogging.Tilstand
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Låser innloggingsfunksjonene mot Skjold-OS/Studio/INNLOGGING.md, uavhengig av hvordan skjermene ser ut.
 * Verdiene under er eksempler laget for testen, ikke ekte koder eller tilganger.
 */
class InnloggingTest {
    private val domene = "https://sky.example.org"
    private val ref = "0123456789abcdef0123456789abcdef"
    private val bevis = "a".repeat(64)
    private val tilgang = "skm_" + "b".repeat(64)
    private val start = Svar(200, """{"ref":"$ref","proof":"$bevis","code":"004217"}""")
    private val ferdig = Svar(200, """{"token":"$tilgang","app":"torget"}""")

    private class Minne : Innlogging.Lager {
        override var valgt: String? = null
            get() = field ?: server
        override var server: String? = null
        var hemmelig: String? = null
        var feilVedLagring = false
        override var laas: String? = null
        var delt: String? = null
        var deltOppslag = 0
        override suspend fun hentDelt() { deltOppslag++; delt?.let { valgt = it } }
        override fun tilgang() = hemmelig
        override fun lagre(opphav: String, tilgang: String, laas: String?) {
            check(!feilVedLagring)
            server = opphav; hemmelig = tilgang; this.laas = laas
        }
        override fun glem() { valgt = null; server = null; hemmelig = null; laas = null }
    }

    private class Nett(private val svar: MutableList<Svar>) : Innlogging.Nett {
        val kall = mutableListOf<String>()
        val laaser = mutableListOf<String?>()
        var utsteder: ByteArray? = null
        var slettesvar = Svar(200)
        override suspend fun send(adresse: String, kropp: String, laas: String?): Svar {
            kall += "POST $adresse"; laaser += laas
            return if (svar.size > 1) svar.removeAt(0) else svar[0]
        }
        override suspend fun slett(adresse: String, tilgang: String, laas: String?): Svar {
            kall += "DELETE $adresse"; laaser += laas
            return slettesvar
        }
        override suspend fun hent(adresse: String): ByteArray? {
            kall += "GET $adresse"
            return utsteder
        }
    }

    /** Kjører innloggingen til den er ferdig. Hver pause flytter klokka fram. */
    private fun logginn(lager: Minne, vararg svar: Svar, utsteder: ByteArray? = null): Pair<Innlogging, Nett> {
        val nett = Nett(svar.toMutableList()).also { it.utsteder = utsteder }
        var naa = 0L
        lateinit var lag: Innlogging
        runBlocking {
            lag = Innlogging(lager, nett, this, { naa }, { naa += it })
            lag.loggInn()?.join()
        }
        return lag to nett
    }

    @Test fun `kontraktversjon og alle funksjoner er kartlagt`() {
        assertEquals("0.4", Innlogging.VERSJON)
        assertEquals(Funksjon.entries.toSet(), Innlogging.KART.keys)
        val sted = Innlogging.KART.mapValues { it.value.sted }
        assertEquals(Sted.I_APPEN, sted[Funksjon.F1])
        for (f in listOf(Funksjon.F2, Funksjon.F3, Funksjon.F4)) assertEquals(Sted.MANGLER, sted[f])
        assertEquals(Sted.I_APPEN, sted[Funksjon.F5])
        for (f in listOf(Funksjon.F6, Funksjon.F7)) assertEquals(Sted.I_NETTLESER, sted[f])
        assertEquals(Sted.I_APPEN, sted[Funksjon.F8])
        assertEquals(Sted.I_APPEN, sted[Funksjon.F9])
        assertEquals(Sted.GJELDER_IKKE, sted[Funksjon.V1])
        assertEquals(Sted.I_APPEN, sted[Funksjon.V2])
        assertEquals(Sted.GJELDER_IKKE, sted[Funksjon.V3])
    }

    @Test fun `F5 uten domene er ingen server og appen har ikke noe fast domene`() {
        val lager = Minne()
        val (lag, nett) = logginn(lager, start)
        assertEquals(Tilstand.IngenServer, lag.tilstand.value)
        assertTrue(nett.kall.isEmpty())
        assertNull(lag.domene)
    }

    @Test fun `F5 setter domenet og avviser annet enn https-vert`() {
        val lag = runBlocking { Innlogging(Minne(), Nett(mutableListOf(start)), this, { 0L }) }
        assertFalse(lag.velgDomene("http://sky.example.org"))
        assertEquals(Feil.UGYLDIG_ADRESSE, lag.feil.value)
        assertFalse(lag.velgDomene("sky.example.org/sti"))
        assertTrue(lag.velgDomene("Sky.Example.org"))
        assertNull(lag.feil.value)
        assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
    }

    @Test fun `F1 parer mot det valgte domenet og lagrer tilgangen`() {
        val lager = Minne().apply { valgt = domene }
        val (lag, nett) = logginn(lager, start, Svar(202), Svar(0), ferdig)
        assertEquals(Tilstand.Innlogget("sky.example.org"), lag.tilstand.value)
        assertNull(lag.feil.value)
        assertEquals(tilgang, lager.hemmelig)
        assertEquals("POST $domene/api/pair-start", nett.kall.first())
        assertTrue(nett.kall.drop(1).all { it == "POST $domene/api/pair-claim" })
        assertEquals(4, nett.kall.size)
    }

    @Test fun `venter viser koden og lenken til godkjenning uten bevis`() {
        val lager = Minne().apply { valgt = domene }
        val nett = Nett(mutableListOf(start, Svar(202)))
        var sett: Tilstand? = null
        var naa = 0L
        runBlocking {
            lateinit var lag: Innlogging
            lag = Innlogging(lager, nett, this, { naa }, { sett = lag.tilstand.value; naa += it })
            lag.loggInn()?.join()
        }
        val venter = sett as Tilstand.Venter
        assertEquals("004217", venter.kode)
        assertEquals(Paring.VARIGHET_MS, venter.utloper)
        assertEquals("$domene/mobil/Torget#pair-$ref", venter.godkjenning)
        assertFalse(bevis in venter.toString())
    }

    @Test fun `hver feil fra serveren gir sin egen feil`() {
        fun feil(vararg svar: Svar): Feil? {
            val lager = Minne().apply { valgt = domene }
            val (lag, _) = logginn(lager, *svar)
            assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
            assertNull(lager.hemmelig)
            return lag.feil.value
        }
        assertEquals(Feil.IKKE_TILGANG, feil(Svar(400)))
        assertEquals(Feil.IKKE_TILGANG, feil(Svar(403)))
        assertEquals(Feil.FOR_MANGE_FORSOK, feil(Svar(429)))
        assertEquals(Feil.INGEN_KONTAKT, feil(Svar(0)))
        assertEquals(Feil.UGYLDIG_SVAR, feil(Svar(200, "ikke json")))
        assertEquals(Feil.AVSLAATT, feil(start, Svar(404)))
        assertEquals(Feil.UTLOPT, feil(start, Svar(401)))
        assertEquals(Feil.FOR_MANGE_FORSOK, feil(start, Svar(429)))
        assertEquals(Feil.UTLOPT, feil(start, Svar(202)))
        // En tilgang for en annen app enn Torget tas ikke imot.
        assertEquals(Feil.UGYLDIG_SVAR, feil(start, Svar(200, """{"token":"$tilgang","app":"drive"}""")))
    }

    @Test fun `tilgang som ikke kan lagres sikkert gir egen feil`() {
        val lager = Minne().apply { valgt = domene; feilVedLagring = true }
        val (lag, _) = logginn(lager, start, ferdig)
        assertEquals(Feil.LAGRING, lag.feil.value)
        assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
    }

    @Test fun `avbrutt er ikke en feil og gir klar`() {
        val lager = Minne().apply { valgt = domene }
        val nett = Nett(mutableListOf(start, Svar(202)))
        lateinit var lag: Innlogging
        runBlocking {
            lag = Innlogging(lager, nett, this, { 0L }, { lag.avbryt(); kotlinx.coroutines.yield() })
            lag.loggInn()?.join()
        }
        assertNull(lag.feil.value)
        assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
    }

    @Test fun `domenet brukes som skrevet uten hjem foran`() {
        val lager = Minne()
        val lag = runBlocking { Innlogging(lager, Nett(mutableListOf(start)), this, { 0L }) }
        assertTrue(lag.velgDomene("eksempel.no"))
        assertEquals("https://eksempel.no", lager.valgt)
        assertEquals("eksempel.no", lag.domene)
    }

    @Test fun `F8 fortsetter med lagret domene og konto`() {
        val lager = Minne().apply { server = domene; hemmelig = tilgang }
        val lag = runBlocking { Innlogging(lager, Nett(mutableListOf(start)), this, { 0L }) }
        assertEquals(Tilstand.Innlogget("sky.example.org"), lag.tilstand.value)
        assertEquals("sky.example.org", lag.domene)
    }

    @Test fun `F9 sletter tilgangen paa enheten og trekker den tilbake paa serveren`() {
        val lager = Minne().apply { server = domene; hemmelig = tilgang }
        val nett = Nett(mutableListOf(start))
        lateinit var lag: Innlogging
        runBlocking {
            lag = Innlogging(lager, nett, this, { 0L })
            lag.loggUt()
        }
        assertEquals(Tilstand.Utlogget, lag.tilstand.value)
        assertNull(lager.hemmelig)
        assertNull(lager.server)
        // Domenet beholdes, og neste gang innloggingen åpnes er laget klar uten nytt domenefelt.
        runBlocking { lag.oppfrisk() }
        assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
        assertEquals(listOf("DELETE $domene/session/torget"), nett.kall)
    }

    @Test fun `annen konto beholder domenet og nytt domene trekker tilgangen tilbake`() {
        val lager = Minne().apply { server = domene; hemmelig = tilgang }
        val nett = Nett(mutableListOf(start))
        lateinit var lag: Innlogging
        runBlocking {
            lag = Innlogging(lager, nett, this, { 0L })
            lag.brukAnnenKonto()
        }
        assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
        assertNull(lager.hemmelig)

        val annet = Minne().apply { server = domene; hemmelig = tilgang }
        val nett2 = Nett(mutableListOf(start))
        runBlocking {
            lag = Innlogging(annet, nett2, this, { 0L })
            assertTrue(lag.velgDomene("annet.example.org"))
        }
        assertEquals(Tilstand.Klar("annet.example.org"), lag.tilstand.value)
        assertEquals(listOf("DELETE $domene/session/torget"), nett2.kall)
    }

    @Test fun `F6 og F7 aapner Skjold OS paa det valgte domenet`() {
        val lager = Minne().apply { valgt = domene }
        val lag = runBlocking { Innlogging(lager, Nett(mutableListOf(start)), this, { 0L }) }
        assertEquals("$domene/", lag.opprettKonto())
        assertEquals("$domene/", lag.glemtPassord())
        assertEquals("$domene/mobil/Torget#connect", lag.nettleser())
    }

    // Sertifikatlåsing på lokal adresse (Skjold-OS/beta2/SAMARBEID.md, 25. desember).
    private val lokalt = "https://skjold.local:8443"
    private val der = byteArrayOf(0x30, 0x03, 0x02, 0x01, 0x2a)
    private val merke = Kjennemerke.fra(der)
    private fun medTillit(merke: String?) = if (merke == null) "null" else """{"pin":"$merke","short":"x","issuer":"/skjold-ca.crt"}"""
    private fun startMed(merke: String?) = Svar(200, """{"ref":"$ref","proof":"$bevis","code":"004217","trust":${medTillit(merke)}}""")
    private fun ferdigMed(merke: String?) = Svar(200, """{"token":"$tilgang","app":"torget","trust":${medTillit(merke)}}""")

    @Test fun `lokal adresse viser kjennemerket og laaser paringen og tilgangen til utstederen`() {
        val lager = Minne().apply { valgt = lokalt }
        var vist: String? = null
        val nett = Nett(mutableListOf(startMed(merke), Svar(202), ferdigMed(merke))).also { it.utsteder = der }
        var naa = 0L
        lateinit var lag: Innlogging
        runBlocking {
            lag = Innlogging(lager, nett, this, { naa }, { vist = (lag.tilstand.value as? Tilstand.Venter)?.kjennemerke ?: vist; naa += it })
            lag.loggInn()?.join()
        }
        assertNull(lag.feil.value)
        assertEquals(Kjennemerke.kort(merke), vist)
        assertEquals(merke, lager.laas)
        assertEquals(listOf("POST $lokalt/api/pair-start", "GET $lokalt/skjold-ca.crt", "POST $lokalt/api/pair-claim", "POST $lokalt/api/pair-claim"), nett.kall)
        // Den første forespørselen går med vanlig kontroll. Resten er låst til utstederen.
        assertEquals(listOf(null, merke, merke), nett.laaser)
    }

    @Test fun `ulik utsteder stopper for koden vises`() {
        val lager = Minne().apply { valgt = lokalt }
        val (lag, nett) = logginn(lager, startMed(merke), ferdigMed(merke), utsteder = byteArrayOf(0x30, 0x00))
        assertEquals(Feil.UGYLDIG_SVAR, lag.feil.value)
        assertNull(lager.server)
        assertFalse(nett.kall.any { it.endsWith("/api/pair-claim") })
        val (uten, _) = logginn(Minne().apply { valgt = lokalt }, startMed(merke), ferdigMed(merke), utsteder = null)
        assertEquals(Feil.UGYLDIG_SVAR, uten.feil.value)
    }

    @Test fun `annet kjennemerke i svaret med tilgangen lagrer ingenting`() {
        val lager = Minne().apply { valgt = lokalt }
        val (lag, _) = logginn(lager, startMed(merke), ferdigMed("sha256:" + "c".repeat(64)), utsteder = der)
        assertEquals(Feil.UGYLDIG_SVAR, lag.feil.value)
        assertNull(lager.server)
    }

    @Test fun `uten egen utsteder er det ingen laas og ingen ekstra steg`() {
        val lager = Minne().apply { valgt = lokalt }
        val (lag, nett) = logginn(lager, startMed(null), ferdigMed(null))
        assertNull(lag.feil.value)
        assertEquals(lokalt, lager.server)
        assertNull(lager.laas)
        assertFalse(nett.kall.any { it.startsWith("GET") })
        assertEquals(listOf(null, null), nett.laaser)
    }

    @Test fun `offentlig adresse laases ikke`() {
        val lager = Minne().apply { valgt = domene }
        val (lag, nett) = logginn(lager, startMed(merke), ferdigMed(merke), utsteder = der)
        assertNull(lag.feil.value)
        assertNull(lager.laas)
        assertFalse(nett.kall.any { it.startsWith("GET") })
        assertEquals(listOf(null, null), nett.laaser)
    }

    @Test fun `feil utsteder under paringen stopper og sier fra`() {
        val lager = Minne().apply { valgt = lokalt }
        val (lag, _) = logginn(lager, startMed(merke), Svar(Svar.FEIL_UTSTEDER), utsteder = der)
        assertEquals(Feil.FEIL_UTSTEDER, lag.feil.value)
        assertNull(lager.server)
    }

    @Test fun `feil utsteder ved utlogging sier fra og sletter lokalt`() {
        val lager = Minne().apply { server = lokalt; hemmelig = tilgang; laas = merke }
        val nett = Nett(mutableListOf(start)).also { it.slettesvar = Svar(Svar.FEIL_UTSTEDER) }
        lateinit var lag: Innlogging
        runBlocking {
            lag = Innlogging(lager, nett, this, { 0L })
            lag.loggUt()
        }
        assertEquals(listOf<String?>(merke), nett.laaser)
        assertEquals(Feil.FEIL_UTSTEDER, lag.feil.value)
        assertNull(lager.hemmelig)
        assertNull(lager.laas)
    }

    @Test fun `de andre appene kontaktes ikke naar laget lages`() {
        val lager = Minne().apply { delt = domene }
        val lag = runBlocking { Innlogging(lager, Nett(mutableListOf(start)), this, { 0L }) }
        assertEquals(0, lager.deltOppslag)
        assertEquals(Tilstand.IngenServer, lag.tilstand.value)
        // Først når innloggingen åpnes hentes domenet fra de andre appene.
        runBlocking { lag.oppfrisk() }
        assertEquals(1, lager.deltOppslag)
        assertEquals(Tilstand.Klar("sky.example.org"), lag.tilstand.value)
    }

    @Test fun `innlogget henter ikke delt domene`() {
        val lager = Minne().apply { server = domene; hemmelig = tilgang; delt = "https://annet.example.org" }
        val lag = runBlocking { Innlogging(lager, Nett(mutableListOf(start)), this, { 0L }) }
        runBlocking { lag.oppfrisk() }
        assertEquals(0, lager.deltOppslag)
        assertEquals(Tilstand.Innlogget("sky.example.org"), lag.tilstand.value)
    }
}
