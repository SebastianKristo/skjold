package no.kristo.felles.navigasjon

import java.time.LocalDate
import kotlin.math.abs

/**
 * Sveip mellom perioder i Kalender (Homelab og Skjold Kalender): retningslås og når et sveip blar.
 *
 * Aksen bestemmes ut fra den første bevegelsen (touch slop, ~8–12 dp): vannrett bare når |dx| > |dy| · 1,2. Den låses resten
 * av gesten, så et sveip til siden ikke også ruller, og en rulling ikke blar. Samme regler som iOS (KalPage i KalPager.swift).
 *
 * Bladingen er en ekte sidebla: forrige og neste periode er tegnet rett ved siden av og følger fingeren sammen med den som
 * vises, så skjermen aldri er tom mellom sveipene. [periode] sier hvilke perioder det er, [forskyvning] hvor hver side ligger.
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

    /**
     * Perioden [dir] steg fra [anker] i visningen (1 = neste, -1 = forrige). Brukes både av ‹ ›, sveipet og nabosidene,
     * så siden som glir inn er nøyaktig den perioden som vises etterpå. Visningsnavn fra begge appene:
     * Skjold Kalender (mnd, ar, uke, 3d, dag) og Homelab (maaned, uke, 3dager, dag, liste).
     */
    fun periode(visning: String, anker: LocalDate, dir: Int): LocalDate {
        val n = dir.toLong()
        return when (visning) {
            "mnd", "maaned" -> anker.withDayOfMonth(1).plusMonths(n)
            "ar", "aar" -> anker.withDayOfMonth(1).plusYears(n)
            "uke" -> anker.plusDays(7L * n)
            "3d", "3dager" -> anker.plusDays(3L * n)
            "liste" -> anker.plusDays(14L * n)
            else -> anker.plusDays(n)
        }
    }

    /** Nøkkelen til siden [dir]: den som vises (0) er selve ankeret, naboene perioden ved siden av. */
    fun sideAnker(visning: String, anker: LocalDate, dir: Int): LocalDate = if (dir == 0) anker else periode(visning, anker, dir)

    /** Sidene som tegnes: bare den som vises, eller forrige, nå og neste mens det blas. */
    fun sider(naboer: Boolean): List<Int> = if (naboer) listOf(-1, 0, 1) else listOf(0)

    /** Hvor siden [dir] ligger når innholdet er dratt [x] px: naboene rett utenfor kanten, alle følger fingeren. */
    fun forskyvning(dir: Int, x: Float, bredde: Float): Float = dir * bredde + x

    /** Målet for fjæren når fingeren slipper: neste glir inn fra høyre (innholdet til −bredde), forrige fra venstre. */
    fun maal(dir: Int, bredde: Float): Float = if (dir == 0) 0f else -dir * bredde
}
