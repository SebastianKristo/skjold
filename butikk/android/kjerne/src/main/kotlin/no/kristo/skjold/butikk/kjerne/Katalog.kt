package no.kristo.skjold.butikk.kjerne

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Katalogen: katalog.json i utgivelsen «butikk-latest», laget av butikk/katalog/lag-katalog.mjs
 * (arbeidsflyten .github/workflows/butikk-katalog.yml).
 */
@Serializable
data class Katalog(
    val format: Int = 1,
    val laget: String? = null,
    val apper: List<KatalogApp> = emptyList(),
) {
    companion object {
        const val ADRESSE = "https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/katalog.json"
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
) {
    /** Har alt som trengs for å lastes ned og sjekkes. */
    val kanInstalleres: Boolean
        get() = !kommer && !apk.isNullOrBlank() && !sha256.isNullOrBlank() && versjonskode > 0 &&
            apk.startsWith("https://")
}
