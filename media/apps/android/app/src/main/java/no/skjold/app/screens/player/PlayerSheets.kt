package no.skjold.app.screens.player

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.snap
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.geometry.Offset
import no.skjold.app.ui.Motion
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.Qualities
import no.skjold.core.model.Quality
import no.skjold.core.model.SegmentType
import no.skjold.core.model.SubtitleSearchResult
import no.skjold.core.util.channelLabel
import no.skjold.core.util.languageName
import no.skjold.player.PlayerController
import no.skjold.player.PlayerUiState
import java.util.Locale
import kotlin.math.roundToInt

// Arket nederst i spilleren på telefon og nettbrett (som Apple, PlayerSheets.swift): «Innstillinger» med Kvalitet /
// Undertekster / Lyd / Avspillingshastighet / Avspillingsalternativer, og «Undertekster» alene (undertekstknappen).
// Svart kort midt nederst med håndtak, tittel i midten og store rader; valg med radioknapper i Skjold-gull. Dra ned eller
// trykk utenfor for å lukke; undersidene har en tilbakepil. Material 3 i stedet for Apples glass.

enum class PlayerSheetPage(val title: String) {
    Settings("Innstillinger"),
    Quality("Kvalitet"),
    Subtitles("Undertekster"),
    Audio("Lyd"),
    Speed("Avspillingshastighet"),
    Options("Avspillingsalternativer"),
    SubtitleSearch("Finn undertekster"),
}

/** Hastighetene i arket (som Mac-appen og webklienten). */
private val SpeedChoices = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 1.75f, 2f)

private val nb: Locale = Locale.forLanguageTag("nb-NO")

/** «1,5×» (som Apple, Format.rate). */
fun formatSpeed(speed: Float): String {
    var text = String.format(Locale.ROOT, "%.2f", speed)
    while (text.endsWith("0")) text = text.dropLast(1)
    if (text.endsWith(".")) text = text.dropLast(1)
    return text.replace('.', ',') + "×"
}

private fun speedLabel(speed: Float) = if (speed == 1f) "1× (normal)" else formatSpeed(speed)

/** «+0,3 s» */
private fun formatOffset(ms: Int): String = String.format(nb, "%+.1f s", ms / 1000.0)

@Composable
fun PlayerSheetCard(
    state: PlayerUiState,
    controller: PlayerController,
    root: PlayerSheetPage,
    onSpeed: (Float) -> Unit,
    onClose: () -> Unit,
) {
    val stack = remember(root) { mutableStateListOf<PlayerSheetPage>() }
    val current = stack.lastOrNull() ?: root
    var dragY by remember { mutableStateOf(0f) }
    // Følger fingeren 1:1 (snap), fjærer tilbake når den slippes før terskelen.
    val shownDrag by animateFloatAsState(dragY, if (dragY == 0f) Motion.settle() else snap(), label = "sheet-drag")
    val dragVelocity = remember { VelocityTracker() }
    val density = LocalDensity.current
    var qualities by remember { mutableStateOf(Qualities.defaults) }
    LaunchedEffect(Unit) { runCatching { Skjold.graph.repo.qualities() }.getOrNull()?.let { qualities = it } }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        // Liggende telefon: skjermen er lav, så kortet krymper (tittel og liste skal ikke gå ut over kanten).
        val compactHeight = LocalConfiguration.current.screenHeightDp < 500
        val listMax = (maxHeight - if (compactHeight) 120.dp else 160.dp).coerceIn(140.dp, 430.dp)
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.5f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClickLabel = "Lukk", onClick = onClose),
        )
        val shape = RoundedCornerShape(34.dp)
        Surface(
            shape = shape,
            color = MaterialTheme.colorScheme.surfaceContainerLowest,
            contentColor = Color.White,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .safeDrawingPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 10.dp)
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .offset { IntOffset(0, shownDrag.coerceAtLeast(0f).roundToInt()) }
                .shadow(24.dp, shape)
                .border(0.5.dp, Color.White.copy(alpha = 0.08f), shape)
                .pointerInput(Unit) {
                    detectVerticalDragGestures(
                        onDragStart = { dragVelocity.resetTracking() },
                        onDragEnd = {
                            // Lukk på avstand ELLER fart (et raskt kast nedover).
                            val speed = dragVelocity.calculateVelocity().y
                            val far = dragY > with(density) { 90.dp.toPx() }
                            val flick = dragY > with(density) { 16.dp.toPx() } && speed > with(density) { 900.dp.toPx() }
                            if (far || flick) onClose() else dragY = 0f
                        },
                        onDragCancel = { dragY = 0f },
                        onVerticalDrag = { change, dy ->
                            dragY = (dragY + dy).coerceAtLeast(0f)
                            dragVelocity.addPosition(change.uptimeMillis, Offset(0f, dragY))
                        },
                    )
                },
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    Modifier
                        .padding(top = 8.dp)
                        .size(50.dp, 5.dp)
                        .background(Color.White.copy(alpha = 0.3f), CircleShape),
                )
                Box(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = if (compactHeight) 36.dp else 44.dp)
                        .padding(horizontal = 10.dp)
                        .padding(top = if (compactHeight) 4.dp else 12.dp, bottom = if (compactHeight) 2.dp else 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    if (stack.isNotEmpty()) {
                        IconButton(onClick = { stack.removeAt(stack.lastIndex) }, modifier = Modifier.align(Alignment.CenterStart).size(44.dp)) {
                            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = "Tilbake", tint = Color.White, modifier = Modifier.size(30.dp))
                        }
                    }
                    Text(
                        current.title,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                        modifier = Modifier.semantics { heading() },
                    )
                }
                AnimatedContent(
                    current,
                    transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(150)) },
                    label = "sheet-page",
                ) { page ->
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(max = listMax)
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 14.dp)
                            .padding(bottom = if (compactHeight) 10.dp else 20.dp),
                    ) {
                        SheetRows(page, state, controller, qualities, compactHeight, onSpeed) { stack.add(it) }
                    }
                }
            }
        }
    }
}

