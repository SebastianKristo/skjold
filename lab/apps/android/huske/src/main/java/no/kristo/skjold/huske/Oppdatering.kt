package no.kristo.skjold.huske

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.kristo.felles.nett.openSikker
import org.json.JSONObject
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/*
 * Huske oppdaterer seg selv fra Skjold Torget-katalogen (butikk-latest/katalog.json, laget av butikk-katalog.yml fra APK-ene i
 * «lab-android-latest»). Appen ser etter sin egen pakke, sammenligner versionCode, laster ned APK-en, sjekker SHA-256 mot
 * katalogen og at signeringssertifikatet er det samme som den installerte appen, og installerer med PackageInstaller.
 * Én gang i døgnet sjekker WorkManager og varsler om ny versjon. Torget kan også oppdatere Huske.
 */
data class NyVersjon(val versjon: String, val kode: Long, val apk: String, val sha256: String, val storrelse: Long)

object Oppdatering {
    const val KATALOG = "https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/katalog.json"
    private const val ARBEID = "huske-oppdatering"
    private const val KANAL = "huske-oppdatering"

    /** idle | sjekker | ingen | ny | laster | klar | installerer | feil */
    var fase by mutableStateOf("idle")
    var ny by mutableStateOf<NyVersjon?>(null)
    var andel by mutableFloatStateOf(0f)
    var melding by mutableStateOf("")
    private var apk: File? = null

    @Suppress("DEPRECATION")
    fun versjonskode(ctx: Context): Long = runCatching {
        val pi = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
        if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()
    }.getOrDefault(0L)

    fun versjon(ctx: Context): String = runCatching { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName }.getOrNull() ?: "?"

    /** Leser katalogen. Returnerer den nye versjonen når den er nyere enn den installerte. */
    suspend fun sjekk(ctx: Context, stille: Boolean = false): NyVersjon? = withContext(Dispatchers.IO) {
        if (!stille) fase = "sjekker"
        try {
            val c = URL(KATALOG).openSikker()
            c.connectTimeout = 15_000; c.readTimeout = 15_000; c.instanceFollowRedirects = true
            val tekst = try { if (c.responseCode >= 400) throw java.io.IOException("Fikk ikke tak i katalogen (${c.responseCode}).") else c.inputStream.bufferedReader().readText() } finally { c.disconnect() }
            val app = JSONObject(tekst).optJSONArray("apper").objekter().find { it.optString("pakke") == ctx.packageName }
            val v = app?.let { NyVersjon(it.optString("versjon"), it.optLong("versjonskode"), it.optString("apk"), it.optString("sha256").lowercase(), it.optLong("storrelse")) }
            if (v != null && v.kode > versjonskode(ctx) && v.apk.startsWith("https://") && v.sha256.length == 64) { ny = v; fase = "ny"; v }
            else { if (!stille) fase = "ingen"; null }
        } catch (e: Exception) {
            if (!stille) { fase = "feil"; melding = e.message ?: "Fikk ikke kontakt." }
            null
        }
    }

    /** Laster ned og sjekker APK-en. true = klar til å installere. */
    suspend fun lastNed(ctx: Context): Boolean = withContext(Dispatchers.IO) {
        val v = ny ?: return@withContext false
        fase = "laster"; andel = 0f
        val f = File(File(ctx.cacheDir, "oppdatering").apply { mkdirs() }, "SkjoldHuske.apk")
        f.delete()
        try {
            val c = URL(v.apk).openSikker()
            c.connectTimeout = 15_000; c.readTimeout = 30_000; c.instanceFollowRedirects = true
            val md = MessageDigest.getInstance("SHA-256")
            try {
                if (c.responseCode >= 400) throw java.io.IOException("Nedlastingen feilet (${c.responseCode}).")
                val total = c.contentLengthLong.takeIf { it > 0 } ?: v.storrelse
                c.inputStream.use { inn ->
                    f.outputStream().use { ut ->
                        val buf = ByteArray(64 * 1024)
                        var sum = 0L
                        while (true) {
                            val n = inn.read(buf)
                            if (n < 0) break
                            ut.write(buf, 0, n); md.update(buf, 0, n); sum += n
                            if (total > 0) andel = (sum.toFloat() / total).coerceIn(0f, 1f)
                        }
                    }
                }
            } finally { c.disconnect() }
            val sha = md.digest().joinToString("") { "%02x".format(it) }
            if (sha != v.sha256 || !sammeSignatur(ctx, f)) { f.delete(); fase = "feil"; melding = "Oppdateringen kunne ikke bekreftes og ble slettet."; return@withContext false }
            apk = f; fase = "klar"; true
        } catch (e: Exception) {
            f.delete(); fase = "feil"; melding = e.message ?: "Nedlastingen stoppet."; false
        }
    }

