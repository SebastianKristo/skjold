package no.skjold.app.screens.player

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.snap
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.geometry.Offset
import no.skjold.app.ui.Motion
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.trykkbar
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.util.episodeName
import no.skjold.core.util.episodeTitle
import no.skjold.player.PostPlayContent
import no.skjold.player.PostPlayText
import kotlin.math.roundToInt

// «Etter avspilling» på telefon og nettbrett (som Apple, PostPlayView.swift, og Plex): når det er ca. 10 sekunder igjen
// tar en helside over spilleren. Videoen står på pause bak.
//
//   Nettopp avspilt        Neste • 4             Neste episodes tittel
//   [kort med ↻]           [kort med ▶]          S3 • E2
//   Tittel / S3 • E1       Tittel / S3 • E2      Omtalen …
//
//   På dekk
//   [kort] [kort] [kort] …   (Fortsett å se og neste episoder i andre serier, fra Hjem)
//
// Målene er Apples: overskriftene 21 sp fet, kortene 157 × 88 med hjørner 5, «Neste» 17 til høyre for det første,
// tittelen til høyre med omtalen. Lav skjerm (telefon liggende): litt høyere opp, og siden ruller. Smal skjerm: loddrett.
// ✕ lukker spilleren, sveip ned (eller tilbake) lukker bare siden (videoen står på pause der den var).

@Composable
fun PostPlayView(
    content: PostPlayContent,
    onReplay: () -> Unit,
    onPlayNext: () -> Unit,
    onPlay: (ItemSummary) -> Unit,
    onDismiss: () -> Unit,
    onClosePlayer: () -> Unit,
) {
    var drag by remember { mutableFloatStateOf(0f) }
    // Følger fingeren 1:1 (snap), fjærer tilbake når den slippes før terskelen.
    val shown by animateFloatAsState(drag, if (drag == 0f) Motion.settle() else snap(), label = "postplay-drag")
    val dragVelocity = remember { VelocityTracker() }
    val density = LocalDensity.current
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .offset { IntOffset(0, shown.roundToInt()) }
            // Mørk overgang fra plomme øverst til dyp blå nederst.
            .background(Brush.verticalGradient(listOf(Color(0xFF2D121E), Color(0xFF121E37))))
            // Hele flaten tar imot trykk og sveip, så ingenting går gjennom til spilleren bak.
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { }
            .pointerInput(Unit) {
                detectVerticalDragGestures(
                    onDragStart = { dragVelocity.resetTracking() },
                    onDragEnd = {
                        // Lukk på avstand ELLER fart (et raskt kast nedover).
                        val speed = dragVelocity.calculateVelocity().y
                        val far = drag > with(density) { 110.dp.toPx() }
                        val flick = drag > with(density) { 16.dp.toPx() } && speed > with(density) { 900.dp.toPx() }
                        if (far || flick) onDismiss() else drag = 0f
                    },
                    onDragCancel = { drag = 0f },
                    onVerticalDrag = { change, dy ->
                        drag = (drag + dy).coerceAtLeast(0f)
                        dragVelocity.addPosition(change.uptimeMillis, Offset(0f, drag))
                    },
                )
            },
    ) {
        val width = maxWidth
        val wide = width >= 700.dp
        val short = maxHeight < 560.dp
        Box(Modifier.fillMaxSize().safeDrawingPadding()) {
            when {
                wide && short -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 24.dp)) {
                    PostPlayWideLayout(content, onReplay, onPlayNext, onPlay, top = 22.dp)
                }
                wide -> PostPlayWideLayout(content, onReplay, onPlayNext, onPlay, top = 52.dp)
                else -> PostPlayCompactLayout(content, onReplay, onPlayNext, onPlay, width)
            }
            IconButton(
                onClick = onClosePlayer,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = if (wide) (if (short) 10.dp else 40.dp) else 6.dp, end = if (wide) 18.dp else 8.dp)
                    .size(44.dp),
            ) {
                Icon(Icons.Rounded.Close, contentDescription = "Lukk spilleren", tint = Color.White, modifier = Modifier.size(26.dp))
            }
        }
    }
}

/** Nettbrett og telefon liggende: kolonnene side om side. */
@Composable
private fun PostPlayWideLayout(
    content: PostPlayContent,
    onReplay: () -> Unit,
    onPlayNext: () -> Unit,
    onPlay: (ItemSummary) -> Unit,
    top: Dp,
) {
    Column(Modifier.fillMaxWidth().padding(top = top, start = 16.dp)) {
        Row(Modifier.heightIn(min = 200.dp), verticalAlignment = Alignment.Top) {
            PostPlayColumn("Nettopp avspilt", content.justPlayed, replay = true, width = 157.dp, onClick = onReplay)
            val next = content.next
            if (next != null) {
                PostPlayColumn(PostPlayText.nextHeader(content.countdown), next, replay = false, width = 157.dp, onClick = onPlayNext, modifier = Modifier.padding(start = 17.dp))
                PostPlayNextDetails(next, content.nextOverview, compact = false, modifier = Modifier.padding(start = 22.dp, top = 35.dp, end = 70.dp))
            }
        }
        PostPlayOnDeck(content.onDeck, cardWidth = 157.dp, gutter = 16.dp, onPlay = onPlay)
    }
}

