package no.skjold.app.screens.livetv

import no.skjold.app.ui.Motion
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.List
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.player.MiniPlayer
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.components.ProgressLine
import no.skjold.core.Skjold
import no.skjold.core.model.LiveTime
import no.skjold.player.LiveChannelLogo
import no.skjold.player.LivePlayerViewModel
import no.skjold.player.PlayerSurface
import kotlin.math.abs
import no.skjold.app.ui.theme.Skj
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics

// Direkte-TV-spilleren på telefon og nettbrett, som på iPhone og iPad (LiveTV/LivePlayer.swift): ⌄ lukker, kanalen og
// «DIREKTE»-merket øverst; programmets fremdrift (ingen tidslinje), tittel, tid og «Neste» nederst, med knappene til høyre
// (på smal skjerm under teksten): kanal ned, pause, kanal opp, «Til direkte», «Ta opp» og «Nå på TV» (kanallisten).
// Sveip opp/ned bytter kanal. Knappene er Material 3 Expressive i stedet for glass.
// Direkte via Skjold først, Jellyfin som reserve (LivePlayerController).

/** Målene fra iOS (PhoneMetrics.regular = nettbrett). */
private class LiveMetrics(regular: Boolean) {
    val chip = if (regular) 34.dp else 28.dp
    val title = if (regular) 26.sp else 21.sp
    val line = if (regular) 15f else 13.5f
    val margin = if (regular) 32.dp else 18.dp
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun LivePlayerScreen(channelId: String, navigator: Navigator) {
    val vm: LivePlayerViewModel = viewModel(key = "live-player")
    val controller = vm.controller
    // Direkte-TV tar over: en minimert film eller episode stoppes (som på iPhone).
    LaunchedEffect(Unit) { MiniPlayer.close() }
    LaunchedEffect(channelId) { controller.start(channelId, emptyList()) }
    val regular = LocalConfiguration.current.smallestScreenWidthDp >= 600
    val m = remember(regular) { LiveMetrics(regular) }
    val wide = LocalConfiguration.current.screenWidthDp >= 560
    val state by controller.state.collectAsStateWithLifecycle()
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    var controls by remember { mutableStateOf(true) }
    var poke by remember { mutableIntStateOf(0) }
    var guide by remember { mutableStateOf(false) }
    var recordSheet by remember { mutableStateOf(false) }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (isActive) {
            delay(15_000)
            now = System.currentTimeMillis()
        }
    }
    LaunchedEffect(poke) {
        controls = true
        delay(3_000)
        if (!recordSheet) controls = false
    }
    LiveImmersive()
    BackHandler {
        when {
            guide -> guide = false
            else -> navigator.back()
        }
    }
    val show = controls || state.behind || state.error != null
    val current = state.current

    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black)
            .pointerInput(Unit) { detectTapGestures(onTap = { if (guide) guide = false else if (controls) controls = false else poke++ }) }
            .pointerInput(Unit) {
                // Sveip opp = neste kanal, ned = forrige (som ↑/↓ på web)
                var total = 0f
                detectVerticalDragGestures(
                    onDragStart = { total = 0f },
                    onDragEnd = {
                        if (abs(total) > 120f) {
                            controller.zap(if (total < 0) 1 else -1)
                            poke++
                        }
                    },
                    onVerticalDrag = { _, dy -> total += dy },
                )
            },
    ) {
        PlayerSurface(controller.player, Modifier.fillMaxSize())

        if (state.loading && state.error == null) {
            Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                LoadingIndicator(Modifier.size(56.dp), color = Color.White)
                Text(state.channel?.let { "Åpner ${it.name}" } ?: "Åpner kanalen", color = Color.White.copy(alpha = 0.8f), fontSize = m.line.sp, fontWeight = FontWeight.Medium)
            }
        }

        AnimatedVisibility(show, enter = fadeIn(Motion.medium()), exit = fadeOut(Motion.mediumExit()), modifier = Modifier.fillMaxSize()) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.7f), 0.25f to Color.Transparent, 0.55f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.85f)))
                    .safeDrawingPadding()
                    .padding(horizontal = m.margin)
                    .padding(top = 12.dp, bottom = m.margin * 0.6f),
            ) {
                // Øverst: lukk, kanalen og «DIREKTE»
                Row(Modifier.align(Alignment.TopStart), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    RoundButton(Icons.Rounded.KeyboardArrowDown, "Lukk direkte-TV", 42) { navigator.back() }
                    val channel = state.channel
                    if (channel != null) {
                        LiveChannelLogo(channel, height = m.chip)
                        Text(channel.numberedName, color = Color.White, fontSize = (m.line + 3).sp, fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, maxLines = 1)
                    } else {
                        Text("Direkte-TV", color = Color.White, fontSize = (m.line + 3).sp, fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold)
                    }
                    LiveBadge(behind = state.behind)
                    state.channel?.geoLabel?.let { LivePill(it) }
                }
                // Nederst: fremdrift, programmet, neste og kontrollene (til høyre, eller under teksten på smal skjerm)
                Column(Modifier.align(Alignment.BottomStart).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ProgressLine(
                        current?.progress(now) ?: 0f,
                        Modifier.fillMaxWidth().semantics { contentDescription = "Programmets fremdrift" },
                        height = 4.dp,
                        track = Color.White.copy(alpha = 0.16f),
                    )
                    val info: @Composable (Modifier) -> Unit = { mod ->
                        Column(mod, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(current?.title ?: state.channel?.name ?: "", color = Color.White, fontSize = m.title, fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(
                                current?.let { listOfNotNull(it.span, it.episodeTitle).joinToString(" · ") } ?: "Ingen programinformasjon",
                                color = Color.White.copy(alpha = 0.75f), fontSize = m.line.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                            state.next?.let { Text("Neste ${LiveTime.clock(it.startMillis)}: ${it.title}", color = Color.White.copy(alpha = 0.6f), fontSize = m.line.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                        }
                    }
                    val buttons: @Composable () -> Unit = {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            val many = state.channels.size > 1
                            RoundButton(Icons.Rounded.KeyboardArrowDown, "Forrige kanal", 42, enabled = many) { controller.zap(-1); poke++ }
                            RoundButton(if (state.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, if (state.playing) "Pause" else "Spill av", 54, accent = true) { controller.togglePlay(); poke++ }
                            RoundButton(Icons.Rounded.KeyboardArrowUp, "Neste kanal", 42, enabled = many) { controller.zap(1); poke++ }
                            if (state.behind) {
                                FilledTonalButton(
                                    onClick = { controller.goLive(); poke++ },
                                    modifier = Modifier.height(38.dp),
                                    contentPadding = PaddingValues(horizontal = 14.dp),
                                    colors = ButtonDefaults.filledTonalButtonColors(containerColor = LiveRed.copy(alpha = 0.85f), contentColor = Color.White),
                                ) {
                                    Text("Til direkte", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                            if (current != null && session.canRecordLiveTv && current.canRecord(session.user?.isKid == true)) {
                                RoundButton(Icons.Rounded.FiberManualRecord, if (current.recording != null) "Tas opp" else "Ta opp", 42, tint = if (current.recording != null) LiveRed else Color.White) {
                                    recordSheet = true
                                }
                            }
                            RoundButton(Icons.AutoMirrored.Rounded.List, "Nå på TV", 42) { guide = !guide; poke++ }
                        }
                    }
                    if (wide) {
                        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                            info(Modifier.weight(1f))
                            buttons()
                        }
                    } else {
                        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                            info(Modifier)
                            buttons()
                        }
                    }
                }
            }
        }

        AnimatedVisibility(
            guide,
            enter = fadeIn(Motion.medium()) + slideInHorizontally(Motion.enter()) { it / 3 },
            exit = fadeOut(Motion.mediumExit()) + slideOutHorizontally(Motion.exit()) { it / 3 },
            modifier = Modifier.align(Alignment.CenterEnd),
        ) {
            NowOnTvPanel(state.channels, state.channelId, now, onPick = { controller.open(it); poke++ }, onClose = { guide = false })
        }

        state.error?.let { message ->
            Column(
                Modifier
                    .align(Alignment.Center)
                    .padding(m.margin)
                    .widthIn(max = 420.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                    .padding(m.margin * 0.8f),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text("Kan ikke vise kanalen", color = Color.White, fontSize = m.title * 0.85f, fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold)
                Text(message, color = Color.White.copy(alpha = 0.75f), fontSize = m.line.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    PillButton("Tilbake") { navigator.back() }
                    if (state.channels.size > 1) PillButton("Neste kanal") { controller.zap(1) }
                }
            }
        }
    }

    if (recordSheet && current != null) {
        ModalBottomSheet(
            onDismissRequest = { recordSheet = false; poke++ },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Color(0xFF1C1C20),
        ) {
            Column(Modifier.padding(horizontal = 22.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("TA OPP", color = no.skjold.app.ui.theme.Brand.goldLight, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.2.sp)
                Text(current.title, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                Text(listOfNotNull(current.span, current.episodeTitle).joinToString(" · "), color = Color.White.copy(alpha = 0.7f), fontSize = 14.sp)
                LiveRecordActions(current, onChanged = { changed -> changed.recording?.let { controller.markRecording(changed.id, it) } })
            }
        }
    }
}

@Composable
private fun NowOnTvPanel(
    channels: List<no.skjold.core.model.LiveChannel>,
    currentId: String,
    now: Long,
    onPick: (String) -> Unit,
    onClose: () -> Unit,
) {
    val listState = rememberLazyListState()
    LaunchedEffect(Unit) {
        val i = channels.indexOfFirst { it.id == currentId }
        if (i > 0) listState.scrollToItem(i)
    }
    Column(
        Modifier
            .fillMaxHeight()
            .width(340.dp)
            .safeDrawingPadding()
            .padding(12.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(Color(0xE61C1C20))
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Nå på TV", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            RoundButton(Icons.Rounded.Close, "Lukk kanallisten", 34, onClick = onClose)
        }
        Spacer(Modifier.height(8.dp))
        LazyColumn(state = listState, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            items(channels, key = { it.id }) { c ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(if (c.id == currentId) Color.White.copy(alpha = 0.14f) else Color.Transparent)
                        .clickable { onPick(c.id) }
                        .padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(c.number?.toString() ?: "", color = Color.White.copy(alpha = 0.5f), fontSize = 12.sp, modifier = Modifier.width(22.dp))
                    LiveChannelLogo(c, height = 30.dp)
                    Column(Modifier.weight(1f)) {
                        Text(c.now?.title ?: c.name, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(c.now?.let { "${c.name} · ${it.span}" } ?: c.name, color = Color.White.copy(alpha = 0.6f), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        ProgressLine(c.now?.progress(now) ?: 0f, Modifier.fillMaxWidth().padding(top = 4.dp), height = 3.dp, track = Color.White.copy(alpha = 0.16f))
                    }
                }
            }
        }
    }
}

/** Rund knapp (Material 3 Expressive i stedet for glass). Spill/pause er gull, de andre mørke. */
@Composable
private fun RoundButton(icon: ImageVector, label: String, size: Int, enabled: Boolean = true, tint: Color = Color.White, accent: Boolean = false, onClick: () -> Unit) {
    FilledIconButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.size(size.dp),
        shape = CircleShape,
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = if (accent) Skj.colors.accent else MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.85f),
            contentColor = if (accent) Skj.colors.onAccent else tint,
            disabledContainerColor = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.4f),
            disabledContentColor = tint.copy(alpha = 0.4f),
        ),
    ) {
        Icon(icon, contentDescription = label, modifier = Modifier.size((size * 0.45f).dp))
    }
}

/** «Tilbake» / «Neste kanal» i feilkortet. */
@Composable
private fun PillButton(text: String, onClick: () -> Unit) {
    FilledTonalButton(onClick = onClick) {
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** Skjulte systemlinjer og skjermen på mens spilleren vises (retningen følger telefonen). */
@Composable
private fun LiveImmersive() {
    val context = LocalContext.current
    DisposableEffect(Unit) {
        val activity = context.findLiveActivity()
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
}

private fun Context.findLiveActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}
