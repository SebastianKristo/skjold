package no.skjold.tv.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.tv.material3.Border
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Glow
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemType
import no.skjold.core.util.episodeCode
import no.skjold.core.util.episodeFacts
import no.skjold.core.util.subtitleLine

object TvImg {
    fun poster(item: BaseItem, w: Int = 342): String? {
        val urls = Skjold.graph.urls
        return urls.image(item.posterUrl, w)
            ?: item.showId?.takeIf { item.type == ItemType.EPISODE }?.let { urls.itemImage(it, "poster", w) }
    }

    fun thumb(item: BaseItem, w: Int = 640): String? {
        val urls = Skjold.graph.urls
        return urls.image(item.thumbUrl, w) ?: urls.image(item.backdropUrl, w)
            ?: item.showId?.let { urls.itemImage(it, "backdrop", w) }
    }

    fun backdrop(item: BaseItem, w: Int = 1920): String? = Skjold.graph.urls.image(item.backdropUrl ?: item.thumbUrl, w)
    fun logo(item: BaseItem): String? = Skjold.graph.urls.image(item.logoUrl, 800)

    /**
     * Kortbildet (plakat eller miniatyr), husket per kort: adressen bygges (to HttpUrl-tolkninger) bare når bildet,
     * stilen eller serveren endres, ikke ved hver omtegning (fokus tegner kortet om flere ganger).
     */
    @Composable
    fun rememberCard(item: BaseItem, style: TvCardStyle): String? = remember(
        item.id, item.posterUrl, item.thumbUrl, item.backdropUrl, item.type, item.showId, style,
        Skjold.graph.session.current.serverUrl,
    ) { if (style == TvCardStyle.Poster) poster(item) else thumb(item) }
}

/** Nøkler for lazy-lister: ID-en, og ID + plass for en eventuell dublett (to like nøkler krasjer listen). */
fun tvUniqueKeys(ids: List<String>): List<String> {
    val seen = HashSet<String>()
    return ids.mapIndexed { i, id -> if (seen.add(id)) id else "$id#$i" }
}

@Composable
fun TvIcon(icon: ImageVector, tint: Color, modifier: Modifier = Modifier.size(24.dp)) {
    Image(icon, contentDescription = null, colorFilter = ColorFilter.tint(tint), modifier = modifier)
}

