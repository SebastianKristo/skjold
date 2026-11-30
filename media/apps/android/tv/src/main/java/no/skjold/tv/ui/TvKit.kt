package no.skjold.tv.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import kotlinx.coroutines.delay
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.util.formatDate
import no.skjold.core.util.formatRuntime
import no.skjold.core.util.formatStars
import java.time.LocalTime
import java.time.format.DateTimeFormatter

// Skjold TV building blocks: translucent chips and panels, image-only cards, round actions, clock.

// ------------------------------------------------------------------ focus memory

/**
 * Remembers the last focused card in the content area, so → from the side menu returns to it
 * (instead of whatever card happens to lie to the right of the expanded menu).
 */
class TvFocusMemory {
    var last: FocusRequester? = null

    /** Moves focus back to the last card. False when there is none (or it has left the composition). */
    fun restore(): Boolean {
        val r = last ?: return false
        return runCatching { r.requestFocus() }.isSuccess
    }
}

val LocalTvFocusMemory = staticCompositionLocalOf<TvFocusMemory?> { null }

/** Registers this focusable in [LocalTvFocusMemory]. Put it before the focus target (e.g. in a Surface's modifier). */
@Composable
fun Modifier.rememberedFocus(): Modifier {
    val memory = LocalTvFocusMemory.current ?: return this
    val requester = remember { FocusRequester() }
    return this
        .focusRequester(requester)
        .onFocusChanged { if (it.isFocused) memory.last = requester }
}

// ------------------------------------------------------------------ text helpers

fun BaseItem.premiereText(): String? = when (this) {
    is ItemSummary -> premiereDate
    is ItemDetail -> premiereDate
    else -> null
}

fun BaseItem.overviewText(): String? = when (this) {
    is ItemSummary -> overview
    is ItemDetail -> overview
    else -> null
}?.takeIf { it.isNotBlank() }

/**
 * One meta line under the title: episodes «S1 · E10 · 16. juni 2026 · 48 min», movies «2024 · 1 t 52 min · ★ 7,3 · Drama»,
 * shows «2019 · 3 sesonger · ★ 8,1 · Drama».
 */
fun BaseItem.heroMeta(): String = when (type) {
    ItemType.EPISODE -> listOfNotNull(
        seasonNumber?.let { "S$it" },
        episodeNumber?.let { "E$it" },
        formatDate(premiereText()),
        formatRuntime(runtime),
        formatStars(rating),
    )
    ItemType.SHOW -> listOfNotNull(
        year?.toString(),
        childCount?.let { if (it == 1) "1 sesong" else "$it sesonger" },
        formatStars(rating),
        genres.take(2).joinToString(", ").ifBlank { null },
    )
    ItemType.SEASON -> listOfNotNull(showTitle, childCount?.let { "$it episoder" }, year?.toString())
    else -> listOfNotNull(
        year?.toString(),
        formatRuntime(runtime),
        formatStars(rating),
        genres.take(2).joinToString(", ").ifBlank { null },
    )
}.joinToString(" · ")

/** Logo for the hero: an episode borrows its show's logo. */
fun heroLogo(item: BaseItem): String? =
    if (item.type == ItemType.EPISODE || item.type == ItemType.SEASON) {
        item.showId?.let { Skjold.graph.urls.itemImage(it, "logo", 800) }
    } else {
        TvImg.logo(item)
    }

/** Backdrop for the hero: an episode shows its show's artwork (the still is used on the card). */
fun heroBackdrop(item: BaseItem): String? =
    if ((item.type == ItemType.EPISODE || item.type == ItemType.SEASON) && item.showId != null) {
        Skjold.graph.urls.itemImage(item.showId!!, "backdrop", 1920)
    } else {
        TvImg.backdrop(item)
    }

/** Title shown when there is no logo: the show name for episodes. */
fun heroTitle(item: BaseItem): String =
    if (item.type == ItemType.EPISODE || item.type == ItemType.SEASON) item.showTitle ?: item.title else item.title

// ------------------------------------------------------------------ backdrop + logo

