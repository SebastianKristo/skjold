package no.skjold.tv.screens

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Subtitles
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemType
import no.skjold.core.model.Qualities
import no.skjold.core.model.SegmentType
import no.skjold.core.util.channelLabel
import no.skjold.core.util.episodeCode
import no.skjold.core.util.formatClock
import no.skjold.core.util.languageName
import no.skjold.player.PlayerController
import no.skjold.player.TrickplayPreview
import no.skjold.player.floatAbove
import no.skjold.player.PlayerSurface
import no.skjold.player.PlayerUiState
import no.skjold.player.PlayerViewModel
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.Motion
import no.skjold.tv.screens.party.TvPartyChip
import no.skjold.tv.screens.party.TvPartyNotice
import no.skjold.tv.ui.TvButton
import no.skjold.tv.ui.TvChip
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvIconButton
import no.skjold.tv.ui.TvImage
import no.skjold.tv.ui.TvImg
import no.skjold.tv.ui.TvPanelHeader
import no.skjold.tv.ui.TvPanelRow
import no.skjold.tv.ui.rememberReducedMotion
import no.skjold.tv.ui.TvSidePanel
import kotlin.math.roundToInt

/** Side panels from the right. Quality / Audio / Options are sub-pages of Settings (Back returns there). */
private enum class TvPanel { None, Subtitles, Settings, Quality, Audio, Options }

/**
 * Player: title + «S1 · E1 · Serie · 41 minutter» top left; at the bottom round buttons (start på nytt, neste episode,
 * undertekster, innstillinger) over a scrubber with elapsed / remaining time and intro/recap (blue-violet) and credits
 * (rose) zones. «Undertekster» and «Innstillinger» (Kvalitet, Undertekster, Lyd, Avspillingsalternativer) slide in
 * from the right. «Hopp over intro» and the next-episode card take focus when they appear.
 */
