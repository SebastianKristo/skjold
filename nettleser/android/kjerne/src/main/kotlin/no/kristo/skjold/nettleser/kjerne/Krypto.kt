package no.kristo.skjold.nettleser.kjerne

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Nøkkel og blokker for synken, nøyaktig som nettleser/utvidelse/lib/kjerne.js og nettleser/docs/KONTRAKT.md:
 *
 * - Nøkkel: PBKDF2-SHA256(synkfrase, salt = "skjold-nettleser|" + e-post i små bokstaver, 310 000 runder) → 32 byte.
 * - Blokk: JSON → gzip → AES-GCM (12 byte tilfeldig IV, 128 bit tagg) → base64url(iv ‖ chiffertekst), uten «=».
 *
 * Testene i src/test sjekker mot testvektorer laget med Node-koden (kjerne.js), begge veier.
 */
object Krypto {
    const val RUNDER = 310_000
    private const val IV_LENGDE = 12
    private val tilfeldig = SecureRandom()

    // ---------- base64url ----------

    fun tilBase64url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    /** Tåler både med og uten «=» på slutten, som atob-varianten i kjerne.js. */
    fun fraBase64url(tekst: String): ByteArray = Base64.getUrlDecoder().decode(tekst.trimEnd('='))

    // ---------- nøkkel ----------

    /** Saltet: "skjold-nettleser|" + e-post i små bokstaver. Synkfrasen brukes som den er. */
    fun salt(epost: String): String = "skjold-nettleser|" + epost.lowercase()

    /**
     * PBKDF2-HMAC-SHA256 med 256 bit ut. Skrevet her (over HmacSHA256) i stedet for SecretKeyFactory, så teksten
     * alltid blir UTF-8-bytes, slik WebCrypto gjør. Androids «PBKDF2WithHmacSHA256» har varierte regler for tegn
     * utenfor ASCII mellom versjoner.
     */
    fun utledNokkel(synkfrase: String, epost: String, runder: Int = RUNDER): ByteArray =
        pbkdf2Sha256(synkfrase.toByteArray(Charsets.UTF_8), salt(epost).toByteArray(Charsets.UTF_8), runder, 32)

    fun pbkdf2Sha256(passord: ByteArray, salt: ByteArray, runder: Int, lengde: Int): ByteArray {
        require(runder >= 1) { "Minst én runde" }
        // SecretKeySpec godtar ikke tom nøkkel. En tom synkfrase avvises uansett før vi kommer hit.
        require(passord.isNotEmpty()) { "Synkfrasen kan ikke være tom" }
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(passord, "HmacSHA256"))
        val hLen = mac.macLength
        val blokker = (lengde + hLen - 1) / hLen
        val ut = ByteArray(lengde)
        var pos = 0
        for (i in 1..blokker) {
            mac.update(salt)
            mac.update(byteArrayOf((i ushr 24).toByte(), (i ushr 16).toByte(), (i ushr 8).toByte(), i.toByte()))
            var u = mac.doFinal()
            val t = u.copyOf()
            for (r in 2..runder) {
                u = mac.doFinal(u)
                for (k in t.indices) t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
            }
            val n = minOf(hLen, lengde - pos)
            System.arraycopy(t, 0, ut, pos, n)
            pos += n
        }
        return ut
    }

    // ---------- gzip ----------

    fun gzip(bytes: ByteArray): ByteArray {
        val ut = ByteArrayOutputStream()
        GZIPOutputStream(ut).use { it.write(bytes) }
        return ut.toByteArray()
    }

    fun gunzip(bytes: ByteArray): ByteArray = GZIPInputStream(ByteArrayInputStream(bytes)).use { it.readBytes() }

    // ---------- blokker ----------

    /** JSON-tekst → gzip → AES-GCM → base64url(iv ‖ chiffertekst). `iv` kan settes i testene. */
    fun kodBlokk(json: String, nokkel: ByteArray, iv: ByteArray = ByteArray(IV_LENGDE).also { tilfeldig.nextBytes(it) }): String {
        require(iv.size == IV_LENGDE) { "IV må være 12 byte" }
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(nokkel, "AES"), GCMParameterSpec(128, iv))
        val ct = c.doFinal(gzip(json.toByteArray(Charsets.UTF_8)))
        return tilBase64url(iv + ct)
    }

    /** Kaster [FeilNokkel] hvis nøkkelen er feil eller blokken er ødelagt (AES-GCM sjekker selv). */
    fun dekodBlokk(data: String, nokkel: ByteArray): String {
        val alt = try { fraBase64url(data) } catch (e: IllegalArgumentException) { throw FeilNokkel("Blokken er ikke gyldig base64url") }
        if (alt.size < 13) throw FeilNokkel("Blokken er for kort")
        val klar = try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, SecretKeySpec(nokkel, "AES"), GCMParameterSpec(128, alt, 0, IV_LENGDE))
            c.doFinal(alt, IV_LENGDE, alt.size - IV_LENGDE)
        } catch (e: java.security.GeneralSecurityException) {
            throw FeilNokkel("Kan ikke lese blokken. Er synkfrasen riktig?")
        }
        return String(gunzip(klar), Charsets.UTF_8)
    }

    // ---------- diverse ----------

    fun sha256Hex(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).hex()

    fun ByteArray.hex(): String = joinToString("") { "%02x".format(it.toInt() and 0xff) }
}

/** Feil nøkkel (feil synkfrase) eller en ødelagt blokk. */
class FeilNokkel(melding: String) : Exception(melding)
