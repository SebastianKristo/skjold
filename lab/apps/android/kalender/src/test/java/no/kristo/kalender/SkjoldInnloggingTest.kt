package no.kristo.kalender

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Innloggingslaget (SkjoldInnlogging.kt) mot kontrakten Skjold-OS/Studio/INNLOGGING.md, uavhengig av utseendet:
 * Skjold-domenet, hvilke funksjoner appen har og hvor, og én feil per årsak.
 */
class SkjoldInnloggingTest {
    @Test fun godtarVertOgPort() {
        assertEquals("https://sky.eksempel.no", skjoldOsOrigin("sky.eksempel.no"))
        assertEquals("https://sky.eksempel.no", skjoldOsOrigin("  HTTPS://Sky.Eksempel.no/ "))
        assertEquals("https://192.168.1.20:8443", skjoldOsOrigin("192.168.1.20:8443"))
        assertEquals("https://sky.eksempel.no", skjoldOsOrigin("sky.eksempel.no:443"))
    }

    @Test fun avviserAltAnnetEnnHttpsVert() {
        for (feil in listOf(
            "", "http://sky.eksempel.no", "sky.eksempel.no/sti", "bruker@sky.eksempel.no", "sky.eksempel.no?x=1", "sky.eksempel.no#pair",
            "sky.eksempel.no:0", "sky.eksempel.no:70000", ".eksempel.no", "eksempel..no", "sky eksempel.no", "https://", "-sky.no",
        )) assertNull(feil, skjoldOsOrigin(feil))
    }

    @Test fun kodenBeholderInnledendeNuller() {
        assertEquals("012 345", skjoldKodeVist("012345"))
        assertEquals("000 007", skjoldKodeVist("000007"))
    }

    @Test fun kontraktversjon() = assertEquals("0.4", INNLOGGING_KONTRAKT)

    @Test fun funksjoneneOgHvorDeLigger() {
        val plass = InnloggingFunksjon.values().associate { it.id to it.sted }
        assertEquals(listOf("F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "V1", "V2", "V3"), InnloggingFunksjon.values().map { it.id })
        assertEquals(InnloggingSted.INettleser, plass["F1"])
        for (id in listOf("F2", "F3", "F4")) assertEquals(id, InnloggingSted.Mangler, plass[id])
        for (id in listOf("F5", "F8", "F9", "V1")) assertEquals(id, InnloggingSted.IAppen, plass[id])
        // Android har ingen demo (kontraktens punkt 9).
        assertEquals(InnloggingSted.GjelderIkke, plass["V3"])
        assertEquals(false, java.io.File("src/main/java/no/kristo/kalender/ui/Velkomst.kt").readText().contains("demo", ignoreCase = true))
        for (id in listOf("F6", "F7")) assertEquals(id, InnloggingSted.INettleser, plass[id])
        assertEquals(InnloggingSted.GjelderIkke, plass["V2"])
    }

    @Test fun paringenBrukerRuteneIKontrakten() {
        val rute = InnloggingFunksjon.LoggInnMedSkjold.rute
        for (del in listOf("/api/pair-start", "/mobil/Kalender#pair-", "/api/pair-claim")) assertEquals(del, true, del in rute)
    }

    @Test fun parStartGirTilgangsfeilOgForMange() {
        assertEquals(InnloggingFeil.IngenTilgang, parStartFeil(400))
        assertEquals(InnloggingFeil.IngenTilgang, parStartFeil(403))
        assertEquals(InnloggingFeil.ForMangeForsok, parStartFeil(429))
        assertEquals(InnloggingFeil.IngenKontakt, parStartFeil(502))
    }

    @Test fun parKravSkillerAvslattOgUtlopt() {
        assertEquals(InnloggingFeil.Avslatt, parKravFeil(404))
        assertEquals(InnloggingFeil.Utlopt, parKravFeil(401))
        assertEquals(InnloggingFeil.IngenKontakt, parKravFeil(500))
    }

    @Test fun tilstanderOgFeilFolgerKontrakten() {
        assertEquals(listOf("IngenServer", "Klar", "VenterPaGodkjenning", "KreverEngangskode", "Innlogget", "Utlogget"), InnloggingTilstand.values().map { it.name })
        assertEquals(
            listOf("Avslatt", "Utlopt", "FeilKode", "IngenKontakt", "IngenTilgang", "ForMangeForsok", "UgyldigAdresse", "UgyldigSvar", "LagringFeilet", "UtstederStemmerIkke"),
            InnloggingFeil.values().map { it.name },
        )
    }

    @Test fun utloggingTrekkerTilgangenTilbakeHosSkjold() {
        assertEquals(true, "DELETE /session/kalender" in InnloggingFunksjon.LoggUt.rute)
        assertEquals("kalender", SkjoldPlassholder.TJENESTE)
    }

    @Test fun tomPlassholderBetyrMangler() {
        assertEquals("", SkjoldPlassholder.PASSNOKKEL)
        assertEquals(InnloggingSted.Mangler, InnloggingFunksjon.Passnokkel.sted)
        assertEquals("https://sky.eksempel.no", SkjoldPlassholder.skjoldOs("https://sky.eksempel.no"))
    }

    /** Kontraktens punkt 11: adresseregler, porter og Skjold-ruter står bare i plassholderfilen. */
    @Test fun barePlassholderenHarSkjoldRuterOgPorter() {
        val rot = java.io.File("src/main/java")
        assertEquals(true, rot.isDirectory)
        val forbudt = listOf("18585", "/api/pair-", "/mobil/", "/studio/me", "\"/session/", "/api/trust", "/api/app-gcal", "skjold-ca.crt", "skjold.local")
        val treff = rot.walkTopDown().filter { it.isFile && it.extension == "kt" && it.name != "SkjoldPlassholder.kt" }
            .flatMap { fil -> forbudt.filter { it in fil.readText() }.map { fil.name + ": " + it } }.toList()
        assertEquals(emptyList<String>(), treff)
    }
}
