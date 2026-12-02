package no.skjold.tv.screens.livetv

import android.view.KeyEvent as AndroidKeyEvent
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.List
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.nativeKeyCode
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import no.skjold.core.Skjold
import no.skjold.core.model.LiveTime
import no.skjold.player.LiveChannelLogo
import no.skjold.player.LivePlayerViewModel
import no.skjold.player.PlayerSurface
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvCircleButton
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvPillButton
import no.skjold.tv.ui.TvProgress
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.tvGlassPanel
import no.skjold.tv.ui.tvMono
import no.skjold.tv.ui.tvSora

// Direkte-TV-spilleren på Android TV, som web (web/src/player/LivePlayer.tsx) og Apple TV: opp/ned (og CH+/CH−) bytter
// kanal, OK viser kontrollene og infolinjen (kanallogo, programmet, tiden og neste), ⏯ pauser, «Til direkte» etter
// pause, «Ta opp» og «Nå på TV» (kanallisten). Tilbake lukker listen, så kontrollene, så spilleren.
// Direkte via Skjold først, Jellyfin som reserve (LivePlayerController).

@Composable
fun TvLivePlayerScreen(channelId: String, navigator: TvNavigator) {
    val vm: LivePlayerViewModel = viewModel(key = "tv-live-player")
    val controller = vm.controller
    LaunchedEffect(channelId) { controller.start(channelId, emptyList()) }
    val state by controller.state.collectAsStateWithLifecycle()
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    var controls by remember { mutableStateOf(true) }
    var poke by remember { mutableIntStateOf(0) }
    var guide by remember { mutableStateOf(false) }
    var record by remember { mutableStateOf(false) }
    val now = rememberTvNow()
    val rootFocus = remember { FocusRequester() }
    val playFocus = remember { FocusRequester() }

    val show = (controls || state.behind || state.error != null) && !guide && !record
    LaunchedEffect(poke) {
        controls = true
        delay(5_000)
        controls = false
    }
    LaunchedEffect(show) {
        delay(60)
        runCatching { if (show) playFocus.requestFocus() else if (!guide && !record) rootFocus.requestFocus() }
    }
    BackHandler {
        when {
            record -> record = false
            guide -> guide = false
            controls && !state.behind && state.error == null -> controls = false
            else -> navigator.back()
        }
    }
    val current = state.current

    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black)
            .onPreviewKeyEvent { ev ->
                if (ev.type != KeyEventType.KeyDown || guide || record) return@onPreviewKeyEvent false
                when (ev.key.nativeKeyCode) {
                    AndroidKeyEvent.KEYCODE_DPAD_UP, AndroidKeyEvent.KEYCODE_CHANNEL_UP -> {
                        controller.zap(1)
                        poke++
                        true
                    }
                    AndroidKeyEvent.KEYCODE_DPAD_DOWN, AndroidKeyEvent.KEYCODE_CHANNEL_DOWN -> {
                        controller.zap(-1)
                        poke++
                        true
                    }
                    AndroidKeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, AndroidKeyEvent.KEYCODE_MEDIA_PLAY, AndroidKeyEvent.KEYCODE_MEDIA_PAUSE -> {
                        controller.togglePlay()
                        poke++
                        true
                    }
                    AndroidKeyEvent.KEYCODE_DPAD_CENTER, AndroidKeyEvent.KEYCODE_ENTER, AndroidKeyEvent.KEYCODE_DPAD_LEFT, AndroidKeyEvent.KEYCODE_DPAD_RIGHT -> {
                        if (!show) {
                            poke++
                            true
                        } else {
                            poke++
                            false
                        }
                    }
                    else -> false
                }
            },
    ) {
        PlayerSurface(controller.player, Modifier.fillMaxSize())
        // Tar fjernkontrollen når kontrollene er skjult
        Box(Modifier.fillMaxSize().focusRequester(rootFocus).focusable())

        if (state.loading && state.error == null) {
            Text(
                state.channel?.let { "Åpner ${it.name} …" } ?: "Åpner kanalen …",
                style = tvSora(14.sp),
                color = Color.White.copy(alpha = 0.85f),
                modifier = Modifier.align(Alignment.Center),
            )
        }

        AnimatedVisibility(show, enter = fadeIn(), exit = fadeOut(), modifier = Modifier.fillMaxSize()) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.7f), 0.25f to Color.Transparent, 0.55f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.88f)))
                    .padding(horizontal = 48.dp, vertical = 28.dp),
            ) {
                Row(Modifier.align(Alignment.TopStart), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    state.channel?.let { channel ->
                        LiveChannelLogo(channel, height = 30.dp)
                        Text(channel.numberedName, style = tvSora(16.sp), color = Color.White)
                    }
                    TvLiveBadge(behind = state.behind)
                    state.channel?.geoLabel?.let { Text(it, style = tvMono(10.sp), color = Color.White.copy(alpha = 0.75f)) }
                }
                Column(Modifier.align(Alignment.BottomStart).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    TvProgress(current?.progress(now) ?: 0f, Modifier.fillMaxWidth(), height = 3.dp)
                    Row(verticalAlignment = Alignment.Bottom) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(current?.title ?: state.channel?.name ?: "", style = tvSora(22.sp), color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(
                                current?.let { listOfNotNull(it.span, it.episodeTitle).joinToString(" · ") } ?: "Ingen programinformasjon",
                                style = TextStyle(fontFamily = TvSora, fontSize = 13.sp), color = Color.White.copy(alpha = 0.75f), maxLines = 1,
                            )
                            state.next?.let { Text("Neste ${LiveTime.clock(it.startMillis)}: ${it.title}", style = TextStyle(fontFamily = TvSora, fontSize = 12.sp), color = Color.White.copy(alpha = 0.6f), maxLines = 1) }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            TvCircleButton(Icons.Rounded.KeyboardArrowDown, "Forrige kanal", { controller.zap(-1); poke++ })
                            TvCircleButton(
                                if (state.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                                if (state.playing) "Pause" else "Spill av",
                                { controller.togglePlay(); poke++ },
                                Modifier.focusRequester(playFocus),
                                size = 44.dp,
                            )
                            TvCircleButton(Icons.Rounded.KeyboardArrowUp, "Neste kanal", { controller.zap(1); poke++ })
                            if (state.behind) TvPillButton("Til direkte", false, { controller.goLive(); poke++ })
                            if (current != null && session.canRecordLiveTv && current.canRecord(session.user?.isKid == true)) {
                                TvCircleButton(Icons.Rounded.FiberManualRecord, if (current.recording != null) "Tas opp" else "Ta opp", { record = true }, active = current.recording != null)
                            }
                            TvCircleButton(Icons.AutoMirrored.Rounded.List, "Nå på TV", { guide = true })
                        }
                    }
                }
            }
        }

        if (guide) {
            TvNowOnTv(state.channels, state.channelId, now, onPick = { controller.open(it); guide = false; poke++ })
        }

        if (record && current != null) {
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.5f)))
            Column(
                Modifier.align(Alignment.Center).widthIn(max = 560.dp).tvGlassPanel(RoundedCornerShape(22.dp)).padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("TA OPP", style = tvMono(10.sp), color = TvColors.accentLight)
                Text(current.title, style = tvSora(20.sp), color = Color.White)
                Text(listOfNotNull(current.span, current.episodeTitle).joinToString(" · "), style = TextStyle(fontFamily = TvSora, fontSize = 12.sp), color = Color.White.copy(alpha = 0.7f))
                TvRecordActions(current, onChanged = { changed -> changed.recording?.let { controller.markRecording(changed.id, it) } })
            }
        }

        state.error?.let { message ->
            Column(
                Modifier.align(Alignment.Center).widthIn(max = 520.dp).tvGlassPanel(RoundedCornerShape(22.dp)).padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Kan ikke vise kanalen", style = tvSora(18.sp), color = Color.White)
                Text(message, style = TextStyle(fontFamily = TvSora, fontSize = 12.5.sp), color = Color.White.copy(alpha = 0.75f))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    TvPillButton("Tilbake", false, { navigator.back() })
                    if (state.channels.size > 1) TvPillButton("Neste kanal", false, { controller.zap(1) })
                }
            }
        }
    }
}