@Composable
fun TvPlayerScreen(itemId: String, startPosition: Double?, navigator: TvNavigator, partyCode: String? = null) {
    val vm: PlayerViewModel = viewModel()
    val controller = vm.controller
    LaunchedEffect(itemId) { vm.loadOnce(itemId, startPosition, false) }
    val state by controller.state.collectAsStateWithLifecycle()

    // «Se sammen»: følg rommet (åpnet fra rommet). Stenges rommet, slutter spilleren å følge og sier fra.
    var followParty by remember(partyCode) { mutableStateOf(partyCode != null) }
    LaunchedEffect(partyCode, followParty) { vm.followParty(partyCode?.takeIf { followParty }) }
    val party by vm.party.collectAsStateWithLifecycle()
    val partyUi = party?.ui?.collectAsStateWithLifecycle()?.value
    val partySnap = party?.session?.state?.collectAsStateWithLifecycle()?.value
    var notice by remember { mutableStateOf<String?>(null) }
    var noticeSeq by remember { mutableIntStateOf(0) }
    LaunchedEffect(party) {
        party?.notices?.collect {
            notice = it
            noticeSeq++
        }
    }
    LaunchedEffect(noticeSeq) {
        if (notice != null) {
            delay(3_500)
            notice = null
        }
    }
    val roomGone = stringResource(R.string.party_room_gone)
    LaunchedEffect(partySnap?.closed, partySnap?.error) {
        if (partySnap != null && (partySnap.closed != null || partySnap.error != null)) {
            followParty = false
            notice = partySnap.closed ?: partySnap.error ?: roomGone
            noticeSeq++
        }
    }
    val follower = partyUi?.takeIf { it.onItem }?.room?.let { !it.isHost } == true

    var controlsVisible by remember { mutableStateOf(true) }
    var panel by remember { mutableStateOf(TvPanel.None) }
    var interaction by remember { mutableIntStateOf(0) }
    val rootFocus = remember { FocusRequester() }
    val scrubFocus = remember { FocusRequester() }
    val skipFocus = remember { FocusRequester() }
    val nextFocus = remember { FocusRequester() }
    // One requester per panel: while panels cross-fade both are composed, so they must not share one.
    val panelFocus = remember { TvPanel.entries.associateWith { FocusRequester() } }

    KeepScreenOn()
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { controller.pause() }
    BackHandler {
        when {
            panel == TvPanel.Quality || panel == TvPanel.Audio || panel == TvPanel.Options -> panel = TvPanel.Settings
            panel != TvPanel.None -> panel = TvPanel.None
            controlsVisible -> controlsVisible = false
            else -> navigator.back()
        }
    }

    // Auto-hide.
    LaunchedEffect(controlsVisible, interaction, state.isPlaying, panel) {
        if (controlsVisible && state.isPlaying && panel == TvPanel.None) {
            delay(5_000)
            controlsVisible = false
        }
    }
    // Focus: skip/next overlays steal focus, otherwise the panel, the scrubber or the key catcher.
    val skipVisible = state.skipSegment != null && !state.showNextCard
    LaunchedEffect(controlsVisible, panel, skipVisible, state.showNextCard) {
        delay(if (panel != TvPanel.None) 120 else 30)
        runCatching {
            when {
                panel != TvPanel.None -> panelFocus.getValue(panel).requestFocus()
                state.showNextCard -> nextFocus.requestFocus()
                skipVisible -> skipFocus.requestFocus()
                controlsVisible -> scrubFocus.requestFocus()
                else -> rootFocus.requestFocus()
            }
        }
    }
    LaunchedEffect(state.ended, state.nextEpisode) {
        if (state.ended && state.nextEpisode == null) navigator.back()
    }

    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black)
            .onPreviewKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                interaction++
                // Alle knapper på fjernkontrollen betyr at noen ser på: «Neste episode»-telleren starter på null.
                controller.noteUserActivity()
                when (event.key) {
                    Key.MediaPlayPause -> { controller.togglePlayPause(); controlsVisible = true; true }
                    Key.MediaPlay -> { controller.requestPlay(); true }
                    Key.MediaPause -> { controller.requestPause(); controlsVisible = true; true }
                    Key.MediaFastForward -> { controller.nudgeSeek(30.0); controlsVisible = true; true }
                    Key.MediaRewind -> { controller.nudgeSeek(-30.0); controlsVisible = true; true }
                    Key.MediaNext -> { controller.playNext(); true }
                    else -> false
                }
            },
    ) {
        PlayerSurface(controller.player, Modifier.fillMaxSize())

        // Invisible key catcher, focused while the controls are hidden.
        Box(
            Modifier
                .fillMaxSize()
                .focusRequester(rootFocus)
                .onKeyEvent { event ->
                    if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                    when (event.key) {
                        Key.DirectionLeft -> { controller.nudgeSeek(-10.0); controlsVisible = true; true }
                        Key.DirectionRight -> { controller.nudgeSeek(10.0); controlsVisible = true; true }
                        Key.DirectionCenter, Key.Enter, Key.NumPadEnter, Key.DirectionUp, Key.DirectionDown -> {
                            controlsVisible = true
                            true
                        }
                        else -> false
                    }
                }
                .focusable(),
        )

        if (state.loading || state.isBuffering) {
            Text(stringResource(R.string.loading), color = Color.White.copy(alpha = 0.8f), modifier = Modifier.align(Alignment.Center))
        }

        val reduced = rememberReducedMotion()
        AnimatedVisibility(
            controlsVisible && panel == TvPanel.None,
            enter = fadeIn(tween(Motion.MICRO + 40, easing = Motion.EaseOut)),
            exit = fadeOut(tween(Motion.EXIT, easing = Motion.EaseIn)),
            modifier = Modifier.fillMaxSize(),
        ) {
            TvControls(
                reduced,
                state, controller, scrubFocus,
                follower = follower,
                onSubtitles = { panel = TvPanel.Subtitles },
                onSettings = { panel = TvPanel.Settings },
            )
        }

        // «Hopp over intro» og neste episode glir inn fra høyre; knappen følger kontrollene opp og ned.
        val overlayEnter = if (reduced) fadeIn(tween(Motion.MICRO)) else slideInHorizontally(Motion.enter()) { it / 3 } + fadeIn(Motion.enter())
        val overlayExit = if (reduced) fadeOut(tween(Motion.MICRO)) else slideOutHorizontally(Motion.exit()) { it / 3 } + fadeOut(Motion.exit())
        val skipBottom by animateDpAsState(if (controlsVisible) 170.dp else 64.dp, Motion.spring(), label = "skip-bottom")
        var lastSkipType by remember { mutableStateOf(state.skipSegment?.type) }
        state.skipSegment?.let { lastSkipType = it.type }
        AnimatedVisibility(
            skipVisible,
            enter = overlayEnter,
            exit = overlayExit,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 64.dp, bottom = skipBottom),
        ) {
            TvButton(
                stringResource(if (lastSkipType == SegmentType.RECAP) R.string.skip_recap else R.string.skip_intro),
                onClick = { controller.skipSegment() },
                icon = Icons.Rounded.SkipNext,
                accent = true,
                modifier = Modifier.focusRequester(skipFocus),
            )
        }

        // Kortet beholder siste innhold mens det glir ut (nextEpisode kan allerede være borte).
        val nextShown = state.showNextCard && state.nextEpisode != null
        var nextState by remember { mutableStateOf(state) }
        if (nextShown) nextState = state
        AnimatedVisibility(
            nextShown,
            enter = overlayEnter,
            exit = overlayExit,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 64.dp, bottom = 64.dp),
        ) {
            TvNextCard(
                nextState, nextFocus,
                // Knappen får fokus når kortet kommer; det første sekundet gjør et trykk ingenting (ikke neste ved et uhell).
                onPlay = { controller.playNextFromCard(tv = true) },
                onDismiss = { controller.dismissNext() },
                modifier = Modifier,
            )
        }

        // Side panels.
        if (panel != TvPanel.None) {
            Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(0.4f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.55f))))
        }
        AnimatedContent(
            targetState = panel,
            transitionSpec = {
                (slideInHorizontally(Motion.enter()) { it / 3 } + fadeIn(Motion.enter())) togetherWith
                    (slideOutHorizontally(Motion.exit()) { it / 3 } + fadeOut(Motion.exit()))
            },
            contentAlignment = Alignment.CenterEnd,
            label = "panel",
            modifier = Modifier.align(Alignment.CenterEnd).fillMaxHeight(),
        ) { p ->
            when (p) {
                TvPanel.None -> Spacer(Modifier.width(1.dp))
                TvPanel.Subtitles -> SubtitlesPanel(state, controller, panelFocus.getValue(p))
                TvPanel.Settings -> SettingsPanel(
                    state, panelFocus.getValue(p),
                    onQuality = { panel = TvPanel.Quality },
                    onSubtitles = { panel = TvPanel.Subtitles },
                    onAudio = { panel = TvPanel.Audio },
                    onOptions = { panel = TvPanel.Options },
                )
                TvPanel.Quality -> QualityPanel(state, controller, panelFocus.getValue(p)) { panel = TvPanel.Settings }
                TvPanel.Audio -> AudioPanel(state, controller, panelFocus.getValue(p)) { panel = TvPanel.Settings }
                TvPanel.Options -> OptionsPanel(controller, panelFocus.getValue(p))
            }
        }

        // «Se sammen»: brikken følger kontrollene; beskjeder vises alltid.
        val chipRoom = partyUi?.room
        AnimatedVisibility(
            chipRoom != null && controlsVisible && panel == TvPanel.None,
            enter = fadeIn(Motion.micro()),
            exit = fadeOut(Motion.exit()),
            modifier = Modifier.align(Alignment.TopEnd).padding(top = 32.dp, end = 64.dp),
        ) {
            if (chipRoom != null) TvPartyChip(chipRoom, partyUi?.state ?: no.skjold.player.PartySyncState.Waiting)
        }
        TvPartyNotice(notice, Modifier.align(Alignment.TopCenter).padding(top = 32.dp))

        state.error?.let { err ->
            Column(
                Modifier
                    .align(Alignment.Center)
                    .clip(RoundedCornerShape(24.dp))
                    .background(TvColors.panel)
                    .padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Text(err, style = MaterialTheme.typography.titleMedium, color = Color.White)
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    TvButton(stringResource(R.string.retry), onClick = { controller.retry() }, accent = true)
                    TvButton(stringResource(R.string.close), onClick = { navigator.back() })
                }
            }
        }
    }
}

