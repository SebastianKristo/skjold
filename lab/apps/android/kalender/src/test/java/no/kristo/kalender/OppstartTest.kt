package no.kristo.kalender.ui

import no.kristo.kalender.SkjoldInnlogging.Steg
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OppstartTest {
    @Test fun utenØktVisesVelkomsten() {
        assertEquals(Startskjerm.Velkomst, startskjerm(false, "start"))
    }

    @Test fun lagretØktTrengerIkkeNettstatus() {
        assertEquals(Startskjerm.Kalender, startskjerm(true, "start"))
    }

    @Test fun velkomstenSkjulerIkkePågåendeInnloggingEllerFeil() {
        for (fase in listOf("wait", "err", "qr", "pw", "approve51")) {
            assertEquals(fase, Startskjerm.Innlogging, startskjerm(false, fase))
        }
    }

    @Test fun øktHarForrangEtterGodkjenning() {
        for (fase in listOf("wait", "qr", "approve51")) {
            assertEquals(fase, Startskjerm.Kalender, startskjerm(true, fase))
        }
    }

    @Test fun ventetidGjelderBareNårAppenVenterPåSvar() {
        for (steg in Steg.entries) assertFalse(venterPåSkjold(steg, false))
        assertFalse(venterPåSkjold(Steg.Ingen, true))
        assertFalse(venterPåSkjold(Steg.Kode, true))
        assertTrue(venterPåSkjold(Steg.Starter, true))
        assertTrue(venterPåSkjold(Steg.Venter, true))
    }
}
