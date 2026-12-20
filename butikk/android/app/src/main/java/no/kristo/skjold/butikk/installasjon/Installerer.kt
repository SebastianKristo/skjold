package no.kristo.skjold.butikk.installasjon

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import no.kristo.skjold.butikk.data.Butikk
import no.kristo.skjold.butikk.data.Nett
import no.kristo.skjold.butikk.kjerne.KatalogApp
import no.kristo.skjold.butikk.kjerne.Status
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Laster ned APK-ene, sjekker SHA-256 mot katalogen og gir dem til Androids pakkeinstallerer (PackageInstaller-sesjon).
 *
 * «Oppdater alle» kjører køen uten nye trykk når Android tillater det. InstallSvar håndterer
 * tilfellene der Android fortsatt krever bekreftelse, for eksempel ved førstegangsinstallasjon.
 */
class Installerer(private val ctx: Context, private val butikk: Butikk) {
    sealed interface Jobb {
        data object IKo : Jobb
        data class Laster(val andel: Float) : Jobb
        data object Installeres : Jobb
        data class Feil(val melding: String, val annenNokkel: Boolean = false) : Jobb
    }

    /** Svaret fra installereren for én sesjon. */
    data class Svar(val status: Int, val melding: String?)

    private val omraade = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val _klare = MutableStateFlow<Map<String, String>>(emptyMap())
    val klare: StateFlow<Map<String, String>> = _klare
    private data class Oppdrag(val app: KatalogApp, val bareHent: Boolean)
    private val ko = Channel<Oppdrag>(Channel.UNLIMITED)
    private val venter = ConcurrentHashMap<Int, CompletableDeferred<Svar>>()
    private val _jobber = MutableStateFlow<Map<String, Jobb>>(emptyMap())
    /** Det som skjer med hver app (nøkkel: pakkenavnet). Tomt = ingenting. */
    val jobber: StateFlow<Map<String, Jobb>> = _jobber

    private val installasjonsLaas = Mutex()

    init {
        omraade.launch { for (jobb in ko) installasjonsLaas.withLock { kjor(jobb.app, jobb.bareHent) } }
    }

    /** Har Torget lov til å installere apper? (Innstillinger → Apper → Skjold Torget → Installer ukjente apper.) */
    fun harTillatelse(): Boolean = ctx.packageManager.canRequestPackageInstalls()

