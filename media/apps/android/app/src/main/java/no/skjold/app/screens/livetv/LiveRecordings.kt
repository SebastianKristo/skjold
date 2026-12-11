package no.skjold.app.screens.livetv

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Storage
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.screens.settings.SheetAction
import no.skjold.app.screens.settings.SkjoldActionSheet
import no.skjold.app.screens.settings.SkjoldLoadingBox
import no.skjold.app.screens.settings.SkjoldMenu
import no.skjold.app.screens.settings.SkjoldMenuItem
import no.skjold.app.screens.settings.SkjoldSegmented
import no.skjold.app.screens.settings.SkjoldSwitch
import no.skjold.app.screens.settings.SkjoldTonalButton
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.LiveProgram
import no.skjold.core.model.LiveRecording
import no.skjold.core.model.LiveRecordingRule
import no.skjold.core.model.LiveRecordingsOverview
import no.skjold.core.util.formatBytes
import no.skjold.player.LiveChannelLogo
import no.skjold.app.ui.trykkbar

// Opptak (DVR) som på web (web/src/pages/Recordings.tsx): «Ta opp dette programmet» / «Ta opp serien» (bare nye,
// behold de siste N, slett etter X dager) i programdetaljene og spilleren, og opptakslisten med Planlagt / Tar opp nå /
// Ferdige og seriene. Ferdige opptak ligger i biblioteket «Opptak» og spilles som vanlige titler.

private val keepCounts = listOf(0, 3, 5, 10, 20)
private val keepDaysOptions = listOf(0, 7, 14, 30, 90)

@Composable
internal fun LiveRecordActions(program: LiveProgram, onChanged: (LiveProgram) -> Unit) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    if (!session.canRecordLiveTv || !program.canRecord(session.user?.isKid == true)) return
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var series by remember { mutableStateOf(false) }
    var newOnly by remember { mutableStateOf(true) }
    var keepCount by remember { mutableIntStateOf(0) }
    var keepDays by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }

    val mark = program.recording
    if (mark != null) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            LiveRecDot(10.dp)
            Text(if (mark == "series") "Serien tas opp" else "Programmet tas opp", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        }
        return
    }

    fun record(asSeries: Boolean) {
        busy = true
        error = null
        scope.launch {
            try {
                Skjold.graph.repo.liveRecord(
                    program.id, asSeries, newOnly,
                    keepCount.takeIf { it > 0 }, keepDays.takeIf { it > 0 },
                )
                series = false
                onChanged(program.copy(recording = if (asSeries) "series" else "program"))
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            SkjoldTonalButton("Ta opp dette programmet", { record(false) }, icon = Icons.Rounded.FiberManualRecord, enabled = !busy, height = 40.dp)
            SkjoldTonalButton(if (series) "Skjul serievalg" else "Ta opp serien", { series = !series }, icon = Icons.Rounded.Layers, height = 40.dp)
        }
        if (series) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.06f)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Alle sendinger av «${program.title}» på denne kanalen.", color = Color.White.copy(alpha = 0.7f), fontSize = 14.sp)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Bare nye episoder (ikke reprise)", color = Color.White, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    SkjoldSwitch(newOnly, { newOnly = it })
                }
                // iOS: to menyvalg side om side («Behold alle» / «Slett aldri»)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    MenuChoice(keepCounts.map { n -> n to (if (n == 0) "Behold alle" else "Behold de siste $n") }, keepCount) { keepCount = it }
                    MenuChoice(keepDaysOptions.map { n -> n to (if (n == 0) "Slett aldri" else "Slett etter $n dager") }, keepDays) { keepDays = it }
                }
                // Hvit kapsel: hovedhandling som ikke er avspilling (DESIGN.md)
                Box(
                    Modifier.clip(CircleShape).background(Color.White).trykkbar(enabled = !busy) { record(true) }.padding(horizontal = 20.dp, vertical = 11.dp),
                ) {
                    Text(if (busy) "Lagrer …" else "Ta opp serien", color = Color.Black, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        error?.let { Text("ⓘ $it", color = Color(0xFFFF665C), fontSize = 14.sp, fontWeight = FontWeight.Medium) }
    }
}

