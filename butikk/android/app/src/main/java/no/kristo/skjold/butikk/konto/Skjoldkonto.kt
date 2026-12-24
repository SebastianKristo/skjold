package no.kristo.skjold.butikk.konto

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import no.kristo.skjold.butikk.kjerne.Innlogging
import no.kristo.skjold.butikk.kjerne.Paring
import java.net.URL
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection

/**
 * Det sikre lageret til innloggingslaget (kjerne/Innlogging.kt): Skjold-domenet og den appavgrensede tilgangen.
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
     * verdien for domenet. Uten innlogging vinner det nyeste av dette og det de andre Skjold-appene på enheten deler
     * ([DeltDomene]), så domenet skrives én gang. Null glemmer valget.
     */
    override var valgt: String?
        get() {
            server?.let { return it }
            val egen = lager.getString("valgt", null)?.takeIf { Paring.opphav(it) == it }
            val delt = DeltDomene.nyeste(ctx) ?: return egen
            if (egen != null && lager.getLong("valgt-tid", 0) >= delt.second) return egen
            lager.edit().putString("valgt", delt.first).putLong("valgt-tid", delt.second).apply()
            return delt.first
        }
        set(verdi) = lager.edit().apply {
            if (verdi == null) remove("valgt").remove("valgt-tid") else putString("valgt", verdi).putLong("valgt-tid", System.currentTimeMillis())
        }.apply()

    /** Tilgangen til bruk mot den valgte serveren. Null når den mangler eller ikke lar seg åpne. */
    override fun tilgang(): String? = runCatching {
        val pakke = Base64.decode(lager.getString("tilgang", null) ?: return null, Base64.NO_WRAP)
        val chiffer = Cipher.getInstance(FORM)
        chiffer.init(Cipher.DECRYPT_MODE, nokkel(), GCMParameterSpec(128, pakke, 0, IV))
        String(chiffer.doFinal(pakke, IV, pakke.size - IV), Charsets.UTF_8)
    }.getOrNull()

    override fun lagre(opphav: String, tilgang: String) {
        val chiffer = Cipher.getInstance(FORM)
        chiffer.init(Cipher.ENCRYPT_MODE, nokkel())
        val pakke = chiffer.iv + chiffer.doFinal(tilgang.toByteArray(Charsets.UTF_8))
        lager.edit().putString("server", opphav).putString("tilgang", Base64.encodeToString(pakke, Base64.NO_WRAP))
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
 * Nettverket til innloggingslaget. JSON over HTTPS til Skjold-domenet brukeren valgte. Sertifikatet kontrolleres som
 * vanlig, omdirigeringer følges ikke (tilgangen skal ikke kunne havne hos en annen vert), og ingenting logges.
 * Uten Origin og Cookie, slik serveren krever av apper.
 */
object Skjoldnett : Innlogging.Nett {
    override suspend fun send(adresse: String, kropp: String) = kall("POST", adresse, kropp, null)

    override suspend fun slett(adresse: String, tilgang: String) = kall("DELETE", adresse, null, tilgang)

    private suspend fun kall(metode: String, adresse: String, kropp: String?, tilgang: String?): Innlogging.Svar = withContext(Dispatchers.IO) {
        runCatching {
            val c = URL(adresse).openConnection() as HttpsURLConnection
            try {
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
        }.getOrDefault(Innlogging.Svar(0))
    }
}
