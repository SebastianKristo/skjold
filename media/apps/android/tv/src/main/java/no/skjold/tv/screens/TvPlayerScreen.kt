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
import no.skjold.player.titleLinks
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Subtitles
import androidx.compose.material.icons.rounded.VideoLibrary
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
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material.icons.rounded.ClosedCaption
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FastForward
import no.skjold.tv.ui.TvCircleButton
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.tvGlassPanel
import no.skjold.tv.ui.tvMono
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
import no.skjold.core.util.episodeTitle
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
private enum class TvPanel { None, Subtitles, Settings, Quality, Audio, Options, GoTo }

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
    // Lyd og undertekster valgt på detaljsiden brukes når tittelen er lastet.
    LaunchedEffect(state.loading, state.itemId) {
        val id = state.itemId ?: return@LaunchedEffect
        if (state.loading) return@LaunchedEffect
        TvPlaybackChoice.take(id)?.let { c ->
            c.audioIndex?.let { controller.selectAudio(it) }
            c.subtitleId?.let { controller.selectSubtitle(it.ifEmpty { null }) }
        }
    }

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
                onGoTo = { panel = TvPanel.GoTo },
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
            TvContextButton(
                stringResource(
                    when (lastSkipType) {
                        SegmentType.RECAP -> R.string.skip_recap
                        SegmentType.COMMERCIAL -> R.string.skip_commercial
                        else -> R.string.skip_intro
                    },
                ),
                onClick = { controller.skipSegment() },
                icon = Icons.Rounded.FastForward,
                modifier = Modifier.focusRequester(skipFocus),
            )
        }

        // Kortet beholder siste innhold mens det glir ut (nextEpisode kan allerede være borte).
        val nextShown = state.showNextCard && state.nextEpisode != null
        var nextState by remember { mutableStateOf(state) }
        if (nextShown) nextState = state
        // Infokortet øverst til høyre (som Apple TV), knappene nederst til høyre der «Hopp over intro» står.
        AnimatedVisibility(
            nextShown,
            enter = overlayEnter,
            exit = overlayExit,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 35.dp, end = 45.dp),
        ) {
            TvNextInfoCard(nextState)
        }
        AnimatedVisibility(
            nextShown,
            enter = overlayEnter,
            exit = overlayExit,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(end = 64.dp, bottom = skipBottom),
        ) {
            // Knappen får fokus når kortet kommer; det første sekundet gjør et trykk ingenting (ikke neste ved et uhell).
            TvNextButtons(
                nextState, nextFocus,
                onPlay = { controller.playNextFromCard(tv = true) },
                onDismiss = { controller.dismissNext() },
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
                TvPanel.GoTo -> GoToPanel(state, panelFocus.getValue(p)) { id -> navigator.openFromPlayer(id) }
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

/**
 * Kontrollene som Apple TV-spilleren: tittel og metalinje nederst til venstre, de runde glassknappene «Undertekster» og
 * «Innstillinger» til høyre på samme linje, tidslinjen i hele bredden under, med tid brukt under spillehodet og tid
 * igjen til høyre.
 */
@Composable
private fun AnimatedVisibilityScope.TvControls(
    reduced: Boolean,
    state: PlayerUiState,
    controller: PlayerController,
    scrubFocus: FocusRequester,
    onSubtitles: () -> Unit,
    onSettings: () -> Unit,
    onGoTo: () -> Unit,
    @Suppress("UNUSED_PARAMETER") follower: Boolean = false,
) {
    Box(
        Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    0f to Color.Black.copy(alpha = 0.35f),
                    0.18f to Color.Transparent,
                    0.55f to Color.Transparent,
                    1f to Color.Black.copy(alpha = 0.85f),
                ),
            ),
    ) {
        // Linjen glir litt opp når kontrollene kommer fram.
        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .then(
                    if (!reduced) Modifier.animateEnterExit(
                        enter = slideInVertically(Motion.enter()) { it / 3 },
                        exit = slideOutVertically(Motion.exit()) { it / 3 },
                    ) else Modifier,
                )
                .fillMaxWidth()
                .padding(start = 45.dp, end = 45.dp, bottom = 30.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f).padding(end = 24.dp)) {
                    Text(
                        state.itemTitle.ifBlank { state.title },
                        style = TextStyle(fontFamily = TvSora, fontSize = 19.sp, fontWeight = FontWeight.Bold),
                        color = Color.White,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val meta = state.metaLine()
                    if (meta.isNotBlank()) {
                        Text(meta, style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = 0.7f), maxLines = 1)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    // «Gå til»: serien, sesongen og episoden (eller filmen) – tittelen er lenker i de andre spillerne.
                    if (!state.offline && state.titleLinks()?.all?.isNotEmpty() == true) {
                        TvCircleButton(Icons.Rounded.VideoLibrary, GO_TO_TITLE, onGoTo, size = 34.dp)
                    }
                    TvCircleButton(Icons.Rounded.ClosedCaption, stringResource(R.string.subtitles), onSubtitles, size = 34.dp)
                    TvCircleButton(Icons.Rounded.Settings, stringResource(R.string.settings), onSettings, size = 34.dp)
                }
            }
            // Mens ◀ / ▶ trykkes viser tidslinjen målet (spolingen sendes når trykkene stopper).
            val shown = state.scrubTargetSec ?: state.positionSec
            Scrubber(state, controller, scrubFocus, Modifier.fillMaxWidth())
            val duration = state.durationSec.coerceAtLeast(1.0)
            TimeRow(
                progress = (shown / duration).toFloat().coerceIn(0f, 1f),
                elapsed = formatClock(shown),
                remaining = "−" + formatClock((state.durationSec - shown).coerceAtLeast(0.0)),
            )
        }
    }
}

