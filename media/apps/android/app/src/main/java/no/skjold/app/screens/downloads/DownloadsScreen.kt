package no.skjold.app.screens.downloads

import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.DownloadForOffline
import androidx.compose.material.icons.rounded.HourglassTop
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.PlayCircle
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormEmptyState
import no.skjold.app.screens.settings.FormLargeHeader
import no.skjold.app.screens.settings.FormMetrics
import no.skjold.app.screens.settings.FormSection
import no.skjold.app.screens.settings.HeaderIconButton
import no.skjold.app.screens.settings.HeaderTextButton
import no.skjold.app.screens.settings.SheetAction
import no.skjold.app.screens.settings.SkjoldActionSheet
import no.skjold.app.screens.settings.SkjoldMenu
import no.skjold.app.screens.settings.SkjoldMenuItem
import no.skjold.app.screens.settings.SkjoldSegmented
import no.skjold.app.screens.settings.formRowColor
import no.skjold.app.ui.components.ProgressLine
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.download.OfflineItem
import no.skjold.core.download.OfflineStatus
import no.skjold.core.model.ItemType
import no.skjold.core.model.Qualities
import no.skjold.core.util.episodeCode
import no.skjold.core.util.episodeName
import no.skjold.core.util.formatBytes
import java.io.File

// «Nedlastinger» som på iPhone og iPad (DownloadsView.swift): «På denne enheten» (nedlastede filmer og episoder
// gruppert per serie, med lagringsplass) og, når Sonarr/Radarr er satt opp, «På serveren» (køen og mine forespørsler).
// Listene er Material 3 Expressive-grupper i stedet for iOS insetGrouped.

/** «Nedlastinger»: kopier på denne enheten og (med Sonarr/Radarr) serverens nedlastingskø. */
@Composable
fun DownloadsScreen(navigator: Navigator) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    var place by rememberSaveable { mutableIntStateOf(0) }
    // «På serveren» trenger Sonarr/Radarr og vises ikke for barneprofiler.
    val showsServer = session.arr != null && session.user?.isKid != true
    Column(Modifier.fillMaxSize()) {
        FormLargeHeader(
            "Nedlastinger",
            // Åpnes fra profilmenyen (ikke en fane lenger), som arket på iOS: «Ferdig» lukker
            leading = { HeaderTextButton("Ferdig", { navigator.back() }, emphasized = true) },
            // Android: snarvei til innstillingene (nedlastingsvalgene ligger der).
            trailing = { HeaderIconButton(Icons.Rounded.Settings, stringResource(R.string.settings), { navigator.settings() }) },
        )
        if (showsServer) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
                SkjoldSegmented(
                    listOf("På denne enheten", "På serveren"),
                    place,
                    { place = it },
                    Modifier
                        .widthIn(max = FormMetrics.maxWidth)
                        .fillMaxWidth()
                        .padding(horizontal = Skj.gutter)
                        .padding(top = 8.dp, bottom = 4.dp),
                )
            }
        }
        if (showsServer && place == 1) {
            no.skjold.app.screens.arr.TransferButton()
            ServerDownloads(navigator)
        } else {
            DeviceDownloads(navigator)
        }
    }
}

/** Én gruppe i listen: «Filmer» eller en serie. */
private class ShowGroup(val id: String, val title: String, val entries: List<OfflineItem>)

