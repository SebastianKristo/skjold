// GENERERT av scripts/design-tokens.mjs fra shared/design/tokens.json – ikke rediger.
// Skjold Huske: fargene i appen (lys og mørk) og de faste fargene (listene Nå, Fremover …, Skjold-ringen). Se docs/designsystem.md.
package no.kristo.skjold.huske.ui.designsystem

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

/** Fargene som skifter med lys og mørk modus. */
@Immutable
data class HuskeFarger(
    val bg: Color,
    val surface: Color,
    val surfaceRaised: Color,
    val line: Color,
    val ink: Color,
    val muted: Color,
    val gold: Color,
    val goldFill: Color,
    val goldText: Color,
    val onGold: Color,
    val danger: Color,
    val selected: Color,
    val shadowTint: Color,
    val scrim: Color,
    val avatarStart: Color,
    val avatarEnd: Color,
)

object HuskeTokens {
    val lys = HuskeFarger(
        bg = Color(0xFFF5F3EE),
        surface = Color(0xFFFFFFFF),
        surfaceRaised = Color(0xFFECE9E2),
        line = Color(0x1A17150F),
        ink = Color(0xFF17150F),
        muted = Color(0xFF5E594F),
        gold = Color(0xFFD9A441),
        goldFill = Color(0xFFD9A441),
        goldText = Color(0xFF85600F),
        onGold = Color(0xFF17150F),
        danger = Color(0xFFB3361F),
        selected = Color(0x2BD9A441),
        shadowTint = Color(0x293C2D0F),
        scrim = Color(0x4717150F),
        avatarStart = Color(0xFF3B342B),
        avatarEnd = Color(0xFF1C1915),
    )
    val mork = HuskeFarger(
        bg = Color(0xFF0B0B0C),
        surface = Color(0xFF151517),
        surfaceRaised = Color(0xFF1E1E21),
        line = Color(0x17FFFFFF),
        ink = Color(0xFFF4F1EA),
        muted = Color(0xFFA39F96),
        gold = Color(0xFFF0C46A),
        goldFill = Color(0xFFD9A441),
        goldText = Color(0xFFF0C46A),
        onGold = Color(0xFF0B0B0C),
        danger = Color(0xFFFF8A7A),
        selected = Color(0x21F0C46A),
        shadowTint = Color(0x8C000000),
        scrim = Color(0x80000000),
        avatarStart = Color(0xFF3B342B),
        avatarEnd = Color(0xFF1C1915),
    )

    /** Like i lys og mørk modus. */
    object Felles {
        val now = Color(0xFFD9A441)
        val upcoming = Color(0xFF5B5BD6)
        val flagged = Color(0xFFE0705A)
        val mine = Color(0xFFD9468F)
        val everything = Color(0xFF2BB3A6)
        val finished = Color(0xFF7A756C)
        val ringCoral = Color(0xFFFF7A5C)
        val ringPink = Color(0xFFD9468F)
        val ringIndigo = Color(0xFF5B5BD6)
        val ringTeal = Color(0xFF2BB3A6)
        val onAvatar = Color(0xFFF4F1EA)
        val synced = Color(0xFF3FB27F)
        val syncedHalo = Color(0x333FB27F)
    }
}
