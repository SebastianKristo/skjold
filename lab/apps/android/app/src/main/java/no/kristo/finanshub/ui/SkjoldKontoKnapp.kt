package no.kristo.finanshub.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.finanshub.ui.designsystem.DsSkjoldKonto

/*
 * «Logg inn med Skjold»: den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md i samle-repoet), lik den i
 * Skjold Media og Skjold Notat. Skjold-kontomerket (fem stolper), aldri en app-logo. Fargene kommer fra designtokenene
 * (DsSkjoldKonto i shared/design/tokens.json), aldri hex her. iOS: SkjoldKontoKnapp.swift.
 * Vises bare når serveren sier at innlogging med Skjold er mulig (skjoldInnlogging i /api/discovery).
 */

private val Staver = listOf(0f to 58.82f, 36.76f to 88.24f, 73.53f to 117.65f, 110.29f to 88.24f, 147.06f to 58.82f)

/** Skjold-kontomerket: fem stolper som henger fra en felles topp. [color] på stolpene, [middle] på den midterste. */
@Composable
fun SkjoldKontoMerke(height: Dp = 16.dp, color: Color = DsSkjoldKonto.secondaryText, middle: Color = DsSkjoldKonto.markAccent, modifier: Modifier = Modifier) {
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

/**
 * Knappen: kapsel 52 dp, full bredde, SemiBold 16. [primary] er gull med mørk tekst; ellers mørk med gull kant (når en annen
 * knapp er hovedknappen). Trykk krymper til 98 % (ikke med «Fjern animasjoner»), tastaturfokus gir en gull ring utenfor,
 * [loading] viser en spinner i stedet for merket.
 */
@Composable
fun SkjoldKontoKnapp(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    text: String = "Logg inn med Skjold",
    primary: Boolean = true,
    loading: Boolean = false,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val focused by interaction.collectIsFocusedAsState()
    val ctx = LocalContext.current
    val utenAnimasjon = remember(ctx) {
        runCatching { android.provider.Settings.Global.getFloat(ctx.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }.getOrDefault(false)
    }
    val scale by animateFloatAsState(if (pressed && !utenAnimasjon) 0.98f else 1f, if (utenAnimasjon) snap() else tween(120), label = "skjold-trykk")
    val ink = if (primary) DsSkjoldKonto.onFill else DsSkjoldKonto.secondaryText
    val shape = RoundedCornerShape(50)
    val surface = if (primary) {
        Modifier.background(Brush.linearGradient(listOf(DsSkjoldKonto.fillStart, DsSkjoldKonto.fillEnd)), shape)
    } else {
        Modifier.background(DsSkjoldKonto.secondarySurface, shape).border(1.5.dp, DsSkjoldKonto.secondaryBorder, shape)
    }

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .fillMaxWidth()
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
                alpha = if (loading) 0.85f else 1f
            }
            .drawWithContent {
                drawContent()
                if (focused) {
                    val ut = 4.dp.toPx()
                    drawRoundRect(
                        color = DsSkjoldKonto.focus,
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
                if (pressed) drawRect(if (primary) DsSkjoldKonto.onFill.copy(alpha = 0.10f) else DsSkjoldKonto.secondaryBorder.copy(alpha = 0.08f))
            }
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = !loading,
                role = Role.Button,
                onClick = onClick,
            )
            .semantics { if (loading) stateDescription = "Venter" }
            .padding(horizontal = 22.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (loading) {
                CircularProgressIndicator(color = ink, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
            } else {
                SkjoldKontoMerke(height = 16.dp, color = ink, middle = if (primary) DsSkjoldKonto.onFill else DsSkjoldKonto.markAccent)
            }
            Text(
                text,
                style = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = ink),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** «eller med brukernavn og passord» mellom Skjold-knappen og passordskjemaet. */
@Composable
fun SkjoldKontoSkille(color: Color, text: String = "eller med brukernavn og passord") {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.weight(1f).height(1.dp).background(color.copy(alpha = 0.35f)))
        Text(text, style = TextStyle(fontSize = 13.sp, color = color), maxLines = 1)
        Box(Modifier.weight(1f).height(1.dp).background(color.copy(alpha = 0.35f)))
    }
}
