package no.kristo.skjold.nettleser.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import no.kristo.skjold.nettleser.R

/**
 * Skjold-designet: mørkt, Sora og IBM Plex Mono. Aksentfargen kommer fra ikonet «Peiling» (den lyse blåfargen
 * i kompasskiven). Private faner får en dyp blåfarge fra samme ikon.
 */
object Farger {
    val bakgrunn = Color(0xFF0B0B0C)
    val flate = Color(0xFF151516)
    val flate2 = Color(0xFF1E1E20)
    val kant = Color(0xFF2A2A2D)
    val tekst = Color(0xFFECE8DF)
    val dempet = Color(0xFFA5A19A)
    val aksent = Color(0xFF4FD1F5)
    val aksentDyp = Color(0xFF2563EB)
    val natt = Color(0xFF0A1330)
    val nal = Color(0xFFFF6B4A)
    val feil = Color(0xFFE5484D)
    val privat = Color(0xFF1E3A8A)
    /** Skjold-gull: felles for alle Skjold-appene. Brukes i «Hva er nytt» (HvaErNyttArk.kt). */
    val gull = Color(0xFFF0C46A)
    val gullDyp = Color(0xFFD9A441)
}

val Sora = FontFamily(
    Font(R.font.sora_regular, FontWeight.Normal),
    Font(R.font.sora_semibold, FontWeight.SemiBold),
    Font(R.font.sora_semibold, FontWeight.Bold),
)
val PlexMono = FontFamily(Font(R.font.ibm_plex_mono_regular, FontWeight.Normal))

private val typografi = Typography().let { t ->
    fun TextStyle.sora() = copy(fontFamily = Sora)
    Typography(
        displayLarge = t.displayLarge.sora(), displayMedium = t.displayMedium.sora(), displaySmall = t.displaySmall.sora(),
        headlineLarge = t.headlineLarge.sora().copy(fontWeight = FontWeight.SemiBold),
        headlineMedium = t.headlineMedium.sora().copy(fontWeight = FontWeight.SemiBold),
        headlineSmall = t.headlineSmall.sora().copy(fontWeight = FontWeight.SemiBold),
        titleLarge = t.titleLarge.sora().copy(fontWeight = FontWeight.SemiBold),
        titleMedium = t.titleMedium.sora().copy(fontWeight = FontWeight.SemiBold),
        titleSmall = t.titleSmall.sora(),
        bodyLarge = t.bodyLarge.sora(), bodyMedium = t.bodyMedium.sora(), bodySmall = t.bodySmall.sora(),
        labelLarge = t.labelLarge.sora().copy(fontWeight = FontWeight.SemiBold),
        labelMedium = t.labelMedium.sora(), labelSmall = t.labelSmall.sora(),
    )
}

val Mono = TextStyle(fontFamily = PlexMono, fontSize = 13.sp)

@Composable
fun BifrostTema(innhold: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Farger.aksent,
            onPrimary = Farger.natt,
            secondary = Farger.aksentDyp,
            onSecondary = Color.White,
            background = Farger.bakgrunn,
            onBackground = Farger.tekst,
            surface = Farger.flate,
            onSurface = Farger.tekst,
            surfaceVariant = Farger.flate2,
            onSurfaceVariant = Farger.dempet,
            surfaceContainer = Farger.flate,
            surfaceContainerHigh = Farger.flate2,
            surfaceContainerHighest = Farger.flate2,
            surfaceContainerLow = Farger.flate,
            outline = Farger.kant,
            outlineVariant = Farger.kant,
            error = Farger.feil,
        ),
        typography = typografi,
        content = innhold,
    )
}
