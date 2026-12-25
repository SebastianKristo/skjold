package no.skjold.app.ui.components

import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.DrawScope
import android.graphics.Bitmap
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import no.skjold.app.ui.pressScale
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.Genre
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.util.subtitleLine
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

// Byggeklossene fra iOS-appen (Shared/Screens/PhonePlex.swift og PhoneScreens.swift) med de samme målene: pt → dp,
// pt → sp. Telefonen bruker Phone*-komponentene (iPhone), nettbrettet Pad*-komponentene (iPad).

/** Målene fra iPhone-appen (PhonePlex og PhoneMetrics i iOS). */
object PhoneMetrics {
    val gutter = 16.dp
    /** Plakatene på Hjem: 118 × 177, 8 mellom, hjørner 6. */
    val poster = 118.dp
    val posterSpacing = 8.dp
    val posterRadius = 6.dp
    /** Fra overskriften til plakatene. */
    val headerToContent = 13.dp
    /** Mellom radene på Hjem. */
    val section = 34.dp
    /** Silo-kortene i «For deg» og kalenderen: 150 brede på telefon, 157 på nettbrett. */
    val siloPoster = 150.dp
    val siloPosterTablet = 157.dp
    /** Mellom kortene i «For deg» og kalenderen: 14 på telefon, 22 på nettbrett. */
    val spacing = 14.dp
    val spacingTablet = 22.dp
}

/** Målene fra iPad-appen (PadPosterCard, PadRow, PadGrid i iOS). */
object PadMetrics {
    val poster = 157.dp
    val posterRadius = 7.dp
    val posterSpacing = 16.dp
    /** Rutenettet: 157 brede plakater, 28 mellom kolonnene og 17 mellom radene. */
    val gridColumnSpacing = 28.dp
    val gridRowSpacing = 17.dp
    /** Mellom radene på Hjem. */
    val section = 37.dp
}

/** De gule uthevingene fra iOS (fremdriften i plakatene og valgt fane). */
object SkjoldYellow {
    /** iPhone: fremdriften i plakatene (219, 163, 58). */
    val phone = Color(0xFFDBA33A)
    /** iPad: fremdriften i plakatene (229, 160, 13). */
    val pad = Color(0xFFE5A00D)
    /** Valgt fane i fanelinjen (236, 170, 32). */
    val highlight = Color(0xFFECAA20)
}

/** iPad-overskriftene: systemskriften fet 20,5 (iOS `Font.padHeading`). */
val PadHeadingStyle = TextStyle(fontSize = 20.5.sp, lineHeight = 25.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Default)

/** iPhone-overskriftene på Hjem: systemskriften fet 18,5. */
val PhoneHeadingStyle = TextStyle(fontSize = 18.5.sp, lineHeight = 23.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Default)

// ---------------------------------------------------------------- flaten

// The tablet navigation and its content share one continuous canvas.
internal val LocalSharedCanvas = androidx.compose.runtime.compositionLocalOf { false }

/**
 * Flaten bak fanesidene, som PhoneCanvas i iOS: på telefon grått 47 øverst som går jevnt over i 8 nederst, på nettbrett
 * grått 8 med to myke lysflekker (øverst til venstre og nederst til høyre). Lyst tema: den vanlige bakgrunnen.
 */
@Composable
fun Modifier.skjoldCanvas(): Modifier {
    if (LocalSharedCanvas.current) return this
    val c = Skj.colors
    val tablet = Skj.tablet
    if (!c.isDark) return this.background(c.background)
    if (!tablet) {
        return this.background(
            Brush.verticalGradient(
                0f to Color(0xFF2F2F2F),
                0.07f to Color(0xFF2F2F2F),
                0.93f to Color(0xFF080808),
                1f to Color(0xFF080808),
            ),
        )
    }
    val image = remember { padCanvasImage() }
    return this.drawBehind {
        drawImage(
            image,
            dstSize = IntSize(size.width.roundToInt().coerceAtLeast(1), size.height.roundToInt().coerceAtLeast(1)),
            filterQuality = FilterQuality.Medium,
        )
    }
}

