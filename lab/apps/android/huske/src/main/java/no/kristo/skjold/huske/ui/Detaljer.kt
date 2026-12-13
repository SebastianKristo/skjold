package no.kristo.skjold.huske.ui

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import no.kristo.skjold.huske.HuskeVm
import no.kristo.skjold.huske.Oppgave
import no.kristo.skjold.huske.ui.designsystem.HuskeTokens
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

private val REP = listOf("none" to "Gjentas ikke", "daily" to "Hver dag", "weekdays" to "Hverdager", "weekly" to "Hver uke", "biweekly" to "Annenhver uke", "monthly" to "Hver måned", "yearly" to "Hvert år")
private val EARLY = listOf("none" to "Når tiden kommer", "5m" to "5 min før", "15m" to "15 min før", "30m" to "30 min før", "1h" to "1 time før", "1d" to "1 dag før", "2d" to "2 dager før", "1w" to "1 uke før")
private val STEDER = listOf("store" to "Ved butikken", "home" to "Når jeg kommer hjem", "leave" to "Når jeg drar hjemmefra", "work" to "Når jeg kommer på jobb", "cabin" to "Når jeg kommer på hytta")

/** Detaljene for én oppgave: tittel, feltene, påminnelse med Utsett, underoppgaver, notat, «Endre med tekst» og Slett. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Detaljer(vm: HuskeVm, x: Oppgave, onLukk: () -> Unit) {
    val f = H.f
    val ctx = LocalContext.current
    val o = vm.oversikt ?: return
    val l = o.liste(x.list)
    var tittel by remember(x.id, x.title) { mutableStateOf(x.title) }
    var notat by remember(x.id, x.note) { mutableStateOf(x.note ?: "") }
    var nyUnder by remember(x.id) { mutableStateOf("") }
    var endreTekst by remember(x.id) { mutableStateOf("") }
    var bekreftSlett by remember(x.id) { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 20.dp, vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.clip(RoundedCornerShape(50)).background(f.selected).padding(horizontal = 10.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(8.dp).clip(CircleShape).background(farge(l?.color, HuskeTokens.Felles.now)))
                Spacer(Modifier.width(7.dp))
                Text(l?.name ?: "Uten liste", style = H.mono, color = f.ink)
            }
            Spacer(Modifier.weight(1f))
            Kapsel(if (x.flag) "Merket" else "Merk", Ik.merket, aktiv = x.flag) { vm.merk(x.id, !x.flag) }
            Spacer(Modifier.width(6.dp))
            Box(Modifier.size(36.dp).clip(CircleShape).clickable(onClick = onLukk), contentAlignment = Alignment.Center) { Ikon(Ik.lukk, f.muted, storrelse = 16.dp) }
        }
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.Top) {
            Sjekk(x.done, onClick = { if (x.done) vm.angre(x.id) else vm.ferdig(x.id) }, modifier = Modifier.padding(top = 4.dp), storrelse = 26.dp)
            Spacer(Modifier.width(12.dp))
            Tekstfelt(tittel, { tittel = it.take(200) }, "Tittel", H.listeTittel.copy(fontSize = H.tall.fontSize), Modifier.weight(1f),
                onFerdig = { if (tittel.isNotBlank() && tittel != x.title) vm.endre(x.id, JSONObject().put("title", tittel.trim())) })
        }
        Spacer(Modifier.height(14.dp))

        // Feltene.
        Felt(Ik.fremover, "Dato", x.due?.let { x.dueText?.replace(Regex(" \\d\\d:\\d\\d$"), "") ?: it } ?: "Legg til", dempet = x.due == null,
            onTom = x.due?.let { { vm.endre(x.id, JSONObject().put("due", JSONObject.NULL).put("time", JSONObject.NULL)) } }) {
            val d = x.due?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: LocalDate.now(ZoneId.of("Europe/Oslo"))
            DatePickerDialog(ctx, { _, aa, mm, dd -> vm.endre(x.id, JSONObject().put("due", LocalDate.of(aa, mm + 1, dd).toString())) }, d.year, d.monthValue - 1, d.dayOfMonth).show()
        }
        Felt(Ik.klokke, "Tid", x.time ?: "Hele dagen", dempet = x.time == null, onTom = x.time?.let { { vm.endre(x.id, JSONObject().put("time", JSONObject.NULL)) } }) {
            val (t, m) = x.time?.split(":")?.let { (it[0].toIntOrNull() ?: 9) to (it.getOrNull(1)?.toIntOrNull() ?: 0) } ?: (9 to 0)
            TimePickerDialog(ctx, { _, tt, mm ->
                val felt = JSONObject().put("time", "%02d:%02d".format(tt, mm))
                if (x.due == null) felt.put("due", o.today)
                vm.endre(x.id, felt)
            }, t, m, true).show()
        }
        Valgfelt(Ik.gjenta, "Gjentas", x.repText ?: "Gjentas ikke", x.repText == null, REP, x.rep) { vm.endre(x.id, JSONObject().put("rep", it)) }
        Valgfelt(Ik.bjelle, "Varsle meg", if (x.remindAt != null) EARLY.find { it.first == x.early }?.second ?: "Når tiden kommer" else if (x.due != null) "Når tiden kommer" else "Sett en dato først",
            false, EARLY, x.early, gull = true) { vm.endre(x.id, JSONObject().put("early", it)) }
        val stedValg = buildList {
            add("" to "Ingen")
            addAll(STEDER)
            vm.steder.forEach { add("p:${it.id}" to "Når jeg kommer til ${it.name}") }
        }
        val stedNa = x.geo?.let { g -> vm.steder.find { it.lat == g.optDouble("lat") && it.lon == g.optDouble("lon") }?.let { "p:${it.id}" } ?: "geo" } ?: x.place ?: ""
        Valgfelt(Ik.sted, "Sted", x.placeText ?: "Legg til sted", x.placeText == null, stedValg, stedNa) { v ->
            when {
                v.isEmpty() -> vm.endre(x.id, JSONObject().put("place", JSONObject.NULL).put("geo", JSONObject.NULL))
                v.startsWith("p:") -> vm.steder.find { "p:${it.id}" == v }?.let { p ->
                    vm.endre(x.id, JSONObject().put("place", p.place ?: JSONObject.NULL)
                        .put("geo", JSONObject().put("lat", p.lat).put("lon", p.lon).put("label", p.name).put("radius", p.radius).put("on", "arrive")))
                }
                else -> vm.endre(x.id, JSONObject().put("place", v).put("geo", JSONObject.NULL))
            }
        }
        val hvem = (l?.members?.mapNotNull { m -> m.userId?.let { it to m.name } } ?: listOf(o.me.id to o.me.name))
        val hvemNavn = x.assignee?.let { a -> hvem.find { it.first == a }?.second ?: o.members.find { it.id == a }?.name }
        Valgfelt(Ik.meg, "Hvem gjør det", hvemNavn?.substringBefore(' ') ?: "Ingen", hvemNavn == null, listOf("" to "Ingen") + hvem, x.assignee ?: "") {
            vm.endre(x.id, JSONObject().put("assignee", it.ifEmpty { JSONObject.NULL }))
        }
        Valgfelt(Ik.alt, "Liste", l?.name ?: "Uten liste", false, o.lists.map { it.id to it.name }, x.list ?: "") { if (it != x.list) vm.flyttTil(x.id, it) }

        // Påminnelsen og Utsett.
        if (x.remindAt != null && !x.done) {
            Seksjonstopp("Påminnelse", visTid(x.remindAt) + if (x.snoozeUntil != null) " · utsatt" else "")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                vm.utsettValg.forEach { u -> Kapsel(u.label) { vm.utsett(x.id, u.id) } }
                if (vm.utsettValg.isEmpty()) Kapsel("Utsett") { vm.utsett(x.id, null) }
                if (x.snoozeUntil != null) Kapsel("Fjern utsettelse") { vm.fjernUtsettelse(x.id) }
            }
        }

        // Underoppgaver.
        Seksjonstopp("Underoppgaver", x.subsText ?: "")
        x.subs.forEachIndexed { i, s ->
            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { vm.underoppgave(x, i) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Sjekk(s.done, onClick = { vm.underoppgave(x, i) }, storrelse = 20.dp)
                Spacer(Modifier.width(12.dp))
                OppgaveTittel(s.n, s.done)
            }
        }
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Ikon(Ik.pluss, f.muted, storrelse = 15.dp)
            Spacer(Modifier.width(12.dp))
            Tekstfelt(nyUnder, { nyUnder = it.take(120) }, "Legg til underoppgave", H.brod, Modifier.weight(1f),
                onFerdig = { if (nyUnder.isNotBlank()) { vm.underoppgave(x, null, nyUnder); nyUnder = "" } }, sendVedFerdig = true)
        }

        // Notat.
        Seksjonstopp("Notat", "")
        Tekstfelt(notat, { notat = it.take(2000) }, "Skriv et notat", H.brod,
            Modifier.fillMaxWidth().heightIn(min = 80.dp).clip(RoundedCornerShape(12.dp)).background(f.surfaceRaised).padding(12.dp),
            enLinje = false, onFerdig = { if (notat != (x.note ?: "")) vm.endre(x.id, JSONObject().put("note", notat.ifBlank { null } ?: JSONObject.NULL)) })

        // Endre med tekst (samme tolker som «Skriv som du snakker»).
        Seksjonstopp("Endre med tekst", "")
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).border(1.dp, f.line, RoundedCornerShape(14.dp)).padding(start = 12.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Ikon(Ik.gnist, f.goldText, storrelse = 16.dp)
            Spacer(Modifier.width(10.dp))
            Tekstfelt(endreTekst, { endreTekst = it.take(200) }, "«fredag kl 9», «hver mandag», «merk»", H.brod, Modifier.weight(1f).padding(vertical = 12.dp),
                onFerdig = { vm.endreMedTekst(x, endreTekst); endreTekst = "" }, sendVedFerdig = true)
        }

        x.sourceText?.let { s ->
            Row(Modifier.padding(top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(f.selected).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Ikon(Ik.gnist, f.goldText, storrelse = 15.dp)
                Spacer(Modifier.width(10.dp))
                Text("Laget av Glimt fra «$s»", style = H.liten, color = f.ink)
            }
        }

        Row(Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 24.dp), verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.weight(1f))
            if (bekreftSlett) {
                Text("Slette oppgaven?", style = H.liten, color = f.muted)
                Spacer(Modifier.width(10.dp))
                Kapsel("Avbryt") { bekreftSlett = false }
                Spacer(Modifier.width(6.dp))
                Text("Slett", style = H.knapp, color = f.danger, modifier = Modifier.clip(RoundedCornerShape(50)).clickable { vm.slett(x.id) }.padding(horizontal = 12.dp, vertical = 8.dp))
            } else Row(Modifier.clip(RoundedCornerShape(50)).clickable { bekreftSlett = true }.padding(horizontal = 12.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Ikon(Ik.soppel, f.danger, storrelse = 16.dp); Spacer(Modifier.width(6.dp)); Text("Slett", style = H.knapp, color = f.danger)
            }
        }
    }
}

private val visFormat = DateTimeFormatter.ofPattern("EEE d. MMM HH:mm", Locale.forLanguageTag("nb-NO"))
private fun visTid(iso: String): String = runCatching { ZonedDateTime.parse(iso).withZoneSameInstant(ZoneId.of("Europe/Oslo")).format(visFormat) }.getOrDefault(iso)

@Composable
private fun Seksjonstopp(tittel: String, hoyre: String) {
    Row(Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Smaoverskrift(tittel, modifier = Modifier.weight(1f))
        if (hoyre.isNotEmpty()) Text(hoyre, style = H.mono, color = H.f.muted)
    }
}

@Composable
private fun Felt(ikon: String, etikett: String, verdi: String, dempet: Boolean, gull: Boolean = false, onTom: (() -> Unit)? = null, onClick: () -> Unit) {
    val f = H.f
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(RoundedCornerShape(10.dp)).clickable(onClick = onClick).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Ikon(ikon, f.muted, storrelse = 18.dp)
        Spacer(Modifier.width(14.dp))
        Text(etikett, style = H.brod, color = f.ink, modifier = Modifier.weight(1f))
        Text(verdi, style = H.liten, color = when { gull -> f.goldText; dempet -> f.muted; else -> f.ink }, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (onTom != null) Box(Modifier.size(32.dp).clip(CircleShape).clickable(onClick = onTom), contentAlignment = Alignment.Center) { Ikon(Ik.lukk, f.muted, storrelse = 13.dp) }
    }
}

@Composable
private fun Valgfelt(ikon: String, etikett: String, verdi: String, dempet: Boolean, valg: List<Pair<String, String>>, naa: String, gull: Boolean = false, onValg: (String) -> Unit) {
    var apen by remember { mutableStateOf(false) }
    Box {
        Felt(ikon, etikett, verdi, dempet, gull) { apen = true }
        DropdownMenu(apen, { apen = false }) {
            valg.forEach { (v, t) ->
                DropdownMenuItem(text = { Text(t, style = H.brod, color = if (v == naa) H.f.goldText else H.f.ink) }, onClick = { apen = false; if (v != naa) onValg(v) })
            }
        }
    }
}

/** Et enkelt tekstfelt i Huske-stil. Lagrer når feltet mister fokus (eller med Ferdig på tastaturet). */
@Composable
fun Tekstfelt(
    verdi: String, onEndre: (String) -> Unit, hint: String, stil: androidx.compose.ui.text.TextStyle, modifier: Modifier = Modifier,
    enLinje: Boolean = true, sendVedFerdig: Boolean = false, onFerdig: () -> Unit = {},
) {
    val f = H.f
    var hadde by remember { mutableStateOf(false) }
    Box(modifier) {
        if (verdi.isEmpty()) Text(hint, style = stil, color = f.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        BasicTextField(
            value = verdi, onValueChange = onEndre, textStyle = stil.copy(color = f.ink), cursorBrush = SolidColor(f.gold), singleLine = enLinje && sendVedFerdig,
            keyboardOptions = KeyboardOptions(imeAction = if (enLinje) ImeAction.Done else ImeAction.Default),
            keyboardActions = KeyboardActions(onDone = { onFerdig() }),
            modifier = Modifier.fillMaxWidth().onFocusChanged { if (hadde && !it.isFocused && !sendVedFerdig) onFerdig(); hadde = it.isFocused },
        )
    }
}
