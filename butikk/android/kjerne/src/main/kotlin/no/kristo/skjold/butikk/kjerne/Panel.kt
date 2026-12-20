package no.kristo.skjold.butikk.kjerne

/** Mål i dp etter systemfeltene. Hengselet er angitt fra vinduets venstre kant. */
data class Panel(val liste: Float, val mellomrom: Float)

fun deling(
    bredde: Float, tv: Boolean, start: Float = 0f,
    hengsel: Float? = null, mellomrom: Float = 0f,
): Panel? {
    if (tv) return null
    val liste = hengsel?.minus(start) ?: (bredde / 2)
    if (minOf(liste, bredde - liste - mellomrom) < 320f) return null
    return Panel(liste, mellomrom)
}
