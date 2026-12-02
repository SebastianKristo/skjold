package no.skjold.tv.ui

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Shapes
import androidx.tv.material3.Typography
import androidx.tv.material3.darkColorScheme

/** DESIGN.md tokens (TV is always dark). */
object TvColors {
    val background = Color(0xFF0B0B0C)
    val glass = Color(0xB81C1C20)
    val glassStrong = Color(0xE61C1C20)
    val separator = Color(0x1AFFFFFF)
    val label = Color(0xFFFFFFFF)
    val secondaryLabel = Color(0x9EEBEBF5)
    /** Skjold gold (brand/README.md). */
    val accent = Color(0xFFD9A441)
    val accentLight = Color(0xFFF0C46A)
    val red = Color(0xFFE8564A)
    val onAccent = Color(0xFF1A1200)
    val success = Color(0xFF6FCF7F)
    val placeholder = Color(0xFF1C1C21)

    /** Translucent panels over artwork (side menu, player panels, chips). */
    val panel = Color(0xD9141418)
    val panelBorder = Color(0x24FFFFFF)
    val chip = Color(0x8C141418)
    /** Focused row in a panel / chip: warm white, dark text. */
    val focusFill = Color(0xFFF4EFE6)
    val onFocusFill = Color(0xFF141418)

    /** Scrubber zones: intro/recap (blue-violet) and credits (rose). */
    val introZone = Color(0xFF8C7CF0)
    val creditsZone = Color(0xFFE77A9C)
    /** Reklamepauser i opptak */
    val commercialZone = Color(0xFF26BAAA)

    /** «Sett»-haken på kortene (samme grønne som Apple TV, Theme.played). */
    val played = Color(0xFF32D74B)
    /** Feil i oppsett og innlogging (OnboardingPalette.errorRed). */
    val errorRed = Color(0xFFFF665C)
    val fieldFill = Color(0x0FFFFFFF)
    val fieldStroke = Color(0x21FFFFFF)
    val onboardingSecondary = Color(0x9EFFFFFF)
    val onboardingTertiary = Color(0x73FFFFFF)
}

/**
 * Målene fra Apple TV-appen (TVChrome i TVScreens.swift). tvOS tegner 1920 × 1080 punkt, Android TV 960 × 540 dp,
 * så hvert mål er halvparten: samme andel av skjermen på begge.
 */
object TvChrome {
    /** Plass til venstre for innholdet, til høyre for den sammenlagte menyen (156 pt). */
    val rail = 78.dp
    /** Marg til høyre (80 pt). */
    val trailing = 40.dp
    /** Plakatbredde (220 pt) og bredde på 16:9-kort (400 pt). */
    val posterWidth = 110.dp
    val thumbWidth = 200.dp
    /** Avstand mellom kortene i en rad (36 pt) og mellom radene (30 pt). */
    val cardSpacing = 18.dp
    val rowSpacing = 15.dp
    /** Brødtekst på TV (29 pt). */
    val body = 14.5.sp
}

/** Skjold brand typefaces (brand/fonts). */
val TvSora = FontFamily(
    Font(no.skjold.tv.R.font.sora_light, FontWeight.Light),
    Font(no.skjold.tv.R.font.sora_regular, FontWeight.Normal),
    Font(no.skjold.tv.R.font.sora_semibold, FontWeight.SemiBold),
    Font(no.skjold.tv.R.font.sora_semibold, FontWeight.Bold),
)

val TvPlexMono = FontFamily(
    Font(no.skjold.tv.R.font.plexmono_regular, FontWeight.Normal),
    Font(no.skjold.tv.R.font.plexmono_medium, FontWeight.Medium),
)

/** Venstremarg på TV (samme som [TvChrome.rail]). */
val TvGutter = TvChrome.rail

private fun TextStyle.sora() = copy(fontFamily = TvSora)

private val TvBaseTypography = Typography(
    displaySmall = TextStyle(fontSize = 44.sp, lineHeight = 52.sp, fontWeight = FontWeight.Bold),
    headlineLarge = TextStyle(fontSize = 34.sp, lineHeight = 41.sp, fontWeight = FontWeight.Bold),
    headlineMedium = TextStyle(fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.Bold),
    titleLarge = TextStyle(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold),
    titleMedium = TextStyle(fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 17.sp, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 15.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.04.em),
)

private val TvTypography = TvBaseTypography.run {
    copy(
        displaySmall = displaySmall.sora(),
        headlineLarge = headlineLarge.sora(),
        headlineMedium = headlineMedium.sora(),
        titleLarge = titleLarge.sora(),
        titleMedium = titleMedium.sora(),
        titleSmall = titleSmall.sora(),
        bodyLarge = bodyLarge.sora(),
        bodyMedium = bodyMedium.sora(),
        bodySmall = bodySmall.sora(),
        labelLarge = labelLarge.sora(),
        labelMedium = labelMedium.sora(),
        labelSmall = labelSmall.copy(fontFamily = TvPlexMono),
    )
}

@Composable
fun SkjoldTvTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = TvColors.accent,
            onPrimary = TvColors.onAccent,
            secondary = TvColors.accent,
            onSecondary = TvColors.onAccent,
            background = TvColors.background,
            onBackground = TvColors.label,
            surface = Color(0xFF16161A),
            onSurface = TvColors.label,
            surfaceVariant = Color(0xFF1C1C20),
            onSurfaceVariant = TvColors.secondaryLabel,
            border = TvColors.accent,
        ),
        shapes = Shapes(
            extraSmall = RoundedCornerShape(8.dp),
            small = RoundedCornerShape(12.dp),
            medium = RoundedCornerShape(12.dp),
            large = RoundedCornerShape(20.dp),
            extraLarge = RoundedCornerShape(20.dp),
        ),
        typography = TvTypography,
        content = content,
    )
}
