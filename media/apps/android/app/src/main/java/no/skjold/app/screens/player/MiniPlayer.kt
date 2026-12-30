package no.skjold.app.screens.player

import no.skjold.app.ui.IkonBytte
import no.skjold.app.ui.pressScale
import android.app.Application
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Forward10
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.ui.AspectRatioFrameLayout
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import no.skjold.app.cast.CastController
import no.skjold.app.cast.CastHandoff
import no.skjold.app.cast.CastMiniController
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.Motion
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.model.ItemType
import no.skjold.player.PartySync
import no.skjold.player.PlayerController
import no.skjold.player.PlayerSurface
import no.skjold.player.PlayerUiState

// Minispilleren (som Apple, MiniPlayer.swift): ⌄ oppe til venstre i spilleren, ⌄ nederst, et sveip ned på videoen eller
// tilbaketasten lukker spillervinduet uten å stoppe. Den samme avspillingen (PlayerController og ExoPlayer) lever videre i
// [MiniPlayer], og en minispiller står nederst i appen over fanelinjen (nettbrett: et kort midt nederst): lite videobilde
// fra den samme spilleren, tittel (serie · SxEy), fremdrift, spill/pause, +10 s og ✕. Trykk på bildet eller tittelen
// (eller sveip opp) åpner spilleren i full skjerm igjen der den var. ✕ stopper og rapporterer posisjonen.
//
// «Neste episode»: helsiden etter avspilling vises ikke mens den er minimert, men kortet og nedtellingen virker, så
// minispilleren går videre til neste episode av seg selv. Er det ikke noe mer å spille, lukkes minispilleren.
// Bare én av minispilleren og Chromecast-minikontrollen vises ([BottomPlayerSlot]).

/** Én avspilling: eier [PlayerController] (og ExoPlayer) så lenge spilleren er åpen eller minimert. */
class PlayerSession internal constructor(app: Application) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val controller = PlayerController(app, scope).also { it.usesPostPlay = true }

    private var loadedKey: String? = null
    private val _party = MutableStateFlow<PartySync?>(null)

    /** «Se sammen»: rommet spilleren følger (null = vanlig avspilling). */
    val party: StateFlow<PartySync?> = _party.asStateFlow()

    /** Full skjerm: lukker spillerskjermen (Chromecast tar over). Null mens den er minimert. */
    var exitFullscreen: (() -> Unit)? = null

    private val cast = CastController.get(app)

    /** Chromecast koblet til mens vi spiller: gi avspillingen videre til TV-en på samme sted og lukk her. */
    private val handoff: () -> CastHandoff? = handoff@{
        val s = controller.state.value
        val id = s.itemId
        if (id == null || s.offline) return@handoff null
        controller.pause()
        val result = CastHandoff(id, s.positionSec, s.selectedSubtitleId.orEmpty(), s.selectedAudioIndex)
        val exit = exitFullscreen
        if (exit != null) exit() else MiniPlayer.close()
        result
    }

    init {
        cast?.localHandoff = handoff
    }

    /** Laster én gang per (tittel, start, offline). Spiller den samme tittelen allerede, fortsetter den uten avbrudd. */
    fun loadOnce(itemId: String, startPosition: Double?, offline: Boolean) {
        val key = "$itemId|$startPosition|$offline"
        if (loadedKey == key) return
        val current = controller.state.value
        if (loadedKey != null && current.itemId == itemId && current.error == null) {
            loadedKey = key
            return
        }
        loadedKey = key
        controller.load(itemId, startPosition, offline)
    }

    /** Følg «Se sammen»-rommet med [code]. Null eller et rom vi ikke er med i: slutt å følge. */
    fun followParty(code: String?) {
        val current = _party.value
        val session = code?.let { Skjold.graph.party.session(it) }
        if (current != null && current.session === session) return
        current?.stop()
        _party.value = session?.let { PartySync(controller, it, scope).also(PartySync::start) }
    }

    internal fun release() {
        if (cast?.localHandoff === handoff) cast.localHandoff = null
        _party.value?.stop()
        _party.value = null
        controller.release()
        scope.cancel()
    }
}