@Composable
private fun SheetRows(
    page: PlayerSheetPage,
    state: PlayerUiState,
    controller: PlayerController,
    qualities: List<Quality>,
    compact: Boolean,
    onSpeed: (Float) -> Unit,
    push: (PlayerSheetPage) -> Unit,
) {
    val rowHeight = if (compact) 44.dp else 54.dp
    val selectedSub = state.subtitleTracks.firstOrNull { it.id == state.selectedSubtitleId }
    when (page) {
        PlayerSheetPage.Settings -> {
            if (!state.offline) NavRow("Kvalitet", qualityLabel(state, qualities), rowHeight) { push(PlayerSheetPage.Quality) }
            NavRow("Undertekster", selectedSub?.let { PlayerController.subtitleLabel(it) } ?: "Av", rowHeight) { push(PlayerSheetPage.Subtitles) }
            if (!state.offline && state.audioTracks.isNotEmpty()) {
                val audio = state.audioTracks.firstOrNull { it.index == state.selectedAudioIndex } ?: state.audioTracks.first()
                NavRow("Lyd", audioLabel(audio), rowHeight) { push(PlayerSheetPage.Audio) }
            }
            NavRow("Avspillingshastighet", speedLabel(state.speed), rowHeight) { push(PlayerSheetPage.Speed) }
            NavRow("Avspillingsalternativer", null, rowHeight) { push(PlayerSheetPage.Options) }
        }

        PlayerSheetPage.Quality -> {
            // «Automatisk» følger innstillingen for Wi-Fi / mobildata (bare på Android).
            RadioRow(
                "Automatisk · " + Qualities.label(Skjold.graph.repo.preferredQuality()),
                state.qualityOverride == null,
                rowHeight,
            ) { controller.selectQuality(null) }
            qualities.forEach { q ->
                RadioRow(q.label, state.qualityOverride == q.id, rowHeight) { controller.selectQuality(q.id) }
            }
        }

        PlayerSheetPage.Subtitles -> {
            RadioRow("Av", state.selectedSubtitleId == null, rowHeight) { controller.selectSubtitle(null) }
            if (controller.hasSeries) RadioRow(if (state.selectedSubtitleId == null) "Fjern tekstvalg for serien" else "Bruk tekstsporet for serien", false, rowHeight) { controller.rememberSeriesTrack() }
            state.subtitleTracks.forEach { t ->
                RadioRow(PlayerController.subtitleLabel(t), t.id == state.selectedSubtitleId, rowHeight) { controller.selectSubtitle(t.id) }
            }
            if (selectedSub?.textBased == true && !state.offline) OffsetRow(state, controller, rowHeight)
            if (!state.offline) NavRow("Finn undertekster", null, rowHeight, chevron = false) { push(PlayerSheetPage.SubtitleSearch) }
        }

        PlayerSheetPage.Audio -> {
            state.audioTracks.forEach { t ->
                RadioRow(audioLabel(t), t.index == state.selectedAudioIndex, rowHeight) { controller.selectAudio(t.index) }
            }
        }

        PlayerSheetPage.Speed -> {
            SpeedChoices.forEach { speed ->
                RadioRow(speedLabel(speed), state.speed == speed, rowHeight) { onSpeed(speed) }
            }
        }

        PlayerSheetPage.Options -> {
            val method = when (state.method) {
                "offline" -> "Nedlastet fil"
                "direct" -> "Direkte avspilling"
                "remux" -> "Remuksing"
                else -> "Omkoding"
            }
            ValueRow("Avspilling", if (state.offline) method else method + " · " + Qualities.label(state.quality), rowHeight)
            state.transcodeReasons.forEach { reason ->
                Text(
                    reason,
                    fontSize = 15.sp,
                    color = Color.White.copy(alpha = 0.55f),
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp),
                )
            }
            // Opptak med reklamepauser: «Hopp automatisk over reklame»
            if (state.segments.any { it.type == SegmentType.COMMERCIAL }) {
                CommercialRow(rowHeight)
            }
            if (selectedSub?.textBased == true && !state.offline) OffsetRow(state, controller, rowHeight)
        }

        PlayerSheetPage.SubtitleSearch -> SubtitleSearchRows(state, controller, rowHeight)
    }
}