/** Full-bleed artwork that crossfades when [url] changes, darkened towards the left and the bottom. */
@Composable
fun TvBackdrop(url: String?, modifier: Modifier = Modifier, leftShade: Float = 0.55f) {
    Box(modifier.fillMaxSize().background(TvColors.background)) {
        Crossfade(targetState = url, animationSpec = tween(Motion.ENTER + 80, easing = Motion.EaseOut), label = "backdrop") { u ->
            if (u != null) AsyncImage(model = u, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        Box(
            Modifier
                .fillMaxSize()
                .background(
                    Brush.horizontalGradient(
                        0f to TvColors.background.copy(alpha = 0.92f),
                        leftShade to TvColors.background.copy(alpha = 0.35f),
                        1f to Color.Transparent,
                    ),
                ),
        )
        Box(
            Modifier
                .fillMaxSize()
                .background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.35f), 0.3f to Color.Transparent, 0.62f to Color.Transparent, 1f to TvColors.background)),
        )
    }
}

/** The title's logo, or the title in Sora when there is no logo (or it fails to load). */
@Composable
fun TvLogoOrTitle(
    logoUrl: String?,
    title: String,
    modifier: Modifier = Modifier,
    height: Dp = 84.dp,
    maxWidth: Dp = 380.dp,
    style: TextStyle = MaterialTheme.typography.headlineLarge,
) {
    var failed by remember(logoUrl) { mutableStateOf(false) }
    if (logoUrl == null || failed) {
        Text(title, style = style, color = TvColors.label, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = modifier.widthIn(max = maxWidth + 120.dp))
    } else {
        AsyncImage(
            model = logoUrl,
            contentDescription = title,
            modifier = modifier.height(height).widthIn(max = maxWidth).fillMaxWidth(),
            onState = { if (it is AsyncImagePainter.State.Error) failed = true },
            alignment = Alignment.BottomStart,
            contentScale = ContentScale.Fit,
        )
    }
}

// ------------------------------------------------------------------ clock

private val clockFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")

/** Small clock capsule, top right on browse screens. */
@Composable
fun TvClock(modifier: Modifier = Modifier) {
    var now by remember { mutableStateOf(LocalTime.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(((60 - LocalTime.now().second) * 1000L).coerceAtLeast(1_000L))
            now = LocalTime.now()
        }
    }
    Box(
        modifier
            .clip(CircleShape)
            .background(TvColors.chip)
            .border(1.dp, TvColors.panelBorder, CircleShape)
            .padding(horizontal = 14.dp, vertical = 6.dp),
    ) {
        Text(now.format(clockFormat), style = MaterialTheme.typography.labelMedium, color = TvColors.label)
    }
}

// ------------------------------------------------------------------ chips

/** Capsule chip. [selected] = outlined, focus = warm white fill. */
@Composable
fun TvChip(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    icon: ImageVector? = null,
    onLongClick: (() -> Unit)? = null,
    containerColor: Color = Color.Transparent,
) {
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        modifier = modifier.height(40.dp),
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.05f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Color.White.copy(alpha = 0.16f) else containerColor,
            contentColor = if (selected) TvColors.label else TvColors.label.copy(alpha = 0.82f),
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
        border = ClickableSurfaceDefaults.border(
            border = Border(BorderStroke(1.5.dp, if (selected) Color.White.copy(alpha = 0.75f) else Color.Transparent), shape = CircleShape),
            focusedBorder = Border(BorderStroke(1.5.dp, Color.Transparent), shape = CircleShape),
        ),
    ) {
        Row(Modifier.fillMaxHeight().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                TvIcon(icon, LocalContentColor.current, Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = MaterialTheme.typography.titleSmall, maxLines = 1)
        }
    }
}

/** Translucent capsule holding a set of chips («Anbefalt / Bla gjennom / Kategorier»). */
@Composable
fun TvChipBar(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier, firstFocus: FocusRequester? = null) {
    Row(
        modifier
            .clip(CircleShape)
            .background(TvColors.chip)
            .border(1.dp, TvColors.panelBorder, CircleShape)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEachIndexed { i, label ->
            TvChip(
                label,
                onClick = { onSelect(i) },
                selected = i == selected,
                modifier = if (i == selected && firstFocus != null) Modifier.focusRequester(firstFocus) else Modifier,
            )
        }
    }
}

// ------------------------------------------------------------------ cards

/**
 * Image-only card for TV rows (the hero above shows the focused item's details). Posters 2:3, stills 16:9,
 * progress line, «✓ E1» / «E3» badge, unwatched count for shows.
 */