/**
 * Lerretet tegnet som et dekke over en side, med [alpha]. Sidebyttet (nav/SkjoldApp.kt) toner en side mot bakgrunnen
 * med dette i stedet for å gjøre innholdet gjennomsiktig: da trengs verken eget lag eller gjennomsiktige plakater.
 * `origin` er sidens plass i vinduet og `root` vinduets størrelse, så dekket på nettbrett ligger likt med lerretet bak.
 */
@Composable
fun rememberCanvasCover(): DrawScope.(alpha: Float, origin: Offset, root: Size) -> Unit {
    val c = Skj.colors
    val tablet = Skj.tablet
    return remember(c, tablet) {
        val image = if (c.isDark && tablet) padCanvasImage() else null
        val cover: DrawScope.(Float, Offset, Size) -> Unit = { alpha, origin, root ->
            when {
                image != null -> translate(-origin.x, -origin.y) {
                    drawImage(
                        image,
                        dstSize = IntSize(root.width.roundToInt().coerceAtLeast(1), root.height.roundToInt().coerceAtLeast(1)),
                        alpha = alpha,
                        filterQuality = FilterQuality.Medium,
                    )
                }
                c.isDark -> translate(-origin.x, -origin.y) {
                    drawRect(
                        Brush.verticalGradient(
                            0f to Color(0xFF2F2F2F), 0.07f to Color(0xFF2F2F2F), 0.93f to Color(0xFF080808), 1f to Color(0xFF080808),
                            startY = 0f, endY = root.height,
                        ),
                        size = root,
                        alpha = alpha,
                    )
                }
                else -> drawRect(c.background, alpha = alpha)
            }
        }
        cover
    }
}

private var cachedPadCanvas: ImageBitmap? = null

/** grå = 8 + 42 · (1 − d₁)^1,2 + 29 · (1 − d₂)^1,2 (iOS: PadCanvas), tegnet som et lite bilde og strukket. */
private fun padCanvasImage(): ImageBitmap {
    cachedPadCanvas?.let { return it }
    val w = 96
    val h = 66
    val pixels = IntArray(w * h)
    for (y in 0 until h) {
        val v = y.toDouble() / (h - 1)
        for (x in 0 until w) {
            val u = x.toDouble() / (w - 1)
            val d1 = sqrt(u * u + v * v)
            val d2 = sqrt((1 - u) * (1 - u) + (1 - v) * (1 - v))
            val gray = 8 + 42 * (1 - d1).coerceAtLeast(0.0).pow(1.2) + 29 * (1 - d2).coerceAtLeast(0.0).pow(1.2)
            val g = gray.roundToInt().coerceIn(0, 255)
            pixels[y * w + x] = (0xFF shl 24) or (g shl 16) or (g shl 8) or g
        }
    }
    val bitmap = Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888)
    return bitmap.asImageBitmap().also { cachedPadCanvas = it }
}

// ---------------------------------------------------------------- titler og overskrifter

/** Stor Sora-tittel med et valgfritt antall under («Serier / 339 serier»). iOS: PhoneTitle. */
@Composable
fun PhoneTitle(title: String, modifier: Modifier = Modifier, subtitle: String? = null) {
    Column(modifier) {
        Text(
            title,
            style = TextStyle(fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, lineHeight = 36.sp),
            color = Skj.colors.label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
        if (subtitle != null) {
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = Skj.colors.secondaryLabel)
        }
    }
}

