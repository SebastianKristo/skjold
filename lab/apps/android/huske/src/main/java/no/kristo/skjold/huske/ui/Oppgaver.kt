@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package no.kristo.skjold.huske.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.toMutableStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.zIndex
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import no.kristo.skjold.huske.HuskeVm
import no.kristo.skjold.huske.Liste
import no.kristo.skjold.huske.Oppgave
import no.kristo.skjold.huske.Oversikt
import no.kristo.skjold.huske.Valg
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens

/** En seksjon slik lista viser den: tittel (valgfri), tone («over» = forfalt, rød) og oppgavene. */
private data class Del(val key: String, val tittel: String?, val tone: String?, val farge: String?, val ids: List<Long>)

/** Oppgavene i en fast visning (Nå, Fremover …) eller en liste. Skrivefeltet ligger nederst. */
@Composable
fun Oppgaver(vm: HuskeVm, valg: Valg, visTilbake: Boolean) {
    val f = H.f
    val o = vm.oversikt
    var del by remember { mutableStateOf<Liste?>(null) }
    var visGjort by remember(valg) { mutableStateOf(false) }
    val liste = (valg as? Valg.Liste)?.let { o?.liste(it.id) }
    val smart = (valg as? Valg.Fast)?.let { v -> o?.smart?.find { it.id == v.id } }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (visTilbake) {
                Row(Modifier.clip(RoundedCornerShape(50)).clickable { vm.valgt = null }.padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Ikon(Ik.tilbake, f.goldText, storrelse = 18.dp, strek = 2.4f)
                    Spacer(Modifier.width(4.dp))
                    Text("Lister", style = H.knapp, color = f.goldText)
                }
            }
            Spacer(Modifier.weight(1f))
            if (vm.frakoblet) Text("Uten nett", style = H.mono, color = f.muted, modifier = Modifier.padding(end = 12.dp))
        }
        // Toppen: prikk + tittel + stolpemåleren, undertekst, deling.
        Column(Modifier.padding(horizontal = 22.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (liste != null) { Box(Modifier.size(12.dp).clip(CircleShape).background(farge(liste.color, HuskeTokens.Felles.now))); Spacer(Modifier.width(12.dp)) }
                else if (smart != null) { Ikon(Ik.forFast(smart.id), fastFarge(smart.id), storrelse = 24.dp); Spacer(Modifier.width(10.dp)) }
                Text(liste?.name ?: smart?.name ?: "", style = H.listeTittel, color = f.ink, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                if (liste != null) { Spacer(Modifier.width(14.dp)); Stolpemaaler(liste.meter, Modifier.size(width = 32.dp, height = 22.dp).semantics { contentDescription = liste.meterText }) }
            }
            Text(liste?.sub ?: smart?.let { "${it.description} · ${it.count}" } ?: "", style = H.mono, color = f.muted, modifier = Modifier.padding(top = 4.dp))
            if (liste != null) {
                Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                    val andre = liste.members.filter { it.userId != o?.me?.id }
                    if (andre.isNotEmpty()) { Avatarer(liste.members.take(4).map { it.name to it.color }); Spacer(Modifier.width(8.dp)); Text(liste.sharedText ?: "", style = H.liten, color = f.muted, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    else Text("Bare deg", style = H.liten, color = f.muted, modifier = Modifier.weight(1f))
                    Kapsel("Del", Ik.del) { del = liste }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        if (o == null) { Box(Modifier.weight(1f)); }
        else {
            val deler = when {
                liste != null -> listOf(Del("apne", null, null, null, liste.order))
                valg is Valg.Fast -> o.views[valg.id].orEmpty().map { Del(it.key, it.title, it.tone, it.color, it.ids) }
                else -> emptyList()
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (liste != null) ListeMedDra(vm, o, liste, visGjort) { visGjort = !visGjort }
                else Visning(vm, o, deler, (valg as? Valg.Fast)?.id ?: "")
            }
        }
        Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            vm.tolking?.let { t -> Forstaar(t.chips.filter { it.kind != "title" }, vm.lokalTolking) }
            Skrivefelt(vm.tekst, vm::skriv, vm::leggTil, hint = if (liste != null) "Ny i ${liste.name} … «melk i morgen»" else "Ny oppgave … prøv «tannlege fredag kl 10»")
        }
    }
    del?.let { l -> DelArk(vm, l) { del = null } }
}

/** En fast visning: seksjonene fra serveren (forfalt i rødt). */
@Composable
private fun Visning(vm: HuskeVm, o: Oversikt, deler: List<Del>, id: String) {
    val f = H.f
    val tomt = deler.all { d -> d.ids.none { o.items.containsKey(it) } }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 12.dp)) {
        if (id == "na" || id == "alt") itemsIndexed(vm.ventende.toList(), key = { i, v -> "v-$i-${v.tekst}" }) { _, v -> VentendeRad(v.tittel) }
        for (d in deler) {
            val rader = d.ids.mapNotNull { o.items[it] }
            if (rader.isEmpty()) continue
            if (d.tittel != null) item("s-" + d.key) {
                Row(Modifier.padding(start = 10.dp, top = 16.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (d.farge != null) { Box(Modifier.size(7.dp).clip(CircleShape).background(farge(d.farge, f.muted))); Spacer(Modifier.width(8.dp)) }
                    Smaoverskrift("${d.tittel} · ${rader.size}", if (d.tone == "over") f.danger else f.muted)
                }
            }
            items(rader, key = { "${d.key}-${it.id}" }) { x -> Rad(vm, o, x, iListe = false) }
        }
        if (tomt && vm.ventende.isEmpty()) item("tom") { Tomt(id) }
    }
}

@Composable
private fun Tomt(id: String) {
    val f = H.f
    Column(Modifier.fillMaxWidth().padding(top = 60.dp, start = 32.dp, end = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Ikon(if (id == "gjort") Ik.gjort else Ik.gnist, f.muted, storrelse = 28.dp, strek = 1.6f)
        Spacer(Modifier.height(10.dp))
        Text(if (id == "na") "Ingenting nå" else "Tomt her", style = H.knapp, color = f.ink)
        Spacer(Modifier.height(4.dp))
        Text("Skriv det du vil huske i feltet under, slik du ville sagt det.", style = H.liten, color = f.muted)
    }
}

@Composable
private fun VentendeRad(tittel: String) {
    val f = H.f
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(24.dp).clip(CircleShape).background(f.line))
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(tittel, style = H.brod, color = f.muted)
            MetaTekst("Venter på nett", Ik.sky, f.muted)
        }
    }
}

