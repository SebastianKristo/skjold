package no.skjold.app.screens.detail

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.ui.components.Pill
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.MediaInfo
import no.skjold.core.model.MediaInfoAudio
import no.skjold.core.model.MediaInfoEpisode
import no.skjold.core.model.MediaInfoFile
import no.skjold.core.model.MediaInfoSubtitle
import no.skjold.core.model.MediaInfoVideo
import no.skjold.core.util.formatBytes
import java.text.NumberFormat
import java.util.Locale
import no.skjold.app.ui.trykkbar

/**
 * «Medieinfo» (prikkmenyen på detaljsiden): filsti med «Kopier sti», Media, Del, og alle video-, lyd- og
 * undertekstspor med alle felt (GET /api/items/{id}/mediainfo). Serier og sesonger viser episodelisten; en episode
 * åpnes inne i arket (egen liten stabel, tilbake-knappen går ett steg tilbake). «Slett filer» for admin når serveren
 * tillater det (`canDelete`).
 */
@OptIn(ExperimentalMaterial3Api::class, androidx.compose.material3.ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun MediaInfoSheet(itemId: String, isAdmin: Boolean, onDismiss: () -> Unit, onDeleted: () -> Unit) {
    val c = Skj.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var stack by remember { mutableStateOf(listOf(itemId)) }
    val current = stack.last()
    var reload by remember { mutableIntStateOf(0) }
    var info by remember { mutableStateOf<MediaInfo?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    var deleting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(current, reload) {
        info = null
        error = null
        try {
            info = Skjold.graph.repo.mediaInfo(current)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.userMessage()
        }
    }

    BackHandler(enabled = stack.size > 1) { stack = stack.dropLast(1) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        LazyColumn(
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item("head") {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (stack.size > 1) {
                        IconButton(onClick = { stack = stack.dropLast(1) }) {
                            Icon(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), tint = c.label)
                        }
                        Spacer(Modifier.width(4.dp))
                    }
                    Column(Modifier.weight(1f)) {
                        Text(stringResource(R.string.media_info), style = MaterialTheme.typography.headlineSmall, color = c.label)
                        info?.let { i ->
                            Text(subtitleOf(i), style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }

            val i = info
            when {
                i != null -> {
                    val episodes = i.episodes
                    if (episodes != null) {
                        episodeItems(episodes) { ep -> stack = stack + ep.id }
                    } else if (i.files.isEmpty()) {
                        item("empty") { Text(stringResource(R.string.media_info_no_files), style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel) }
                    } else {
                        i.files.forEachIndexed { index, file -> fileItems(file, index, i.files.size) }
                        item("delete") {
                            DeleteBlock(
                                info = i,
                                deleting = deleting,
                                isAdmin = isAdmin,
                                onDelete = { confirmDelete = true },
                            )
                        }
                    }
                }
                error != null -> item("error") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(error ?: "", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
                        Text(
                            stringResource(R.string.retry),
                            style = MaterialTheme.typography.labelLarge,
                            color = c.accent,
                            modifier = Modifier.clickable { reload++ }.padding(vertical = 6.dp),
                        )
                    }
                }
                else -> item("loading") {
                    Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator(color = MaterialTheme.colorScheme.primary, modifier = Modifier.size(40.dp))
                    }
                }
            }
        }
    }

    val target = info
    if (confirmDelete && target != null) {
        ConfirmDialog(
            title = if (target.files.size == 1) stringResource(R.string.media_info_delete_one, target.title)
            else stringResource(R.string.media_info_delete_many, target.files.size, target.title),
            message = stringResource(R.string.media_info_delete_message),
            confirmText = stringResource(R.string.media_info_delete_confirm),
            onConfirm = {
                deleting = true
                scope.launch {
                    try {
                        Skjold.graph.repo.deleteItemMedia(target.id)
                        if (stack.size > 1) {
                            // En episode fra listen: tilbake til listen, som lastes på nytt
                            stack = stack.dropLast(1)
                            reload++
                        } else {
                            onDismiss()
                            onDeleted()
                        }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        error = e.userMessage()
                        info = null
                    } finally {
                        deleting = false
                    }
                }
            },
            onDismiss = { confirmDelete = false },
        )
    }
}

// ---- én fil

private fun LazyListScope.fileItems(file: MediaInfoFile, index: Int, count: Int) {
    item("file-$index") {
        val c = Skj.colors
        val clipboard = LocalClipboardManager.current
        var copied by remember(file.path) { mutableStateOf(false) }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = if (index > 0) 14.dp else 4.dp)) {
            if (index > 0) HorizontalDivider(color = c.separator, modifier = Modifier.padding(bottom = 10.dp))
            SectionLabel(if (count > 1) stringResource(R.string.media_info_file_n, index + 1, count, file.name ?: file.fileName) else stringResource(R.string.media_info_file))
            InfoCard {
                Row(Modifier.padding(start = 14.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(file.path, style = monoStyle(), color = c.label, modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        clipboard.setText(AnnotatedString(file.path))
                        copied = true
                    }) {
                        Icon(
                            if (copied) Icons.Rounded.Check else Icons.Rounded.ContentCopy,
                            stringResource(if (copied) R.string.media_info_path_copied else R.string.media_info_copy_path),
                            tint = if (copied) c.success else c.accent,
                        )
                    }
                }
            }
        }
    }
    item("media-$index") {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionLabel(stringResource(R.string.media_info_media))
            InfoCard {
                InfoRows(
                    listOf(
                        InfoRow("Varighet", Fmt.clock(file.duration)),
                        InfoRow("Bitrate", Fmt.bitrate(file.bitrate)),
                        InfoRow("Bredde", Fmt.int(file.width)),
                        InfoRow("Høyde", Fmt.int(file.height)),
                        InfoRow("Bildeforhold", file.aspectRatio?.let { Fmt.number(it, 2) }),
                        InfoRow("Videooppløsning", file.videoResolution),
                        InfoRow("Beholder", Fmt.upper(file.container)),
                        InfoRow("Bildefrekvens", file.videoFrameRate),
                        InfoRow("Videokodek", Fmt.upper(file.videoCodec)),
                        InfoRow("Videoprofil", file.videoProfile),
                        InfoRow("Lydkodek", Fmt.upper(file.audioCodec)),
                        InfoRow("Lydkanaler", file.audioChannels),
                        InfoRow("Lydprofil", file.audioProfile),
                    ),
                )
            }
        }
    }
    item("part-$index") {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SectionLabel(stringResource(R.string.media_info_part))
            InfoCard {
                InfoRows(
                    listOf(
                        InfoRow("Varighet", Fmt.clock(file.duration)),
                        InfoRow("Filnavn", file.fileName),
                        InfoRow("Størrelse", Fmt.size(file.size)),
                        InfoRow("Beholder", Fmt.upper(file.container)),
                    ),
                )
            }
        }
    }
    if (file.video.isNotEmpty() || file.audio.isNotEmpty() || file.subtitles.isNotEmpty()) {
        item("tracks-$index") { SectionLabel(stringResource(R.string.media_info_tracks)) }
    }
    file.video.forEachIndexed { i, v ->
        item("v-$index-$i") {
            TrackCard("Video", v.displayTitle, listOfNotNull(v.hdr?.takeIf { it != "SDR" }), videoRows(v), initiallyOpen = i == 0)
        }
    }
    file.audio.forEachIndexed { i, a ->
        item("a-$index-$i") {
            TrackCard("Lyd", Fmt.withTitle(a.displayTitle, a.title), listOfNotNull("Standard".takeIf { a.isDefault }), audioRows(a))
        }
    }
    file.subtitles.forEachIndexed { i, s ->
        item("s-$index-$i") {
            TrackCard(
                "Tekst",
                Fmt.withTitle(s.displayTitle, s.title),
                listOfNotNull("Standard".takeIf { s.isDefault }, "Ekstern".takeIf { s.external }),
                subtitleRows(s),
            )
        }
    }
}