@Composable
private fun DeviceDownloads(navigator: Navigator) {
    val graph = Skjold.graph
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val items by graph.downloads.items.collectAsStateWithLifecycle()
    val online by graph.connectivity.online.collectAsStateWithLifecycle()
    var pendingDelete by remember { mutableStateOf<OfflineItem?>(null) }
    val used = remember(items) { graph.downloads.usedBytes() }
    val free = remember(items) {
        runCatching { (context.getExternalFilesDir(null) ?: context.filesDir).usableSpace }.getOrDefault(0L)
    }

    // Filmer først, så seriene alfabetisk; episodene i sesong- og episoderekkefølge.
    val groups = remember(items) {
        val result = mutableListOf<ShowGroup>()
        val movies = items.filter { it.item.type != ItemType.EPISODE }.sortedBy { it.item.title.lowercase() }
        if (movies.isNotEmpty()) result += ShowGroup("movies", "Filmer", movies)
        items.filter { it.item.type == ItemType.EPISODE }
            .groupBy { it.item.showId ?: it.item.showTitle ?: "?" }
            .map { (id, eps) ->
                val sorted = eps.sortedWith(compareBy({ it.item.seasonNumber ?: 0 }, { it.item.episodeNumber ?: 0 }))
                ShowGroup(id, sorted.first().item.showTitle ?: "Serie", sorted)
            }
            .sortedBy { it.title.lowercase() }
            .forEach { result += it }
        result
    }

    fun play(d: OfflineItem) = navigator.play(d.itemId, d.position.takeIf { it > 0 }, offline = true)
    fun retry(d: OfflineItem) = graph.downloadManager.retry(d.itemId)

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item("storage") {
            FormSection(modifier = Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth()) {
                StorageSummary(used, free, online)
            }
        }
        if (items.isEmpty()) {
            item("empty") {
                FormEmptyState(
                    stringResource(R.string.downloads_empty_title),
                    stringResource(R.string.downloads_empty_message),
                    Icons.Rounded.DownloadForOffline,
                    Modifier.padding(top = 32.dp),
                )
            }
        }
        groups.forEach { group ->
            item(key = "group-" + group.id) {
                FormSection(group.title, modifier = Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth().animateItem()) {
                    group.entries.forEach { d ->
                        androidx.compose.runtime.key(d.itemId) {
                            DownloadRow(
                                d,
                                onPlay = { play(d) },
                                onRetry = { retry(d) },
                                onDelete = { pendingDelete = d },
                            )
                        }
                    }
                }
            }
        }
    }

    pendingDelete?.let { d ->
        SkjoldActionSheet(
            title = "Slette nedlastingen?",
            message = null,
            actions = listOf(
                SheetAction("Slett «${d.item.title}»", Icons.Rounded.Delete, destructive = true) {
                    scope.launch { graph.downloadManager.delete(d.itemId) }
                },
            ),
            onDismiss = { pendingDelete = null },
        )
    }
}

/** Øverst i listen: brukt plass, ledig plass og «Frakoblet» uten nett. */
@Composable
private fun StorageSummary(used: Long, free: Long, online: Boolean) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(FormMetrics.inner))
            .background(formRowColor())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Storage, null, tint = Skj.colors.accent, modifier = Modifier.size(28.dp))
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Brukt: ${formatBytes(used)}", style = MaterialTheme.typography.titleMedium, color = Skj.colors.label)
            if (free > 0) {
                Text("Ledig på enheten: ${formatBytes(free)}", style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel)
            }
        }
        if (!online) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(Icons.Rounded.WifiOff, null, tint = Skj.colors.secondaryLabel, modifier = Modifier.size(14.dp))
                Text("Frakoblet", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = Skj.colors.secondaryLabel)
            }
        }
    }
}

/**
 * En nedlasting: bilde, tittel (med episodekode), status og fremdrift, og et ikon for tilstanden til høyre.
 * Trykk spiller av (eller prøver igjen), sveip mot venstre sletter, langt trykk åpner menyen.
 */
