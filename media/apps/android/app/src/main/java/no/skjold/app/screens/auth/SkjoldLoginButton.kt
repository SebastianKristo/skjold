package no.skjold.app.screens.auth

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.theme.SoraFamily

/*
 * «Logg inn med Skjold»: den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md).
 * Den viser Skjold-kontomerket, aldri Media-logoen. iOS: SkjoldLoginButton i OnboardingComponents.swift.
 */

private val Gull = Color(0xFFF0C46A)
private val GullDyp = Color(0xFFD9A441)
private val Mork = Color(0xFF0B0B0C)
private val Lys = Color(0xFFF2F2EE)

private val Staver = listOf(0f to 58.82f, 36.76f to 88.24f, 73.53f to 117.65f, 110.29f to 88.24f, 147.06f to 58.82f)

/** Skjold-kontomerket: fem stolper som henger fra en felles topp. [color] på stolpene, [middle] på den midterste. */
@Composable
fun SkjoldAccountMark(height: Dp = 16.dp, color: Color = Lys, middle: Color = Gull, modifier: Modifier = Modifier) {
    Canvas(modifier.height(height).width(height * (169.12f / 117.65f))) {
        val s = size.height / 117.65f
        Staver.forEachIndexed { i, (x, h) ->
            drawRoundRect(
                color = if (i == 2) middle else color,
                topLeft = Offset(x * s, 0f),
                size = Size(22.06f * s, h * s),
                cornerRadius = CornerRadius(11.03f * s),
            )
        }
    }
}

enum class SkjoldButtonVariant { Primary, Secondary }

/**
 * Knappen: kapsel 52 dp, full bredde, Sora SemiBold 16. [SkjoldButtonVariant.Primary] er gull med mørk tekst,
 * [SkjoldButtonVariant.Secondary] mørk med gull kant (når en annen knapp er hovedknappen).
 * Trykk krymper til 98 %, tastaturfokus gir en gull ring 3 dp utenfor, [loading] viser en spinner i stedet for merket.
 */
@Composable
fun SkjoldLoginButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: SkjoldButtonVariant = SkjoldButtonVariant.Primary,
    loading: Boolean = false,
    enabled: Boolean = true,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val focused by interaction.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (pressed) 0.98f else 1f, label = "skjold-trykk")
    val primary = variant == SkjoldButtonVariant.Primary
    val ink = if (primary) Mork else Lys
    val shape = RoundedCornerShape(50)
    val surface = if (primary) {
        Modifier.background(Brush.linearGradient(listOf(Gull, GullDyp)), shape)
    } else {
        Modifier.background(Mork, shape).border(1.5.dp, GullDyp, shape)
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .fillMaxWidth()
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                alpha = if (enabled) 1f else 0.45f
            }
            .drawWithContent {
                drawContent()
                if (focused) {
                    val ut = 4.dp.toPx() // 3 dp luft + halve streken
                    drawRoundRect(
                        color = Gull,
                        topLeft = Offset(-ut, -ut),
                        size = Size(size.width + 2 * ut, size.height + 2 * ut),
                        cornerRadius = CornerRadius(size.height / 2 + ut),
                        style = Stroke(width = 2.dp.toPx()),
                    )
                }
            }
            .height(52.dp)
            .clip(shape)
            .then(surface)
            .drawWithContent {
                drawContent()
                if (pressed) drawRect(if (primary) Color.Black.copy(alpha = 0.10f) else GullDyp.copy(alpha = 0.08f))
            }
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled && !loading,
                role = Role.Button,
                onClick = onClick,
            )
            .semantics { if (loading) stateDescription = "Laster" }
            .padding(horizontal = 22.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (loading) {
                CircularProgressIndicator(color = ink, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
            } else {
                SkjoldAccountMark(height = 16.dp, color = ink, middle = if (primary) Mork else Gull)
            }
            Text(
                text,
                style = TextStyle(fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = ink),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
