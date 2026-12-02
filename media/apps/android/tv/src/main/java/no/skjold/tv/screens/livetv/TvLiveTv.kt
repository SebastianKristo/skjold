package no.skjold.tv.screens.livetv

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Text
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.LiveChannel
import no.skjold.core.model.LiveGuide
import no.skjold.core.model.LiveProgram
import no.skjold.core.model.LiveTime
import no.skjold.player.LiveChannelLogo
import no.skjold.tv.TvNavigator
import no.skjold.tv.screens.CenterText
import no.skjold.tv.screens.TvError
import no.skjold.tv.screens.TvPageHeader
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.TvCircleButton
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvPillButton
import no.skjold.tv.ui.TvPillGroup
import no.skjold.tv.ui.TvPlayCapsule
import no.skjold.tv.ui.TvProgress
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.tvGlassPanel
import no.skjold.tv.ui.tvMono
import no.skjold.tv.ui.tvSora

// Direkte-TV på Android TV, som på Apple TV (TVLiveTV.swift) og web (web/src/pages/LiveTvPage.tsx):
// «Nå» (kanalkort: logo, programmet som går nå med fremdrift, neste program; OK = se kanalen, hold inne = om
// programmet) og «TV-guide» (kanalene som rader og et vindu på 2½ time bortover med «nå»-strek; høyre fra siste
// program eller venstre fra første flytter vinduet en halvtime; OK på et program åpner detaljene, OK på kanalen
// starter den). «Opptak» har egen rad i sidemenyen (TvRecordings.kt).

internal val TvLiveRed = Color(0xFFF2453B)

@Composable
internal fun rememberTvNow(periodMs: Long = 15_000): Long {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (isActive) {
            delay(periodMs)
            now = System.currentTimeMillis()
        }
    }
    return now
}

@Composable
fun TvLiveTv(navigator: TvNavigator) {
    var mode by rememberSaveable { mutableIntStateOf(0) }
    var selected by remember { mutableStateOf<Pair<LiveProgram, LiveChannel?>?>(null) }
    val firstFocus = remember { FocusRequester() }
    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        Column(Modifier.fillMaxSize()) {
            TvPageHeader("Direkte-TV") {
                TvPillGroup {
                    TvPillButton("Nå", mode == 0, { mode = 0 }, Modifier.focusRequester(firstFocus))
                    TvPillButton("TV-guide", mode == 1, { mode = 1 })
                }
            }
            if (mode == 0) {
                TvLiveNow(onPlay = { navigator.liveTvPlay(it.id) }, onProgram = { p, c -> selected = p to c })
            } else {
                TvLiveGuide(onPlay = { navigator.liveTvPlay(it.id) }, onProgram = { p, c -> selected = p to c })
            }
        }
        selected?.let { (program, channel) ->
            TvLiveProgramPanel(program, channel, onPlay = {
                selected = null
                navigator.liveTvPlay(channel?.id ?: program.channelId)
            }, onClose = { selected = null })
        }
    }
}

// ---------------------------------------------------------------- Nå

