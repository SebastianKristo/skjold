package no.kristo.skjold.butikk.kjerne

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.security.MessageDigest
import java.util.Base64

/**
 * Kjennemerket til installasjonens egen sertifikatutsteder (Skjold-OS/beta2/SAMARBEID.md, 25. desember).
 *
 * På en lokal adresse låser Torget seg til utstederen brukeren godkjente sammen med koden. Kjennemerket er SHA-256
 * over utstedersertifikatet i DER-form. Det låses til utstederen og ikke til serversertifikatet, som fornyes.
 * Her ligger bare regningen, så den kan testes på JVM. Hva som er en lokal adresse står i [Plassholder].
 */
object Kjennemerke {
    private const val FORSTAVELSE = "sha256:"
    private val form = Regex(FORSTAVELSE + "[0-9a-f]{64}")
    private val pem = Regex("-----BEGIN CERTIFICATE-----(.*?)-----END CERTIFICATE-----", RegexOption.DOT_MATCHES_ALL)
    private val json = Json { ignoreUnknownKeys = true }

    fun gyldig(laas: String?): Boolean = laas != null && form.matches(laas)

    /** Kjennemerket til et sertifikat i DER-form. */
    fun fra(der: ByteArray): String =
        FORSTAVELSE + MessageDigest.getInstance("SHA-256").digest(der).joinToString("") { "%02x".format(it) }

    /** Kjennemerket til utstederfilen slik serveren leverer den, som DER eller som PEM. Null når den ikke lar seg lese. */
    fun fraFil(fil: ByteArray): String? {
        if (fil.isEmpty()) return null
        val treff = pem.find(String(fil, Charsets.ISO_8859_1)) ?: return fra(fil)
        val der = runCatching { Base64.getMimeDecoder().decode(treff.groupValues[1]) }.getOrNull()
        return der?.takeIf { it.isNotEmpty() }?.let(::fra)
    }

    /** De første 20 tegnene i grupper på fire, slik Skjold OS viser «Serverens kjennemerke». */
    fun kort(laas: String): String = laas.removePrefix(FORSTAVELSE).take(20).uppercase().chunked(4).joinToString(" ")

    /** Feltet «trust» i svarene fra paringen. Null når serveren ikke har egen utsteder, eller feltet har feil form. */
    fun lesTillit(svar: String): String? {
        val rot = runCatching { json.parseToJsonElement(svar) }.getOrNull() as? JsonObject ?: return null
        val felt = rot["trust"] as? JsonObject ?: return null
        return (felt["pin"] as? JsonPrimitive)?.takeIf { it.isString }?.content?.takeIf(::gyldig)
    }

    /** Sann når kjeden ender i utstederen brukeren godkjente. [kjede] er sertifikatene i DER-form. */
    fun stemmer(laas: String, kjede: List<ByteArray>): Boolean = gyldig(laas) && kjede.any { fra(it) == laas }
}
