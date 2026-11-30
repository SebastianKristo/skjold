package no.skjold.app.screens.party

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.Motion
import no.skjold.app.ui.pressScale
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.model.ItemType
import no.skjold.core.party.PartyItem
import no.skjold.core.util.episodeCode
import no.skjold.core.util.formatRuntime

// Små byggeklosser for «Se sammen»-sidene (telefon og nettbrett).

/** «S1 E3 · Tittel» for episoder, «2019 · 1 t 52 min» for filmer. */
fun PartyItem.line(): String =
    if (type == ItemType.EPISODE) listOfNotNull(toSummary().episodeCode(), title.takeIf { it.isNotBlank() }).joinToString(" · ")
    else listOfNotNull(year?.toString(), formatRuntime(runtime)).joinToString(" · ")

/** Liten overskrift i Plex Mono med god sperring («SE SAMMEN»). */
@Composable
fun PartyEyebrow(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        fontFamily = PlexMonoFamily,
        fontSize = 12.sp,
        letterSpacing = 1.6.sp,
        color = Skj.colors.accent,
        modifier = modifier,
    )
}

/** Avrundet kort med glass og hårstrek, som på nettet. */
@Composable
fun PartyCard(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val c = Skj.colors
    val shape = RoundedCornerShape(20.dp)
    Column(
        modifier
            .clip(shape)
            .background(c.glass, shape)
            .border(0.5.dp, c.separator, shape)
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) { content() }
}

/** Rundt ikon i gull på et svakt gullfelt (kortenes topp). */
@Composable
fun PartyCardIcon(icon: ImageVector) {
    val c = Skj.colors
    Box(
        Modifier
            .size(44.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(c.accent.copy(alpha = 0.16f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, null, tint = c.accent, modifier = Modifier.size(24.dp))
    }
}

/** Hvit kapselknapp (hovedhandling), mørk tekst. Følger lyst / mørkt tema. */
@Composable
fun PartyCapsule(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    white: Boolean = true,
    busy: Boolean = false,
    enabled: Boolean = true,
    danger: Boolean = false,
) {
    val c = Skj.colors
    val interaction = remember { MutableInteractionSource() }
    val bg = when {
        danger -> Color(0x33E8564A)
        white -> c.label
        else -> c.glass
    }
    val fg = when {
        danger -> Color(0xFFFF8A80)
        white -> c.background
        else -> c.label
    }
    Row(
        modifier
            .height(48.dp)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(if (enabled) bg else bg.copy(alpha = bg.alpha * 0.45f))
            .then(if (white || danger) Modifier else Modifier.border(0.5.dp, c.separator, CircleShape))
            .clickable(interactionSource = interaction, indication = LocalIndication.current, enabled = enabled && !busy, onClick = onClick)
            .padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (busy) {
            CircularProgressIndicator(color = fg, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(10.dp))
        } else if (icon != null) {
            Icon(icon, null, tint = fg.copy(alpha = if (enabled) 1f else 0.6f), modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = fg.copy(alpha = if (enabled) 1f else 0.6f), maxLines = 1)
    }
}

/** «Verten velger» / «Alle stemmer»: valgbar flis med ikon, tittel, forklaring og hake. */
@Composable
fun RowScope.PartyModeTile(icon: ImageVector, title: String, text: String, selected: Boolean, onClick: () -> Unit) {
    val c = Skj.colors
    val shape = RoundedCornerShape(16.dp)
    val interaction = remember { MutableInteractionSource() }
    val border by animateColorAsState(if (selected) c.accent else c.separator, Motion.micro(), label = "mode-border")
    val fill by animateColorAsState(if (selected) c.accent.copy(alpha = 0.10f) else Color.Transparent, Motion.micro(), label = "mode-fill")
    Column(
        Modifier
            .weight(1f)
            .pressScale(interaction)
            .clip(shape)
            .background(fill, shape)
            .border(if (selected) 1.5.dp else 0.5.dp, border, shape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = if (selected) c.accent else c.secondaryLabel, modifier = Modifier.size(22.dp))
            Spacer(Modifier.weight(1f))
            Box(
                Modifier
                    .size(20.dp)
                    .clip(CircleShape)
                    .background(if (selected) c.accent else Color.Transparent)
                    .border(1.dp, if (selected) c.accent else c.separator, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                if (selected) Icon(Icons.Rounded.Check, null, tint = c.onAccent, modifier = Modifier.size(14.dp))
            }
        }
        Text(title, style = MaterialTheme.typography.titleSmall, color = c.label)
        Text(text, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel)
    }
}

/** Nummerert steg («1 Åpne et rom»). */
@Composable
fun PartyStep(n: Int, title: String, text: String, modifier: Modifier = Modifier) {
    val c = Skj.colors
    Row(modifier, verticalAlignment = Alignment.Top) {
        Box(
            Modifier
                .size(28.dp)
                .clip(CircleShape)
                .border(1.dp, c.accent.copy(alpha = 0.6f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(n.toString(), fontFamily = PlexMonoFamily, fontSize = 13.sp, color = c.accent)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.padding(top = 3.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = c.label)
            Text(text, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel)
        }
    }
}

/** Liten merkelapp («Vert», «Borte»). */
@Composable
fun PartyTag(text: String, gold: Boolean = false, icon: ImageVector? = null) {
    val c = Skj.colors
    Row(
        Modifier
            .clip(CircleShape)
            .background(if (gold) c.accent.copy(alpha = 0.18f) else c.glass)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = if (gold) c.accent else c.secondaryLabel, modifier = Modifier.size(13.dp))
            Spacer(Modifier.width(4.dp))
        }
        Text(text, style = MaterialTheme.typography.labelSmall, color = if (gold) c.accent else c.secondaryLabel, maxLines = 1)
    }
}
