package no.kristo.skjold.butikk.data

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import androidx.core.content.pm.PackageInfoCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import no.kristo.skjold.butikk.kjerne.Installert
import no.kristo.skjold.butikk.kjerne.Katalog
import no.kristo.skjold.butikk.kjerne.Katalogkilde
import no.kristo.skjold.butikk.kjerne.Status
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Katalogen (fra GitHub, se [Katalogkilde], med en kopi på telefonen så lista vises uten nett) og hva som er
 * installert (PackageManager, med versjonskode og signeringssertifikat).
 */
class Butikk(private val ctx: Context) {
    data class Tilstand(
        val katalog: Katalog? = null,
        val installert: Map<String, Installert> = emptyMap(),
        val henter: Boolean = false,
        val feil: String? = null,
        val sistSjekket: Long = 0,
    )

    private val omraade = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lager = ctx.getSharedPreferences("torget", Context.MODE_PRIVATE)
    private val kopi = File(ctx.filesDir, "katalog.json")
    private val _tilstand = MutableStateFlow(
        Tilstand(
            katalog = runCatching { Katalog.les(kopi.readText()) }.getOrNull(),
            sistSjekket = lager.getLong("sistSjekket", 0),
        ),
    )
    val tilstand: StateFlow<Tilstand> = _tilstand

    /** Android TV (eller Google TV): da vises TV-appene. */
    val erTv: Boolean =
        (ctx.resources.configuration.uiMode and Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION

    var spurtOmVarsler: Boolean
        get() = lager.getBoolean("spurtOmVarsler", false)
        set(v) = lager.edit().putBoolean("spurtOmVarsler", v).apply()

    var automatisk: Boolean
        get() = Build.VERSION.SDK_INT >= 31 && lager.getBoolean("automatisk", true)
        set(v) = lager.edit().putBoolean("automatisk", v).apply()

    /** Hva vi sist varslet om (pakke:versjonskode), så samme oppdatering ikke varsles hver dag. */
    var sistVarslet: String
        get() = lager.getString("sistVarslet", "") ?: ""
        set(v) = lager.edit().putString("sistVarslet", v).apply()

    init {
        lesInstallerte()
    }

    /** Hent katalogen på nytt (knappen «Sjekk nå», ved oppstart og når appen kommer fram igjen). */
    fun hent() {
        if (_tilstand.value.henter) return
        _tilstand.update { it.copy(henter = true, feil = null) }
        omraade.launch {
            val resultat = runCatching { hentKatalog() }
            lesInstallerte(resultat.getOrNull() ?: _tilstand.value.katalog)
            _tilstand.update { t ->
                resultat.fold(
                    onSuccess = { t.copy(katalog = it, henter = false, feil = null, sistSjekket = System.currentTimeMillis()) },
                    onFailure = { t.copy(henter = false, feil = feiltekst(it)) },
                )
            }
        }
    }

    /** Hent hvis det er mer enn ti minutter siden sist (når appen kommer fram igjen). */
    fun hentHvisGammel() {
        if (System.currentTimeMillis() - _tilstand.value.sistSjekket > 10 * 60_000L || _tilstand.value.katalog == null) hent()
    }

    /** Hent begge katalogene, slå dem sammen og lagre en kopi. Brukes også av bakgrunnssjekken og selvoppdateringen. */
    suspend fun hentKatalog(): Katalog = withContext(Dispatchers.IO) {
        val katalog = Katalogkilde.hent { adresse ->
            // Et nettkall kan ikke avbrytes mens det venter. Derfor går det for seg selv, så en treg kilde kan
            // forlates. Kallet stopper da ved neste lesing eller når nettet gir opp.
            val kall = omraade.async { lesTekst(adresse) }
            try { kall.await() } finally { kall.cancel() }
        }
        kopi.writeText(Katalog.skriv(katalog))
        lager.edit().putLong("sistSjekket", System.currentTimeMillis()).apply()
        katalog
    }

    private suspend fun lesTekst(adresse: String): String {
        val c = Nett.aapne(adresse)
        try {
            val ut = ByteArrayOutputStream()
            val buf = ByteArray(32 * 1024)
            c.inputStream.use { inn ->
                while (true) {
                    currentCoroutineContext().ensureActive()
                    val n = inn.read(buf)
                    if (n < 0) break
                    ut.write(buf, 0, n)
                }
            }
            return ut.toString("UTF-8")
        } finally {
            c.disconnect()
        }
    }

    /** Les versjonskode og sertifikat for alle appene i katalogen (og Torget selv). */
    fun lesInstallerte(katalog: Katalog? = _tilstand.value.katalog) {
        val pakker = (katalog?.apper?.map { it.pakke } ?: emptyList()) + ctx.packageName
        val kart = pakker.distinct().mapNotNull { p -> lesInstallert(ctx.packageManager, p)?.let { p to it } }.toMap()
        _tilstand.update { it.copy(installert = kart) }
    }

    private fun feiltekst(e: Throwable): String = when (e) {
        is java.net.UnknownHostException -> "Ingen kontakt med GitHub. Sjekk nettet og prøv igjen."
        is java.net.SocketTimeoutException -> "GitHub svarte ikke. Prøv igjen."
        else -> e.message ?: "Fikk ikke hentet katalogen."
    }

    companion object {
        fun lesInstallert(pm: PackageManager, pakke: String): Installert? = try {
            @Suppress("DEPRECATION")
            val flagg = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
            val info: PackageInfo = if (Build.VERSION.SDK_INT >= 33) {
                pm.getPackageInfo(pakke, PackageManager.PackageInfoFlags.of(flagg.toLong()))
            } else {
                pm.getPackageInfo(pakke, flagg)
            }
            Installert(
                versjonskode = PackageInfoCompat.getLongVersionCode(info),
                versjon = info.versionName,
                sertifikater = sertifikater(info),
            )
        } catch (e: PackageManager.NameNotFoundException) {
            null
        }

        /** SHA-256 av signeringssertifikatene, som apksigner skriver dem (og som i katalogen). */
        @Suppress("DEPRECATION")
        internal fun sertifikater(info: PackageInfo): Set<String> {
            val signaturer = if (Build.VERSION.SDK_INT >= 28) {
                val s = info.signingInfo ?: return emptySet()
                if (s.hasMultipleSigners()) s.apkContentsSigners else s.signingCertificateHistory
            } else {
                info.signatures
            } ?: return emptySet()
            return signaturer.map { Status.hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray())) }.toSet()
        }
    }
}

/** Felles for nedlastingene fra GitHub. */
object Nett {
    fun aapne(adresse: String, lesetid: Int = 30_000): HttpURLConnection {
        // GitHub sender videre til lagringen sin (en annen vert, også https). HttpURLConnection følger det selv.
        val c = URL(adresse).openConnection() as HttpURLConnection
        c.connectTimeout = 15_000
        c.readTimeout = lesetid
        c.useCaches = false
        c.setRequestProperty("User-Agent", "Skjold-Torget-Android")
        val kode = c.responseCode
        if (kode != 200) {
            c.disconnect()
            throw IllegalStateException(if (kode == 404) "Fant ikke fila på GitHub ennå." else "GitHub svarte $kode.")
        }
        return c
    }
}
