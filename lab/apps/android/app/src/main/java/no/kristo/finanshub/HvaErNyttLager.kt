package no.kristo.finanshub

import android.content.Context
import no.kristo.felles.nyheter.HvaErNytt
import no.kristo.felles.nyheter.HvaErNytt.Nyhet

/*
 * «Hva er nytt»: hvilke nyheter som er sett, lagret per id på enheten (docs/nyheter.md).
 * Reglene (ny installasjon eller oppdatering) står i :felles HvaErNytt.kt, arket i ui/HvaErNyttArk.kt.
 */
object HvaErNyttLager {
    private const val PREFS = "hva_er_nytt"
    private const val SETT = "sett"
    private const val APP = "skjoldlab"

    private fun lagret(ctx: Context): Set<String>? =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(SETT, null)?.toSet()

    private fun lagre(ctx: Context, sett: Set<String>) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putStringSet(SETT, HashSet(sett)).apply()
    }

    fun liste(): List<Nyhet> = HvaErNytt.liste(APP)

    /** Ved oppstart: første gang med denne koden avgjøres det om appen er ny (ikke innlogget) eller oppdatert. */
    fun start(ctx: Context, innlogget: Boolean) {
        HvaErNytt.start(lagret(ctx), innlogget, liste())?.let { lagre(ctx, it) }
    }

    /** Nyhetene som ikke er sett ennå. */
    fun usette(ctx: Context): List<Nyhet> = HvaErNytt.usette(liste(), lagret(ctx))

    fun merkSett(ctx: Context, nyheter: List<Nyhet>) {
        lagre(ctx, (lagret(ctx) ?: emptySet()) + nyheter.map { it.id })
    }
}
