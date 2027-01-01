package no.kristo.kalender.ui

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import no.kristo.kalender.*

@Composable
internal fun FoldEvent(vm: KalVm, modifier: Modifier) {
    val e = vm.find(vm.det) ?: return
    val k = LocalK.current
    val c = vm.evCal(e)
    val ctx = LocalContext.current
    val shape = RoundedCornerShape(26.dp)
    var more by remember(e.id) { mutableStateOf(false) }
    var confirm by remember(e.id) { mutableStateOf(false) }
    val end = e.d.plusDays(if (e.all) (e.days - 1).coerceAtLeast(0).toLong() else ((e.e ?: 0) / 1440).toLong())
    val from = if (e.all) "Hele dagen" else hm(e.s ?: 0)
    val to = if (e.all) "Hele dagen" else e.e?.let { hm(it) } ?: "–"
    Column(modifier.clip(shape).background(k.bg).border(1.dp, k.line, shape)
        .pointerInput(Unit) { detectTapGestures { } }.padding(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Tx("Hendelse", man(KType.callout, FontWeight.Bold, k.ink), Modifier.weight(1f).padding(start = 12.dp))
            RoundBtn("Lukk hendelse", Ic.CLOSE, { vm.closeDet() })
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(k.card).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (e.ab != null) {
                    AbDetail42(vm, e)
                } else {
                    if (Kal41.isBirthday(e, c.n)) BdCard41(vm, e, c.col)
                    else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Tx(e.t, man(21.sp, FontWeight.Bold, k.ink), Modifier.weight(1f), maxLines = Int.MAX_VALUE)
                        Dot(c.col, 16.dp)
                    }
                    Rule()
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Stamp(dl(e.d), from)
                        if (!e.all || end != e.d) {
                            Svg("M3 12h18M15 6l6 6-6 6", 20.dp, k.mut)
                            Stamp(dl(end), to)
                        }
                    }
                    Rule()
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Dot(c.col, 10.dp)
                        Tx(c.n, man(KType.callout, FontWeight.Bold, k.ink), maxLines = 4)
                    }
                    if (!e.all) {
                        Rule()
                        Row(Modifier.fillMaxWidth().tap("Endre varsel") { more = !more }.heightIn(min = 40.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Svg("M5 17h14l-1-4V9a6 6 0 0 0-12 0v4ZM10 20h4", 19.dp, k.mut)
                            Tx(if (e.rem == null) "Ingen varsling" else remL(e.rem), man(KType.callout, FontWeight.SemiBold, k.ink), Modifier.weight(1f))
                            Svg(if (more) Ic.UP else Ic.NEXT, 16.dp, k.mut)
                        }
                    }
                    e.loc?.takeIf { it.isNotBlank() }?.let { Rule(); Tx(it, man(KType.callout, FontWeight.SemiBold, k.ink), maxLines = 6) }
                    if (e.loc != null || e.lat != null) DetailMap37(vm, e)
                    e.src?.let { Rule(); Tx("Lagt til av Glimt • «$it»", man(KType.callout, FontWeight.Medium, k.ink), maxLines = Int.MAX_VALUE) }
                    e.note?.takeIf { it.isNotBlank() && it != e.src }?.let { Rule(); Tx(it, man(KType.callout, FontWeight.Medium, k.ink), maxLines = Int.MAX_VALUE) }
                    if (!e.editable) Tx(if (vm.canDelete(e)) "Teksten er for lang til å redigeres her. Avtalen kan slettes." else "Skrivebeskyttet kalender", man(KType.footnote, FontWeight.Medium, k.mut))
                    EventExtras(vm, e, showReminders = more)
                    BirthdayNotice(vm, e)
                    if (vm.swx) vm.data.wx[e.d]?.let { wx ->
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            WxIcon(wx, 18.dp)
                            Tx(WTXT[wkd(wx.c)] + " · ${wx.hi}° / ${wx.lo}°", man(KType.subheadline, FontWeight.Medium, k.mut))
                        }
                    }
                }
            }
        }
        if (e.ab == null) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(k.chip).padding(4.dp),
            verticalAlignment = Alignment.CenterVertically) {
            if (confirm) {
                Action("Avbryt", Ic.CLOSE) { confirm = false }
                Action("Slett hendelse", bin) { vm.delete(e) }
            } else {
                if (vm.canEdit44(e)) {
                    if (e.days == 1) Action("Kopier", "M8 8h12v13H8ZM4 16H3V3h12v1") {
                        vm.edit44(e)
                        vm.nf = vm.nf?.copy(editId = null, att = emptyList(), note = e.note.orEmpty())
                    }
                    Action("Rediger", "M4 16L16 4l4 4L8 20H4ZM13 7l4 4") { vm.edit44(e) }
                }
                Action("Del", "M4 11v10h16V11M12 15V3M7 8l5-5 5 5") {
                    val text = listOfNotNull(e.t, "${e.d} $from – $end $to", e.loc).joinToString("\n")
                    val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
                    ctx.startActivity(Intent.createChooser(intent, "Del hendelse"))
                }
                if (vm.canDelete(e)) Action("Slett", bin) { confirm = true }
            }
        }
    }
}

private const val bin = "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"

@Composable
private fun Rule() = Box(Modifier.fillMaxWidth().height(1.dp).background(LocalK.current.line))

@Composable
private fun RowScope.Stamp(date: String, time: String) {
    val k = LocalK.current
    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Tx(date, man(14.sp, FontWeight.SemiBold, k.mut).copy(textAlign = TextAlign.Center), maxLines = 2)
        Tx(time, man(17.sp, FontWeight.Bold, k.ink), maxLines = 2)
    }
}

@Composable
private fun RowScope.Action(label: String, icon: String, click: () -> Unit) {
    val k = LocalK.current
    Column(Modifier.weight(1f).clip(RoundedCornerShape(20.dp)).tap(label, onClick = click).padding(vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Svg(icon, 20.dp, k.ink)
        Tx(label, man(12.sp, FontWeight.SemiBold, k.ink).copy(textAlign = TextAlign.Center), maxLines = 2)
    }
}