/** «Nå på TV»: kanallisten til høyre, med fokus på kanalen som spilles. OK bytter kanal. */
@Composable
private fun androidx.compose.foundation.layout.BoxScope.TvNowOnTv(
    channels: List<no.skjold.core.model.LiveChannel>,
    currentId: String,
    now: Long,
    onPick: (String) -> Unit,
) {
    val listState = rememberLazyListState()
    val currentFocus = remember { FocusRequester() }
    val index = channels.indexOfFirst { it.id == currentId }.coerceAtLeast(0)
    LaunchedEffect(Unit) {
        listState.scrollToItem(index)
        repeat(5) {
            delay(40)
            if (runCatching { currentFocus.requestFocus() }.isSuccess) return@LaunchedEffect
        }
    }
    Column(
        Modifier
            .align(Alignment.CenterEnd)
            .fillMaxHeight()
            .width(320.dp)
            .padding(18.dp)
            .tvGlassPanel(RoundedCornerShape(22.dp))
            .padding(12.dp),
    ) {
        Text("Nå på TV", style = tvSora(16.sp), color = Color.White, modifier = Modifier.padding(start = 6.dp, bottom = 8.dp))
        LazyColumn(state = listState, verticalArrangement = Arrangement.spacedBy(3.dp), contentPadding = PaddingValues(vertical = 4.dp)) {
            itemsIndexed(channels, key = { _, c -> c.id }) { i, c ->
                TvFocusSurface(
                    onClick = { onPick(c.id) },
                    modifier = Modifier.fillMaxWidth().then(if (i == index) Modifier.focusRequester(currentFocus) else Modifier),
                    shape = RoundedCornerShape(12.dp),
                    focusedScale = 1.03f,
                    fill = if (c.id == currentId) Color.White.copy(alpha = 0.12f) else Color.Transparent,
                ) { _ ->
                    val color = LocalContentColor.current
                    Row(Modifier.fillMaxWidth().padding(7.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(c.number?.toString() ?: "", style = tvMono(10.sp), color = color.copy(alpha = 0.5f), modifier = Modifier.width(18.dp))
                        LiveChannelLogo(c, height = 24.dp)
                        Column(Modifier.weight(1f)) {
                            Text(c.now?.title ?: c.name, style = tvSora(12.sp), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(c.now?.let { "${c.name} · ${it.span}" } ?: c.name, style = TextStyle(fontFamily = TvSora, fontSize = 10.sp), color = color.copy(alpha = 0.6f), maxLines = 1)
                            Spacer(Modifier.height(3.dp))
                            TvProgress(c.now?.progress(now) ?: 0f, Modifier.fillMaxWidth(), height = 2.dp)
                        }
                    }
                }
            }
        }
    }
}