/** «S1 · E1 · Serie · 41 minutter» (episodes) / «2019 · 112 minutter» (movies). */
private fun PlayerUiState.metaLine(): String {
    val minutes = (durationSec / 60.0).roundToInt().takeIf { it > 0 }?.let { "$it minutter" }
    return if (itemType == ItemType.EPISODE) {
        listOfNotNull(seasonNumber?.let { "S$it" }, episodeNumber?.let { "E$it" }, showTitle ?: title.takeIf { it.isNotBlank() }, minutes)
    } else {
        listOfNotNull(year?.toString(), minutes)
    }.joinToString(" · ")
}

@Composable
private fun AnimatedVisibilityScope.TvControls(
    reduced: Boolean,
    state: PlayerUiState,
    controller: PlayerController,
    scrubFocus: FocusRequester,
    onSubtitles: () -> Unit,
    onSettings: () -> Unit,
    follower: Boolean = false,
) {
    Box(
        Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0f to Color.Black.copy(alpha = 0.65f),
                    0.22f to Color.Transparent,
                    0.62f to Color.Transparent,
                    1f to Color.Black.copy(alpha = 0.85f),
                ),
            ),
    ) {
        // Tittelen glir litt ned og knappene/tidslinjen litt opp når kontrollene kommer fram.
        val slide = !reduced
        Column(
            Modifier
                .align(Alignment.TopStart)
                .then(
                    if (slide) Modifier.animateEnterExit(
                        enter = slideInVertically(Motion.enter()) { -it / 3 },
                        exit = slideOutVertically(Motion.exit()) { -it / 3 },
                    ) else Modifier,
                )
                .padding(start = 64.dp, end = 64.dp, top = 36.dp)
                .widthIn(max = 720.dp),
        ) {
            Text(
                state.itemTitle.ifBlank { state.title },
                style = MaterialTheme.typography.headlineMedium,
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            val meta = state.metaLine()
            if (meta.isNotBlank()) {
                Text(meta, style = MaterialTheme.typography.titleSmall, color = Color.White.copy(alpha = 0.75f), maxLines = 1)
            }
        }
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .then(
                    if (slide) Modifier.animateEnterExit(
                        enter = slideInVertically(Motion.enter()) { it / 3 },
                        exit = slideOutVertically(Motion.exit()) { it / 3 },
                    ) else Modifier,
                )
                .fillMaxWidth()
                .padding(start = 64.dp, end = 64.dp, bottom = 34.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.End)) {
                TvIconButton(Icons.Rounded.SkipPrevious, stringResource(R.string.restart), onClick = { controller.seekTo(0.0) }, size = 46.dp)
                if (state.nextEpisode != null && !follower) {
                    TvIconButton(Icons.Rounded.SkipNext, stringResource(R.string.next_episode), onClick = { controller.playNext() }, size = 46.dp)
                }
                TvIconButton(Icons.Rounded.Subtitles, stringResource(R.string.subtitles), onClick = onSubtitles, size = 46.dp)
                TvIconButton(Icons.Rounded.Settings, stringResource(R.string.settings), onClick = onSettings, size = 46.dp)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                TvIcon(if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, Color.White, Modifier.size(26.dp))
                Spacer(Modifier.width(14.dp))
                // Mens ◀ / ▶ trykkes viser tidslinjen målet (spolingen sendes når trykkene stopper).
                val shown = state.scrubTargetSec ?: state.positionSec
                Text(formatClock(shown), color = Color.White, style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.width(14.dp))
                Scrubber(state, controller, scrubFocus, Modifier.weight(1f))
                Spacer(Modifier.width(14.dp))
                val remaining = (state.durationSec - shown).coerceAtLeast(0.0)
                Text("-" + formatClock(remaining), color = Color.White, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

/**
 * Focusable scrubber: ◀ / ▶ flytter målet 10 s (raskere når knappen holdes inne) og spoler når trykkene stopper,
 * med trickplay-miniatyren over målet. OK = play/pause. Intro/recap zones in blue-violet, credits in rose,
 * playhead in Skjold gold.
 */
@Composable
private fun Scrubber(state: PlayerUiState, controller: PlayerController, focus: FocusRequester, modifier: Modifier = Modifier) {
    var focused by remember { mutableStateOf(false) }
    // Tidslinjen blir mykt tykkere når den får fokus.
    val grow by animateFloatAsState(if (focused) 1f else 0f, Motion.micro(), label = "scrub-focus")
    val duration = state.durationSec.coerceAtLeast(1.0)
    val target = state.scrubTargetSec
    val progress = ((target ?: state.positionSec) / duration).toFloat().coerceIn(0f, 1f)
    val trickplay = state.trickplay
    Box(modifier.height(24.dp)) {
        if (target != null) {
            Column(
                Modifier
                    .floatAbove(progress, 18.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color.Black.copy(alpha = 0.78f))
                    .padding(6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (trickplay != null) TrickplayPreview(trickplay, target, 280.dp)
                Text(formatClock(target), color = Color.White, style = MaterialTheme.typography.titleSmall)
            }
        }
        ScrubTrack(state, controller, focus, progress, grow, onFocus = { focused = it })
    }
}

@Composable
private fun ScrubTrack(
    state: PlayerUiState,
    controller: PlayerController,
    focus: FocusRequester,
    progress: Float,
    grow: Float,
    onFocus: (Boolean) -> Unit,
) {
    val duration = state.durationSec.coerceAtLeast(1.0)
    val buffered = (state.bufferedSec / duration).toFloat().coerceIn(0f, 1f)
    val segments = state.segments
    val introColor = TvColors.introZone
    val creditsColor = TvColors.creditsZone
    val playColor = TvColors.accentLight
    Box(
        Modifier
            .fillMaxSize()
            .focusRequester(focus)
            .onFocusChanged { onFocus(it.isFocused) }
            .onKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                when (event.key) {
                    Key.DirectionLeft -> { controller.nudgeSeek(-10.0); true }
                    Key.DirectionRight -> { controller.nudgeSeek(10.0); true }
                    Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> { controller.togglePlayPause(); true }
                    else -> false
                }
            }
            .focusable()
            .drawBehind {
                val trackH = (5.dp + 3.dp * grow).toPx()
                val top = (size.height - trackH) / 2
                val w = size.width
                val radius = CornerRadius(trackH / 2, trackH / 2)
                drawRoundRect(Color.White.copy(alpha = 0.22f), topLeft = Offset(0f, top), size = Size(w, trackH), cornerRadius = radius)
                drawRoundRect(Color.White.copy(alpha = 0.2f), topLeft = Offset(0f, top), size = Size(w * buffered, trackH), cornerRadius = radius)
                drawRoundRect(playColor, topLeft = Offset(0f, top), size = Size(w * progress, trackH), cornerRadius = radius)
                segments.forEach { seg ->
                    val color = when (seg.type) {
                        SegmentType.INTRO, SegmentType.RECAP -> introColor
                        SegmentType.CREDITS -> creditsColor
                        else -> null
                    } ?: return@forEach
                    val x0 = (seg.start / duration).toFloat().coerceIn(0f, 1f) * w
                    val x1 = (seg.end / duration).toFloat().coerceIn(0f, 1f) * w
                    if (x1 > x0) drawRect(color.copy(alpha = 0.9f), topLeft = Offset(x0, top), size = Size(x1 - x0, trackH))
                }
                val thumb = (6.dp + 3.dp * grow).toPx()
                drawCircle(Color.White, radius = thumb, center = Offset(w * progress, size.height / 2))
            },
    )
}

@Composable
private fun TvNextCard(state: PlayerUiState, focus: FocusRequester, onPlay: () -> Unit, onDismiss: () -> Unit, modifier: Modifier) {
    val next = state.nextEpisode ?: return
    Row(
        modifier
            .width(620.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(TvColors.panel)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TvImage(TvImg.thumb(next, 480), next.title, Modifier.width(220.dp).aspectRatio(16f / 9f).clip(RoundedCornerShape(14.dp)))
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(stringResource(R.string.next_episode).uppercase(), style = MaterialTheme.typography.labelSmall, color = TvColors.accentLight)
            Text(listOfNotNull(next.episodeCode(), next.title).joinToString(" · "), style = MaterialTheme.typography.titleMedium, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (state.nextWaitsForUser) {
                Text(stringResource(R.string.play_next_when_ready), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.7f))
            }
            val countdown = state.nextCountdown
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                TvButton(
                    when {
                        countdown != null -> stringResource(R.string.play_in, countdown)
                        state.nextWaitsForUser -> stringResource(R.string.play_next)
                        else -> stringResource(R.string.play_now)
                    },
                    onClick = onPlay,
                    accent = true,
                    icon = Icons.Rounded.PlayArrow,
                    progress = countdown?.let { nextProgress(it) },
                    modifier = Modifier.focusRequester(focus),
                )
                if (!state.ended) TvButton(stringResource(R.string.close), onClick = onDismiss)
            }
        }
    }
}

// ------------------------------------------------------------------ panels

private fun audioLabel(state: PlayerUiState): String? {
    val t = state.audioTracks.firstOrNull { it.index == state.selectedAudioIndex } ?: state.audioTracks.firstOrNull() ?: return null
    val name = t.title?.takeIf { it.isNotBlank() } ?: languageName(t.language)
    return "$name (${listOf(t.codec.uppercase(), channelLabel(t.channels)).filter { it.isNotBlank() }.joinToString(" ")})"
}

@Composable
private fun SubtitlesPanel(state: PlayerUiState, controller: PlayerController, focus: FocusRequester) {
    val offsetText = stringResource(
        R.string.subtitle_offset,
        String.format(java.util.Locale.forLanguageTag("nb-NO"), "%+.1f", state.subtitleOffsetMs / 1000.0),
    )
    val forcedLabel = stringResource(R.string.forced)
    TvSidePanel(stringResource(R.string.subtitles)) {
        item("off") {
            TvPanelRow(
                stringResource(R.string.off),
                onClick = { controller.selectSubtitle(null) },
                radio = state.selectedSubtitleId == null,
                modifier = Modifier.focusRequester(focus),
            )
        }
        items(state.subtitleTracks, key = { it.id }) { t ->
            TvPanelRow(
                "${languageName(t.language)} (${t.format.uppercase()})",
                onClick = { controller.selectSubtitle(t.id) },
                supporting = listOfNotNull(t.title?.takeIf { it.isNotBlank() }, forcedLabel.takeIf { t.forced }).joinToString(" | ").ifBlank { null },
                radio = t.id == state.selectedSubtitleId,
            )
        }
        val sel = state.subtitleTracks.firstOrNull { it.id == state.selectedSubtitleId }
        if (!state.offline && sel?.textBased == true) {
            item("offset") {
                Column(Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
                    Text(offsetText, color = TvColors.label, style = MaterialTheme.typography.titleSmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 8.dp)) {
                        TvChip("−0,5", onClick = { controller.adjustSubtitleOffset(-500) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("−0,1", onClick = { controller.adjustSubtitleOffset(-100) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("+0,1", onClick = { controller.adjustSubtitleOffset(100) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("+0,5", onClick = { controller.adjustSubtitleOffset(500) }, containerColor = Color.White.copy(alpha = 0.1f))
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsPanel(
    state: PlayerUiState,
    focus: FocusRequester,
    onQuality: () -> Unit,
    onSubtitles: () -> Unit,
    onAudio: () -> Unit,
    onOptions: () -> Unit,
) {
    val autoLabel = stringResource(R.string.quality_auto)
    val quality = state.qualityOverride?.let { Qualities.label(it) } ?: "$autoLabel (${Qualities.label(state.quality)})"
    val subtitle = state.subtitleTracks.firstOrNull { it.id == state.selectedSubtitleId }
        ?.let { "${languageName(it.language)} (${it.format.uppercase()})" }
        ?: stringResource(R.string.off)
    val audio = audioLabel(state)
    TvSidePanel(stringResource(R.string.settings)) {
        item("quality") { TvPanelRow(stringResource(R.string.quality), onClick = onQuality, value = quality, modifier = Modifier.focusRequester(focus)) }
        item("subtitles") { TvPanelRow(stringResource(R.string.subtitles), onClick = onSubtitles, value = subtitle) }
        if (audio != null) item("audio") { TvPanelRow(stringResource(R.string.audio), onClick = onAudio, value = audio) }
        item("options") { TvPanelRow(stringResource(R.string.playback_options), onClick = onOptions, chevron = true) }
    }
}

@Composable
private fun QualityPanel(state: PlayerUiState, controller: PlayerController, focus: FocusRequester, onDone: () -> Unit) {
    var qualities by remember { mutableStateOf(Qualities.defaults) }
    LaunchedEffect(Unit) { qualities = Skjold.graph.repo.qualities() }
    val method = when (state.method) {
        "direct" -> stringResource(R.string.method_direct)
        "remux" -> stringResource(R.string.method_remux)
        "offline" -> stringResource(R.string.method_offline)
        else -> stringResource(R.string.method_transcode)
    }
    val autoLabel = stringResource(R.string.quality_auto)
    val preferred = Qualities.label(Skjold.graph.repo.preferredQuality())
    TvSidePanel(stringResource(R.string.quality)) {
        item("method") {
            Column(Modifier.padding(start = 18.dp, end = 18.dp, bottom = 8.dp)) {
                Text(method, color = TvColors.label.copy(alpha = 0.8f), style = MaterialTheme.typography.bodySmall)
                state.transcodeReasons.forEach { Text("• $it", color = TvColors.secondaryLabel, style = MaterialTheme.typography.bodySmall) }
            }
        }
        item("auto") {
            TvPanelRow(
                autoLabel,
                supporting = preferred,
                radio = state.qualityOverride == null,
                onClick = { controller.selectQuality(null); onDone() },
                modifier = Modifier.focusRequester(focus),
            )
        }
        items(qualities, key = { it.id }) { q ->
            TvPanelRow(q.label, radio = state.qualityOverride == q.id, onClick = { controller.selectQuality(q.id); onDone() })
        }
    }
}

@Composable
private fun AudioPanel(state: PlayerUiState, controller: PlayerController, focus: FocusRequester, onDone: () -> Unit) {
    TvSidePanel(stringResource(R.string.audio)) {
        if (state.audioTracks.isEmpty()) {
            item("none") { TvPanelRow(stringResource(R.string.none), onClick = onDone, modifier = Modifier.focusRequester(focus)) }
        }
        items(state.audioTracks, key = { it.index }) { t ->
            TvPanelRow(
                t.title?.takeIf { it.isNotBlank() } ?: languageName(t.language),
                supporting = listOf(languageName(t.language), "${t.codec.uppercase()} ${channelLabel(t.channels)}").joinToString(" | "),
                radio = t.index == state.selectedAudioIndex,
                onClick = { controller.selectAudio(t.index); onDone() },
                modifier = if (t == state.audioTracks.first()) Modifier.focusRequester(focus) else Modifier,
            )
        }
    }
}

/** «Avspillingsalternativer»: auto-skip intro, autoplay next (synced to the server), start over. */
@Composable
private fun OptionsPanel(controller: PlayerController, focus: FocusRequester) {
    val graph = Skjold.graph
    val session by graph.session.state.collectAsStateWithLifecycle()
    val prefs = session.user?.preferences ?: no.skjold.core.model.UserPreferences()
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf<String?>(null) }
    val on = stringResource(R.string.on)
    val off = stringResource(R.string.off)
    fun update(key: String, value: Any?) {
        scope.launch {
            try {
                graph.repo.updatePreferences(mapOf(key to value))
                error = null
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            }
        }
    }
    TvSidePanel(stringResource(R.string.playback_options)) {
        item("skip") {
            TvPanelRow(
                stringResource(R.string.auto_skip_intro),
                value = if (prefs.autoSkipIntro) on else off,
                onClick = { update("autoSkipIntro", !prefs.autoSkipIntro) },
                modifier = Modifier.focusRequester(focus),
            )
        }
        item("next") {
            TvPanelRow(
                stringResource(R.string.autoplay_next),
                value = if (prefs.autoPlayNext) on else off,
                onClick = { update("autoPlayNext", !prefs.autoPlayNext) },
            )
        }
        item("restart") { TvPanelRow(stringResource(R.string.restart), onClick = { controller.seekTo(0.0) }) }
        error?.let { e -> item("error") { TvPanelHeader(e) } }
        item("legend") {
            Column(Modifier.padding(horizontal = 18.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ZoneLegend(TvColors.introZone, stringResource(R.string.zone_intro))
                ZoneLegend(TvColors.creditsZone, stringResource(R.string.zone_credits))
            }
        }
    }
}

@Composable
private fun ZoneLegend(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.width(22.dp).height(6.dp).clip(RoundedCornerShape(3.dp)).background(color))
        Spacer(Modifier.width(10.dp))
        Text(label, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel)
    }
}

@Composable
private fun KeepScreenOn() {
    val context = LocalContext.current
    DisposableEffect(Unit) {
        val window = context.findActivity()?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }
}

private fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}

/** Hvor langt nedtellingen har kommet (0…1) – fyllet i «Spill av om 10». */
private fun nextProgress(secondsLeft: Int): Float {
    val total = no.skjold.player.AutoNextChain.COUNTDOWN_SECONDS.toFloat()
    return ((total - secondsLeft) / total).coerceIn(0f, 1f)
}