private fun qualityLabel(state: PlayerUiState, qualities: List<Quality>): String =
    state.qualityOverride?.let { id -> qualities.firstOrNull { it.id == id }?.label ?: Qualities.label(id) } ?: "Automatisk"

private fun audioLabel(t: no.skjold.core.model.AudioTrack): String {
    val name = t.title?.takeIf { it.isNotBlank() } ?: languageName(t.language)
    val detail = listOf(t.codec.uppercase(), channelLabel(t.channels)).filter { it.isNotBlank() }.joinToString(" ")
    return if (detail.isBlank()) name else "$name · $detail"
}

@Composable
private fun CommercialRow(rowHeight: androidx.compose.ui.unit.Dp) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val on = session.user?.preferences?.skipCommercials == "auto"
    val scope = rememberCoroutineScope()
    NavRow("Hopp automatisk over reklame", if (on) "På" else "Av", rowHeight, chevron = false) {
        scope.launch {
            runCatching { Skjold.graph.repo.updatePreferences(mapOf("skipCommercials" to if (on) "ask" else "auto")) }
        }
    }
}

@Composable
private fun NavRow(title: String, value: String?, height: androidx.compose.ui.unit.Dp, chevron: Boolean = true, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = height)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, fontSize = 18.sp, color = Color.White)
        Spacer(Modifier.weight(1f))
        if (value != null) {
            Text(value, fontSize = 18.sp, color = Color.White.copy(alpha = 0.55f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun ValueRow(title: String, value: String, height: androidx.compose.ui.unit.Dp) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = height).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, fontSize = 18.sp, color = Color.White)
        Spacer(Modifier.weight(1f))
        Text(value, fontSize = 18.sp, color = Color.White.copy(alpha = 0.55f), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun RadioRow(title: String, selected: Boolean, height: androidx.compose.ui.unit.Dp, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = height)
            .clickable(role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, fontSize = 18.sp, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        RadioButton(
            selected = selected,
            onClick = null,
            colors = RadioButtonDefaults.colors(selectedColor = Skj.colors.accent, unselectedColor = Color.White.copy(alpha = 0.45f)),
        )
    }
}

/** «Forskyvning  −1  −0,1  +0,3 s  +0,1  +1» – trykk på verdien nullstiller. */
@Composable
private fun OffsetRow(state: PlayerUiState, controller: PlayerController, height: androidx.compose.ui.unit.Dp) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = height).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Forskyvning", fontSize = 18.sp, color = Color.White)
        Spacer(Modifier.weight(1f))
        OffsetButton("−1", -1000, controller)
        OffsetButton("−0,1", -100, controller)
        Text(
            formatOffset(state.subtitleOffsetMs),
            fontSize = 17.sp,
            color = Color.White,
            modifier = Modifier
                .widthIn(min = 64.dp)
                .clickable(onClickLabel = "Nullstill") { controller.resetSubtitleOffset() },
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        OffsetButton("+0,1", 100, controller)
        OffsetButton("+1", 1000, controller)
    }
}

