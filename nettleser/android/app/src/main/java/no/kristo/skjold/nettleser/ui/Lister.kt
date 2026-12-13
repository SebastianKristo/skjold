package no.kristo.skjold.nettleser.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.DeleteSweep
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import kotlinx.coroutines.launch
import kotlin.math.abs
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.skjold.nettleser.BifrostApp
import no.kristo.skjold.nettleser.motor.BFane
import no.kristo.skjold.nettleser.motor.Dialoger
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Felles ramme for skjermene over nettsiden: mørk flate med tittel og tilbakeknapp. */
@Composable
fun Skjermramme(tittel: String, lukk: () -> Unit, handlinger: @Composable () -> Unit = {}, innhold: @Composable () -> Unit) {
    Surface(color = Farger.bakgrunn, modifier = Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            TopAppBar(
                title = { Text(tittel) },
                navigationIcon = { IconButton(onClick = lukk) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "Tilbake") } },
                actions = { handlinger() },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Farger.bakgrunn),
                windowInsets = androidx.compose.foundation.layout.WindowInsets(0),
            )
            // På brede skjermer står listene i en spalte midt på, så linjene ikke blir for lange.
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
                Box(Modifier.widthIn(max = 840.dp).fillMaxSize()) { innhold() }
            }
        }
    }
}

// ---------- faneoversikten ----------

@Composable
fun Faneoversikt(app: BifrostApp, lukk: () -> Unit) {
    val faner = app.faner
    var privat by remember { mutableStateOf(faner.valgt?.privat == true) }
    val liste = faner.alle.filter { it.privat == privat }
    val haptikk = rememberHaptikk()
    Skjermramme("Faner", lukk, handlinger = {
        if (privat && liste.isNotEmpty()) {
            IconButton(onClick = { haptikk.advarsel(); faner.lukkAllePrivate(); privat = false }) { Icon(Icons.Rounded.DeleteSweep, "Lukk alle private faner") }
        }
    }) {
        Column(Modifier.fillMaxSize()) {
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
                val farger = SegmentedButtonDefaults.colors(
                    activeContainerColor = Farger.flate2, activeContentColor = Farger.tekst, activeBorderColor = Farger.kant,
                    inactiveContainerColor = Farger.bakgrunn, inactiveContentColor = Farger.dempet, inactiveBorderColor = Farger.kant,
                )
                SegmentedButton(!privat, { if (privat) haptikk.lett(); privat = false }, SegmentedButtonDefaults.itemShape(0, 2), colors = farger) {
                    Text("Faner (${faner.alle.count { !it.privat }})")
                }
                SegmentedButton(privat, { if (!privat) haptikk.lett(); privat = true }, SegmentedButtonDefaults.itemShape(1, 2), colors = farger) {
                    Text("Private (${faner.alle.count { it.privat }})")
                }
            }
            Box(Modifier.weight(1f)) {
                if (liste.isEmpty()) {
                    Text(
                        if (privat) "Ingen private faner. Det du gjør i en privat fane, glemmes når du lukker den." else "Ingen faner.",
                        color = Farger.dempet, modifier = Modifier.align(Alignment.Center).padding(32.dp),
                    )
                }
                LazyVerticalGrid(
                    GridCells.Adaptive(160.dp),
                    contentPadding = PaddingValues(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 96.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // Kortene toner inn og ut, og de andre glir på plass når en fane lukkes.
                    items(liste, key = { it.id }) { f ->
                        Fanekort(
                            f, f === faner.valgt, { haptikk.lett(); faner.velg(f); lukk() }, { faner.lukk(f) },
                            Modifier.animateItem(
                                fadeInSpec = Bevegelse.inn(Bevegelse.MIDDELS),
                                placementSpec = Bevegelse.fjaer(),
                                fadeOutSpec = Bevegelse.ut(Bevegelse.MIDDELS_UT),
                            ),
                        )
                    }
                }
                ExtendedFloatingActionButton(
                    onClick = { faner.ny(privat = privat); lukk() },
                    icon = { Icon(Icons.Rounded.Add, null) },
                    text = { Text(if (privat) "Ny privat fane" else "Ny fane") },
                    containerColor = Farger.tekst,
                    contentColor = Farger.bakgrunn,
                    modifier = Modifier.align(Alignment.BottomEnd).padding(20.dp),
                )
            }
        }
    }
}

