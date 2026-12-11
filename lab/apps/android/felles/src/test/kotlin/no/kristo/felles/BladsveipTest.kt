package no.kristo.felles

import no.kristo.felles.navigasjon.Bladsveip
import no.kristo.felles.navigasjon.Bladsveip.Akse
import org.junit.Assert.assertEquals
import org.junit.Test

class BladsveipTest {
    @Test fun akseBestemmesEtterSlop() {
        assertEquals(Akse.UBESTEMT, Bladsveip.akse(5f, 3f, 10f))
        assertEquals(Akse.VANNRETT, Bladsveip.akse(-12f, 4f, 10f))
        assertEquals(Akse.LODDRETT, Bladsveip.akse(3f, 12f, 10f))
        // Skrått (nesten 45°) er rulling: vannrett må være klart størst.
        assertEquals(Akse.LODDRETT, Bladsveip.akse(11f, 10f, 10f))
        assertEquals(Akse.VANNRETT, Bladsveip.akse(13f, 10f, 10f))
    }

    @Test fun raskeKorteSveipBlar() {
        // 40 px på en 1000 px bred skjerm, men raskt (3000 px/s): blar til neste.
        assertEquals(1, Bladsveip.retning(-40f, -3000f, 1000f))
        assertEquals(-1, Bladsveip.retning(40f, 3000f, 1000f))
    }

    @Test fun sakteDragMaaOverHalvveis() {
        assertEquals(0, Bladsveip.retning(-300f, 0f, 1000f))
        assertEquals(1, Bladsveip.retning(-520f, 0f, 1000f))
    }

    @Test fun kastTilbakeBlarIkke() {
        assertEquals(0, Bladsveip.retning(-600f, 4000f, 1000f))
        assertEquals(0, Bladsveip.retning(0f, 4000f, 1000f))
    }
}
