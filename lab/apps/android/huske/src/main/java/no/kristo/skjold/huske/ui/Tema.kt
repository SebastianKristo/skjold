package no.kristo.skjold.huske.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import no.kristo.skjold.huske.R
import no.kristo.skjold.huske.ui.designsystem.HuskeFarger
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens

/*
 * Skjold-designet for Huske: Sora (tekst) og IBM Plex Mono (små overskrifter, meta og tall), gull fra Skjold-merkevaren
 * (#D9A441 / #F0C46A) og bakgrunn #0B0B0C i mørkt. Fargene kommer fra lab/shared/design/tokens.json (huske), generert til
 * designsystem/HuskeTokens.kt. Ingen hex i koden.
 */
val Sora = FontFamily(
    Font(R.font.sora_regular, FontWeight.Normal),
    Font(R.font.sora_regular, FontWeight.Medium),
    Font(R.font.sora_semibold, FontWeight.SemiBold),
    Font(R.font.sora_semibold, FontWeight.Bold),
)
val PlexMono = FontFamily(
    Font(R.font.plexmono_regular, FontWeight.Normal),
    Font(R.font.plexmono_medium, FontWeight.Medium),
    Font(R.font.plexmono_medium, FontWeight.SemiBold),
)

val LocalFarger = staticCompositionLocalOf { HuskeTokens.mork }
val LocalMork = staticCompositionLocalOf { true }

object H {
    val f: HuskeFarger @Composable get() = LocalFarger.current
    val mork: Boolean @Composable get() = LocalMork.current

    val tittel = TextStyle(fontFamily = Sora, fontWeight = FontWeight.Bold, fontSize = 30.sp, lineHeight = 36.sp, letterSpacing = (-0.6).sp)
    val listeTittel = TextStyle(fontFamily = Sora, fontWeight = FontWeight.Bold, fontSize = 26.sp, lineHeight = 32.sp, letterSpacing = (-0.4).sp)
    val brod = TextStyle(fontFamily = Sora, fontWeight = FontWeight.Medium, fontSize = 14.5.sp, lineHeight = 20.sp)
    val liten = TextStyle(fontFamily = Sora, fontWeight = FontWeight.Normal, fontSize = 12.5.sp, lineHeight = 17.sp)
    val knapp = TextStyle(fontFamily = Sora, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    val mono = TextStyle(fontFamily = PlexMono, fontWeight = FontWeight.Normal, fontSize = 11.5.sp, lineHeight = 15.sp)
    val overskrift = TextStyle(fontFamily = PlexMono, fontWeight = FontWeight.Medium, fontSize = 10.5.sp, letterSpacing = 1.7.sp)
    val tall = TextStyle(fontFamily = Sora, fontWeight = FontWeight.Bold, fontSize = 20.sp)
}

/** Farge fra serveren («#d9a441» på lista). Ukjent eller tom → [reserve]. */
fun farge(hex: String?, reserve: Color): Color = runCatching {
    val h = hex!!.trim().removePrefix("#")
    if (h.length != 6) reserve else Color(0xFF000000 or h.toLong(16))
}.getOrDefault(reserve)

@Composable
fun HuskeTema(mork: Boolean = isSystemInDarkTheme(), innhold: @Composable () -> Unit) {
    val f = if (mork) HuskeTokens.mork else HuskeTokens.lys
    val skjema = if (mork) darkColorScheme(
        primary = f.goldFill, onPrimary = f.onGold, background = f.bg, onBackground = f.ink, surface = f.surface, onSurface = f.ink,
        surfaceVariant = f.surfaceRaised, onSurfaceVariant = f.muted, outline = f.line, error = f.danger, secondary = f.gold,
        surfaceContainer = f.surface, surfaceContainerHigh = f.surfaceRaised, surfaceContainerLow = f.bg,
    ) else lightColorScheme(
        primary = f.goldFill, onPrimary = f.onGold, background = f.bg, onBackground = f.ink, surface = f.surface, onSurface = f.ink,
        surfaceVariant = f.surfaceRaised, onSurfaceVariant = f.muted, outline = f.line, error = f.danger, secondary = f.goldText,
        surfaceContainer = f.surface, surfaceContainerHigh = f.surfaceRaised, surfaceContainerLow = f.bg,
    )
    CompositionLocalProvider(LocalFarger provides f, LocalMork provides mork) {
        MaterialTheme(colorScheme = skjema, typography = MaterialTheme.typography.let { t ->
            t.copy(
                bodyLarge = t.bodyLarge.copy(fontFamily = Sora), bodyMedium = t.bodyMedium.copy(fontFamily = Sora), bodySmall = t.bodySmall.copy(fontFamily = Sora),
                titleLarge = t.titleLarge.copy(fontFamily = Sora), titleMedium = t.titleMedium.copy(fontFamily = Sora), titleSmall = t.titleSmall.copy(fontFamily = Sora),
                labelLarge = t.labelLarge.copy(fontFamily = Sora), labelMedium = t.labelMedium.copy(fontFamily = Sora), labelSmall = t.labelSmall.copy(fontFamily = PlexMono),
                headlineSmall = t.headlineSmall.copy(fontFamily = Sora), headlineMedium = t.headlineMedium.copy(fontFamily = Sora),
            )
        }, content = innhold)
    }
}
