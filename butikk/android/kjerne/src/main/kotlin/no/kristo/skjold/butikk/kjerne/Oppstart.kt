package no.kristo.skjold.butikk.kjerne

/**
 * Ett bilde i oppstartsanimasjonen, regnet ut som funksjonen draw i Skjold-OS/Studio/Oppstart.html.
 * Animasjonen varer 1350 ms. Når animasjoner er slått av på enheten ([rolig]), er det bare en toning på 180 ms.
 */
class Oppstartsbilde(val ms: Float, val rolig: Boolean) {
    private fun klem(x: Float) = x.coerceIn(0f, 1f)
    private fun myk(x: Float) = x * x * (3 - 2 * x)

    /** Toningen ut til appen under: 0 (dekker) til 1 (borte). */
    val toning: Float = myk(klem(if (rolig) ms / ROLIG_MS else (ms - 1053) / 297))

    /** Skalaen til hele merket. */
    val skala: Float = if (rolig) 1f else {
        val inn = 1 - klem(ms / 310)
        1.045f - .395f * inn * inn * inn - .045f * myk(klem((ms - 310) / 176)) + .08f * toning
    }

    /** Navnet under merket: 0 til 1. Flyttes 9 px opp mens det tones inn. */
    val navn: Float = if (rolig) 1f else {
        val x = 1 - klem((ms - 459) / 297)
        1 - x * x * x
    }

    /** Utslaget til et lag som starter ved [start] og varer i [varighet] ms: 1 ved start, 0 i ro, med lett oversving. */
    fun lag(start: Int, varighet: Int = 410): Float {
        val q = if (rolig) 1f else klem((ms - start) / varighet)
        return (1 - q) * (1 - q) * (1 - 2.2f * q)
    }

    companion object {
        const val VARIGHET_MS = 1350
        const val ROLIG_MS = 180

        /** Torget i fasiten: hank (0) og kurv (1) fra 135 ms, stolpene (2–6) fra 135, 160, 185, 210 og 235 ms. */
        fun torgetStart(lag: Int): Int = if (lag < 2) 135 else 135 + (lag - 2) * 25
    }
}
