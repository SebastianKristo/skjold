package no.kristo.skjold.butikk.kjerne

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withTimeoutOrNull
import java.io.IOException

/**
 * Hvor Torget henter katalogen: fra skjold-os-apper og fra skjold («butikk-latest»), samtidig. De slås sammen app for
 * app, så en katalog som er nede, gammel eller ufullstendig ikke stopper oppdateringene av appene eller av Torget selv.
 *
 * APK-ene kan ligge i begge repoene. De kontrolleres likt uansett hvilken katalog de kom fra (sjekksum, pakkenavn,
 * versjonskode og sertifikat).
 */
object Katalogkilde {
    const val APPER = "https://github.com/SebastianKristo/skjold-os-apper/releases/download/torget/katalog.json"
    const val SKJOLD = "https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/katalog.json"

    /** Så lenge får hver kilde på seg. */
    const val GRENSE_MS = 30_000L

    /** Så lenge ventes det på den andre når den ene har svart. */
    const val NAADE_MS = 8_000L

    /**
     * Henter begge og slår dem sammen. [last] henter teksten og kaster ved nettfeil eller annen status enn 200, og må
     * kunne avbrytes mens den venter. Svarer bare én, brukes den. Når begge svikter, kastes feilen fra skjold.
     * Avbrudd kastes videre.
     */
    suspend fun hent(grense: Long = GRENSE_MS, naade: Long = NAADE_MS, last: suspend (String) -> String): Katalog = coroutineScope {
        val apper = async { prov(APPER, grense, last) }
        val skjold = async { prov(SKJOLD, grense, last) }
        val appeneForst = select {
            apper.onAwait { true }
            skjold.onAwait { false }
        }
        val (forste, andre) = if (appeneForst) apper to skjold else skjold to apper
        if (forste.await().isSuccess) withTimeoutOrNull(naade) { andre.await() } else andre.await()

        val fraApper = if (apper.isCompleted) apper.await() else treg()
        val fraSkjold = if (skjold.isCompleted) skjold.await() else treg()
        apper.cancel()
        skjold.cancel()
        val a = fraApper.getOrNull()
        val s = fraSkjold.getOrNull()
        when {
            a != null && s != null -> slaaSammen(a, s)
            a != null || s != null -> (a ?: s)!!.let { it.copy(apper = it.apper.distinctBy { app -> app.id }) }
            else -> throw fraSkjold.exceptionOrNull()!!
        }
    }

    private fun treg() = Result.failure<Katalog>(IOException("GitHub svarte ikke. Prøv igjen."))

    private suspend fun prov(adresse: String, grense: Long, last: suspend (String) -> String): Result<Katalog> = try {
        val tekst = withTimeoutOrNull(grense) { last(adresse) }
        val katalog = tekst?.let(Katalog::les)?.takeIf { it.apper.isNotEmpty() }
        when {
            tekst == null -> treg()
            katalog == null -> Result.failure(IllegalStateException("Katalogen ser feil ut. Prøv igjen senere."))
            else -> Result.success(katalog)
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Result.failure(e)
    }

    /**
     * Slår sammen per app-id. Høyest versjonskode vinner, og [apper] ved likhet. En oppføring velges alltid hel.
     * Har de to forskjellig pakkenavn eller sertifikat for samme app, brukes den fra [skjold]. Rekkefølgen er den i
     * [apper], med dem som bare finnes i [skjold] til slutt.
     */
    fun slaaSammen(apper: Katalog, skjold: Katalog): Katalog {
        val iSkjold = skjold.apper.distinctBy { it.id }
        val etterId = iSkjold.associateBy { it.id }
        val pakker = iSkjold.map { it.pakke }.toSet()
        val forst = apper.apper.distinctBy { it.id }.mapNotNull { ny ->
            val kjent = etterId[ny.id]
            when {
                // En ny id kan ikke ta over pakkenavnet til en app skjold kjenner under en annen id.
                kjent == null -> ny.takeIf { it.pakke !in pakker }
                avvik(ny, kjent) || kjent.versjonskode > ny.versjonskode -> kjent
                else -> ny
            }
        }
        val valgt = forst.map { it.id }.toSet()
        return apper.copy(apper = forst + iSkjold.filter { it.id !in valgt })
    }

    /** En app som ikke er utgitt i skjold ennå («Kommer»), har ikke noe sertifikat å avvike fra. */
    private fun avvik(ny: KatalogApp, kjent: KatalogApp): Boolean {
        if (ny.pakke != kjent.pakke) return true
        if (kjent.sertifikat.isNullOrBlank() && !kjent.kanInstalleres) return false
        return !ny.sertifikat.orEmpty().equals(kjent.sertifikat.orEmpty(), ignoreCase = true)
    }
}
