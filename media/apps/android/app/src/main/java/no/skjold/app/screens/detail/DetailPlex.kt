package no.skjold.app.screens.detail

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.DownloadDone
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.download.OfflineItem
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemExtra
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.UserData
import no.skjold.core.util.episodeTitle
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

// Byggeklossene til detaljsiden på telefon og nettbrett: målene er de samme som i iOS-appen (PhonePlex.swift for iPhone,
// PadPlex.swift / PhoneScreens.swift for iPad), pt → dp og sp. Ingen logoer eller grafikk fra andre.

/** Målene fra iOS (pt → dp). */
object Plex {
    // iPhone
    val gutter = 16.dp
    val poster = 118.dp
    val posterSpacing = 8.dp
    val posterRadius = 6.dp
    val portrait = 118.dp
    val extraWidth = 185.dp
    val headerToContent = 13.dp
    val section = 34.dp
    /** Fremdriften og «Av» i tabellen på telefonen (219, 163, 58). */
    val phoneYellow = Color(0xFFDBA33A)
    /** Feltet over kortet på detaljsiden (statuslinjen). */
    val statusZone = Color(0xFF191C1F)

    // iPad
    val padGutter = 48.dp
    val padPoster = 157.dp
    val padPosterRadius = 7.dp
    val padPosterSpacing = 16.dp
    val padSection = 36.5.dp
    val padPortrait = 135.dp
    /** Fremdriften og «Av» i tabellen på nettbrett (229, 160, 13). */
    val padYellow = Color(0xFFE5A00D)
}

/** Systemskriften (som `.system(size:weight:)` i iOS-appen), ikke Sora: detaljsiden følger iPhone- og iPad-oppsettet. */
fun sys(size: Float, weight: FontWeight = FontWeight.Normal, lineHeight: Float = size * 1.25f): TextStyle =
    TextStyle(fontFamily = FontFamily.Default, fontSize = size.sp, fontWeight = weight, lineHeight = lineHeight.sp)

val White60 = Color.White.copy(alpha = 0.6f)

// ---------------------------------------------------------------- format (som Format.swift)

private val nb: Locale = Locale.forLanguageTag("nb-NO")
private val shortDateFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("d. MMM yyyy", nb)

/** «20. nov. 2026» */
fun shortDate(iso: String?): String? {
    val day = iso?.take(10)?.takeIf { it.length == 10 } ?: return null
    return runCatching { LocalDate.parse(day).format(shortDateFormat) }.getOrNull()
}

/** «39m», «1t 52m» */
fun compactRuntime(seconds: Double?): String? {
    if (seconds == null || seconds <= 0) return null
    val minutes = (seconds / 60).roundToInt()
    return if (minutes >= 60) "${minutes / 60}t ${minutes % 60}m" else "${minutes}m"
}

/** «23 min igjen» */
fun remainingText(position: Double, runtime: Double?): String? {
    if (runtime == null || runtime <= 0) return null
    return no.skjold.core.util.formatRuntime((runtime - position).coerceAtLeast(1.0))?.let { "$it igjen" }
}

/** «Sesong 1» (og «Spesialepisoder» for sesong 0 / «Specials»). */
fun seasonTitle(title: String): String {
    val t = title.trim()
    if (t.equals("Specials", ignoreCase = true)) return "Spesialepisoder"
    Regex("^[Ss]eason\\s+(\\d+)$").matchEntire(t)?.let { m ->
        val n = m.groupValues[1].toInt()
        return if (n == 0) "Spesialepisoder" else "Sesong $n"
    }
    return title
}

val UserData.isResumable: Boolean get() = position > 5 && progress > 0 && progress < 0.95 && !played

// ---------------------------------------------------------------- overskrifter og rader

/**
 * Overskrift med › når den kan trykkes. Telefon: systemskriften fet 18,5 og › 15; nettbrett: fet 20,5 og › 13.
 */
