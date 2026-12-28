package no.skjold.app.screens.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import no.skjold.player.Remote

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PlaybackRemote(close: () -> Unit) {
    val peers = Remote.peers
    val scope = rememberCoroutineScope()
    var choice by remember { mutableStateOf<String?>(null) }
    var picking by remember { mutableStateOf(false) }
    var moving by remember { mutableStateOf(false) }
    val p = if (choice == null) peers.firstOrNull { it.itemId.isNotEmpty() }
        ?: peers.firstOrNull { !Remote.isLocal(it) } else peers.firstOrNull { it.id == choice }
    fun name(device: no.skjold.core.api.Peer) = device.name + if (Remote.isLocal(device)) " · her" else ""
    ModalBottomSheet(onDismissRequest = close, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("Fjernkontroll", style = MaterialTheme.typography.titleLarge)
            Box {
                FilledTonalButton(onClick = { picking = true }) {
                    Icon(Icons.Rounded.Tv, null)
                    Text(p?.let { name(it) } ?: "Velg enhet", Modifier.padding(horizontal = 12.dp))
                    Icon(Icons.Rounded.ArrowDropDown, null)
                }
                DropdownMenu(expanded = picking, onDismissRequest = { picking = false }) {
                    peers.forEach { device ->
                        DropdownMenuItem(text = { Text(name(device) + if (device.title.isBlank()) "" else " · " + device.title) },
                            onClick = { choice = device.id; picking = false })
                    }
                }
            }
            if (p == null || p.itemId.isBlank()) {
                Text("Slå på fjernkontroll på begge enheter med samme profil. Start en film eller episode og velg enheten over.")
            } else {
                LaunchedEffect(p.id) { if (choice == null) choice = p.id }
                val current by rememberUpdatedState(p)
                fun seek(amount: Double) { scope.launch { Remote.send(current, "seek", amount) } }
                fun toggle() { scope.launch { Remote.send(p, if (p.paused) "play" else "pause") } }
                Text(p.title.ifBlank { "Avspilling" }, style = MaterialTheme.typography.headlineSmall)
                Text((if (p.paused) "Pauset" else "Spiller") + " · %d:%02d".format(p.position.toInt()/60, p.position.toInt()%60))
                Surface(Modifier.widthIn(max = 400.dp).fillMaxWidth().heightIn(min = 210.dp)
                    .pointerInput(p.id, p.itemId) {
                        var x = 0f
                        detectHorizontalDragGestures(onDragStart = { x = 0f },
                            onHorizontalDrag = { _, delta -> x += delta },
                            onDragEnd = { if (kotlin.math.abs(x) > 28.dp.toPx()) seek(if (x > 0) 15.0 else -15.0) })
                    }.clickable(onClickLabel = if (p.paused) "Spill" else "Pause") { toggle() },
                    shape = MaterialTheme.shapes.extraLarge, color = MaterialTheme.colorScheme.surfaceContainerHighest) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                        Icon(Icons.Rounded.SwapHoriz, null, Modifier.size(40.dp))
                        Text("Sveip for å spole")
                        Text("Trykk for å spille eller pause", style = MaterialTheme.typography.bodySmall)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(18.dp), verticalAlignment = Alignment.CenterVertically) {
                    FilledTonalIconButton(onClick = { seek(-15.0) }, modifier = Modifier.size(56.dp)) { Text("−15 s") }
                    FilledIconButton(onClick = { toggle() }, modifier = Modifier.size(76.dp)) {
                        Icon(if (p.paused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause, if (p.paused) "Spill" else "Pause", Modifier.size(38.dp))
                    }
                    FilledTonalIconButton(onClick = { seek(15.0) }, modifier = Modifier.size(56.dp)) { Text("+15 s") }
                }
                Box {
                    OutlinedButton(onClick = { moving = true }, enabled = peers.size > 1) { Text("Flytt avspilling") }
                    DropdownMenu(expanded = moving, onDismissRequest = { moving = false }) {
                        peers.filter { it.id != p.id }.forEach { other ->
                            DropdownMenuItem(text = { Text(name(other)) }, onClick = {
                                moving = false
                                scope.launch { Remote.send(other, "move", source = p) }
                            })
                        }
                    }
                }
            }
            if (Remote.error.isNotEmpty()) Text(Remote.error)
            TextButton(onClick = close) { Text("Ferdig") }
        }
    }
}
