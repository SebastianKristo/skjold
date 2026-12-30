package no.skjold.app.screens.player

import no.skjold.app.ui.IkonBytte
import no.skjold.app.ui.pressScale
import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.ActivityInfo
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.ScrollState
import androidx.compose.animation.core.snap
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Speed
import androidx.compose.material.icons.rounded.ClosedCaption
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerIcon
import androidx.compose.ui.input.pointer.pointerHoverIcon
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import no.skjold.app.ui.Hengsel
import no.skjold.app.ui.rememberHengsel
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.cast.CastButton
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.party.PartyNotice
import no.skjold.app.screens.party.PartyPlayerChip
import no.skjold.app.ui.Motion
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Skj
import no.skjold.core.model.ItemType
import no.skjold.core.model.MediaSegment
import no.skjold.core.model.SegmentType
import no.skjold.core.util.formatClock
import no.skjold.player.PartySyncState
import no.skjold.player.PlayerController
import no.skjold.player.PlayerSurface
import no.skjold.player.PlayerUiState
import no.skjold.player.TitleLink
import no.skjold.player.TrickplayPreview
import no.skjold.player.floatAbove
import no.skjold.player.titleLinks
import kotlin.math.abs
import kotlin.math.roundToInt
import androidx.compose.ui.res.stringResource

// Spilleren i full skjerm på telefon og nettbrett, som på iPhone og iPad (CustomPlayerView.swift):
// Øverst: ⌄ (minimer: lukker vinduet uten å stoppe, MiniPlayer.kt), tittel + «S3 • E1 • Serie • 39 minutter»,
// «Se sammen»-brikken, Chromecast og lukk (✕ stopper).
// Midten: til start / spill-pause / neste episode i runde knapper.
// Nederst: «Spillekø», undertekster + innstillinger, gull tidslinje med medgått / gjenstående tid, ⌄ for å minimere
// (sveip ned på videoen eller tilbaketasten gjør det samme). Dobbelttrykk på sidene spoler 15 s (hvert ekstra trykk
// legger til 15 s).
// «Hopp over intro» som hvit kapsel over tidslinjen. «Spillekø» (bare episoder): sveip opp eller trykk «Spillekø».
// «Neste episode»: kortet kommer når rulleteksten starter, og de siste ~10 sekundene tar «Etter avspilling» over
// med nedtellingen (PostPlayView.kt). Arkene (undertekster, lyd, kvalitet, hastighet) i PlayerSheets.kt.
// Der Apple har glass, har Android Material 3 Expressive i Skjold-fargene.

private const val DOUBLE_TAP_SKIP = 15.0

private data class SeekFeedback(val forward: Boolean, val seconds: Int)

