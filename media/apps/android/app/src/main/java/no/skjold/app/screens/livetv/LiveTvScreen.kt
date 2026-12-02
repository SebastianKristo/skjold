package no.skjold.app.screens.livetv

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.LiveTv
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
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
import no.skjold.app.ui.components.GlassIconButton
import no.skjold.app.ui.components.LargeTitle
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.ProgressLine
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.LiveChannel
import no.skjold.core.model.LiveGuide
import no.skjold.core.model.LiveProgram
import no.skjold.core.model.LiveTime
import no.skjold.player.LiveChannelLogo

// Direkte-TV på telefon og nettbrett – en kopi av nettversjonen (web/src/pages/LiveTvPage.tsx):
// «Nå» (kanalkort med logo, programmet som går nå med fremdrift og neste program), «TV-guide» (kanalene som rader,
// tiden bortover, «nå»-strek, dagvelger og programdetaljer) og «Opptak» (ikke for barneprofiler).
// Åpnes fra profilmenyen (bunnlinjen har fem faner allerede).

/** Rødt for «tas opp» og «DIREKTE». */
internal val LiveRed = Color(0xFFF2453B)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveTvScreen(navigator: Navigator, initialTab: Int = 0) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val tabs = buildList {
        add("Nå")
        add("TV-guide")
        if (session.user?.isKid != true) add("Opptak")
    }
    var tab by rememberSaveable { mutableIntStateOf(initialTab.coerceIn(0, 2)) }
    var selected by remember { mutableStateOf<Pair<LiveProgram, LiveChannel?>?>(null) }

    Column(Modifier.fillMaxSize().background(Skj.colors.background)) {
        LargeTitle("Direkte-TV") {
            GlassIconButton(Icons.AutoMirrored.Rounded.ArrowBack, "Tilbake", onClick = { navigator.back() })
        }
        Row(
            Modifier.fillMaxWidth().padding(horizontal = Skj.gutter, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            tabs.forEachIndexed { i, label -> ChoiceChip(label, tab == i, { tab = i }) }
        }
        Spacer(Modifier.height(8.dp))
        when (tab.coerceAtMost(tabs.lastIndex)) {
            0 -> LiveNowList(
                onPlay = { navigator.liveTvPlay(it.id) },
                onProgram = { p, c -> selected = p to c },
            )
            1 -> LiveGuideGrid(onProgram = { p, c -> selected = p to c })
            else -> LiveRecordingsList(navigator)
        }
    }

    selected?.let { (program, channel) ->
        ModalBottomSheet(
            onDismissRequest = { selected = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Color(0xFF1C1C20),
        ) {
            LiveProgramDetails(program, channel, onPlay = {
                selected = null
                navigator.liveTvPlay(channel?.id ?: program.channelId)
            })
        }
    }
}

@Composable
private fun rememberNow(periodMs: Long = 15_000): Long {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (isActive) {
            delay(periodMs)
            now = System.currentTimeMillis()
        }
    }
    return now
}

// ---------------------------------------------------------------- Nå

@Composable
private fun LiveNowList(onPlay: (LiveChannel) -> Unit, onProgram: (LiveProgram, LiveChannel) -> Unit) {
    var channels by remember { mutableStateOf<List<LiveChannel>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload) {
        // Nytt program begynner: hent nå/neste på nytt hvert minutt
        while (isActive) {
            try {
                channels = Skjold.graph.repo.liveChannels()
                error = null
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                error = e.userMessage()
            }
            delay(60_000)
        }
    }
    val now = rememberNow()
    val list = channels
    when {
        list == null && error != null -> ErrorBox(error ?: "", onRetry = { reload++ })
        list == null -> LoadingBox()
        list.isEmpty() -> LiveNoChannels()
        else -> LazyVerticalGrid(
            columns = GridCells.Adaptive(300.dp),
            contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            items(list, key = { it.id }) { channel -> LiveNowTile(channel, now, onPlay, onProgram) }
        }
    }
}