@Composable
fun PlexHeader(title: String, pad: Boolean, modifier: Modifier = Modifier, subtitle: String? = null, onClick: (() -> Unit)? = null) {
    val gutter = if (pad) Plex.padGutter else Plex.gutter
    Column(
        modifier
            .padding(horizontal = gutter)
            .then(if (onClick != null) Modifier.clip(RoundedCornerShape(6.dp)).trykkbar(role = Role.Button, onClick = onClick) else Modifier)
            .semantics { heading() },
        verticalArrangement = Arrangement.spacedBy(if (pad) 4.5.dp else 1.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (pad) 15.dp else 14.dp)) {
            Text(title, style = sys(if (pad) 20.5f else 18.5f, FontWeight.Bold), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (onClick != null) {
                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = Color.White, modifier = Modifier.size(if (pad) 20.dp else 22.dp))
            }
        }
        if (!subtitle.isNullOrEmpty()) {
            Text(subtitle, style = sys(if (pad) 11.5f else 12f, FontWeight.SemiBold), color = White60, maxLines = 1)
        }
    }
}

/** Overskrift + plakatrad (telefon: 118 brede, 8 mellom; nettbrett: 157 brede, 16 mellom). */
@Composable
fun PlexPosterRow(
    title: String,
    items: List<ItemSummary>,
    pad: Boolean,
    onOpen: (ItemSummary) -> Unit,
    modifier: Modifier = Modifier,
    onHeaderClick: (() -> Unit)? = null,
    cardSubtitle: ((ItemSummary) -> String?)? = null,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(if (pad) 15.dp else Plex.headerToContent)) {
        PlexHeader(title, pad, onClick = onHeaderClick)
        LazyRow(
            contentPadding = PaddingValues(horizontal = if (pad) Plex.padGutter else Plex.gutter),
            horizontalArrangement = Arrangement.spacedBy(if (pad) Plex.padPosterSpacing else Plex.posterSpacing),
        ) {
            items(items.distinctBy { it.id }, key = { it.id }) { item ->
                PlexPosterCard(item, pad, subtitle = cardSubtitle?.invoke(item), onClick = { onOpen(item) })
            }
        }
    }
}

/**
 * Plakatkort: 2:3, små hjørner, fremdriften inne i plakaten, haken / antallet usette i hjørnet, tittelen og
 * «S1 • E1» / året i grått under.
 */