@Composable
fun PlayerScreen(itemId: String, startPosition: Double?, offline: Boolean, navigator: Navigator, partyCode: String? = null) {
    val context = LocalContext.current
    val regular = LocalConfiguration.current.smallestScreenWidthDp >= 600
    // Brettbare telefoner: i bordstilling ligger bildet over hengselen og kontrollene under, og de skjules ikke.
    val hengsel = rememberHengsel()
    val bordstilling = hengsel.bordstilling
    // Bordstilling (som YouTube): rull til spillekøen på nedre halvdel i stedet for å legge den over bildet.
    val bordScroll = rememberScrollState()
    // Liggende låses bare på vanlige telefoner. Nettbrett, Chromebook og brettbare følger vinduet (Googles råd for store
    // skjermer), så bordstilling og delt skjerm virker.
    val lockLandscape = !regular && !hengsel.finnes && context.findActivity()?.isInMultiWindowMode != true
    ImmersiveLandscape(lockLandscape)
    val portrait = LocalConfiguration.current.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT
    var ready by remember(itemId) { mutableStateOf(!lockLandscape || !portrait) }
    LaunchedEffect(itemId, lockLandscape, portrait) {
        if (lockLandscape && portrait) kotlinx.coroutines.delay(850)
        ready = true
    }
    if (!ready && lockLandscape && portrait) {
        // Enkelte vindusmoduser ignorerer rotasjonsønsket. Unngå at spilleren blir stående svart.
        Box(Modifier.fillMaxSize().background(Color.Black))
        return
    }
    val app = context.applicationContext as Application
    val session = remember { MiniPlayer.acquire(app) }
    val controller = session.controller
    LaunchedEffect(itemId) { session.loadOnce(itemId, startPosition, offline) }
    val state by controller.state.collectAsStateWithLifecycle()

    // Spillerskjermen forsvinner: stoppes, med mindre den ble minimert (minispilleren tar over).
    DisposableEffect(session) {
        session.exitFullscreen = { navigator.back() }
        onDispose {
            MiniPlayer.screenGone(session, context.findActivity()?.isChangingConfigurations == true)
        }
    }

    // «Se sammen»: følg rommet (åpnet fra rommet med ?party=). «Slutt å følge» gjelder til spilleren lukkes.
    var followParty by rememberSaveable(partyCode) { mutableStateOf(partyCode != null) }
    LaunchedEffect(partyCode, followParty) {
        // Fra minispilleren uten ?party= beholdes rommet den fulgte.
        if (partyCode != null || !followParty) session.followParty(partyCode?.takeIf { followParty })
    }
    val party by session.party.collectAsStateWithLifecycle()
    val partyUi = party?.ui?.collectAsStateWithLifecycle()?.value
    val partySnap = party?.session?.state?.collectAsStateWithLifecycle()?.value
    var notice by remember { mutableStateOf<String?>(null) }
    var noticeSeq by remember { mutableIntStateOf(0) }
    var noticeIcon by remember { mutableStateOf<ImageVector?>(Icons.Rounded.Groups) }
    fun flash(text: String, icon: ImageVector? = Icons.Rounded.Groups) {
        notice = text
        noticeIcon = icon
        noticeSeq++
    }
    LaunchedEffect(party) { party?.notices?.collect { flash(it) } }
    LaunchedEffect(noticeSeq) {
        if (notice != null) {
            delay(3_500)
            notice = null
        }
    }
    // Rommet er stengt / vi er fjernet: slutt å følge og si fra.
    val roomGone = stringResource(R.string.party_room_gone)
    LaunchedEffect(partySnap?.closed, partySnap?.error) {
        if (partySnap != null && (partySnap.closed != null || partySnap.error != null)) {
            followParty = false
            session.followParty(null)
            flash(partySnap.closed ?: partySnap.error ?: roomGone)
        }
    }
    val partyRoom = partyUi?.takeIf { it.onItem }?.room
    val follower = partyRoom != null && !partyRoom.isHost
    val chipRoom = partyUi?.room
    val chipState = partyUi?.state ?: PartySyncState.Waiting

    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { controller.pause() }

    val reduced = rememberReducedMotion()
    val scope = rememberCoroutineScope()
    val view = LocalView.current

    var controlsVisible by remember { mutableStateOf(true) }
    var interaction by remember { mutableIntStateOf(0) }
    var sheet by remember { mutableStateOf<PlayerSheetPage?>(null) }
    var queueOpen by remember { mutableStateOf(false) }
    var queueDrag by remember { mutableFloatStateOf(0f) }
    var scrubbing by remember { mutableStateOf(false) }
    var seekFeedback by remember { mutableStateOf<SeekFeedback?>(null) }

    fun showControls() {
        controlsVisible = true
        interaction++
    }

    fun minimize() {
        MiniPlayer.minimize()
        navigator.back()
    }

    fun close() {
        MiniPlayer.close()
        navigator.back()
    }

    fun openQueue() {
        if (state.queue.isEmpty()) return
        sheet = null
        queueDrag = 0f
        queueOpen = true
        showControls()
    }

    fun closeQueue() {
        queueOpen = false
        queueDrag = 0f
        interaction++
    }

    /** Tittelen (serie, sesong, episode eller film): spilleren krymper til minispilleren, og siden åpnes bak. */
    fun openFromTitle(id: String) {
        MiniPlayer.minimize()
        navigator.openFromPlayer(id)
    }

    // Skjul kontrollene etter 4 s mens det spilles (ikke med arket eller køen åpen, eller mens man drar).
    LaunchedEffect(controlsVisible, state.isPlaying, interaction, sheet, queueOpen, scrubbing, bordstilling) {
        if (controlsVisible && state.isPlaying && sheet == null && !queueOpen && !scrubbing && !bordstilling) {
            delay(4_000)
            controlsVisible = false
        }
    }
    // På pause: kontrollene blir stående.
    LaunchedEffect(state.isPlaying, state.isBuffering, state.loading) {
        if (!state.isPlaying && !state.isBuffering && !state.loading) controlsVisible = true
    }
    // Køen ble tom (film, annen serie): lukk den.
    LaunchedEffect(state.queue.isEmpty()) { if (state.queue.isEmpty() && queueOpen) closeQueue() }
    // Helsiden tar over: lukk køen og arket, så spilleren er ryddig når siden sveipes bort.
    var postPlaySeen by remember(state.itemId) { mutableStateOf(false) }
    LaunchedEffect(state.postPlay != null) {
        if (state.postPlay != null) {
            postPlaySeen = true
            sheet = null
            queueOpen = false
        }
    }
    // Ferdig uten noe mer å spille (og uten helsiden): lukk spilleren.
    LaunchedEffect(state.ended, state.nextEpisode, state.postPlay) {
        if (state.ended && state.nextEpisode == null && state.postPlay == null && !postPlaySeen) close()
    }

    BackHandler {
        when {
            sheet != null -> sheet = null
            state.postPlay != null -> {
                controller.closePostPlay()
                showControls()
            }
            queueOpen -> closeQueue()
            else -> minimize()
        }
    }

    // Dobbelttrykk på venstre / høyre side: 15 s (hvert ekstra trykk legger til 15 s, som YouTube).
    val tapState = remember { TapState() }
    fun doubleTapSkip(side: Int, continuing: Boolean) {
        val base = if (continuing) tapState.streakTarget ?: state.positionSec else state.positionSec
        val upper = (state.durationSec - 1).coerceAtLeast(0.0)
        val target = (base + DOUBLE_TAP_SKIP * side).coerceIn(0.0, upper)
        controller.seekTo(target)
        tapState.streakTarget = target
        tapState.streakSide = side
        tapState.streakUntil = System.currentTimeMillis() + 800
        val previous = seekFeedback
        val seconds = if (continuing && previous?.forward == (side > 0)) previous.seconds + DOUBLE_TAP_SKIP.toInt() else DOUBLE_TAP_SKIP.toInt()
        seekFeedback = SeekFeedback(side > 0, seconds)
        view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        tapState.feedbackJob?.cancel()
        tapState.feedbackJob = scope.launch {
            delay(800)
            seekFeedback = null
            tapState.streakTarget = null
        }
    }

    fun handleTap(x: Float, width: Float) {
        // Et trykk i spilleren betyr at noen ser på («Neste episode»-telleren starter på null).
        controller.noteUserActivity()
        if (queueOpen) {
            closeQueue()
            return
        }
        val side = if (x < width * 0.35f) -1 else if (x > width * 0.65f) 1 else 0
        val now = System.currentTimeMillis()
        val inStreak = side != 0 && side == tapState.streakSide && now < tapState.streakUntil
        val isDouble = side != 0 && side == tapState.lastSide && now - tapState.lastTime < 350
        tapState.lastSide = side
        tapState.lastTime = now
        if (inStreak || isDouble) {
            tapState.pending?.cancel()
            tapState.pending = null
            doubleTapSkip(side, inStreak)
            return
        }
        // Ett trykk viser / skjuler kontrollene – på sidene først når vinduet for dobbelttrykk er over.
        tapState.pending?.cancel()
        tapState.pending = scope.launch {
            if (side != 0) delay(300)
            if (controlsVisible) controlsVisible = false else showControls()
        }
    }

    /** Bare tydelig loddrette sveip: opp = «Spillekø», ned = skjul køen eller minimer spilleren. */
    fun handleSwipe(dx: Float, dy: Float, density: Float) {
        if (abs(dy) <= abs(dx) * 1.4f || abs(dy) <= 50 * density) return
        when {
            dy < 0 && !queueOpen && bordstilling -> scope.launch { bordScroll.animateScrollTo(bordScroll.maxValue) }
            dy < 0 && !queueOpen -> openQueue()
            dy > 0 && queueOpen -> closeQueue()
            dy > 90 * density && sheet == null && state.postPlay == null -> minimize()
        }
    }

    val onTap by rememberUpdatedState(::handleTap)
    val onSwipe by rememberUpdatedState(::handleSwipe)

    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .background(Color.Black),
    ) {
        // Bordstilling: bildet glir opp og fyller bare delen over hengselen; brettes telefonen flat, glir det ned igjen.
        val fullHeight = maxHeight
        val videoHeight by animateDpAsState(
            if (bordstilling) hengsel.topp else fullHeight,
            if (reduced) snap<Dp>() else Motion.spring<Dp>(),
            label = "bilde-hoyde",
        )
        val videoArea = Modifier.fillMaxWidth().height(videoHeight)
        PlayerSurface(controller.player, videoArea)

        // Trykk viser / skjuler kontrollene, dobbelttrykk på sidene spoler, sveip opp / ned (bare på bildet).
        Box(
            videoArea
                .pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        var last = down.position
                        var moved = false
                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            last = change.position
                            if ((last - down.position).getDistance() > viewConfiguration.touchSlop) moved = true
                            if (!change.pressed) break
                        }
                        if (moved) {
                            onSwipe(last.x - down.position.x, last.y - down.position.y, density)
                        } else {
                            onTap(down.position.x, size.width.toFloat())
                        }
                    }
                },
        )

        seekFeedback?.let { Box(videoArea) { SeekFeedbackView(it) } }

        if ((state.loading || state.isBuffering) && state.error == null) {
            Box(videoArea) {
                BufferingIndicator(Modifier.align(Alignment.Center).offset(y = if (controlsVisible && !bordstilling) 70.dp else 0.dp))
            }
        }

        AnimatedVisibility(
            (controlsVisible || bordstilling) && !queueOpen,
            // Kontrollene kommer inn med inn-kurven og går raskere ut med ut-kurven.
            enter = fadeIn(tween(Motion.MEDIUM, easing = Motion.EaseOut)),
            exit = fadeOut(tween(Motion.MEDIUM_EXIT, easing = Motion.EaseOut)),
            modifier = Modifier.fillMaxSize(),
        ) {
            Controls(
                hengsel = if (bordstilling) hengsel else null,
                bordScroll = bordScroll,
                state = state,
                controller = controller,
                regular = regular,
                follower = follower,
                partyChip = if (chipRoom != null) {
                    {
                        PartyPlayerChip(
                            chipRoom,
                            chipState,
                            onRoom = { close(); navigator.partyRoom(chipRoom.code) },
                            onStopFollowing = {
                                followParty = false
                                session.followParty(null)
                                flash("Du følger ikke lenger rommet")
                            },
                        )
                    }
                } else {
                    null
                },
                onMinimize = ::minimize,
                onClose = ::close,
                onOpen = ::openFromTitle,
                onQueue = {
                    // Bordstilling: køen står allerede under kontrollene – rull ned til den.
                    if (bordstilling) scope.launch { bordScroll.animateScrollTo(bordScroll.maxValue) } else openQueue()
                },
                onSheet = { sheet = it },
                onScrubbing = { scrubbing = it },
                onInteract = { interaction++ },
            )
        }

        // «Hopp over intro» og «Neste episode» glir inn fra høyre og følger kontrollene opp og ned.
        // I bordstilling står de nederst til høyre i bildet, rett over hengselen.
        val overlayBottom by animateDpAsState(
            when {
                bordstilling -> fullHeight - hengsel.topp + 16.dp
                controlsVisible -> 150.dp
                else -> 40.dp
            },
            Motion.spring(),
            label = "overlay-bottom",
        )
        val overlayEnter = if (reduced) fadeIn(tween(Motion.MICRO)) else slideInHorizontally(Motion.enter()) { it / 3 } + fadeIn(Motion.enter())
        val overlayExit = if (reduced) fadeOut(tween(Motion.MICRO)) else slideOutHorizontally(Motion.exit()) { it / 3 } + fadeOut(Motion.exit())
        val gutter = if (regular) 40.dp else 20.dp

        val skip = state.skipSegment
        var lastSkipType by remember { mutableStateOf(skip?.type) }
        if (skip != null) lastSkipType = skip.type
        AnimatedVisibility(
            skip != null && !state.showNextCard && !queueOpen && state.postPlay == null,
            enter = overlayEnter,
            exit = overlayExit,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .safeDrawingPadding()
                .padding(end = gutter, bottom = overlayBottom),
        ) {
            SkipPill(
                when (lastSkipType) {
                    SegmentType.RECAP -> "Hopp over sammendrag"
                    SegmentType.COMMERCIAL -> "Hopp over reklame"
                    else -> "Hopp over intro"
                },
            ) { controller.skipSegment() }
        }

        // Kortet beholder siste innhold mens det glir ut (nextEpisode kan allerede være borte).
        val nextShown = state.showNextCard && state.nextEpisode != null && !queueOpen && state.postPlay == null
        var nextState by remember { mutableStateOf(state) }
        if (nextShown) nextState = state
        AnimatedVisibility(
            nextShown,
            enter = overlayEnter,
            exit = overlayExit,
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .safeDrawingPadding()
                .padding(end = gutter, bottom = overlayBottom),
        ) {
            NextEpisodeCard(
                nextState,
                postPlayMode = party == null,
                compact = !regular,
                onPlay = { controller.playNextFromCard(tv = false) },
                onClose = { controller.dismissNext() },
            )
        }

        // «Spillekø»: bildet forsvinner bak svart, kontrollene skjules og køen står nederst. Trykk i det svarte lukker.
        AnimatedVisibility(queueOpen, enter = fadeIn(tween(Motion.MEDIUM, easing = Motion.EaseOut)), exit = fadeOut(tween(Motion.MEDIUM_EXIT, easing = Motion.EaseOut)), modifier = Modifier.fillMaxSize()) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.96f))
                    .pointerInput(Unit) {
                        awaitEachGesture {
                            val down = awaitFirstDown()
                            var last = down.position
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                last = change.position
                                if (!change.pressed) break
                            }
                            val dy = last.y - down.position.y
                            if ((last - down.position).getDistance() <= viewConfiguration.touchSlop || dy > 50 * density) closeQueue()
                        }
                    },
            )
        }
        AnimatedVisibility(
            queueOpen,
            enter = if (reduced) fadeIn() else slideInVertically(Motion.enter()) { it } + fadeIn(Motion.enter()),
            exit = if (reduced) fadeOut() else slideOutVertically(Motion.exit()) { it } + fadeOut(Motion.exit()),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            PlayQueuePanel(
                state,
                cardWidth = if (regular) 157.dp else 150.dp,
                gutter = if (regular) 24.dp else 20.dp,
                onSelect = { item ->
                    if (item.id != state.itemId) controller.playFromQueue(item)
                    closeQueue()
                },
                modifier = Modifier
                    .safeDrawingPadding()
                    .offset { IntOffset(0, queueDrag.roundToInt()) }
                    .pointerInput(Unit) {
                        // Dra «Spillekø» ned: panelet følger fingeren og lukkes etter et stykke.
                        detectVerticalDragGestures(
                            onDragEnd = { if (queueDrag > 70 * density) closeQueue() else queueDrag = 0f },
                            onDragCancel = { queueDrag = 0f },
                            onVerticalDrag = { _, dy -> queueDrag = (queueDrag + dy).coerceAtLeast(0f) },
                        )
                    },
            )
        }

        // Kort beskjed øverst («Hastighet 1,5×», «Se sammen»-beskjeder).
        PartyNotice(
            notice,
            icon = noticeIcon,
            modifier = Modifier
                .align(Alignment.TopCenter)
                .safeDrawingPadding()
                .padding(top = 64.dp),
        )

        state.error?.let { err ->
            Box(videoArea) { ErrorCard(err, onRetry = { controller.retry() }, onClose = ::close, modifier = Modifier.align(Alignment.Center)) }
        }

        // «Etter avspilling»: helsiden over alt annet (videoen står på pause bak).
        val postPlay = state.postPlay
        var lastPostPlay by remember { mutableStateOf(postPlay) }
        if (postPlay != null) lastPostPlay = postPlay
        AnimatedVisibility(
            postPlay != null,
            enter = if (reduced) fadeIn() else slideInVertically(Motion.enter()) { it } + fadeIn(Motion.enter()),
            exit = if (reduced) fadeOut() else slideOutVertically(Motion.exit()) { it } + fadeOut(Motion.exit()),
        ) {
            lastPostPlay?.let { content ->
                PostPlayView(
                    content,
                    onReplay = { controller.replayFromPostPlay() },
                    onPlayNext = { controller.playNextFromPostPlay() },
                    onPlay = { controller.playFromPostPlay(it) },
                    onDismiss = {
                        controller.closePostPlay()
                        showControls()
                    },
                    onClosePlayer = ::close,
                )
            }
        }

        // «Undertekster» / «Innstillinger»: svart kort nederst i midten som fjærer opp.
        val sheetPage = sheet
        var lastSheet by remember { mutableStateOf(sheetPage) }
        if (sheetPage != null) lastSheet = sheetPage
        AnimatedVisibility(
            sheetPage != null,
            enter = if (reduced) fadeIn() else slideInVertically(Motion.enter()) { it } + fadeIn(Motion.enter()),
            exit = if (reduced) fadeOut() else slideOutVertically(Motion.exit()) { it } + fadeOut(Motion.exit()),
        ) {
            lastSheet?.let { page ->
                PlayerSheetCard(
                    state,
                    controller,
                    root = page,
                    onSpeed = { speed ->
                        if (controller.setSpeed(speed)) flash("Hastighet ${formatSpeed(speed)}", Icons.Rounded.Speed) else flash("Hastigheten følger rommet i «Se sammen»")
                    },
                    onClose = { sheet = null },
                )
            }
        }
    }
}

