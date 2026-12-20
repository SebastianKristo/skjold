package no.kristo.skjold.butikk.varsel

import android.content.Context
import android.net.ConnectivityManager
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import no.kristo.skjold.butikk.TorgetApp
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.kjerne.Status
import java.util.concurrent.TimeUnit

/** Installer bare på nett uten datatak. Varsle om det som fortsatt må gjøres manuelt. */
class SjekkArbeider(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val app = applicationContext as TorgetApp
        val butikk = app.butikk
        val katalog = try {
            butikk.hentKatalog()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            return@withContext Result.retry()
        }
        val synlige = (Status.synlige(katalog, butikk.erTv) + katalog.apper.filter { it.selv })
            .distinctBy { it.pakke }.sortedBy { it.pakke == app.packageName }
        fun oppdateringer() = Status.oppdateringer(synlige, synlige.mapNotNull { a ->
            Butikk.lesInstallert(app.packageManager, a.pakke)?.let { a.pakke to it }
        }.toMap())

        if (butikk.automatisk && app.installerer.harTillatelse()) {
            val nett = app.getSystemService(ConnectivityManager::class.java)
            for (a in oppdateringer()) {
                ensureActive()
                if (!butikk.automatisk || nett.isActiveNetworkMetered) break
                try {
                    app.installerer.autooppdater(a)
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    // En feil på én app skal ikke blokkere resten. Sjekk det som gjenstår til slutt.
                }
            }
        }
        ensureActive()
        val nye = oppdateringer()
        val noekkel = nye.joinToString(",") { "${it.pakke}:${it.versjonskode}" }
        if (nye.isEmpty()) {
            Varsler.fjern(app)
            butikk.sistVarslet = ""
        } else if (noekkel != butikk.sistVarslet && Varsler.kanVarsle(app)) {
            Varsler.oppdateringer(app, nye)
            butikk.sistVarslet = noekkel
        }
        Result.success()
    }

    companion object {
        private const val NAVN = "torget-sjekk"

        fun planlegg(ctx: Context) {
            val auto = (ctx.applicationContext as TorgetApp).butikk.automatisk
            val jobb = PeriodicWorkRequestBuilder<SjekkArbeider>(if (auto) 2L else 24L, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder()
                    .setRequiredNetworkType(if (auto) NetworkType.UNMETERED else NetworkType.CONNECTED)
                    .setRequiresStorageNotLow(auto)
                    .build())
                .build()
            // Oppgrader også den gamle døgnjobben på telefoner som allerede har Torget.
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(NAVN, ExistingPeriodicWorkPolicy.UPDATE, jobb)
        }
    }
}
