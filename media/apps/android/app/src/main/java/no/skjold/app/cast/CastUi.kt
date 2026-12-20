package no.skjold.app.cast

import androidx.compose.runtime.DisposableEffect
import androidx.compose.material3.AlertDialog
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeDown
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Cast
import androidx.compose.material.icons.rounded.CastConnected
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.ClosedCaption
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.PlayCircleOutline
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Forward10
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Replay10
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.StopCircle
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.mediarouter.media.MediaRouter
import androidx.mediarouter.media.MediaRouteSelector
import com.google.android.gms.cast.CastMediaControlIntent
import no.skjold.app.screens.player.PlayerScrubber
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.SkjoldYellow
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.core.Skjold
import no.skjold.core.util.formatClock
import no.skjold.core.util.languageName
import no.skjold.app.ui.trykkbar
import kotlin.math.roundToInt

/** Åpne avspillingskontrollen eller enhetsvelgeren fra alle Cast-knapper. */
@Composable
fun CastButton(modifier: Modifier = Modifier, tint: Color = Skj.colors.label) {
    val context = LocalContext.current
    val cast = remember { CastController.get(context) } ?: return
    val state by cast.state.collectAsStateWithLifecycle()
    var picker by remember { mutableStateOf(false) }
    if (picker) CastPicker(cast) { picker = false }
    val label = if (state.connected) "Caster til ${state.deviceName ?: "TV"}" else "Cast til TV"
    IconButton(
        onClick = {
            when {
                // Det castes noe: åpne Skjolds egen kontroll (som på iPhone); inne i den åpner knappen TV-kontrollen
                state.connected && state.current != null && !state.expanded -> cast.setExpanded(true)
                else -> picker = true
            }
        },
        modifier = modifier.size(44.dp),
    ) {
        Icon(
            if (state.connected) Icons.Rounded.CastConnected else Icons.Rounded.Cast,
            contentDescription = label,
            tint = if (state.connected) SkjoldYellow.highlight else tint,
            modifier = Modifier.size(22.dp),
        )
    }
}

