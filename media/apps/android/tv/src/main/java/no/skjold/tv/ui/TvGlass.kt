package no.skjold.tv.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Star
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Glow
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemType
import no.skjold.core.model.UserData
import no.skjold.core.util.formatDate
import no.skjold.core.util.formatRating
import no.skjold.core.util.formatRuntime

// Liquid Glass finnes ikke på Android. Her etterligner vi det slik Apple TV-appen ser ut (tvOS 26): halvgjennomsiktige
// mørke flater med en tynn, lys kant øverst og myk skygge. Ekte uskarphet (RenderEffect) brukes ikke: den koster for
// mye på TV-bokser, og flatene ligger nesten alltid over mørke bakgrunner der forskjellen knapt synes.
// Knappene oppfører seg som tvOS: hvite i fokus med svart tekst, litt større og med skygge.

/** Glassflate: mørk, halvgjennomsiktig gradient, valgfri farge oppå og en tynn lys kant. */
fun Modifier.tvGlass(shape: Shape, tint: Color? = null, stroke: Boolean = true, strong: Boolean = false): Modifier {
    var m = this.background(
        Brush.linearGradient(
            if (strong) listOf(Color(0xD92A2A31), Color(0xCC17171B)) else listOf(Color(0x8C3C3C46), Color(0x731E1E24)),
        ),
        shape,
    )
    if (tint != null) m = m.background(tint, shape)
    if (stroke) {
        m = m.border(1.dp, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.30f), Color.White.copy(alpha = 0.07f))), shape)
    }
    return m
}

/** Glassflate med myk skygge (paneler og kort som ligger over bildet). */
fun Modifier.tvGlassPanel(shape: Shape, elevation: Dp = 20.dp, strong: Boolean = true): Modifier =
    this
        .shadow(elevation, shape, clip = false, ambientColor = Color.Black, spotColor = Color.Black)
        .tvGlass(shape, strong = strong)

/** Sora i en gitt størrelse (TV-mål: tvOS-punkt / 2). */
fun tvSora(size: TextUnit, weight: FontWeight = FontWeight.SemiBold, tracking: TextUnit = TextUnit.Unspecified): TextStyle =
    TextStyle(fontFamily = TvSora, fontSize = size, fontWeight = weight, letterSpacing = tracking)

/** IBM Plex Mono (små merkelapper i versaler, som «SERIE» og «NESTE EPISODE»). */
fun tvMono(size: TextUnit, medium: Boolean = true, tracking: TextUnit = TextUnit.Unspecified): TextStyle =
    TextStyle(fontFamily = TvPlexMono, fontSize = size, fontWeight = if (medium) FontWeight.Medium else FontWeight.Normal, letterSpacing = tracking)

// ------------------------------------------------------------------ fokusflate

/**
 * Fokuserbar flate i tvOS-stil. Uten fokus: [fill] (eller glass når [glass]); i fokus: [focusedFill] (hvit) med svart
 * innhold, [focusedScale] og skygge. [content] får vite om flaten har fokus.
 */
@Composable
fun TvFocusSurface(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    shape: Shape = CircleShape,
    focusedScale: Float = 1.06f,
    glass: Boolean = false,
    glassTint: Color? = Color.White.copy(alpha = 0.08f),
    fill: Color = Color.Transparent,
    focusedFill: Color = Color.White,
    contentColor: Color = Color.White,
    focusedContentColor: Color = Color.Black,
    shadow: Boolean = true,
    enabled: Boolean = true,
    onLongClick: (() -> Unit)? = null,
    onFocus: ((Boolean) -> Unit)? = null,
    content: @Composable BoxScope.(focused: Boolean) -> Unit,
) {
    var focused by remember { mutableStateOf(false) }
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        enabled = enabled,
        modifier = modifier.onFocusChanged {
            if (it.isFocused != focused) {
                focused = it.isFocused
                onFocus?.invoke(it.isFocused)
            }
        },
        shape = ClickableSurfaceDefaults.shape(shape = shape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = focusedScale, pressedScale = 0.96f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = fill,
            contentColor = contentColor,
            focusedContainerColor = focusedFill,
            focusedContentColor = focusedContentColor,
            pressedContainerColor = focusedFill,
            pressedContentColor = focusedContentColor,
            disabledContainerColor = fill,
            disabledContentColor = contentColor.copy(alpha = 0.5f),
        ),
        glow = if (shadow) {
            ClickableSurfaceDefaults.glow(focusedGlow = Glow(elevationColor = Color.Black.copy(alpha = 0.45f), elevation = 12.dp))
        } else {
            ClickableSurfaceDefaults.glow()
        },
    ) {
        if (glass && !focused) Box(Modifier.matchParentSize().tvGlass(shape, glassTint))
        content(focused)
    }
}