@Composable
internal fun LiveNoChannels() {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    EmptyState(
        "Ingen kanaler ennå",
        if (session.isAdmin) "Velg lovlige gratiskanaler eller legg til en egen kilde under Administrer server › Direkte-TV i nettleseren."
        else "Administratoren av serveren har ikke lagt til TV-kanaler.",
        Icons.Rounded.LiveTv,
    )
}

@Composable
private fun LiveNowTile(channel: LiveChannel, now: Long, onPlay: (LiveChannel) -> Unit, onProgram: (LiveProgram, LiveChannel) -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Color.White.copy(alpha = 0.06f))
            .border(1.dp, Color.White.copy(alpha = 0.08f), shape),
    ) {
        Column(
            Modifier.fillMaxWidth().clickable { onPlay(channel) }.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LiveChannelLogo(channel, height = 36.dp)
                channel.number?.let { Text("$it", color = Color.White.copy(alpha = 0.5f), fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                Text(channel.name, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                channel.geoLabel?.let { LivePill(it) }
                if (channel.now?.recording != null) LiveRecDot()
                Spacer(Modifier.weight(1f))
                Box(Modifier.size(32.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.PlayArrow, contentDescription = "Se ${channel.name}", tint = Color.White, modifier = Modifier.size(18.dp))
                }
            }
            Text(channel.now?.title ?: "Ingen programinformasjon", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            channel.now?.let { current ->
                Text(listOfNotNull(current.span, current.episodeTitle).joinToString(" · "), color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                ProgressLine(current.progress(now), Modifier.fillMaxWidth(), track = Color.White.copy(alpha = 0.16f))
            }
        }
        channel.next?.let { next ->
            Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.08f)))
            Row(
                Modifier.fillMaxWidth().clickable { onProgram(next, channel) }.padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("Neste ${LiveTime.clock(next.startMillis)}", color = Color.White.copy(alpha = 0.5f), fontSize = 13.sp)
                Text(next.title, color = Color.White, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = Color.White.copy(alpha = 0.4f), modifier = Modifier.size(18.dp))
            }
        }
    }
}

