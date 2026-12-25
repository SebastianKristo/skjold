package no.skjold.app.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import no.skjold.app.ui.Motion
import no.skjold.app.ui.pressScale
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.shimmer
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.R
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemType
import no.skjold.core.util.episodeCode
import no.skjold.core.util.episodeFacts
import no.skjold.core.util.episodeName
import no.skjold.core.util.subtitleLine
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextDecoration
import no.skjold.app.ui.trykkbar

// ---------------------------------------------------------------- surfaces

/** Translucent "glass" surface (DESIGN.md: surface elevated + hairline separator). */
@Composable
fun GlassSurface(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(12.dp),
    strong: Boolean = false,
    content: @Composable BoxScope.() -> Unit,
) {
    val c = Skj.colors
    Box(
        modifier = modifier
            .clip(shape)
            .background(if (strong) c.glassStrong else c.glass, shape)
            .border(0.5.dp, c.separator, shape),
        content = content,
    )
}

@Composable
fun SkjoldImage(
    model: Any?,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    placeholderText: String? = null,
) {
    // Diskret lysstreif over plassholderen til bildet er lastet (Coil toner selve bildet inn).
    var loading by remember(model) { mutableStateOf(model != null) }
    val bak = loading || model == null || !no.skjold.app.ui.Maal.uten("plass")
    Box((if (bak) modifier.background(Skj.colors.placeholder) else modifier).shimmer(loading), contentAlignment = Alignment.Center) {
        if (placeholderText != null && bak) {
            Text(
                placeholderText,
                style = MaterialTheme.typography.bodySmall,
                color = Skj.colors.secondaryLabel,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(8.dp),
            )
        }
        if (model != null) {
            AsyncImage(
                model = model,
                contentDescription = contentDescription,
                contentScale = contentScale,
                modifier = Modifier.fillMaxSize(),
                onState = { if (it is AsyncImagePainter.State.Success || it is AsyncImagePainter.State.Error) loading = false },
            )
        }
    }
}

/** Gradient that fades artwork into the page background. */
fun Modifier.fadeToBackground(background: Color, startFraction: Float = 0.35f): Modifier = this.background(
    Brush.verticalGradient(
        0f to Color.Transparent,
        startFraction to Color.Transparent,
        1f to background,
    ),
)

// ---------------------------------------------------------------- images

object Img {
    fun poster(item: BaseItem, width: Int = 300): String? {
        val urls = Skjold.graph.urls
        return urls.image(item.posterUrl, width)
            ?: if (item.type == ItemType.EPISODE && item.showId != null) urls.itemImage(item.showId!!, "poster", width) else null
    }

    fun thumb(item: BaseItem, width: Int = 560): String? {
        val urls = Skjold.graph.urls
        return urls.image(item.thumbUrl, width) ?: urls.image(item.backdropUrl, width)
            ?: if (item.showId != null) urls.itemImage(item.showId!!, "backdrop", width) else null
    }

    fun backdrop(item: BaseItem, width: Int = 1280): String? = Skjold.graph.urls.image(item.backdropUrl ?: item.thumbUrl, width)
    fun logo(item: BaseItem, width: Int = 600): String? = Skjold.graph.urls.image(item.logoUrl, width)
    fun person(url: String?, width: Int = 240): String? = Skjold.graph.urls.image(url, width)

    // Huskede varianter for kort i lister: adressen bygges (to HttpUrl-tolkninger) bare når bildet, bredden eller
    // serveren endres, ikke ved hver omtegning av kortet.

    @Composable
    fun rememberPoster(item: BaseItem, width: Int = 300): String? =
        remember(item.id, item.posterUrl, item.type, item.showId, width, serverKey()) { poster(item, width) }

    @Composable
    fun rememberThumb(item: BaseItem, width: Int = 560): String? =
        remember(item.id, item.thumbUrl, item.backdropUrl, item.showId, width, serverKey()) { thumb(item, width) }

    @Composable
    fun rememberPerson(url: String?, width: Int = 240): String? =
        remember(url, width, serverKey()) { person(url, width) }