@Composable
fun TvArtCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: TvCardStyle = TvCardStyle.Poster,
    /** null = fill the cell (grids). */
    width: Dp? = if (style == TvCardStyle.Poster) 118.dp else 236.dp,
    badge: String? = null,
    showTitle: Boolean = false,
    caption: String? = null,
    imageUrl: String? = if (style == TvCardStyle.Poster) TvImg.poster(item) else TvImg.thumb(item),
    focusRequester: FocusRequester? = null,
    onFocus: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
) {
    var focused by remember { mutableStateOf(false) }
    // Fokus: kortet løftes med en myk fjær og tegnes over naboene.
    Column(modifier.zIndex(if (focused) 1f else 0f).then(if (width != null) Modifier.width(width) else Modifier.fillMaxWidth())) {
        Surface(
            onClick = onClick,
            onLongClick = onLongClick,
            modifier = Modifier
                .focusLift(focused)
                .fillMaxWidth()
                .aspectRatio(if (style == TvCardStyle.Poster) 2f / 3f else 16f / 9f)
                .then(if (focusRequester != null) Modifier.focusRequester(focusRequester) else Modifier)
                .rememberedFocus()
                .onFocusChanged {
                    focused = it.isFocused || it.hasFocus
                    if (it.isFocused) onFocus?.invoke()
                },
            shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(12.dp)),
            scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
            border = cardBorder(),
            glow = cardGlow(),
            colors = ClickableSurfaceDefaults.colors(containerColor = TvColors.placeholder, focusedContainerColor = TvColors.placeholder),
        ) {
            Box(Modifier.fillMaxSize()) {
                TvImage(imageUrl, item.title, Modifier.fillMaxSize(), placeholder = heroTitle(item))
                val ud = item.userData
                val played = ud.played
                if (played || badge != null) {
                    Row(
                        Modifier
                            .align(Alignment.TopEnd)
                            .padding(7.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(Color.Black.copy(alpha = 0.66f))
                            .padding(horizontal = 7.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (played) TvIcon(Icons.Rounded.Check, Color.White, Modifier.size(14.dp))
                        if (played && badge != null) Spacer(Modifier.width(4.dp))
                        if (badge != null) Text(badge, style = MaterialTheme.typography.labelMedium, color = Color.White, maxLines = 1)
                    }
                } else if ((item.unplayedCount ?: 0) > 0 && item.type != ItemType.MOVIE && item.type != ItemType.EPISODE) {
                    Box(
                        Modifier
                            .align(Alignment.TopEnd)
                            .padding(7.dp)
                            .clip(CircleShape)
                            .background(TvColors.accent)
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) { Text("${item.unplayedCount}", color = TvColors.onAccent, style = MaterialTheme.typography.labelMedium) }
                }
                if (!played && ud.progress > 0.01) {
                    TvProgress(ud.progress.toFloat(), Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 10.dp, vertical = 9.dp), height = 4.dp)
                }
            }
        }
        if (showTitle) {
            Spacer(Modifier.height(10.dp))
            Text(
                item.title,
                style = MaterialTheme.typography.titleSmall,
                color = if (focused) TvColors.label else TvColors.label.copy(alpha = 0.82f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!caption.isNullOrBlank()) {
                Text(caption, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** Row heading with the gutter. */
@Composable
fun TvRowTitle(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.titleMedium, color = TvColors.label, modifier = modifier.padding(start = TvGutter, bottom = 4.dp))
}

// ------------------------------------------------------------------ round actions

data class TvAction(
    val icon: ImageVector,
    val label: String,
    val onClick: () -> Unit,
    /** Shown in gold (favourite on, watched). */
    val active: Boolean = false,
)

/** Row of round icon actions; the focused action's name is shown underneath. */
@Composable
fun TvActionRow(actions: List<TvAction>, modifier: Modifier = Modifier, firstFocus: FocusRequester? = null) {
    var focusedLabel by remember { mutableStateOf<String?>(null) }
    Column(modifier) {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.CenterVertically) {
            actions.forEachIndexed { i, a ->
                Surface(
                    onClick = a.onClick,
                    modifier = Modifier
                        .size(50.dp)
                        .then(if (i == 0 && firstFocus != null) Modifier.focusRequester(firstFocus) else Modifier)
                        .onFocusChanged {
                            if (it.isFocused) focusedLabel = a.label
                            else if (focusedLabel == a.label && !it.hasFocus) focusedLabel = null
                        },
                    shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.12f),
                    colors = ClickableSurfaceDefaults.colors(
                        containerColor = Color.White.copy(alpha = 0.12f),
                        contentColor = if (a.active) TvColors.accentLight else TvColors.label,
                        focusedContainerColor = TvColors.focusFill,
                        focusedContentColor = if (a.active) TvColors.accent else TvColors.onFocusFill,
                    ),
                    border = ClickableSurfaceDefaults.border(
                        border = Border(BorderStroke(1.dp, TvColors.panelBorder), shape = CircleShape),
                    ),
                    glow = cardGlow(),
                ) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        TvIcon(a.icon, LocalContentColor.current, Modifier.size(24.dp))
                    }
                }
            }
        }
        Text(
            focusedLabel ?: "",
            style = MaterialTheme.typography.labelLarge,
            color = TvColors.label,
            maxLines = 1,
            modifier = Modifier.padding(top = 10.dp, start = 4.dp).height(20.dp),
        )
    }
}

// ------------------------------------------------------------------ side panels

/**
 * Glass panel sliding in from the right (player «Undertekster» / «Innstillinger»). Place it with
 * `Modifier.align(Alignment.CenterEnd)` in a Box.
 */
@Composable
fun TvSidePanel(
    title: String,
    modifier: Modifier = Modifier,
    width: Dp = 440.dp,
    state: LazyListState = rememberLazyListState(),
    content: LazyListScope.() -> Unit,
) {
    val shape = RoundedCornerShape(28.dp)
    Box(
        modifier
            .fillMaxHeight()
            .padding(top = 24.dp, bottom = 24.dp, end = 24.dp)
            .width(width)
            .clip(shape)
            .background(TvColors.panel)
            .border(1.dp, TvColors.panelBorder, shape),
    ) {
        LazyColumn(state = state, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 24.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            item("panel-title") {
                Text(title, style = MaterialTheme.typography.headlineMedium, color = TvColors.label, modifier = Modifier.padding(start = 14.dp, bottom = 14.dp))
            }
            content()
        }
    }
}

/**
 * Row in a side panel: title + optional second line, a value on the right («Opprinnelig»), a radio dot
 * ([radio] = selected or not) or a chevron for sub-pages.
 */
@Composable
fun TvPanelRow(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    value: String? = null,
    radio: Boolean? = null,
    chevron: Boolean = false,
) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(26.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            contentColor = TvColors.label,
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp, vertical = if (supporting != null) 9.dp else 13.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val color = LocalContentColor.current
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (supporting != null) {
                    Text(supporting, style = MaterialTheme.typography.bodySmall, color = color.copy(alpha = 0.7f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (value != null) {
                Spacer(Modifier.width(12.dp))
                Text(value, style = MaterialTheme.typography.bodyMedium, color = color.copy(alpha = 0.75f), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 200.dp))
            }
            if (radio != null) {
                Spacer(Modifier.width(14.dp))
                Box(Modifier.size(20.dp).border(2.dp, color.copy(alpha = if (radio) 1f else 0.5f), CircleShape), contentAlignment = Alignment.Center) {
                    if (radio) Box(Modifier.size(10.dp).clip(CircleShape).background(if (color == TvColors.label) TvColors.accentLight else color))
                }
            }
            if (chevron) {
                Spacer(Modifier.width(8.dp))
                TvIcon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, color.copy(alpha = 0.7f), Modifier.size(22.dp))
            }
        }
    }
}

/** Small uppercase heading inside a panel. */
@Composable
fun TvPanelHeader(text: String) {
    Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, color = TvColors.secondaryLabel, modifier = Modifier.padding(start = 18.dp, top = 14.dp, bottom = 4.dp))
}

/** Outlined age-rating tag («12», «TV-MA»). */
@Composable
fun TvRatingTag(text: String) {
    Box(
        Modifier
            .border(1.dp, Color.White.copy(alpha = 0.7f), RoundedCornerShape(5.dp))
            .padding(horizontal = 6.dp, vertical = 1.dp),
    ) {
        Text(text, style = MaterialTheme.typography.labelSmall, color = TvColors.label, maxLines = 1)
    }
}