@Composable
fun PlexPosterCard(
    item: BaseItem,
    pad: Boolean,
    onClick: () -> Unit,
    subtitle: String? = null,
    width: Dp = if (pad) Plex.padPoster else Plex.poster,
    detail: String? = null,
) {
    val radius = if (pad) Plex.padPosterRadius else Plex.posterRadius
    val line = subtitle ?: defaultSubtitle(item, pad)
    Column(
        Modifier
            .width(width)
            .clip(RoundedCornerShape(radius))
            .trykkbar(onClick = onClick)
            .semantics(mergeDescendants = true) {},
        verticalArrangement = Arrangement.spacedBy(if (pad) 8.5.dp else 8.dp),
    ) {
        Box(
            Modifier
                .width(width)
                .height(width * 1.5f)
                .clip(RoundedCornerShape(radius)),
        ) {
            SkjoldImage(Img.rememberPoster(item, 400), null, Modifier.fillMaxSize())
            CornerBadge(item, radius, Modifier.align(Alignment.TopEnd))
            if (item.userData.isResumable) {
                PlexProgress(
                    item.userData.progress,
                    if (pad) Plex.padYellow else Plex.phoneYellow,
                    if (pad) 6.dp else 7.dp,
                    Modifier.align(Alignment.BottomCenter).padding(horizontal = if (pad) 5.dp else 4.5.dp, vertical = if (pad) 5.dp else 4.5.dp),
                )
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(if (pad) 1.5.dp else 1.dp)) {
            Text(
                if (item.type == ItemType.EPISODE) item.showTitle ?: item.title else item.title,
                style = sys(if (pad) 13.5f else 15f),
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (line != null) {
                Text(line, style = sys(12f, FontWeight.Medium), color = Color.White.copy(alpha = if (pad) 0.62f else 0.6f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            if (detail != null) {
                Text(detail, style = sys(12f, FontWeight.Medium), color = Color.White.copy(alpha = if (pad) 0.62f else 0.6f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private fun defaultSubtitle(item: BaseItem, pad: Boolean): String? {
    val s = item.seasonNumber
    val e = item.episodeNumber
    if (s != null && e != null) return "S$s • E$e"
    if (item.type == ItemType.SEASON) {
        if (pad) return seasonTitle(item.title)
        return item.childCount?.let { if (it == 1) "1 episode" else "$it episoder" }
    }
    return item.year?.toString()
}

/** Den mørke firkanten i hjørnet (31, avrundet nede til venstre): antallet usette, eller en hake når alt er sett. */
@Composable
fun CornerBadge(item: BaseItem, radius: Dp, modifier: Modifier = Modifier) {
    val count = item.unplayedCount
    val showCount = !item.userData.played && count != null && count > 0 && (item.type == ItemType.SHOW || item.type == ItemType.SEASON)
    if (!showCount && !item.userData.played) return
    if (no.skjold.app.ui.Maal.uten("merke")) return
    Box(
        modifier
            .heightIn(min = 31.dp)
            .widthIn(min = 31.dp)
            .background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(bottomStart = radius))
            .padding(horizontal = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (showCount) {
            Text("$count", style = sys(14f, FontWeight.SemiBold), color = Color.White, modifier = Modifier.semantics { contentDescription = "$count usette" })
        } else {
            Icon(Icons.Rounded.Check, "Sett", tint = Color.White, modifier = Modifier.size(16.dp))
        }
    }
}

/** Fremdriften inne i et bilde: én kapsel med mørkt spor og gult. */
@Composable
fun PlexProgress(value: Double, color: Color, height: Dp, modifier: Modifier = Modifier) {
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .height(height)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.8f))
            .semantics { contentDescription = "Fremdrift ${(value * 100).roundToInt()} prosent" },
    ) {
        val w = (maxWidth * value.toFloat().coerceIn(0f, 1f)).coerceAtLeast(height)
        Box(Modifier.width(w).fillMaxHeight().padding(1.dp).clip(CircleShape).background(color))
    }
}

/** Rundt portrett i «Rolleliste og stab»: navnet og rollen sentrert under. */
@Composable
fun PlexPersonCircle(name: String, role: String?, profileUrl: String?, pad: Boolean, onClick: () -> Unit) {
    val size = if (pad) Plex.padPortrait else Plex.portrait
    Column(
        Modifier
            .width(size)
            .clip(RoundedCornerShape(12.dp))
            .trykkbar(onClick = onClick)
            .semantics(mergeDescendants = true) {},
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(if (pad) 9.5.dp else 8.5.dp),
    ) {
        SkjoldImage(
            Img.rememberPerson(profileUrl, 400), null,
            Modifier
                .size(size)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.06f)),
        )
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(if (pad) 1.5.dp else 0.5.dp)) {
            Text(name, style = sys(if (pad) 14f else 15f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
            if (!role.isNullOrEmpty()) {
                Text(role, style = sys(if (pad) 12f else 12.5f, if (pad) FontWeight.Normal else FontWeight.Medium), color = White60, maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
            }
        }
    }
}

/** «Trailere og ekstra»: 16:9-kort, 185 bredt, tittelen og typen («Trailer») i grått under. Trykk spiller av. */
@Composable
fun PlexExtrasRow(extras: List<ItemExtra>, fallbackImage: String?, onPlay: (ItemExtra) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(Plex.headerToContent)) {
        PlexHeader("Trailere og ekstra", pad = false)
        LazyRow(contentPadding = PaddingValues(horizontal = Plex.gutter), horizontalArrangement = Arrangement.spacedBy(Plex.posterSpacing)) {
            items(extras.distinctBy { it.id }, key = { it.id }) { extra ->
                Column(
                    Modifier
                        .width(Plex.extraWidth)
                        .clip(RoundedCornerShape(Plex.posterRadius))
                        .trykkbar(onClickLabel = "Spill av ${extra.title}") { onPlay(extra) },
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SkjoldImage(
                        Skjold.graph.urls.image(extra.thumbUrl ?: fallbackImage, 480), null,
                        Modifier
                            .width(Plex.extraWidth)
                            .height(Plex.extraWidth * 9f / 16f)
                            .clip(RoundedCornerShape(Plex.posterRadius)),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(extra.title, style = sys(15f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(extra.kindLabel, style = sys(12f, FontWeight.Medium), color = White60, maxLines = 1)
                    }
                }
            }
        }
    }
}

/** «✓ E1» i en mørk boks oppe til høyre i episodebildet. */
@Composable
fun EpisodeCodeBox(item: BaseItem, pad: Boolean, radius: Dp, modifier: Modifier = Modifier) {
    val n = item.episodeNumber ?: return
    val end = (item as? ItemSummary)?.episodeEnd
    val code = if (end != null && end > n) "E$n–$end" else "E$n"
    Row(
        modifier
            .height(if (pad) 24.dp else 26.dp)
            .background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(bottomStart = radius))
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (item.userData.played) Icon(Icons.Rounded.Check, "Sett", tint = Color.White, modifier = Modifier.size(if (pad) 13.dp else 14.dp))
        Text(code, style = sys(if (pad) 12f else 14f, FontWeight.SemiBold), color = Color.White)
    }
}

/**
 * Episoderaden. Telefon: bildet 119 × 67 (hjørner 6), teksten 11 til høyre: tittelen 15, datoen 13 halvfet og omtalen
 * 13 (to linjer), grått. Nettbrett: bildet 125 × 70 (hjørner 5, 6 inn), tittelen 13,5, dato og omtale 11,5 (én linje).
 * Bildet spiller av. Teksten åpner episoden. Hold inne for flere valg.
 */
@Composable
fun PlexEpisodeRow(
    item: ItemSummary,
    pad: Boolean,
    offline: OfflineItem?,
    onPlay: (fromStart: Boolean) -> Unit,
    onOpen: () -> Unit,
    onTogglePlayed: () -> Unit,
    onDownload: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    var menu by remember { mutableStateOf(false) }
    val radius = if (pad) 5.dp else Plex.posterRadius
    Box(modifier) {
        Row(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .combinedClickable(
                    onClickLabel = "Vis informasjon om episoden",
                    onLongClickLabel = "Flere valg",
                    onLongClick = { menu = true },
                    onClick = onOpen,
                ),
            verticalAlignment = if (pad) Alignment.CenterVertically else Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(if (pad) 12.5.dp else 11.dp),
        ) {
            Box(
                Modifier
                    .padding(start = if (pad) 6.dp else 0.dp)
                    .size(if (pad) 125.dp else 119.dp, if (pad) 70.dp else 67.dp)
                    .clip(RoundedCornerShape(radius))
                    .combinedClickable(
                        onClickLabel = "Spill av",
                        onLongClickLabel = "Flere valg",
                        onLongClick = { menu = true },
                        onClick = { onPlay(false) },
                    ),
            ) {
                SkjoldImage(Img.rememberThumb(item, 400), null, Modifier.fillMaxSize())
                EpisodeCodeBox(item, pad, radius, Modifier.align(Alignment.TopEnd))
                if (item.userData.isResumable) {
                    PlexProgress(
                        item.userData.progress,
                        if (pad) Plex.padYellow else Plex.phoneYellow,
                        if (pad) 6.dp else 7.dp,
                        Modifier.align(Alignment.BottomCenter).padding(horizontal = if (pad) 5.dp else 4.5.dp, vertical = if (pad) 5.dp else 4.5.dp),
                    )
                }
                if (offline?.isCompleted == true) {
                    Icon(
                        Icons.Rounded.DownloadDone, "Lastet ned", tint = Color.White,
                        modifier = Modifier.align(Alignment.BottomStart).padding(5.dp).size(16.dp),
                    )
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(if (pad) 2.dp else 1.dp)) {
                Text(item.episodeTitle(), style = sys(if (pad) 13.5f else 15f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                val date = shortDate(item.premiereDate)
                val left = if (item.userData.isResumable) remainingText(item.userData.position, item.runtime) else null
                if (date != null || left != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val style = sys(if (pad) 11.5f else 13f, FontWeight.SemiBold)
                        if (date != null) Text(date, style = style, color = Color.White.copy(alpha = if (pad) 0.65f else 0.6f), maxLines = 1)
                        if (left != null) Text(left, style = style, color = if (pad) no.skjold.app.ui.theme.Brand.gold else Plex.phoneYellow, maxLines = 1)
                    }
                }
                item.overview?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        it,
                        style = sys(if (pad) 11.5f else 13f),
                        color = Color.White.copy(alpha = if (pad) 0.65f else 0.6f),
                        maxLines = if (pad) 1 else 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(top = if (pad) 0.dp else 1.dp),
                    )
                }
            }
        }
        ExpressiveMenu(expanded = menu, onDismiss = { menu = false }) {
            MenuItem(if (item.userData.isResumable) "Fortsett" else "Spill av", Icons.Rounded.PlayArrow) { menu = false; onPlay(false) }
            if (item.userData.isResumable) MenuItem("Spill fra start", Icons.Rounded.Replay) { menu = false; onPlay(true) }
            MenuItem("Gå til episoden", Icons.Rounded.Info) { menu = false; onOpen() }
            MenuItem(if (item.userData.played) "Marker som usett" else "Marker som sett", Icons.Rounded.CheckCircle) { menu = false; onTogglePlayed() }
            if (onDownload != null && offline == null) MenuItem("Last ned", Icons.Rounded.Download) { menu = false; onDownload() }
        }
    }
}

// ---------------------------------------------------------------- runde knapper og ringer

/**
 * Den runde knappen oppe i kortet (✕ / ‹ og Cast): 44 dp, Material 3 Expressive-flate med et mørkt skjær, så det hvite
 * ikonet synes også mot lys himmel i bildet bak (som glasset med mørkt skjær i iOS-appen).
 */
@Composable
fun DetailCircleButton(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    FilledIconButton(
        onClick = onClick,
        modifier = modifier.size(44.dp),
        shape = CircleShape,
        colors = IconButtonDefaults.filledIconButtonColors(containerColor = Color.Black.copy(alpha = 0.32f), contentColor = Color.White),
    ) {
        Icon(icon, label, modifier = Modifier.size(24.dp))
    }
}

/** Fremdriftsring (påbegynt: «Fortsett»-knappen; nedlasting). */
@Composable
fun ResumeRing(progress: Double, size: Dp, color: Color, track: Color, stroke: Dp = 2.dp, modifier: Modifier = Modifier) {
    Box(
        modifier
            .size(size)
            .drawBehind {
                val w = stroke.toPx()
                val d = this.size.minDimension - w
                val topLeft = Offset(w / 2, w / 2)
                drawArc(track, 0f, 360f, false, topLeft, Size(d, d), style = Stroke(w))
                drawArc(color, -90f, 360f * progress.toFloat().coerceIn(0.02f, 1f), false, topLeft, Size(d, d), style = Stroke(w, cap = StrokeCap.Round))
            },
    )
}

/** Den mørke boksen rundt aldersgrensen i metalinjen. */
fun Modifier.ageBox(height: Dp, fill: Float, border: Float): Modifier = this
    .height(height)
    .drawBehind {
        val r = CornerRadius(5.dp.toPx())
        drawRoundRect(Color.Black.copy(alpha = fill), cornerRadius = r)
        drawRoundRect(Color.White.copy(alpha = border), cornerRadius = r, style = Stroke(0.5.dp.toPx()))
    }
    .padding(horizontal = 9.dp)

// ---------------------------------------------------------------- ekspressive menyer

/**
 * Material 3 Expressive-meny: avrundet flate (20) i `surfaceContainerHigh`, med grupper skilt av en luke og en liten
 * etikett (som seksjonene i iOS-menyene).
 */
@Composable
fun ExpressiveMenu(expanded: Boolean, onDismiss: () -> Unit, modifier: Modifier = Modifier, shape: Shape = RoundedCornerShape(20.dp), content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    DropdownMenu(
        expanded = expanded,
        onDismissRequest = onDismiss,
        modifier = modifier.widthIn(min = 220.dp),
        shape = shape,
        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        content = content,
    )
}

@Composable
fun MenuItem(text: String, icon: ImageVector?, checked: Boolean = false, destructive: Boolean = false, onClick: () -> Unit) {
    val color = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
    DropdownMenuItem(
        text = { Text(text, style = MaterialTheme.typography.bodyLarge, color = color) },
        leadingIcon = if (icon != null) { { Icon(icon, null, tint = color) } } else null,
        trailingIcon = if (checked) { { Icon(Icons.Rounded.Check, "Valgt", tint = MaterialTheme.colorScheme.primary) } } else null,
        onClick = onClick,
        modifier = Modifier.padding(horizontal = 6.dp).clip(RoundedCornerShape(12.dp)),
    )
}

/** En gruppe i menyen: en luke og (valgfritt) en liten etikett, som «Administrator» i iOS-menyen. */
@Composable
fun MenuGroupLabel(text: String?) {
    HorizontalDivider(Modifier.padding(vertical = 6.dp, horizontal = 12.dp), color = MaterialTheme.colorScheme.outlineVariant)
    if (text != null) {
        Text(
            text,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 18.dp, end = 18.dp, top = 2.dp, bottom = 4.dp),
        )
    }
}

/** Avstand under en seksjon. */
@Composable
fun SectionGap(height: Dp) = Spacer(Modifier.height(height))
