package no.skjold.app.screens.detail

import no.skjold.app.ui.IkonBytte
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material.icons.rounded.WorkspacePremium
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import no.skjold.app.ui.pressScale
import no.skjold.app.ui.theme.Brand
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemType
import no.skjold.core.model.MediaSource
import no.skjold.core.model.VideoInfo
import no.skjold.core.util.channelLabel
import no.skjold.core.util.formatBytes
import no.skjold.core.util.formatDate
import no.skjold.core.util.formatRating
import no.skjold.core.util.languageName
import no.skjold.core.util.seasonEpisodeText
import kotlin.math.max
import kotlin.math.roundToInt

// Delene telefon- og nettbrettsiden deler (DetailView.swift i iOS-appen): metalinjen, vurderingene, tabellen,
// informasjonen, «Se»-tekstene, de runde knappene og «…»-menyen.

// ---------------------------------------------------------------- avspilling

/** Det «Se» spiller: serier neste episode (eller den første), sesonger den første usette, ellers siden selv. */
internal fun playTarget(detail: ItemDetail, state: DetailUiState): BaseItem? = when (detail.type) {
    ItemType.SHOW -> detail.nextUp ?: state.episodes.firstOrNull()
    ItemType.SEASON -> state.episodes.firstOrNull { !it.userData.played } ?: state.episodes.firstOrNull()
    else -> detail
}

/** Påbegynt: fremdriften (0–1), ellers null. Serier ser på neste episode, sesonger har ingen. */
internal fun resumeProgress(detail: ItemDetail): Double? {
    val source: BaseItem? = when (detail.type) {
        ItemType.SHOW -> detail.nextUp
        ItemType.SEASON -> null
        else -> detail
    }
    return source?.userData?.takeIf { it.isResumable }?.progress
}

/** «35m igjen» (kort, som Plex). */
internal fun shortRemaining(detail: ItemDetail): String {
    val item: BaseItem = (if (detail.type == ItemType.SHOW) detail.nextUp else detail) ?: return ""
    val runtime = item.runtime ?: return ""
    return compactRuntime(max(60.0, runtime - item.userData.position))?.let { "$it igjen" } ?: ""
}

private fun code(item: BaseItem?): String? {
    val s = item?.seasonNumber ?: return null
    val e = item.episodeNumber ?: return null
    return "S$s E$e"
}

/** Telefon: «Se», «Se S2 E8», «Fortsett • 35m igjen», «Fortsett S2 E8 • 35m igjen». */
internal fun phonePlayTitle(detail: ItemDetail, state: DetailUiState): String {
    val next = if (detail.type == ItemType.SHOW) detail.nextUp ?: state.episodes.firstOrNull() else null
    val c = code(next)
    if (resumeProgress(detail) != null) {
        val title = listOfNotNull("Fortsett", c).joinToString(" ")
        val left = shortRemaining(detail)
        return if (left.isEmpty()) title else "$title • $left"
    }
    return listOfNotNull("Se", c).joinToString(" ")
}

/** Nettbrett: «Gjenoppta S9 E2 • 38m igjen», «Gjenoppta • 38m igjen», «Spill av S1:E1» eller «Spill av». */
internal fun padPlayTitle(detail: ItemDetail, state: DetailUiState): String {
    val next = if (detail.type == ItemType.SHOW) detail.nextUp else null
    if (resumeProgress(detail) != null) {
        var title = "Gjenoppta"
        code(next)?.let { title += " $it" }
        val left = shortRemaining(detail)
        return if (left.isEmpty()) title else "$title • $left"
    }
    if (detail.type == ItemType.SHOW) {
        val target = next ?: state.episodes.firstOrNull()
        val s = target?.seasonNumber
        val e = target?.episodeNumber
        if (s != null && e != null) return "Spill av S$s:E$e"
    }
    return "Spill av"
}