private fun videoRows(v: MediaInfoVideo) = listOf(
    InfoRow("Kodek", Fmt.upper(v.codec)),
    InfoRow("Visningsnavn", v.displayTitle, mono = false),
    InfoRow("Bitrate", Fmt.bitrate(v.bitrate)),
    InfoRow("Bitdybde", v.bitDepth?.let { "$it bit" }),
    InfoRow("Chroma-plassering", v.chromaLocation),
    InfoRow("Chroma-subsampling", v.chromaSubsampling),
    InfoRow("Kodet høyde", Fmt.int(v.codedHeight)),
    InfoRow("Kodet bredde", Fmt.int(v.codedWidth)),
    InfoRow("Fargeprimærer", v.colorPrimaries),
    InfoRow("Fargeområde", v.colorRange),
    InfoRow("Fargerom", v.colorSpace),
    InfoRow("Fargeoverføring", v.colorTransfer),
    InfoRow("Bildefrekvens", v.frameRate?.let { "${Fmt.number(it, 3)} fps" }),
    InfoRow("Høyde", Fmt.int(v.height)),
    InfoRow("Bredde", Fmt.int(v.width)),
    InfoRow("Bildeforhold", v.aspectRatio),
    InfoRow("Nivå", v.level),
    InfoRow("Profil", v.profile),
    InfoRow("Referansebilder", Fmt.int(v.refFrames)),
    InfoRow("Skanning", Fmt.scan(v.scanType), mono = false),
    InfoRow("HDR-type", v.hdr, mono = false),
    InfoRow("Pikselformat", v.pixelFormat),
    InfoRow("Tittel", v.title, mono = false),
    InfoRow("Strømindeks", Fmt.int(v.index)),
)

