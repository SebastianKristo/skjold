package no.skjold.app.screens.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.graphics.Brush
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import java.time.temporal.ChronoUnit
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.HeaderActions
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.components.toneColor
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.model.ArrStatus
import no.skjold.core.model.CalendarItem
import no.skjold.core.model.CalendarScope
import no.skjold.core.model.ItemType
import no.skjold.core.ui.CalendarViewModel
import no.skjold.core.util.ArrLabels
import no.skjold.core.util.CalendarDates
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private val nb = Locale.forLanguageTag("nb-NO")
private val longDayFormat = DateTimeFormatter.ofPattern("EEEE d. MMMM", nb)
private val monthFormat = DateTimeFormatter.ofPattern("LLLL yyyy", nb)
private val weekdaySymbols = listOf("Man", "Tir", "Ons", "Tor", "Fre", "Lør", "Søn")

private fun String.capitalizedNb(): String = replaceFirstChar { if (it.isLowerCase()) it.titlecase(nb) else it.toString() }

/** «Mandag 8. desember». */
private fun longDay(date: LocalDate): String = date.format(longDayFormat).capitalizedNb()

@Composable
private fun WeekArrow(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier
            .size(30.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.1f))
            .trykkbar(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, label, tint = Color.White, modifier = Modifier.size(20.dp))
    }
}

/** Liten kapsel på plakaten (iOS: CalendarPill): Plex Mono med versaler; PREMIERE i gull med svart tekst. */
@Composable
private fun CalendarPill(text: String, prominent: Boolean = false, size: Float = 10f) {
    Box(
        Modifier
            .clip(CircleShape)
            .background(if (prominent) Brand.goldLight else Color.Black.copy(alpha = 0.65f))
            .then(if (prominent) Modifier else Modifier.border(0.5.dp, Color.White.copy(alpha = 0.14f), CircleShape))
            .padding(horizontal = (size * 0.7f).dp, vertical = (size * 0.25f).dp),
    ) {
        Text(
            text.uppercase(nb),
            fontFamily = PlexMonoFamily,
            fontWeight = FontWeight.Medium,
            fontSize = size.sp,
            letterSpacing = 0.6.sp,
            maxLines = 1,
            color = if (prominent) Color.Black else Color.White,
        )
    }
}

@Composable
private fun StatusBadge(state: String, progress: Double?) {
    Row(
        Modifier
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.55f))
            .border(0.5.dp, Color.White.copy(alpha = 0.14f), CircleShape)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(7.dp).clip(CircleShape).background(toneColor(ArrLabels.tone(state))))
        Text(ArrLabels.status(state, progress), fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, color = Color.White, maxLines = 1)
    }
}