    /** Åpner innstillingen «Tillat fra denne kilden» for Torget. */
    fun aapneTillatelse() {
        ctx.startActivity(
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    /** Legg appen i køen. Gjør ingenting hvis den alt er i gang. */
    @Synchronized
    fun installer(app: KatalogApp, bareHent: Boolean = false) {
        if (!app.kanInstalleres || app.sha256?.matches(Regex("[a-fA-F0-9]{64}")) != true) return
        val naa = _jobber.value[app.pakke]
        if (naa is Jobb.IKo || naa is Jobb.Laster || naa is Jobb.Installeres) return
        sett(app.pakke, Jobb.IKo)
        ko.trySend(Oppdrag(app, bareHent))
    }

    /** «Oppdater alle»: Torget selv sist (den avslutter seg selv når den oppdateres). */
    fun installerAlle(apper: List<KatalogApp>) {
        apper.sortedBy { it.selv }.forEach { installer(it) }
    }

    private fun tillatt(app: KatalogApp): Boolean {
        if (Build.VERSION.SDK_INT < 31 || !butikk.automatisk || !harTillatelse()) return false
        val pm = ctx.packageManager
        if (!Status.kanAutooppdatere(app, Butikk.lesInstallert(pm, app.pakke))) return false
        if (app.pakke == ctx.packageName) return true
        val kilde = pm.getInstallSourceInfo(app.pakke)
        val eier = if (Build.VERSION.SDK_INT >= 34) kilde.updateOwnerPackageName else null
        return (eier ?: kilde.installingPackageName) == ctx.packageName
    }

    /** WorkManager venter på Androids svar. Ingen aktivitet eller manuell reserveflyt i bakgrunnen. */
    suspend fun autooppdater(app: KatalogApp) = installasjonsLaas.withLock {
        if (!tillatt(app)) return@withLock
        synchronized(this) {
            if (jobber.value[app.pakke] != null) return@withLock
            sett(app.pakke, Jobb.Laster(0f))
        }
        val fil = File(ctx.cacheDir, "apk/auto-${app.sha256}.apk")
        try {
            fil.parentFile?.mkdirs()
            val jobb = currentCoroutineContext()
            lastNed(app, fil) { jobb.ensureActive(); check(butikk.automatisk) }
            kontrollerBygg(app, fil)
            jobb.ensureActive()
            if (!tillatt(app)) return@withLock
            sett(app.pakke, Jobb.Installeres)
            installerMedSesjon(app, fil, bakgrunn = true)
        } finally {
            fil.delete()
            glem(app.pakke)
            butikk.lesInstallerte()
        }
    }

    fun glem(pakke: String) = _jobber.update { it - pakke }

    /** Avinstaller (når nøkkelen ikke stemmer). Android spør brukeren. */
    fun avinstaller(pakke: String) {
        glem(pakke)
        @Suppress("DEPRECATION")
        ctx.startActivity(
            Intent(Intent.ACTION_UNINSTALL_PACKAGE, Uri.parse("package:$pakke")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    /** Åpne en installert app. false hvis den ikke har noe startikon. */
    fun aapne(pakke: String): Boolean {
        val pm = ctx.packageManager
        val intent = pm.getLaunchIntentForPackage(pakke) ?: pm.getLeanbackLaunchIntentForPackage(pakke) ?: return false
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
    }

    private fun sett(pakke: String, jobb: Jobb) = _jobber.update { it + (pakke to jobb) }

    private suspend fun kjor(app: KatalogApp, bareHent: Boolean) {
        var fil: File? = null
        try {
            sett(app.pakke, Jobb.Laster(0f))
            val lager = File(ctx.cacheDir, "apk").apply { mkdirs() }
            val lagret = File(lager, "${app.sha256}.apk")
            val klar = _klare.value[app.pakke] == app.sha256 && lagret.exists()
            fil = if (klar) lagret else lastNed(app, lagret)
            if (klar) {
                val sha = MessageDigest.getInstance("SHA-256")
                fil.inputStream().use { inn ->
                    val buf = ByteArray(128 * 1024)
                    while (true) {
                        val n = inn.read(buf)
                        if (n < 0) break
                        sha.update(buf, 0, n)
                    }
                }
                check(Status.hex(sha.digest()).equals(app.sha256, true)) { "Sjekksummen stemmer ikke." }
            }
            if (bareHent || app.apk.orEmpty().contains("/torget-arkiv-")) kontrollerBygg(app, fil)
            if (bareHent) {
                _klare.update { it + (app.pakke to requireNotNull(app.sha256)) }
                glem(app.pakke)
                return
            }
            _klare.update { it - app.pakke }
            sett(app.pakke, Jobb.Installeres)
            val svar = try {
                installerMedSesjon(app, fil)
            } catch (e: SecurityException) {
                // Mangler tillatelsen (eller en produsent som stenger for sesjoner): prøv den vanlige installereren.
                installerMedVisning(fil)
                null
            }
            // Den vanlige installereren (svar == null) leser fila etterpå; den ryddes bort ved neste nedlasting.
            if (svar != null) fil.delete()
            when {
                svar == null -> glem(app.pakke)
                svar.status == PackageInstaller.STATUS_SUCCESS -> glem(app.pakke)
                else -> sett(app.pakke, feil(app, svar))
            }
        } catch (e: Exception) {
            _klare.update { it - app.pakke }
            fil?.delete()
            sett(app.pakke, Jobb.Feil(e.message ?: "Noe gikk galt. Prøv igjen."))
        } finally {
            butikk.lesInstallerte()
        }
    }

    private fun feil(app: KatalogApp, svar: Svar): Jobb.Feil {
        val m = svar.melding.orEmpty()
        val annenNokkel = svar.status == PackageInstaller.STATUS_FAILURE_CONFLICT ||
            "signature" in m.lowercase() || "UPDATE_INCOMPATIBLE" in m
        return when {
            annenNokkel -> Jobb.Feil(
                "${app.navn} på telefonen er signert med en annen nøkkel. Avinstaller den én gang, så kan Torget " +
                    "installere og oppdatere den. Lokale data kan gå tapt. Ta sikkerhetskopi først.",
                annenNokkel = true,
            )
            svar.status == PackageInstaller.STATUS_FAILURE_ABORTED -> Jobb.Feil("Avbrutt.")
            svar.status == PackageInstaller.STATUS_FAILURE_STORAGE -> Jobb.Feil("Det er for lite plass på telefonen.")
            "VERSION_DOWNGRADE" in m -> Jobb.Feil("Telefonen har en nyere versjon enn den i Torget.")
            else -> Jobb.Feil("Ble ikke installert" + if (m.isNotBlank()) ": $m" else ".")
        }
    }

    @Suppress("DEPRECATION")
    private fun kontrollerBygg(app: KatalogApp, fil: File) {
        val flagg = if (Build.VERSION.SDK_INT >= 28) android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
            else android.content.pm.PackageManager.GET_SIGNATURES
        val info = ctx.packageManager.getPackageArchiveInfo(fil.path, flagg)
        check(info != null && info.packageName == app.pakke &&
            androidx.core.content.pm.PackageInfoCompat.getLongVersionCode(info) == app.versjonskode &&
            app.sertifikat in Butikk.sertifikater(info) && info.applicationInfo?.minSdkVersion?.let { it <= Build.VERSION.SDK_INT } == true
        ) { "Bygget passer ikke til appen eller Android-versjonen din." }
    }

    fun erKlar(app: KatalogApp) = _klare.value[app.pakke] == app.sha256 &&
        File(ctx.cacheDir, "apk/${app.sha256}.apk").exists()

    private fun lastNed(app: KatalogApp, fil: File, sjekk: () -> Unit = {}): File {
        fil.parentFile?.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3600_000L }
            ?.forEach { it.delete() }
        val c = Nett.aapne(app.apk!!, lesetid = 60_000)
        try {
            val total = c.contentLengthLong.takeIf { it > 0 } ?: app.storrelse
            val sha = MessageDigest.getInstance("SHA-256")
            var sist = 0f
            c.inputStream.use { inn ->
                fil.outputStream().use { ut ->
                    val buf = ByteArray(128 * 1024)
                    var sum = 0L
                    while (true) {
                        val n = inn.read(buf)
                        if (n < 0) break
                        sjekk()
                        ut.write(buf, 0, n)
                        sha.update(buf, 0, n)
                        sum += n
                        if (total > 0) {
                            val andel = (sum.toFloat() / total).coerceIn(0f, 1f)
                            if (andel - sist >= 0.01f || andel == 1f) {
                                sist = andel
                                sett(app.pakke, Jobb.Laster(andel))
                            }
                        }
                    }
                }
            }
            if (!Status.hex(sha.digest()).equals(app.sha256, ignoreCase = true)) {
                fil.delete()
                throw IllegalStateException(
                    "Fila stemmer ikke med sjekksummen (SHA-256). Et nytt bygg kan være på vei: sjekk igjen om noen minutter.",
                )
            }
        } catch (e: Exception) {
            fil.delete()
            throw e
        } finally {
            c.disconnect()
        }
        return fil
    }

    /** Skriv APK-en inn i en sesjon og vent på svaret (bekreftelsen vises av [InstallSvar]). */
    private suspend fun installerMedSesjon(app: KatalogApp, apk: File, bakgrunn: Boolean = false): Svar {
        val pi = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(app.pakke)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = pi.createSession(params)
        val svar = CompletableDeferred<Svar>()
        venter[id] = svar
        try {
            pi.openSession(id).use { s ->
                s.openWrite("${app.id}.apk", 0, apk.length()).use { ut ->
                    apk.inputStream().use { it.copyTo(ut, 256 * 1024) }
                    s.fsync(ut)
                }
                currentCoroutineContext().ensureActive()
                if (bakgrunn) check(tillatt(app))
                val flagg = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                val tilbake = PendingIntent.getBroadcast(
                    ctx, id, Intent(ctx, InstallSvar::class.java).setAction(if (bakgrunn) BAKGRUNN else HANDLING)
                        .setPackage(ctx.packageName), flagg,
                )
                s.commit(tilbake.intentSender)
            }
            if (bakgrunn) return withTimeoutOrNull(90_000L) { svar.await() } ?: run {
                runCatching { pi.abandonSession(id) }
                Svar(PackageInstaller.STATUS_FAILURE_ABORTED, null)
            }
            // Brukeren kan la bekreftelsen stå lenge. Etter 15 minutter gir vi opp å vente (sesjonen lever videre).
            return withTimeoutOrNull(15 * 60_000L) { svar.await() }
                ?: Svar(PackageInstaller.STATUS_FAILURE_ABORTED, null)
        } catch (e: Exception) {
            runCatching { pi.abandonSession(id) }
            throw e
        } finally {
            venter.remove(id)
        }
    }

    private fun installerMedVisning(apk: File) {
        val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".filer", apk)
        ctx.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    /** Kalles fra [InstallSvar]. */
    internal fun svar(sesjon: Int, svar: Svar) {
        venter[sesjon]?.complete(svar)
    }

    companion object {
        const val BAKGRUNN = "no.kristo.skjold.butikk.BAKGRUNN"
        const val HANDLING = "no.kristo.skjold.butikk.INSTALLASJON"
        @Volatile var gjeldende: Installerer? = null
    }
}