    private fun hash(b: ByteArray) = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

    @Suppress("DEPRECATION")
    private fun sammeSignatur(ctx: Context, f: File): Boolean = runCatching {
        val pm = ctx.packageManager
        if (Build.VERSION.SDK_INT >= 28) {
            val a = pm.getPackageArchiveInfo(f.path, PackageManager.GET_SIGNING_CERTIFICATES) ?: return false
            if (a.packageName != ctx.packageName) return false
            val deres = a.signingInfo?.apkContentsSigners?.map { hash(it.toByteArray()) }?.toSet() ?: return false
            val mine = pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo?.apkContentsSigners?.map { hash(it.toByteArray()) }?.toSet() ?: return false
            deres.isNotEmpty() && deres == mine
        } else {
            val a = pm.getPackageArchiveInfo(f.path, PackageManager.GET_SIGNATURES) ?: return false
            if (a.packageName != ctx.packageName) return false
            val deres = a.signatures?.map { hash(it.toByteArray()) }?.toSet() ?: return false
            val mine = pm.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES).signatures?.map { hash(it.toByteArray()) }?.toSet() ?: return false
            deres.isNotEmpty() && deres == mine
        }
    }.getOrDefault(false)

    fun kanInstallere(ctx: Context) = ctx.packageManager.canRequestPackageInstalls()

    fun apneTillatelse(ctx: Context) {
        runCatching { ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }

    suspend fun installer(ctx: Context) {
        val f = apk ?: return
        if (!kanInstallere(ctx)) { apneTillatelse(ctx); return }
        fase = "installerer"
        val ok = withContext(Dispatchers.IO) {
            runCatching {
                val pi = ctx.packageManager.packageInstaller
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(ctx.packageName); setSize(f.length()) }
                val id = pi.createSession(params)
                pi.openSession(id).use { s ->
                    s.openWrite("huske.apk", 0, f.length()).use { ut -> f.inputStream().use { it.copyTo(ut) }; s.fsync(ut) }
                    val flagg = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                    s.commit(PendingIntent.getBroadcast(ctx, id, Intent(ctx, InstallasjonMottaker::class.java).setPackage(ctx.packageName), flagg).intentSender)
                }
                true
            }.getOrDefault(false)
        }
        if (!ok) { fase = "feil"; melding = "Kunne ikke starte installasjonen." }
    }

    fun planlegg(ctx: Context) {
        runCatching {
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(ARBEID, ExistingPeriodicWorkPolicy.KEEP,
                PeriodicWorkRequestBuilder<OppdateringArbeider>(24, TimeUnit.HOURS)
                    .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED).build()).build())
        }
    }

    @SuppressLint("MissingPermission") // Varsler.kanVise() sjekker tillatelsen først
    fun varsle(ctx: Context, v: NyVersjon) {
        if (!Varsler.kanVise(ctx)) return
        val p = ctx.getSharedPreferences("huske", Context.MODE_PRIVATE)
        if (p.getLong("varslet_kode", 0L) == v.kode) return // samme versjon varsles bare én gang
        p.edit().putLong("varslet_kode", v.kode).apply()
        if (Build.VERSION.SDK_INT >= 26) ctx.getSystemService(NotificationManager::class.java)?.createNotificationChannel(NotificationChannel(KANAL, "Oppdateringer", NotificationManager.IMPORTANCE_DEFAULT))
        val open = Intent(Intent.ACTION_VIEW, Uri.parse("huske://oppdatering"), ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val pi = PendingIntent.getActivity(ctx, 9101, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(ctx, KANAL).setSmallIcon(R.drawable.ic_huske_varsel).setContentTitle("Huske ${v.versjon} er klar")
            .setContentText("Trykk for å oppdatere").setAutoCancel(true).setContentIntent(pi).build()
        runCatching { NotificationManagerCompat.from(ctx).notify("huske-oppdatering", 1, n) }
    }
}

class InstallasjonMottaker : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val st = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            val bekreft: Intent? = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_INTENT)
            if (bekreft != null) runCatching { context.startActivity(bekreft.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            return
        }
        Oppdatering.fase = if (st == PackageInstaller.STATUS_SUCCESS) "idle" else "klar"
        if (st != PackageInstaller.STATUS_SUCCESS && st != PackageInstaller.STATUS_FAILURE_ABORTED)
            Oppdatering.melding = "Installasjonen ble ikke fullført" + (intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)?.let { ": $it" } ?: ".")
    }
}

class OppdateringArbeider(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        Oppdatering.sjekk(applicationContext, stille = true)?.let { Oppdatering.varsle(applicationContext, it) }
        return Result.success()
    }
}