/** Dobbelttrykkene (ikke tilstand som tegnes). */
private class TapState {
    var lastSide = 0
    var lastTime = 0L
    var pending: Job? = null
    var streakSide = 0
    var streakUntil = 0L
    var streakTarget: Double? = null
    var feedbackJob: Job? = null
}

@Composable
private fun Controls(
    hengsel: Hengsel?,
    bordScroll: ScrollState,
    state: PlayerUiState,
    controller: PlayerController,
    regular: Boolean,
    follower: Boolean,
    partyChip: (@Composable () -> Unit)?,
    onMinimize: () -> Unit,
    onClose: () -> Unit,
    onOpen: (String) -> Unit,
    onQueue: () -> Unit,
    onSheet: (PlayerSheetPage) -> Unit,
    onScrubbing: (Boolean) -> Unit,
    onInteract: () -> Unit,
) {
    if (hengsel != null) {
        // Bordstilling, som YouTube på brettbare telefoner: telefonen står av seg selv som en liten bærbar, bildet er
        // alene over hengselen, og alt annet ligger på nedre halvdel og skjules aldri. Øverst under hengselen
        // tidslinjen (miniatyren ved spoling vises over den, i bildet), så tittelen, avspillingsknappene og valgene.
        // Under dem står spillekøen: rull ned for å se hva som kommer, mens bildet går videre over.
        val gutter = if (regular) 40.dp else 20.dp
        Column(Modifier.fillMaxSize()) {
            Spacer(Modifier.height(hengsel.bunn))
            Box(
                Modifier
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                    .padding(horizontal = gutter)
                    .padding(top = 12.dp),
            ) {
                Timeline(state, controller, regular, onScrubbing)
            }
            Column(
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(bordScroll)
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
                    .padding(top = 14.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Box(Modifier.padding(horizontal = gutter)) { TopBar(state, regular, partyChip, onMinimize, onClose, onOpen) }
                Transport(state, controller, regular, follower, onInteract, small = !regular)
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = gutter),
                    horizontalArrangement = Arrangement.spacedBy(30.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (state.queue.isNotEmpty()) QueueButton(onQueue)
                    Spacer(Modifier.weight(1f))
                    PlainIconButton(Icons.Rounded.ClosedCaption, "Undertekster", { onSheet(PlayerSheetPage.Subtitles); onInteract() })
                    PlainIconButton(Icons.Rounded.Settings, "Innstillinger", { onSheet(PlayerSheetPage.Settings); onInteract() })
                }
                if (state.queue.isNotEmpty()) {
                    PlayQueuePanel(
                        state,
                        cardWidth = if (regular) 157.dp else 150.dp,
                        gutter = gutter,
                        onSelect = { item -> if (item.id != state.itemId) controller.playFromQueue(item) },
                        modifier = Modifier.padding(top = 6.dp),
                    )
                }
            }
        }
        return
    }
    Box(Modifier.fillMaxSize()) {
        // Myke skygger, så de hvite kontrollene er lesbare på lys video.
        Box(
            Modifier
                .fillMaxWidth()
                .height(160.dp)
                .align(Alignment.TopCenter)
                .background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.75f), Color.Transparent))),
        )
        Box(
            Modifier
                .fillMaxWidth()
                .height(220.dp)
                .align(Alignment.BottomCenter)
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.8f)))),
        )
        Column(
            Modifier
                .fillMaxSize()
                .safeDrawingPadding()
                .padding(horizontal = if (regular) 40.dp else 20.dp)
                .padding(top = 18.dp, bottom = 8.dp),
        ) {
            TopBar(state, regular, partyChip, onMinimize, onClose, onOpen)
            Spacer(Modifier.weight(1f))
            Transport(state, controller, regular, follower, onInteract)
            Spacer(Modifier.weight(1f))
            BottomBar(state, controller, regular, onMinimize, onQueue, onSheet, onScrubbing, onInteract)
        }
    }
}

