package no.kristo.kalender

import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Sertifikatlåsing mot installasjonens egen utsteder på lokale adresser (Skjold-OS/beta2/SAMARBEID.md, 25. desember).
 * Del av innloggingslaget: ingen tekster eller utseende. Hva som er lokal adresse, står i SkjoldPlassholder.
 *
 * Låsen gjelder utstederen, ikke serversertifikatet, som fornyes. Vanlig sertifikatkontroll slås aldri av: kjeden må
 * fortsatt være gyldig, bare mot den ene utstederen i stedet for systemets. På offentlige adresser gjelder systemets kontroll.
 */

/** Kastes når kjeden ikke ender i utstederen appen er låst til. Da sendes ingenting. */
internal class UtstederStemmerIkke : CertificateException("Utstederen stemmer ikke med kjennemerket")

/** Kjennemerket til et sertifikat: SHA-256 over DER-formen, slik serveren oppgir det. */
internal fun kjennemerke(der: ByteArray): String =
    "sha256:" + MessageDigest.getInstance("SHA-256").digest(der).joinToString("") { "%02x".format(it) }

internal fun gyldigKjennemerke(pin: String?): Boolean = pin != null && Regex("sha256:[0-9a-f]{64}").matches(pin)

/** De første 20 tegnene i grupper på fire, til sammenligning med det nettleseren viser. Tomt for ugyldig kjennemerke. */
internal fun kjennemerkeKort(pin: String?): String =
    if (!gyldigKjennemerke(pin)) "" else pin!!.removePrefix("sha256:").take(20).uppercase().chunked(4).joinToString(" ")

/** Låsen gjelder bare med gyldig kjennemerke og lokal adresse. */
internal fun skalLaases(vert: String?, pin: String?): Boolean = gyldigKjennemerke(pin) && SkjoldPlassholder.lokalAdresse(vert.orEmpty())

/** Sertifikatet i kjeden som er utstederen appen er låst til, eller null når kjeden ikke har den. */
internal fun utstederIKjede(kjede: List<ByteArray>, pin: String): ByteArray? = kjede.firstOrNull { kjennemerke(it) == pin }

/**
 * Kontrollerer en serverkjede mot utstederen appen er låst til. Kaster når utstederen mangler i kjeden, eller når kjeden
 * ikke er gyldig under den.
 */
internal fun kontrollerKjede(chain: Array<X509Certificate>, authType: String, pin: String) {
    val der = utstederIKjede(chain.map { it.encoded }, pin) ?: throw UtstederStemmerIkke()
    val utsteder = chain.first { it.encoded.contentEquals(der) }
    val lager = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null); setCertificateEntry("skjold", utsteder) }
    val fabrikk = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(lager) }
    val vanlig = fabrikk.trustManagers.filterIsInstance<X509TrustManager>().firstOrNull() ?: throw UtstederStemmerIkke()
    // Signaturer, gyldighetstid og kjede kontrolleres som vanlig, med utstederen som eneste anker.
    vanlig.checkServerTrusted(chain, authType)
}

private class LaastTillit(private val pin: String) : X509TrustManager {
    override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) = kontrollerKjede(chain, authType, pin)
    override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = throw CertificateException()
    override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
}

/** Tilkoblinger som bare stoler på kjeder som ender i utstederen med dette kjennemerket. Vertsnavnet kontrolleres som ellers. */
internal fun laastTilkobling(pin: String): SSLSocketFactory =
    SSLContext.getInstance("TLS").apply { init(null, arrayOf(LaastTillit(pin)), null) }.socketFactory
