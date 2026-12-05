package no.kristo.skjold.nettleser.data

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hvelvet: krypterer tokenet (skn_…) og synknøkkelen med en AES-nøkkel som ligger i Android Keystore.
 * Keystore-nøkkelen kan ikke tas ut av telefonen. Synkfrasen lagres aldri, bare nøkkelen som er avledet av den.
 */
object Hvelv {
    private const val ALIAS = "skjold-bifrost-hvelv"
    private const val TRANSFORMASJON = "AES/GCM/NoPadding"

    private fun nokkel(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        g.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return g.generateKey()
    }

    /** Krypterer og gir base64(iv ‖ chiffertekst). */
    fun forsegl(klar: ByteArray): String {
        val c = Cipher.getInstance(TRANSFORMASJON)
        c.init(Cipher.ENCRYPT_MODE, nokkel())
        return Base64.encodeToString(c.iv + c.doFinal(klar), Base64.NO_WRAP)
    }

    /** null hvis teksten mangler eller ikke kan leses (for eksempel etter at Keystore er tømt). */
    fun apne(forseglet: String?): ByteArray? {
        if (forseglet.isNullOrEmpty()) return null
        return try {
            val alt = Base64.decode(forseglet, Base64.NO_WRAP)
            val c = Cipher.getInstance(TRANSFORMASJON)
            c.init(Cipher.DECRYPT_MODE, nokkel(), GCMParameterSpec(128, alt, 0, 12))
            c.doFinal(alt, 12, alt.size - 12)
        } catch (e: Exception) {
            null
        }
    }
}
