package no.kristo.skjold.nettleser.nyheter

import android.content.Context
import androidx.compose.runtime.mutableStateOf

/*
 * «Hva er nytt» i Skjold Bifrost: lista over nyhetene og hva som er sett (nettleser/docs/nyheter.md).
 * Arket (ui/HvaErNyttArk.kt) vises én gang etter en oppdatering med noe nytt, aldri etter en ny installasjon.
 * Det finnes alltid under «Hva er nytt» i Innstillinger (Om Skjold Bifrost), med hele lista.
 *
 * Slik legger du til en nyhet:
 * 1. Legg den øverst i NYHETER under, med en ny id som aldri har vært brukt (id-en er det som lagres som «sett»).
 * 2. versjon kan stå tom (Bifrost har byggnummer, ikke egne versjoner). Skriv tittelen kort (maks 40 tegn) og teksten i to–tre korte setninger på norsk.
 * 3. Velg en tegning som finnes i HvaErNyttTegning (ui/HvaErNyttArk.kt), eller tegn en ny der.
 * Fjern gamle nyheter når lista blir lang (4–6 er nok).
 */
data class Nyhet(
    val id: String,
    val versjon: String,
    val tittel: String,
    val tekst: String,
    val illustrasjon: String,
)

object HvaErNytt {
    val NYHETER: List<Nyhet> = listOf(
        Nyhet(
            id = "jevnere-bevegelse",
            versjon = "",
            tittel = "Jevnere og raskere å bruke",
            tekst = "Skjermene vokser fram fra adresselinja. Sveip et fanekort til siden for å lukke fanen. Med «Fjern animasjoner» på blir det bare korte toninger.",
            illustrasjon = "bevegelse",
        ),
        Nyhet(
            id = "nettbrett",
            versjon = "",
            tittel = "Laget for nettbrett",
            tekst = "På store skjermer står adressefeltet øverst, med knapper for fram og last på nytt. Bokmerker, historikk og innstillinger står i en spalte som er lett å lese.",
            illustrasjon = "nettbrett",
        ),
    )

    /** Nyhetene arket viser nå (tom = lukket). MainActivity tegner arket, Innstillinger åpner hele lista. */
    val vises = mutableStateOf<List<Nyhet>>(emptyList())

    private const val PREFS = "hva_er_nytt"
    private const val SETT = "sett"

    /** Ved oppstart: første gang med denne koden avgjøres det om appen er ny (alt sett) eller oppdatert (ingenting sett). */
    fun start(ctx: Context) {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (p.getStringSet(SETT, null) != null) return
        val sett = if (nyInstallasjon(ctx)) NYHETER.map { it.id }.toSet() else emptySet()
        p.edit().putStringSet(SETT, HashSet(sett)).apply()
    }

    /** Ny installasjon: appen er ikke oppdatert siden den ble installert. */
    private fun nyInstallasjon(ctx: Context): Boolean = runCatching {
        val info = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        info.firstInstallTime == info.lastUpdateTime
    }.getOrDefault(true)

    /** Det brukeren ikke har sett. Uten lagret valg regnes alt som sett. */
    fun usette(ctx: Context): List<Nyhet> {
        val sett = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(SETT, null) ?: return emptyList()
        return NYHETER.filter { it.id !in sett }
    }

    fun merkSett(ctx: Context, nyheter: List<Nyhet>) {
        val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val sett = (p.getStringSet(SETT, null) ?: emptySet()) + nyheter.map { it.id }
        p.edit().putStringSet(SETT, HashSet(sett)).apply()
    }
}
