@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package no.kristo.skjold.huske.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.PaddingValues
import no.kristo.skjold.huske.Gruppe
import no.kristo.skjold.huske.HuskeVm
import no.kristo.skjold.huske.Liste
import no.kristo.skjold.huske.Oversikt
import no.kristo.skjold.huske.Valg
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens

/*
 * Skallet: én, to eller tre ruter etter vindusstørrelsen (WindowSizeClass, også for Android Fold):
 *  - Kompakt (telefon, Fold lukket): Hjem → liste → detaljer som ark.
 *  - Medium (Fold åpen, lite nettbrett): lister | oppgaver, detaljer som ark.
 *  - Bred (nettbrett, Fold på tvers, ChromeOS): lister | oppgaver | detaljer.
 */
@Composable
fun HuskeApp(vm: HuskeVm, bredde: WindowWidthSizeClass) {
    val okt = vm.okt
    if (okt == null) { Innlogging(vm.innloggingFeil) { vm.loggetInn(it) }; return }
    val kolonner = when (bredde) { WindowWidthSizeClass.Compact -> 1; WindowWidthSizeClass.Medium -> 2; else -> 3 }
    val f = H.f
    val snack = remember { SnackbarHostState() }
    LaunchedEffect(vm.toast) { vm.toast?.let { snack.showSnackbar(it); vm.toast = null } }
    LaunchedEffect(vm.feil) { vm.feil?.let { snack.showSnackbar(it); vm.feil = null } }

    Box(Modifier.fillMaxSize().background(f.bg)) {
        if (vm.visInnstillinger) {
            BackHandler { vm.visInnstillinger = false }
            Innstillinger(vm) { vm.visInnstillinger = false }
        } else when (kolonner) {
            1 -> {
                BackHandler(enabled = vm.valgt != null) { vm.valgt = null }
                AnimatedContent(vm.valgt, label = "side", transitionSpec = {
                    if (targetState != null) slideInHorizontally { it / 3 } + fadeIn() togetherWith fadeOut()
                    else fadeIn() togetherWith slideOutHorizontally { it / 3 } + fadeOut()
                }) { v ->
                    if (v == null) Hjem(vm, kolonner = 1, onInnstillinger = { vm.visInnstillinger = true })
                    else Oppgaver(vm, v, visTilbake = true)
                }
            }
            else -> Row(Modifier.fillMaxSize()) {
                Box(Modifier.width(if (kolonner == 2) 330.dp else 300.dp).fillMaxHeight()) { Hjem(vm, kolonner, onInnstillinger = { vm.visInnstillinger = true }) }
                Box(Modifier.width(1.dp).fillMaxHeight().background(f.line))
                Box(Modifier.weight(1f).fillMaxHeight()) {
                    val v = vm.valgt ?: Valg.Fast("na")
                    Oppgaver(vm, v, visTilbake = false)
                }
                if (kolonner == 3) {
                    Box(Modifier.width(1.dp).fillMaxHeight().background(f.line))
                    Box(Modifier.width(360.dp).fillMaxHeight().statusBarsPadding()) {
                        val o = vm.detalj?.let { vm.oversikt?.items?.get(it) }
                        if (o != null) Detaljer(vm, o) { vm.detalj = null }
                        else Column(Modifier.fillMaxSize().padding(32.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                            Ikon(Ik.gjort, f.muted, storrelse = 32.dp)
                            Spacer(Modifier.height(10.dp))
                            Text("Velg en oppgave for å se detaljene", style = H.liten, color = f.muted)
                        }
                    }
                }
            }
        }
        // Detaljene som ark (telefon og Fold åpen).
        if (kolonner < 3 && !vm.visInnstillinger) {
            val o = vm.detalj?.let { vm.oversikt?.items?.get(it) }
            if (o != null) {
                val ark = rememberModalBottomSheetState(skipPartiallyExpanded = true)
                ModalBottomSheet(onDismissRequest = { vm.detalj = null }, sheetState = ark, containerColor = f.surface, scrimColor = f.scrim) {
                    Detaljer(vm, o) { vm.detalj = null }
                }
            }
        }
        SnackbarHost(snack, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().imePadding().padding(bottom = 72.dp))
    }
}

/** Hjem (telefon) og sidepanelet (Fold og nettbrett): hilsen, de faste listene som fliser, gruppene med listene. */
@Composable
fun Hjem(vm: HuskeVm, kolonner: Int, onInnstillinger: () -> Unit) {
    val f = H.f
    val o = vm.oversikt
    var nyListe by remember { mutableStateOf(false) }
    var nyGruppe by remember { mutableStateOf(false) }
    var omdop by remember { mutableStateOf<Gruppe?>(null) }
    var del by remember { mutableStateOf<Liste?>(null) }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().height(60.dp).padding(start = 20.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Logo(f.ink)
            if (kolonner > 1) { Spacer(Modifier.width(10.dp)); Text("Huske", style = H.knapp.copy(fontSize = 16.sp), color = f.ink) }
            Spacer(Modifier.weight(1f))
            if (vm.frakoblet) { Ikon(Ik.sky, f.muted, storrelse = 18.dp); Spacer(Modifier.width(10.dp)) }
            Box(Modifier.size(38.dp).clip(CircleShape).clickable(onClick = onInnstillinger), contentAlignment = Alignment.Center) { Ikon(Ik.tannhjul, f.ink, storrelse = 19.dp) }
            Spacer(Modifier.width(6.dp))
            Profil(o?.me?.initials ?: "?", onInnstillinger)
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp)) {
            if (kolonner == 1) item("hilsen") {
                Column(Modifier.padding(start = 6.dp, top = 8.dp, bottom = 16.dp)) {
                    Text("Huske", style = H.tittel, color = f.ink)
                    Text((o?.hello ?: "").uppercase(), style = H.mono.copy(letterSpacing = H.overskrift.letterSpacing), color = f.muted)
                }
            }
            if (o == null) {
                item("tom") { Text(if (vm.laster) "Henter …" else if (vm.frakoblet) "Uten nett. Listene kommer når nettet er tilbake." else "", style = H.liten, color = f.muted, modifier = Modifier.padding(16.dp)) }
                return@LazyColumn
            }
            item("fliser") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    o.smart.chunked(2).forEach { rad ->
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            rad.forEach { s -> Flis(s.id, s.name, s.count, vm.valgt == Valg.Fast(s.id) && kolonner > 1, { vm.valgt = Valg.Fast(s.id); vm.detalj = null }, Modifier.weight(1f)) }
                            if (rad.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
            for (g in o.groups) {
                item("g-" + g.id) { GruppeTopp(vm, g, onOmdop = { omdop = g }, onNy = { nyGruppe = true }) }
                if (!g.collapsed) items(g.lists.mapNotNull { o.liste(it) }, key = { "l-" + g.id + it.id }) { l -> ListeRad(vm, o, l, onDel = { del = l }) }
            }
            val uten = o.ungrouped.mapNotNull { o.liste(it) }
            if (uten.isNotEmpty()) {
                item("g-uten") { Smaoverskrift(if (o.groups.isEmpty()) "Lister" else "Uten gruppe", modifier = Modifier.padding(start = 10.dp, top = 18.dp, bottom = 6.dp)) }
                items(uten, key = { "l-uten-" + it.id }) { l -> ListeRad(vm, o, l, onDel = { del = l }) }
            }
            item("ny") {
                Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    Row(Modifier.clip(RoundedCornerShape(12.dp)).clickable { nyListe = true }.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Ikon(Ik.pluss, f.muted, storrelse = 16.dp); Spacer(Modifier.width(10.dp)); Text("Ny liste", style = H.knapp, color = f.muted)
                    }
                    Row(Modifier.clip(RoundedCornerShape(12.dp)).clickable { nyGruppe = true }.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Ikon(Ik.alt, f.muted, storrelse = 16.dp); Spacer(Modifier.width(10.dp)); Text("Ny gruppe", style = H.knapp, color = f.muted)
                    }
                }
            }
            o.haText?.let { t ->
                item("ha") {
                    Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(7.dp).clip(CircleShape).background(HuskeTokens.Felles.synced))
                        Spacer(Modifier.width(8.dp))
                        Text(t, style = H.mono, color = f.muted)
                    }
                }
            }
        }
        if (kolonner == 1) {
            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                vm.tolking?.let { Forstaar(it.chips, vm.lokalTolking) }
                Skrivefelt(vm.tekst, vm::skriv, vm::leggTil)
            }
        }
    }
    if (nyListe) NyListeArk(vm) { nyListe = false }
    if (nyGruppe) TekstArk("Ny gruppe", "Navn på gruppen", "", "Lag gruppe", { vm.nyGruppe(it) }) { nyGruppe = false }
    omdop?.let { g -> TekstArk("Gi nytt navn", "Navn på gruppen", g.name, "Lagre", { vm.omdopGruppe(g, it) }) { omdop = null } }
    del?.let { l -> DelArk(vm, l) { del = null } }
}

