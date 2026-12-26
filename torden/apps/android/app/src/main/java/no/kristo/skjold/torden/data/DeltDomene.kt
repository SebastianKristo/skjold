package no.kristo.skjold.torden.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.withTimeoutOrNull

/* ---------------- Skjold Torden: domenet som deles mellom Skjold-appene ----------------
   Reglene fra SKJOLD-DOMENE-23, uten Android-klasser så de kan testes. Selve det delte lageret er den felles modulen
   (no.kristo.skjold.login.Domene). Bare domenet deles, aldri tilgang, økt, passord eller navn. */

internal object DeltDomene {
    /** Så lenge venter appen på det delte lageret før den regner domenet som ukjent. */
    const val FRIST_MS = 2_000L
    private val rent = Regex("([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}")

    /** Bare rene domenenavn kan deles. En IP-adresse eller et domene med port blir i appen. */
    fun kanDeles(domene: String) = domene.length <= 248 && rent.matches(domene.lowercase())

    /** [domene] er det appen skal bruke. [del] betyr at det delte lageret er tomt og skal få appens domene. */
    data class Valg(val domene: String, val del: Boolean)

    /**
     * Det delte domenet gjelder: det er det siste brukeren skrev i en av appene. Har appen en adresse som ikke kan
     * deles, beholder den sin egen. [delt] er null når lageret ikke svarte, og da skrives ingenting.
     */
    fun velg(eget: String, delt: String?): Valg = when {
        delt == null -> Valg(eget, false)
        eget.isNotEmpty() && !kanDeles(eget) -> Valg(eget, false)
        kanDeles(delt) -> Valg(if (delt.equals(eget, ignoreCase = true)) eget else delt, false)
        else -> Valg(eget, eget.isNotEmpty())
    }

    /** De to måtene å skrive på i det delte lageret (Domene.lagreDomene og Domene.leggInnDomene). */
    interface Lager {
        /** Brukeren skrev domenet nå. Det går foran det de andre appene har. */
        fun lagre(domene: String)
        /** Appen hadde domenet fra før. Det går aldri foran noe brukeren har skrevet. */
        fun leggInn(domene: String)
    }

    /** Et domene appen hadde fra før ([fraFor]), får aldri nytt tidspunkt. Ellers kan det overstyre et nyere. */
    fun skriv(lager: Lager, domene: String, fraFor: Boolean) {
        if (!kanDeles(domene)) return
        try { if (fraFor) lager.leggInn(domene) else lager.lagre(domene) } catch (_: RuntimeException) { }
    }

    /** Starter lesingen i [scope]. Den kan ikke avbrytes, så den som venter, må selv ha en frist ([vent]). */
    fun les(scope: CoroutineScope, hent: () -> String?): Deferred<String?> =
        scope.async { try { hent().orEmpty() } catch (_: RuntimeException) { null } }

    /** Null når det delte lageret ikke svarte innen fristen, eller ga en feil. */
    suspend fun vent(oppslag: Deferred<String?>, frist: Long = FRIST_MS): String? = withTimeoutOrNull(frist) { oppslag.await() }
}