/** iPhone-overskriften over radene på Hjem: fet 18,5 med › når den kan trykkes, og en grå linje under. */
@Composable
fun PhonePlexHeader(title: String, modifier: Modifier = Modifier, subtitle: String? = null, onClick: (() -> Unit)? = null) {
    val c = Skj.colors
    Column(
        modifier
            .padding(horizontal = PhoneMetrics.gutter)
            .then(if (onClick != null) Modifier.trykkbar(onClickLabel = "Se alle", onClick = onClick) else Modifier)
            .semantics { heading() },
        verticalArrangement = Arrangement.spacedBy(1.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(title, style = PhoneHeadingStyle, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (onClick != null) Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = c.label, modifier = Modifier.size(20.dp))
        }
        if (!subtitle.isNullOrEmpty()) {
            Text(subtitle, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c.label.copy(alpha = 0.6f), maxLines = 1)
        }
    }
}

/** iPad-overskriften: fet 20,5 med › 15 til høyre, og en grå linje (11,5 halvfet) 4,5 under. */
@Composable
fun PadSectionHeader(title: String, modifier: Modifier = Modifier, subtitle: String? = null, onClick: (() -> Unit)? = null) {
    val c = Skj.colors
    Column(
        modifier
            .padding(horizontal = Skj.gutter)
            .then(if (onClick != null) Modifier.trykkbar(onClickLabel = "Se alle", onClick = onClick) else Modifier)
            .semantics { heading() },
        verticalArrangement = Arrangement.spacedBy(4.5.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(15.dp)) {
            Text(title, style = PadHeadingStyle, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            if (onClick != null) Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = c.label, modifier = Modifier.size(18.dp))
        }
        if (!subtitle.isNullOrEmpty()) {
            Text(subtitle, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, color = c.label.copy(alpha = 0.62f), maxLines = 1)
        }
    }
}

/** Seksjonstittel i Sora 22 halvfet med › (iOS: PhoneSectionHeader), brukt i «For deg» og kalenderen. */
@Composable
fun PhoneSectionHeader(title: String, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
    val c = Skj.colors
    Row(
        modifier
            .padding(horizontal = Skj.gutter)
            .then(if (onClick != null) Modifier.trykkbar(onClickLabel = "Se alle", onClick = onClick) else Modifier)
            .semantics { heading() },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            title,
            style = TextStyle(fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 28.sp),
            color = c.label,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
        if (onClick != null) Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = c.secondaryLabel, modifier = Modifier.size(24.dp))
    }
}

// ---------------------------------------------------------------- rader

/**
 * Overskrift + plakatrad. Telefon: iPhone-raden (118 brede plakater, 8 mellom, 13 fra overskriften). Nettbrett:
 * iPad-raden (157 brede, 16 mellom, 15 fra overskriften – 13 når den har en undertekstlinje).
 */
