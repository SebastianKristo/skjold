package no.kristo.skjold.nettleser.oppdatering

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import no.kristo.skjold.nettleser.data.Lager
import no.kristo.skjold.nettleser.kjerne.Krypto.hex
import no.kristo.skjold.nettleser.kjerne.Versjonsinfo
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Oppdatering inne i appen.
 *
 * Arbeidsflyten .github/workflows/nettleser-android.yml legger SkjoldBifrost.apk og versjon.json i utgivelsen
 * «nettleser-android-latest». Appen leser versjon.json, sammenligner versjonskoden med sin egen, laster ned APK-en,
 * sjekker SHA-256 og gir den til Androids pakkeinstallerer (PackageInstaller). Android spør én gang om Skjold Bifrost
 * får installere apper, og så «Vil du oppdatere?». Alle Skjold-appene signeres med samme nøkkel, så den nye versjonen
 * legger seg over den gamle med faner, bokmerker og kobling i behold.
 */
class Oppdaterer(private val ctx: Context, private val lager: Lager) {
    sealed interface Tilstand {
        data object Ukjent : Tilstand
        data object Sjekker : Tilstand
        data object Nyeste : Tilstand
        data class Klar(val info: Versjonsinfo) : Tilstand
        data class Laster(val info: Versjonsinfo, val andel: Float) : Tilstand
        data class TrengerTillatelse(val info: Versjonsinfo) : Tilstand
        data class Installerer(val info: Versjonsinfo) : Tilstand
        data class Feil(val melding: String, val info: Versjonsinfo? = null) : Tilstand
    }

    private val omraade = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val _tilstand = MutableStateFlow<Tilstand>(Tilstand.Ukjent)
    val tilstand: StateFlow<Tilstand> = _tilstand

    val installertKode: Long = try {
        PackageInfoCompat.getLongVersionCode(ctx.packageManager.getPackageInfo(ctx.packageName, 0))
    } catch (e: Exception) { 0 }

    val installertNavn: String = try {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName ?: "?"
    } catch (e: Exception) { "?" }

    /** Ved oppstart: sjekk hvis det er mer enn 6 timer siden sist. */
    fun sjekkHvisLengeSiden() {
        if (System.currentTimeMillis() - lager.sistOppdateringssjekk > 6 * 3600_000L) sjekk()
    }

    fun sjekk() {
        val naa = _tilstand.value
        if (naa is Tilstand.Sjekker || naa is Tilstand.Laster || naa is Tilstand.Installerer) return
        _tilstand.value = Tilstand.Sjekker
        omraade.launch {
            _tilstand.value = try {
                val c = hent(Versjonsinfo.ADRESSE)
                val tekst = try { c.inputStream.readBytes().toString(Charsets.UTF_8) } finally { c.disconnect() }
                lager.sistOppdateringssjekk = System.currentTimeMillis()
                val info = Versjonsinfo.les(tekst) ?: throw IllegalStateException("versjon.json ser feil ut")
                if (info.erNyereEnn(installertKode)) Tilstand.Klar(info) else Tilstand.Nyeste
            } catch (e: Exception) {
                Tilstand.Feil(e.message ?: "Fikk ikke sjekket etter oppdatering")
            }
        }
    }

