@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package no.kristo.skjold.huske.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import no.kristo.skjold.huske.HuskeVm
import no.kristo.skjold.huske.Liste

/** Felles ramme for arkene: tittel, forklaring, innhold og en hvit/gull kapselknapp nederst. */
@Composable
fun Ark(tittel: String, tekst: String? = null, knapp: String, kanLagre: Boolean = true, onLagre: () -> Unit, onLukk: () -> Unit, innhold: @Composable () -> Unit) {
    val f = H.f
    val stat = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onLukk, sheetState = stat, containerColor = f.surface, scrimColor = f.scrim) {
        Column(Modifier.fillMaxWidth().imePadding().navigationBarsPadding().padding(start = 22.dp, end = 22.dp, bottom = 18.dp)) {
            Text(tittel, style = H.listeTittel, color = f.ink)
            if (tekst != null) Text(tekst, style = H.liten, color = f.muted, modifier = Modifier.padding(top = 6.dp))
            Spacer(Modifier.height(16.dp))
            innhold()
            Spacer(Modifier.height(20.dp))
            Row(Modifier.fillMaxWidth().height(50.dp).clip(RoundedCornerShape(50)).background(if (kanLagre) f.goldFill else f.surfaceRaised)
                .clickable(enabled = kanLagre) { onLagre(); onLukk() }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                Text(knapp, style = H.knapp, color = if (kanLagre) f.onGold else f.muted)
            }
        }
    }
}

@Composable
private fun Feltboks(verdi: String, onEndre: (String) -> Unit, hint: String) {
    val f = H.f
    Tekstfelt(verdi, onEndre, hint, H.brod, Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(RoundedCornerShape(14.dp)).background(f.surfaceRaised).padding(horizontal = 14.dp, vertical = 15.dp), sendVedFerdig = true)
}

/** Ett tekstfelt (ny gruppe, nytt navn). */
@Composable
fun TekstArk(tittel: String, hint: String, start: String, knapp: String, onLagre: (String) -> Unit, onLukk: () -> Unit) {
    var t by remember { mutableStateOf(start) }
    Ark(tittel, if (tittel == "Ny gruppe") "Grupper samler lister, for eksempel «Familien» og «Bare meg»." else null, knapp, t.isNotBlank(), { onLagre(t.trim()) }, onLukk) {
        Feltboks(t, { t = it.take(60) }, hint)
    }
}

/** Ny liste: navn, gruppe og hvem den deles med. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NyListeArk(vm: HuskeVm, onLukk: () -> Unit) {
    val o = vm.oversikt ?: return
    var navn by remember { mutableStateOf("") }
    var gruppe by remember { mutableStateOf(o.groups.firstOrNull()?.id) }
    val med = remember { mutableStateListOf<String>() }
    Ark("Ny liste", null, "Lag lista", navn.isNotBlank(), { vm.nyListe(navn.trim(), null, med.toList(), gruppe) }, onLukk) {
        Feltboks(navn, { navn = it.take(60) }, "Navn på lista")
        if (o.groups.isNotEmpty()) {
            Smaoverskrift("Gruppe", modifier = Modifier.padding(top = 18.dp, bottom = 8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                o.groups.forEach { g -> Kapsel(g.name, aktiv = gruppe == g.id) { gruppe = g.id } }
                Kapsel("Uten gruppe", aktiv = gruppe == null) { gruppe = null }
            }
        }
        val andre = o.members.filter { it.id != o.me.id }
        if (andre.isNotEmpty()) {
            Smaoverskrift("Del med", modifier = Modifier.padding(top = 18.dp, bottom = 8.dp))
            Personvalg(andre.map { it.id to it.name }, med)
        }
    }
}

/** Del en liste: kryss av for hvem som skal se den. */
@Composable
fun DelArk(vm: HuskeVm, l: Liste, onLukk: () -> Unit) {
    val o = vm.oversikt ?: return
    if (!l.mine) {
        Ark("Del «${l.name}»", "Bare den som eier lista kan endre hvem den er delt med.", "Lukk", true, {}, onLukk) {}
        return
    }
    val med = remember(l.id) { mutableStateListOf<String>().apply { addAll(l.members.mapNotNull { it.userId }.filter { it != o.me.id }) } }
    Ark("Del «${l.name}»", "De du deler med ser lista og endringene med en gang, og kan få oppgaver.", "Lagre", true,
        { vm.delListe(l.id, med.toList()) }, onLukk) {
        val andre = o.members.filter { it.id != o.me.id }
        if (andre.isEmpty()) Text("Ingen andre brukere på serveren ennå.", style = H.liten, color = H.f.muted)
        else Personvalg(andre.map { it.id to it.name }, med)
    }
}

@Composable
private fun Personvalg(personer: List<Pair<String, String>>, valgt: MutableList<String>) {
    val f = H.f
    Column {
        personer.forEach { (id, navn) ->
            val paa = id in valgt
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { if (paa) valgt.remove(id) else valgt.add(id) }.padding(vertical = 8.dp, horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Avatar(navn, storrelse = 28.dp)
                Spacer(Modifier.width(12.dp))
                Text(navn, style = H.brod, color = f.ink, modifier = Modifier.weight(1f))
                Sjekk(paa, onClick = { if (paa) valgt.remove(id) else valgt.add(id) }, storrelse = 22.dp)
            }
        }
    }
}