/**
 * Et fanekort. Sveip det til siden for å lukke fanen: kortet følger fingeren 1:1 og toner ut, og lukkes ved slipp
 * over 40 % av bredden eller med fart. Ellers fjærer det tilbake.
 */
@Composable
private fun Fanekort(f: BFane, valgt: Boolean, velg: () -> Unit, lukk: () -> Unit, modifier: Modifier = Modifier) {
    val aksent = if (f.privat) Farger.aksentDyp else Farger.aksent
    val kilde = remember { MutableInteractionSource() }
    val haptikk = rememberHaptikk()
    val scope = rememberCoroutineScope()
    val x = remember { Animatable(0f) }
    var bredde by remember { mutableStateOf(1f) }
    var lukket by remember { mutableStateOf(false) }
    Surface(
        onClick = velg,
        interactionSource = kilde,
        shape = RoundedCornerShape(18.dp),
        color = if (f.privat) Farger.privat.copy(alpha = .25f) else Farger.flate,
        border = BorderStroke(if (valgt) 2.dp else 1.dp, if (valgt) aksent else Farger.kant),
        modifier = modifier.height(132.dp)
            .onSizeChanged { bredde = it.width.toFloat().coerceAtLeast(1f) }
            .draggable(
                state = rememberDraggableState { d -> scope.launch { x.snapTo(x.value + d) } },
                orientation = Orientation.Horizontal,
                enabled = !lukket,
                onDragStarted = { haptikk.middels() },
                onDragStopped = { fart ->
                    val langt = abs(x.value) > bredde * 0.4f
                    val raskt = abs(fart) > 1600f && (fart > 0) == (x.value > 0)
                    if (langt || raskt) {
                        lukket = true
                        val retning = if (x.value != 0f) Math.signum(x.value) else Math.signum(fart)
                        x.animateTo(retning * bredde * 1.15f, Bevegelse.ut(Bevegelse.MIDDELS_UT), initialVelocity = fart)
                        lukk()
                    } else {
                        x.animateTo(0f, Bevegelse.fjaer(), initialVelocity = fart)
                    }
                },
            )
            .graphicsLayer {
                translationX = x.value
                alpha = 1f - (abs(x.value) / bredde).coerceIn(0f, 1f) * 0.7f
            }
            .trykkSkala(kilde, Bevegelse.TRYKK_STOR),
    ) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Bokstavmerke(if (f.erStartside) "Bifrost" else f.vertsnavn, storrelse = 26)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = { haptikk.lett(); lukk() }, modifier = Modifier.size(28.dp)) { Icon(Icons.Rounded.Close, "Lukk fanen", Modifier.size(18.dp)) }
            }
            Spacer(Modifier.height(10.dp))
            Text(
                if (f.erStartside) "Ny fane" else f.tittel.ifBlank { f.vertsnavn },
                style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.weight(1f))
            if (!f.erStartside) Text(f.vertsnavn, style = Mono.copy(color = Farger.dempet, fontSize = 11.sp), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

// ---------- bokmerker ----------

@Composable
fun Bokmerkeliste(app: BifrostApp, aapne: (String) -> Unit, lukk: () -> Unit) {
    val bokmerker by app.lager.bokmerkerFlyt.collectAsState()
    val haptikk = rememberHaptikk()
    val grupper = remember(bokmerker) {
        bokmerker.groupBy { it.sti.joinToString(" › ") }.toSortedMap(compareBy<String> { rot ->
            listOf("Verktøylinje", "Meny", "Andre").indexOfFirst { rot.startsWith(it) }.let { if (it < 0) 9 else it }
        }.thenBy { it })
    }
    Skjermramme("Bokmerker", lukk) {
        if (bokmerker.isEmpty()) {
            Text(
                "Ingen bokmerker ennå. Trykk ⋮ og stjerna for å bokmerke en side. Kobler du til Skjold Cloud, kommer bokmerkene fra de andre enhetene dine hit.",
                color = Farger.dempet, modifier = Modifier.padding(24.dp),
            )
        }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            grupper.forEach { (mappe, liste) ->
                item(key = "mappe:$mappe") {
                    Row(Modifier.animateItem(Bevegelse.inn(Bevegelse.MIDDELS), Bevegelse.fjaer(), Bevegelse.ut(Bevegelse.MIDDELS_UT)).padding(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.Folder, null, tint = Farger.aksent, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(mappe, style = MaterialTheme.typography.labelLarge, color = Farger.dempet)
                    }
                }
                items(liste, key = { "bm:" + it.sti.joinToString("/") + "\n" + it.url }) { b ->
                    Listerad(b.tittel.ifBlank { b.url }, b.url, { aapne(b.url) }, Modifier.animateItem(Bevegelse.inn(Bevegelse.MIDDELS), Bevegelse.fjaer(), Bevegelse.ut(Bevegelse.MIDDELS_UT))) {
                        IconButton(onClick = { haptikk.advarsel(); app.lager.fjernBokmerke(b) }) { Icon(Icons.Rounded.DeleteOutline, "Slett bokmerket", tint = Farger.dempet) }
                    }
                }
            }
        }
    }
}

// ---------- historikk ----------

@Composable
fun Historikkliste(app: BifrostApp, aapne: (String) -> Unit, lukk: () -> Unit) {
    val historikk by app.lager.historikkFlyt.collectAsState()
    var sok by remember { mutableStateOf("") }
    var tom by remember { mutableStateOf(false) }
    val haptikk = rememberHaptikk()
    val norsk = remember { Locale.forLanguageTag("nb-NO") }
    val grupper = remember(historikk, sok) {
        val q = sok.trim().lowercase()
        historikk.filter { q.isEmpty() || it.tittel.lowercase().contains(q) || it.url.lowercase().contains(q) }
            .groupBy { Instant.ofEpochMilli(it.t).atZone(ZoneId.systemDefault()).toLocalDate() }
    }
    Skjermramme("Historikk", lukk, handlinger = {
        IconButton(onClick = { tom = true }, enabled = historikk.isNotEmpty()) { Icon(Icons.Rounded.DeleteSweep, "Tøm historikken") }
    }) {
        Column(Modifier.fillMaxSize()) {
            OutlinedTextField(
                sok, { sok = it },
                placeholder = { Text("Søk i historikken") },
                leadingIcon = { Icon(Icons.Rounded.Search, null) },
                singleLine = true,
                shape = RoundedCornerShape(999.dp),
                colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Farger.aksent, unfocusedBorderColor = Farger.kant),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
            )
            LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(bottom = 24.dp)) {
                grupper.forEach { (dag, liste) ->
                    item(key = "dag:$dag") {
                        val idag = LocalDate.now()
                        Text(
                            when (dag) {
                                idag -> "I dag"
                                idag.minusDays(1) -> "I går"
                                else -> dag.format(DateTimeFormatter.ofPattern("EEEE d. MMMM yyyy", norsk)).replaceFirstChar { it.uppercase() }
                            },
                            style = MaterialTheme.typography.labelLarge, color = Farger.dempet,
                            modifier = Modifier.animateItem(Bevegelse.inn(Bevegelse.MIDDELS), Bevegelse.fjaer(), Bevegelse.ut(Bevegelse.MIDDELS_UT))
                                .padding(start = 18.dp, top = 18.dp, bottom = 6.dp),
                        )
                    }
                    items(liste, key = { "h:" + it.url }) { h ->
                        Listerad(h.tittel.ifBlank { h.url }, h.url, { aapne(h.url) }, Modifier.animateItem(Bevegelse.inn(Bevegelse.MIDDELS), Bevegelse.fjaer(), Bevegelse.ut(Bevegelse.MIDDELS_UT))) {
                            IconButton(onClick = { haptikk.lett(); app.lager.fjernHistorikk(h.url) }) { Icon(Icons.Rounded.Close, "Fjern", tint = Farger.dempet) }
                        }
                    }
                }
            }
        }
    }
    if (tom) {
        AlertDialog(
            onDismissRequest = { tom = false },
            title = { Text("Tømme historikken?") },
            text = { Text("Historikken på denne telefonen slettes. Historikk som allerede er synket, ligger fortsatt i Skjold Cloud og på de andre enhetene.") },
            confirmButton = { TextButton(onClick = { haptikk.advarsel(); app.lager.tomHistorikk(); tom = false }) { Text("Tøm") } },
            dismissButton = { TextButton(onClick = { tom = false }) { Text("Avbryt") } },
            containerColor = Farger.flate2,
        )
    }
}