@Composable
private fun DownloadRow(d: OfflineItem, onPlay: () -> Unit, onRetry: () -> Unit, onDelete: () -> Unit) {
    val c = Skj.colors
    val scope = rememberCoroutineScope()
    var menu by remember { mutableStateOf(false) }
    val swipe = rememberSwipeToDismissBoxState()
    val failed = d.status == OfflineStatus.FAILED
    val episode = d.item.type == ItemType.EPISODE
    SwipeToDismissBox(
        state = swipe,
        enableDismissFromStartToEnd = false,
        onDismiss = { value ->
            if (value == SwipeToDismissBoxValue.EndToStart) onDelete()
            scope.launch { swipe.reset() }
        },
        backgroundContent = {
            Box(
                Modifier
                    .fillMaxSize()
                    .clip(RoundedCornerShape(FormMetrics.inner))
                    .background(MaterialTheme.colorScheme.error)
                    .padding(end = 24.dp),
                contentAlignment = Alignment.CenterEnd,
            ) {
                Icon(Icons.Rounded.Delete, "Slett", tint = Color.White)
            }
        },
    ) {
        Box {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 64.dp)
                    .clip(RoundedCornerShape(FormMetrics.inner))
                    .background(formRowColor())
                    .combinedClickable(
                        onClick = {
                            when {
                                d.isCompleted -> onPlay()
                                failed -> onRetry()
                            }
                        },
                        onLongClick = { menu = true },
                    )
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val image: Any? = (if (episode) d.thumbFile ?: d.posterFile else d.posterFile ?: d.thumbFile)?.let { File(it) }
                    ?: Skjold.graph.urls.image(if (episode) d.item.thumbUrl ?: d.item.posterUrl else d.item.posterUrl ?: d.item.thumbUrl, 300)
                Box(
                    Modifier
                        .width(if (episode) 110.dp else 52.dp)
                        .aspectRatio(if (episode) 16f / 9f else 2f / 3f)
                        .clip(RoundedCornerShape(8.dp)),
                ) {
                    SkjoldImage(image, d.item.title, Modifier.fillMaxSize())
                    val progress = d.item.userData.progress
                    if (progress > 0 && progress < 1 && !d.item.userData.played) {
                        ProgressLine(progress.toFloat(), Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(4.dp))
                    }
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    val title = if (episode) {
                        listOfNotNull(d.item.episodeCode(), d.item.episodeName()).joinToString(" · ")
                    } else {
                        d.item.title
                    }
                    Text(title, style = MaterialTheme.typography.titleSmall, color = c.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    val status = when (d.status) {
                        OfflineStatus.QUEUED -> stringResource(R.string.dl_queued)
                        OfflineStatus.PREPARING -> stringResource(R.string.dl_preparing, (d.progress * 100).toInt())
                        OfflineStatus.DOWNLOADING -> stringResource(
                            R.string.dl_downloading,
                            formatBytes(d.bytesDownloaded),
                            formatBytes(d.totalBytes),
                        )
                        OfflineStatus.FAILED -> stringResource(R.string.dl_failed, d.error ?: "")
                        else -> stringResource(R.string.dl_ready, Qualities.label(d.quality), formatBytes(d.totalBytes ?: d.bytesDownloaded))
                    }
                    Text(
                        status,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (failed) MaterialTheme.colorScheme.error else c.secondaryLabel,
                        maxLines = 2,
                    )
                    if (d.isActive) ProgressLine(d.progress.toFloat(), Modifier.fillMaxWidth(), track = c.label.copy(alpha = 0.15f))
                }
                Spacer(Modifier.width(10.dp))
                val trailing = when {
                    d.isCompleted -> Icons.Rounded.PlayCircle
                    failed -> Icons.Rounded.Refresh
                    d.status == OfflineStatus.DOWNLOADING -> Icons.Rounded.Download
                    else -> Icons.Rounded.HourglassTop
                }
                Icon(trailing, null, tint = if (d.isCompleted) c.accent else c.secondaryLabel, modifier = Modifier.size(26.dp))
            }
            SkjoldMenu(expanded = menu, onDismiss = { menu = false }) {
                if (d.isCompleted) SkjoldMenuItem("Spill av", { menu = false; onPlay() }, icon = Icons.Rounded.PlayArrow)
                if (failed) SkjoldMenuItem("Prøv igjen", { menu = false; onRetry() }, icon = Icons.Rounded.Refresh)
                SkjoldMenuItem("Slett", { menu = false; onDelete() }, icon = Icons.Rounded.Delete, destructive = true)
            }
        }
    }
}
