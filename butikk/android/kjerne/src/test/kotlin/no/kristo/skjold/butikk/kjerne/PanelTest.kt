package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PanelTest {
    @Test fun foldOgDeltVindu() {
        assertNull(deling(386f, false))
        assertEquals(Panel(426f, 0f), deling(852f, false))
        assertNull(deling(639f, false))
        assertEquals(Panel(320f, 0f), deling(640f, false))
        assertNull(deling(1080f, true))
    }

    @Test fun hengselOgSystemfelt() {
        assertEquals(Panel(368f, 18f), deling(800f, false, 32f, 400f, 18f))
        assertNull(deling(710f, false, 0f, 380f, 18f))
        assertNull(deling(800f, false, 32f, 340f))
    }
}