/** Holder avspillingen mens spilleren er åpen eller minimert. Alt her kjører på hovedtråden. */
object MiniPlayer {
    private val _session = MutableStateFlow<PlayerSession?>(null)
    private val _minimized = MutableStateFlow(false)

    /** Avspillingen som er i gang (åpen eller minimert). */
    val session: StateFlow<PlayerSession?> = _session.asStateFlow()

    /** Spillervinduet er lukket uten å stoppe – minispilleren vises. */
    val minimized: StateFlow<Boolean> = _minimized.asStateFlow()

    /** Spillerskjermen åpnes: den samme avspillingen hvis en er i gang (minimert), ellers en ny. */
    fun acquire(app: Application): PlayerSession {
        val session = _session.value ?: PlayerSession(app).also { _session.value = it }
        _minimized.value = false
        session.controller.postPlaySuspended = false
        return session
    }

    /** ⌄ / sveip ned / tilbake: lukker vinduet, men avspillingen fortsetter i minispilleren. */
    fun minimize() {
        val session = _session.value ?: return
        if (session.controller.state.value.postPlay != null) session.controller.closePostPlay()
        session.controller.postPlaySuspended = true
        _minimized.value = true
    }

    /** Spillerskjermen forsvant. Ikke minimert (og ikke bare en konfigurasjonsendring): avspillingen stoppes. */
    fun screenGone(session: PlayerSession, changingConfigurations: Boolean) {
        session.exitFullscreen = null
        if (changingConfigurations || _session.value !== session) return
        if (!_minimized.value) close()
    }

    /** ✕ / ny avspilling et annet sted (direkte-TV): stopper og rapporterer posisjonen. */
    fun close() {
        val session = _session.value ?: return
        _session.value = null
        _minimized.value = false
        session.release()
    }

    /** Fra minispilleren: spilleren i full skjerm igjen, uten avbrudd i avspillingen. */
    fun expand(navigator: Navigator) {
        val session = _session.value ?: return
        val id = session.controller.state.value.itemId ?: return
        val party = session.party.value
        if (party != null) navigator.playParty(id, null, party.code) else navigator.playLocally(id, null)
    }
}

/** Nederst i appen (over fanelinjen): minispilleren hvis spilleren er minimert, ellers Chromecast-minikontrollen. */
@Composable
fun BottomPlayerSlot(navigator: Navigator, modifier: Modifier = Modifier) {
    val session by MiniPlayer.session.collectAsStateWithLifecycle()
    val minimized by MiniPlayer.minimized.collectAsStateWithLifecycle()
    val reduced = rememberReducedMotion()
    val mini = session?.takeIf { minimized }
    AnimatedContent(
        mini,
        transitionSpec = {
            if (reduced) {
                fadeIn(Motion.micro()) togetherWith fadeOut(Motion.micro())
            } else {
                (slideInVertically(Motion.enter()) { it / 2 } + fadeIn(Motion.enter())) togetherWith
                    (slideOutVertically(Motion.exit()) { it / 2 } + fadeOut(Motion.exit()))
            }
        },
        contentAlignment = Alignment.BottomCenter,
        modifier = modifier,
        label = "bottom-player",
    ) { current ->
        if (current != null) {
            MiniPlayerBar(current, navigator)
        } else {
            CastMiniController(onResumeOnPhone = { offer -> navigator.playLocally(offer.itemId, offer.positionSec) })
        }
    }
}

