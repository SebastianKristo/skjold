package no.kristo.skjold.butikk.kjerne

import org.junit.Assert.assertEquals
import org.junit.Test

/** Verdiene er regnet ut med funksjonen draw i Skjold-OS/Studio/Oppstart.html (rolig, ms, toning, skala, navn, lag 135, lag 235). */
class OppstartTest {
    private val fasit = listOf(
        doubleArrayOf(0.0, 0.0, 0.0, 0.65, 0.0, 1.0, 1.0),
        doubleArrayOf(0.0, 90.0, 0.0, 0.903818, 0.0, 1.0, 1.0),
        doubleArrayOf(0.0, 135.0, 0.0, 0.97394, 0.0, 1.0, 1.0),
        doubleArrayOf(0.0, 200.0, 0.0, 1.027352, 0.0, 0.461103, 1.0),
        doubleArrayOf(0.0, 310.0, 0.0, 1.045, 0.0, 0.020032, 0.398937),
        doubleArrayOf(0.0, 400.0, 0.0, 1.021733, 0.0, -0.052775, 0.040933),
        doubleArrayOf(0.0, 486.0, 0.0, 1.0, 0.248685, -0.018294, -0.052161),
        doubleArrayOf(0.0, 545.0, 0.0, 1.0, 0.641427, 0.0, -0.039465),
        doubleArrayOf(0.0, 700.0, 0.0, 1.0, 0.993297, 0.0, 0.0),
        doubleArrayOf(0.0, 900.0, 0.0, 1.0, 1.0, 0.0, 0.0),
        doubleArrayOf(0.0, 1053.0, 0.0, 1.0, 1.0, 0.0, 0.0),
        doubleArrayOf(0.0, 1200.0, 0.492425, 1.039394, 1.0, 0.0, 0.0),
        doubleArrayOf(0.0, 1350.0, 1.0, 1.08, 1.0, 0.0, 0.0),
        doubleArrayOf(1.0, 0.0, 0.0, 1.0, 1.0, 0.0, 0.0),
        doubleArrayOf(1.0, 60.0, 0.259259, 1.0, 1.0, 0.0, 0.0),
        doubleArrayOf(1.0, 90.0, 0.5, 1.0, 1.0, 0.0, 0.0),
        doubleArrayOf(1.0, 180.0, 1.0, 1.0, 1.0, 0.0, 0.0),
    )

    @Test
    fun `hvert bilde følger formlene i Studio-fasiten`() {
        for (rad in fasit) {
            val bilde = Oppstartsbilde(rad[1].toFloat(), rad[0] == 1.0)
            val hvor = "rolig=${bilde.rolig} ms=${bilde.ms}"
            assertEquals("toning $hvor", rad[2], bilde.toning.toDouble(), 1e-4)
            assertEquals("skala $hvor", rad[3], bilde.skala.toDouble(), 1e-4)
            assertEquals("navn $hvor", rad[4], bilde.navn.toDouble(), 1e-4)
            assertEquals("lag 135 $hvor", rad[5], bilde.lag(135).toDouble(), 1e-4)
            assertEquals("lag 235 $hvor", rad[6], bilde.lag(235).toDouble(), 1e-4)
        }
    }

    @Test
    fun `animasjonen varer 1350 ms og 180 ms med redusert bevegelse`() {
        assertEquals(1350, Oppstartsbilde.VARIGHET_MS)
        assertEquals(180, Oppstartsbilde.ROLIG_MS)
        assertEquals(1f, Oppstartsbilde(1350f, false).toning, 0f)
        assertEquals(1f, Oppstartsbilde(180f, true).toning, 0f)
    }

    @Test
    fun `stolpene i Torget-merket starter 25 ms etter hverandre`() {
        assertEquals(listOf(135, 135, 135, 160, 185, 210, 235), (0..6).map(Oppstartsbilde::torgetStart))
    }
}
