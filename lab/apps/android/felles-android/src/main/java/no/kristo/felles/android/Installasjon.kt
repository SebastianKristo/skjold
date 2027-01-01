package no.kristo.felles.android

import android.content.Context
import android.content.ContextWrapper
import android.app.Activity
import no.kristo.felles.nett.DeltDomene
import no.kristo.felles.nett.Domenebok
import no.kristo.skjold.login.Domene

/** Det delte Skjold-domenet på enheten. Reglene står i DeltDomene.kt i :felles. */
object Installasjon {
    private const val FORAN = "https://os."

    @Volatile var server = ""
        private set

    /** Domenet slik brukeren skrev det. Tomt når det ikke er lest eller ikke finnes. */
    val domene: String get() = server.removePrefix(FORAN)

    @Volatile private var lager: DeltDomene? = null

    private fun lager(ctx: Context): DeltDomene = lager ?: synchronized(this) {
        lager ?: ctx.applicationContext.let { app ->
            DeltDomene(les = { Domene.hent(app).also(::settDomene) }, skriv = { d -> Domene.lagreDomene(app, d).also { ok -> if (ok) settDomene(d) } },
                leggInn = { d -> Domene.leggInnDomene(app, d).also { ok -> if (ok) settDomene(d) } })
        }.also { lager = it }
    }

    private fun settDomene(d: String) { server = if (d.isBlank()) "" else FORAN + d }

    /** Appens domene koblet til det delte lageret. Kallene på boka skal gå utenfor hovedtråden. */
    fun bok(ctx: Context, eget: Domenebok.Lager, delbar: (String) -> String? = DeltDomene::delbart, tilEget: (String) -> String): Domenebok =
        Domenebok(lager(ctx), eget, delbar, tilEget)

    /** Domenet i en adresse appen selv har satt sammen. Null for andre adresser. */
    fun domeneI(adresse: String): String? =
        adresse.trim().lowercase().takeIf { it.startsWith(FORAN) }?.let { DeltDomene.delbart(it.removePrefix(FORAN)) }

    fun adresse(domene: String): String = FORAN + domene

    /** Egen dialog, for appen som ikke har et eget domenefelt (Huske). */
    fun velg(ctx: Context, lagret: (String) -> Unit) {
        val a = generateSequence(ctx) { (it as? ContextWrapper)?.baseContext }.filterIsInstance<Activity>().firstOrNull() ?: return
        Domene.velg(a, domene) { d ->
            if (!d.isNullOrBlank()) {
                settDomene(d)
                lagret(server)
            }
        }
    }
}
