package no.kristo.skjold.butikk.nyheter

import android.content.Context

/*
 * «Hva er nytt» i Skjold Torget: lista over nyhetene og hva som er sett (butikk/docs/nyheter.md).
 * Arket (ui/HvaErNyttArk.kt) vises én gang etter en oppdatering med noe nytt, aldri etter en ny installasjon.
 * Det finnes alltid under «Hva er nytt» nederst på hovedskjermen, med hele lista.
 *
 * Slik legger du til en nyhet:
 * 1. Legg den øverst i NYHETER under, med en ny id som aldri har vært brukt (id-en er det som lagres som «sett»).
 * 2. versjon kan stå tom (Torget har byggnummer, ikke egne versjoner). Skriv tittelen kort (maks 40 tegn) og teksten i to–tre korte setninger på norsk.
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
            id = "ny-velkomst",
            versjon = "",
            tittel = "Ny velkomst",
            tekst = "Torget har fått ny oppstart og velkomst, i lyst og mørkt. Innlogging med Skjold-konto er på vei og er frivillig. Apper og oppdateringer virker som før uten konto.",
            illustrasjon = "torget-merke",
        ),
        Nyhet(
            id = "torget-delt-visning",
            versjon = "",
            tittel = "Nytt utseende på Torget",
            tekst = "Oppdater alle fra det gule kortet. På en åpen Fold eller et nettbrett kan du bla i applisten og se appdetaljer ved siden av hverandre.",
            illustrasjon = "torget-kort",
        ),
        Nyhet(
            id = "automatiske-oppdateringer",
            versjon = "",
            tittel = "Oppdateringer i bakgrunnen",
            tekst = "På Android 12 og nyere oppdaterer Torget nå installerte apper på nett uten datatak. Du kan slå det av på forsiden. Krever Android et trykk, får du et varsel.",
            illustrasjon = "torget-kort",
        ),
        Nyhet(
            id = "oppdater-alle-uten-ekstra-trykk",
            versjon = "",
            tittel = "Oppdater alle med ett trykk",
            tekst = "På Android 12 og nyere kan Torget nå oppdatere appene dine uten at du må godkjenne hver enkelt. Android kan fortsatt be om bekreftelse hvis du installerte appen et annet sted.",
            illustrasjon = "torget-kort",
        ),
        Nyhet(
            id = "appsider",
            versjon = "",
            tittel = "Se hva som er nytt i hver app",
            tekst = "Trykk på et appkort for å se bilder, endringer og byggnummer. Du kan også velge tidligere bygg når de finnes i arkivet.",
            illustrasjon = "torget-kort",
        ),
        Nyhet(
            id = "jevnere-bevegelse",
            versjon = "",
            tittel = "Jevnere og raskere å bruke",
            tekst = "Kortene glir til riktig gruppe når du installerer. Mens lista lastes, ser du plassholdere. Knappene svarer med en gang, med et lite rykk i telefonen.",
            illustrasjon = "torget-kort",
        ),
        Nyhet(
            id = "nytt-merke",
            versjon = "",
            tittel = "Nytt merke",
            tekst = "Torget har fått en ny logo: en handlepose med Skjold-stolpene. Du finner den på hjemskjermen og i appvelgeren.",
            illustrasjon = "torget-merke",
        ),
    )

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
