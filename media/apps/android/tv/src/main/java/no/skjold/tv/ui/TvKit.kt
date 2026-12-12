package no.skjold.tv.ui

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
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
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.em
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

/**
 * Helskjerms bilde som toner over når [url] endres (TVBackdrop): mørkt fra venstre og nederst, en svak gull glød nede
 * til venstre, og [dim] (0…1) demper hele bildet (når radene har glidd opp over omtalen). [strongLeft] = detaljsider.
 */
@Composable
fun TvBackdrop(url: String?, modifier: Modifier = Modifier, strongLeft: Boolean = false, dim: Float = 0f) {
    val dimmed by animateFloatAsState(dim, tween(400, easing = Motion.EaseOut), label = "backdrop-dim")
    Box(modifier.fillMaxSize().background(TvColors.background)) {
        Crossfade(targetState = url, animationSpec = tween(600, easing = Motion.EaseOut), label = "backdrop") { u ->
            if (u != null) AsyncImage(model = u, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        Box(
            Modifier
                .fillMaxSize()
                .background(
                    Brush.horizontalGradient(
                        0f to Color.Black.copy(alpha = if (strongLeft) 0.95f else 0.9f),
                        0.42f to Color.Black.copy(alpha = if (strongLeft) 0.7f else 0.5f),
                        0.82f to Color.Transparent,
                    ),
                ),
        )
        Box(
            Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        0.3f to Color.Transparent,
                        0.78f to TvColors.background.copy(alpha = 0.82f),
                        1f to TvColors.background,
                    ),
                ),
        )
        // Svak, varm Skjold-glød nede til venstre.
        Box(
            Modifier
                .fillMaxSize()
                .drawBehind {
                    drawRect(
                        Brush.radialGradient(
                            listOf(TvColors.accent.copy(alpha = 0.16f), TvColors.accent.copy(alpha = 0f)),
                            center = androidx.compose.ui.geometry.Offset(0f, size.height),
                            radius = 450.dp.toPx(),
                        ),
                    )
                },
        )
        if (dimmed > 0f) Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = dimmed)))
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
 * Kort som på Apple TV (TVPosterCard / TVThumbCard / TVEpisodeCard): plakat 2:3 (110 dp) eller 16:9 (200 dp) med
 * avrundede hjørner, hake for sett eller antall usette øverst til høyre, gull fremdriftslinje nederst og tittel og
 * én eller to linjer under. Fokus som tvOS-kortene: kortet løftes (1,1×), får skygge og en lys glans over bildet.
 *
 * [badge] gir et merke som «E3» / «✓ E3» (TVCardTag) i stedet for haken. [title] / [caption] / [extra] er linjene under;
 * standard er tvOS-appens tekster ([tvPosterCaption], [tvThumbSubtitle]).
 */
