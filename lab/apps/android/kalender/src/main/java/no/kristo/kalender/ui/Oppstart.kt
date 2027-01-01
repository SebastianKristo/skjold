package no.kristo.kalender.ui

import no.kristo.kalender.SkjoldInnlogging

internal enum class Startskjerm { Kalender, Velkomst, Innlogging }

// En lagret økt skal kunne vises før første nettverkssvar.
internal fun startskjerm(innlogget: Boolean, fase: String): Startskjerm = when {
    innlogget -> Startskjerm.Kalender
    fase == "start" -> Startskjerm.Velkomst
    else -> Startskjerm.Innlogging
}

// Tid brukt på å lese koden eller godkjenne i nettleseren teller ikke som ventetid.
internal fun venterPåSkjold(steg: SkjoldInnlogging.Steg, aktiv: Boolean): Boolean =
    aktiv && (steg == SkjoldInnlogging.Steg.Starter || steg == SkjoldInnlogging.Steg.Venter)
