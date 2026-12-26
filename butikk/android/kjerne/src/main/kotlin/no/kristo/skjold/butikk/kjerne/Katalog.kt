package no.kristo.skjold.butikk.kjerne

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Katalogen (katalog.json). Hvor den hentes står i [Katalogkilde]. Reserven i skjold lages av
 * butikk/katalog/lag-katalog.mjs (arbeidsflyten .github/workflows/butikk-katalog.yml), og begge har samme format.
 */
@Serializable
data class Katalog(
    val format: Int = 1,
    val laget: String? = null,
    val apper: List<KatalogApp> = emptyList(),
) {
    companion object {
        private val json = Json { ignoreUnknownKeys = true; isLenient = true; coerceInputValues = true }

        /** null hvis teksten ikke er en katalog. */
        fun les(tekst: String): Katalog? = try {
            json.decodeFromString(serializer(), tekst).takeIf { it.format >= 1 }
        } catch (e: Exception) {
            null
        }

        fun skriv(katalog: Katalog): String = json.encodeToString(serializer(), katalog)
    }
}

@Serializable
data class KatalogApp(
    val id: String,
    val navn: String,
    val pakke: String,
    val beskrivelse: String = "",
    val ikon: String? = null,
    val apk: String? = null,
    val side: String? = null,
    val versjonskode: Long = 0,
    val versjon: String? = null,
    val storrelse: Long = 0,
    val sha256: String? = null,
    val sertifikat: String? = null,
    val oppdatert: String? = null,
    /** Bare for Android TV (vises bare på TV). */
    val tv: Boolean = false,
    /** Skjold Torget selv. */
    val selv: Boolean = false,
    /** Finnes i lista, men har ingen APK ennå. */
    val kommer: Boolean = false,
    val endringer: String = "",
    val historikk: List<Bygg> = emptyList(),
    val bilder: List<String> = emptyList(),
) {
    /** Har alt som trengs for å lastes ned og sjekkes. */
    val kanInstalleres: Boolean
        get() = !kommer && !apk.isNullOrBlank() && !sha256.isNullOrBlank() && versjonskode > 0 &&
            apk.startsWith("https://")
}

@Serializable
data class Bygg(
    val versjonskode: Long,
    val versjon: String,
    val apk: String,
    val sha256: String,
    val sertifikat: String,
    val storrelse: Long,
    val oppdatert: String,
    val endringer: String = "",
)

/** Tidligere bygg. De ligger i arkivet i skjold, også når appen selv hentes fra skjold-os-apper. */
fun KatalogApp.tidligere(): List<KatalogApp> = historikk
    .filter {
        it.versjonskode in 1 until versjonskode && it.sertifikat == sertifikat &&
            it.sha256.matches(Regex("[a-f0-9]{64}")) && it.sertifikat.matches(Regex("[a-f0-9]{64}")) &&
            it.apk.startsWith("https://github.com/SebastianKristo/skjold/releases/download/torget-arkiv-") &&
            it.apk.endsWith("/$id-${it.versjonskode}-${it.sha256}.apk")
    }
    .distinctBy { it.versjonskode }
    .sortedByDescending { it.versjonskode }
    .map {
        copy(versjonskode = it.versjonskode, versjon = it.versjon, apk = it.apk,
            sha256 = it.sha256, storrelse = it.storrelse, oppdatert = it.oppdatert,
            endringer = it.endringer, historikk = emptyList())
    }