    private fun serverKey(): String? = Skjold.graph.session.current.serverUrl
}

// ---------------------------------------------------------------- cards

@Composable
fun ProgressLine(progress: Float, modifier: Modifier = Modifier, height: Dp = 3.dp, track: Color = Color.White.copy(alpha = 0.25f)) {
    Box(modifier.height(height).clip(CircleShape).background(track)) {
        Box(
            Modifier
                .fillMaxWidth(progress.coerceIn(0f, 1f))
                .height(height)
                .clip(CircleShape)
                .background(Skj.colors.accent),
        )
    }
}

@Composable
fun PlayedBadge(modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(22.dp)
            .clip(CircleShape)
            .background(Skj.colors.success),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Rounded.Check, contentDescription = stringResource(R.string.watched), tint = Color.White, modifier = Modifier.size(15.dp))
    }
}

@Composable
fun CountBadge(count: Int, modifier: Modifier = Modifier) {
    Box(
        modifier
            .clip(CircleShape)
            .background(Skj.colors.accent)
            .padding(horizontal = 7.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(count.toString(), style = MaterialTheme.typography.labelMedium, color = Skj.colors.onAccent, fontWeight = FontWeight.Bold)
    }
}

/** 2:3 poster card with title, played badge / unplayed count and progress. */
@Composable
fun PosterCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    title: String = item.title,
    caption: String? = item.subtitleLine(),
    imageModel: Any? = Img.rememberPoster(item),
    onLongClick: (() -> Unit)? = null,
    /** Episoder: serienavnet og linjen under blir egne lenker (se [CardLine]); tar id-en som skal åpnes. */
    onOpenItem: ((String) -> Unit)? = null,
) {
    val shape = RoundedCornerShape(12.dp)
    val interaction = remember { MutableInteractionSource() }
    Column(modifier) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .pressScale(interaction)
                .clip(shape)
                .combinedClickable(
                    interactionSource = interaction,
                    indication = LocalIndication.current,
                    onClick = onClick,
                    onLongClick = onLongClick,
                )
                .border(0.5.dp, Skj.colors.separator, shape),
        ) {
            SkjoldImage(imageModel, item.title, Modifier.fillMaxSize(), placeholderText = item.title)
            val ud = item.userData
            if (ud.played) {
                PlayedBadge(Modifier.align(Alignment.TopEnd).padding(6.dp))
            } else if ((item.unplayedCount ?: 0) > 0 && item.type != ItemType.MOVIE) {
                CountBadge(item.unplayedCount ?: 0, Modifier.align(Alignment.TopEnd).padding(6.dp))
            }
            if (!ud.played && ud.progress > 0.01) {
                ProgressLine(
                    ud.progress.toFloat(),
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 8.dp),
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        CardLine(title, item, onOpenItem, MaterialTheme.typography.bodySmall, Skj.colors.label, FontWeight.SemiBold, toShow = title == item.showTitle)
        if (caption != null) {
            CardLine(caption, item, onOpenItem, MaterialTheme.typography.bodySmall, Skj.colors.secondaryLabel)
        }
    }
}

