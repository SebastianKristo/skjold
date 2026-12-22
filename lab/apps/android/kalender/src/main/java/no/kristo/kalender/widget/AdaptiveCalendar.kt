package no.kristo.kalender.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.*
import androidx.glance.action.clickable
import androidx.glance.appwidget.*
import androidx.glance.layout.*
import androidx.glance.text.*
import no.kristo.kalender.*

// Shared by the existing widgets too. Never display a previous account while the new one syncs.
internal fun scopedData(data: KData, account: String?, masked: Boolean): KData {
    if (account == null || data.acct != account) return KData()
    if (!masked) return data
    return data.copy(events = data.events.map { it.copy(t = "Opptatt", loc = null) })
}

internal fun widgetData(ctx: Context) = scopedData(
    KalStore.current(ctx), KalAuth.session(ctx)?.acct, KalW70Prefs.privateMode(ctx)
)

internal enum class CalendarLayout { NEXT, DAY, WEEK, MONTH, SPLIT }

internal fun calendarLayout(width: Int, height: Int, galaxy: Boolean): CalendarLayout = when {
    width >= 530 && height >= 280 -> CalendarLayout.SPLIT
    width < 244 || height < 128 -> CalendarLayout.NEXT
    galaxy && height >= 338 -> CalendarLayout.MONTH
    !galaxy && height >= 275 -> CalendarLayout.WEEK
    else -> CalendarLayout.DAY
}

class PixelCalendarReceiver : KalReceiver() { override val glanceAppWidget = PixelCalendarWidget() }
class GalaxyCalendarReceiver : KalReceiver() { override val glanceAppWidget = GalaxyCalendarWidget() }
class PixelCalendarWidget : AdaptiveCalendar(false)
class GalaxyCalendarWidget : AdaptiveCalendar(true)

abstract class AdaptiveCalendar(private val galaxy: Boolean) : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val data by KalStore.data.collectAsState()
            val w = W70(context).also { data.hashCode() }
            GlanceTheme {
                val style = if (!galaxy) sty70(false) else galaxyStyle()
                CalendarBody(w, style)
            }
        }
    }
}

@Composable
private fun galaxyStyle(): Sty70 {
    val s = sty70(true)
    return Sty70(dn70(0xFAFFFFFF, 0xFF161619), s.ink, s.mut, s.row, s.pill, s.block, s.blockFg,
        s.btn, s.btnFg, dn70(0xFFB23726, 0xFFFF826B), dn70(0xFFFFFFFF, 0xFF381710), s.time, true)
}

@Composable
private fun CalendarBody(w: W70, s: Sty70) {
    val size = LocalSize.current
    val width = size.width.value.toInt()
    val height = size.height.value.toInt()
    val mode = calendarLayout(width, height, s.oneUi)
    val pad = when {
        width < 145 || height < 150 -> 8
        s.oneUi && height > 300 -> 18
        s.oneUi -> 15
        else -> 12
    }
    val ctx = LocalContext.current
    val next = w.todays.firstOrNull()
    val target = when {
        !w.signedIn -> "kalender://"
        mode == CalendarLayout.NEXT && next != null -> evLink70(next)
        else -> dayLink(w.T)
    }
    val base = GlanceModifier.fillMaxSize().appWidgetBackground().cornerRadius(if (s.oneUi) 26.dp else 30.dp)
        .background(s.bg).clickable(open70(ctx, target)).padding(pad.dp)
    val available = height - 2 * pad
    if (!w.signedIn || w.snapshot.at == 0L && w.evs.isEmpty()) {
        Column(base, verticalAlignment = Alignment.CenterVertically) {
            T70("Kalender", 16.sp, s.ink, FontWeight.Bold)
            T70(if (w.signedIn) "Åpne for å synkronisere" else "Logg inn", 13.sp, s.mut, maxLines = 2)
        }
    } else if (mode == CalendarLayout.SPLIT) {
        Row(base) {
            Column(GlanceModifier.defaultWeight()) { MonthPane(w, s) }
            Spacer(GlanceModifier.width(14.dp))
            Column(GlanceModifier.defaultWeight()) { DayPane(w, s, available, false) }
        }
    } else {
        Column(base) {
            when (mode) {
                CalendarLayout.NEXT -> {
                    val tall = available >= 126 && width >= 142
                    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        if (!s.oneUi || !tall) {
                            Box(GlanceModifier.size(if (tall) 43.dp else 30.dp).cornerRadius(14.dp).background(s.accent), contentAlignment = Alignment.Center) {
                                T70(w.T.dayOfMonth.toString(), if (tall) 20.sp else 14.sp, s.accentFg, FontWeight.Bold)
                            }
                            Spacer(GlanceModifier.width(6.dp))
                        }
                        T70(if (tall) cap(WD[w.T.jsDay]) else cap(WS[w.T.jsDay]), 13.sp, s.ink, FontWeight.Bold)
                    }
                    if (s.oneUi && tall) T70("${w.T.dayOfMonth}. ${MS[w.T.monthValue - 1]}.", 25.sp, s.ink, FontWeight.Bold)
                    Spacer(GlanceModifier.defaultWeight())
                    if (w.stale && available >= 130) T70("Lagret", 10.sp, s.mut)
                    if (next != null) EventLine(w, s, next, if (tall) 53 else 40, true)
                    else T70("Ingen flere i dag", 13.sp, s.mut, maxLines = 2)
                }
                CalendarLayout.MONTH -> {
                    MonthPane(w, s)
                    Spacer(GlanceModifier.defaultWeight())
                    if (next != null) EventLine(w, s, next, 46, false)
                    else T70("Ingen flere i dag", 13.sp, s.mut)
                }
                else -> DayPane(w, s, available, mode == CalendarLayout.WEEK)
            }
        }
    }
}

