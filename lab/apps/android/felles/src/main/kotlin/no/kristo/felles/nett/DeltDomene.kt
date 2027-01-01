package no.kristo.felles.nett

import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/**
 * Skjold-domenet skrives én gang per enhet: den første Skjold-appen spør, de andre leser det delte lageret.
 * Bare domenet deles, aldri tilgang, økt, passord eller kontonavn. Android-delen (lageret) er Installasjon.kt i :felles-android.
 *
 * Kallene venter på svar og skal gå utenfor hovedtråden. Et lager som ikke svarer innen fristen, regnes som ukjent.
 */
class DeltDomene(
    private val fristMs: Long = 2_000,
    private val les: () -> String,
    private val skriv: (String) -> Boolean,
    private val leggInn: (String) -> Boolean = skriv,
) {
    private var pagar: CompletableFuture<String?>? = null

    /** Domenet i det delte lageret. Tomt når ingen app har skrevet det, null når lageret ikke svarer. */
    fun hent(): String? {
        // Et lager som henger får bare én ventende lesing, uansett hvor mange ganger appen spør.
        val svar = synchronized(this) {
            pagar?.takeIf { !it.isDone } ?: CompletableFuture<String?>().also { f ->
                pagar = f
                thread(isDaemon = true, name = "skjold-domene") { f.complete(runCatching(les).getOrNull()) }
            }
        }
        return runCatching { svar.get(fristMs, TimeUnit.MILLISECONDS) }.getOrNull()
    }

    /** Legger domenet i det delte lageret. Usant når det ikke kan deles. Feil vises aldri for brukeren. */
    fun lagre(domene: String): Boolean = skriv(domene, skriv)

    /** Deler et domene appen hadde fra før. Det går aldri foran et domene brukeren har skrevet i en annen app. */
    fun leggInn(domene: String): Boolean = skriv(domene, leggInn)

    private fun skriv(domene: String, med: (String) -> Boolean): Boolean {
        // En lesing som pågår legger det den fant i appens kopi. Skrivingen kommer etter, så den nye verdien blir stående.
        synchronized(this) { pagar }?.let { f -> runCatching { f.get(fristMs, TimeUnit.MILLISECONDS) } }
        return runCatching { med(domene) }.getOrDefault(false)
    }

    companion object {
        private val GYLDIG = Regex("([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}")

        /** Domenet slik brukeren skrev det, når det kan deles. Null for IP-adresse, port, sti og ugyldig verdi. */
        fun delbart(tekst: String): String? =
            tekst.trim().lowercase().removePrefix("https://").removeSuffix("/").takeIf { it.length <= 248 && GYLDIG.matches(it) }
    }
}

/**
 * Appens eget domene sammen med det delte. [eget] er det appen bruker, [sett] er det delte domenet appen sist tok stilling til.
 * Appen følger det delte når den ikke har noe eget, og når en annen app har endret det siden sist.
 */
data class Domenevalg(val eget: String, val sett: String?, val del: String? = null) {
    companion object {
        /** [delt] er null når det delte lageret er ukjent. [last]: brukeren er innlogget eller logger inn, og domenet står fast. */
        fun velg(eget: String, egetDelbart: String?, delt: String?, sett: String?, last: Boolean): Domenevalg = when {
            delt == null -> Domenevalg(eget, sett)
            delt.isEmpty() -> Domenevalg(eget, egetDelbart ?: sett, del = egetDelbart)
            last -> Domenevalg(eget, sett ?: delt)
            eget.isEmpty() -> Domenevalg(delt, delt)
            // IP-adresse eller port: brukeren har valgt noe som bare gjelder her.
            egetDelbart == null -> Domenevalg(eget, delt)
            // Første gang etter oppdateringen beholdes domenet appen alt bruker.
            sett == null -> Domenevalg(eget, delt)
            delt != sett -> Domenevalg(delt, delt)
            else -> Domenevalg(eget, sett)
        }
    }
}

/**
 * Leser og skriver appens domene og det delte i riktig rekkefølge. [delbar] gir domenet som kan deles fra appens egen verdi
 * (null når den ikke kan deles), og [tilEget] gjør et delt domene om til appens egen form.
 */
class Domenebok(
    private val delt: DeltDomene,
    private val lager: Lager,
    private val delbar: (String) -> String? = DeltDomene::delbart,
    private val tilEget: (String) -> String,
) {
    interface Lager {
        var eget: String
        var sett: String?
    }

    private var endring = 0

    /**
     * Leser det delte lageret og oppdaterer appens domene. Venter på svar. [last] spørres etter lesingen, så en innlogging som
     * startet i mellomtiden beholder domenet sitt.
     */
    fun oppdater(last: () -> Boolean): String {
        val for0 = synchronized(this) { endring }
        val svar = delt.hent()
        synchronized(this) {
            val eget = lager.eget
            // Brukeren skrev et nytt domene mens vi leste: det gjelder.
            if (for0 != endring) return eget
            val valg = Domenevalg.velg(eget, delbar(eget), svar, lager.sett, last())
            if (valg.eget != eget) lager.eget = tilEget(valg.eget)
            if (valg.sett != lager.sett) lager.sett = valg.sett
            valg.del?.let(delt::leggInn)
            return lager.eget
        }
    }

    /** Brukeren skrev eller endret domenet. Det lagres i appen, og i det delte lageret når det kan deles. */
    fun skriv(eget: String) {
        synchronized(this) {
            endring++
            lager.eget = eget
            val d = delbar(eget) ?: return
            if (delt.lagre(d)) lager.sett = d
        }
    }
}