/** Tid brukt under spillehodet (følger det) og tid igjen helt til høyre, som tvOS. */
@Composable
private fun TimeRow(progress: Float, elapsed: String, remaining: String) {
    val style = TextStyle(fontFamily = TvSora, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    Box(Modifier.fillMaxWidth().height(16.dp)) {
        Text(
            elapsed,
            style = style,
            color = Color.White,
            maxLines = 1,
            modifier = Modifier.layout { measurable, constraints ->
                val p = measurable.measure(constraints.copy(minWidth = 0))
                val x = (constraints.maxWidth * progress - p.width / 2f).toInt().coerceIn(0, (constraints.maxWidth - p.width).coerceAtLeast(0))
                layout(constraints.maxWidth, p.height) { p.place(x, 0) }
            },
        )
        Text(remaining, style = style, color = Color.White.copy(alpha = 0.75f), maxLines = 1, modifier = Modifier.align(Alignment.CenterEnd))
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
                        SegmentType.COMMERCIAL -> TvColors.commercialZone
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

/** «S1 · 2. Tittel», bare «S1 · Episode 2» når navnet er generisk (NextEpisodeText.line). */
private fun nextLine(next: no.skjold.core.model.ItemSummary): String {
    val title = if (next.episodeNumber == null && next.title.isBlank()) next.showTitle.orEmpty() else next.episodeTitle()
    return listOfNotNull(next.seasonNumber?.let { "S$it" }, title.ifBlank { null }).joinToString(" · ")
}

/**
 * Infokortet øverst til høyre mens rulleteksten går (TVPlayerInfoCard): stillbilde, «NESTE EPISODE», tittel,
 * «Serie · 41 min» og nedtellingen med en gull linje som fylles.
 */
@Composable
private fun TvNextInfoCard(state: PlayerUiState) {
    val next = state.nextEpisode ?: return
    val shape = RoundedCornerShape(13.dp)
    Row(
        Modifier
            .tvGlassPanel(shape, elevation = 15.dp)
            .padding(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        TvImage(TvImg.thumb(next, 480), next.title, Modifier.width(120.dp).aspectRatio(16f / 9f).clip(RoundedCornerShape(7.dp)))
        Spacer(Modifier.width(11.dp))
        Column(Modifier.width(200.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text("NESTE EPISODE", style = tvMono(8.5.sp, tracking = 0.08.em), color = TvColors.accentLight)
            Text(nextLine(next), style = TextStyle(fontFamily = TvSora, fontSize = 14.sp, fontWeight = FontWeight.Bold), color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                listOfNotNull(next.showTitle, no.skjold.core.util.formatRuntime(next.runtime)).joinToString(" · "),
                style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp, fontWeight = FontWeight.Medium),
                color = Color.White.copy(alpha = 0.7f),
                maxLines = 1,
            )
            val countdown = state.nextCountdown
            val text = when {
                countdown != null -> if (countdown <= 0) "Starter nå …" else stringResource(R.string.play_in, countdown)
                state.nextWaitsForUser -> stringResource(R.string.play_next_when_ready)
                else -> "Velg «Spill av nå» for å fortsette"
            }
            Text(text, style = TextStyle(fontFamily = TvSora, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold), color = Color.White.copy(alpha = 0.9f), modifier = Modifier.padding(top = 2.dp))
            if (countdown != null) {
                val fill by animateFloatAsState(nextProgress(countdown), tween(1_000, easing = androidx.compose.animation.core.LinearEasing), label = "next-bar")
                Box(Modifier.fillMaxWidth().height(2.5.dp).clip(RoundedCornerShape(2.dp)).background(Color.White.copy(alpha = 0.2f))) {
                    Box(Modifier.fillMaxWidth(fill).height(2.5.dp).clip(RoundedCornerShape(2.dp)).background(TvColors.accent))
                }
            }
        }
    }
}

/** Knappene for neste episode nederst til høyre (systemets kontekstknapper på tvOS): «▶ Spill av om 10» og «Lukk». */
@Composable
private fun TvNextButtons(state: PlayerUiState, focus: FocusRequester, onPlay: () -> Unit, onDismiss: () -> Unit) {
    val countdown = state.nextCountdown
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        TvContextButton(
            when {
                countdown != null -> stringResource(R.string.play_in, countdown)
                state.nextWaitsForUser -> stringResource(R.string.play_next)
                else -> stringResource(R.string.play_now)
            },
            onClick = onPlay,
            icon = Icons.Rounded.PlayArrow,
            progress = countdown?.let { nextProgress(it) },
            modifier = Modifier.focusRequester(focus),
        )
        if (!state.ended) TvContextButton(stringResource(R.string.close), onClick = onDismiss, icon = Icons.Rounded.Close)
    }
}

/**
 * Kontekstknapp i spilleren (tvOS sine «contextual actions»): glasskapsel med hvit tekst, hvit med svart tekst i fokus.
 * [progress] (0…1) fyller knappen fra venstre («Spill av om 10»).
 */
@Composable
private fun TvContextButton(text: String, onClick: () -> Unit, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier = Modifier, progress: Float? = null) {
    val fill by animateFloatAsState(progress ?: 0f, tween(1_000, easing = androidx.compose.animation.core.LinearEasing), label = "context-fill")
    TvFocusSurface(onClick = onClick, modifier = modifier.height(32.dp), glass = true, glassTint = Color.Black.copy(alpha = 0.25f)) { focused ->
        if (progress != null) {
            Box(
                Modifier
                    .matchParentSize()
                    .drawBehind {
                        drawRect(
                            if (focused) Color.Black.copy(alpha = 0.12f) else Color.White.copy(alpha = 0.22f),
                            size = Size(size.width * fill, size.height),
                        )
                    },
            )
        }
        Row(Modifier.align(Alignment.Center).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            TvIcon(icon, androidx.tv.material3.LocalContentColor.current, Modifier.size(14.dp))
            Spacer(Modifier.width(6.dp))
            Text(text, style = TextStyle(fontFamily = TvSora, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold), color = androidx.tv.material3.LocalContentColor.current, maxLines = 1)
        }
    }
}

// ------------------------------------------------------------------ panels

/** «Engelsk (E-AC-3 5.1)» (TVPlayerMenuBuilder.audioTitle). */
private fun audioTitle(t: no.skjold.core.model.AudioTrack): String =
    "${languageName(t.language)} (${codecName(t.codec)} ${channelText(t.channels)})"

private fun audioLabel(state: PlayerUiState): String? {
    val t = state.audioTracks.firstOrNull { it.index == state.selectedAudioIndex } ?: state.audioTracks.firstOrNull() ?: return null
    return audioTitle(t)
}

/** Andre linje under et undertekstspor: «SDH · Tvungen · Standard · Lastet ned» (TVPlayerMenuBuilder.subtitleDetail). */
private fun subtitleDetail(t: no.skjold.core.model.SubtitleTrack, forcedLabel: String): String? {
    val parts = mutableListOf<String>()
    val name = languageName(t.language)
    t.title?.takeIf { it.isNotBlank() && !it.equals(name, ignoreCase = true) }?.let { parts += it }
    if (t.forced) parts += forcedLabel
    if (t.default) parts += "Standard"
    when (t.source) {
        "downloaded" -> parts += "Lastet ned"
        "uploaded" -> parts += "Lastet opp"
        "external" -> parts += "Egen fil"
    }
    if (!t.textBased) parts += "Bilde, brennes inn"
    return parts.takeIf { it.isNotEmpty() }?.joinToString(" · ")
}

@Composable
private fun SubtitlesPanel(state: PlayerUiState, controller: PlayerController, focus: FocusRequester) {
    val offsetText = stringResource(
        R.string.subtitle_offset,
        String.format(java.util.Locale.forLanguageTag("nb-NO"), "%+.1f", state.subtitleOffsetMs / 1000.0),
    )
    val forcedLabel = stringResource(R.string.forced)
    val itemId = state.itemId
    val scope = rememberCoroutineScope()
    val repo = Skjold.graph.repo
    val lang = Skjold.graph.session.current.user?.preferences?.subtitleLanguage ?: "nor"
    var hits by remember(itemId) { mutableStateOf(emptyList<no.skjold.core.model.SubtitleSearchResult>()) }
    var note by remember(itemId) { mutableStateOf("") }
    val upload = no.skjold.player.rememberSubtitlePicker({ name, text ->
        controller.onSubtitleAdded(repo.uploadSubtitle(requireNotNull(itemId), name, lang, text).id)
        note = "Tekst lagt til"
    }, { note = it })
    TvSidePanel(stringResource(R.string.subtitles)) {
        if (itemId != null && !state.offline) {
            item("search") {
                TvPanelRow("Søk etter undertekster", supporting = note, onClick = {
                    scope.launch {
                        note = "Søker …"
                        hits = emptyList()
                        try {
                            hits = repo.searchSubtitles(itemId, listOf(lang,"eng").distinct())
                            note = if (hits.isEmpty()) "Ingen treff" else "${hits.size} treff"
                        } catch (e: Exception) { note = e.userMessage() }
                    }
                })
            }
            if (Skjold.graph.session.current.user?.isAdmin == true) item("upload") {
                TvPanelRow("Last opp undertekst", supporting = languageName(lang), onClick = upload)
            }
            items(hits) { hit ->
                TvPanelRow(hit.release ?: hit.fileName ?: hit.provider, supporting = languageName(hit.language), onClick = {
                    scope.launch {
                        try {
                            controller.onSubtitleAdded(repo.downloadSubtitle(itemId, hit).id)
                            hits = emptyList()
                            note = "Tekst lagt til"
                        } catch (e: Exception) { note = e.userMessage() }
                    }
                })
            }
        }
        item("off") {
            TvPanelRow(
                stringResource(R.string.off),
                onClick = { controller.selectSubtitle(null) },
                radio = state.selectedSubtitleId == null,
                modifier = Modifier.focusRequester(focus),
            )
        }
        if (controller.hasSeries) item("series") {
            TvPanelRow(if (state.selectedSubtitleId == null) "Fjern tekstvalg for serien" else "Bruk tekstsporet for serien", onClick = { controller.rememberSeriesTrack() })
        }
        items(state.subtitleTracks, key = { it.id }) { t ->
            TvPanelRow(
                "${languageName(t.language)} (${t.format.uppercase()})",
                onClick = { controller.selectSubtitle(t.id) },
                supporting = subtitleDetail(t, forcedLabel),
                radio = t.id == state.selectedSubtitleId,
            )
        }
        val sel = state.subtitleTracks.firstOrNull { it.id == state.selectedSubtitleId }
        if (!state.offline && sel?.textBased == true) {
            item("offset") {
                Column(Modifier.padding(horizontal = 18.dp, vertical = 10.dp)) {
                    Text(offsetText, color = TvColors.label, style = MaterialTheme.typography.titleSmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.padding(top = 8.dp)) {
                        TvChip("−1 s", onClick = { controller.adjustSubtitleOffset(-1000) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("−0,1 s", onClick = { controller.adjustSubtitleOffset(-100) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("+0,1 s", onClick = { controller.adjustSubtitleOffset(100) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("+1 s", onClick = { controller.adjustSubtitleOffset(1000) }, containerColor = Color.White.copy(alpha = 0.1f))
                        TvChip("Nullstill", onClick = { controller.resetSubtitleOffset() }, containerColor = Color.White.copy(alpha = 0.1f))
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
    val prefs = Skjold.graph.session.state.collectAsStateWithLifecycle().value.user?.preferences
    val optionsValue = listOfNotNull(
        "Hopper over intro".takeIf { prefs?.autoSkipIntro == true },
        "Hopper over reklame".takeIf { prefs?.skipCommercials == "auto" },
        "Neste episode automatisk".takeIf { prefs?.autoPlayNext == true },
    ).joinToString(" · ").ifBlank { "Manuelt" }
    TvSidePanel(stringResource(R.string.settings)) {
        item("quality") { TvPanelRow(stringResource(R.string.quality), onClick = onQuality, supporting = quality, chevron = true, modifier = Modifier.focusRequester(focus)) }
        item("subtitles") { TvPanelRow(stringResource(R.string.subtitles), onClick = onSubtitles, supporting = subtitle, chevron = true) }
        if (audio != null) item("audio") { TvPanelRow(stringResource(R.string.audio), onClick = onAudio, supporting = audio, chevron = true) }
        item("options") { TvPanelRow(stringResource(R.string.playback_options), onClick = onOptions, supporting = optionsValue, chevron = true) }
    }
}

private const val GO_TO_TITLE = "Gå til"

/** «Gå til»: «Serien Doc», «Sesong 3», «Episode 9» – eller «Filmen …». Valget lukker spilleren og åpner siden. */
@Composable
private fun GoToPanel(state: PlayerUiState, focus: FocusRequester, onOpen: (String) -> Unit) {
    val links = state.titleLinks()?.all.orEmpty()
    TvSidePanel(GO_TO_TITLE) {
        links.forEachIndexed { index, link ->
            val id = link.itemId ?: return@forEachIndexed
            item(id + index) {
                TvPanelRow(
                    link.menuTitle,
                    onClick = { onOpen(id) },
                    chevron = true,
                    modifier = if (index == 0) Modifier.focusRequester(focus) else Modifier,
                )
            }
        }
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
                audioTitle(t),
                supporting = listOfNotNull(t.title?.takeIf { it.isNotBlank() }, "Standard".takeIf { t.default }).joinToString(" · ").ifBlank { null },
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
                supporting = "Også sammendrag",
                radio = prefs.autoSkipIntro,
                onClick = { update("autoSkipIntro", !prefs.autoSkipIntro) },
                modifier = Modifier.focusRequester(focus),
            )
        }
        item("ads") {
            TvPanelRow(
                stringResource(R.string.auto_skip_commercials),
                supporting = "I opptak fra Direkte-TV",
                radio = prefs.skipCommercials == "auto",
                onClick = { update("skipCommercials", if (prefs.skipCommercials == "auto") "ask" else "auto") },
            )
        }
        item("next") {
            TvPanelRow(
                "Spill neste episode automatisk",
                supporting = "Nedtelling når rulleteksten begynner",
                radio = prefs.autoPlayNext,
                onClick = { update("autoPlayNext", !prefs.autoPlayNext) },
            )
        }
        item("restart") { TvPanelRow(stringResource(R.string.restart), onClick = { controller.seekTo(0.0) }) }
        error?.let { e -> item("error") { TvPanelHeader(e) } }
        item("legend") {
            Column(Modifier.padding(horizontal = 18.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ZoneLegend(TvColors.introZone, stringResource(R.string.zone_intro))
                ZoneLegend(TvColors.creditsZone, stringResource(R.string.zone_credits))
                ZoneLegend(TvColors.commercialZone, "Reklame")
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
