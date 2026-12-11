package no.kristo.felles.navigasjon

import kotlin.math.abs

/**
 * Sveip mellom perioder i Kalender (Homelab og Skjold Kalender): retningslås og når et sveip blar.
 *
 * Aksen bestemmes ut fra den første bevegelsen (touch slop, ~8–12 dp): vannrett bare når |dx| > |dy| · 1,2. Den låses resten
 * av gesten, så et sveip til siden ikke også ruller, og en rulling ikke blar. Samme regler som iOS (KalPage i KalGestures.swift).
 */
object Bladsveip {
    enum class Akse { UBESTEMT, VANNRETT, LODDRETT }

    /** Vannrett vinner bare når den er klart større enn den loddrette bevegelsen. */
    const val FORHOLD = 1.2f

    /** Hvor mye av farten (px/s) som regnes med i «hvor ville fingeren endt»: omtrent som iOS' predictedEndTranslation. */
    const val FART_SEKUNDER = 0.25f

    /** Aksen etter at fingeren har flyttet seg dx/dy; UBESTEMT til bevegelsen er større enn [slop]. */
    fun akse(dx: Float, dy: Float, slop: Float): Akse {
        if (maxOf(abs(dx), abs(dy)) < slop) return Akse.UBESTEMT
        return if (abs(dx) > abs(dy) * FORHOLD) Akse.VANNRETT else Akse.LODDRETT
    }

    /**
     * Retningen å bla når fingeren slipper: 1 = neste, -1 = forrige, 0 = tilbake på plass.
     * Raskt sveip: farten bærer fram over 35 % av bredden. Sakte drag: over halve bredden. Kastes fingeren tilbake, blas det ikke.
     */
    fun retning(dx: Float, fartPxPerS: Float, bredde: Float): Int {
        if (dx == 0f || bredde <= 0f) return 0
        val ende = dx + fartPxPerS * FART_SEKUNDER
        if ((ende < 0f) != (dx < 0f)) return 0
        return if (abs(ende) > bredde * 0.35f || abs(dx) > bredde * 0.5f) (if (dx < 0f) 1 else -1) else 0
    }
}