/** Den hvite kapselen: ▶ eller fremdriftsringen, så teksten (svart, halvfet). */
@Composable
internal fun WhitePlayButton(
    text: String,
    progress: Double?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    fontSize: Float = 18f,
    iconSize: Dp = 15.dp,
    pinned: Boolean = false,
) {
    val interaction = remember { MutableInteractionSource() }
    val ink = Color.Black.copy(alpha = if (pinned) 0.8f else 1f)
    Row(
        modifier
            .height(38.dp)
            .pressScale(interaction)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = if (pinned) 0.82f else 1f))
            .clickable(interactionSource = interaction, indication = androidx.compose.foundation.LocalIndication.current, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (progress != null) {
            ResumeRing(progress, iconSize, ink, ink.copy(alpha = 0.25f), 2.dp)
        } else {
            Icon(Icons.Rounded.PlayArrow, null, tint = ink, modifier = Modifier.size(iconSize + 5.dp))
        }
        Text(text, style = sys(fontSize, FontWeight.SemiBold), color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

// ---------------------------------------------------------------- de runde knappene

/**
 * Én plass i knapperaden: 72 bred, sirkelen (40, hvitt 10 %) øverst og teksten (10, grå, høyst to linjer) under.
 * [content] erstatter ikonet (fremdriftsringen mens noe lastes ned).
 */
@Composable
internal fun ActionSlot(
    icon: ImageVector?,
    label: String,
    onClick: () -> Unit,
    pad: Boolean = false,
    modifier: Modifier = Modifier,
    content: (@Composable () -> Unit)? = null,
) {
    val interaction = remember { MutableInteractionSource() }
    Column(
        modifier.width(72.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(if (pad) 6.dp else 5.dp),
    ) {
        Box(
            Modifier
                .size(40.dp)
                .pressScale(interaction)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.10f))
                .clickable(interactionSource = interaction, indication = androidx.compose.foundation.LocalIndication.current, role = Role.Button, onClickLabel = label, onClick = onClick)
                .semantics { contentDescription = label },
            contentAlignment = Alignment.Center,
        ) {
            if (content != null) content() else if (icon != null) IkonBytte(icon) { Icon(it, null, tint = Color.White, modifier = Modifier.size(22.dp)) }
        }
        Text(
            label,
            style = sys(if (pad) 11f else 10f, lineHeight = if (pad) 13f else 12f),
            color = White60,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.clearAndSetSemantics { },
        )
    }
}

// ---------------------------------------------------------------- metalinjen og vurderingene

/** Har siden en metalinje (sesonger har ingen). */
internal fun hasMeta(d: ItemDetail): Boolean = when (d.type) {
    ItemType.SEASON -> false
    ItemType.EPISODE -> d.seasonNumber != null || d.premiereDate != null || d.runtime != null || !d.officialRating.isNullOrEmpty()
    else -> d.year != null || d.runtime != null || d.genres.isNotEmpty() || !d.officialRating.isNullOrEmpty()
}

internal fun hasRatings(d: ItemDetail): Boolean =
    d.type != ItemType.SEASON && (formatRating(d.rating) != null || d.criticRating != null)

/**
 * «S2 • E8  30. nov. 2026  42m [TV-14]» / «2026  43m  Krim, Drama [TV-14]». Telefon 14,5 med 9 mellom (midtstilt),
 * nettbrett 12 med 10 mellom. «S2» er en lenke til sesongen.
 */
@Composable
internal fun DetailMetaLine(d: ItemDetail, pad: Boolean, onSeason: (String) -> Unit, modifier: Modifier = Modifier) {
    val size = if (pad) 12f else 14.5f
    val style = sys(size)
    Row(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(if (pad) 10.dp else 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (d.type == ItemType.EPISODE) {
            val s = d.seasonNumber
            val e = d.episodeNumber
            if (s != null && e != null) {
                Row {
                    val seasonId = d.seasonId
                    if (seasonId != null) SeasonLink("S$s", s, style) { onSeason(seasonId) } else Text("S$s", style = style, color = Color.White)
                    Text(" • E$e", style = style, color = Color.White)
                }
            }
            shortDate(d.premiereDate)?.let { date ->
                Text(date, style = style, color = Color.White, maxLines = 1, modifier = Modifier.semantics { contentDescription = "Sendt $date" })
            }
            compactRuntime(d.runtime)?.let { Text(it, style = style, color = Color.White, maxLines = 1) }
        } else {
            d.year?.let { Text("$it", style = style, color = Color.White) }
            compactRuntime(d.runtime)?.let { Text(it, style = style, color = Color.White, maxLines = 1) }
            if (d.genres.isNotEmpty()) {
                Text(d.genres.take(2).joinToString(", "), style = style, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
            }
        }
        d.officialRating?.takeIf { it.isNotEmpty() }?.let { age ->
            Box(
                Modifier.ageBox(if (pad) 22.dp else 24.dp, if (pad) 0.3f else 0.32f, if (pad) 0.28f else 0.1f),
                contentAlignment = Alignment.Center,
            ) {
                Text(age, style = sys(size, FontWeight.SemiBold), color = Color.White, maxLines = 1)
            }
        }
    }
}

/** «S1» som lenke: ser ut som teksten rundt, understrek når den trykkes, TalkBack leser «Gå til sesong 1». */
@Composable
private fun SeasonLink(text: String, number: Int, style: androidx.compose.ui.text.TextStyle, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val label = "Gå til sesong $number"
    Text(
        text,
        style = style,
        color = Color.White,
        textDecoration = if (pressed) TextDecoration.Underline else null,
        modifier = Modifier
            .clickable(interactionSource = interaction, indication = null, role = Role.Button, onClickLabel = label, onClick = onClick)
            .semantics { contentDescription = label },
    )
}

/** Stjerne for publikum og rosett for kritikerne (egne ikoner, ingen logoer fra andre), ikonet i gull. */
@Composable
internal fun DetailRatings(d: ItemDetail, pad: Boolean, modifier: Modifier = Modifier) {
    val rating = formatRating(d.rating)
    val critics = d.criticRating?.let { "${it.roundToInt()} %" }
    if (rating == null && critics == null) return
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(if (pad) 19.5.dp else 22.dp), verticalAlignment = Alignment.CenterVertically) {
        if (rating != null) RatingItem(rating, Icons.Rounded.Star, pad, "Vurdering $rating av 10")
        if (critics != null) RatingItem(critics, Icons.Rounded.WorkspacePremium, pad, "Kritikere $critics")
    }
}

@Composable
private fun RatingItem(value: String, icon: ImageVector, pad: Boolean, label: String) {
    Row(
        Modifier.clearAndSetSemantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = Brand.gold, modifier = Modifier.size(if (pad) 14.dp else 15.dp))
        Text(value, style = sys(if (pad) 12f else 14f), color = Color.White)
    }
}

// ---------------------------------------------------------------- omtalen og tabellen

/** «Regissert av …» (høyst tre), på serier ellers «Skapt av …». */
internal fun crewLine(d: ItemDetail): String? {
    fun names(vararg keys: String) = d.crew.filter { c -> keys.any { it in c.role.lowercase() } }.map { it.name }.distinct().take(3)
    val directors = names("direct", "regi")
    if (directors.isNotEmpty()) return "Regissert av " + directors.joinToString(", ")
    val creators = names("creator", "skaper", "skapt")
    if (d.type == ItemType.SHOW && creators.isNotEmpty()) return "Skapt av " + creators.joinToString(", ")
    return null
}

/** «1080p (HEVC Main 10 · HDR10)» */
internal fun videoDescription(v: VideoInfo): String {
    val resolution = if (v.height >= 2000 || v.width >= 3800) "4K" else "${v.height}p"
    val codec = when (v.codec.lowercase()) {
        "h264" -> "H.264"
        "hevc", "h265" -> "HEVC"
        "av1" -> "AV1"
        else -> v.codec.uppercase()
    }
    var inner = codec
    if (!v.profile.isNullOrEmpty()) inner += " " + v.profile
    val hdr = when (v.hdr) {
        "DV" -> "Dolby Vision"
        "HDR10", "HLG" -> v.hdr
        else -> null
    }
    if (hdr != null) inner += " · $hdr"
    return "$resolution ($inner)"
}

/**
 * Tabellen under omtalen (filmer og episoder): Video, Lyd og Undertekster. Telefon 14,5 med etikettene i en kolonne på
 * 116; nettbrett 14 med kolonnen 303. Undertekstvalget står i gult (avspillingen velger selv: «Automatisk»).
 */
@Composable
internal fun TechTable(source: MediaSource, pad: Boolean, modifier: Modifier = Modifier) {
    val style = sys(if (pad) 14f else 14.5f)
    val labelWidth = if (pad) 303.dp else 116.dp
    val value = Color.White.copy(alpha = 0.85f)
    Column(modifier, verticalArrangement = Arrangement.spacedBy(if (pad) 13.3.dp else 13.2.dp)) {
        @Composable
        fun row(label: String, text: String, color: Color = value) {
            Row(Modifier.semantics(mergeDescendants = true) {}) {
                Text(label, style = style, color = White60, modifier = Modifier.width(labelWidth))
                Text(text, style = style, color = color, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        source.video?.let { row("Video", videoDescription(it)) }
        val audio = source.audioTracks.firstOrNull { it.default } ?: source.audioTracks.firstOrNull()
        if (audio != null) row("Lyd", "${languageName(audio.language)} (${audio.codec.uppercase()} ${channelLabel(audio.channels)})")
        row("Undertekster", if (source.subtitleTracks.isEmpty()) "Av" else "Automatisk", if (pad) Plex.padYellow else Plex.phoneYellow)
    }
}

// ---------------------------------------------------------------- informasjon

/** «Informasjon»: originaltittel, episode, dato, studio/nettverk, status, sjangre og filen, i et rutenett (min. 220). */
@Composable
internal fun DetailInfoSection(d: ItemDetail, pad: Boolean, modifier: Modifier = Modifier) {
    val rows = buildList {
        d.originalTitle?.takeIf { it.isNotEmpty() && it != d.title }?.let { add("Originaltittel" to it) }
        if (d.type == ItemType.EPISODE) d.seasonEpisodeText()?.let { add("Episode" to it) }
        formatDate(d.premiereDate)?.let {
            add((if (d.type == ItemType.EPISODE) "Sendt" else if (d.type == ItemType.SHOW) "Første episode" else "Premiere") to it)
        }
        if (d.studios.isNotEmpty()) add((if (d.type == ItemType.MOVIE) "Studio" else "Nettverk") to d.studios.take(3).joinToString(", "))
        d.status?.takeIf { it.isNotEmpty() }?.let {
            add("Status" to if (it == "Ended") "Avsluttet" else if (it == "Returning Series") "Pågående" else it)
        }
        if (d.genres.isNotEmpty()) add("Sjangre" to d.genres.joinToString(", "))
        d.mediaSources.firstOrNull()?.let { s ->
            add("Fil" to listOfNotNull(s.container.uppercase().ifEmpty { null }, if (s.size > 0) formatBytes(s.size) else null).joinToString(" · "))
        }
    }
    if (rows.isEmpty()) return
    Column(modifier, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("Informasjon", style = sys(22f, FontWeight.Bold), color = Color.White, modifier = Modifier.semantics { heading() })
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val columns = max(1, ((maxWidth + 16.dp) / (220.dp + 16.dp)).toInt())
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                rows.chunked(columns).forEach { chunk ->
                    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        chunk.forEach { (title, text) ->
                            Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(title.uppercase(), style = sys(11.5f, FontWeight.SemiBold), color = Color.White.copy(alpha = 0.5f))
                                Text(text, style = sys(if (pad) 15f else 15f), color = Color.White.copy(alpha = 0.9f))
                            }
                        }
                        repeat(columns - chunk.size) { Box(Modifier.weight(1f)) }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------- «…»-menyen

/**
 * «…»-menyen i samme rekkefølge som iOS-appen: Spill fra start, Gå til serien, Se sammen, Medieinfo og
 * (administrator) Rett treff, Rediger metadata, Oppdater metadata, Rediger intro og rulletekst, Finn intro automatisk.
 * Telefonen legger til «Vurder» (når raden ikke har knappen) og «Last ned serien». Android har i tillegg «Merk som
 * sett» og «Last ned sesong N» (serier).
 */
@Composable
internal fun DetailMoreMenu(ui: DetailUi, expanded: Boolean, onDismiss: () -> Unit, phoneRate: Boolean, phoneDownloadShow: Boolean) {
    val d = ui.detail
    var rating by remember(expanded) { mutableStateOf(false) }
    ExpressiveMenu(expanded = expanded, onDismiss = onDismiss) {
        if (rating) {
            RatingMenuItems(ui.state.userRating) { stars -> onDismiss(); ui.vm.setRating(stars) }
        } else {
            MoreItems(ui, d, onDismiss, phoneRate, phoneDownloadShow) { rating = true }
        }
    }
}

@Composable
private fun MoreItems(ui: DetailUi, d: ItemDetail, onDismiss: () -> Unit, phoneRate: Boolean, phoneDownloadShow: Boolean, onRate: () -> Unit) {
        if ((d.type == ItemType.MOVIE || d.type == ItemType.EPISODE) && d.userData.isResumable) {
            MenuItem("Spill fra start", Icons.Rounded.SkipPrevious) { onDismiss(); ui.play(d, fromStart = true) }
        }
        val showId = d.showId
        if (d.type == ItemType.EPISODE && showId != null) {
            MenuItem("Gå til serien", Icons.Rounded.Tv) { onDismiss(); ui.navigator.detail(showId) }
        }
        MenuItem(ui.partyLabel, Icons.Rounded.Groups) { onDismiss(); ui.onParty() }
        MenuItem("Medieinfo", Icons.Rounded.Info) { onDismiss(); ui.onSheet(DetailSheet.MediaInfo) }
        if (phoneRate) MenuItem("Vurder", Icons.Rounded.StarBorder) { onRate() }
        if (phoneDownloadShow) MenuItem("Last ned serien", Icons.Rounded.Download) { onDismiss(); ui.onSheet(DetailSheet.QualityAll) }
        if (d.type == ItemType.SHOW) {
            ui.state.seasons.firstOrNull { it.id == ui.state.selectedSeasonId }?.let { season ->
                MenuItem("Last ned ${seasonTitle(season.title).replaceFirstChar { it.lowercase() }}", Icons.Rounded.Download) {
                    onDismiss(); ui.onSheet(DetailSheet.QualitySeason)
                }
            }
        }
        if (ui.isAdmin) {
            MenuGroupLabel("Administrator")
            if (d.type == ItemType.MOVIE || d.type == ItemType.SHOW) {
                MenuItem("Rett treff …", Icons.Rounded.AutoFixHigh) { onDismiss(); ui.onSheet(DetailSheet.Identify) }
            }
            MenuItem("Rediger metadata …", Icons.Rounded.Edit) { onDismiss(); ui.onSheet(DetailSheet.Metadata) }
            MenuItem("Oppdater metadata", Icons.Rounded.Refresh) { onDismiss(); ui.vm.refreshMetadata(ui.texts.refreshed) }
            if (d.type == ItemType.MOVIE || d.type == ItemType.EPISODE) {
                MenuItem("Rediger intro og rulletekst …", Icons.Rounded.Timer) { onDismiss(); ui.onSheet(DetailSheet.Segments) }
            }
            if (d.type == ItemType.SHOW || d.type == ItemType.SEASON || d.type == ItemType.EPISODE) {
                MenuItem("Finn intro automatisk", Icons.Rounded.GraphicEq) { onDismiss(); ui.vm.detectSegments(ui.texts.detectQueued) }
            }
        }
}

/** 5–1 stjerner (★★★★★ … ★), hake ved den du har gitt, og «Fjern vurderingen». */
@Composable
internal fun RatingMenuItems(userRating: Int?, onPick: (Int?) -> Unit) {
    for (stars in 5 downTo 1) {
        MenuItem("★".repeat(stars), null, checked = userRating == stars * 2) { onPick(stars) }
    }
    if (userRating != null) {
        MenuGroupLabel(null)
        MenuItem("Fjern vurderingen", Icons.Rounded.StarBorder, destructive = true) { onPick(null) }
    }
}
