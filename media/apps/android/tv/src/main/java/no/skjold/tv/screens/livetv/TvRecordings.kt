package no.skjold.tv.screens.livetv

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.Layers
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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Text
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.LiveProgram
import no.skjold.core.model.LiveRecording
import no.skjold.core.model.LiveRecordingsOverview
import no.skjold.core.util.formatBytes
import no.skjold.player.LiveChannelLogo
import no.skjold.tv.TvNavigator
import no.skjold.tv.screens.CenterText
import no.skjold.tv.screens.TvError
import no.skjold.tv.screens.TvPageHeader
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvGlassChip
import no.skjold.tv.ui.TvMenuOption
import no.skjold.tv.ui.TvMenuOverlay
import no.skjold.tv.ui.TvPillButton
import no.skjold.tv.ui.TvPillGroup
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.tvMono
import no.skjold.tv.ui.tvSora

// Opptak på Android TV, som web (web/src/pages/Recordings.tsx) og Apple TV: «Ta opp dette programmet» / «Ta opp serien»
// i programdetaljene og spilleren, og siden «Opptak» med Planlagt / Tar opp nå / Ferdige og seriene. OK på et opptak
// åpner valgene (spill av, avbryt, slett).

private val keepCounts = listOf(0, 3, 5, 10, 20)
private val keepDaysOptions = listOf(0, 7, 14, 30, 90)

@Composable
internal fun TvRecordActions(program: LiveProgram, onChanged: (LiveProgram) -> Unit) {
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
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(TvLiveRed))
            Text("  " + if (mark == "series") "Serien tas opp" else "Programmet tas opp", style = tvSora(13.sp), color = Color.White)
        }
        return
    }

    fun record(asSeries: Boolean) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                Skjold.graph.repo.liveRecord(program.id, asSeries, newOnly, keepCount.takeIf { it > 0 }, keepDays.takeIf { it > 0 })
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

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TvGlassChip("Ta opp dette programmet", { record(false) }, icon = Icons.Rounded.FiberManualRecord)
            TvGlassChip(if (series) "Skjul serievalg" else "Ta opp serien", { series = !series }, icon = Icons.Rounded.Layers)
        }
        if (series) {
            Text("Alle sendinger av «${program.title}» på denne kanalen.", style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = Color.White.copy(alpha = 0.7f))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                TvPillButton(if (newOnly) "✓ Bare nye episoder" else "Også reprise", newOnly, { newOnly = !newOnly }, fontSize = 10.5.sp)
                TvPillButton(if (keepCount == 0) "Behold alle" else "Behold de siste $keepCount", false, {
                    keepCount = keepCounts[(keepCounts.indexOf(keepCount) + 1) % keepCounts.size]
                }, fontSize = 10.5.sp)
                TvPillButton(if (keepDays == 0) "Slett aldri" else "Slett etter $keepDays dager", false, {
                    keepDays = keepDaysOptions[(keepDaysOptions.indexOf(keepDays) + 1) % keepDaysOptions.size]
                }, fontSize = 10.5.sp)
            }
            TvPillButton(if (busy) "Lagrer …" else "Ta opp serien", true, { record(true) }, fontSize = 11.sp)
        }
        error?.let { Text("ⓘ $it", style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = TvColors.errorRed) }
    }
}