    /** Last ned, sjekk SHA-256 og installer. Trenger appen tillatelse først, åpnes innstillingen for det. */
    fun installer() {
        val info = when (val t = _tilstand.value) {
            is Tilstand.Klar -> t.info
            is Tilstand.TrengerTillatelse -> t.info
            is Tilstand.Feil -> t.info ?: return
            else -> return
        }
        if (Build.VERSION.SDK_INT >= 26 && !ctx.packageManager.canRequestPackageInstalls()) {
            _tilstand.value = Tilstand.TrengerTillatelse(info)
            ctx.startActivity(
                Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            return
        }
        _tilstand.value = Tilstand.Laster(info, 0f)
        omraade.launch {
            try {
                val apk = lastNed(info)
                _tilstand.value = Tilstand.Installerer(info)
                try {
                    installerMedPakkeinstallerer(apk)
                } catch (e: Exception) {
                    // Reservevei: åpne APK-en med installereren (FileProvider).
                    installerMedVisning(apk)
                }
            } catch (e: Exception) {
                _tilstand.value = Tilstand.Feil(e.message ?: "Oppdateringen feilet", info)
            }
        }
    }

    /** Kalles fra [OppdateringMottaker] når installereren er ferdig eller feilet. */
    internal fun ferdig(feil: String?) {
        val info = (_tilstand.value as? Tilstand.Installerer)?.info
        _tilstand.value = if (feil == null) Tilstand.Nyeste else Tilstand.Feil(feil, info)
    }

    private fun hent(adresse: String): HttpURLConnection {
        // GitHub sender videre til lagringen sin (en annen vert, også https). HttpURLConnection følger det selv.
        val c = URL(adresse).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.useCaches = false
        c.setRequestProperty("User-Agent", "Skjold-Bifrost-Android")
        val kode = c.responseCode
        if (kode != 200) throw IllegalStateException(if (kode == 404) "Fant ingen utgivelse ennå" else "GitHub svarte $kode")
        return c
    }

    private fun lastNed(info: Versjonsinfo): File {
        val mappe = File(ctx.cacheDir, "oppdatering").apply { mkdirs() }
        mappe.listFiles()?.forEach { it.delete() }
        val fil = File(mappe, "SkjoldBifrost.apk")
        val c = hent(info.apk)
        try {
            val total = c.contentLengthLong
            val sha = MessageDigest.getInstance("SHA-256")
            c.inputStream.use { inn ->
                fil.outputStream().use { ut ->
                    val buf = ByteArray(64 * 1024)
                    var sum = 0L
                    while (true) {
                        val n = inn.read(buf)
                        if (n < 0) break
                        ut.write(buf, 0, n)
                        sha.update(buf, 0, n)
                        sum += n
                        if (total > 0) _tilstand.value = Tilstand.Laster(info, (sum.toFloat() / total).coerceIn(0f, 1f))
                    }
                }
            }
            if (sha.digest().hex() != info.sha256) {
                fil.delete()
                throw IllegalStateException("APK-en stemmer ikke med sjekksummen (SHA-256). Prøv igjen.")
            }
        } finally {
            c.disconnect()
        }
        return fil
    }

    private fun installerMedPakkeinstallerer(apk: File) {
        val pi = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(ctx.packageName)
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = pi.createSession(params)
        pi.openSession(id).use { s ->
            s.openWrite("SkjoldBifrost.apk", 0, apk.length()).use { ut ->
                apk.inputStream().use { it.copyTo(ut) }
                s.fsync(ut)
            }
            val flagg = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val svar = PendingIntent.getBroadcast(
                ctx, id, Intent(ctx, OppdateringMottaker::class.java).setAction(HANDLING).setPackage(ctx.packageName), flagg,
            )
            s.commit(svar.intentSender)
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

    companion object {
        const val HANDLING = "no.kristo.skjold.nettleser.OPPDATERING"
        /** Settes av BifrostApp, så mottakeren kan melde fra. */
        @Volatile var gjeldende: Oppdaterer? = null
    }
}

/** Svar fra pakkeinstallereren: be brukeren bekrefte, eller si hvorfor det feilet. */
class OppdateringMottaker : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val bekreft = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                bekreft?.let { ctx.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
            }
            PackageInstaller.STATUS_SUCCESS -> Oppdaterer.gjeldende?.ferdig(null)
            else -> {
                val melding = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""
                val tekst = when {
                    intent.getIntExtra(PackageInstaller.EXTRA_STATUS, 0) == PackageInstaller.STATUS_FAILURE_ABORTED -> "Oppdateringen ble avbrutt"
                    "signature" in melding.lowercase() || "conflict" in melding.lowercase() ->
                        "Den nye versjonen er signert med en annen nøkkel. Avinstaller Skjold Bifrost én gang og installer den på nytt."
                    else -> "Oppdateringen ble ikke installert" + if (melding.isNotBlank()) ": $melding" else ""
                }
                Oppdaterer.gjeldende?.ferdig(tekst)
                Toast.makeText(ctx, tekst, Toast.LENGTH_LONG).show()
            }
        }
    }
}
