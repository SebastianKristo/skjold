package no.skjold.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.theme.SoraFamily

// Skjold Media-logoen («Vifte») og ordmerket, tegnet som i iOS-appen (Shared/Design/Brand.swift: MediaLogo og
// BrandWordmark). Geometrien er fra brand/appikon/ikon-1-merke.svg (viewBox 150 222 720 600).

/** Fargene per trekant (topp, bunn), bakerst (gul) til fremst (hvit). */
private val logoColors = listOf(
    Color(1f, 0.902f, 0.427f) to Color(1f, 0.714f, 0.153f),
    Color(1f, 0.714f, 0.153f) to Color(1f, 0.482f, 0f),
    Color(1f, 0.439f, 0.588f) to Color(1f, 0.239f, 0.431f),
    Color(0.780f, 0.490f, 1f) to Color(0.616f, 0.306f, 0.867f),
    Color.White to Color(0.906f, 0.863f, 1f),
)

private fun logoTriangle(index: Int, scale: Float): Path {
    fun px(x: Float) = (x - 150f) * scale
    fun py(y: Float) = (y - 222f) * scale
    val x = 190f + index * 62f
    return Path().apply {
        moveTo(px(x), py(322f))
        quadraticTo(px(x), py(262f), px(x + 51.56f), py(292.69f))
        lineTo(px(x + 368.44f), py(481.31f))
        quadraticTo(px(x + 420f), py(512f), px(x + 368.44f), py(542.69f))
        lineTo(px(x + 51.56f), py(731.31f))
        quadraticTo(px(x), py(762f), px(x), py(702f))
        close()
    }
}

/** «Vifte»-logoen: fem blanke avspillingstrekanter i vifte. [height] er høyden; bredden følger (6 : 5). */
@Composable
fun MediaLogo(height: Dp, modifier: Modifier = Modifier) {
    Canvas(modifier.height(height).width(height * 720f / 600f)) {
        val scale = size.height / 600f
        val top = 40f * scale
        val bottom = 540f * scale
        logoColors.forEachIndexed { i, (c0, c1) ->
            val path = logoTriangle(i, scale)
            // Myk skygge under hver trekant (iOS: svart 40 %, radius 20, 20 ned)
            drawPath(logoTriangle(i, scale).apply { translate(androidx.compose.ui.geometry.Offset(0f, 14f * scale)) }, Color.Black.copy(alpha = 0.22f))
            drawPath(path, Brush.verticalGradient(listOf(c0, c1), startY = top, endY = bottom))
            drawPath(
                path,
                Brush.verticalGradient(
                    0f to Color.White.copy(alpha = 0.5f),
                    0.45f to Color.White.copy(alpha = 0.06f),
                    1f to Color.White.copy(alpha = 0f),
                    startY = top,
                    endY = bottom,
                ),
            )
        }
    }
}

/**
 * Logoen i toppfeltet: «Vifte» og ordet SKJOLD i Sora SemiBold (iOS: BrandWordmark). [height] er høyden på bokstavene.
 */
@Composable
fun BrandWordmark(height: Dp = 22.dp, modifier: Modifier = Modifier) {
    Row(
        modifier.semantics(mergeDescendants = true) { contentDescription = "Skjold Media" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(height * 0.32f),
    ) {
        MediaLogo(height * 1.2f)
        Text(
            "SKJOLD",
            style = TextStyle(
                fontFamily = SoraFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = (height.value * 1.05f).sp,
                letterSpacing = (height.value * 0.05f).sp,
                lineHeight = (height.value * 1.2f).sp,
            ),
            color = Skj.colors.label,
            maxLines = 1,
            softWrap = false,
        )
    }
}