/**
 * Brikke i en glasskapsel (TVPillButtonStyle): valgt = hvit med svart tekst, fokus = nesten hvit og løftet.
 * Brukes til «Anbefalt / Bla gjennom / Kategorier», sesongene og sorteringen.
 */
@Composable
fun TvPillButton(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    fontSize: TextUnit = 12.sp,
    icon: ImageVector? = null,
) {
    val h = (fontSize.value * 2.3f).dp
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.height(h),
        focusedScale = 1.07f,
        fill = if (selected) Color.White else Color.Transparent,
        focusedFill = if (selected) Color.White else Color.White.copy(alpha = 0.82f),
        contentColor = if (selected) Color.Black else Color.White.copy(alpha = 0.82f),
    ) {
        Row(Modifier.align(Alignment.Center).padding(horizontal = (fontSize.value * 1.1f).dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                TvIcon(icon, LocalContentColor.current, Modifier.size((fontSize.value * 1.15f).dp))
                Spacer(Modifier.width((fontSize.value * 0.5f).dp))
            }
            Text(text, style = tvSora(fontSize), color = LocalContentColor.current, maxLines = 1)
        }
    }
}

/** Rad med brikker i én glasskapsel (GlassGroup + skjoldGlass(in: Capsule())). */
@Composable
fun TvPillGroup(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(
        modifier
            .tvGlass(CircleShape, tint = null)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/** Rund glassknapp (TVCircleButtonStyle, 76 pt): hvit med svart symbol i fokus. */
@Composable
fun TvCircleButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 38.dp,
    active: Boolean = false,
    onFocus: ((Boolean) -> Unit)? = null,
) {
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.size(size),
        focusedScale = 1.12f,
        glass = true,
        contentColor = if (active) TvColors.accentLight else Color.White,
        onFocus = onFocus,
    ) {
        Box(Modifier.matchParentSize(), contentAlignment = Alignment.Center) {
            TvIcon(icon, LocalContentColor.current, Modifier.size(size * 0.46f))
        }
    }
}

/** Den hvite «▶ Spill av»-kapselen (TVPlayCapsuleStyle, 78 pt høy). */
@Composable
fun TvPlayCapsule(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    leading: @Composable (() -> Unit)? = null,
    onFocus: ((Boolean) -> Unit)? = null,
) {
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.height(39.dp),
        focusedScale = 1.07f,
        fill = Color.White.copy(alpha = 0.88f),
        focusedFill = Color.White,
        contentColor = Color.Black,
        onFocus = onFocus,
    ) {
        Row(Modifier.align(Alignment.Center).padding(horizontal = 23.dp), verticalAlignment = Alignment.CenterVertically) {
            leading?.invoke()
            if (leading != null) Spacer(Modifier.width(7.dp))
            Text(text, style = TextStyle(fontFamily = TvSora, fontSize = 14.sp, fontWeight = FontWeight.Bold), color = Color.Black, maxLines = 1)
        }
    }
}

/** Glassbrikke (TVChipStyle, 56 pt høy): nylige søk, «Bytt profil». [subtle] = svakere tekst. */
@Composable
fun TvGlassChip(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    subtle: Boolean = false,
    onLongClick: (() -> Unit)? = null,
) {
    TvFocusSurface(
        onClick = onClick,
        onLongClick = onLongClick,
        modifier = modifier.height(28.dp),
        glass = true,
        glassTint = Color.White.copy(alpha = if (subtle) 0.03f else 0.08f),
        contentColor = Color.White.copy(alpha = if (subtle) 0.65f else 0.9f),
    ) {
        Row(Modifier.align(Alignment.Center).padding(horizontal = 11.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                TvIcon(icon, LocalContentColor.current, Modifier.size(13.dp))
                Spacer(Modifier.width(6.dp))
            }
            Text(text, style = tvSora(12.sp), color = LocalContentColor.current, maxLines = 1)
        }
    }
}