private fun audioRows(a: MediaInfoAudio) = listOf(
    InfoRow("Kodek", Fmt.upper(a.codec)),
    InfoRow("Kanaler", Fmt.int(a.channels)),
    InfoRow("Kanaloppsett", a.channelLayout),
    InfoRow("Bitrate", Fmt.bitrate(a.bitrate)),
    InfoRow("Bitdybde", a.bitDepth?.let { "$it bit" }),
    InfoRow("Språk", a.language, mono = false),
    InfoRow("Språkkode", a.languageCode),
    InfoRow("Profil", a.profile),
    InfoRow("Samplingsfrekvens", a.sampleRate?.let { "${Fmt.number(it.toDouble())} Hz" }),
    InfoRow("Tittel", a.title, mono = false),
    InfoRow("Visningsnavn", a.displayTitle, mono = false),
    InfoRow("Standard", Fmt.yesNo(a.isDefault), mono = false),
    InfoRow("Tvunget", Fmt.yesNo(a.forced), mono = false),
    InfoRow("Strømindeks", Fmt.int(a.index)),
)

private fun subtitleRows(s: MediaInfoSubtitle) = listOf(
    InfoRow("Format", Fmt.upper(s.format)),
    InfoRow("Kodek", s.codec),
    InfoRow("Språk", s.language, mono = false),
    InfoRow("Språkkode", s.languageCode),
    InfoRow("Hørselshemmede (SDH)", Fmt.yesNo(s.hearingImpaired), mono = false),
    InfoRow("Tvunget", Fmt.yesNo(s.forced), mono = false),
    InfoRow("Standard", Fmt.yesNo(s.isDefault), mono = false),
    InfoRow("Plassering", if (s.external) "Ekstern fil" else "Innebygd", mono = false),
    InfoRow("Kilde", Fmt.source(s.source), mono = false),
    InfoRow("Leverandør", s.provider, mono = false),
    InfoRow("Tekstbasert", Fmt.yesNo(s.textBased), mono = false),
    InfoRow("Tittel", s.title, mono = false),
    InfoRow("Sti", s.path),
    InfoRow("Visningsnavn", s.displayTitle, mono = false),
    InfoRow("Strømindeks", Fmt.int(s.index)),
)

// ---- episodene (serier og sesonger)

