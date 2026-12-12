package no.kristo.skjold.butikk.ui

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
import no.kristo.skjold.butikk.R

/** Skjold-merkevaren: Sora og IBM Plex Mono, gull på nesten svart. */
object Farge {
    val Bakgrunn = Color(0xFF0B0B0C)
    val Flate = Color(0xFF141416)
    val Flate2 = Color(0xFF1C1C1F)
    val Linje = Color(0xFF2A2A2E)
    val Tekst = Color(0xFFF2EFE8)
    val Dempet = Color(0xFF9B978E)
    val Gull = Color(0xFFD9A441)
    val GullLys = Color(0xFFF0C46A)
    val Rod = Color(0xFFE5675C)
    val Gronn = Color(0xFF7BC6A0)
}

val Sora = FontFamily(
    Font(R.font.sora_regular, FontWeight.Normal),
    Font(R.font.sora_semibold, FontWeight.SemiBold),
)
val PlexMono = FontFamily(Font(R.font.ibm_plex_mono_regular, FontWeight.Normal))

private val typografi = Typography(
    headlineMedium = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 26.sp, letterSpacing = (-0.3).sp),
    titleMedium = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 17.sp),
    titleSmall = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 14.sp),
    bodyMedium = TextStyle(fontFamily = Sora, fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontFamily = Sora, fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 14.sp),
    labelSmall = TextStyle(fontFamily = PlexMono, fontSize = 11.sp, letterSpacing = 0.4.sp),
)

@Composable
fun TorgetTema(innhold: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Farge.Gull,
            onPrimary = Farge.Bakgrunn,
            secondary = Farge.GullLys,
            background = Farge.Bakgrunn,
            onBackground = Farge.Tekst,
            surface = Farge.Flate,
            onSurface = Farge.Tekst,
            surfaceVariant = Farge.Flate2,
            onSurfaceVariant = Farge.Dempet,
            outline = Farge.Linje,
            error = Farge.Rod,
        ),
        typography = typografi,
        content = innhold,
    )
}
