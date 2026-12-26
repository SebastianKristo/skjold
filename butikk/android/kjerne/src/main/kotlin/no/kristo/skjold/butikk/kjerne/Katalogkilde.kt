package no.kristo.skjold.butikk.kjerne

import kotlinx.coroutines.CancellationException

/**
 * Hvor Torget henter katalogen. Hovedadressen er appkatalogen i skjold-os-apper. Svikter den, brukes katalogen i
 * skjold («butikk-latest») som reserve, så en feil ett sted ikke stopper oppdateringene. Begge har samme format.
 *
 * APK-ene kan ligge i begge repoene. De kontrolleres likt uansett hvilken katalog de kom fra (sjekksum, pakkenavn,
 * versjonskode og sertifikat).
 */
object Katalogkilde {
    const val HOVED = "https://github.com/SebastianKristo/skjold-os-apper/releases/download/torget/katalog.json"
    const val RESERVE = "https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/katalog.json"

    /** Katalogen og teksten den ble lest fra (kopien på telefonen lagres som den kom). */
    data class Hentet(val katalog: Katalog, val tekst: String)

    /**
     * Prøver hovedadressen og så reserven. [last] henter teksten og kaster ved nettfeil eller annen status enn 200.
     * En katalog uten apper regnes som ugyldig. Når begge svikter, kastes feilen fra reserven, med den første som
     * vedlegg. Avbrudd kastes videre med en gang.
     */
    suspend fun hent(last: suspend (String) -> String): Hentet = try {
        prov(HOVED, last)
    } catch (e: CancellationException) {
        throw e
    } catch (forste: Exception) {
        try {
            prov(RESERVE, last)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (e !== forste) e.addSuppressed(forste)
            throw e
        }
    }

    private suspend fun prov(adresse: String, last: suspend (String) -> String): Hentet {
        val tekst = last(adresse)
        val katalog = Katalog.les(tekst)?.takeIf { it.apper.isNotEmpty() }
            ?: throw IllegalStateException("Katalogen ser feil ut. Prøv igjen senere.")
        return Hentet(katalog, tekst)
    }
}
