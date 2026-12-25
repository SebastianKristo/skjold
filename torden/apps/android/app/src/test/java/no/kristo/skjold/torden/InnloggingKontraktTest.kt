package no.kristo.skjold.torden

import no.kristo.skjold.torden.data.InnloggingKontrakt
import no.kristo.skjold.torden.data.SkjoldPlassholder
import no.kristo.skjold.torden.data.InnloggingKontrakt.Feil
import no.kristo.skjold.torden.data.InnloggingKontrakt.Funksjon
import no.kristo.skjold.torden.data.InnloggingKontrakt.Sted
import no.kristo.skjold.torden.ui.innloggingsmelding
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Låser innloggingsfunksjonene mot kontrakten (Skjold-OS/Studio/INNLOGGING.md), uavhengig av utseendet. */
class InnloggingKontraktTest {
    @Test fun folgerKontraktversjonen() = assertEquals("0.4", InnloggingKontrakt.VERSJON)

    @Test fun alleFunksjoneneErKartlagt() {
        assertEquals(Funksjon.entries.toSet(), InnloggingKontrakt.funksjoner.keys)
        for ((f, s) in InnloggingKontrakt.funksjoner) {
            if (s.sted == Sted.I_APPEN || s.sted == Sted.SYSTEMVINDU) assertTrue("$f mangler rute", s.rute.isNotBlank())
        }
    }

    @Test fun funksjoneneLiggerDerDeSkal() {
        val sted = InnloggingKontrakt.funksjoner.mapValues { it.value.sted }
        // Skjold-kontoen går i systemvindu til Skjold har ruter for innlogging i appen (kontraktens punkt 10).
        for (f in listOf(Funksjon.F2, Funksjon.F3, Funksjon.F4, Funksjon.F7)) assertEquals(Sted.SYSTEMVINDU, sted[f])
        for (f in listOf(Funksjon.F1, Funksjon.F5, Funksjon.F8, Funksjon.F9, Funksjon.V1, Funksjon.V2)) assertEquals(Sted.I_APPEN, sted[f])
        // Kjent mangel. Testen skal endres når den bygges.
        assertEquals(Sted.MANGLER, sted[Funksjon.F6])
        // Android har ingen demo (kontraktens punkt 9).
        assertEquals(Sted.GJELDER_IKKE, sted[Funksjon.V3])
        // Utlogging trekker tilgangen tilbake på Skjold-domenet.
        assertTrue(InnloggingKontrakt.funksjoner.getValue(Funksjon.F9).rute.contains("DELETE /session/torden"))
    }

    @Test fun hverFeilHarSinEgenMelding() {
        val meldinger = Feil.entries.map { innloggingsmelding(it) }
        assertTrue(meldinger.all { it.isNotBlank() })
        assertEquals(Feil.entries.size, meldinger.toSet().size)
    }

    @Test fun kontraktenHarAlleTilstandeneOgFeilene() {
        assertEquals(setOf("INGEN_SERVER", "KLAR", "VENTER_PA_GODKJENNING", "KREVER_ENGANGSKODE", "INNLOGGET", "UTLOGGET"),
            InnloggingKontrakt.Tilstand.entries.map { it.name }.toSet())
        assertEquals(setOf("AVSLATT", "UTLOPT", "FEIL_KODE", "INGEN_KONTAKT", "IKKE_TILGANG", "FOR_MANGE_FORSOK", "UGYLDIG_ADRESSE",
            "UGYLDIG_SVAR", "LAGRING_FEILET", "UKJENT_UTSTEDER"), Feil.entries.map { it.name }.toSet())
    }

    @Test fun pairStartGirRiktigFeil() {
        assertEquals(Feil.IKKE_TILGANG, InnloggingKontrakt.parstartfeil(400))
        assertEquals(Feil.IKKE_TILGANG, InnloggingKontrakt.parstartfeil(403))
        assertEquals(Feil.FOR_MANGE_FORSOK, InnloggingKontrakt.parstartfeil(429))
        assertEquals(Feil.INGEN_KONTAKT, InnloggingKontrakt.parstartfeil(0))
        assertEquals(Feil.UGYLDIG_SVAR, InnloggingKontrakt.parstartfeil(418))
    }

    @Test fun pairClaimGirRiktigFeil() {
        assertEquals(Feil.UTLOPT, InnloggingKontrakt.parclaimfeil(401))
        assertEquals(Feil.AVSLATT, InnloggingKontrakt.parclaimfeil(404))
        assertEquals(Feil.INGEN_KONTAKT, InnloggingKontrakt.parclaimfeil(0))
    }