@Composable
private fun Listerad(tittel: String, url: String, trykk: () -> Unit, modifier: Modifier = Modifier, slutt: @Composable () -> Unit) {
    Row(
        modifier.fillMaxWidth().clickable(onClick = trykk).padding(start = 18.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Bokstavmerke(vert(url), storrelse = 34)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(tittel, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyLarge)
            Text(url, maxLines = 1, overflow = TextOverflow.Ellipsis, style = Mono.copy(color = Farger.dempet, fontSize = 11.sp))
        }
        slutt()
    }
}

// ---------- dialoger fra nettsidene ----------

@Composable
fun NettsideDialog(d: Dialoger.Dialog) {
    val tittel: (@Composable () -> Unit)? = if (d.tittel.isNotBlank()) { { Text(d.tittel) } } else null
    when (d) {
        is Dialoger.Dialog.Varsel -> AlertDialog(
            onDismissRequest = d::avbryt, title = tittel, text = { Text(d.melding) },
            confirmButton = { TextButton(onClick = d::avbryt) { Text("OK") } }, containerColor = Farger.flate2,
        )
        is Dialoger.Dialog.Bekreft -> AlertDialog(
            onDismissRequest = d::avbryt, title = tittel, text = { Text(d.melding) },
            confirmButton = { TextButton(onClick = { d.svar(true) }) { Text("OK") } },
            dismissButton = { TextButton(onClick = { d.svar(false) }) { Text("Avbryt") } }, containerColor = Farger.flate2,
        )
        is Dialoger.Dialog.Tekst -> {
            var tekst by remember(d) { mutableStateOf(d.standard) }
            AlertDialog(
                onDismissRequest = d::avbryt, title = tittel,
                text = {
                    Column {
                        if (d.melding.isNotBlank()) Text(d.melding, Modifier.padding(bottom = 10.dp))
                        OutlinedTextField(tekst, { tekst = it }, singleLine = true)
                    }
                },
                confirmButton = { TextButton(onClick = { d.svar(tekst) }) { Text("OK") } },
                dismissButton = { TextButton(onClick = d::avbryt) { Text("Avbryt") } }, containerColor = Farger.flate2,
            )
        }
        is Dialoger.Dialog.Valg -> {
            val valgte = remember(d) { mutableStateListOf<String>().apply { addAll(d.valg.filter { it.selected }.map { it.id }) } }
            AlertDialog(
                onDismissRequest = d::avbryt, title = tittel,
                text = {
                    Column(Modifier.verticalScroll(rememberScrollState())) {
                        d.valg.forEach { c ->
                            val paa = c.id in valgte
                            Row(
                                Modifier.fillMaxWidth().selectable(selected = paa, enabled = !c.disabled) {
                                    if (d.flere) { if (paa) valgte.remove(c.id) else valgte.add(c.id) }
                                    else d.svar(listOf(c))
                                }.padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (d.flere) Checkbox(paa, null, enabled = !c.disabled, colors = CheckboxDefaults.colors(checkedColor = Farger.aksent))
                                else RadioButton(paa, null, enabled = !c.disabled, colors = RadioButtonDefaults.colors(selectedColor = Farger.aksent))
                                Spacer(Modifier.width(10.dp))
                                Text(c.label)
                            }
                        }
                    }
                },
                confirmButton = {
                    if (d.flere) TextButton(onClick = { d.svar(d.valg.filter { it.id in valgte }) }) { Text("OK") }
                },
                dismissButton = { TextButton(onClick = d::avbryt) { Text("Avbryt") } }, containerColor = Farger.flate2,
            )
        }
    }
}