/** 16:9 thumbnail card (continue watching / next up / episodes). */
@Composable
fun ThumbCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    title: String = if (item.type == ItemType.EPISODE) (item.showTitle ?: item.title) else item.title,
    caption: String? = if (item.type == ItemType.EPISODE) {
        listOfNotNull(item.episodeCode(), item.episodeName()).joinToString(" · ").ifBlank { null }
    } else item.subtitleLine(),
    /** Episodes («Neste episode», «Fortsett»): "52 min · ★ 7,3" under the caption. */
    facts: String? = if (item.type == ItemType.EPISODE) item.episodeFacts() else null,
    imageModel: Any? = Img.rememberThumb(item),
    onLongClick: (() -> Unit)? = null,
    /** Episoder: serienavnet og linjene under blir egne lenker (se [CardLine]); tar id-en som skal åpnes. */
    onOpenItem: ((String) -> Unit)? = null,
) {
    val shape = RoundedCornerShape(12.dp)
    val interaction = remember { MutableInteractionSource() }
    Column(modifier) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .pressScale(interaction)
                .clip(shape)
                .combinedClickable(
                    interactionSource = interaction,
                    indication = LocalIndication.current,
                    onClick = onClick,
                    onLongClick = onLongClick,
                )
                .border(0.5.dp, Skj.colors.separator, shape),
        ) {
            SkjoldImage(imageModel, title, Modifier.fillMaxSize(), placeholderText = title)
            val ud = item.userData
            if (ud.played) PlayedBadge(Modifier.align(Alignment.TopEnd).padding(6.dp))
            if (!ud.played && ud.progress > 0.01) {
                Box(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .height(28.dp)
                        .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.6f)))),
                )
                ProgressLine(
                    ud.progress.toFloat(),
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        CardLine(title, item, onOpenItem, MaterialTheme.typography.bodySmall, Skj.colors.label, FontWeight.SemiBold, toShow = title == item.showTitle)
        if (caption != null) {
            CardLine(caption, item, onOpenItem, MaterialTheme.typography.bodySmall, Skj.colors.secondaryLabel)
        }
        if (facts != null) {
            CardLine(facts, item, onOpenItem, MaterialTheme.typography.labelSmall, Skj.colors.secondaryLabel.copy(alpha = 0.8f))
        }
    }
}

/**
 * En tekstlinje under et kort. For episoder med [onOpenItem] er linjen en egen lenke (eierens ønske 3.12.2026, samme
 * regel som web og Apple): serienavnet ([toShow]) åpner serien, episodenavnet og episodelinjen åpner episoden.
 * Bildet over er kortets egen knapp som før, og teksten ligger utenfor det, så et trykk her åpner bare lenken.
 */