private fun LazyListScope.episodeItems(episodes: List<MediaInfoEpisode>, onOpen: (MediaInfoEpisode) -> Unit) {
    if (episodes.isEmpty()) {
        item("no-episodes") { Text("Ingen episoder.", style = MaterialTheme.typography.bodyMedium) }
        return
    }
    val seasons = episodes.map { it.seasonNumber }.distinct()
    val total = episodes.sumOf { it.size ?: 0L }
    item("eps-sum") {
        Text(
            listOfNotNull("${episodes.size} episoder", total.takeIf { it > 0 }?.let { "til sammen ${formatBytes(it)}" }).joinToString(" · "),
            style = monoStyle(),
            color = Skj.colors.secondaryLabel,
        )
    }
    seasons.forEach { season ->
        val list = episodes.filter { it.seasonNumber == season }
        item("season-$season") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (seasons.size > 1) SectionLabel(seasonTitle(season))
                InfoCard {
                    list.forEachIndexed { i, ep ->
                        if (i > 0) HorizontalDivider(color = Skj.colors.separator)
                        EpisodeRow(ep) { onOpen(ep) }
                    }
                }
            }
        }
    }
}

private fun seasonTitle(season: Int?): String = when (season) {
    null -> "Uten sesong"
    0 -> "Spesialepisoder"
    else -> "Sesong $season"
}

@Composable
private fun EpisodeRow(ep: MediaInfoEpisode, onClick: () -> Unit) {
    val c = Skj.colors
    Row(
        Modifier
            .fillMaxWidth()
            .trykkbar(onClick = onClick)
            .padding(start = 14.dp, end = 8.dp, top = 11.dp, bottom = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(Fmt.episodeCode(ep.seasonNumber, ep.episodeNumber), style = monoStyle(), color = c.secondaryLabel, modifier = Modifier.widthIn(min = 52.dp))
        Text(ep.title, style = MaterialTheme.typography.bodyMedium, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Text(
            if (ep.fileCount == 0) "Ingen fil" else listOfNotNull(ep.videoResolution, ep.size?.let { formatBytes(it) }).joinToString(" · "),
            style = monoStyle(),
            color = c.secondaryLabel,
            maxLines = 1,
        )
        Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = c.secondaryLabel, modifier = Modifier.size(20.dp))
    }
}

// ---- «Slett filer»

@Composable
private fun DeleteBlock(info: MediaInfo, deleting: Boolean, isAdmin: Boolean, onDelete: () -> Unit) {
    val c = Skj.colors
    if (info.canDelete) {
        Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .border(1.dp, Brand.red.copy(alpha = 0.5f), RoundedCornerShape(50))
                    .trykkbar(enabled = !deleting, onClick = onDelete)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (deleting) {
                    CircularProgressIndicator(color = Brand.red, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Icon(Icons.Rounded.Delete, null, tint = Brand.red, modifier = Modifier.size(18.dp))
                }
                Text(stringResource(R.string.media_info_delete), style = MaterialTheme.typography.labelLarge, color = Brand.red)
            }
            Text(
                stringResource(if (info.files.size == 1) R.string.media_info_delete_help_one else R.string.media_info_delete_help_many),
                style = MaterialTheme.typography.bodySmall,
                color = c.secondaryLabel,
            )
        }
    } else if (isAdmin) {
        Text(stringResource(R.string.media_info_delete_off), style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, modifier = Modifier.padding(top = 10.dp))
    }
}

// ---- byggeklosser

private data class InfoRow(val label: String, val value: String?, val mono: Boolean = true)

private fun monoStyle() = TextStyle(fontFamily = PlexMonoFamily, fontSize = 12.5.sp, lineHeight = 17.sp)

@Composable
private fun SectionLabel(text: String) {
    Text(
        text.uppercase(),
        style = TextStyle(fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, letterSpacing = 1.5.sp),
        color = Skj.colors.secondaryLabel,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
}

@Composable
private fun InfoCard(content: @Composable () -> Unit) {
    val c = Skj.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .border(0.5.dp, c.separator, RoundedCornerShape(14.dp)),
    ) { content() }
}

/** Etikett til venstre, verdi til høyre (tekniske verdier i IBM Plex Mono). Ukjente verdier hoppes over. */
@Composable
private fun InfoRows(rows: List<InfoRow>) {
    val c = Skj.colors
    val visible = rows.filter { !it.value.isNullOrEmpty() }
    visible.forEachIndexed { i, row ->
        if (i > 0) HorizontalDivider(color = c.separator, modifier = Modifier.padding(start = 14.dp))
        Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(row.label, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, modifier = Modifier.weight(0.45f))
            Text(
                row.value ?: "",
                style = if (row.mono) monoStyle() else MaterialTheme.typography.bodySmall,
                color = c.label,
                textAlign = TextAlign.End,
                modifier = Modifier.weight(0.55f),
            )
        }
    }
}