@Composable
private fun TopBar(
    state: PlayerUiState,
    regular: Boolean,
    partyChip: (@Composable () -> Unit)?,
    onMinimize: () -> Unit,
    onClose: () -> Unit,
    onOpen: (String) -> Unit,
) {
    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        // ⌄ oppe til venstre: lukk vinduet, men la avspillingen gå videre i minispilleren
        PlainIconButton(Icons.Rounded.KeyboardArrowDown, "Minimer spilleren", onMinimize, iconSize = 30.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val links = if (state.offline) null else state.titleLinks()
            val headlineStyle = TextStyle(fontSize = if (regular) 26.sp else 20.sp, fontWeight = FontWeight.Bold, color = Color.White)
            val episode = state.itemType == ItemType.EPISODE
            // Filmnavnet er en lenke til filmen, episodenavnet en lenke til episoden (serien og koden står i linja under).
            val headline = if (episode) state.itemTitle.ifBlank { state.title } else state.itemTitle.ifBlank { state.title }
            if (links != null) {
                val link = if (episode) TitleLink(headline, state.itemId, "episoden $headline") else links.title
                TitleLinkText(link, headlineStyle, maxLines = 2, onOpen = onOpen)
            } else {
                Text(headline, style = headlineStyle, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            DetailLine(state, links, onOpen)
            if (partyChip != null) {
                Box(Modifier.padding(top = 4.dp)) { partyChip() }
            }
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(if (regular) 34.dp else 22.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Chromecast: et valgt apparat tar over avspillingen der den er.
            CastButton(Modifier.size(40.dp))
            PlainIconButton(Icons.Rounded.Close, "Lukk", onClose)
        }
    }
}

/** «S3 • E9 • Doc • 43 minutter» (sesong, episode og serie er lenker) eller «2019 • 15 • 112 minutter». */
@Composable
private fun DetailLine(state: PlayerUiState, links: no.skjold.player.TitleLinks?, onOpen: (String) -> Unit) {
    val style = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White.copy(alpha = 0.6f))
    val runtime = state.runtimeSec ?: state.durationSec.takeIf { it > 0 }
    val minutes = runtime?.let { "${(it / 60).roundToInt()} minutter" }
    if (state.itemType == ItemType.EPISODE) {
        val parts = mutableListOf<@Composable () -> Unit>()
        if (links != null) {
            links.season?.let { l -> parts.add { TitleLinkText(l, style, onOpen = onOpen) } }
            links.episode?.let { l -> parts.add { TitleLinkText(l, style, onOpen = onOpen) } }
            if (state.showTitle != null) parts.add { TitleLinkText(links.title, style, onOpen = onOpen) }
        } else {
            state.seasonNumber?.let { s -> parts.add { Text("S$s", style = style) } }
            state.episodeNumber?.let { e -> parts.add { Text("E$e", style = style) } }
            state.showTitle?.let { t -> parts.add { Text(t, style = style, maxLines = 1) } }
        }
        minutes?.let { m -> parts.add { Text(m, style = style, maxLines = 1) } }
        if (parts.isEmpty()) return
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            parts.forEachIndexed { index, part ->
                if (index > 0) Text("•", style = style)
                part()
            }
        }
    } else {
        val line = listOfNotNull(state.year?.toString(), state.officialRating, minutes).joinToString(" • ")
        if (line.isNotEmpty()) Text(line, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun Transport(
    state: PlayerUiState,
    controller: PlayerController,
    regular: Boolean,
    follower: Boolean,
    onInteract: () -> Unit,
    /** Bordstilling på telefon: litt mindre knapper, så alt får plass under hengselen. */
    small: Boolean = false,
) {
    val side = if (small) 48.dp else 58.dp
    Row(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(if (regular) 52.dp else 36.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RoundControl(Icons.Rounded.SkipPrevious, "Til start", side) {
            controller.seekTo(0.0)
            onInteract()
        }
        RoundControl(
            if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
            if (state.isPlaying) "Pause" else "Spill av",
            if (small) 62.dp else 74.dp,
        ) {
            controller.togglePlayPause()
            onInteract()
        }
        val hasNext = state.nextEpisode != null && !follower
        RoundControl(Icons.Rounded.SkipNext, "Neste episode", side, enabled = hasNext) { controller.playNext() }
    }
}

@Composable
private fun BottomBar(
    state: PlayerUiState,
    controller: PlayerController,
    regular: Boolean,
    onMinimize: () -> Unit,
    onQueue: () -> Unit,
    onSheet: (PlayerSheetPage) -> Unit,
    onScrubbing: (Boolean) -> Unit,
    onInteract: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(30.dp), verticalAlignment = Alignment.CenterVertically) {
            if (state.queue.isNotEmpty()) QueueButton(onQueue)
            Spacer(Modifier.weight(1f))
            PlainIconButton(Icons.Rounded.ClosedCaption, "Undertekster", { onSheet(PlayerSheetPage.Subtitles); onInteract() })
            PlainIconButton(Icons.Rounded.Settings, "Innstillinger", { onSheet(PlayerSheetPage.Settings); onInteract() })
        }
        Timeline(state, controller, regular, onScrubbing)
        Box(
            Modifier
                .size(60.dp, 28.dp)
                .clickable(role = Role.Button, onClickLabel = "Minimer spilleren", onClick = onMinimize),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Minimer spilleren", tint = Color.White.copy(alpha = 0.75f), modifier = Modifier.size(26.dp))
        }
    }
}

/** Liten kapsel «⌃ Spillekø» nederst til venstre (det samme som å sveipe opp). */
@Composable
private fun QueueButton(onClick: () -> Unit) {
    FilledTonalButton(
        onClick = onClick,
        modifier = Modifier.height(38.dp),
        contentPadding = PaddingValues(horizontal = 15.dp),
        colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color.Black.copy(alpha = 0.35f), contentColor = Color.White),
    ) {
        Icon(Icons.Rounded.KeyboardArrowUp, contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(7.dp))
        Text("Spillekø", style = MaterialTheme.typography.titleSmall, color = Color.White)
    }
}

@Composable
private fun Timeline(state: PlayerUiState, controller: PlayerController, regular: Boolean, onScrubbing: (Boolean) -> Unit) {
    var scrub by remember { mutableStateOf<Double?>(null) }
    val duration = state.durationSec.coerceAtLeast(1.0)
    val time = scrub ?: state.positionSec
    val textStyle = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Medium, color = Color.White.copy(alpha = 0.9f), fontFeatureSettings = "tnum")
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(18.dp)) {
        Text(formatClock(time), style = textStyle, modifier = Modifier.widthIn(min = 56.dp))
        Box(Modifier.weight(1f)) {
            PlayerScrubber(
                value = (time / duration).toFloat().coerceIn(0f, 1f),
                segments = state.segments,
                duration = duration,
                onChanged = { fraction ->
                    if (scrub == null) onScrubbing(true)
                    scrub = fraction * duration
                },
                onEnded = { fraction ->
                    controller.seekTo(fraction * duration)
                    scrub = null
                    onScrubbing(false)
                },
            )
            // Mens man drar: trickplay-miniatyren over tommelen; spolingen skjer når man slipper.
            val dragged = scrub
            val trickplay = state.trickplay
            if (dragged != null && trickplay != null) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .floatAbove((dragged / duration).toFloat(), 4.dp)
                        .background(Color.Black.copy(alpha = 0.75f), RoundedCornerShape(12.dp))
                        .padding(5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    TrickplayPreview(trickplay, dragged, if (regular) 240.dp else 170.dp)
                    Text(formatClock(dragged), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                }
            }
        }
        Text(
            "-" + formatClock((duration - time).coerceAtLeast(0.0)),
            style = textStyle,
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
            modifier = Modifier.widthIn(min = 64.dp),
        )
    }
}