@Composable
private fun GruppeTopp(vm: HuskeVm, g: Gruppe, onOmdop: () -> Unit, onNy: () -> Unit) {
    val f = H.f
    var meny by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 6.dp).clip(RoundedCornerShape(8.dp)).clickable { vm.lukkGruppe(g) }.padding(start = 10.dp, end = 4.dp, top = 2.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Smaoverskrift(g.name, modifier = Modifier.weight(1f))
        Ikon(if (g.collapsed) Ik.pil else Ik.ned, f.muted, storrelse = 14.dp)
        Box {
            Box(Modifier.size(28.dp).clip(CircleShape).clickable { meny = true }, contentAlignment = Alignment.Center) { Ikon(Ik.mer, f.muted, storrelse = 16.dp, strek = 2.6f) }
            DropdownMenu(meny, { meny = false }) {
                DropdownMenuItem({ Text("Gi nytt navn") }, { meny = false; onOmdop() })
                DropdownMenuItem({ Text("Ny gruppe") }, { meny = false; onNy() })
                DropdownMenuItem({ Text("Slett gruppen (listene blir uten gruppe)") }, { meny = false; vm.slettGruppe(g) })
            }
        }
    }
}

/** En liste i sidepanelet: fargeprikk, navn, merket-tall, avatarene når den er delt, og antall åpne. Langt trykk: meny. */
@Composable
private fun ListeRad(vm: HuskeVm, o: Oversikt, l: Liste, onDel: () -> Unit) {
    val f = H.f
    val valgt = vm.valgt == Valg.Liste(l.id)
    var meny by remember { mutableStateOf(false) }
    val merket = l.order.count { o.items[it]?.flag == true }
    Box {
        Row(
            Modifier.fillMaxWidth().height(44.dp).clip(RoundedCornerShape(12.dp)).background(if (valgt) f.selected else Color.Transparent)
                .combinedClick(onClick = { vm.valgt = Valg.Liste(l.id); vm.detalj = null }, onLong = { meny = true }).padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(9.dp).clip(CircleShape).background(farge(l.color, HuskeTokens.Felles.now)))
            Spacer(Modifier.width(12.dp))
            Text(l.name, style = H.knapp.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Medium), color = f.ink, modifier = Modifier.weight(1f), maxLines = 1)
            if (merket > 0) {
                Box(Modifier.size(16.dp).clip(CircleShape).background(HuskeTokens.Felles.flagged), contentAlignment = Alignment.Center) { Text("!", style = H.mono, color = HuskeTokens.Felles.onAvatar) }
                Spacer(Modifier.width(8.dp))
            }
            if (l.members.size > 1) { Avatarer(l.members.map { it.name to it.color }, 18.dp); Spacer(Modifier.width(4.dp)) }
            Text("${l.open}", style = H.mono.copy(fontSize = 12.sp), color = f.muted)
        }
        DropdownMenu(meny, { meny = false }) {
            DropdownMenuItem({ Text("Del lista") }, { meny = false; onDel() })
            o.groups.forEach { g -> if (l.id !in g.lists) DropdownMenuItem({ Text("Flytt til ${g.name}") }, { meny = false; vm.flyttListe(l.id, g.id) }) }
            if (l.id !in o.ungrouped) DropdownMenuItem({ Text("Uten gruppe") }, { meny = false; vm.flyttListe(l.id, null) })
            val gruppe = o.groups.find { l.id in it.lists }
            val rekke = gruppe?.lists ?: o.ungrouped
            val i = rekke.indexOf(l.id)
            if (i > 0) DropdownMenuItem({ Text("Flytt opp") }, { meny = false; vm.listeRekkefolge(gruppe?.id, rekke.toMutableList().apply { add(i - 1, removeAt(i)) }) })
            if (i in 0 until rekke.size - 1) DropdownMenuItem({ Text("Flytt ned") }, { meny = false; vm.listeRekkefolge(gruppe?.id, rekke.toMutableList().apply { add(i + 1, removeAt(i)) }) })
        }
    }
}

/** Klikk og langt trykk på samme flate. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
fun Modifier.combinedClick(onClick: () -> Unit, onLong: () -> Unit): Modifier = this.combinedClickable(onClick = onClick, onLongClick = onLong)