// ------------------------------------------------------------------ merker og metalinjer

/** Lite merke i hjørnet av et kort: «Sesong 1» (gull), «✓ E2» (sett) eller «E3». */
@Composable
fun TvCardTag(text: String, modifier: Modifier = Modifier, checked: Boolean = false, prominent: Boolean = false) {
    Row(
        modifier
            .clip(CircleShape)
            .background(if (prominent) TvColors.accentLight else Color.Black.copy(alpha = 0.62f))
            .then(if (prominent) Modifier else Modifier.border(1.dp, Color.White.copy(alpha = 0.18f), CircleShape))
            .padding(horizontal = 6.dp, vertical = 2.5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val color = if (prominent) Color.Black else Color.White
        if (checked) {
            TvIcon(Icons.Rounded.Check, color, Modifier.size(9.dp))
            Spacer(Modifier.width(3.dp))
        }
        Text(text, style = tvMono(9.sp), color = color, maxLines = 1)
    }
}

/** Sett (grønn hake) eller antall usette (gull kapsel) – PlayedBadge. */
@Composable
fun TvPlayedBadge(item: BaseItem, modifier: Modifier = Modifier) {
    if (item.userData.played) {
        Box(
            modifier
                .size(17.dp)
                .shadow(2.dp, CircleShape)
                .clip(CircleShape)
                .background(TvColors.played),
            contentAlignment = Alignment.Center,
        ) { TvIcon(Icons.Rounded.Check, Color.White, Modifier.size(12.dp)) }
    } else {
        val count = item.unplayedCount ?: 0
        if (count > 0 && (item.type == ItemType.SHOW || item.type == ItemType.SEASON)) {
            Box(
                modifier
                    .clip(CircleShape)
                    .background(TvColors.accentLight)
                    .padding(horizontal = 4.dp, vertical = 1.5.dp),
            ) { Text("$count", style = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.Bold), color = Color.Black) }
        }
    }
}

/** Aldersgrense i en ramme («15», «TV-MA»). */
@Composable
fun TvAgeBadge(text: String) {
    Box(
        Modifier
            .border(1.dp, Color.White.copy(alpha = 0.7f), RoundedCornerShape(3.dp))
            .padding(horizontal = 4.5.dp, vertical = 0.5.dp),
    ) { Text(text, style = TextStyle(fontSize = 10.sp, fontWeight = FontWeight.Bold), color = Color.White, maxLines = 1) }
}

/** «★ 8,1» med gull stjerne. */
@Composable
fun TvRatingChip(rating: Double) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        TvIcon(Icons.Rounded.Star, TvColors.accentLight, Modifier.size(11.dp))
        Spacer(Modifier.width(4.dp))
        Text(formatRating(rating) ?: "", color = LocalContentColor.current)
    }
}

/** Samme regel som Apple: fortsett-posisjon når mer enn 5 s er sett og under 95 %. */
val UserData.isResumable: Boolean get() = !played && position > 5 && progress > 0 && progress < 0.95

/** «23 min igjen» */
fun formatRemaining(position: Double, runtime: Double?): String? {
    val total = runtime?.takeIf { it > 0 } ?: return null
    return formatRuntime((total - position).coerceAtLeast(0.0))?.let { "$it igjen" }
}

/** «S1 · E3» (TV-ens egen kode: med mellomrom, uten nuller). */
fun BaseItem.dotCode(): String? =
    listOfNotNull(seasonNumber?.let { "S$it" }, episodeNumber?.let { "E$it" }).joinToString(" · ").ifBlank { null }

/** «S1:E3» (Format.episodeCode). */
fun BaseItem.colonCode(): String? = when {
    seasonNumber != null && episodeNumber != null -> "S$seasonNumber:E$episodeNumber"
    episodeNumber != null -> "E$episodeNumber"
    seasonNumber != null -> "S$seasonNumber"
    else -> null
}