/** iOS `Picker` i menystil: verdien i aksentfarge med ⇅, og en ekspressiv meny. */
@Composable
private fun MenuChoice(options: List<Pair<Int, String>>, selected: Int, onSelect: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier.clip(CircleShape).clickable { open = true }.padding(horizontal = 4.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(options.firstOrNull { it.first == selected }?.second ?: "", color = Brand.goldLight, fontSize = 15.sp, fontWeight = FontWeight.Medium)
            Icon(Icons.Rounded.UnfoldMore, null, tint = Brand.goldLight, modifier = Modifier.size(16.dp))
        }
        SkjoldMenu(expanded = open, onDismiss = { open = false }) {
            options.forEach { (value, label) ->
                SkjoldMenuItem(label, checked = value == selected, onClick = { open = false; onSelect(value) })
            }
        }
    }
}

/** Opptakslisten: Planlagt / Tar opp nå / Ferdige, seriene og diskplassen. Oppdateres hvert 15. sekund. */
@Composable
internal fun LiveRecordingsList(navigator: Navigator, beforeNavigate: () -> Unit = {}) {
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<LiveRecordingsOverview?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tab by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }
    var chosen by remember { mutableStateOf<LiveRecording?>(null) }
    var chosenRule by remember { mutableStateOf<LiveRecordingRule?>(null) }
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val kid = session.user?.isKid == true
    LaunchedEffect(reload, kid) {
        if (kid) return@LaunchedEffect
        while (isActive) {
            try {
                data = Skjold.graph.repo.liveRecordings()
                error = null
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                error = e.userMessage()
            }
            delay(15_000)
        }
    }
    fun act(work: suspend () -> LiveRecordingsOverview) {
        scope.launch {
            try {
                data = work()
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                error = e.userMessage()
            }
        }
    }
    val d = data
    when {
        kid -> Row(
            Modifier.fillMaxWidth().padding(horizontal = Skj.gutter, vertical = 28.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.FiberManualRecord, null, tint = Color.White.copy(alpha = 0.65f))
            Text("Barneprofiler kan ikke ta opp.", color = Color.White.copy(alpha = 0.65f), fontSize = 15.sp, fontWeight = FontWeight.Medium)
        }
        d == null && error != null -> ErrorBox(error ?: "", onRetry = { reload++ })
        d == null -> SkjoldLoadingBox()
        else -> {
            val scheduled = d.recordings.filter { it.status == "scheduled" }.sortedBy { it.startMillis }
            val recording = d.recordings.filter { it.status == "recording" }
            val done = d.recordings.filter { it.status in setOf("done", "failed", "cancelled") }.sortedByDescending { it.startMillis }
            val groups = listOf(scheduled, recording, done)
            val shown = groups[tab]
            LazyColumn(
                contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 60.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item("tabs") {
                    // Planlagt / Tar opp nå / Ferdige med antall (og rød prikk når noe tas opp)
                    SkjoldSegmented(3, tab, { tab = it }, fill = false, height = 36.dp) { i, on ->
                        val n = groups[i].size
                        Text(listOf("Planlagt", "Tar opp nå", "Ferdige")[i], fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        if (n > 0) Text("$n", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.alpha(0.6f))
                        if (i == 1 && n > 0) LiveRecDot(7.dp)
                    }
                }
                d.status.disk?.takeIf { it.total > 0 }?.let { disk ->
                    item("disk") {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Rounded.Storage, null, tint = Color.White.copy(alpha = 0.6f), modifier = Modifier.size(16.dp))
                            Text("${formatBytes(disk.free.toLong())} ledig av ${formatBytes(disk.total.toLong())}", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
                if (shown.isEmpty()) {
                    item("empty") {
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 28.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(if (tab == 1) Icons.Rounded.FiberManualRecord else Icons.Rounded.Inventory2, null, tint = Color.White.copy(alpha = 0.65f))
                            Text(
                                when (tab) {
                                    0 -> "Ingen planlagte opptak. Velg «Ta opp» i TV-guiden eller i spilleren."
                                    1 -> "Ingenting tas opp akkurat nå."
                                    else -> "Ingen ferdige opptak ennå."
                                },
                                color = Color.White.copy(alpha = 0.65f),
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                } else {
                    items(shown, key = { it.id }) { r -> RecordingRow(r) { chosen = r } }
                }
                if (d.rules.isNotEmpty()) {
                    item("rules-title") {
                        Text("Serier som tas opp", color = Color.White, fontFamily = SoraFamily, fontSize = 19.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 14.dp))
                    }
                    items(d.rules, key = { "rule-" + it.id }) { rule -> RuleRow(rule) { chosenRule = rule } }
                }
            }
        }
    }
    val repo = Skjold.graph.repo
    chosen?.let { r ->
        SkjoldActionSheet(
            title = r.title,
            message = "${r.channelName} · ${r.whenText}",
            actions = buildList {
                val itemId = r.itemId
                if (r.status == "done" && itemId != null) {
                    add(SheetAction("Spill av", Icons.Rounded.PlayArrow) { beforeNavigate(); navigator.play(itemId) })
                    add(SheetAction("Vis i biblioteket", Icons.Rounded.Info) { beforeNavigate(); navigator.detail(itemId) })
                }
                when (r.status) {
                    "scheduled" -> add(SheetAction("Avbryt opptaket", destructive = true) { act { repo.liveCancelRecording(r.id) } })
                    "recording" -> add(SheetAction("Stopp opptaket", destructive = true) { act { repo.liveCancelRecording(r.id) } })
                    "done", "failed", "cancelled" -> add(SheetAction("Slett opptaket", destructive = true) { act { repo.liveDeleteRecording(r.id) } })
                }
            },
            onDismiss = { chosen = null },
            cancelText = "Lukk",
        )
    }
    chosenRule?.let { rule ->
        SkjoldActionSheet(
            title = rule.title,
            message = "Planlagte opptak fjernes. Ferdige opptak blir liggende.",
            actions = listOf(SheetAction("Stopp serien", destructive = true) { act { repo.liveDeleteRule(rule.id) } }),
            onDismiss = { chosenRule = null },
        )
    }
}

@Composable
private fun RecordingRow(r: LiveRecording, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        LiveChannelLogo(r.channelName, r.logoUrl, r.logoBackground, r.color, height = 36.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (r.status == "recording") LiveRecDot()
                Text(r.title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            r.episodeTitle?.takeIf { it.isNotBlank() }?.let { Text(it, color = Color.White.copy(alpha = 0.75f), fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            Text("${r.channelName} · ${r.whenText}", color = Color.White.copy(alpha = 0.6f), fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (r.status == "failed") r.error?.let { Text(it, color = LiveRed, fontSize = 12.5.sp, maxLines = 2) }
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                r.statusText,
                color = Color.White,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(
                        when (r.status) {
                            "recording" -> LiveRed.copy(alpha = 0.25f)
                            "done" -> Color(0xFF32D74B).copy(alpha = 0.25f)
                            "failed" -> Color(0xFFFF9F0A).copy(alpha = 0.25f)
                            else -> Color.White.copy(alpha = 0.25f)
                        },
                    )
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
            r.size?.takeIf { it > 0 }?.let { Text(formatBytes(it.toLong()), color = Color.White.copy(alpha = 0.55f), fontSize = 11.sp) }
        }
    }
}

@Composable
private fun RuleRow(rule: LiveRecordingRule, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .clickable(onClick = onClick)
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        LiveChannelLogo(rule.channelName ?: "", rule.logoUrl, rule.logoBackground, null, height = 30.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(rule.title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(rule.channelName, rule.summary).joinToString(" · "), color = Color.White.copy(alpha = 0.6f), fontSize = 12.5.sp, maxLines = 2)
        }
        Icon(Icons.Rounded.Layers, null, tint = Color.White.copy(alpha = 0.6f))
    }
}
