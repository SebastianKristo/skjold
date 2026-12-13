package no.kristo.skjold.nettleser

import androidx.annotation.DrawableRes
import androidx.compose.ui.graphics.Color
import no.kristo.skjold.nettleser.data.Lager

/**
 * «Skjold-tjenestene» (rutenettknappen på startsiden): samme liste, rekkefølge og farger som appvelgeren
 * i drive/server/src/appvelger.ts (SKJOLD_APPER). Logoene er de samme som i drive/web/public/logo/.
 *
 * Nettleseren kjenner ikke serverne dine. Cloud og Konto går til Skjold Cloud. De andre åpner adressen du har
 * lagt inn i Innstillinger → Skjold-tjenestene; Kontor åpnes gjennom Drive ({drive}/kontor/ny), som i appvelgeren.
 */
data class Tjeneste(
    val id: String,
    val navn: String,
    val beskrivelse: String,
    val farge: Color,
    @DrawableRes val logo: Int?,
)

object Tjenester {
    val alle = listOf(
        Tjeneste("musikk", "Musikk", "Biblioteket og podkastene", Color(0xFFD9A441), R.drawable.tjeneste_musikk),
        Tjeneste("media", "Media", "Filmer og serier", Color(0xFFB04A9A), R.drawable.tjeneste_media),
        Tjeneste("bilder", "Bilder", "Bilder og video", Color(0xFFE0705A), R.drawable.tjeneste_bilder),
        Tjeneste("drive", "Drive", "Filene dine", Color(0xFFE0705A), R.drawable.tjeneste_drive),
        Tjeneste("kontor", "Kontor", "Dokument, regneark og presentasjon", Color(0xFF5B8CFF), R.drawable.tjeneste_kontor),
        Tjeneste("skriv", "Skriv", "Rapporter i LaTeX", Color(0xFF7A8CFF), R.drawable.tjeneste_skriv),
        Tjeneste("notat", "Notat", "Notater og databaser", Color(0xFF5FB3A1), R.drawable.tjeneste_notat),
        Tjeneste("glimt", "Glimt", "KI-chat med dine egne modeller", Color(0xFFE3B04B), R.drawable.tjeneste_glimt),
        Tjeneste("stack", "Stack", "Dashbordet for homelabben", Color(0xFFE8C46A), R.drawable.tjeneste_stack),
        Tjeneste("backup", "Backup", "Versjonerte backuper", Color(0xFF2F9E6E), R.drawable.tjeneste_backup),
        Tjeneste("lab", "Lab", "Homelaben din", Color(0xFF7FB069), R.drawable.tjeneste_lab),
        Tjeneste("kalender", "Kalender", "Avtalene dine", Color(0xFFE0705A), R.drawable.tjeneste_kalender),
        Tjeneste("cloud", "Cloud", "Serverne og Skjold-adressene", Color(0xFFF0C46A), R.drawable.tjeneste_cloud),
        Tjeneste("konto", "Konto", "Skjold-kontoen din", Color(0xFF8B8B86), null),
    )

    /** Tjenestene du legger inn adresse for selv (Cloud og Konto følger Skjold Cloud, Kontor følger Drive). */
    val medAdresse = alle.filter { it.id !in setOf("cloud", "konto", "kontor") }

    /** Adressen tjenesten åpnes på, eller null (flisen blir nedtonet). */
    fun adresse(t: Tjeneste, lager: Lager): String? = when (t.id) {
        "cloud" -> lager.skyBase + "/konto/?side=cloud"
        "konto" -> lager.skyBase + "/konto/"
        "kontor" -> lager.tjenesteadresse("drive")?.let { "$it/kontor/ny" }
        // Kalender ligger på Lab-serveren ({lab}/kalender/) når den ikke har fått egen adresse.
        "kalender" -> lager.tjenesteadresse("kalender") ?: lager.tjenesteadresse("lab")?.let { "${it.trimEnd('/')}/kalender/" }
        else -> lager.tjenesteadresse(t.id)
    }

    /** Konto har ingen egen logo og tegnes som i Drive: et omriss av en person. */
    const val KONTO_GLYF = "M20 20a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM11 31c1-5 4.5-7.5 9-7.5s8 2.5 9 7.5"
}