/** Compose-dialogen bruker samme mottaker som SkjoldCastOptionsProvider. */
@Composable
private fun CastPicker(cast: CastController, close: () -> Unit) {
    val context = LocalContext.current
    val state by cast.state.collectAsStateWithLifecycle()
    val router = remember(context) { MediaRouter.getInstance(context) }
    val selector = remember(cast) {
        cast.routeSelector?.takeUnless { it.isEmpty } ?: MediaRouteSelector.Builder().addControlCategory(
            CastMediaControlIntent.categoryForCast(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID),
        ).build()
    }
    var routes by remember { mutableStateOf(emptyList<MediaRouter.RouteInfo>()) }
    var connecting by remember { mutableStateOf<String?>(null) }
    var failed by remember { mutableStateOf(false) }
    DisposableEffect(router, selector, state.connected) {
        fun refresh() {
            routes = router.routes.filter { it.isEnabled && it.matchesSelector(selector) }.sortedBy { it.name }
        }
        val callback = object : MediaRouter.Callback() {
            override fun onRouteAdded(router: MediaRouter, route: MediaRouter.RouteInfo) = refresh()
            override fun onRouteChanged(router: MediaRouter, route: MediaRouter.RouteInfo) = refresh()
            override fun onRouteRemoved(router: MediaRouter, route: MediaRouter.RouteInfo) = refresh()
        }
        if (!state.connected) {
            router.addCallback(selector, callback, MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY)
            refresh()
        }
        onDispose { router.removeCallback(callback) }
    }
    androidx.compose.runtime.LaunchedEffect(connecting, state.connected) {
        if (connecting == null) return@LaunchedEffect
        if (state.connected) close() else {
            kotlinx.coroutines.delay(15000)
            connecting = null
            failed = true
        }
    }
    AlertDialog(
        onDismissRequest = close,
        title = { Text(state.deviceName ?: "Cast til TV") },
        text = {
            when {
                state.connected -> Column {
                    Text("Volum")
                    Slider(value = state.volume.coerceIn(0f, 1f), onValueChange = cast::setVolume)
                    TextButton(onClick = { cast.stopCasting(); close() }) { Text("Slutt å caste") }
                }
                connecting != null -> Text("Kobler til $connecting …")
                else -> LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    if (failed) item { Text("Kunne ikke koble til. Prøv igjen.") }
                    if (routes.isEmpty()) item { Text("Søker etter enheter … Sjekk at TV-en og mobilen er på samme Wi-Fi.") }
                    items(routes, key = { it.id }) { route ->
                        Row(
                            Modifier.fillMaxWidth().clickable {
                                failed = false
                                connecting = route.name
                                try {
                                    route.select()
                                } catch (e: RuntimeException) {
                                    android.util.Log.w("SkjoldCast", "Kunne ikke velge enhet", e)
                                    connecting = null
                                    failed = true
                                }
                            }.padding(vertical = 14.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(Icons.Rounded.Tv, contentDescription = null)
                            Text(route.name)
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = close) { Text("Lukk") } },
    )
}

/** Minikontrollen nederst mens det castes (Material 3-flate, radius 22), eller «Fortsett på telefonen» etterpå. */
@Composable
fun CastMiniController(onResumeOnPhone: (CastResumeOffer) -> Unit, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val cast = remember { CastController.get(context) } ?: return
    val state by cast.state.collectAsStateWithLifecycle()
    val c = Skj.colors
    val current = state.current
    val offer = state.resumeOffer
    if (state.connected && current != null) {
        Column(
            modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                .clickable { cast.setExpanded(true) },
        ) {
            Row(Modifier.padding(start = 8.dp, end = 4.dp, top = 7.dp, bottom = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                SkjoldImage(
                    Skjold.graph.urls.image(current.imagePath, 320),
                    contentDescription = null,
                    modifier = Modifier.width(64.dp).height(40.dp).clip(RoundedCornerShape(8.dp)),
                )
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(current.showTitle ?: current.title, color = c.label, fontWeight = FontWeight.SemiBold, maxLines = 1,
                        overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
                    Text(miniSubtitle(current, state.deviceName), color = c.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        style = MaterialTheme.typography.bodySmall)
                }
                IconButton(onClick = { cast.togglePlayPause() }) {
                    Icon(if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                        contentDescription = if (state.isPlaying) "Pause" else "Spill av", tint = c.label)
                }
            }
            if (state.durationSec > 0) {
                Box(Modifier.fillMaxWidth().padding(horizontal = 18.dp).height(2.dp).background(c.separator)) {
                    Box(Modifier.fillMaxWidth((state.positionSec / state.durationSec).toFloat().coerceIn(0f, 1f)).height(2.dp).background(c.accent))
                }
                Spacer(Modifier.height(4.dp))
            }
        }
    } else if (offer != null) {
        Row(
            modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                .padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Rounded.PhoneAndroid, contentDescription = null, tint = c.accent)
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text("Casting avsluttet", color = c.label, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
                Text(offer.title, color = c.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodySmall)
            }
            Button(
                onClick = { cast.takeResumeOffer()?.let(onResumeOnPhone) },
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 9.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black),
            ) {
                Text("Fortsett på telefonen", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
            }
            IconButton(onClick = { cast.dismissResumeOffer() }) { Icon(Icons.Rounded.Close, contentDescription = "Lukk", tint = c.secondaryLabel) }
        }
    }
}

private fun miniSubtitle(entry: CastEntry, device: String?): String {
    val what = entry.code?.let { "$it · ${entry.title}" } ?: if (entry.showTitle != null) entry.title else null
    return listOfNotNull(what, "på ${device ?: "TV"}").joinToString(" – ")
}

/**
 * Den utvidede kontrollen (som på iPhone, CastViews.swift): «Caster til <TV>» med Cast-knappen og «Ferdig» øverst,
 * bildet med TV-navnet, tittelen, tidslinjen, ±10 s / spill-pause / neste, undertekster og lyd, volum, «Neste episode»
 * og «Stopp casting». Arket er Material 3 Expressive i stedet for glass.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun CastExpandedSheet() {
    val context = LocalContext.current
    val cast = remember { CastController.get(context) } ?: return
    val state by cast.state.collectAsStateWithLifecycle()
    if (!state.expanded) return
    val c = Skj.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = { cast.setExpanded(false) },
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        val current = state.current
        // Toppen: Cast-knappen, «Caster til …» og «Ferdig»
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            CastButton(Modifier.size(40.dp))
            Text(
                state.deviceName?.let { "Caster til $it" } ?: "Caster til TV",
                color = c.label,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = { cast.setExpanded(false) }) {
                Text("Ferdig", color = c.accent, fontWeight = FontWeight.SemiBold)
            }
        }
        LazyColumn(
            Modifier.fillMaxWidth().navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(22.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            contentPadding = PaddingValues(20.dp),
        ) {
            if (current != null) {
                item { Header(current, state.deviceName) }
                item { Timeline(state, cast) }
                item { Transport(state, cast) }
                item { TrackPickers(current, state, cast) }
                item { Volume(state, cast) }
                if (state.upNext.isNotEmpty() || state.buildingQueue) {
                    item { UpNext(state, cast) }
                }
            } else {
                item {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Rounded.Tv, contentDescription = null, tint = c.secondaryLabel, modifier = Modifier.size(44.dp))
                        Text("Ingenting spilles", color = c.label, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                        Text("Velg en film eller episode og trykk Spill av.", color = c.secondaryLabel, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
                    }
                }
            }
            state.error?.let { err ->
                item {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Icon(Icons.Rounded.Warning, contentDescription = null, tint = c.accent, modifier = Modifier.size(16.dp))
                        Text(err, color = c.accent, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            item {
                FilledTonalButton(
                    onClick = { cast.stopCasting() },
                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    colors = ButtonDefaults.filledTonalButtonColors(
                        containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                        contentColor = StopRed,
                    ),
                ) {
                    Icon(Icons.Rounded.StopCircle, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Stopp casting", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium)
                }
            }
        }
    }
}

private val StopRed = Color(0xFFFF6B6B)

/** Bildet med TV-navnet nede til venstre, og tittelen midtstilt under (Sora 22). */
@Composable
private fun Header(current: CastEntry, device: String?) {
    val c = Skj.colors
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(20.dp))) {
            SkjoldImage(
                Skjold.graph.urls.image(current.imagePath, 1280),
                contentDescription = null,
                modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
            )
            Row(
                Modifier
                    .align(Alignment.BottomStart)
                    .padding(10.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.45f))
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Rounded.Tv, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                Text(device ?: "TV", color = Color.White, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                current.showTitle ?: current.title,
                color = c.label,
                fontFamily = SoraFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = 22.sp,
                textAlign = TextAlign.Center,
            )
            if (current.showTitle != null) {
                Text(
                    listOfNotNull(current.code, current.title).joinToString(" · "),
                    color = c.secondaryLabel,
                    style = MaterialTheme.typography.bodyMedium,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/** Samme tidslinje som spilleren (gull med hvit knott); spolingen skjer når man slipper. */
@Composable
private fun Timeline(state: CastUiState, cast: CastController) {
    val c = Skj.colors
    var scrub by remember { mutableStateOf<Double?>(null) }
    val duration = state.durationSec.coerceAtLeast(1.0)
    val time = scrub ?: state.positionSec
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        PlayerScrubber(
            value = (time / duration).toFloat().coerceIn(0f, 1f),
            onChanged = { scrub = it * duration },
            onEnded = {
                cast.seekTo(it * duration)
                scrub = null
            },
        )
        Row {
            Text(formatClock(time), color = c.secondaryLabel, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
            Text("-" + formatClock((duration - time).coerceAtLeast(0.0)), color = c.secondaryLabel, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Medium)
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun Transport(state: CastUiState, cast: CastController) {
    val c = Skj.colors
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(vertical = 6.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(22.dp), verticalAlignment = Alignment.CenterVertically) {
            CastRoundButton(Icons.Rounded.Replay10, "Tilbake 10 sekunder", 54.dp) { cast.seekBy(-10.0) }
            CastRoundButton(
                if (state.isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                if (state.isPlaying) "Pause" else "Spill av",
                72.dp,
                accent = true,
            ) { cast.togglePlayPause() }
            CastRoundButton(Icons.Rounded.Forward10, "Frem 10 sekunder", 54.dp) { cast.seekBy(10.0) }
            CastRoundButton(Icons.Rounded.SkipNext, "Neste episode", 54.dp, enabled = state.upNext.isNotEmpty()) { cast.next() }
        }
        if (state.isBuffering) {
            LoadingIndicator(Modifier.padding(top = 8.dp).size(36.dp), color = c.label)
        }
    }
}

/** Rund knapp (Material 3 i stedet for glass). Spill/pause er gull. Utilgjengelig: 45 % synlig, som iOS. */
@Composable
private fun CastRoundButton(icon: ImageVector, label: String, size: Dp, enabled: Boolean = true, accent: Boolean = false, onClick: () -> Unit) {
    FilledIconButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.size(size).alpha(if (enabled) 1f else 0.45f),
        shape = CircleShape,
        colors = IconButtonDefaults.filledIconButtonColors(
            containerColor = if (accent) Skj.colors.accent else MaterialTheme.colorScheme.surfaceContainerHighest,
            contentColor = if (accent) Skj.colors.onAccent else Skj.colors.label,
            disabledContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
            disabledContentColor = Skj.colors.label,
        ),
    ) {
        Icon(icon, contentDescription = label, modifier = Modifier.size(size * 0.42f))
    }
}

@Composable
private fun TrackPickers(current: CastEntry, state: CastUiState, cast: CastController) {
    val menuShape = RoundedCornerShape(20.dp)
    val menuColor = MaterialTheme.colorScheme.surfaceContainerHigh
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        var subsOpen by remember { mutableStateOf(false) }
        var audioOpen by remember { mutableStateOf(false) }
        val subId = state.activeSubtitleId ?: current.subtitleChoice.takeIf { id -> current.subtitleTracks.any { it.id == id && !it.textBased } }
        val subLabel = current.subtitleTracks.firstOrNull { it.id == subId }?.let { subtitleName(it) } ?: "Av"
        Box(Modifier.weight(1f)) {
            Picker(Icons.Rounded.ClosedCaption, "Undertekster", subLabel) { subsOpen = true }
            DropdownMenu(expanded = subsOpen, onDismissRequest = { subsOpen = false }, shape = menuShape, containerColor = menuColor) {
                MenuChoice("Av", subId == null) { subsOpen = false; cast.selectSubtitle(null) }
                current.subtitleTracks.forEach { t ->
                    MenuChoice(subtitleName(t), t.id == subId) { subsOpen = false; cast.selectSubtitle(t) }
                }
            }
        }
        Box(Modifier.weight(1f)) {
            val audio = current.audioTracks.firstOrNull { it.index == current.audioIndex }
            val many = current.audioTracks.size > 1
            Picker(Icons.Rounded.GraphicEq, "Lyd", audio?.let { languageName(it.language) } ?: "Standard", enabled = many) { audioOpen = true }
            DropdownMenu(expanded = audioOpen, onDismissRequest = { audioOpen = false }, shape = menuShape, containerColor = menuColor) {
                current.audioTracks.forEach { a ->
                    val label = listOfNotNull(languageName(a.language), a.title?.takeIf { it.isNotBlank() }, a.codec.uppercase()).joinToString(" · ")
                    MenuChoice(label, a.index == current.audioIndex) { audioOpen = false; cast.selectAudio(a.index) }
                }
            }
        }
    }
}

/** Et valg i menyen: hake foran det valgte (som iOS). */
@Composable
private fun MenuChoice(text: String, selected: Boolean, onClick: () -> Unit) {
    DropdownMenuItem(
        text = { Text(text, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal) },
        onClick = onClick,
        leadingIcon = {
            if (selected) Icon(Icons.Rounded.Check, contentDescription = "Valgt", tint = Skj.colors.accent) else Spacer(Modifier.size(24.dp))
        },
    )
}

private fun subtitleName(t: no.skjold.core.model.SubtitleTrack): String {
    val base = languageName(t.language)
    val title = t.title?.takeIf { it.isNotBlank() && !it.equals(base, ignoreCase = true) }
    return listOfNotNull(base, title).joinToString(" – ") + if (t.forced) " (tvungen)" else ""
}

/** Ikon, tittel og verdi med ⌃⌄ til høyre (Material 3-flate med radius 16). */
@Composable
private fun Picker(icon: ImageVector, title: String, value: String, enabled: Boolean = true, onClick: () -> Unit) {
    val c = Skj.colors
    Surface(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHighest,
        contentColor = c.label,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = c.secondaryLabel, style = MaterialTheme.typography.labelSmall)
                Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.Rounded.UnfoldMore, contentDescription = null, tint = c.secondaryLabel, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
private fun Volume(state: CastUiState, cast: CastController) {
    val c = Skj.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
            .padding(horizontal = 14.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(Icons.AutoMirrored.Rounded.VolumeDown, contentDescription = null, tint = c.secondaryLabel)
        Slider(
            value = state.volume,
            onValueChange = { cast.setVolume(it) },
            modifier = Modifier.weight(1f).semantics { contentDescription = "Volum på TV-en" },
            colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = c.accent, inactiveTrackColor = c.separator),
        )
        Icon(Icons.AutoMirrored.Rounded.VolumeUp, contentDescription = null, tint = c.secondaryLabel)
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun UpNext(state: CastUiState, cast: CastController) {
    val c = Skj.colors
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Neste episode", color = c.label, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            if (state.buildingQueue) LoadingIndicator(Modifier.size(24.dp), color = c.accent)
        }
        state.upNext.forEach { entry -> UpNextRow(entry) { cast.jumpTo(entry) } }
    }
}

@Composable
private fun UpNextRow(entry: CastEntry, onClick: () -> Unit) {
    val c = Skj.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .trykkbar(onClickLabel = "Spill av på TV-en", onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SkjoldImage(
            Skjold.graph.urls.image(entry.imagePath, 320),
            contentDescription = null,
            modifier = Modifier.width(96.dp).height(54.dp).clip(RoundedCornerShape(8.dp)),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            entry.code?.let { Text(it, color = c.accent, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold) }
            Text(entry.title, color = c.label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (entry.durationSec > 0) Text("${(entry.durationSec / 60).roundToInt()} min", color = c.secondaryLabel, style = MaterialTheme.typography.bodySmall)
        }
        Icon(Icons.Rounded.PlayCircleOutline, contentDescription = null, tint = c.secondaryLabel)
    }
}