@Composable
private fun Heading(text: String, s: Sty70, modifier: GlanceModifier) {
    Text(text, modifier, style = TextStyle(color = s.ink, fontSize = if (s.oneUi) 17.sp else 21.sp,
        fontWeight = FontWeight.Bold, fontFamily = if (s.oneUi) FontFamily.SansSerif else FontFamily.Serif), maxLines = 1)
}

@Composable
private fun MonthPane(w: W70, s: Sty70) {
    Row(GlanceModifier.fillMaxWidth().height(36.dp), verticalAlignment = Alignment.CenterVertically) {
        Heading(cap(MN[w.T.monthValue - 1]), s, GlanceModifier.defaultWeight())
        T70(if (w.stale) "Lagret" else "UKE ${w.wk}", 11.sp, s.mut, FontWeight.Bold)
    }
    MonthGrid70(w, s, w.T.withDayOfMonth(1), s.accent, s.accentFg)
}

@Composable
private fun DayPane(w: W70, s: Sty70, available: Int, week: Boolean) {
    val ctx = LocalContext.current
    val first = wkStart35(w.T, w.sun)
    Row(GlanceModifier.fillMaxWidth().height(44.dp), verticalAlignment = Alignment.CenterVertically) {
        if (s.oneUi) {
            Box(GlanceModifier.size(29.dp).cornerRadius(15.dp).background(s.accent), contentAlignment = Alignment.Center) {
                T70(w.T.dayOfMonth.toString(), 14.sp, s.accentFg, FontWeight.Bold)
            }
            Spacer(GlanceModifier.width(7.dp))
        }
        val heading = when {
            s.oneUi -> cap(WD[w.T.jsDay])
            week -> cap(MN[w.T.monthValue - 1])
            else -> "${w.T.dayOfMonth}. ${MN[w.T.monthValue - 1]}"
        }
        Heading(heading, s, GlanceModifier.defaultWeight())
        val wx = w.snapshot.wx[w.T]
        if (w.stale) T70("Lagret", 11.sp, s.mut)
        else if (wx != null && KalPrefs.weather(ctx)) T70("${wx.hi}°", 13.sp, s.mut)
        if (!s.oneUi) {
            Spacer(GlanceModifier.width(7.dp))
            Box(GlanceModifier.size(40.dp).cornerRadius(15.dp).background(s.accent)
                .clickable(open70(ctx, "kalender://ny")), contentAlignment = Alignment.Center) {
                T70("+", 23.sp, s.accentFg, FontWeight.Bold)
            }
        }
    }
    if (week) {
        Row(GlanceModifier.fillMaxWidth().height(20.dp)) {
            repeat(7) {
                Box(GlanceModifier.defaultWeight(), contentAlignment = Alignment.Center) {
                    T70(WD[first.plusDays(it.toLong()).jsDay].take(1).uppercase(), 11.sp, s.mut)
                }
            }
        }
        Row(GlanceModifier.fillMaxWidth().height(36.dp)) {
            repeat(7) { DayCell70(w, s, first.plusDays(it.toLong()), true, s.accent, s.accentFg, ctx) }
        }
    }
    val space = available - if (week) 100 else 44
    val count = (space / if (s.oneUi) 36 else 33).coerceIn(1, 4)
    val items = w.todays.take(count)
    if (items.isEmpty()) {
        T70("Ingen flere i dag", 14.sp, s.mut)
    } else {
        val h = (space / items.size - 4).coerceIn(25, 62)
        // Glance truncates a Column after ten children. Keep the four rows together.
        Column(GlanceModifier.fillMaxWidth()) {
            items.forEach {
                Spacer(GlanceModifier.height(4.dp))
                EventLine(w, s, it, h, false)
            }
        }
    }
}

@Composable
private fun EventLine(w: W70, s: Sty70, e: KEv, h: Int, compact: Boolean) {
    val ctx = LocalContext.current
    val narrow = compact && LocalSize.current.width < 140.dp
    val frame = GlanceModifier.fillMaxWidth().height(h.dp).clickable(open70(ctx, evLink70(e)))
    val surface = if (s.oneUi) frame else frame.cornerRadius(17.dp).background(s.row).padding(horizontal = if (narrow) 3.dp else 10.dp)
    Row(surface, verticalAlignment = Alignment.CenterVertically) {
        if (!compact) T70(w.hmS(e), 13.sp, s.ink, FontWeight.Bold, modifier = GlanceModifier.width(50.dp))
        if (s.oneUi) Stripe70(w.color(e), 28.dp) else Dot70(w.color(e))
        Spacer(GlanceModifier.width(if (narrow) 4.dp else 8.dp))
        Column(GlanceModifier.defaultWeight()) {
            T70(e.t, if (narrow) 12.sp else 14.sp, s.ink, FontWeight.Bold)
            if (compact) T70(if (narrow) w.hmS(e) else w.span(e), 11.sp, s.mut)
            else if (h >= 32 && !w.masked) T70(w.place(e), 11.sp, s.mut)
        }
    }
}