/**
 * Gull fremdrift med hvit knott; dra hvor som helst for å spole. Intro og sammendrag som lilla, rulletekst som rosa og
 * reklame som blågrønne soner på sporet (som web og Apple).
 */
@Composable
fun PlayerScrubber(
    value: Float,
    onChanged: (Double) -> Unit,
    onEnded: (Double) -> Unit,
    modifier: Modifier = Modifier,
    segments: List<MediaSegment> = emptyList(),
    duration: Double = 0.0,
) {
    var dragging by remember { mutableStateOf(false) }
    val trackHeight by animateDpAsState(if (dragging) 8.dp else 6.dp, tween(150), label = "scrub-track")
    val knob by animateDpAsState(if (dragging) 30.dp else 26.dp, tween(150), label = "scrub-knob")
    val accent = Skj.colors.accent
    val zones = if (duration > 0) {
        segments.filter {
            it.end > it.start && it.type in setOf(SegmentType.INTRO, SegmentType.RECAP, SegmentType.CREDITS, SegmentType.COMMERCIAL)
        }
    } else {
        emptyList()
    }
    val onChange by rememberUpdatedState(onChanged)
    val onEnd by rememberUpdatedState(onEnded)
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .height(34.dp)
            .semantics { contentDescription = "Tidslinje ${(value * 100).roundToInt()} prosent" }
            .pointerInput(Unit) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    down.consume()
                    dragging = true
                    val width = size.width.toFloat().coerceAtLeast(1f)
                    var x = down.position.x
                    onChange((x / width).coerceIn(0f, 1f).toDouble())
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                        change.consume()
                        x = change.position.x
                        if (!change.pressed) break
                        onChange((x / width).coerceIn(0f, 1f).toDouble())
                    }
                    dragging = false
                    onEnd((x / width).coerceIn(0f, 1f).toDouble())
                }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        val width = maxWidth
        Canvas(Modifier.fillMaxWidth().height(trackHeight)) {
            val h = size.height
            val r = androidx.compose.ui.geometry.CornerRadius(h / 2, h / 2)
            drawRoundRect(Color.White.copy(alpha = 0.28f), cornerRadius = r)
            drawRoundRect(accent, size = Size(size.width * value, h), cornerRadius = r)
            zones.forEach { seg ->
                val a = size.width * (seg.start / duration).toFloat().coerceIn(0f, 1f)
                val b = size.width * (seg.end / duration).toFloat().coerceIn(0f, 1f)
                drawRoundRect(zoneColor(seg.type), topLeft = Offset(a, 0f), size = Size((b - a).coerceAtLeast(3.dp.toPx()), h), cornerRadius = r)
            }
        }
        val x = width * value
        Box(
            Modifier
                .offset(x = (x - 13.dp).coerceIn((-2).dp, (width - 24.dp).coerceAtLeast((-2).dp)))
                .size(knob)
                .shadow(4.dp, CircleShape)
                .background(Color.White, CircleShape),
        )
    }
}

