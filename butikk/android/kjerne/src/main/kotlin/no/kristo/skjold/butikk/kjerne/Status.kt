package no.kristo.skjold.butikk.kjerne

import java.util.Locale

/** Det Android sier om appen på telefonen. sertifikater = SHA-256 av signeringssertifikatene (små bokstaver, uten kolon). */
data class Installert(
    val versjonskode: Long,
    val versjon: String? = null,
    val sertifikater: Set<String> = emptySet(),
)

/** Hva knappen ved en app skal gjøre. */
enum class Knapp {
    /** Ingen APK ennå. */
    Kommer,
    Installer,
    Oppdater,
    Aapne,
    /** Appen på telefonen er signert med en annen nøkkel: den må avinstalleres én gang. */
    AnnenNokkel,
}

object Status {
    fun knapp(app: KatalogApp, installert: Installert?): Knapp = when {
        installert == null -> if (app.kanInstalleres) Knapp.Installer else Knapp.Kommer
        !app.kanInstalleres -> Knapp.Aapne
        annenNokkel(app, installert) -> Knapp.AnnenNokkel
        app.versjonskode > installert.versjonskode -> Knapp.Oppdater
        else -> Knapp.Aapne
    }

    /** Sant bare når vi vet begge sertifikatene og de er forskjellige. */
    fun annenNokkel(app: KatalogApp, installert: Installert): Boolean {
        val ny = app.sertifikat?.lowercase()?.takeIf { it.isNotBlank() } ?: return false
        if (installert.sertifikater.isEmpty()) return false
        return installert.sertifikater.none { it.lowercase() == ny }
    }

    /** Appene som vises på denne enheten: TV-appene bare på TV. Torget selv vises for seg. */
    fun synlige(katalog: Katalog, erTv: Boolean): List<KatalogApp> =
        katalog.apper.filter { !it.selv && (erTv || !it.tv) }

    /** Appene med en ny versjon (bare de som er installert og har riktig nøkkel). */
    fun oppdateringer(apper: List<KatalogApp>, installert: Map<String, Installert>): List<KatalogApp> =
        apper.filter { knapp(it, installert[it.pakke]) == Knapp.Oppdater }

    /** Automatikk krever en kjent signatur på både den installerte og den nye versjonen. */
    fun kanAutooppdatere(app: KatalogApp, installert: Installert?): Boolean =
        installert != null && knapp(app, installert) == Knapp.Oppdater &&
            app.sha256?.matches(Regex("[a-fA-F0-9]{64}")) == true &&
            app.sertifikat?.lowercase()?.let { it.matches(Regex("[a-f0-9]{64}")) && it in installert.sertifikater } == true

    /** «58,1 MB», «812 kB». */
    fun storrelse(bytes: Long): String = when {
        bytes <= 0 -> ""
        bytes < 1_000_000 -> "${(bytes + 999) / 1000} kB"
        else -> String.format(Locale.forLanguageTag("nb-NO"), "%.1f MB", bytes / 1_000_000.0)
    }

    fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }
}