@Composable
fun TvImage(model: Any?, contentDescription: String?, modifier: Modifier = Modifier, contentScale: ContentScale = ContentScale.Crop, placeholder: String? = null) {
    // Diskret lysstreif over plassholderen til bildet er lastet (Coil toner selve bildet inn).
    var loading by remember(model) { mutableStateOf(model != null) }
    Box(modifier.background(TvColors.placeholder).shimmer(loading), contentAlignment = Alignment.Center) {
        if (placeholder != null) {
            Text(placeholder, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel, maxLines = 3, modifier = Modifier.padding(8.dp))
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

@Composable
fun TvProgress(progress: Float, modifier: Modifier = Modifier, height: Dp = 4.dp) {
    Box(modifier.height(height).clip(CircleShape).background(Color.White.copy(alpha = 0.3f))) {
        Box(Modifier.fillMaxWidth(progress.coerceIn(0.02f, 1f)).height(height).clip(CircleShape).background(TvColors.accentLight))
    }
}

/** Focus scale 1.06 + gold focus ring + soft shadow (DESIGN.md "Focus is the UI on TV"). */
@Composable
internal fun cardBorder() = ClickableSurfaceDefaults.border(
    focusedBorder = Border(BorderStroke(3.dp, TvColors.accentLight), shape = RoundedCornerShape(12.dp)),
)

@Composable
internal fun cardGlow() = ClickableSurfaceDefaults.glow(focusedGlow = Glow(elevationColor = Color.Black.copy(alpha = 0.6f), elevation = 16.dp))

enum class TvCardStyle { Poster, Thumb }

/** Card caption: thumb-style episodes («Neste episode») show «S1 E3 · 52 min · ★ 7,3» (the title is the show). */
fun BaseItem.tvCaption(style: TvCardStyle): String? =
    if (type == ItemType.EPISODE && style == TvCardStyle.Thumb) {
        listOfNotNull(episodeCode(), episodeFacts()).joinToString(" · ").ifBlank { null }
    } else subtitleLine()

@Composable
fun TvItemCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: TvCardStyle = TvCardStyle.Poster,
    caption: String? = remember(item, style) { item.tvCaption(style) },
    onFocus: (() -> Unit)? = null,
    onLongClick: (() -> Unit)? = null,
) {
    var focused by remember { mutableStateOf(false) }
    val width = if (style == TvCardStyle.Poster) 150.dp else 300.dp
    val title = if (item.type == ItemType.EPISODE && style == TvCardStyle.Thumb) item.showTitle ?: item.title else item.title
    Column(modifier.zIndex(if (focused) 1f else 0f).width(width)) {
        Surface(
            onClick = onClick,
            onLongClick = onLongClick,
            modifier = Modifier
                .focusLift(focused)
                .fillMaxWidth()
                .aspectRatio(if (style == TvCardStyle.Poster) 2f / 3f else 16f / 9f)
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
                TvImage(TvImg.rememberCard(item, style), title, Modifier.fillMaxSize(), placeholder = title)
                val ud = item.userData
                if (ud.played) {
                    Box(
                        Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                            .size(24.dp)
                            .clip(CircleShape)
                            .background(TvColors.success),
                        contentAlignment = Alignment.Center,
                    ) { Text("✓", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold) }
                } else if ((item.unplayedCount ?: 0) > 0 && item.type != ItemType.MOVIE) {
                    Box(
                        Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                            .clip(CircleShape)
                            .background(TvColors.accent)
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    ) { Text("${item.unplayedCount}", color = TvColors.onAccent, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold) }
                }
                if (!ud.played && ud.progress > 0.01) {
                    TvProgress(ud.progress.toFloat(), Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(10.dp))
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Text(
            title,
            style = MaterialTheme.typography.titleSmall,
            color = if (focused) TvColors.label else TvColors.label.copy(alpha = 0.85f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (caption != null) {
            Text(caption, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
fun <T : BaseItem> TvShelf(
    title: String,
    items: List<T>,
    onClick: (T) -> Unit,
    style: TvCardStyle = TvCardStyle.Poster,
    onFocus: ((T) -> Unit)? = null,
    caption: ((T) -> String?)? = null,
) {
    if (items.isEmpty()) return
    val keys = remember(items) { tvUniqueKeys(items.map { it.id }) }
    val firstAppearance = rememberFirstAppearance()
    Column(Modifier.padding(top = 20.dp)) {
        Text(title, style = MaterialTheme.typography.titleLarge, color = TvColors.label, modifier = Modifier.padding(start = TvGutter, bottom = 12.dp))
        LazyRow(
            contentPadding = PaddingValues(horizontal = TvGutter, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            itemsIndexed(items, key = { i, _ -> keys.getOrElse(i) { "i$i" } }) { index, item ->
                TvItemCard(
                    item,
                    onClick = { onClick(item) },
                    modifier = Modifier.staggeredEntrance(index, firstAppearance),
                    style = style,
                    caption = if (caption != null) caption(item) else item.tvCaption(style),
                    onFocus = onFocus?.let { { it(item) } },
                )
            }
        }
    }
}

/** Focusable capsule button. Accent = primary action. [progress] (0…1): a fill that runs from the left («Spill av om 10»). */
@Composable
fun TvButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    accent: Boolean = false,
    selected: Boolean = false,
    progress: Float? = null,
) {
    val fill by androidx.compose.animation.core.animateFloatAsState(
        progress ?: 0f,
        androidx.compose.animation.core.tween(1_000, easing = androidx.compose.animation.core.LinearEasing),
        label = "button-fill",
    )
    Surface(
        onClick = onClick,
        modifier = modifier.height(48.dp),
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = when {
                accent -> TvColors.accent.copy(alpha = 0.9f)
                selected -> Color.White.copy(alpha = 0.22f)
                else -> TvColors.glass
            },
            contentColor = if (accent) TvColors.onAccent else TvColors.label,
            focusedContainerColor = if (accent) TvColors.accent else Color.White,
            focusedContentColor = if (accent) TvColors.onAccent else Color.Black,
        ),
        border = ClickableSurfaceDefaults.border(
            border = Border(BorderStroke(1.dp, if (selected) TvColors.accent else TvColors.separator), shape = CircleShape),
        ),
    ) {
        Row(
            Modifier
                .fillMaxHeight()
                .then(
                    if (progress != null) {
                        Modifier.drawBehind {
                            drawRect(Color.White.copy(alpha = 0.35f), size = androidx.compose.ui.geometry.Size(size.width * fill, size.height))
                        }
                    } else {
                        Modifier
                    },
                )
                .padding(horizontal = 22.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            if (icon != null) {
                Image(icon, null, colorFilter = ColorFilter.tint(androidx.tv.material3.LocalContentColor.current), modifier = Modifier.size(22.dp))
                Spacer(Modifier.width(8.dp))
            }
            Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
    }
}

/** Round icon-only button. */
@Composable
fun TvIconButton(icon: ImageVector, contentDescription: String, onClick: () -> Unit, modifier: Modifier = Modifier, size: Dp = 56.dp) {
    Surface(
        onClick = onClick,
        modifier = modifier.size(size),
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Black.copy(alpha = 0.35f),
            contentColor = Color.White,
            focusedContainerColor = Color.White,
            focusedContentColor = Color.Black,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Image(icon, contentDescription, colorFilter = ColorFilter.tint(androidx.tv.material3.LocalContentColor.current), modifier = Modifier.size(size * 0.5f))
        }
    }
}

/** A focusable list row (settings / track pickers). */
@Composable
fun TvListRow(title: String, value: String? = null, selected: Boolean = false, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(12.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.02f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            contentColor = TvColors.label,
            focusedContainerColor = Color.White.copy(alpha = 0.16f),
            focusedContentColor = TvColors.label,
        ),
    ) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(if (selected) "✓" else "", color = TvColors.accent, modifier = Modifier.width(28.dp), style = MaterialTheme.typography.titleMedium)
            Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (value != null) Text(value, style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel, maxLines = 1)
        }
    }
}

@Composable
fun TvPill(text: String) {
    Box(
        Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(TvColors.glass)
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, color = TvColors.label)
    }
}

/** D-pad friendly text field (opens the TV keyboard on select). */
@Composable
fun TvTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    password: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    imeAction: ImeAction = ImeAction.Next,
    onDone: () -> Unit = {},
) {
    var focused by remember { mutableStateOf(false) }
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = TvColors.secondaryLabel, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = TextStyle(color = TvColors.label, fontSize = 18.sp),
            cursorBrush = SolidColor(TvColors.accent),
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboardType, imeAction = imeAction),
            keyboardActions = KeyboardActions(onDone = { onDone() }, onGo = { onDone() }, onSearch = { onDone() }),
            modifier = Modifier
                .fillMaxWidth()
                .onFocusChanged { focused = it.isFocused }
                .clip(RoundedCornerShape(12.dp))
                .background(if (focused) Color.White.copy(alpha = 0.18f) else TvColors.glass)
                .padding(horizontal = 18.dp, vertical = 14.dp),
        )
    }
}
