package no.kristo.skjold.butikk.konto

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import android.net.http.X509TrustManagerExtensions
import no.kristo.skjold.butikk.kjerne.Innlogging
import no.kristo.skjold.butikk.kjerne.Kjennemerke
import no.kristo.skjold.butikk.kjerne.Paring
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Det sikre lageret til innloggingslaget (kjerne/Innlogging.kt): Skjold-domenet, den appavgrensede tilgangen og låsen til serverens utsteder.
 *
 * Tilgangen krypteres med en nøkkel i Android Keystore (AES-GCM) før den legges i appens private lager, og den er
 * ikke med i sikkerhetskopier (allowBackup=false). Den sendes bare til serveren brukeren valgte, aldri til GitHub
 * eller andre verter. Katalogen, installasjon og oppdatering bruker ikke kontoen.
 */
class Skjoldkonto(ctx: Context) : Innlogging.Lager {
    private val ctx = ctx.applicationContext
    private val lager = ctx.getSharedPreferences(DeltDomene.LAGER, Context.MODE_PRIVATE)

    /** Adressen til Skjold OS som Torget er koblet til, eller null. */
    override val server: String?
        get() = lager.getString("server", null)?.takeIf { lager.contains("tilgang") && Paring.opphav(it) == it }

    val tilkoblet: Boolean get() = server != null

    /**
     * Skjold-domenet brukeren har valgt («Finn din Skjold Cloud»), også før noen har logget inn. Den eneste lagrede
     * verdien for domenet. Null glemmer valget.
     */
    override var valgt: String?
        get() = server ?: lager.getString("valgt", null)?.takeIf { Paring.opphav(it) == it }
        set(verdi) = lager.edit().apply {
            if (verdi == null) remove("valgt").remove("valgt-tid") else putString("valgt", verdi).putLong("valgt-tid", System.currentTimeMillis())
        }.apply()

    /**
     * Uten innlogging vinner det nyeste av [valgt] og det de andre Skjold-appene deler ([DeltDomene]), så domenet
     * skrives én gang. Oppslaget kan starte de andre appene og skjer derfor aldri på hovedtråden.
     */
    override suspend fun hentDelt() {
        val delt = withContext(Dispatchers.IO) { DeltDomene.nyeste(ctx) } ?: return
        if (server != null || (valgt != null && lager.getLong("valgt-tid", 0) >= delt.second)) return
        lager.edit().putString("valgt", delt.first).putLong("valgt-tid", delt.second).apply()
    }

    /** Tilgangen til bruk mot den valgte serveren. Null når den mangler eller ikke lar seg åpne. */
    override fun tilgang(): String? = aapne("tilgang")

    /**
     * Kjennemerket til sertifikatutstederen Torget er låst til på en lokal adresse. Lagres kryptert sammen med
     * tilgangen og deles ikke med andre apper.
     */
    override val laas: String? get() = aapne("laas")?.takeIf(Kjennemerke::gyldig)

    private fun aapne(navn: String): String? = runCatching {
        val pakke = Base64.decode(lager.getString(navn, null) ?: return null, Base64.NO_WRAP)
        val chiffer = Cipher.getInstance(FORM)
        chiffer.init(Cipher.DECRYPT_MODE, nokkel(), GCMParameterSpec(128, pakke, 0, IV))
        String(chiffer.doFinal(pakke, IV, pakke.size - IV), Charsets.UTF_8)
    }.getOrNull()