/**
 * En liste med dra og slipp: hold inne en rad og dra den opp eller ned.
 * Ny rekkefølge sendes når du slipper (PUT /api/huske/lists/:id/order).
 */
@Composable
private fun ListeMedDra(vm: HuskeVm, o: Oversikt, liste: Liste, visGjort: Boolean, onVisGjort: () -> Unit) {
    val f = H.f
    val haptikk = LocalHapticFeedback.current
    val stat = rememberLazyListState()
    val rekke = remember(liste.order) { liste.order.filter { o.items.containsKey(it) }.toMutableStateList() }
    var drar by remember { mutableStateOf<Long?>(null) }
    var forskyvning by remember { mutableFloatStateOf(0f) }
    val venter = vm.ventende.filter { it.liste == liste.id }

    LazyColumn(Modifier.fillMaxSize(), state = stat, contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 12.dp)) {
        itemsIndexed(venter, key = { i, v -> "v-$i-${v.tekst}" }) { _, v -> VentendeRad(v.tittel) }
        items(rekke, key = { it }) { id ->
            val x = o.items[id] ?: return@items
            val denne = drar == id
            Box(
                Modifier
                    .then(if (denne) Modifier else Modifier.animateItem())
                    .zIndexHvis(denne)
                    .graphicsLayer { translationY = if (denne) forskyvning else 0f; scaleX = if (denne) 1.02f else 1f; scaleY = if (denne) 1.02f else 1f }
                    .then(if (denne) Modifier.shadow(10.dp, RoundedCornerShape(14.dp), ambientColor = f.shadowTint, spotColor = f.shadowTint) else Modifier)
                    .pointerInput(id) {
                        detectDragGesturesAfterLongPress(
                            onDragStart = { drar = id; forskyvning = 0f; haptikk.performHapticFeedback(HapticFeedbackType.LongPress) },
                            onDragEnd = { drar = null; forskyvning = 0f; if (rekke.toList() != liste.order) vm.nyRekkefolge(liste.id, rekke.toList()) },
                            onDragCancel = { drar = null; forskyvning = 0f },
                            onDrag = { endring, d -> endring.consume(); forskyvning += d.y; byttVedBehov(stat, rekke, id, forskyvning)?.let { forskyvning = it } },
                        )
                    },
            ) { Rad(vm, o, x, iListe = true, drar = denne) }
        }
        if (rekke.isEmpty() && venter.isEmpty()) item("tom") { Tomt("liste") }
        if (liste.doneIds.isNotEmpty()) {
            item("gjort") {
                Row(Modifier.padding(start = 6.dp, top = 18.dp, bottom = 6.dp).clip(RoundedCornerShape(8.dp)).clickable(onClick = onVisGjort).padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Ikon(if (visGjort) Ik.ned else Ik.pil, f.muted, storrelse = 12.dp)
                    Spacer(Modifier.width(6.dp))
                    Smaoverskrift("Gjort · ${liste.doneIds.size}")
                }
            }
            if (visGjort) items(liste.doneIds.mapNotNull { o.items[it] }, key = { "g-" + it.id }) { x -> Rad(vm, o, x, iListe = true) }
        }
    }
}