private val IntroZone = Color(0xFF8B80F5)
private val CreditsZone = Color(0xFFF06E88)
private val CommercialZone = Color(0xFF26BAAA)

private fun zoneColor(type: String): Color = when (type) {
    SegmentType.CREDITS -> CreditsZone
    SegmentType.COMMERCIAL -> CommercialZone
    else -> IntroZone
}

/** Halvmåne på siden man trykket, med «+15 s» / «−30 s» – tilbakemeldingen for dobbelttrykk. */
@Composable
private fun SeekFeedbackView(feedback: SeekFeedback) {
    BoxWithConstraints(
        Modifier
            .fillMaxSize()
            .semantics {
                contentDescription = if (feedback.forward) "Spoler ${feedback.seconds} sekunder frem" else "Spoler ${feedback.seconds} sekunder tilbake"
            },
    ) {
        val w = maxWidth * 0.4f
        Box(
            Modifier
                .align(if (feedback.forward) Alignment.CenterEnd else Alignment.CenterStart)
                .width(w)
                .fillMaxHeight()
                .clipToBounds(),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(Modifier.fillMaxSize()) {
                val ellipseW = size.width * 2
                val ellipseH = size.height * 1.3f
                val left = if (feedback.forward) 0f else -size.width
                drawOval(Color.White.copy(alpha = 0.14f), topLeft = Offset(left, (size.height - ellipseH) / 2), size = Size(ellipseW, ellipseH))
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(
                    Icons.Rounded.Replay,
                    contentDescription = null,
                    tint = Color.White,
                    modifier = Modifier
                        .size(40.dp)
                        .graphicsLayer { if (feedback.forward) scaleX = -1f },
                )
                AnimatedContent(
                    feedback.seconds,
                    transitionSpec = { (fadeIn(tween(120)) + scaleIn(tween(120), 0.9f)) togetherWith (fadeOut(tween(90)) + scaleOut(tween(90), 1.1f)) },
                    label = "seek-seconds",
                ) { seconds ->
                    Text(
                        (if (feedback.forward) "+" else "−") + "$seconds s",
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                }
            }
        }
    }
}

/** Rund knapp midt i spilleren (Material 3 i stedet for glass): mørk sirkel, hvitt symbol. */
@Composable
private fun RoundControl(icon: ImageVector, label: String, size: Dp, enabled: Boolean = true, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    FilledIconButton(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interaction,
        modifier = Modifier
            .size(size)
            .pressScale(interaction, haptikk = false)
            .graphicsLayer { alpha = if (enabled) 1f else 0.45f },
        shape = CircleShape,
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = Color.Black.copy(alpha = 0.45f),
            contentColor = Color.White,
            disabledContainerColor = Color.Black.copy(alpha = 0.45f),
            disabledContentColor = Color.White,
        ),
    ) {
        IkonBytte(icon) { Icon(it, contentDescription = label, modifier = Modifier.size(size * 0.5f)) }
    }
}

