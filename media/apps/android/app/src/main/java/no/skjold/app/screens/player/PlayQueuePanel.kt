package no.skjold.app.screens.player

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.trykkbar
import no.skjold.core.model.ItemSummary
import no.skjold.core.util.episodeTitle
import no.skjold.player.PlayerUiState
import no.skjold.player.PostPlayText

// «Spillekø» (som Apple, PlayQueuePanel.swift i Plex-stil): en vannrett rad med episodekort (16:9) som starter på
// episoden som spilles og fortsetter gjennom resten av sesongen og inn i neste. Sveip opp i spilleren eller trykk
// «Spillekø»; sveip ned, trykk utenfor eller pila skjuler den. «Spillekø» 20 sp fet over raden, kort 157 × 88 (150 på
// telefon) med hjørner 5, spill-symbol bare på den neste, tittel 15 og grå «S3 • E1 • Serie» 13 under.

@Composable
fun PlayQueuePanel(
    state: PlayerUiState,
    cardWidth: Dp,
    gutter: Dp,
    onSelect: (ItemSummary) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queue = state.queue
    val listState = rememberLazyListState()
    // Ny episode i gang: køen starter på den igjen – rull tilbake til starten.
    LaunchedEffect(queue.firstOrNull()?.id) { if (queue.isNotEmpty()) listState.animateScrollToItem(0) }
    Column(
        modifier
            .fillMaxWidth()
            .padding(bottom = 34.dp)
            .semantics { contentDescription = "Spillekø" },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            "Spillekø",
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            modifier = Modifier.padding(horizontal = gutter).semantics { heading() },
        )
        LazyRow(
            state = listState,
            contentPadding = PaddingValues(horizontal = gutter),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            itemsIndexed(queue, key = { _, item -> item.id }) { index, item ->
                val isCurrent = item.id == state.itemId
                val isNext = !isCurrent && index == 1 && queue.firstOrNull()?.id == state.itemId
                PlayQueueCard(state, item, isCurrent, isNext, cardWidth) { onSelect(item) }
            }
        }
    }
}

/** Ett episodekort: stillbilde med spill-symbol på den neste, merke på sette, fremdrift, tittel og «S3 • E1 • Serie». */
@Composable
private fun PlayQueueCard(state: PlayerUiState, item: ItemSummary, isCurrent: Boolean, isNext: Boolean, width: Dp, onClick: () -> Unit) {
    val line = PostPlayText.queueLine(item)
    Column(
        Modifier
            .width(width)
            .trykkbar(onClick = onClick)
            .semantics {
                contentDescription = listOf(item.episodeTitle(), line).filter { it.isNotEmpty() }.joinToString(", ")
                stateDescription = if (isCurrent) "Spilles nå" else if (item.userData.played) "Sett" else ""
            },
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(5.dp))
                .background(Color(0xFF1C1C20)),
        ) {
            SkjoldImage(Img.thumb(item, 400), contentDescription = null, modifier = Modifier.matchParentSize())
            if (isNext) PlayGlyph(Modifier.align(Alignment.Center), size = 46.dp, iconSize = 26.dp)
            if (item.userData.played && !isCurrent) {
                Box(
                    Modifier
                        .align(Alignment.TopEnd)
                        .padding(8.dp)
                        .size(22.dp)
                        .background(Skj.colors.success, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(15.dp))
                }
            }
            // Den som spilles følger avspillingen; de andre viser hvor langt brukeren har sett.
            val fraction = when {
                isCurrent -> if (state.durationSec > 0) (state.positionSec / state.durationSec).toFloat() else 0f
                item.userData.progress > 0 && !item.userData.played -> item.userData.progress.toFloat()
                else -> null
            }
            if (fraction != null) ProgressBar(fraction, horizontal = 9.dp, bottom = 8.dp)
        }
        Text(
            item.episodeTitle(),
            fontSize = 15.sp,
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 6.dp),
        )
        Text(line, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.6f), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Mørk sirkel med ▶ (kortene i spillekøen og på helsiden). */
@Composable
fun PlayGlyph(modifier: Modifier = Modifier, size: Dp = 46.dp, iconSize: Dp = 24.dp, tint: Color = Color.White) {
    Box(
        modifier
            .size(size)
            .shadow(8.dp, CircleShape)
            .background(Color.Black.copy(alpha = 0.55f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = tint, modifier = Modifier.size(iconSize))
    }
}

/** Tynn fremdriftslinje nederst på et kort (gull på grått). */
@Composable
fun BoxScope.ProgressBar(fraction: Float, horizontal: Dp, bottom: Dp) {
    Box(
        Modifier
            .align(Alignment.BottomCenter)
            .padding(start = horizontal, end = horizontal, bottom = bottom)
            .fillMaxWidth()
            .height(3.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.28f)),
    ) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(3.dp).background(Skj.colors.accent, CircleShape))
    }
}

/** Gull for «spilles nå» i køen (samme som Apple). */
internal val NowPlayingGold = Brand.goldLight