@Composable
fun <T : BaseItem> PosterRow(
    title: String,
    items: List<T>,
    onClick: (T) -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onHeaderClick: (() -> Unit)? = null,
    /** Egen undertekst per kort (sesongene: «12 episoder»). null bruker kortets egen. */
    cardSubtitle: ((T) -> String?)? = null,
    onLongClick: ((T) -> Unit)? = null,
    /** Episoder: serienavnet og episodelinjen er egne lenker som åpner serien / episoden (tar id-en). */
    onOpenItem: ((String) -> Unit)? = null,
    /** Fra overskriften til plakatene på nettbrett (biblioteksidene: 16). */
    padHeaderSpacing: Dp = 15.dp,
) {
    if (items.isEmpty()) return
    val tablet = Skj.tablet
    val keys = remember(items) { uniqueKeys(items) }
    val firstAppearance = rememberFirstAppearance()
    val rowState = rememberLazyListState()
    val shown = no.skjold.app.ui.rememberStagedCount(
        items.size, atStart = rowState.firstVisibleItemIndex == 0 && rowState.firstVisibleItemScrollOffset == 0,
    )
    // Kort som legges til ett per bilde mens siden er usynlig, skal ikke tone inn hver for seg.
    val staged = remember { shown < items.size }
    Column(
        modifier,
        verticalArrangement = Arrangement.spacedBy(
            if (tablet) (if (subtitle == null) padHeaderSpacing else 13.dp) else PhoneMetrics.headerToContent,
        ),
    ) {
        if (tablet) {
            PadSectionHeader(title, subtitle = subtitle, onClick = onHeaderClick)
        } else {
            PhonePlexHeader(title, subtitle = subtitle, onClick = onHeaderClick)
        }
        LazyRow(
            state = rowState,
            contentPadding = PaddingValues(horizontal = Skj.gutter),
            horizontalArrangement = Arrangement.spacedBy(if (tablet) PadMetrics.posterSpacing else PhoneMetrics.posterSpacing),
        ) {
            itemsIndexed(if (shown < items.size) items.subList(0, shown) else items, key = { i, _ -> keys.getOrElse(i) { "i$i" } }) { index, item ->
                val motion = if (staged) Modifier.animateItem(fadeInSpec = null) else Modifier.animateItem().staggeredEntrance(index, firstAppearance)
                val sub = cardSubtitle?.invoke(item)
                if (tablet) {
                    PadPosterCard(item, onClick = { onClick(item) }, modifier = motion, subtitle = sub,
                        onLongClick = onLongClick?.let { { it(item) } }, onOpenItem = onOpenItem)
                } else {
                    PhonePosterCard(item, onClick = { onClick(item) }, modifier = motion, subtitle = sub,
                        onLongClick = onLongClick?.let { { it(item) } }, onOpenItem = onOpenItem)
                }
            }
        }
    }
}

/** Overskrift (Sora 22) + vannrett rad med egne kort (iOS: PhoneRow). 14 mellom kortene på telefon, 22 på nettbrett. */
@Composable
fun PhoneRow(
    title: String,
    modifier: Modifier = Modifier,
    onHeaderClick: (() -> Unit)? = null,
    content: LazyListScope.() -> Unit,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        PhoneSectionHeader(title, onClick = onHeaderClick)
        LazyRow(
            contentPadding = PaddingValues(horizontal = Skj.gutter),
            horizontalArrangement = Arrangement.spacedBy(if (Skj.tablet) PhoneMetrics.spacingTablet else PhoneMetrics.spacing),
            content = content,
        )
    }
}

// ---------------------------------------------------------------- kort

/** «S1 • E1» for episoder, «12 episoder» for sesonger, ellers året (iPhone-kortene). */
fun phoneCardSubtitle(item: BaseItem): String? {
    val s = item.seasonNumber
    val e = item.episodeNumber
    if (s != null && e != null) return "S$s • E$e"
    if (item.type == ItemType.SEASON) item.childCount?.let { return if (it == 1) "1 episode" else "$it episoder" }
    return item.year?.toString()
}

/** «S1 • E10» for episoder, sesongnavnet for sesonger, ellers året (iPad-kortene). */
fun padCardSubtitle(item: BaseItem): String? {
    val s = item.seasonNumber
    val e = item.episodeNumber
    if (s != null && e != null) return "S$s • E$e"
    if (item.type == ItemType.SEASON) return item.title
    return item.year?.toString()
}

/** «1 sesong» / «3 sesonger» under seriene i bibliotekene (iOS: LibraryCardText). */
fun libraryCardSubtitle(item: BaseItem): String? {
    val seasons = item.childCount
    if (item.type == ItemType.SHOW && seasons != null && seasons > 0) return if (seasons == 1) "1 sesong" else "$seasons sesonger"
    return null
}

/**
 * iPhone-plakatkortet: 2:3, hjørner 6, fremdriften inne i plakaten (7 høy, 4,5 inn), haken / antallet usette i
 * hjørnet, tittelen 15 og «S1 • E1» / året 12 grått under.
 */
