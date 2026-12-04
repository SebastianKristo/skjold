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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import no.skjold.app.ui.components.ChoiceChip
import no.skjold.app.ui.components.EmptyState
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.GlassButton
import no.skjold.app.ui.components.LoadingBox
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
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GlassButton("Ta opp dette programmet", { if (!busy) record(false) }, icon = Icons.Rounded.FiberManualRecord)
            GlassButton(if (series) "Skjul serievalg" else "Ta opp serien", { series = !series }, icon = Icons.Rounded.Layers)
        }
        if (series) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.06f)).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Alle sendinger av «${program.title}» på denne kanalen.", color = Color.White.copy(alpha = 0.7f), fontSize = 14.sp)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Bare nye episoder (ikke reprise)", color = Color.White, fontSize = 15.sp, modifier = Modifier.weight(1f))
                    Switch(newOnly, { newOnly = it }, colors = SwitchDefaults.colors(checkedTrackColor = Brand.gold))
                }
                Text("Behold", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    keepCounts.forEach { n -> ChoiceChip(if (n == 0) "Alle" else "De siste $n", keepCount == n, { keepCount = n }) }
                }
                Text("Slett etter", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    keepDaysOptions.forEach { n -> ChoiceChip(if (n == 0) "Aldri" else "$n dager", keepDays == n, { keepDays = n }) }
                }
                // Hvit kapsel: hovedhandling som ikke er avspilling (DESIGN.md)
                Box(
                    Modifier.clip(CircleShape).background(Color.White).trykkbar(enabled = !busy) { record(true) }.padding(horizontal = 20.dp, vertical = 11.dp),
                ) {
                    Text(if (busy) "Lagrer …" else "Ta opp serien", color = Color.Black, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
        error?.let { Text("ⓘ $it", color = Color(0xFFFF665C), fontSize = 14.sp) }
    }
}

/** Opptakslisten: Planlagt / Tar opp nå / Ferdige, seriene og diskplassen. Oppdateres hvert 15. sekund. */
@Composable
internal fun LiveRecordingsList(navigator: Navigator) {
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<LiveRecordingsOverview?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tab by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload) {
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
        d == null && error != null -> ErrorBox(error ?: "", onRetry = { reload++ })
        d == null -> LoadingBox()
        else -> {
            val scheduled = d.recordings.filter { it.status == "scheduled" }.sortedBy { it.startMillis }
            val recording = d.recordings.filter { it.status == "recording" }
            val done = d.recordings.filter { it.status in setOf("done", "failed", "cancelled") }.sortedByDescending { it.startMillis }
            val groups = listOf(scheduled, recording, done)
            val shown = groups[tab]
            LazyColumn(
                contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 32.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                item("tabs") {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Planlagt", "Tar opp nå", "Ferdige").forEachIndexed { i, label ->
                            val n = groups[i].size
                            ChoiceChip(if (n > 0) "$label  $n" else label, tab == i, { tab = i })
                        }
                    }
                }
                d.status.disk?.takeIf { it.total > 0 }?.let { disk ->
                    item("disk") {
                        Text("${formatBytes(disk.free.toLong())} ledig av ${formatBytes(disk.total.toLong())}", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp)
                    }
                }
                if (shown.isEmpty()) {
                    item("empty") {
                        EmptyState(
                            when (tab) {
                                0 -> "Ingen planlagte opptak"
                                1 -> "Ingenting tas opp akkurat nå"
                                else -> "Ingen ferdige opptak ennå"
                            },
                            if (tab == 0) "Velg «Ta opp» i TV-guiden eller i spilleren." else null,
                            Icons.Rounded.Inventory2,
                        )
                    }
                } else {
                    items(shown, key = { it.id }) { r -> RecordingRow(r, navigator, ::act) }
                }
                if (d.rules.isNotEmpty()) {
                    item("rules-title") {
                        Text("Serier som tas opp", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 12.dp))
                    }
                    items(d.rules, key = { "rule-" + it.id }) { rule -> RuleRow(rule, ::act) }
                }
            }
        }
    }
}

@Composable
private fun RecordingRow(r: LiveRecording, navigator: Navigator, act: (suspend () -> LiveRecordingsOverview) -> Unit) {
    var menu by remember { mutableStateOf(false) }
    val repo = Skjold.graph.repo
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .clickable { if (r.status == "done" && r.itemId != null) navigator.play(r.itemId!!) else menu = true }
            .padding(start = 12.dp, top = 10.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        LiveChannelLogo(r.channelName, r.logoUrl, r.logoBackground, r.color, height = 34.dp)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (r.status == "recording") LiveRecDot()
                Text(r.title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            r.episodeTitle?.takeIf { it.isNotBlank() }?.let { Text(it, color = Color.White.copy(alpha = 0.75f), fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            Text("${r.channelName} · ${r.whenText}", color = Color.White.copy(alpha = 0.55f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (r.status == "failed") r.error?.let { Text(it, color = LiveRed, fontSize = 12.sp, maxLines = 2) }
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(
                r.statusText,
                color = Color.White,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(
                        when (r.status) {
                            "recording" -> LiveRed.copy(alpha = 0.3f)
                            "done" -> Color(0xFF32D74B).copy(alpha = 0.25f)
                            "failed" -> Color(0xFFE8A33A).copy(alpha = 0.3f)
                            else -> Color.White.copy(alpha = 0.12f)
                        },
                    )
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
            r.size?.takeIf { it > 0 }?.let { Text(formatBytes(it.toLong()), color = Color.White.copy(alpha = 0.5f), fontSize = 11.sp) }
        }
        Box {
            IconButton(onClick = { menu = true }) { Icon(Icons.Rounded.MoreVert, "Valg", tint = Color.White.copy(alpha = 0.7f)) }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                if (r.status == "done" && r.itemId != null) {
                    DropdownMenuItem(text = { Text("Spill av") }, onClick = { menu = false; navigator.play(r.itemId!!) })
                    DropdownMenuItem(text = { Text("Vis i biblioteket") }, onClick = { menu = false; navigator.detail(r.itemId!!) })
                }
                when (r.status) {
                    "scheduled" -> DropdownMenuItem(text = { Text("Avbryt opptaket") }, onClick = { menu = false; act { repo.liveCancelRecording(r.id) } })
                    "recording" -> DropdownMenuItem(text = { Text("Stopp opptaket") }, onClick = { menu = false; act { repo.liveCancelRecording(r.id) } })
                    else -> DropdownMenuItem(text = { Text("Slett opptaket") }, onClick = { menu = false; act { repo.liveDeleteRecording(r.id) } })
                }
            }
        }
    }
}

@Composable
private fun RuleRow(rule: LiveRecordingRule, act: (suspend () -> LiveRecordingsOverview) -> Unit) {
    var menu by remember { mutableStateOf(false) }
    val repo = Skjold.graph.repo
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .clickable { menu = true }
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        LiveChannelLogo(rule.channelName ?: "", rule.logoUrl, rule.logoBackground, null, height = 30.dp)
        Column(Modifier.weight(1f)) {
            Text(rule.title, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(rule.channelName, rule.summary).joinToString(" · "), color = Color.White.copy(alpha = 0.55f), fontSize = 12.sp, maxLines = 2)
        }
        Box {
            Icon(Icons.Rounded.Layers, null, tint = Color.White.copy(alpha = 0.5f))
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(
                    text = { Text("Stopp serien (planlagte fjernes)") },
                    onClick = { menu = false; act { repo.liveDeleteRule(rule.id) } },
                )
            }
        }
    }
    Box(Modifier.height(0.dp))
}