/** Smal skjerm: de to kortene side om side, så neste episode og «På dekk». */
@Composable
private fun PostPlayCompactLayout(
    content: PostPlayContent,
    onReplay: () -> Unit,
    onPlayNext: () -> Unit,
    onPlay: (ItemSummary) -> Unit,
    maxWidth: Dp,
) {
    val width = ((maxWidth - 16.dp * 2 - 14.dp) / 2).coerceIn(120.dp, 200.dp)
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(top = 58.dp, bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            PostPlayColumn("Nettopp avspilt", content.justPlayed, replay = true, width = width, onClick = onReplay)
            content.next?.let { PostPlayColumn(PostPlayText.nextHeader(content.countdown), it, replay = false, width = width, onClick = onPlayNext) }
        }
        content.next?.let { PostPlayNextDetails(it, content.nextOverview, compact = true, modifier = Modifier.padding(horizontal = 16.dp)) }
        Box(Modifier.padding(start = 16.dp)) {
            PostPlayOnDeck(content.onDeck, cardWidth = 157.dp, gutter = 16.dp, onPlay = onPlay)
        }
    }
}

/** Overskrift, 16:9-kort med rund knapp i midten, tittel og «S3 • E1» midtstilt under. */
@Composable
private fun PostPlayColumn(
    header: String,
    item: ItemSummary,
    replay: Boolean,
    width: Dp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.width(width)) {
        AnimatedContent(
            header,
            transitionSpec = {
                (slideInVertically(tween(220)) { -it / 2 } + fadeIn(tween(220))) togetherWith
                    (slideOutVertically(tween(180)) { it / 2 } + fadeOut(tween(180)))
            },
            label = "postplay-header",
            modifier = Modifier.wrapContentWidth(Alignment.Start, unbounded = true),
        ) { text ->
            Text(
                text,
                fontSize = 21.sp,
                fontWeight = FontWeight.Bold,
                color = Color.White,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier.height(25.dp).semantics { heading() },
            )
        }
        Column(
            Modifier
                .padding(top = 19.dp)
                .fillMaxWidth()
                .trykkbar(onClick = onClick)
                .semantics { contentDescription = (if (replay) "Spill av ${item.title} på nytt" else "Spill av ${item.title}") + ", " + PostPlayText.code(item) },
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(5.dp))) {
                SkjoldImage(Img.thumb(item, 400), contentDescription = null, modifier = Modifier.matchParentSize())
                if (replay) {
                    Box(
                        Modifier
                            .align(Alignment.Center)
                            .size(46.dp)
                            .shadow(8.dp, CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Rounded.Replay, contentDescription = null, tint = Color.White, modifier = Modifier.size(26.dp))
                    }
                } else {
                    PlayGlyph(Modifier.align(Alignment.Center), size = 46.dp, iconSize = 26.dp)
                }
            }
            Text(
                if (item.type == ItemType.EPISODE) item.episodeTitle() else item.title,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 7.dp),
            )
            Text(
                PostPlayText.code(item),
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = Color.White.copy(alpha = 0.55f),
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 3.dp),
            )
        }
    }
}

/** Til høyre for kortene: neste episodes tittel stor, «S3 • E2» og omtalen. */
@Composable
private fun PostPlayNextDetails(next: ItemSummary, overview: String?, compact: Boolean, modifier: Modifier = Modifier) {
    Column(modifier.widthIn(max = 500.dp)) {
        Text(
            if (next.type == ItemType.EPISODE) next.episodeTitle() else next.title,
            fontSize = if (compact) 20.sp else 22.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            PostPlayText.code(next),
            fontSize = if (compact) 18.sp else 22.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            modifier = Modifier.padding(top = if (compact) 8.dp else 18.dp),
        )
        if (!overview.isNullOrEmpty()) {
            Text(
                overview,
                fontSize = 14.sp,
                lineHeight = 20.sp,
                color = Color.White.copy(alpha = 0.68f),
                maxLines = if (compact) 6 else 4,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = if (compact) 10.dp else 16.dp),
            )
        }
    }
}

/** «På dekk»: en vannrett rad med kort (Fortsett å se og neste episoder i andre serier). */
@Composable
private fun PostPlayOnDeck(items: List<ItemSummary>, cardWidth: Dp, gutter: Dp, onPlay: (ItemSummary) -> Unit) {
    if (items.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            "På dekk",
            fontSize = 21.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            modifier = Modifier.height(25.dp).semantics { heading() },
        )
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            contentPadding = PaddingValues(end = gutter),
        ) {
            items(items, key = { it.id }) { item -> PostPlayOnDeckCard(item, cardWidth) { onPlay(item) } }
        }
    }
}

@Composable
private fun PostPlayOnDeckCard(item: ItemSummary, width: Dp, onClick: () -> Unit) {
    val line = PostPlayText.onDeckLine(item)
    Column(
        Modifier
            .width(width)
            .trykkbar(onClick = onClick, onClickLabel = "Spiller av")
            .semantics { contentDescription = listOf(item.title, line).filter { it.isNotEmpty() }.joinToString(", ") },
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(5.dp))) {
            SkjoldImage(Img.thumb(item, 400), contentDescription = null, modifier = Modifier.matchParentSize())
            if (item.userData.progress > 0 && !item.userData.played) {
                ProgressBar(item.userData.progress.toFloat(), horizontal = 8.dp, bottom = 7.dp)
            }
        }
        Text(
            if (item.type == ItemType.EPISODE) (item.episodeName() ?: item.showTitle ?: item.title) else item.title,
            fontSize = 15.sp,
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 6.dp),
        )
        Text(line, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.55f), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