@Composable
fun PhonePosterCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    width: Dp = PhoneMetrics.poster,
    subtitle: String? = null,
    onLongClick: (() -> Unit)? = null,
    onOpenItem: ((String) -> Unit)? = null,
) {
    PlexStyleCard(
        item = item, onClick = onClick, modifier = modifier, width = width, radius = PhoneMetrics.posterRadius,
        progressColor = SkjoldYellow.phone, progressHeight = 7.dp, progressInset = 4.5.dp, gap = 8.dp,
        titleSize = 15f, lineSize = 12f, lineAlpha = 0.6f, lineSpacing = 1.dp,
        lines = listOfNotNull(subtitle ?: phoneCardSubtitle(item)),
        onLongClick = onLongClick, onOpenItem = onOpenItem,
    )
}

/**
 * iPad-plakatkortet: 2:3, hjørner 7, fremdriften inne i plakaten (6 høy, 5 inn), haken / antallet usette i hjørnet,
 * tittelen 13,5 og «S1 • E10» / året 12 halvfet grått under (og en valgfri tredje linje).
 */
@Composable
fun PadPosterCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    width: Dp? = PadMetrics.poster,
    subtitle: String? = null,
    detail: String? = null,
    onLongClick: (() -> Unit)? = null,
    onOpenItem: ((String) -> Unit)? = null,
) {
    PlexStyleCard(
        item = item, onClick = onClick, modifier = modifier, width = width, radius = PadMetrics.posterRadius,
        progressColor = SkjoldYellow.pad, progressHeight = 6.dp, progressInset = 5.dp, gap = 8.5.dp,
        titleSize = 13.5f, lineSize = 12f, lineAlpha = 0.62f, lineSpacing = 1.5.dp,
        lines = listOfNotNull(subtitle ?: padCardSubtitle(item), detail).filter { it.isNotEmpty() },
        onLongClick = onLongClick, onOpenItem = onOpenItem,
    )
}

