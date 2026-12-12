package no.kristo.skjold.butikk.varsel

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import no.kristo.skjold.butikk.TorgetApp
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.kjerne.Status
import java.util.concurrent.TimeUnit

/**
 * Sjekker katalogen i bakgrunnen én gang i døgnet (når telefonen har nett) og varsler om nye versjoner av appene
 * som er installert. Samme oppdatering varsles bare én gang. Installerer ingenting selv.
 */
class SjekkArbeider(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as TorgetApp
        val butikk = app.butikk
        val katalog = try {
            butikk.hentKatalog()
        } catch (e: Exception) {
            return Result.retry()
        }
        val installert = katalog.apper.mapNotNull { a ->
            Butikk.lesInstallert(applicationContext.packageManager, a.pakke)?.let { a.pakke to it }
        }.toMap()
        val synlige = Status.synlige(katalog, butikk.erTv) + katalog.apper.filter { it.selv }
        val nye = Status.oppdateringer(synlige, installert)
        val noekkel = nye.joinToString(",") { "${it.pakke}:${it.versjonskode}" }
        if (nye.isNotEmpty() && noekkel != butikk.sistVarslet) {
            Varsler.oppdateringer(applicationContext, nye)
            butikk.sistVarslet = noekkel
        }
        return Result.success()
    }

    companion object {
        private const val NAVN = "torget-sjekk"

        fun planlegg(ctx: Context) {
            val jobb = PeriodicWorkRequestBuilder<SjekkArbeider>(24, TimeUnit.HOURS, 4, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setInitialDelay(6, TimeUnit.HOURS)
                .build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(NAVN, ExistingPeriodicWorkPolicy.KEEP, jobb)
        }
    }
}