private fun Modifier.zIndexHvis(paa: Boolean) = if (paa) this.zIndex(1f) else this

/** Bytter plass med naboen når raden er dratt forbi midten av den. Gir ny forskyvning, eller null. */
private fun byttVedBehov(stat: LazyListState, rekke: MutableList<Long>, id: Long, forskyvning: Float): Float? {
    val info = stat.layoutInfo.visibleItemsInfo
    val meg = info.find { it.key == id } ?: return null
    val midt = meg.offset + forskyvning + meg.size / 2f
    val mal = info.find { it.key is Long && it.key != id && midt > it.offset && midt < it.offset + it.size } ?: return null
    val fra = rekke.indexOf(id)
    val til = rekke.indexOf(mal.key as Long)
    if (fra < 0 || til < 0) return null
    rekke.add(til, rekke.removeAt(fra))
    return forskyvning + (meg.offset - mal.offset)
}

/** Én oppgave: haken, tittel, meta (dato, gjentakelse, sted, underoppgaver, liste), avatar og gullstolpen når den er merket. */
@Composable
fun Rad(vm: HuskeVm, o: Oversikt, x: Oppgave, iListe: Boolean, drar: Boolean = false) {
    val f = H.f
    val l = o.liste(x.list)
    val valgt = vm.detalj == x.id
    Row(
        Modifier.fillMaxWidth().heightIn(min = 58.dp).clip(RoundedCornerShape(14.dp))
            .background(if (drar) f.surfaceRaised else if (valgt) f.selected else Color.Transparent)
            .clickable { vm.detalj = x.id }.padding(start = 10.dp, end = 6.dp).animateContentSize(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Sjekk(x.done, onClick = { if (x.done) vm.angre(x.id) else vm.ferdig(x.id) })
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f).padding(vertical = 10.dp)) {
            OppgaveTittel(x.title, x.done)
            val meta = buildList {
                x.dueText?.let { add(Triple(it, Ik.fremover, when (x.dueState) { "over" -> f.danger; "today" -> f.goldText; else -> f.muted })) }
                if (x.snoozeUntil != null) add(Triple("Utsatt", Ik.bjelle, f.goldText))
                x.repText?.let { add(Triple(it, Ik.gjenta, f.muted)) }
                x.subsText?.let { add(Triple(it, Ik.alt, f.muted)) }
                x.placeText?.let { add(Triple(it, Ik.sted, f.muted)) }
            }
            if (meta.isNotEmpty() || (!iListe && l != null)) {
                androidx.compose.foundation.layout.FlowRow(Modifier.padding(top = 3.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    meta.forEach { (t, i, c) -> MetaTekst(t, i, c) }
                    if (!iListe && l != null) Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(6.dp).clip(CircleShape).background(farge(l.color, f.muted))); Spacer(Modifier.width(5.dp)); Text(l.name, style = H.mono, color = f.muted, maxLines = 1)
                    }
                }
            }
        }
        val hvem = x.assignee?.takeIf { it != o.me.id || (l?.members?.size ?: 0) > 1 }?.let { a -> l?.members?.find { it.userId == a }?.let { it.name to it.color } ?: o.members.find { it.id == a }?.let { it.name to null } }
        if (hvem != null) { Spacer(Modifier.width(8.dp)); Avatar(hvem.first, hvem.second) }
        if (x.flag) { Spacer(Modifier.width(8.dp)); Gullstolpe(Modifier.align(Alignment.Top).padding(end = 6.dp)) } else Spacer(Modifier.width(8.dp))
    }
}