@Composable
private fun PlexStyleCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier,
    width: Dp?,
    radius: Dp,
    progressColor: Color,
    progressHeight: Dp,
    progressInset: Dp,
    gap: Dp,
    titleSize: Float,
    lineSize: Float,
    lineAlpha: Float,
    lineSpacing: Dp,
    lines: List<String>,
    onLongClick: (() -> Unit)?,
    onOpenItem: ((String) -> Unit)?,
) {
    val c = Skj.colors
    val shape = RoundedCornerShape(radius)
    val interaction = remember { MutableInteractionSource() }
    val sized = if (width != null) modifier.width(width) else modifier.fillMaxWidth()
    Column(sized) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio2by3()
                .pressScale(interaction)
                .clip(shape)
                .combinedClickable(
                    interactionSource = interaction,
                    indication = LocalIndication.current,
                    onClick = onClick,
                    onLongClick = onLongClick,
                ),
        ) {
            SkjoldImage(Img.rememberPoster(item), item.title, Modifier.fillMaxSize(), placeholderText = item.title)
            CornerBadge(item, radius, Modifier.align(Alignment.TopEnd))
            val ud = item.userData
            if (!ud.played && ud.progress > 0.01) {
                InsetProgress(
                    ud.progress.toFloat(), progressColor, progressHeight,
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(start = progressInset, end = progressInset, bottom = progressInset),
                )
            }
        }
        Spacer(Modifier.height(gap))
        Column(verticalArrangement = Arrangement.spacedBy(lineSpacing)) {
            val titleStyle = TextStyle(fontSize = titleSize.sp, lineHeight = (titleSize + 4).sp, fontWeight = FontWeight.Normal, fontFamily = FontFamily.Default)
            val lineStyle = TextStyle(fontSize = lineSize.sp, lineHeight = (lineSize + 3).sp, fontWeight = FontWeight.Medium, fontFamily = FontFamily.Default)
            val cardTitle = if (item.type == ItemType.EPISODE) item.showTitle ?: item.title else item.title
            if (onOpenItem != null && item.type == ItemType.EPISODE && item.showId != null) {
                CardTextLink(cardTitle, "Åpne serien $cardTitle", titleStyle, c.label) { onOpenItem(item.showId!!) }
            } else {
                Text(cardTitle, style = titleStyle, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            lines.forEach { line ->
                if (onOpenItem != null && item.type == ItemType.EPISODE) {
                    CardTextLink(line, "Åpne episoden $line", lineStyle, c.label.copy(alpha = lineAlpha)) { onOpenItem(item.id) }
                } else {
                    Text(line, style = lineStyle, color = c.label.copy(alpha = lineAlpha), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

private fun Modifier.aspectRatio2by3(): Modifier = this.aspectRatio(2f / 3f)

/** Den mørke firkanten i hjørnet (31 dp, avrundet nede til venstre): antallet usette, eller en hake når alt er sett. */
@Composable
fun CornerBadge(item: BaseItem, radius: Dp, modifier: Modifier = Modifier) {
    val ud = item.userData
    val count = item.unplayedCount ?: 0
    val showCount = !ud.played && count > 0 && (item.type == ItemType.SHOW || item.type == ItemType.SEASON)
    if (!showCount && !ud.played) return
    Box(
        modifier
            .defaultMinSize(minWidth = 31.dp, minHeight = 31.dp)
            .background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(bottomStart = radius))
            .padding(horizontal = 7.dp)
            .semantics(mergeDescendants = true) { contentDescription = if (showCount) "$count usette" else "Sett" },
        contentAlignment = Alignment.Center,
    ) {
        if (showCount) {
            Text(count.toString(), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White, fontFamily = FontFamily.Default)
        } else {
            Icon(Icons.Rounded.Check, null, tint = Color.White, modifier = Modifier.size(16.dp))
        }
    }
}

/** Fremdriften inne i plakaten: én kapsel, mørkt spor og gult. */
@Composable
fun InsetProgress(progress: Float, color: Color, height: Dp, modifier: Modifier = Modifier) {
    Box(
        modifier
            .height(height)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.8f))
            .semantics { contentDescription = "Fremdrift ${(progress * 100).roundToInt()} prosent" },
    ) {
        Box(
            Modifier
                .fillMaxHeight()
                .fillMaxWidth(progress.coerceIn(0.06f, 1f))
                .padding(1.dp)
                .clip(CircleShape)
                .background(color),
        )
    }
}

/**
 * Silo-kortet i «For deg» og kalenderen (iOS: SiloPosterCard): stor avrundet plakat (hjørner 14, 16 på nettbrett),
 * tittelen i Sora 16 halvfet (to linjer) og en dempet linje under.
 */
@Composable
fun SiloPosterCard(
    item: BaseItem,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    width: Dp? = if (Skj.tablet) PhoneMetrics.siloPosterTablet else PhoneMetrics.siloPoster,
    subtitle: String? = null,
    onLongClick: (() -> Unit)? = null,
    topStart: (@Composable () -> Unit)? = null,
) {
    val c = Skj.colors
    val radius = if (Skj.tablet) 16.dp else 14.dp
    val shape = RoundedCornerShape(radius)
    val interaction = remember { MutableInteractionSource() }
    val sized = if (width != null) modifier.width(width) else modifier.fillMaxWidth()
    Column(sized, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio2by3()
                .pressScale(interaction)
                .clip(shape)
                .combinedClickable(interactionSource = interaction, indication = LocalIndication.current, onClick = onClick, onLongClick = onLongClick),
        ) {
            SkjoldImage(Img.rememberPoster(item), item.title, Modifier.fillMaxSize(), placeholderText = item.title)
            val ud = item.userData
            if (ud.played) {
                PlayedBadge(Modifier.align(Alignment.TopEnd).padding(6.dp))
            } else if ((item.unplayedCount ?: 0) > 0 && (item.type == ItemType.SHOW || item.type == ItemType.SEASON)) {
                CountBadge(item.unplayedCount ?: 0, Modifier.align(Alignment.TopEnd).padding(6.dp))
            }
            if (topStart != null) Box(Modifier.align(Alignment.TopStart).padding(8.dp)) { topStart() }
            if (!ud.played && ud.progress > 0.01) {
                ProgressLine(ud.progress.toFloat(), Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(8.dp), height = 4.dp)
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            val cardTitle = if (item.type == ItemType.EPISODE) item.showTitle ?: item.title else item.title
            Text(
                cardTitle,
                style = TextStyle(fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 21.sp),
                color = c.label,
                maxLines = 2,
                minLines = if (width != null) 2 else 1,
                overflow = TextOverflow.Ellipsis,
            )
            val line = subtitle ?: siloSubtitle(item)
            if (line != null) {
                Text(line, style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** «S2 · E7 · Episodetittel» for episoder, ellers kortets vanlige linje. */
private fun siloSubtitle(item: BaseItem): String? {
    if (item.type == ItemType.EPISODE) {
        val code = item.seasonNumber?.let { s -> item.episodeNumber?.let { e -> "S$s · E$e" } }
        return listOfNotNull(code, item.title.takeIf { it.isNotEmpty() }).joinToString(" · ").ifEmpty { null }
    }
    return item.subtitleLine()
}

// ---------------------------------------------------------------- sjangerfliser

/**
 * En flis i «Kategorier» (iOS: GenreTile): sjangerens dempede farge over et svakt bakgrunnsbilde i gråtoner og navnet
 * midt på. Uten bilde er flisen nesten svart med bare teksten.
 */
@Composable
fun GenreTile(
    genre: Genre,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    height: Dp = 88.dp,
    radius: Dp = 7.dp,
    fontSize: Float = 13.5f,
) {
    val shape = RoundedCornerShape(radius)
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(if (genre.backdropUrl != null) genreColor(genre) else GenrePlain)
            .trykkbar(onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = if (genre.count > 0) "${genre.name}, ${genre.count} titler" else genre.name },
        contentAlignment = Alignment.Center,
    ) {
        if (genre.backdropUrl != null) {
            AsyncImage(
                model = Skjold.graph.urls.image(genre.backdropUrl, 500),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                alpha = 0.3f,
                colorFilter = ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) }),
                modifier = Modifier.fillMaxSize(),
            )
        }
        Text(
            genre.name,
            fontSize = fontSize.sp,
            fontWeight = FontWeight.Normal,
            color = Color.White,
            maxLines = 2,
            textAlign = TextAlign.Center,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 10.dp),
        )
    }
}

/** Flisene uten bilde: (10, 10, 10). */
val GenrePlain = Color(0xFF0A0A0A)

private val genreFallback = listOf(
    "#386270", "#723E6C", "#446835", "#7D5D2E", "#31405D", "#764530",
    "#705F42", "#75463E", "#393A6C", "#652D21", "#2B4938", "#53243D",
)

/** Serverens farge, ellers en fast farge fra navnet (samme utregning som iOS, så flisene får samme farge). */
fun genreColor(genre: Genre): Color {
    parseHexColor(genre.color)?.let { return it }
    var hash = 0L
    genre.name.lowercase().codePoints().forEach { cp -> hash = (hash * 31 + cp) and 0xFFFFFFFFL }
    return parseHexColor(genreFallback[(hash % genreFallback.size).toInt()]) ?: GenrePlain
}

/** Sjangrene med bilde alfabetisk, deretter de uten bilde alfabetisk. */
fun sortedGenres(genres: List<Genre>): List<Genre> =
    genres.sortedWith(compareBy<Genre>({ it.backdropUrl == null }, { it.name.lowercase() }))

// ---------------------------------------------------------------- valgkapsler

/**
 * Hvit kapselvelger (iOS: PillPicker): den valgte i en hvit kapsel med svart tekst, de andre hvite 85 %.
 */
@Composable
fun <T> PillPicker(options: List<T>, selected: T, onSelect: (T) -> Unit, title: (T) -> String, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
        options.forEach { option ->
            val on = option == selected
            val bg by animateColorAsState(if (on) Color.White else Color.Transparent, no.skjold.app.ui.Motion.micro(), label = "pill-bg")
            val fg by animateColorAsState(if (on) Color.Black else Color.White.copy(alpha = 0.85f), no.skjold.app.ui.Motion.micro(), label = "pill-fg")
            Box(
                Modifier
                    .height(38.dp)
                    .clip(CircleShape)
                    .background(bg)
                    .trykkbar(onClick = { onSelect(option) })
                    .padding(horizontal = 12.dp)
                    .semantics { if (on) contentDescription = "${title(option)}, valgt" },
                contentAlignment = Alignment.Center,
            ) {
                Text(title(option), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = fg, maxLines = 1, fontFamily = FontFamily.Default)
            }
        }
    }
}

/**
 * Flytende kapsel over fanelinjen (iOS: FloatingSegmentBar): en knapp til venstre | skillelinje | kapselvelgeren. På
 * Android en tonal Material 3 Expressive-flate i stedet for Liquid Glass.
 */
@Composable
fun <T> FloatingSegmentBar(
    options: List<T>,
    selected: T,
    onSelect: (T) -> Unit,
    title: (T) -> String,
    modifier: Modifier = Modifier,
    leading: @Composable () -> Unit,
) {
    Box(modifier.fillMaxWidth().padding(horizontal = Skj.gutter).padding(bottom = 6.dp), contentAlignment = Alignment.Center) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.surfaceContainerHighest.copy(alpha = 0.96f),
            contentColor = Color.White,
            shadowElevation = 6.dp,
        ) {
            Row(Modifier.padding(5.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.width(50.dp).height(38.dp), contentAlignment = Alignment.Center) { leading() }
                Box(Modifier.width(1.dp).height(24.dp).background(Color.White.copy(alpha = 0.18f)))
                PillPicker(options, selected, onSelect, title)
            }
        }
    }
}

