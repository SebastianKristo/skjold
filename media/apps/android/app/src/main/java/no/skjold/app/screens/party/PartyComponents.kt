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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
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
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.Motion
import no.skjold.app.ui.pressScale
import no.skjold.app.screens.settings.SkjoldLoading
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.model.ItemType
import no.skjold.core.party.PartyItem
import no.skjold.core.util.episodeCode
import no.skjold.core.util.formatRuntime

// Små byggeklosser for «Se sammen»-sidene (telefon og nettbrett), som PartyComponents.swift og PartyViews.swift på iOS,
// men med Material 3 Expressive-flater i stedet for glass. Sidene er alltid mørke (som på iOS).

/** «S1 E3 · Tittel» for episoder, «2019 · 1 t 52 min» for filmer. */
fun PartyItem.line(): String =
    if (type == ItemType.EPISODE) listOfNotNull(toSummary().episodeCode(), title.takeIf { it.isNotBlank() }).joinToString(" · ")
    else listOfNotNull(year?.toString(), formatRuntime(runtime)).joinToString(" · ")

/** Liten overskrift i IBM Plex Mono med god sperring («SE SAMMEN · …»), som på iOS. */
@Composable
fun PartyEyebrow(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(),
        fontFamily = PlexMonoFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        letterSpacing = 1.7.sp,
        color = Brand.goldLight,
        modifier = modifier,
    )
}

/**
 * Kortene i «Se sammen» (iOS `PartyCard`: 24 pt hjørner, 22 pt luft). Material 3 Expressive: tonal flate med en
 * svak kant i stedet for glass.
 */
@Composable
fun PartyCard(modifier: Modifier = Modifier, padding: Dp = 22.dp, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(24.dp)
    Column(
        modifier
            .clip(shape)
            .background(MaterialTheme.colorScheme.surfaceContainer, shape)
            .border(1.dp, Color.White.copy(alpha = 0.08f), shape)
            .padding(padding),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) { content() }
}

/** Rundt ikon i gull på et svakt gullfelt (kortenes topp). */
@Composable
fun PartyCardIcon(icon: ImageVector) {
    Box(
        Modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(Brand.gold.copy(alpha = 0.16f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, null, tint = Brand.goldLight, modifier = Modifier.size(22.dp))
    }
}

/**
 * Kapselknappen (iOS `PartyButtonStyle`): hvit (hovedvalg, svart tekst), tonal (andre valg, hvit tekst og svak kant)
 * eller rød (avslutt). [compact] = den lave utgaven (34 dp) brukt i lister og kort.
 */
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
    compact: Boolean = false,
) {
    val interaction = remember { MutableInteractionSource() }
    val red = Color(0xFFFF6B5E)
    val bg = when {
        danger -> red.copy(alpha = 0.12f)
        white -> Color(0xFFF2F2F2)
        else -> MaterialTheme.colorScheme.surfaceContainerHighest
    }
    val fg = when {
        danger -> red
        white -> Color.Black
        else -> Color.White
    }
    val stroke = when {
        danger -> red.copy(alpha = 0.4f)
        white -> Color.Transparent
        else -> Color.White.copy(alpha = 0.14f)
    }
    val alpha = if (enabled) 1f else 0.45f
    Row(
        modifier
            .heightIn(min = if (compact) 34.dp else 46.dp)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(bg.copy(alpha = bg.alpha * alpha))
            .border(1.dp, stroke.copy(alpha = stroke.alpha * alpha), CircleShape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, enabled = enabled && !busy, onClick = onClick)
            .padding(horizontal = if (compact) 14.dp else 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (busy) {
            SkjoldLoading(size = if (compact) 22.dp else 28.dp, color = fg)
        } else {
            if (icon != null) {
                Icon(icon, null, tint = fg.copy(alpha = alpha), modifier = Modifier.size(if (compact) 16.dp else 18.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(
                text,
                fontSize = if (compact) 14.sp else 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = fg.copy(alpha = alpha),
                maxLines = 1,
            )
        }
    }
}

/** «Verten velger» / «Alle stemmer»: valgbar flis med ikon, tittel, forklaring og hake (iOS `modeTile`). */
@Composable
fun RowScope.PartyModeTile(icon: ImageVector, title: String, text: String, selected: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    val interaction = remember { MutableInteractionSource() }
    val border by animateColorAsState(
        if (selected) Brand.goldLight.copy(alpha = 0.7f) else Color.White.copy(alpha = 0.1f),
        Motion.micro(),
        label = "mode-border",
    )
    val fill by animateColorAsState(
        if (selected) Brand.gold.copy(alpha = 0.16f) else Color.White.copy(alpha = 0.04f),
        Motion.micro(),
        label = "mode-fill",
    )
    Column(
        Modifier
            .weight(1f)
            .pressScale(interaction)
            .clip(shape)
            .background(fill, shape)
            .border(if (selected) 1.5.dp else 1.dp, border, shape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick)
            .semantics { this.selected = selected }
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = if (selected) Brand.goldLight else Color.White.copy(alpha = 0.75f), modifier = Modifier.size(20.dp))
            Spacer(Modifier.weight(1f))
            Box(
                Modifier
                    .size(20.dp)
                    .clip(CircleShape)
                    .background(if (selected) Brand.goldLight else Color.Transparent)
                    .border(1.5.dp, if (selected) Brand.goldLight else Color.White.copy(alpha = 0.3f), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                if (selected) Icon(Icons.Rounded.Check, null, tint = Color.Black, modifier = Modifier.size(14.dp))
            }
        }
        Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, color = Color.White)
        Text(text, style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.6f))
    }
}

/** Nummerert steg («1 Åpne et rom»): gull sirkel med svart tall i IBM Plex Mono, som på iOS. */
@Composable
fun PartyStep(n: Int, title: String, text: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.Top) {
        Box(
            Modifier
                .size(30.dp)
                .clip(CircleShape)
                .background(Brand.goldLight),
            contentAlignment = Alignment.Center,
        ) {
            Text(n.toString(), fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 15.sp, color = Color.Black)
        }
        Spacer(Modifier.width(14.dp))
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = Color.White)
            Text(text, style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.62f))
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
            .background(if (gold) c.accent.copy(alpha = 0.18f) else MaterialTheme.colorScheme.surfaceContainerHighest)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = if (gold) Brand.goldLight else c.secondaryLabel, modifier = Modifier.size(13.dp))
            Spacer(Modifier.width(4.dp))
        }
        Text(text, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold, color = if (gold) Brand.goldLight else c.secondaryLabel, maxLines = 1)
    }
}