/** «S02E03» */
fun BaseItem.paddedCode(): String? {
    val s = seasonNumber ?: return null
    val e = episodeNumber ?: return null
    return "S%02dE%02d".format(s, e)
}

/** Tittelen på kortet: serien for episoder. */
val BaseItem.cardTitle: String get() = if (type == ItemType.EPISODE) showTitle ?: title else title

/** Aldersgrense · år · sjangre · lengde/sesonger · ★ · «1 t igjen» (TVMetaLine, 26 pt). */
@Composable
fun TvMetaLine(item: BaseItem, modifier: Modifier = Modifier, genres: List<String>? = null) {
    Row(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        androidx.compose.runtime.CompositionLocalProvider(LocalContentColor provides Color.White.copy(alpha = 0.86f)) {
            val style = TextStyle(fontFamily = TvSora, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            item.officialRating?.takeIf { it.isNotBlank() }?.let { TvAgeBadge(it) }
            item.year?.let { Text(it.toString(), style = style, color = LocalContentColor.current, maxLines = 1) }
            val g = (genres ?: item.genres).take(3)
            if (g.isNotEmpty()) Text(g.joinToString(", "), style = style, color = LocalContentColor.current, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (item.type == ItemType.SHOW || item.type == ItemType.SEASON) {
                val count = item.childCount ?: 0
                if (count > 0) {
                    val text = if (item.type == ItemType.SHOW) (if (count == 1) "1 sesong" else "$count sesonger") else "$count episoder"
                    Text(text, style = style, color = LocalContentColor.current, maxLines = 1)
                }
            } else {
                formatRuntime(item.runtime)?.let { Text(it, style = style, color = LocalContentColor.current, maxLines = 1) }
            }
            item.rating?.takeIf { it > 0 }?.let { r ->
                androidx.compose.runtime.CompositionLocalProvider(androidx.tv.material3.LocalTextStyle provides style) { TvRatingChip(r) }
            }
            if (item.userData.isResumable) {
                formatRemaining(item.userData.position, item.runtime)?.let { Text(it, style = style, color = TvColors.accentLight, maxLines = 1) }
            }
        }
    }
}

/** «S1 · E10   16. juni 2026   48 min   [15]   20 min igjen» for en episode (TVEpisodeMetaLine). */
@Composable
fun TvEpisodeMetaLine(item: BaseItem, premiereDate: String?, modifier: Modifier = Modifier) {
    val style = TextStyle(fontFamily = TvSora, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val color = Color.White.copy(alpha = 0.86f)
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(11.dp), verticalAlignment = Alignment.CenterVertically) {
        item.dotCode()?.let { Text(it, style = style, color = TvColors.accentLight, maxLines = 1) }
        formatDate(premiereDate)?.let { Text(it, style = style, color = color, maxLines = 1) }
        formatRuntime(item.runtime)?.let { Text(it, style = style, color = color, maxLines = 1) }
        item.officialRating?.takeIf { it.isNotBlank() }?.let { TvAgeBadge(it) }
        if (item.userData.isResumable) {
            formatRemaining(item.userData.position, item.runtime)?.let { Text(it, style = style, color = TvColors.accentLight, maxLines = 1) }
        }
    }
}

/** Kvalitetspiller: «4K», «HDR», «TRUEHD 5.1» i små glasskapsler. */
@Composable
fun TvQualityPills(pills: List<String>, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        pills.forEach { pill ->
            Box(
                Modifier
                    .tvGlass(CircleShape, tint = Color.White.copy(alpha = 0.06f))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            ) { Text(pill.uppercase(), style = tvMono(9.sp, tracking = 0.04.em), color = Color.White, maxLines = 1) }
        }
    }
}

/** Radoverskrift i Sora (31 pt) med margen til venstre. */
@Composable
fun TvShelfTitle(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null) {
    Row(modifier.padding(start = TvChrome.rail, end = TvChrome.trailing), verticalAlignment = Alignment.CenterVertically) {
        if (icon != null) {
            TvIcon(icon, TvColors.accentLight, Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(text, style = tvSora(15.5.sp), color = Color.White, maxLines = 1)
    }
}

// ------------------------------------------------------------------ meny (Menu på tvOS)

/** Ett valg i [TvMenuOverlay]. [checked] gir en hake foran (valgt spor). */
data class TvMenuOption(
    val label: String,
    val onClick: () -> Unit,
    val icon: ImageVector? = null,
    val checked: Boolean = false,
    val supporting: String? = null,
)

/**
 * Meny som tvOS sin `Menu`: en glassliste som legger seg over siden. Fokus holdes inne i lista, Tilbake lukker den,
 * og [onDismiss] sender fokus tilbake dit den kom fra. Legg den sist i skjermens Box.
 */
@Composable
fun BoxScope.TvMenuOverlay(
    options: List<TvMenuOption>?,
    onDismiss: () -> Unit,
    title: String? = null,
    alignment: Alignment = Alignment.Center,
    padding: PaddingValues = PaddingValues(0.dp),
) {
    val visible = options != null
    var last by remember { mutableStateOf(options.orEmpty()) }
    if (options != null) last = options
    BackHandler(enabled = visible) { onDismiss() }
    AnimatedVisibility(visible, enter = fadeIn(Motion.micro()), exit = fadeOut(Motion.exit()), modifier = Modifier.matchParentSize()) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.35f)))
    }
    AnimatedVisibility(
        visible,
        enter = fadeIn(Motion.micro()) + scaleIn(Motion.enter(), initialScale = 0.94f),
        exit = fadeOut(Motion.exit()) + scaleOut(Motion.exit(), targetScale = 0.96f),
        modifier = Modifier.align(alignment).padding(padding),
    ) {
        val first = remember { FocusRequester() }
        LaunchedEffect(Unit) {
            // Lista må ha tegnet raden først.
            repeat(5) {
                kotlinx.coroutines.delay(40)
                if (runCatching { first.requestFocus() }.isSuccess) return@LaunchedEffect
            }
        }
        val shape = RoundedCornerShape(19.dp)
        Column(
            Modifier
                .widthIn(min = 220.dp, max = 330.dp)
                .heightIn(max = 440.dp)
                .tvGlassPanel(shape)
                .padding(vertical = 8.dp, horizontal = 6.dp),
        ) {
            if (title != null) {
                Text(title, style = tvMono(9.sp, tracking = 0.08.em), color = TvColors.accentLight.copy(alpha = 0.85f), modifier = Modifier.padding(start = 12.dp, top = 4.dp, bottom = 6.dp))
            }
            val focusIndex = last.indexOfFirst { it.checked }.coerceAtLeast(0)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                itemsIndexed(last) { i, option ->
                    TvMenuRow(
                        option,
                        onClick = {
                            onDismiss()
                            option.onClick()
                        },
                        modifier = Modifier
                            .then(if (i == focusIndex) Modifier.focusRequester(first) else Modifier)
                            .focusProperties {
                                left = FocusRequester.Cancel
                                right = FocusRequester.Cancel
                                if (i == 0) up = FocusRequester.Cancel
                                if (i == last.lastIndex) down = FocusRequester.Cancel
                            },
                    )
                }
            }
        }
    }
}

@Composable
private fun TvMenuRow(option: TvMenuOption, onClick: () -> Unit, modifier: Modifier = Modifier) {
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().heightIn(min = 30.dp),
        shape = RoundedCornerShape(12.dp),
        focusedScale = 1.02f,
        shadow = false,
    ) { _ ->
        Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(16.dp)) {
                if (option.checked) TvIcon(Icons.Rounded.Check, LocalContentColor.current, Modifier.size(13.dp))
            }
            Spacer(Modifier.width(6.dp))
            Column(Modifier.weight(1f)) {
                Text(option.label, style = tvSora(12.5.sp), color = LocalContentColor.current, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (option.supporting != null) {
                    Text(option.supporting, style = TextStyle(fontFamily = TvSora, fontSize = 10.sp), color = LocalContentColor.current.copy(alpha = 0.65f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (option.icon != null) {
                Spacer(Modifier.width(8.dp))
                TvIcon(option.icon, LocalContentColor.current, Modifier.size(14.dp))
            }
        }
    }
}