@Composable
private fun CardLine(
    text: String,
    item: BaseItem,
    onOpenItem: ((String) -> Unit)?,
    style: TextStyle,
    color: Color,
    fontWeight: FontWeight? = null,
    toShow: Boolean = false,
) {
    if (onOpenItem == null || item.type != ItemType.EPISODE) {
        Text(text, style = style, fontWeight = fontWeight, color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
        return
    }
    val showId = item.showId
    if (toShow && showId != null) {
        CardTextLink(text, "Åpne serien $text", style, color, fontWeight) { onOpenItem(showId) }
    } else {
        CardTextLink(text, "Åpne episoden $text", style, color, fontWeight) { onOpenItem(item.id) }
    }
}

/**
 * Serien eller episoden i teksten under et kort: TalkBack leser [description] («Åpne serien Doc») som en knapp, og med
 * mus, styreflate eller tastatur får teksten pekerhånd og understrek.
 */
@Composable
fun CardTextLink(text: String, description: String, style: TextStyle, color: Color, fontWeight: FontWeight? = null, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    val focused by interaction.collectIsFocusedAsState()
    Text(
        text,
        style = style,
        fontWeight = fontWeight,
        color = color,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        textDecoration = if (hovered || focused) TextDecoration.Underline else null,
        modifier = Modifier
            .pointerHoverIcon(PointerIcon.Hand)
            .hoverable(interaction)
            .clickable(interactionSource = interaction, indication = null, role = Role.Button, onClickLabel = description, onClick = onClick)
            .semantics { contentDescription = description },
    )
}

@Composable
fun PersonCircle(name: String, role: String?, imageUrl: String?, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 76.dp) {
    val interaction = remember { MutableInteractionSource() }
    Column(
        modifier
            .width(size + 12.dp)
            .pressScale(interaction)
            .clip(RoundedCornerShape(12.dp))
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        SkjoldImage(
            imageUrl,
            name,
            Modifier
                .size(size)
                .clip(CircleShape)
                .border(0.5.dp, Skj.colors.separator, CircleShape),
            placeholderText = name.split(" ").mapNotNull { it.firstOrNull()?.toString() }.take(2).joinToString(""),
        )
        Spacer(Modifier.height(6.dp))
        Text(name, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = Skj.colors.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (!role.isNullOrBlank()) {
            Text(role, style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ---------------------------------------------------------------- shelves & headers

@Composable
fun SectionHeader(title: String, modifier: Modifier = Modifier, action: (@Composable RowScope.() -> Unit)? = null) {
    Row(
        modifier
            .fillMaxWidth()
            .padding(horizontal = Skj.gutter)
            .padding(top = 20.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleLarge, color = Skj.colors.label, modifier = Modifier.weight(1f))
        action?.invoke(this)
    }
}

enum class ShelfStyle { Poster, Thumb }

@Composable
fun <T : BaseItem> Shelf(
    title: String,
    items: List<T>,
    onClick: (T) -> Unit,
    style: ShelfStyle = ShelfStyle.Poster,
    onLongClick: ((T) -> Unit)? = null,
    /** Egen tittel og linje under plakatkortene («Nylig utgitte episoder»: serienavnet og «S1 E3»). */
    cardTitle: ((T) -> String)? = null,
    cardCaption: ((T) -> String?)? = null,
    /** «Se alle»: › ved overskriften, og trykk på overskriften åpner listen. */
    onSeeAll: (() -> Unit)? = null,
    /** Episodekort: serienavnet og episodelinjene er egne lenker som åpner serien / episoden (tar id-en). */
    onOpenItem: ((String) -> Unit)? = null,
) {
    if (items.isEmpty()) return
    // Stabile nøkler: kort som flyttes eller forsvinner («Fortsett å se» etter avspilling) glir på plass.
    val keys = remember(items) { uniqueKeys(items) }
    val firstAppearance = rememberFirstAppearance()
    Column {
        if (onSeeAll != null) {
            SectionHeader(title, Modifier.trykkbar(onClickLabel = "Se alle", onClick = onSeeAll)) {
                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = "Se alle", tint = Skj.colors.secondaryLabel)
            }
        } else {
            SectionHeader(title)
        }
        // iOS LayoutMetrics: telefon 118/250 brede kort med 12 mellom, nettbrett 150/300 med 22 mellom
        val tablet = Skj.tablet
        LazyRow(
            contentPadding = PaddingValues(horizontal = Skj.gutter),
            horizontalArrangement = Arrangement.spacedBy(if (tablet) 22.dp else 12.dp),
        ) {
            itemsIndexed(items, key = { i, _ -> keys.getOrElse(i) { "i$i" } }) { index, item ->
                val motion = Modifier.animateItem().staggeredEntrance(index, firstAppearance)
                when (style) {
                    ShelfStyle.Poster -> PosterCard(
                        item, onClick = { onClick(item) }, modifier = motion.width(if (tablet) 150.dp else 118.dp),
                        title = cardTitle?.invoke(item) ?: item.title,
                        caption = if (cardCaption != null) cardCaption(item) else item.subtitleLine(),
                        onLongClick = onLongClick?.let { { it(item) } },
                        onOpenItem = onOpenItem,
                    )
                    ShelfStyle.Thumb -> ThumbCard(
                        item, onClick = { onClick(item) }, modifier = motion.width(if (tablet) 300.dp else 250.dp),
                        onLongClick = onLongClick?.let { { it(item) } },
                        onOpenItem = onOpenItem,
                    )
                }
            }
        }
    }
}

/** Nøkler for lazy-lister: ID-en, og ID + plass for en eventuell dublett (to like nøkler krasjer listen). */
fun uniqueKeys(items: List<BaseItem>): List<String> {
    val seen = HashSet<String>()
    return items.mapIndexed { i, item -> if (seen.add(item.id)) item.id else "${item.id}#$i" }
}

/** Large title header (34/700) with optional trailing actions. */
@Composable
fun LargeTitle(title: String, modifier: Modifier = Modifier, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(horizontal = Skj.gutter)
            .padding(top = 12.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.headlineLarge, color = Skj.colors.label, modifier = Modifier.weight(1f))
        actions()
    }
}

// ---------------------------------------------------------------- pills & buttons

/** Metadata pill – caption 12/500 uppercase. */
@Composable
fun Pill(text: String, modifier: Modifier = Modifier, emphasized: Boolean = false) {
    val c = Skj.colors
    Box(
        modifier
            .clip(RoundedCornerShape(6.dp))
            .background(if (emphasized) c.label.copy(alpha = 0.9f) else c.glass)
            .border(0.5.dp, c.separator, RoundedCornerShape(6.dp))
            .padding(horizontal = 7.dp, vertical = 3.dp),
    ) {
        Text(
            text.uppercase(),
            style = MaterialTheme.typography.labelSmall,
            color = if (emphasized) c.background else c.label,
            maxLines = 1,
        )
    }
}

/** Primary capsule button in Skjold amber, optionally showing playback progress. */
@Composable
fun AccentButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    progress: Float? = null,
    enabled: Boolean = true,
) {
    val c = Skj.colors
    val interaction = remember { MutableInteractionSource() }
    Box(
        modifier
            .height(50.dp)
            .pressScale(interaction)
            .clip(RoundedCornerShape(12.dp))
            .background(if (enabled) c.accent else c.accent.copy(alpha = 0.4f))
            .clickable(interactionSource = interaction, indication = LocalIndication.current, enabled = enabled, onClick = onClick)
            .padding(horizontal = 20.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
            if (icon != null) {
                Icon(icon, contentDescription = null, tint = c.onAccent, modifier = Modifier.size(22.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = MaterialTheme.typography.labelLarge, color = c.onAccent, maxLines = 1)
        }
        if (progress != null && progress > 0f) {
            ProgressLine(
                progress,
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth(0.6f)
                    .padding(bottom = 6.dp),
                height = 3.dp,
                track = c.onAccent.copy(alpha = 0.2f),
            )
        }
    }
}

@Composable
fun GlassButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null) {
    val c = Skj.colors
    val interaction = remember { MutableInteractionSource() }
    Row(
        modifier
            .height(50.dp)
            .pressScale(interaction)
            .clip(RoundedCornerShape(12.dp))
            .background(c.glass)
            .border(BorderStroke(0.5.dp, c.separator), RoundedCornerShape(12.dp))
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick)
            .padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = c.label, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = MaterialTheme.typography.labelLarge, color = c.label, maxLines = 1)
    }
}

/** Round translucent icon button (44 dp touch target). */
@Composable
fun GlassIconButton(
    icon: ImageVector,
    contentDescription: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tint: Color = Skj.colors.label,
    size: Dp = 44.dp,
    active: Boolean = false,
) {
    val c = Skj.colors
    val interaction = remember { MutableInteractionSource() }
    val reduced = rememberReducedMotion()
    val background by animateColorAsState(if (active) c.accent.copy(alpha = 0.22f) else c.glass, Motion.micro(), label = "icon-bg")
    val iconTint by animateColorAsState(if (active) c.accent else tint, Motion.micro(), label = "icon-tint")
    // Lite «pop» når ikonet slås av eller på (favoritt, sett), ikke første gang det vises.
    val pop = remember { Animatable(1f) }
    var lastActive by remember { mutableStateOf(active) }
    LaunchedEffect(active) {
        if (active != lastActive) {
            lastActive = active
            if (!reduced) {
                pop.animateTo(1.18f, tween(90, easing = Motion.EaseOut))
                pop.animateTo(1f, Motion.spring())
            }
        }
    }
    Box(
        modifier
            .size(size)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(background)
            .border(0.5.dp, c.separator, CircleShape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon,
            contentDescription = contentDescription,
            tint = iconTint,
            modifier = Modifier
                .size(size * 0.5f)
                .graphicsLayer {
                    scaleX = pop.value
                    scaleY = pop.value
                },
        )
    }
}

/** Capsule chip used for filters and season pickers. */
@Composable
fun ChoiceChip(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null) {
    val c = Skj.colors
    val interaction = remember { MutableInteractionSource() }
    val background by animateColorAsState(if (selected) c.label else c.glass, Motion.micro(), label = "chip-bg")
    val content by animateColorAsState(if (selected) c.background else c.label, Motion.micro(), label = "chip-content")
    Row(
        modifier
            .height(34.dp)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(background)
            .border(0.5.dp, if (selected) Color.Transparent else c.separator, CircleShape)
            .clickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = content, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(
            text,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = content,
            maxLines = 1,
        )
    }
}

// ---------------------------------------------------------------- inputs

@Composable
fun SkjoldTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    password: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onDone: () -> Unit = {},
    singleLine: Boolean = true,
) {
    val c = Skj.colors
    TextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = placeholder?.let { { Text(it, maxLines = 1, overflow = TextOverflow.Ellipsis) } },
        singleLine = singleLine,
        visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            keyboardType = if (password) KeyboardType.Password else keyboardType,
            imeAction = imeAction,
            autoCorrectEnabled = false,
        ),
        keyboardActions = KeyboardActions(onDone = { onDone() }, onGo = { onDone() }, onSearch = { onDone() }),
        shape = RoundedCornerShape(12.dp),
        colors = TextFieldDefaults.colors(
            focusedContainerColor = c.glass,
            unfocusedContainerColor = c.glass,
            disabledContainerColor = c.glass,
            focusedIndicatorColor = Color.Transparent,
            unfocusedIndicatorColor = Color.Transparent,
            disabledIndicatorColor = Color.Transparent,
            cursorColor = c.accent,
            focusedLabelColor = c.accent,
            unfocusedLabelColor = c.secondaryLabel,
            focusedTextColor = c.label,
            unfocusedTextColor = c.label,
        ),
        modifier = modifier.fillMaxWidth(),
    )
}

