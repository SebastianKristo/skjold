package no.skjold.tv.screens.party

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Backspace
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import no.skjold.core.auth.DeviceCode
import no.skjold.core.model.ItemType
import no.skjold.core.party.PartyItem
import no.skjold.core.util.episodeCode
import no.skjold.core.util.formatRuntime
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvPlexMono
import no.skjold.tv.ui.focusLift

// Byggeklosser for «Se sammen» på TV: store fliser, tastatur, QR-kort og merkelapper.

fun PartyItem.line(): String =
    if (type == ItemType.EPISODE) listOfNotNull(toSummary().episodeCode(), title.takeIf { it.isNotBlank() }).joinToString(" · ")
    else listOfNotNull(year?.toString(), formatRuntime(runtime)).joinToString(" · ")

@Composable
fun TvPartyEyebrow(text: String, modifier: Modifier = Modifier) {
    Text(text, fontFamily = TvPlexMono, fontSize = 13.sp, letterSpacing = 1.8.sp, color = TvColors.accent, modifier = modifier)
}

/** Stor fokuserbar flis med ikon, tittel og forklaring («Verten velger», «Alle stemmer», «Bli med»). */
@Composable
fun TvPartyTile(
    icon: ImageVector,
    title: String,
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    busy: Boolean = false,
) {
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(24.dp)
    Surface(
        onClick = { if (!busy) onClick() },
        modifier = modifier
            .focusLift(focused, 1.05f)
            .onFocusChanged { focused = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(shape = shape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = TvColors.panel,
            contentColor = TvColors.label,
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
        border = ClickableSurfaceDefaults.border(
            border = Border(BorderStroke(1.dp, TvColors.panelBorder), shape = shape),
            focusedBorder = Border(BorderStroke(2.dp, TvColors.accent), shape = shape),
        ),
    ) {
        Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier
                    .size(52.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(TvColors.accent.copy(alpha = if (focused) 0.28f else 0.16f)),
                contentAlignment = Alignment.Center,
            ) {
                TvIcon(icon, if (focused) Color(0xFF8A5F17) else TvColors.accent, Modifier.size(28.dp))
            }
            Spacer(Modifier.weight(1f))
            Text(if (busy) "…" else title, style = MaterialTheme.typography.titleLarge, color = LocalContentColor.current)
            Text(text, style = MaterialTheme.typography.bodyMedium, color = LocalContentColor.current.copy(alpha = 0.72f))
        }
    }
}

/** Én tast på skjermtastaturet. */
@Composable
fun TvPartyKey(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, width: Dp = 46.dp, icon: ImageVector? = null) {
    Surface(
        onClick = onClick,
        modifier = modifier.size(width = width, height = 46.dp),
        shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.12f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.White.copy(alpha = 0.08f),
            contentColor = TvColors.label.copy(alpha = 0.9f),
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            if (icon != null) TvIcon(icon, LocalContentColor.current, Modifier.size(22.dp))
            else Text(text, fontFamily = TvPlexMono, fontSize = 18.sp, color = LocalContentColor.current)
        }
    }
}

/**
 * Skjermtastatur i rader: [keys] fordelt på rader med [perRow] taster, og en slett-tast (hold = tøm) på slutten.
 * [firstFocus] legges på første tast.
 */
@Composable
fun TvPartyKeyboard(
    keys: List<String>,
    perRow: Int,
    onKey: (String) -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
    firstFocus: FocusRequester? = null,
    deleteLabel: String,
    extra: (@Composable () -> Unit)? = null,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val rows = keys.chunked(perRow)
        rows.forEachIndexed { r, row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEachIndexed { i, k ->
                    TvPartyKey(
                        k,
                        onClick = { onKey(k) },
                        modifier = if (r == 0 && i == 0 && firstFocus != null) Modifier.focusRequester(firstFocus) else Modifier,
                    )
                }
                if (r == rows.lastIndex) {
                    TvPartyKey(deleteLabel, onClick = onDelete, width = 72.dp, icon = Icons.AutoMirrored.Rounded.Backspace)
                    extra?.invoke()
                }
            }
        }
    }
}

/** Åtte ruter for romkoden; neste tomme rute lyser i gull. */
@Composable
fun TvCodeSlots(code: String, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        for (i in 0 until 8) {
            if (i == 4) Spacer(Modifier.width(10.dp))
            val ch = code.getOrNull(i)
            val next = i == code.length
            Box(
                Modifier
                    .size(width = 52.dp, height = 64.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color.White.copy(alpha = if (ch != null) 0.12f else 0.05f))
                    .border(if (next) 2.dp else 1.dp, if (next) TvColors.accent else TvColors.panelBorder, RoundedCornerShape(14.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(ch?.toString() ?: "", fontFamily = TvPlexMono, fontSize = 30.sp, color = TvColors.label)
            }
        }
    }
}

/** Hvitt kort med QR-koden (invitasjonslenken), skarpe kanter. */
@Composable
fun TvQrCard(url: String, description: String, size: Dp = 220.dp) {
    val qr = remember(url) { DeviceCode.qrBitmap(url) }
    Box(
        Modifier
            .size(size)
            .clip(RoundedCornerShape(24.dp))
            .background(Color.White)
            .padding(14.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (qr != null) {
            Image(
                bitmap = qr.asImageBitmap(),
                contentDescription = description,
                filterQuality = FilterQuality.None,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        }
    }
}

/** Liten merkelapp («Vert», «Borte»). */
@Composable
fun TvPartyTag(text: String, gold: Boolean = false, icon: ImageVector? = null) {
    Row(
        Modifier
            .clip(CircleShape)
            .background(if (gold) TvColors.accent.copy(alpha = 0.2f) else Color.White.copy(alpha = 0.08f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            TvIcon(icon, if (gold) TvColors.accentLight else TvColors.secondaryLabel, Modifier.size(15.dp))
            Spacer(Modifier.width(5.dp))
        }
        Text(text, style = MaterialTheme.typography.labelMedium, color = if (gold) TvColors.accentLight else TvColors.secondaryLabel, maxLines = 1)
    }
}

/** Steg med nummer i en ring. */
@Composable
fun TvPartyStep(n: Int, title: String, text: String, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.Top) {
        Box(Modifier.size(32.dp).border(1.dp, TvColors.accent.copy(alpha = 0.6f), CircleShape), contentAlignment = Alignment.Center) {
            Text(n.toString(), fontFamily = TvPlexMono, fontSize = 14.sp, color = TvColors.accent)
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.padding(top = 2.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = TvColors.label)
            Text(text, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel)
        }
    }
}

/** Ramme for panelene på romsiden. */
@Composable
fun TvPartyPanel(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(26.dp)
    Column(
        modifier
            .clip(shape)
            .background(TvColors.panel, shape)
            .border(1.dp, TvColors.panelBorder, shape)
            .padding(22.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) { content() }
}

/** Tynn stolpe for stemmer. */
@Composable
fun TvVoteBar(share: Float, modifier: Modifier = Modifier) {
    Box(modifier.height(5.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.12f))) {
        Box(Modifier.fillMaxWidth(share.coerceIn(0f, 1f)).height(5.dp).clip(CircleShape).background(TvColors.accent))
    }
}