@Composable
internal fun LivePill(text: String) {
    Box(Modifier.clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 2.dp)) {
        Text(text, color = Color.White.copy(alpha = 0.85f), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
internal fun LiveRecDot(size: androidx.compose.ui.unit.Dp = 8.dp) {
    Box(Modifier.size(size).clip(CircleShape).background(LiveRed))
}

/** «DIREKTE» (grått når man ser etter sendingen) og «NÅ». */
@Composable
internal fun LiveBadge(text: String = "DIREKTE", behind: Boolean = false) {
    Row(
        Modifier.clip(CircleShape).background(if (behind) Color.White.copy(alpha = 0.22f) else LiveRed).padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(6.dp).clip(CircleShape).background(Color.White))
        Text(text, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.6.sp)
    }
}

// ---------------------------------------------------------------- TV-guide

private const val GUIDE_HOURS = 27

/** Kanalene som rader (fast til venstre), tiden bortover i halvtimer (fast øverst), «nå»-strek og dagvelger. */
@Composable
private fun LiveGuideGrid(onProgram: (LiveProgram, LiveChannel) -> Unit) {
    var day by rememberSaveable { mutableIntStateOf(0) }
    var guide by remember { mutableStateOf<LiveGuide?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var jump by remember { mutableIntStateOf(0) }
    val dayStart = LiveTime.dayStart(day)
    val dayEnd = dayStart + GUIDE_HOURS * 3_600_000L
    LaunchedEffect(day) {
        guide = null
        try {
            guide = Skjold.graph.repo.liveGuide(dayStart, dayEnd)
            error = null
            jump++
        } catch (e: Throwable) {
            if (e is CancellationException) throw e
            error = e.userMessage()
        }
    }
    val now = rememberNow(30_000)
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    val pxPerMin = if (wide) 4f else 3f
    val rowH = if (wide) 64.dp else 58.dp
    val sideW = if (wide) 176.dp else 86.dp
    val headerH = 32.dp
    val laneW = (GUIDE_HOURS * 60 * pxPerMin).dp
    fun x(t: Long) = ((t - dayStart) / 60_000f * pxPerMin).dp

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().padding(bottom = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier.weight(1f).horizontalScroll(rememberScrollState()).padding(horizontal = Skj.gutter),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (i in 0 until 7) ChoiceChip(LiveTime.dayLabel(i, LiveTime.dayStart(i)), day == i, { day = i })
            }
            ChoiceChip("Nå", false, { if (day != 0) day = 0 else jump++ }, icon = Icons.Rounded.Schedule, modifier = Modifier.padding(end = Skj.gutter))
        }
        val g = guide
        when {
            g == null && error != null -> ErrorBox(error ?: "")
            g == null -> LoadingBox()
            g.channels.isEmpty() -> LiveNoChannels()
            else -> {
                val h = rememberScrollState()
                val v = rememberScrollState()
                val density = LocalDensity.current
                LaunchedEffect(jump) {
                    // I dag: en halvtime før nå; andre dager kl. 18
                    val target = if (day == 0) System.currentTimeMillis() else dayStart + 18 * 3_600_000L
                    val px = with(density) { (x(target) - (30 * pxPerMin).dp).coerceAtLeast(0.dp).roundToPx() }
                    if (jump > 1) h.animateScrollTo(px) else h.scrollTo(px)
                }
                val byChannel = remember(g) { g.programs.groupBy { it.channelId } }
                val nowX = if (now in dayStart until dayEnd) x(now) else null
                val surface = Color(0xFF161618)
                Box(Modifier.fillMaxSize()) {
                    // Rutenettet (ruller begge veier); kanalkolonnen og tidslinjen ligger over og følger med
                    Box(Modifier.fillMaxSize().verticalScroll(v).horizontalScroll(h)) {
                        Column(Modifier.padding(start = sideW, top = headerH)) {
                            g.channels.forEach { channel ->
                                Box(Modifier.width(laneW).height(rowH)) {
                                    (byChannel[channel.id] ?: emptyList()).filter { it.endMillis > dayStart && it.startMillis < dayEnd }.forEach { p ->
                                        val s = maxOf(p.startMillis, dayStart)
                                        val e = minOf(p.endMillis, dayEnd)
                                        LiveGuideCell(
                                            p, now,
                                            Modifier
                                                .offset(x = x(s) + 1.dp, y = 3.dp)
                                                .width((x(e) - x(s) - 2.dp).coerceAtLeast(4.dp))
                                                .height(rowH - 6.dp)
                                                .clickable { onProgram(p, channel) },
                                        )
                                    }
                                    Box(Modifier.align(Alignment.BottomStart).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.05f)))
                                }
                            }
                        }
                        if (nowX != null) {
                            Box(
                                Modifier
                                    .offset(x = sideW + nowX - 1.dp, y = headerH)
                                    .width(2.dp)
                                    .height(rowH * g.channels.size)
                                    .background(Brand.goldLight),
                            )
                        }
                    }
                    // Kanalkolonnen
                    Box(Modifier.width(sideW).fillMaxHeight().padding(top = headerH).clipToBounds()) {
                    Column(
                        Modifier
                            .wrapContentHeight(Alignment.Top, unbounded = true)
                            .offset { IntOffset(0, -v.value) },
                    ) {
                        g.channels.forEach { channel ->
                            Row(
                                Modifier.width(sideW).height(rowH).background(surface).padding(start = 4.dp, end = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(channel.number?.toString() ?: "", color = Color.White.copy(alpha = 0.45f), fontSize = 12.sp, modifier = Modifier.width(22.dp))
                                LiveChannelLogo(channel, height = 28.dp)
                                if (wide) Text(channel.name, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    }
                    // Tidslinjen
                    Box(Modifier.fillMaxWidth().height(headerH).background(surface).clipToBounds()) {
                        Box(
                            Modifier
                                .wrapContentWidth(Alignment.Start, unbounded = true)
                                .width(sideW + laneW)
                                .height(headerH)
                                .offset { IntOffset(-h.value, 0) },
                        ) {
                            for (i in 0 until GUIDE_HOURS * 2) {
                                val t = dayStart + i * 1_800_000L
                                val hour = i % 2 == 0
                                Text(
                                    LiveTime.clock(t),
                                    color = Color.White.copy(alpha = if (hour) 0.75f else 0.45f),
                                    fontSize = 12.sp,
                                    fontWeight = if (hour) FontWeight.SemiBold else FontWeight.Normal,
                                    modifier = Modifier.offset(x = sideW + x(t) + 6.dp).align(Alignment.CenterStart),
                                )
                            }
                            if (nowX != null) {
                                Text(
                                    LiveTime.clock(now),
                                    color = Color.Black,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier
                                        .offset(x = sideW + nowX - 20.dp)
                                        .align(Alignment.CenterStart)
                                        .clip(CircleShape)
                                        .background(Brand.goldLight)
                                        .padding(horizontal = 6.dp, vertical = 2.dp),
                                )
                            }
                        }
                        Box(Modifier.width(sideW).height(headerH).background(surface), contentAlignment = Alignment.Center) {
                            Text(LiveTime.dayLabel(day, dayStart), color = Color.White.copy(alpha = 0.6f), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LiveGuideCell(p: LiveProgram, now: Long, modifier: Modifier) {
    val airing = p.isAiring(now)
    val shape = RoundedCornerShape(8.dp)
    Column(
        modifier
            .alpha(if (p.hasEnded(now)) 0.5f else 1f)
            .clip(shape)
            .background(Color.White.copy(alpha = if (airing) 0.15f else if (p.placeholder) 0.03f else 0.07f))
            .then(if (p.recording != null) Modifier.border(1.dp, LiveRed.copy(alpha = 0.6f), shape) else Modifier)
            .padding(horizontal = 8.dp, vertical = 6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            if (p.recording != null) LiveRecDot(7.dp)
            Text(p.title, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(p.span, color = Color.White.copy(alpha = 0.6f), fontSize = 11.sp, maxLines = 1)
        Spacer(Modifier.weight(1f))
        if (airing) ProgressLine(p.progress(now), Modifier.fillMaxWidth(), height = 2.dp, track = Color.White.copy(alpha = 0.16f))
    }
}

// ---------------------------------------------------------------- programdetaljer

/** Programdetaljene: kanal, tid, «NÅ», beskrivelse, merker, «Ta opp» og «Se nå» når programmet går. */
@Composable
internal fun LiveProgramDetails(program: LiveProgram, channel: LiveChannel?, onPlay: () -> Unit) {
    var p by remember(program.id) { mutableStateOf(program) }
    LaunchedEffect(program.id) {
        // Detaljene (beskrivelsen kan mangle i listene)
        if (!program.placeholder) {
            runCatching { Skjold.graph.repo.liveProgram(program.id) }.getOrNull()?.let { full ->
                p = if (full.recording == null) full.copy(recording = p.recording) else full
            }
        }
    }
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 22.dp).padding(bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (channel != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LiveChannelLogo(channel, height = 28.dp)
                Text(channel.numberedName, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                channel.geoLabel?.let { LivePill(it) }
            }
        }
        Text(p.title, style = MaterialTheme.typography.headlineSmall, color = Color.White)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("${LiveTime.long(p.startMillis)} · ${p.span}", color = Color.White.copy(alpha = 0.7f), fontSize = 14.sp)
            if (p.isAiring()) LiveBadge("NÅ")
        }
        if (p.isAiring()) ProgressLine(p.progress(), Modifier.fillMaxWidth(), track = Color.White.copy(alpha = 0.16f))
        p.episodeTitle?.takeIf { it.isNotBlank() }?.let { Text(it, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold) }
        p.overview?.takeIf { it.isNotBlank() }?.let { Text(it, color = Color.White.copy(alpha = 0.8f), fontSize = 15.sp) }
        if (p.tags.isNotEmpty()) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                p.tags.forEach { LivePill(it) }
            }
        }
        LiveRecordActions(p, onChanged = { p = it })
        if (p.isAiring()) {
            no.skjold.app.ui.components.AccentButton("Se nå", onPlay, icon = Icons.Rounded.PlayArrow, modifier = Modifier.fillMaxWidth())
        }
    }
}
