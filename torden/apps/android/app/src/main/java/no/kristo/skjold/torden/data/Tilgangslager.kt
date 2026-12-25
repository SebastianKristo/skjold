package no.kristo.skjold.torden.data

import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/* ---------------- Skjold Torden: sikker lagring av tilgangen ----------------
   Tilgangen fra paringen med Skjold OS krypteres med en nøkkel i Android Keystore (AES-GCM). Nøkkelen forlater aldri
   enheten, og bare den krypterte verdien ligger i appens innstillinger. Ingenting herfra logges. */

internal object Tilgangslager {
    private const val ALIAS = "torden.paring.v1"
    private const val FELT = "paring.v1"

    private fun nokkel(): SecretKey {
        val lager = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (lager.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val lag = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        lag.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build(),
        )
        return lag.generateKey()
    }

    /** Lagrer verdien kryptert, eller sletter den med null. False når lagringen feilet. */
    fun lagre(p: SharedPreferences, verdi: String?): Boolean {
        if (verdi == null) { p.edit().remove(FELT).apply(); return true }
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, nokkel()) }
            val kryptert = c.doFinal(verdi.toByteArray(Charsets.UTF_8))
            p.edit().putString(FELT, Base64.encodeToString(c.iv, Base64.NO_WRAP) + "." + Base64.encodeToString(kryptert, Base64.NO_WRAP)).apply()
            true
        } catch (_: Exception) {
            p.edit().remove(FELT).apply()
            false
        }
    }

    /** Null når ingenting er lagret, eller når verdien ikke lar seg lese (ny enhet, slettet nøkkel). */
    fun les(p: SharedPreferences): String? {
        val deler = p.getString(FELT, null)?.split(".") ?: return null
        if (deler.size != 2) return null
        return try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, nokkel(), GCMParameterSpec(128, Base64.decode(deler[0], Base64.NO_WRAP)))
            String(c.doFinal(Base64.decode(deler[1], Base64.NO_WRAP)), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }
}