@Composable
fun CalendarScreen(navigator: Navigator) {
    val today = CalendarDates.today()
    val origin = rememberSaveable { CalendarDates.weekStart(today) }
    val pager = rememberPagerState(initialPage = 5200) { 10401 }
    fun monday(page: Int) = origin.plusWeeks(page - 5200L)
    val week = monday(pager.settledPage)
    var selected by rememberSaveable { mutableStateOf(today) }
    val anchor = if (CalendarDates.weekStart(selected) == week) selected else week
    val first = CalendarDates.weekStart(anchor.withDayOfMonth(1))
    val vm: CalendarViewModel = viewModel(key = "calendar") { CalendarViewModel(6, CalendarScope.ALL, first) }
    val state by vm.state.collectAsStateWithLifecycle()
    val days = remember(state.days) { state.days.associate { it.date to it.items } }
    var popup by rememberSaveable { mutableStateOf<LocalDate?>(null) }
    var expanded by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    var seenVersion by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(libraryVersion) {
        val version = libraryVersion ?: return@LaunchedEffect
        if (seenVersion != null && seenVersion != version) vm.load(silent = true)
        seenVersion = version
    }
    LaunchedEffect(first) { vm.startAt(first) }
    var previousWeek by rememberSaveable { mutableStateOf(week) }
    LaunchedEffect(week) {
        if (previousWeek != week) list.scrollToItem(0)
        previousWeek = week
    }
    val start = if (expanded) anchor.withDayOfMonth(1) else week
    val agenda = remember(start, state.days) { state.days.filter { it.date >= start && it.items.isNotEmpty() } }
    val feature = agenda.firstOrNull { it.date >= today } ?: agenda.firstOrNull()
    fun goTo(date: LocalDate) {
        selected = date
        val index = 5200 + ChronoUnit.WEEKS.between(origin, CalendarDates.weekStart(date)).toInt()
        scope.launch {
            val page = index.coerceIn(0, pager.pageCount - 1)
            if (expanded) pager.scrollToPage(page) else pager.animateScrollToPage(page)
        }
    }
    val widgetDay by no.skjold.app.WidgetStore.calendarDay.collectAsStateWithLifecycle()
    LaunchedEffect(widgetDay) {
        val day = widgetDay ?: return@LaunchedEffect
        goTo(day)
        popup = day
        no.skjold.app.WidgetStore.calendarDay.value = null
    }
    Column(Modifier.fillMaxSize().skjoldCanvas().statusBarsPadding()) {
        Surface(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
            shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh,
        ) {
            Column(Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(anchor.format(monthFormat).capitalizedNb() + if (expanded) "  ⌃" else "  ⌄",
                        Modifier.weight(1f).clickable {
                            if (list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0) {
                                scope.launch { list.animateScrollToItem(0) }
                            } else expanded = !expanded
                        }.padding(8.dp), fontWeight = FontWeight.Bold, fontSize = 17.sp)
                    if (week != CalendarDates.weekStart(today)) TextButton(onClick = { goTo(today) }) { Text("I dag") }
                    if (!Skj.tablet) HeaderActions(navigator)
                }
                var drag by remember { mutableStateOf<Float?>(null) }
                val settled by animateFloatAsState(if (expanded) 1f else 0f, tween(200), label = "måned")
                val progress = drag ?: settled
                val rows = (ChronoUnit.DAYS.between(first, anchor.withDayOfMonth(anchor.lengthOfMonth())).toInt() / 7) + 1
                val range = 46.dp * (rows - 1)
                val distance = with(LocalDensity.current) { range.toPx() }
                val height = 72.dp + range * progress
                val hidden = with(LocalDensity.current) {
                    if (list.firstVisibleItemIndex > 0) height else list.firstVisibleItemScrollOffset.toDp().coerceAtMost(height)
                }
                Row(Modifier.fillMaxWidth().height(height - hidden).clipToBounds().draggable(
                    orientation = Orientation.Vertical,
                    state = rememberDraggableState { dy -> drag = ((drag ?: settled) + dy / distance).coerceIn(0f, 1f) },
                    onDragStopped = { velocity ->
                        val target = ((drag ?: settled) + velocity * 0.12f / distance) >= 0.5f
                        expanded = target
                        try {
                            androidx.compose.animation.core.animate(drag ?: settled, if (target) 1f else 0f, animationSpec = tween(240)) { value, _ -> drag = value }
                        } finally {
                            drag = null
                        }
                    },
                ), verticalAlignment = Alignment.CenterVertically) {
                    WeekArrow(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Forrige") {
                        goTo(if (expanded) anchor.minusMonths(1) else anchor.minusWeeks(1))
                    }
                    HorizontalPager(pager, Modifier.weight(1f), userScrollEnabled = !expanded && drag == null) { page ->
                        val base = monday(page)
                        val above = if (base == week && progress > 0f) ChronoUnit.WEEKS.between(first, week).toInt() else 0
                        Column(Modifier.fillMaxSize()) {
                            Row {
                                weekdaySymbols.forEach {
                                    Text(it, Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                        fontSize = 12.sp, color = Skj.colors.secondaryLabel)
                                }
                            }
                            Box(Modifier.clipToBounds()) {
                                Column(Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true)
                                    .offset(y = -46.dp * above * (1f - progress))) {
                                    val visible = if (progress == 0f || base != week) 0..0 else 0 until rows
                                    for (row in visible) {
                                        Row {
                                            repeat(7) { index ->
                                                val date = base.plusDays((row - above) * 7L + index)
                                                CalendarDate(date, date == anchor, days[date].orEmpty(), Modifier.weight(1f)) {
                                                    popup = date
                                                    goTo(date)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    WeekArrow(Icons.AutoMirrored.Rounded.KeyboardArrowRight, "Neste") {
                        goTo(if (expanded) anchor.plusMonths(1) else anchor.plusWeeks(1))
                    }
                }
            }
        }
        LazyColumn(state = list, contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = bottomChromePadding())) {
            if (feature != null) item("feature") {
                CalendarRow(feature.items.first(), navigator, when (feature.date) {
                    today -> "I dag"
                    today.plusDays(1) -> "I morgen"
                    else -> feature.date.format(DateTimeFormatter.ofPattern("d. MMM", nb))
                })
            }
            agenda.forEach { day ->
                item(day.date.toString()) {
                    Text(longDay(day.date), Modifier.padding(top = 20.dp, bottom = 6.dp), color = Skj.colors.secondaryLabel, fontWeight = FontWeight.SemiBold)
                }
                itemsIndexed(day.items, key = { i, _ -> "${day.date}-$i" }) { _, entry -> CalendarRow(entry, navigator) }
            }
            when {
                state.error != null -> item { ErrorBox(state.error.orEmpty(), offline = state.offline, onRetry = { vm.load(append = state.days.isNotEmpty()) }) }
                state.loading -> item { LoadingBox(Modifier.fillMaxWidth().height(100.dp)) }
                state.days.isNotEmpty() -> item("more") {
                    if (state.days.takeLast(42).any { it.items.isNotEmpty() }) {
                        LaunchedEffect(state.days.last().date) { vm.load(append = true) }
                    } else TextButton(onClick = { vm.load(append = true) }) { Text("Vis flere datoer") }
                }
            }
        }
    }
    popup?.let { date ->
        AlertDialog(onDismissRequest = { popup = null }, title = { Text(longDay(date)) }, text = {
            LazyColumn(Modifier.heightIn(max = 420.dp)) {
                val entries = days[date].orEmpty()
                if (entries.isEmpty()) item { Text(if (state.loading) "Laster …" else "Ingen utgivelser denne dagen.") }
                itemsIndexed(entries) { _, entry -> CalendarRow(entry, navigator, close = { popup = null }) }
            }
        }, confirmButton = { TextButton(onClick = { popup = null }) { Text("Lukk") } })
    }
}

@Composable
private fun CalendarDate(date: LocalDate, selected: Boolean, items: List<CalendarItem>, modifier: Modifier, click: () -> Unit) {
    val shows = items.any { it.type == ItemType.EPISODE }
    val movies = items.any { it.type == ItemType.MOVIE }
    val description = listOfNotNull(longDay(date), if (shows) "Episoder" else null, if (movies) "Filmer" else null).joinToString(", ")
    Column(modifier.height(46.dp).clickable(onClick = click).semantics { contentDescription = description },
        horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(33.dp).background(if (selected) Color.White else Color.Transparent, RoundedCornerShape(12.dp)),
            contentAlignment = Alignment.Center) {
            Text(date.dayOfMonth.toString(), fontSize = 16.sp, fontWeight = FontWeight.Bold,
                color = if (selected) Color.Black else Skj.colors.label)
        }
        Row(Modifier.padding(top = 3.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (shows) Box(Modifier.size(6.dp).background(Color(0xFFFFB555), CircleShape))
            if (movies) Box(Modifier.size(6.dp).background(Color(0xFF32B6FF), CircleShape))
        }
    }
}

internal data class CalendarTargets(val title: String?, val entry: String?)

internal fun CalendarItem.calendarTargets(): CalendarTargets {
    val show = showId?.takeIf { type == ItemType.EPISODE && it.isNotBlank() }
    val entry = openItemId?.takeIf { it.isNotBlank() } ?: show
    return CalendarTargets(show ?: entry, entry)
}

@Composable
private fun CalendarRow(item: CalendarItem, navigator: Navigator, feature: String? = null, close: () -> Unit = {}) {
    val movie = item.type == ItemType.MOVIE
    val title = if (movie) item.title else item.showTitle ?: item.title
    val (titleTarget, target) = item.calendarTargets()
    val show = item.showId?.takeIf { !movie && it.isNotBlank() }
    fun open(id: String) {
        close()
        navigator.detail(id)
    }
    val urls = Skjold.graph.urls
    val poster = urls.image(item.posterUrl, 320) ?: show?.let { urls.itemImage(it, "poster", 320) }
    val line = if (movie) listOfNotNull(ArrLabels.releaseKind(item.releaseKind), item.year?.toString())
        else listOfNotNull(item.episodeLabel, item.title.takeIf { it != item.showTitle }, item.network)
    val featured = feature != null
    Box(Modifier.fillMaxWidth().padding(vertical = 7.dp).clip(RoundedCornerShape(if (featured) 22.dp else 8.dp))
        .then(if (target != null) Modifier.clickable { open(target) } else Modifier)) {
        if (featured) {
            SkjoldImage(urls.image(item.backdropUrl ?: item.thumbUrl, 1000) ?: poster, null, Modifier.matchParentSize())
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.2f), Color.Black.copy(alpha = 0.9f)))))
        }
        Row(Modifier.fillMaxWidth().then(if (featured) Modifier.padding(start = 14.dp, top = 45.dp, end = 14.dp, bottom = 14.dp) else Modifier),
            verticalAlignment = if (featured) Alignment.Bottom else Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SkjoldImage(poster, title, Modifier.width(if (featured) 82.dp else 44.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(8.dp)),
                placeholderText = title.take(14))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                if (feature != null) Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    CalendarPill(if (movie) "Film" else "Serie")
                    CalendarPill(feature, prominent = true)
                }
                Text(title, Modifier.then(if (titleTarget != null && titleTarget != target) Modifier.clickable { open(titleTarget) } else Modifier),
                    fontSize = if (featured) 18.sp else 15.sp, fontWeight = FontWeight.Bold,
                    color = if (featured) Color.White else Skj.colors.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(line.joinToString(" · "), color = if (featured) Color.White.copy(alpha = 0.82f) else Skj.colors.secondaryLabel,
                    fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (item.premiere) Text("Premiere", fontSize = 12.sp, color = Brand.goldLight)
            }
            if (!featured) Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                item.airMillis?.takeIf { item.hasAirTime }?.let { Text(CalendarDates.clock(it), fontSize = 12.sp, color = Skj.colors.secondaryLabel) }
                if (item.state() == ArrStatus.AVAILABLE) {
                    Box(Modifier.size(9.dp).background(Color(0xFF32D74B), CircleShape).semantics { contentDescription = "Tilgjengelig" })
                } else StatusBadge(item.state(), item.progress)
            }
        }
    }
}