@Composable
private fun TvLiveNow(onPlay: (LiveChannel) -> Unit, onProgram: (LiveProgram, LiveChannel) -> Unit) {
    var channels by remember { mutableStateOf<List<LiveChannel>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload) {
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
    val now = rememberTvNow()
    val list = channels
    when {
        list == null && error != null -> TvError(error ?: "") { reload++ }
        list == null -> CenterText("Laster …")
        list.isEmpty() -> CenterText("Ingen kanaler ennå. Administratoren legger dem til i nettleseren.")
        else -> LazyVerticalGrid(
            columns = GridCells.Fixed(3),
            contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 12.dp, bottom = 40.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
        ) {
            items(list, key = { it.id }) { channel ->
                TvLiveCard(channel, now, onClick = { onPlay(channel) }, onLongClick = { channel.now?.let { onProgram(it, channel) } })
            }
        }
    }
}

@Composable
private fun TvLiveCard(channel: LiveChannel, now: Long, onClick: () -> Unit, onLongClick: () -> Unit) {
    TvFocusSurface(
        onClick = onClick,
        onLongClick = onLongClick,
        modifier = Modifier.fillMaxWidth().height(126.dp),
        shape = RoundedCornerShape(16.dp),
        focusedScale = 1.05f,
        glass = true,
        glassTint = Color.White.copy(alpha = 0.04f),
    ) { focused ->
        val color = LocalContentColor.current
        Column(Modifier.fillMaxSize().padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                LiveChannelLogo(channel, height = 29.dp)
                channel.number?.let { Text("$it", style = tvMono(11.sp), color = color.copy(alpha = 0.55f)) }
                Text(channel.name, style = tvSora(13.sp), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                if (channel.now?.recording != null) Box(Modifier.size(7.dp).clip(CircleShape).background(TvLiveRed))
            }
            Text(channel.now?.title ?: "Ingen programinformasjon", style = tvSora(15.sp), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
            channel.now?.let { current ->
                Text(listOfNotNull(current.span, current.episodeTitle).joinToString(" · "), style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = color.copy(alpha = 0.6f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                TvProgress(current.progress(now), Modifier.fillMaxWidth(), height = 3.dp)
            }
            Spacer(Modifier.weight(1f))
            channel.next?.let { Text("Neste ${LiveTime.clock(it.startMillis)}: ${it.title}", style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = color.copy(alpha = if (focused) 0.6f else 0.5f), maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
    }
}

// ---------------------------------------------------------------- TV-guide

private const val WINDOW_MIN = 150
private const val GUIDE_HOURS = 27
private val SideW = 150.dp
private val LaneW = 686.dp
private val RowH = 48.dp

private fun initialWindow(day: Int): Long {
    val start = LiveTime.dayStart(day)
    if (day != 0) return start + 18 * 3_600_000L
    val half = 1_800_000L
    return start + maxOf(0L, ((System.currentTimeMillis() - half - start) / half) * half)
}

@Composable
private fun TvLiveGuide(onPlay: (LiveChannel) -> Unit, onProgram: (LiveProgram, LiveChannel) -> Unit) {
    var day by rememberSaveable { mutableIntStateOf(0) }
    var guide by remember { mutableStateOf<LiveGuide?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var windowStart by remember { mutableLongStateOf(initialWindow(0)) }
    var pendingFocus by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    val dayStart = LiveTime.dayStart(day)
    LaunchedEffect(day, reload) {
        guide = null
        windowStart = initialWindow(day)
        try {
            guide = Skjold.graph.repo.liveGuide(dayStart, dayStart + GUIDE_HOURS * 3_600_000L)
            error = null
        } catch (e: Throwable) {
            if (e is CancellationException) throw e
            error = e.userMessage()
        }
    }
    val now = rememberTvNow(30_000)
    val windowEnd = windowStart + WINDOW_MIN * 60_000L
    val pxPerMin = LaneW.value / WINDOW_MIN
    fun x(t: Long): Dp = ((t - windowStart) / 60_000f * pxPerMin).dp
    fun shift(minutes: Int) {
        val upper = dayStart + GUIDE_HOURS * 3_600_000L - WINDOW_MIN * 60_000L
        windowStart = (windowStart + minutes * 60_000L).coerceIn(dayStart, upper)
    }
    fun visible(list: List<LiveProgram>) = list.filter { it.endMillis > windowStart && it.startMillis < windowEnd }.sortedBy { it.startMillis }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(start = TvChrome.rail, end = TvChrome.trailing, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            for (i in 0 until 7) TvPillButton(LiveTime.dayLabel(i, LiveTime.dayStart(i)), day == i, { day = i }, fontSize = 10.5.sp)
            Spacer(Modifier.weight(1f))
            TvCircleButton(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Tidligere", { shift(-30) }, size = 30.dp)
            TvPillButton("Nå", false, { if (day != 0) day = 0 else windowStart = initialWindow(0) }, fontSize = 10.5.sp, icon = Icons.Rounded.Schedule)
            TvCircleButton(Icons.AutoMirrored.Rounded.KeyboardArrowRight, "Senere", { shift(30) }, size = 30.dp)
        }
        // Tidslinjen
        Box(Modifier.fillMaxWidth().height(20.dp).padding(start = TvChrome.rail)) {
            Text(LiveTime.long(windowStart), style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold), color = Color.White.copy(alpha = 0.55f), modifier = Modifier.width(SideW))
            for (i in 0 until WINDOW_MIN / 30) {
                val t = windowStart + i * 1_800_000L
                Text(LiveTime.clock(t), style = tvMono(11.sp), color = Color.White.copy(alpha = 0.7f), modifier = Modifier.offset(x = SideW + 6.dp + x(t) + 4.dp))
            }
            if (now in windowStart until windowEnd) {
                Text(
                    LiveTime.clock(now),
                    style = tvMono(10.sp),
                    color = Color.Black,
                    modifier = Modifier.offset(x = SideW + 6.dp + x(now) - 15.dp).clip(CircleShape).background(TvColors.accentLight).padding(horizontal = 5.dp, vertical = 1.dp),
                )
            }
        }
        val g = guide
        when {
            g == null && error != null -> TvError(error ?: "") { reload++ }
            g == null -> CenterText("Laster …")
            g.channels.isEmpty() -> CenterText("Ingen kanaler ennå.")
            else -> {
                val byChannel = remember(g) { g.programs.groupBy { it.channelId } }
                Box(Modifier.fillMaxSize()) {
                    LazyColumn(
                        contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 6.dp, bottom = 40.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        items(g.channels, key = { it.id }) { channel ->
                            val shown = visible(byChannel[channel.id] ?: emptyList())
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                TvFocusSurface(
                                    onClick = { onPlay(channel) },
                                    modifier = Modifier.width(SideW).height(RowH),
                                    shape = RoundedCornerShape(10.dp),
                                    focusedScale = 1.03f,
                                ) { _ ->
                                    Row(Modifier.fillMaxSize().padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(channel.number?.toString() ?: "", style = tvMono(10.sp), color = LocalContentColor.current.copy(alpha = 0.5f), modifier = Modifier.width(18.dp))
                                        LiveChannelLogo(channel, height = 25.dp)
                                        Text(channel.name, style = tvSora(11.sp), color = LocalContentColor.current, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                                Box(Modifier.width(LaneW).height(RowH).clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.03f))) {
                                    if (shown.isEmpty()) {
                                        Text("Ingen programinformasjon", style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = Color.White.copy(alpha = 0.4f), modifier = Modifier.align(Alignment.CenterStart).padding(start = 10.dp))
                                    }
                                    shown.forEachIndexed { index, p ->
                                        val s = maxOf(p.startMillis, windowStart)
                                        val e = minOf(p.endMillis, windowEnd)
                                        TvGuideCell(
                                            program = p,
                                            now = now,
                                            requestFocus = pendingFocus == p.id,
                                            onFocused = { if (pendingFocus == p.id) pendingFocus = null },
                                            onClick = { onProgram(p, channel) },
                                            modifier = Modifier
                                                .offset(x = x(s) + 1.5.dp)
                                                .width((x(e) - x(s) - 3.dp).coerceAtLeast(12.dp))
                                                .fillMaxHeight()
                                                .onPreviewKeyEvent { ev ->
                                                    if (ev.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                                                    when {
                                                        ev.key == Key.DirectionRight && index == shown.lastIndex && windowEnd < dayStart + GUIDE_HOURS * 3_600_000L -> {
                                                            shift(30)
                                                            pendingFocus = visible(byChannel[channel.id] ?: emptyList()).lastOrNull()?.id
                                                            true
                                                        }
                                                        ev.key == Key.DirectionLeft && index == 0 && windowStart > dayStart -> {
                                                            shift(-30)
                                                            pendingFocus = visible(byChannel[channel.id] ?: emptyList()).firstOrNull()?.id
                                                            true
                                                        }
                                                        else -> false
                                                    }
                                                },
                                        )
                                    }
                                }
                            }
                        }
                    }
                    // «Nå»-streken
                    if (now in windowStart until windowEnd) {
                        Box(
                            Modifier
                                .padding(start = TvChrome.rail)
                                .offset(x = SideW + 6.dp + x(now) - 1.dp)
                                .width(2.dp)
                                .fillMaxHeight()
                                .background(TvColors.accentLight),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TvGuideCell(
    program: LiveProgram,
    now: Long,
    requestFocus: Boolean,
    onFocused: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val requester = remember { FocusRequester() }
    LaunchedEffect(requestFocus) {
        if (requestFocus) {
            delay(30)
            runCatching { requester.requestFocus() }
        }
    }
    val airing = program.isAiring(now)
    TvFocusSurface(
        onClick = onClick,
        modifier = modifier.focusRequester(requester).alpha(if (program.hasEnded(now)) 0.55f else 1f),
        shape = RoundedCornerShape(9.dp),
        focusedScale = 1.04f,
        fill = Color.White.copy(alpha = if (airing) 0.16f else 0.07f),
        onFocus = { if (it) onFocused() },
    ) { _ ->
        val color = LocalContentColor.current
        Column(
            Modifier
                .fillMaxSize()
                .then(if (program.recording != null) Modifier.border(1.dp, TvLiveRed.copy(alpha = 0.7f), RoundedCornerShape(9.dp)) else Modifier)
                .padding(horizontal = 7.dp, vertical = 5.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (program.recording != null) Box(Modifier.size(6.dp).clip(CircleShape).background(TvLiveRed))
                Text(program.title, style = tvSora(12.sp), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Text(program.span, style = tvMono(9.5.sp), color = color.copy(alpha = 0.6f), maxLines = 1)
            Spacer(Modifier.weight(1f))
            if (airing) TvProgress(program.progress(now), Modifier.fillMaxWidth(), height = 2.dp)
        }
    }
}

// ---------------------------------------------------------------- programdetaljer

/** Programdetaljene som et panel over siden: tid, beskrivelse, merker, «Se nå» og «Ta opp». */
@Composable
internal fun BoxScope.TvLiveProgramPanel(program: LiveProgram, channel: LiveChannel?, onPlay: () -> Unit, onClose: () -> Unit) {
    var p by remember(program.id) { mutableStateOf(program) }
    LaunchedEffect(program.id) {
        if (!program.placeholder) {
            runCatching { Skjold.graph.repo.liveProgram(program.id) }.getOrNull()?.let { full ->
                p = if (full.recording == null) full.copy(recording = p.recording) else full
            }
        }
    }
    androidx.activity.compose.BackHandler { onClose() }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        repeat(5) {
            delay(40)
            if (runCatching { first.requestFocus() }.isSuccess) return@LaunchedEffect
        }
    }
    Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = 0.55f)))
    Column(
        Modifier
            .align(Alignment.Center)
            .widthIn(max = 620.dp)
            .heightIn(max = 480.dp)
            .tvGlassPanel(RoundedCornerShape(22.dp))
            .padding(26.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        if (channel != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LiveChannelLogo(channel, height = 26.dp)
                Text(channel.numberedName, style = tvSora(13.sp), color = Color.White)
                channel.geoLabel?.let { Text(it, style = tvMono(10.sp), color = Color.White.copy(alpha = 0.7f)) }
            }
        }
        Text(p.title, style = tvSora(24.sp), color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("${LiveTime.long(p.startMillis)} · ${p.span}", style = TextStyle(fontFamily = TvSora, fontSize = 12.sp), color = Color.White.copy(alpha = 0.7f))
            if (p.isAiring()) TvLiveBadge("NÅ")
        }
        if (p.isAiring()) TvProgress(p.progress(), Modifier.fillMaxWidth(), height = 3.dp)
        p.episodeTitle?.takeIf { it.isNotBlank() }?.let { Text(it, style = tvSora(14.sp), color = Color.White) }
        p.overview?.takeIf { it.isNotBlank() }?.let { Text(it, style = TextStyle(fontFamily = TvSora, fontSize = 12.5.sp), color = Color.White.copy(alpha = 0.8f), maxLines = 5, overflow = TextOverflow.Ellipsis) }
        if (p.tags.isNotEmpty()) Text(p.tags.joinToString(" · "), style = tvMono(10.sp), color = Color.White.copy(alpha = 0.6f), maxLines = 1)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            if (p.isAiring()) TvPlayCapsule("Se nå", onPlay, Modifier.focusRequester(first))
            TvPillButton("Lukk", false, onClose, if (p.isAiring()) Modifier else Modifier.focusRequester(first))
        }
        TvRecordActions(p, onChanged = { p = it })
    }
}

/** «DIREKTE» (grått når man ser etter sendingen) og «NÅ». */
@Composable
internal fun TvLiveBadge(text: String = "DIREKTE", behind: Boolean = false) {
    Row(
        Modifier.clip(CircleShape).background(if (behind) Color.White.copy(alpha = 0.22f) else TvLiveRed).padding(horizontal = 7.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(Modifier.size(5.dp).clip(CircleShape).background(Color.White))
        Text(text, style = tvMono(10.sp), color = Color.White)
    }
}