@Composable
private fun OffsetButton(title: String, deltaMs: Int, controller: PlayerController) {
    FilledTonalButton(
        onClick = { controller.adjustSubtitleOffset(deltaMs) },
        modifier = Modifier.height(32.dp).widthIn(min = 44.dp),
        contentPadding = PaddingValues(horizontal = 8.dp),
        colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color.White.copy(alpha = 0.12f), contentColor = Color.White),
    ) {
        Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** «Finn undertekster»: søk på nettet via serveren (OpenSubtitles osv.), trykk for å laste ned og bruke. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun SubtitleSearchRows(state: PlayerUiState, controller: PlayerController, rowHeight: androidx.compose.ui.unit.Dp) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    var results by remember { mutableStateOf<List<SubtitleSearchResult>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }
    var done by remember { mutableStateOf(false) }
    val itemId = state.itemId ?: return
    var retry by remember(itemId) { mutableStateOf(0) }
    var language by remember(itemId) { mutableStateOf(graph.session.current.user?.preferences?.subtitleLanguage ?: "nor") }
    val upload = no.skjold.player.rememberSubtitlePicker({ name, content ->
        controller.onSubtitleAdded(graph.repo.uploadSubtitle(itemId, name, language, content).id)
        error = null
        done = true
    }, { error = it })
    Row {
        listOf("nor","eng","swe","dan").forEach { code ->
            Text(languageName(code), color = if (language == code) Skj.colors.accent else Color.White,
                modifier = Modifier.clickable { language = code; retry++ }.padding(10.dp))
        }
    }
    if (graph.session.current.user?.isAdmin == true)
        NavRow("Last opp undertekst", languageName(language), rowHeight, chevron = false) { upload() }
    NavRow("Søk på nytt", null, rowHeight, chevron = false) { retry++ }
    LaunchedEffect(itemId, retry) {
        error = null
        results = null
        val prefs = graph.session.current.user?.preferences
        val langs = if (retry > 0) listOf(language) else listOfNotNull(prefs?.subtitleLanguage, "nor", "eng").distinct()
        try {
            results = graph.repo.searchSubtitles(itemId, langs)
        } catch (e: Throwable) {
            error = e.userMessage()
        }
    }
    val list = results
    when {
        error != null -> Text(error.orEmpty(), color = Color.White, fontSize = 16.sp, modifier = Modifier.padding(12.dp))
        list == null -> Box(Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
            LoadingIndicator(color = Skj.colors.accent)
        }
        list.isEmpty() -> Text("Fant ingen undertekster.", color = Color.White, fontSize = 16.sp, modifier = Modifier.padding(12.dp))
        else -> list.forEach { r ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = rowHeight)
                    .clickable(enabled = busy == null && !done) {
                        busy = r.id
                        scope.launch {
                            try {
                                val track = graph.repo.downloadSubtitle(itemId, r)
                                controller.onSubtitleAdded(track.id)
                                done = true
                            } catch (e: Throwable) {
                                error = e.userMessage()
                            } finally {
                                busy = null
                            }
                        }
                    }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(r.release ?: r.fileName ?: "Ukjent utgivelse", fontSize = 16.sp, color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(
                        listOfNotNull(
                            languageName(r.language),
                            r.provider,
                            r.downloads?.let { "$it nedlastinger" },
                            if (r.hearingImpaired) "Hørselshemmede" else null,
                        ).joinToString(" · "),
                        fontSize = 13.sp,
                        color = Color.White.copy(alpha = 0.55f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (busy == r.id) LoadingIndicator(Modifier.size(28.dp), color = Skj.colors.accent)
            }
        }
    }
    if (done) {
        Text("Lagt til og valgt.", color = Skj.colors.accent, fontSize = 15.sp, modifier = Modifier.padding(12.dp).width(320.dp))
    }
}
