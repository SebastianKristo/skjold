package no.kristo.skjold.torden.data

import java.io.ByteArrayInputStream
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/* ---------------- Skjold Torden: lås til installasjonens sertifikatutsteder ----------------
   På lokale adresser har Skjold OS sin egen utsteder. Når koblingen er godkjent med kode, lagres utstederens
   kjennemerke (SHA-256 over sertifikatet i DER-form) sammen med tilgangen. Etterpå stoler appen bare på kjeder som
   ender i den utstederen. Låsen gjelder utstederen, ikke serversertifikatet, som fornyes.
   Sertifikatkontrollen slås aldri av: låsen gjør den strengere. På offentlige adresser gjelder vanlig kontroll. */

object Sertifikatlas {
    private val pinForm = Regex("sha256:[0-9a-f]{64}")

    fun gyldigPin(pin: String?): Boolean = pin != null && pinForm.matches(pin)

    /** Kjennemerket til et sertifikat i DER-form. */
    fun pin(der: ByteArray): String =
        "sha256:" + MessageDigest.getInstance("SHA-256").digest(der).joinToString("") { "%02x".format(it) }

    /** De første 20 tegnene i grupper på fire, slik nettleseren viser «Serverens kjennemerke». Null når det ikke finnes. */
    fun kort(pin: String?): String? =
        if (gyldigPin(pin)) pin!!.removePrefix("sha256:").take(20).uppercase().chunked(4).joinToString(" ") else null

    /** Leser et sertifikat i PEM- eller DER-form. Kaster når det ikke er et sertifikat. */
    fun sertifikat(bytes: ByteArray): X509Certificate =
        CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(bytes)) as X509Certificate

    /** Bare lokale adresser låses, og bare når serveren har oppgitt et kjennemerke. */
    fun skalLases(vert: String, pin: String?): Boolean = gyldigPin(pin) && SkjoldPlassholder.erLokalAdresse(vert)

    /** Stoler bare på kjeder som ender i [utsteder]. */
    fun tillit(utsteder: X509Certificate): X509TrustManager {
        val lager = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null); setCertificateEntry("utsteder", utsteder) }
        val fabrikk = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(lager) }
        return fabrikk.trustManagers.first { it is X509TrustManager } as X509TrustManager
    }

    /** Forbindelser som bare godtar utstederen. Vertsnavnet kontrolleres som vanlig av forbindelsen. */
    fun fabrikk(utsteder: X509Certificate): SSLSocketFactory =
        SSLContext.getInstance("TLS").apply { init(null, arrayOf(tillit(utsteder)), null) }.socketFactory

    /** Fabrikken for et lagret utstedersertifikat, eller null når det ikke stemmer med kjennemerket. */
    fun fabrikk(pin: String, utstederDer: ByteArray): SSLSocketFactory? =
        if (gyldigPin(pin) && pin(utstederDer) == pin) try { fabrikk(sertifikat(utstederDer)) } catch (_: Exception) { null } else null
}