@Composable
fun TvArtCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: TvCardStyle = TvCardStyle.Poster,
    /** null = fill the cell (grids). */
    width: Dp? = if (style == TvCardStyle.Poster) TvChrome.posterWidth else TvChrome.thumbWidth,
    badge: String? = null,
    showTitle: Boolean = true,
    title: String? = null,
    // Standardverdiene huskes per kort: fokus og glansen tegner kortet om, og da skal ikke tekstene og
    // bildeadressen regnes ut på nytt.
    caption: String? = remember(item, style) { if (style == TvCardStyle.Poster) item.tvPosterCaption() else item.tvThumbSubtitle() },
    extra: String? = remember(item, style, caption) {
        if (style == TvCardStyle.Thumb && item.type == ItemType.EPISODE && caption == item.tvThumbSubtitle()) item.tvEpisodeFacts() else null
    },
    imageUrl: String? = TvImg.rememberCard(item, style),
    focusRequester: FocusRequester? = null,
    onFocus: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
    overlay: (@Composable BoxScope.() -> Unit)? = null,
) {
    var focused by remember { mutableStateOf(false) }
    val corner = if (style == TvCardStyle.Poster) 8.dp else 7.dp
    val shape = RoundedCornerShape(corner)
    val gloss = animateFloatAsState(if (focused) 1f else 0f, Motion.micro(), label = "card-gloss")
    // Bare «synlig / ikke synlig» leses under komponeringen; selve toningen leses i tegnelaget, så kortet
    // ikke komponeres på nytt for hvert bilde i animasjonen.
    val glossOn by remember { derivedStateOf { gloss.value > 0f } }
    // Fokus: kortet løftes med en myk fjær og tegnes over naboene.
    Column(modifier.zIndex(if (focused) 1f else 0f).then(if (width != null) Modifier.width(width) else Modifier.fillMaxWidth())) {
        Surface(
            onClick = onClick,
            onLongClick = onLongClick,
            modifier = Modifier
                .focusLift(focused, focusedScale = 1.1f)
                .fillMaxWidth()
                .aspectRatio(if (style == TvCardStyle.Poster) 2f / 3f else 16f / 9f)
                .then(if (focusRequester != null) Modifier.focusRequester(focusRequester) else Modifier)
                .rememberedFocus()
                .onFocusChanged {
                    focused = it.isFocused || it.hasFocus
                    if (it.isFocused) onFocus?.invoke()
                },
            shape = ClickableSurfaceDefaults.shape(shape = shape),
            scale = ClickableSurfaceDefaults.scale(focusedScale = 1f),
            glow = cardGlow(),
            colors = ClickableSurfaceDefaults.colors(containerColor = TvColors.placeholder, focusedContainerColor = TvColors.placeholder),
        ) {
            Box(Modifier.fillMaxSize()) {
                TvImage(imageUrl, item.title, Modifier.fillMaxSize(), placeholder = heroTitle(item))
                val ud = item.userData
                if (badge != null) {
                    TvCardTag(badge, Modifier.align(Alignment.TopEnd).padding(6.dp), checked = ud.played)
                } else {
                    TvPlayedBadge(item, Modifier.align(Alignment.TopEnd).padding(if (style == TvCardStyle.Poster) 4.dp else 5.dp))
                }
                if (ud.isResumable) {
                    TvProgress(
                        ud.progress.toFloat(),
                        Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .padding(horizontal = if (style == TvCardStyle.Poster) 6.dp else 8.dp, vertical = if (style == TvCardStyle.Poster) 6.dp else 7.dp),
                        height = 3.dp,
                    )
                }
                overlay?.invoke(this)
                // Glansen tvOS legger over kortet i fokus.
                if (glossOn) {
                    Box(
                        Modifier
                            .matchParentSize()
                            .graphicsLayer { alpha = gloss.value }
                            .background(
                                Brush.linearGradient(
                                    0f to Color.White.copy(alpha = 0.22f),
                                    0.45f to Color.White.copy(alpha = 0.04f),
                                    1f to Color.Transparent,
                                ),
                            ),
                    )
                }
            }
        }
        if (showTitle) {
            Spacer(Modifier.height(9.dp))
            Text(
                title ?: item.cardTitle,
                style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!caption.isNullOrBlank()) {
                Text(
                    caption,
                    style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp, fontWeight = FontWeight.Medium),
                    color = Color.White.copy(alpha = 0.6f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 1.dp),
                )
            }
            if (!extra.isNullOrBlank()) {
                Text(
                    extra,
                    style = TextStyle(fontFamily = TvSora, fontSize = 9.5.sp, fontWeight = FontWeight.Medium),
                    color = Color.White.copy(alpha = 0.45f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** Linjen under en plakat (TVPosterCard.caption): «S1:E3 · 20 min igjen», «31 min igjen» eller «2024 · ★ 7,3». */
fun BaseItem.tvPosterCaption(): String? {
    val ud = userData
    if (type == ItemType.EPISODE) {
        return listOfNotNull(colonCode(), if (ud.isResumable) formatRemaining(ud.position, runtime) else null).joinToString(" · ").ifBlank { null }
    }
    if (ud.isResumable) return formatRemaining(ud.position, runtime)
    return listOfNotNull(year?.toString(), formatStars(rating)).joinToString(" · ").ifBlank { null }
}

/** Linjen under et 16:9-kort (TVThumbCard): «S02E03 · Tittel», «31 min igjen» eller året. */
fun BaseItem.tvThumbSubtitle(): String? {
    if (type == ItemType.EPISODE) return listOfNotNull(paddedCode(), title.takeIf { it.isNotBlank() }).joinToString(" · ").ifBlank { null }
    if (userData.isResumable) return formatRemaining(userData.position, runtime)
    return year?.toString()
}

/** Tredje linje under episoder: «48 min · ★ 7,3». */
fun BaseItem.tvEpisodeFacts(): String? =
    listOfNotNull(formatRuntime(runtime), formatStars(rating)).joinToString(" · ").ifBlank { null }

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
 * Glasspanel som glir inn fra høyre (spillerens «Undertekster» / «Innstillinger», som menyene på tvOS 26).
 * Plasser det med `Modifier.align(Alignment.CenterEnd)` i en Box.
 */
@Composable
fun TvSidePanel(
    title: String,
    modifier: Modifier = Modifier,
    width: Dp = 330.dp,
    state: LazyListState = rememberLazyListState(),
    content: LazyListScope.() -> Unit,
) {
    val shape = RoundedCornerShape(19.dp)
    Box(
        modifier
            .fillMaxHeight()
            .padding(top = 30.dp, bottom = 30.dp, end = 30.dp)
            .width(width)
            .tvGlassPanel(shape),
    ) {
        LazyColumn(state = state, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            item("panel-title") {
                Text(title, style = tvSora(17.sp), color = TvColors.label, modifier = Modifier.padding(start = 12.dp, bottom = 8.dp))
            }
            content()
        }
    }
}

/**
 * Rad i et sidepanel: tittel og eventuelt en linje under, en verdi til høyre, en hake foran for valgt spor
 * ([radio] = valgt eller ikke, som tvOS-menyene) eller en pil for undersider. Hvit med svart tekst i fokus.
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
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        focusedScale = 1.02f,
        shadow = false,
    ) { _ ->
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = if (supporting != null) 6.dp else 9.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val color = LocalContentColor.current
            if (radio != null) {
                Box(Modifier.width(16.dp)) {
                    if (radio) TvIcon(Icons.Rounded.Check, color, Modifier.size(13.dp))
                }
                Spacer(Modifier.width(6.dp))
            }
            Column(Modifier.weight(1f)) {
                Text(title, style = TextStyle(fontFamily = TvSora, fontSize = 13.sp, fontWeight = FontWeight.SemiBold), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (supporting != null) {
                    Text(supporting, style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp), color = color.copy(alpha = 0.65f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (value != null) {
                Spacer(Modifier.width(10.dp))
                Text(value, style = TextStyle(fontFamily = TvSora, fontSize = 11.5.sp), color = color.copy(alpha = 0.7f), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 160.dp))
            }
            if (chevron) {
                Spacer(Modifier.width(6.dp))
                TvIcon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, color.copy(alpha = 0.6f), Modifier.size(16.dp))
            }
        }
    }
}

/** Small uppercase heading inside a panel. */
@Composable
fun TvPanelHeader(text: String) {
    Text(text.uppercase(), style = tvMono(9.sp, tracking = 0.08.em), color = TvColors.secondaryLabel, modifier = Modifier.padding(start = 12.dp, top = 12.dp, bottom = 4.dp))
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