    @Test fun adresseneRegnesUtFraDetEneDomenet() {
        assertEquals("https://eksempel.no", SkjoldPlassholder.osAdresse("eksempel.no"))
        assertEquals("https://hjem.eksempel.no", SkjoldPlassholder.cloudAdresse("eksempel.no"))
        assertEquals("https://hjem.eksempel.no", SkjoldPlassholder.cloudAdresse("hjem.eksempel.no"))
        assertEquals("https://192.168.1.20:8443", SkjoldPlassholder.cloudAdresse("192.168.1.20:8443"))
        assertEquals("https://eksempel.no:18282", SkjoldPlassholder.tjenesteAdresse("eksempel.no"))
        assertEquals("https://192.168.1.20:18282", SkjoldPlassholder.tjenesteAdresse("192.168.1.20:8443"))
    }

    /** Kontraktens punkt 11: adresseregler, porter og Skjold-ruter står bare i plassholderfilen. */
    @Test fun bareplassholderfilenHarAdresserOgRuter() {
        val rot = java.io.File("src/main/java/no/kristo/skjold/torden")
        assertTrue(rot.isDirectory)
        val forbudt = listOf("hjem.", "18282", "/api/pair-", "/session/", "/finn-tjeneste", "/mobil/", "/api/trust", "skjold-ca", "skjold.local")
        val funn = rot.walkTopDown().filter { it.isFile && it.extension == "kt" && it.name != "SkjoldPlassholder.kt" }
            .flatMap { fil -> forbudt.filter { fil.readText().contains(it) }.map { fil.name + ": " + it } }.toList()
        assertEquals(emptyList<String>(), funn)
        assertTrue(java.io.File(rot, "data/SkjoldPlassholder.kt").readText().contains("PLASSHOLDER"))
    }

    @Test fun tomRuteBetyrMangler() {
        assertEquals("", SkjoldPlassholder.RUTE_F6)
        assertEquals(Sted.MANGLER, InnloggingKontrakt.funksjoner.getValue(Funksjon.F6).sted)
    }

    @Test fun httpBarePaLokalnettet() {
        for (lokal in listOf("192.168.1.20", "10.0.0.5", "172.16.4.1", "127.0.0.1", "torden.local", "nas", "localhost")) {
            assertTrue(lokal, InnloggingKontrakt.erLokalnett(lokal))
        }
        for (ute in listOf("torden.eksempel.no", "8.8.8.8", "172.32.0.1")) assertTrue(ute, !InnloggingKontrakt.erLokalnett(ute))
        assertEquals("192.168.1.20", InnloggingKontrakt.vert("http://192.168.1.20:8282/"))
        assertEquals("torden.eksempel.no", InnloggingKontrakt.vert("torden.eksempel.no:8443"))
    }

    @Test fun egenServerGirRiktigFeil() {
        assertEquals(Feil.AVSLATT, InnloggingKontrakt.serverfeil(401))
        assertEquals(Feil.IKKE_TILGANG, InnloggingKontrakt.serverfeil(403))
        assertEquals(Feil.FOR_MANGE_FORSOK, InnloggingKontrakt.serverfeil(429))
        assertEquals(Feil.INGEN_KONTAKT, InnloggingKontrakt.serverfeil(0))
        assertEquals(Feil.INGEN_KONTAKT, InnloggingKontrakt.serverfeil(503))
    }

    @Test fun skjoldDomenetErBareHttpsUtenSti() {
        assertEquals("sky.eksempel.no", InnloggingKontrakt.skjoldDomene(" sky.eksempel.no "))
        assertEquals("sky.eksempel.no", InnloggingKontrakt.skjoldDomene("https://sky.eksempel.no/"))
        assertEquals("192.168.1.20:8443", InnloggingKontrakt.skjoldDomene("192.168.1.20:8443"))
        for (ugyldig in listOf("", "http://sky.eksempel.no", "sky.eksempel.no/sti", "bruker:passord@sky.eksempel.no",
            "sky.eksempel.no?x=1", "sky.eksempel.no#a", "sky eksempel.no", "sky.eksempel.no:0", "sky.eksempel.no:70000")) {
            assertNull(ugyldig, InnloggingKontrakt.skjoldDomene(ugyldig))
        }
    }
}