    private fun laas(tekst: String): String {
        val chiffer = Cipher.getInstance(FORM)
        chiffer.init(Cipher.ENCRYPT_MODE, nokkel())
        return Base64.encodeToString(chiffer.iv + chiffer.doFinal(tekst.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
    }

    override fun lagre(opphav: String, tilgang: String, laas: String?) {
        lager.edit().putString("server", opphav).putString("tilgang", laas(tilgang))
            .apply { if (laas == null) remove("laas") else putString("laas", laas(laas)) }
            .apply { if (lager.getString("valgt", null) != opphav) putString("valgt", opphav).putLong("valgt-tid", System.currentTimeMillis()) }.apply()
    }

    /** Logg ut på denne enheten: tilgangen og nøkkelen slettes. Tilgangen trekkes tilbake i Skjold OS under Mine enheter. */
    override fun glem() {
        lager.edit().clear().apply()
        runCatching { KeyStore.getInstance(KEYSTORE).apply { load(null) }.deleteEntry(ALIAS) }
    }

    private fun nokkel(): SecretKey {
        val butikk = KeyStore.getInstance(KEYSTORE).apply { load(null) }
        (butikk.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val lag = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        lag.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return lag.generateKey()
    }

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "skjold-torget-konto"
        const val FORM = "AES/GCM/NoPadding"
        const val IV = 12
    }
}

/**
 * Nettverket til innloggingslaget. JSON over HTTPS til Skjold-domenet brukeren valgte. Sertifikatet kontrolleres
 * alltid som vanlig, omdirigeringer følges ikke (tilgangen skal ikke kunne havne hos en annen vert), og ingenting
 * logges. Uten Origin og Cookie, slik serveren krever av apper.
 *
 * Med en lås (lokal adresse) må den godkjente kjeden i tillegg ende i utstederen brukeren godkjente. Låsen legger
 * bare til et krav. Den slår aldri av den vanlige kontrollen.
 */
object Skjoldnett : Innlogging.Nett {
    override suspend fun send(adresse: String, kropp: String, laas: String?) = kall("POST", adresse, kropp, null, laas)

    override suspend fun slett(adresse: String, tilgang: String, laas: String?) = kall("DELETE", adresse, null, tilgang, laas)

    override suspend fun hent(adresse: String): ByteArray? = withContext(Dispatchers.IO) {
        runCatching {
            val c = URL(adresse).openConnection() as HttpsURLConnection
            try {
                c.instanceFollowRedirects = false
                c.connectTimeout = 10_000
                c.readTimeout = 10_000
                if (c.responseCode != 200) return@runCatching null
                c.inputStream.use { inn -> ByteArray(STORST + 1).let { buffer -> les(inn, buffer).takeIf { it <= STORST }?.let { buffer.copyOf(it) } } }
            } finally {
                c.disconnect()
            }
        }.getOrNull()
    }

    private fun les(inn: java.io.InputStream, buffer: ByteArray): Int {
        var lest = 0
        while (lest < buffer.size) {
            val n = inn.read(buffer, lest, buffer.size - lest)
            if (n < 0) break
            lest += n
        }
        return lest
    }

    private suspend fun kall(metode: String, adresse: String, kropp: String?, tilgang: String?, laas: String?): Innlogging.Svar = withContext(Dispatchers.IO) {
        runCatching {
            val c = URL(adresse).openConnection() as HttpsURLConnection
            try {
                if (laas != null) c.sslSocketFactory = laast(laas, c.url.host)
                c.instanceFollowRedirects = false
                c.connectTimeout = 10_000
                c.readTimeout = 10_000
                c.requestMethod = metode
                c.setRequestProperty("Accept", "application/json")
                if (tilgang != null) c.setRequestProperty("Authorization", "Bearer $tilgang")
                if (kropp != null) {
                    c.doOutput = true
                    c.setRequestProperty("Content-Type", "application/json")
                    c.outputStream.use { it.write(kropp.toByteArray(Charsets.UTF_8)) }
                }
                val status = c.responseCode
                Innlogging.Svar(status, if (status == 200) c.inputStream.bufferedReader().use { it.readText().take(4096) } else "")
            } finally {
                c.disconnect()
            }
        }.getOrElse { feil ->
            // Håndtrykket stoppet før noe ble sendt.
            val utsteder = generateSequence(feil) { it.cause }.take(8).any { it is FeilUtsteder }
            Innlogging.Svar(if (utsteder) Innlogging.Svar.FEIL_UTSTEDER else 0)
        }
    }

    private class FeilUtsteder : CertificateException("Kjeden ender ikke i utstederen brukeren godkjente")

    /** Vanlig sertifikatkontroll først. Deretter må den godkjente kjeden inneholde utstederen med kjennemerket. */
    private fun laast(laas: String, vert: String): SSLSocketFactory {
        val vanlig = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(null as KeyStore?) }
            .trustManagers.filterIsInstance<X509TrustManager>().first()
        val utvidet = X509TrustManagerExtensions(vanlig)
        val kontroll = object : X509TrustManager {
            override fun checkClientTrusted(kjede: Array<out X509Certificate>?, type: String?) = throw CertificateException()

            override fun checkServerTrusted(kjede: Array<out X509Certificate>?, type: String?) {
                val godkjent = utvidet.checkServerTrusted(kjede, type, vert)
                if (!Kjennemerke.stemmer(laas, godkjent.map { it.encoded })) throw FeilUtsteder()
            }

            override fun getAcceptedIssuers(): Array<X509Certificate> = vanlig.acceptedIssuers
        }
        return SSLContext.getInstance("TLS").apply { init(null, arrayOf(kontroll), null) }.socketFactory
    }

    /** Utstedersertifikatet er lite. Større svar leses ikke. */
    private const val STORST = 16 * 1024
}