/** Hvitt symbol uten flate (ikonene øverst og nederst), 40 × 40. */
@Composable
private fun PlainIconButton(icon: ImageVector, label: String, onClick: () -> Unit, iconSize: Dp = 26.dp) {
    val interaction = remember { MutableInteractionSource() }
    IconButton(onClick = onClick, interactionSource = interaction, modifier = Modifier.size(40.dp).pressScale(interaction, haptikk = false), colors = IconButtonDefaults.iconButtonColors(contentColor = Color.White)) {
        IkonBytte(icon) { Icon(it, contentDescription = label, modifier = Modifier.size(iconSize)) }
    }
}

/** Hvit kapsel: hopp over intro / sammendrag / reklame. */
@Composable
private fun SkipPill(text: String, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = Modifier.shadow(12.dp, CircleShape),
        contentPadding = PaddingValues(horizontal = 26.dp, vertical = 14.dp),
        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
    ) {
        Text(text, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun BufferingIndicator(modifier: Modifier = Modifier) {
    LoadingIndicator(modifier.size(56.dp), color = Color.White)
}

/** «Kan ikke spille av»: feilen midt på skjermen, med «Prøv igjen» og «Lukk». */
@Composable
private fun ErrorCard(message: String, onRetry: () -> Unit, onClose: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        contentColor = Color.White,
        modifier = modifier.widthIn(max = 480.dp).padding(24.dp),
    ) {
        Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(Icons.Rounded.Warning, contentDescription = null, tint = Skj.colors.accent, modifier = Modifier.size(34.dp))
            Text("Kan ikke spille av", fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Text(message, fontSize = 15.sp, color = Color.White.copy(alpha = 0.7f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = onRetry, colors = ButtonDefaults.buttonColors(containerColor = Skj.colors.accent, contentColor = Skj.colors.onAccent)) {
                    Text(stringResource(R.string.retry))
                }
                FilledTonalButton(onClick = onClose) { Text(stringResource(R.string.close)) }
            }
        }
    }
}

/** Liggende (bare når [lockLandscape]), skjulte systemlinjer og skjermen på mens spilleren vises. */
@Composable
private fun ImmersiveLandscape(lockLandscape: Boolean) {
    val context = LocalContext.current
    DisposableEffect(Unit) {
        val activity = context.findActivity()
        if (activity == null) {
            onDispose { }
        } else {
            val window = activity.window
            val insets = WindowCompat.getInsetsController(window, window.decorView)
            insets.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            insets.hide(WindowInsetsCompat.Type.systemBars())
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            onDispose {
                insets.show(WindowInsetsCompat.Type.systemBars())
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }
    DisposableEffect(lockLandscape) {
        val activity = context.findActivity()
        if (activity == null || !lockLandscape) {
            onDispose { }
        } else {
            val previousOrientation = activity.requestedOrientation
            activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            onDispose { activity.requestedOrientation = previousOrientation }
        }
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

/**
 * En del av tittelen som lenke: TalkBack leser «Åpne serien Doc» som en knapp, og med mus eller styreflate får den
 * pekerhånd og understrek når pekeren er over.
 */
@Composable
private fun TitleLinkText(link: TitleLink, style: TextStyle, maxLines: Int = 1, onOpen: (String) -> Unit) {
    val id = link.itemId
    if (id == null) {
        Text(link.label, style = style, maxLines = maxLines, overflow = TextOverflow.Ellipsis)
        return
    }
    val interaction = remember { MutableInteractionSource() }
    val hovered by interaction.collectIsHoveredAsState()
    Text(
        link.label,
        style = style,
        maxLines = maxLines,
        overflow = TextOverflow.Ellipsis,
        textDecoration = if (hovered) TextDecoration.Underline else null,
        modifier = Modifier
            .pointerHoverIcon(PointerIcon.Hand)
            .hoverable(interaction)
            .clickable(interactionSource = interaction, indication = null, role = Role.Button, onClickLabel = link.accessibilityLabel) { onOpen(id) }
            .semantics { contentDescription = link.accessibilityLabel },
    )
}