/** Minispilleren: kort med videobildet, tittelen, fremdriften og knappene. */
@Composable
private fun MiniPlayerBar(session: PlayerSession, navigator: Navigator) {
    val controller = session.controller
    val state by controller.state.collectAsStateWithLifecycle()
    val regular = LocalConfiguration.current.smallestScreenWidthDp >= 600
    // Appen i bakgrunnen: pause (som spilleren i full skjerm).
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { controller.pause() }
    // Ferdig uten noe mer å spille: minispilleren lukkes (avspillingen stoppes), som spilleren ellers ville gjort.
    LaunchedEffect(state.ended, state.nextEpisode) {
        if (state.ended && state.nextEpisode == null) MiniPlayer.close()
    }
    val shape = RoundedCornerShape(24.dp)
    Box(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp)
            .padding(bottom = if (regular) 10.dp else 6.dp),
        contentAlignment = Alignment.BottomCenter,
    ) {
        Surface(
            shape = shape,
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            contentColor = Color.White,
            modifier = Modifier
                .then(if (regular) Modifier.widthIn(max = 620.dp) else Modifier)
                .fillMaxWidth()
                .shadow(14.dp, shape, ambientColor = Color.Black.copy(alpha = 0.3f), spotColor = Color.Black.copy(alpha = 0.3f))
                // Sveip opp på minispilleren åpner spilleren igjen
                .pointerInput(Unit) {
                    var total = 0f
                    detectVerticalDragGestures(
                        onDragStart = { total = 0f },
                        onDragEnd = { if (total < -30.dp.toPx()) MiniPlayer.expand(navigator) },
                        onVerticalDrag = { _, dy -> total += dy },
                    )
                },
        ) {
            Box {
                Row(
                    Modifier.padding(start = 8.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        Modifier
                            .weight(1f)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                onClickLabel = "Viser spilleren i full skjerm igjen",
                            ) { MiniPlayer.expand(navigator) }
                            .semantics { contentDescription = "Åpne spilleren" },
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        val videoShape = RoundedCornerShape(10.dp)
                        Box(
                            Modifier
                                .size(if (regular) 112.dp else 80.dp, if (regular) 63.dp else 45.dp)
                                .clip(videoShape)
                                .background(Color.Black)
                                .border(0.5.dp, Color.White.copy(alpha = 0.12f), videoShape),
                        ) {
                            PlayerSurface(
                                controller.player,
                                Modifier.matchParentSize(),
                                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM,
                                showSubtitles = false,
                            )
                        }
                        MiniPlayerTitles(state, Modifier.weight(1f))
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(if (regular) 6.dp else 0.dp)) {
                        MiniPlayerButton(
                            if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            if (state.isPlaying) "Pause" else "Spill av",
                            24.dp,
                        ) { controller.togglePlayPause() }
                        MiniPlayerButton(Icons.Rounded.Forward10, "Frem 10 sekunder", 23.dp) { controller.seekBy(10.0) }
                        MiniPlayerButton(Icons.Rounded.Close, "Stopp og lukk", 20.dp) { MiniPlayer.close() }
                    }
                }
                val fraction = if (state.durationSec > 0) (state.positionSec / state.durationSec).toFloat().coerceIn(0f, 1f) else 0f
                Box(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .padding(start = 20.dp, end = 20.dp, bottom = 3.dp)
                        .fillMaxWidth()
                        .height(2.5.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.18f))
                        .semantics { contentDescription = "Fremdrift ${(fraction * 100).toInt()} prosent" },
                ) {
                    Box(Modifier.fillMaxWidth(fraction).height(2.5.dp).clip(CircleShape).background(Skj.colors.accent))
                }
            }
        }
    }
}

/** Tittelen og linjen under: «Serie» / «S1 · E2 · Episode» for episoder, filmnavnet og året ellers. */
@Composable
private fun MiniPlayerTitles(state: PlayerUiState, modifier: Modifier = Modifier) {
    val episode = state.itemType == ItemType.EPISODE
    val title = if (episode) state.showTitle ?: state.title else state.itemTitle.ifBlank { state.title }
    val line = if (episode) {
        listOfNotNull(state.seasonNumber?.let { "S$it" }, state.episodeNumber?.let { "E$it" }, state.itemTitle.ifBlank { null })
            .joinToString(" · ")
    } else {
        listOfNotNull(state.year?.toString(), state.officialRating).joinToString(" • ")
    }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (line.isNotEmpty()) {
            Text(line, fontSize = 12.sp, color = Color.White.copy(alpha = 0.65f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun MiniPlayerButton(icon: ImageVector, label: String, iconSize: Dp, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    IconButton(
        onClick = onClick,
        interactionSource = interaction,
        modifier = Modifier.size(42.dp).pressScale(interaction, haptikk = false),
        colors = IconButtonDefaults.iconButtonColors(contentColor = Color.White),
    ) {
        IkonBytte(icon) { Icon(it, contentDescription = label, modifier = Modifier.size(iconSize)) }
    }
}