@Composable
fun TvRecordings(navigator: TvNavigator) {
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<LiveRecordingsOverview?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var tab by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }
    var menu by remember { mutableStateOf<Pair<String, List<TvMenuOption>>?>(null) }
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
    val repo = Skjold.graph.repo
    fun options(r: LiveRecording): List<TvMenuOption> = buildList {
        val itemId = r.itemId
        if (r.status == "done" && itemId != null) {
            add(TvMenuOption("Spill av", { navigator.play(itemId) }))
            add(TvMenuOption("Vis i biblioteket", { navigator.detail(itemId) }))
        }
        when (r.status) {
            "scheduled" -> add(TvMenuOption("Avbryt opptaket", { act { repo.liveCancelRecording(r.id) } }))
            "recording" -> add(TvMenuOption("Stopp opptaket", { act { repo.liveCancelRecording(r.id) } }))
            else -> add(TvMenuOption("Slett opptaket", { act { repo.liveDeleteRecording(r.id) } }))
        }
        add(TvMenuOption("Lukk", {}))
    }

    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        val d = data
        Column(Modifier.fillMaxSize()) {
            TvPageHeader("Opptak") {
                if (d != null) {
                    val counts = listOf(
                        d.recordings.count { it.status == "scheduled" },
                        d.recordings.count { it.status == "recording" },
                        d.recordings.count { it.status in setOf("done", "failed", "cancelled") },
                    )
                    TvPillGroup {
                        listOf("Planlagt", "Tar opp nå", "Ferdige").forEachIndexed { i, label ->
                            TvPillButton(if (counts[i] > 0) "$label  ${counts[i]}" else label, tab == i, { tab = i })
                        }
                    }
                }
            }
            when {
                session().user?.isKid == true -> CenterText("Barneprofiler kan ikke ta opp.")
                d == null && error != null -> TvError(error ?: "") { reload++ }
                d == null -> CenterText("Laster …")
                else -> {
                    val shown = when (tab) {
                        0 -> d.recordings.filter { it.status == "scheduled" }.sortedBy { it.startMillis }
                        1 -> d.recordings.filter { it.status == "recording" }
                        else -> d.recordings.filter { it.status in setOf("done", "failed", "cancelled") }.sortedByDescending { it.startMillis }
                    }
                    LazyColumn(
                        contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 6.dp, bottom = 40.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        d.status.disk?.takeIf { it.total > 0 }?.let { disk ->
                            item("disk") {
                                Text("${formatBytes(disk.free.toLong())} ledig av ${formatBytes(disk.total.toLong())}", style = tvMono(10.sp), color = Color.White.copy(alpha = 0.55f), modifier = Modifier.padding(bottom = 4.dp))
                            }
                        }
                        if (shown.isEmpty()) {
                            item("empty") {
                                CenterText(
                                    when (tab) {
                                        0 -> "Ingen planlagte opptak. Velg «Ta opp» i TV-guiden eller i spilleren."
                                        1 -> "Ingenting tas opp akkurat nå."
                                        else -> "Ingen ferdige opptak ennå."
                                    },
                                )
                            }
                        }
                        items(shown, key = { it.id }) { r ->
                            TvFocusSurface(
                                onClick = { menu = r.title to options(r) },
                                modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp),
                                shape = RoundedCornerShape(12.dp),
                                focusedScale = 1.02f,
                                glass = true,
                                glassTint = Color.White.copy(alpha = 0.03f),
                            ) { _ ->
                                val color = LocalContentColor.current
                                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                                    LiveChannelLogo(r.channelName, r.logoUrl, r.logoBackground, r.color, height = 28.dp)
                                    Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                                        Text(r.title, style = tvSora(13.sp), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            listOfNotNull(r.episodeTitle?.takeIf { it.isNotBlank() }, "${r.channelName} · ${r.whenText}").joinToString(" · "),
                                            style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp),
                                            color = color.copy(alpha = 0.6f),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (r.status == "failed") r.error?.let { Text(it, style = TextStyle(fontFamily = TvSora, fontSize = 10.sp), color = TvLiveRed, maxLines = 1) }
                                    }
                                    if (r.status == "recording") Box(Modifier.size(7.dp).clip(CircleShape).background(TvLiveRed))
                                    Text("  " + r.statusText, style = tvMono(10.sp), color = color.copy(alpha = 0.8f))
                                    r.size?.takeIf { it > 0 }?.let { Text("  " + formatBytes(it.toLong()), style = tvMono(10.sp), color = color.copy(alpha = 0.55f)) }
                                }
                            }
                        }
                        if (d.rules.isNotEmpty()) {
                            item("rules") { Text("Serier som tas opp", style = tvSora(15.sp), color = Color.White, modifier = Modifier.padding(top = 14.dp, bottom = 2.dp)) }
                            items(d.rules, key = { "rule-" + it.id }) { rule ->
                                TvFocusSurface(
                                    onClick = {
                                        menu = rule.title to listOf(
                                            TvMenuOption("Stopp serien", { act { repo.liveDeleteRule(rule.id) } }, supporting = "Planlagte fjernes, ferdige blir liggende"),
                                            TvMenuOption("Lukk", {}),
                                        )
                                    },
                                    modifier = Modifier.fillMaxWidth().heightIn(min = 42.dp),
                                    shape = RoundedCornerShape(12.dp),
                                    focusedScale = 1.02f,
                                    glass = true,
                                    glassTint = Color.White.copy(alpha = 0.03f),
                                ) { _ ->
                                    val color = LocalContentColor.current
                                    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                                        LiveChannelLogo(rule.channelName ?: "", rule.logoUrl, rule.logoBackground, null, height = 26.dp)
                                        Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                                            Text(rule.title, style = tvSora(13.sp), color = color, maxLines = 1)
                                            Text(listOfNotNull(rule.channelName, rule.summary).joinToString(" · "), style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp), color = color.copy(alpha = 0.6f), maxLines = 1)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        TvMenuOverlay(menu?.second, onDismiss = { menu = null }, title = menu?.first)
    }
}

@Composable
private fun session() = Skjold.graph.session.state.collectAsStateWithLifecycle().value