// ---------------------------------------------------------------- filterbrikker

/**
 * Filterbrikke i biblioteket (iOS: FilterChip): kapsel med valgfritt ikon og tekst (15 medium, 14 inn, 8 over og under).
 * Valgt: Skjold-gull med svart tekst. Ellers en tonal Material 3 Expressive-flate i stedet for glass.
 */
@Composable
fun FilterPill(
    title: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: androidx.compose.ui.graphics.vector.ImageVector? = null,
) {
    val c = Skj.colors
    val bg by animateColorAsState(
        if (selected) c.accent else MaterialTheme.colorScheme.surfaceContainerHigh,
        no.skjold.app.ui.Motion.micro(), label = "filter-bg",
    )
    val fg by animateColorAsState(if (selected) Color.Black else c.label, no.skjold.app.ui.Motion.micro(), label = "filter-fg")
    Row(
        modifier
            .height(36.dp)
            .clip(CircleShape)
            .background(bg)
            .trykkbar(onClick = onClick)
            .padding(horizontal = 14.dp)
            .semantics { if (selected) contentDescription = "$title, valgt" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, null, tint = fg, modifier = Modifier.size(16.dp))
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = fg, maxLines = 1, fontFamily = FontFamily.Default)
    }
}

/** Filterpille på nettbrettet (iOS: PadPill): 28 høy, tekst 13,5 halvfet, valgfritt ikon foran, lys tonal flate. */
@Composable
fun PadPill(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: androidx.compose.ui.graphics.vector.ImageVector? = null,
) {
    Row(
        modifier
            .height(28.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.14f))
            .trykkbar(onClick = onClick)
            .padding(start = if (icon == null) 16.5.dp else 13.dp, end = if (icon == null) 16.5.dp else 12.5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (icon != null) Icon(icon, null, tint = Color.White, modifier = Modifier.size(14.dp))
        Text(title, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1, fontFamily = FontFamily.Default)
    }
}