/** Sammenfoldbart spor: type, visningsnavn og merker; trykk for alle feltene. */
@Composable
private fun TrackCard(kind: String, title: String, tags: List<String>, rows: List<InfoRow>, initiallyOpen: Boolean = false) {
    val c = Skj.colors
    var open by remember(title) { mutableStateOf(initiallyOpen) }
    InfoCard {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable { open = !open }
                .padding(start = 14.dp, end = 10.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                kind.uppercase(),
                style = TextStyle(fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, letterSpacing = 1.sp),
                color = c.accent,
                modifier = Modifier.widthIn(min = 44.dp),
            )
            Text(title, style = MaterialTheme.typography.bodyMedium, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            tags.forEach { Pill(it) }
            Icon(
                Icons.Rounded.KeyboardArrowDown,
                null,
                tint = c.secondaryLabel,
                modifier = Modifier.size(20.dp).rotate(if (open) 180f else 0f),
            )
        }
        AnimatedVisibility(open) {
            Column {
                HorizontalDivider(color = c.separator)
                InfoRows(rows)
            }
        }
    }
}

private fun subtitleOf(i: MediaInfo): String = when (i.type) {
    "episode" -> listOfNotNull(i.showTitle, Fmt.episodeCode(i.seasonNumber, i.episodeNumber).ifEmpty { null }, i.title)
        .filter { it.isNotBlank() }.joinToString(" · ")
    "season" -> listOfNotNull(i.showTitle, i.title).joinToString(" · ")
    else -> i.title
}

/** Tall og verdier på norsk (komma som desimaltegn, mellomrom som tusenskille). */
private object Fmt {
    private val nb = Locale("nb", "NO")

    fun number(value: Double, digits: Int = 0): String {
        val f = NumberFormat.getNumberInstance(nb)
        f.maximumFractionDigits = digits
        return f.format(value)
    }

    /** «9,8 Mbit/s» / «640 kbit/s» */
    fun bitrate(bps: Long?): String? {
        if (bps == null || bps <= 0) return null
        return if (bps >= 1_000_000) "${number(bps / 1_000_000.0, 1)} Mbit/s" else "${number(Math.round(bps / 1000.0).toDouble())} kbit/s"
    }

    /** «2,1 GB (2 147 483 648 byte)» */
    fun size(bytes: Long?): String? {
        if (bytes == null || bytes <= 0) return null
        return "${formatBytes(bytes)} (${number(bytes.toDouble())} byte)"
    }

    /** «1:44:13» */
    fun clock(seconds: Double?): String? {
        if (seconds == null || seconds <= 0) return null
        val s = Math.round(seconds).toInt()
        val h = s / 3600
        val m = (s % 3600) / 60
        val r = s % 60
        return if (h > 0) String.format(Locale.ROOT, "%d:%02d:%02d", h, m, r) else String.format(Locale.ROOT, "%d:%02d", m, r)
    }

    fun yesNo(value: Boolean): String = if (value) "Ja" else "Nei"

    fun int(value: Int?): String? = value?.toString()

    fun upper(value: String?): String? = value?.uppercase()

    fun source(value: String?): String? = when (value) {
        "embedded" -> "Innebygd i filen"
        "external" -> "Egen fil"
        "downloaded" -> "Lastet ned"
        "uploaded" -> "Lastet opp"
        else -> value
    }

    fun scan(value: String?): String? = when (value) {
        "progressive" -> "Progressiv"
        "interlaced" -> "Linjeflettet"
        else -> null
    }

    /** «S1 E3» */
    fun episodeCode(season: Int?, episode: Int?): String = when {
        season != null && episode != null -> "S$season E$episode"
        season != null -> "S$season"
        episode != null -> "E$episode"
        else -> ""
    }

    /** Visningsnavnet, med tittelen bak når den sier noe mer. */
    fun withTitle(display: String, title: String?): String =
        if (title.isNullOrEmpty() || display.contains(title, ignoreCase = true)) display else "$display – $title"
}
