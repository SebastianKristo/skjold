package no.kristo.skjold.butikk.ui.studio

import no.kristo.skjold.butikk.kjerne.Innlogging.Feil
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Kontraktens punkt 6: hver feil fra innloggingslaget har sin egen melding, uansett hvordan skjermene ser ut. */
class FeilmeldingTest {
    @Test fun `hver feil har egen melding`() {
        val meldinger = Feil.entries.map(::feilmelding)
        assertTrue(meldinger.all { it.isNotBlank() })
        assertEquals(Feil.entries.size, meldinger.toSet().size)
    }
}