// ---------------------------------------------------------------- states

/** Lasting midt på flaten: Material 3 Expressive-indikatoren (formene som pulserer) i Skjold-gull. */
@OptIn(androidx.compose.material3.ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun LoadingBox(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        androidx.compose.material3.LoadingIndicator(color = Skj.colors.accent, modifier = Modifier.size(48.dp))
    }
}

@Composable
fun ErrorBox(
    message: String,
    modifier: Modifier = Modifier,
    offline: Boolean = false,
    onRetry: (() -> Unit)? = null,
    secondaryAction: Pair<String, () -> Unit>? = null,
) {
    Box(modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(
                if (offline) Icons.Rounded.CloudOff else Icons.Rounded.ErrorOutline,
                contentDescription = null,
                tint = Skj.colors.secondaryLabel,
                modifier = Modifier.size(44.dp),
            )
            Text(message, style = MaterialTheme.typography.bodyLarge, color = Skj.colors.label)
            if (onRetry != null) AccentButton(stringResource(R.string.retry), onRetry)
            if (secondaryAction != null) GlassButton(secondaryAction.first, secondaryAction.second)
        }
    }
}

@Composable
fun EmptyState(title: String, message: String?, icon: ImageVector, modifier: Modifier = Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, contentDescription = null, tint = Skj.colors.secondaryLabel, modifier = Modifier.size(48.dp))
        Text(title, style = MaterialTheme.typography.titleMedium, color = Skj.colors.label)
        if (message != null) Text(message, style = MaterialTheme.typography.bodyMedium, color = Skj.colors.secondaryLabel)
    }
}

/** Thin line with «SKUESPILLERE» written upwards, between the crew and the cast in «Skuespillere og team». */
@Composable
fun CreditDivider(height: Dp = 76.dp) {
    Row(
        Modifier.height(height).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.width(1.dp).fillMaxHeight().background(MaterialTheme.colorScheme.outlineVariant))
        Box(Modifier.width(12.dp).fillMaxHeight(), contentAlignment = Alignment.Center) {
            Text(
                "SKUESPILLERE",
                style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 2.sp),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                softWrap = false,
                modifier = Modifier.wrapContentSize(unbounded = true).graphicsLayer { rotationZ = -90f },
            )
        }
    }
}
