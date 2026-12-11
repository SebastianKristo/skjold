package no.skjold.app.screens.player

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.core.model.ItemSummary
import no.skjold.core.util.episodeTitle
import no.skjold.player.AutoNextChain
import no.skjold.player.PlayerUiState

// «Neste episode» i spilleren på telefon og nettbrett (som Apple, NextEpisodeCard.swift): bilde, «S1 · 4. Tittel»,
// en hvit «Spill av»-kapsel og «Lukk». Med helsiden etter avspilling kommer kortet når rulleteksten starter, uten
// nedtelling (nedtellingen står på helsiden). Minimert eller i «Se sammen»: «Spill av om 10» med gull som fyller
// kapselen, eller bare «Spill av neste» etter tre episoder på rad av seg selv.

/** «S1 · 4. Tittel» (bare «S1 · Episode 4» når navnet er generisk) */
fun nextEpisodeLine(item: ItemSummary): String {
    val title = if (item.episodeNumber == null && item.title.isEmpty()) item.showTitle.orEmpty() else item.episodeTitle()
    return listOfNotNull(item.seasonNumber?.let { "S$it" }, title.ifEmpty { null }).joinToString(" · ")
}

@Composable
fun NextEpisodeCard(
    state: PlayerUiState,
    /** Helsiden etter avspilling gjelder: knappen heter bare «Spill av». */
    postPlayMode: Boolean,
    compact: Boolean,
    onPlay: () -> Unit,
    onClose: () -> Unit,
) {
    val next = state.nextEpisode ?: return
    val countdown = state.nextCountdown
    val title = when {
        countdown != null -> "Spill av om $countdown"
        state.nextWaitsForUser -> "Spill av neste"
        postPlayMode -> "Spill av"
        else -> "Spill av nå"
    }
    val progress = countdown?.let {
        val total = AutoNextChain.COUNTDOWN_SECONDS.toFloat()
        ((total - it) / total).coerceIn(0f, 1f)
    }
    val shape = RoundedCornerShape(20.dp)
    Surface(
        shape = shape,
        color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.96f),
        contentColor = Color.White,
        modifier = Modifier
            .width(if (compact) 340.dp else 440.dp)
            .shadow(18.dp, shape)
            .semantics { contentDescription = "Neste episode" },
    ) {
        Row(
            Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(if (compact) 12.dp else 14.dp),
        ) {
            SkjoldImage(
                Img.thumb(next, 400),
                contentDescription = null,
                modifier = Modifier
                    .size(if (compact) 108.dp else 150.dp, if (compact) 61.dp else 84.dp)
                    .clip(RoundedCornerShape(12.dp)),
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(
                    "NESTE EPISODE",
                    fontFamily = PlexMonoFamily,
                    fontWeight = FontWeight.Medium,
                    fontSize = 11.sp,
                    letterSpacing = 1.2.sp,
                    color = Brand.goldLight,
                )
                Text(
                    nextEpisodeLine(next),
                    fontSize = if (compact) 15.sp else 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color.White,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (state.nextWaitsForUser) {
                    Text("Spill av neste når du er klar", fontSize = 13.sp, color = Color.White.copy(alpha = 0.7f))
                }
                Row(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NextEpisodePlayButton(title, progress, onPlay)
                    FilledTonalButton(
                        onClick = onClose,
                        modifier = Modifier.height(36.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp),
                        colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color.White.copy(alpha = 0.12f), contentColor = Color.White),
                    ) {
                        Text("Lukk", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

/** Hvit kapsel; under nedtellingen fylles den med gull fra venstre. */
@Composable
private fun NextEpisodePlayButton(title: String, progress: Float?, onClick: () -> Unit) {
    val fill by animateFloatAsState(progress ?: 0f, tween(1_000, easing = LinearEasing), label = "next-fill")
    Button(
        onClick = onClick,
        modifier = Modifier
            .height(36.dp)
            .clip(CircleShape)
            .drawBehind {
                drawRect(Color.White)
                if (progress != null) drawRect(Brand.gold.copy(alpha = 0.55f), size = Size(size.width * fill, size.height))
            },
        contentPadding = PaddingValues(horizontal = 16.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent,
            contentColor = Color.Black,
        ),
    ) {
        Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
        Box(Modifier.width(4.dp).fillMaxHeight())
        Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}
