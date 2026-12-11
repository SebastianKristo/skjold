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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Inbox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormMetrics
import no.skjold.app.screens.settings.FormSection
import no.skjold.app.screens.settings.SkjoldLoadingBox
import no.skjold.app.screens.settings.SkjoldMenu
import no.skjold.app.screens.settings.SkjoldMenuItem
import no.skjold.app.screens.settings.formRowColor
import no.skjold.app.ui.components.ProgressLine
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.toneColor
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ArrQueueItem
import no.skjold.core.model.ArrRequest
import no.skjold.core.model.text
import no.skjold.core.util.ArrLabels
import no.skjold.core.util.formatBytes
import no.skjold.core.util.formatDate
import no.skjold.core.util.formatRuntime
import no.skjold.core.util.parseClock

/**
 * «På serveren» som på iPhone og iPad: «Lastes ned på serveren» (Sonarr/Radarr-køen, hentes hvert 5. sekund) og
 * «Mine forespørsler». Administratorer fjerner fra køen med langt trykk; ventende forespørsler trekkes tilbake ved å
 * sveipe mot venstre (eller med langt trykk).
 */
@Composable
internal fun ServerDownloads(navigator: Navigator) {
    val graph = Skjold.graph
    val session by graph.session.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var queue by remember { mutableStateOf<List<ArrQueueItem>>(emptyList()) }
    var requests by remember { mutableStateOf<List<ArrRequest>>(emptyList()) }
    var loaded by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var refreshTick by remember { mutableIntStateOf(0) }

    LaunchedEffect(refreshTick) {
        while (true) {
            try {
                queue = graph.repo.arrQueue()
                error = null
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                error = e.userMessage()
            }
            requests = runCatching { graph.repo.arrRequests(mine = true) }
                .getOrNull()
                ?.sortedByDescending { it.createdAt ?: it.created ?: "" }
                ?: requests
            loaded = true
            delay(5_000)
        }
    }

    fun remove(item: ArrQueueItem) {
        val id = item.idText ?: return
        scope.launch {
            try {
                graph.repo.removeFromQueue(item.kind, id)
                refreshTick++
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                snackbar.showSnackbar(e.userMessage())
            }
        }
    }

    fun cancel(r: ArrRequest) {
        val id = r.idText ?: return
        scope.launch {
            try {
                graph.repo.cancelRequest(id)
                requests = requests.filterNot { it.idText == id }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                snackbar.showSnackbar(e.userMessage())
            }
        }
    }

    Box(Modifier.fillMaxSize()) {
        if (!loaded) {
            SkjoldLoadingBox()
        } else {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                item("queue") {
                    FormSection(
                        "Lastes ned på serveren",
                        modifier = Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth(),
                        footer = "Når en nedlasting er ferdig, dukker den opp i biblioteket etter neste skanning.",
                    ) {
                        if (queue.isEmpty()) {
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 56.dp)
                                    .clip(RoundedCornerShape(FormMetrics.inner))
                                    .background(formRowColor())
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(Icons.Rounded.Inbox, null, tint = Skj.colors.secondaryLabel, modifier = Modifier.size(22.dp))
                                Text(
                                    error ?: "Ingenting lastes ned på serveren akkurat nå.",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = Skj.colors.secondaryLabel,
                                )
                            }
                        }
                        queue.forEach { item ->
                            androidx.compose.runtime.key(item.idText ?: item.title) {
                                QueueRow(item, canRemove = session.isAdmin && item.idText != null, onRemove = { remove(item) })
                            }
                        }
                    }
                }
                if (requests.isNotEmpty()) {
                    item("requests") {
                        FormSection("Mine forespørsler", modifier = Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth()) {
                            requests.forEach { r ->
                                androidx.compose.runtime.key(r.idText ?: r.title) {
                                    MyRequestRow(r, onCancel = { cancel(r) })
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
    }
}

/** "12 min" from Sonarr's "00:12:34" (or seconds). */
private fun timeLeftLabel(item: ArrQueueItem): String? {
    val raw = item.timeLeft.text() ?: return null
    val seconds = if (raw.contains(':')) {
        // Sonarr can send "1.02:03:04" (days.hh:mm:ss).
        val days = raw.substringBefore('.', "").takeIf { raw.indexOf('.') in 1 until raw.indexOf(':') }?.toDoubleOrNull() ?: 0.0
        val clock = if (days > 0) raw.substringAfter('.') else raw
        (parseClock(clock) ?: return null) + days * 86_400
    } else raw.toDoubleOrNull() ?: return null
    return formatRuntime(seconds)?.let { "$it igjen" }
}

/** En rad i køen: omslag, tittel, undertittel, fremdrift, detaljer (med kvalitet som pille) og prosent til høyre. */
@Composable
private fun QueueRow(item: ArrQueueItem, canRemove: Boolean, onRemove: () -> Unit) {
    val c = Skj.colors
    var menu by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(FormMetrics.inner))
                .background(formRowColor())
                .then(if (canRemove) Modifier.combinedClickable(onClick = {}, onLongClick = { menu = true }) else Modifier)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.width(44.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(6.dp))) {
                SkjoldImage(Skjold.graph.urls.image(item.posterUrl, 200), item.title, Modifier.fillMaxSize(), placeholderText = item.title.take(10))
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(item.title, style = MaterialTheme.typography.titleSmall, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                item.subtitle?.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium, color = c.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                ProgressLine(item.progress.coerceIn(0.0, 1.0).toFloat(), Modifier.fillMaxWidth(), track = c.label.copy(alpha = 0.15f))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    val details = listOfNotNull(
                        item.sizeLeft?.takeIf { it > 0 }?.let { formatBytes(it.toLong()) + " igjen" },
                        timeLeftLabel(item),
                        item.status?.takeIf { it.isNotBlank() && it != "downloading" }?.let { ArrLabels.status(it) },
                    ).joinToString(" · ")
                    if (details.isNotBlank()) {
                        Text(details, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    }
                    item.quality.text()?.takeIf { it.isNotBlank() }?.let { q ->
                        Text(
                            q.uppercase(),
                            fontFamily = PlexMonoFamily,
                            fontWeight = FontWeight.Medium,
                            fontSize = 10.sp,
                            color = c.secondaryLabel,
                            maxLines = 1,
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(c.label.copy(alpha = 0.1f))
                                .padding(horizontal = 5.dp, vertical = 1.dp),
                        )
                    }
                }
                item.requestedBy?.takeIf { it.isNotBlank() }?.let {
                    Text("Bestilt av $it", style = MaterialTheme.typography.labelSmall, color = c.secondaryLabel.copy(alpha = 0.7f))
                }
            }
            Spacer(Modifier.width(10.dp))
            Text(
                "${(item.progress.coerceIn(0.0, 1.0) * 100).toInt()} %",
                fontFamily = PlexMonoFamily,
                fontWeight = FontWeight.Medium,
                fontSize = 13.sp,
                color = c.accent,
            )
        }
        SkjoldMenu(expanded = menu, onDismiss = { menu = false }) {
            SkjoldMenuItem("Fjern fra køen", { menu = false; onRemove() }, icon = Icons.Rounded.Cancel, destructive = true)
        }
    }
}

/** «Mine forespørsler»: ventende kan trekkes tilbake med sveip mot venstre eller langt trykk. */
@Composable
private fun MyRequestRow(r: ArrRequest, onCancel: () -> Unit) {
    val scope = rememberCoroutineScope()
    var menu by remember { mutableStateOf(false) }
    val canCancel = r.isPending && r.idText != null
    if (!canCancel) {
        RequestRow(r)
        return
    }
    val swipe = rememberSwipeToDismissBoxState()
    SwipeToDismissBox(
        state = swipe,
        enableDismissFromStartToEnd = false,
        onDismiss = { value ->
            if (value == SwipeToDismissBoxValue.EndToStart) onCancel()
            scope.launch { swipe.reset() }
        },
        backgroundContent = {
            Row(
                Modifier
                    .fillMaxSize()
                    .clip(RoundedCornerShape(FormMetrics.inner))
                    .background(MaterialTheme.colorScheme.error)
                    .padding(end = 20.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Rounded.Delete, null, tint = Color.White)
                Text("Trekk tilbake", color = Color.White, style = MaterialTheme.typography.labelLarge)
            }
        },
    ) {
        Box {
            RequestRow(r, modifier = Modifier.combinedClickable(onClick = {}, onLongClick = { menu = true }))
            SkjoldMenu(expanded = menu, onDismiss = { menu = false }) {
                SkjoldMenuItem("Trekk tilbake", { menu = false; onCancel() }, icon = Icons.Rounded.Delete, destructive = true)
            }
        }
    }
}

/** Fargen på statuspillen (iOS: venter = gull, godkjent/ferdig = grønn, avvist/feilet = rød). */
@Composable
internal fun requestStatusColor(status: String?): Color = toneColor(ArrLabels.requestTone(status))

/**
 * En forespørsel som rad i en [FormSection]: omslag, tittel, «Film · detalj · av X · dato», meldingen, og status som
 * farget pille til høyre. Brukes av «Mine forespørsler» og administratorens «Forespørsler» ([footer] = knappene).
 */
@Composable
internal fun RequestRow(
    r: ArrRequest,
    trailing: @Composable () -> Unit = {},
    footer: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val c = Skj.colors
    val statusColor = requestStatusColor(r.status)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(FormMetrics.inner))
            .background(formRowColor())
            .then(modifier)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(44.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(6.dp))) {
                SkjoldImage(
                    r.posterUrl?.let { Skjold.graph.urls.image(it, 160) },
                    r.title,
                    Modifier.fillMaxSize(),
                    placeholderText = (r.title ?: "").take(10),
                )
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(ArrLabels.requestTitle(r), style = MaterialTheme.typography.titleSmall, color = c.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
                val sub = listOfNotNull(
                    kindLabel(r.kind),
                    ArrLabels.requestDetail(r),
                    r.requester?.let { "av $it" },
                    formatDate(r.createdAt ?: r.created),
                ).filter { it.isNotBlank() }.joinToString(" · ")
                if (sub.isNotBlank()) Text(sub, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 2)
                r.message?.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Spacer(Modifier.width(10.dp))
            Text(
                ArrLabels.requestStatus(r.status),
                fontFamily = PlexMonoFamily,
                fontWeight = FontWeight.Medium,
                fontSize = 11.sp,
                color = statusColor,
                maxLines = 1,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(statusColor.copy(alpha = 0.16f))
                    .padding(horizontal = 9.dp, vertical = 4.dp),
            )
            trailing()
        }
        footer?.invoke()
    }
}

private fun kindLabel(kind: String): String? = when (kind) {
    "movie" -> "Film"
    "show" -> "Serie"
    "episodes" -> "Episoder"
    else -> null
}
