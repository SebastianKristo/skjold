package no.skjold.core.ui

import android.content.Context
import android.provider.Settings

/**
 * True when the user has turned animations off (Utviklervalg → «Animasjonsskala» = av, or Tilgjengelighet →
 * «Fjern animasjoner»). Then the apps fall back to no motion or a short fade.
 */
fun Context.animationsOff(): Boolean =
    runCatching { Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
        .getOrDefault(false)
