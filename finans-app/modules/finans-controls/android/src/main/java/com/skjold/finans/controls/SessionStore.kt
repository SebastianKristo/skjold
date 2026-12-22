package com.skjold.finans.controls

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class SessionStore(context: Context) {
  private val file = AtomicFile(File(context.noBackupFilesDir, "lab-session"))
  private val alias = "skjold-finans-session"

  private fun key(): SecretKey {
    val keys = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    return keys.getKey(alias, null) as? SecretKey ?: KeyGenerator
      .getInstance("AES", "AndroidKeyStore").apply {
        init(KeyGenParameterSpec.Builder(alias,
          KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
      }.generateKey()
  }

  fun read(): String? {
    if (!file.baseFile.exists()) return null
    val data = file.readFully()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, data, 0, 12))
    return String(cipher.doFinal(data, 12, data.size - 12), Charsets.UTF_8)
  }

  fun save(session: String?) {
    if (session == null) return file.delete()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key())
    val bytes = cipher.iv + cipher.doFinal(session.toByteArray())
    val out = file.startWrite()
    try {
      out.write(bytes)
      file.finishWrite(out)
    } catch (e: Exception) {
      file.failWrite(out)
      throw e
    }
  }
}
