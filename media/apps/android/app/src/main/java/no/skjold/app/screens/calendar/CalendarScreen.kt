package no.skjold.app.screens.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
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
import no.skjold.app.ui.components.PhoneMetrics
import no.skjold.app.ui.components.PhoneRow
import no.skjold.app.ui.components.PhoneSectionHeader
import no.skjold.app.ui.components.PillPicker
import no.skjold.app.ui.components.PlayedBadge
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.components.toneColor
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.model.ArrStatus
import no.skjold.core.model.CalendarItem
import no.skjold.core.model.CalendarScope
import no.skjold.core.model.ItemType
import no.skjold.core.ui.CalendarViewModel
import no.skjold.core.util.ArrLabels
import no.skjold.core.util.CalendarDates
import no.skjold.core.util.isGenericEpisodeTitle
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

/**
 * Kalenderen som på iPhone og iPad (iOS: CalendarView): ukekortet (månedsnavnet og knappene øverst, ‹ dagene med antall ›),
 * «Følger / Alle» i en kapsel, og én rad per dag med plakatkortene (klokkeslett, PREMIERE, utgivelse og status).
 */
@Composable
fun CalendarScreen(navigator: Navigator) {
    val vm: CalendarViewModel = viewModel(key = "calendar") { CalendarViewModel() }
    val state by vm.state.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val today = remember { CalendarDates.today() }
    var selected by rememberSaveable { mutableStateOf(today.toString()) }
    val selectedDate = LocalDate.parse(selected)
    // Som iOS: «Alle» er valgt når kalenderen åpnes første gang
    var scopeSet by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!scopeSet) {
            scopeSet = true
            vm.setScope(CalendarScope.ALL)
        }
    }
    LaunchedEffect(state.weekStart) {
        if (selectedDate !in state.weekDays) selected = (if (today in state.weekDays) today else state.weekStart).toString()
    }
    // Nedlastingene går videre – oppdater i stillhet når du kommer tilbake
    LaunchedEffect(Unit) { if (state.days.isNotEmpty()) vm.load(silent = true) }
    // Nytt i biblioteket: last på nytt i stillhet
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    var seenVersion by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(libraryVersion) {
        val v = libraryVersion ?: return@LaunchedEffect
        if (seenVersion != null && seenVersion != v) vm.load(silent = true)
        seenVersion = v
    }

    val tablet = Skj.tablet
    val firstAppearance = rememberFirstAppearance()
    val weekDays = state.weekDays.take(7)
    fun itemsFor(date: LocalDate): List<CalendarItem> = state.days.firstOrNull { it.date == date }?.items.orEmpty()

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().skjoldCanvas(),
        contentPadding = PaddingValues(bottom = bottomChromePadding()),
    ) {
        item("week") {
            WeekCard(
                monthTitle = selectedDate.format(monthFormat).capitalizedNb(),
                days = weekDays,
                selected = selectedDate,
                today = today,
                count = { itemsFor(it).size },
                onSelect = { date ->
                    selected = date.toString()
                    val index = weekDays.indexOf(date)
                    if (index >= 0) scope.launch { listState.animateScrollToItem(2 + index) }
                },
                onShift = { vm.shiftWeek(it.toLong()) },
                onToday = if (today in state.weekDays) null else ({ vm.goToToday() }),
                navigator = navigator,
                modifier = Modifier.then(if (tablet) Modifier.padding(top = 8.dp) else Modifier.statusBarsPadding()),
            )
        }
        item("scope") {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                modifier = Modifier.padding(start = Skj.gutter, top = 26.dp),
            ) {
                PillPicker(
                    options = listOf(CalendarScope.MINE, CalendarScope.ALL),
                    selected = state.scope,
                    onSelect = { vm.setScope(it) },
                    title = { if (it == CalendarScope.MINE) "Følger" else "Alle" },
                    modifier = Modifier.padding(4.dp),
                )
            }
        }
        itemsIndexed(weekDays, key = { _, d -> "day-$d" }) { _, date ->
            val items = itemsFor(date)
            if (items.isNotEmpty()) {
                PhoneRow(longDay(date), Modifier.padding(top = 26.dp)) {
                    itemsIndexed(items, key = { i, it -> "${it.id}-$i" }) { index, entry ->
                        CalendarEntryCard(
                            entry,
                            onOpen = entry.openItemId?.let { id -> { navigator.detail(id) } },
                            modifier = Modifier.staggeredEntrance(index, firstAppearance),
                        )
                    }
                }
            } else if (!state.loading && date == selectedDate && state.error == null) {
                Column(Modifier.padding(top = 26.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    PhoneSectionHeader(longDay(date))
                    Text(
                        if (state.scope == CalendarScope.MINE) "Ingen nye episoder fra seriene du følger denne dagen." else "Ingen utgivelser denne dagen.",
                        fontSize = 15.sp,
                        color = Skj.colors.secondaryLabel,
                        modifier = Modifier.padding(horizontal = Skj.gutter),
                    )
                }
            }
        }
        if (state.error != null && state.days.all { it.items.isEmpty() }) {
            item("error") { ErrorBox(state.error ?: "", offline = state.offline, onRetry = { vm.load() }) }
        }
        if (state.loading) {
            item("loading") { LoadingBox(Modifier.fillMaxWidth().height(200.dp)) }
        }
    }
}

/** Ukekortet (iOS: weekCard): tonal flate med 30 i hjørnene, månedsnavnet i Sora 21 og knappene til høyre (telefon). */
@Composable
private fun WeekCard(
    monthTitle: String,
    days: List<LocalDate>,
    selected: LocalDate,
    today: LocalDate,
    count: (LocalDate) -> Int,
    onSelect: (LocalDate) -> Unit,
    onShift: (Int) -> Unit,
    onToday: (() -> Unit)?,
    navigator: Navigator,
    modifier: Modifier = Modifier,
) {
    val tablet = Skj.tablet
    Surface(
        shape = RoundedCornerShape(30.dp),
        color = MaterialTheme.colorScheme.surfaceContainer.copy(alpha = 0.92f),
        modifier = modifier.fillMaxWidth().padding(horizontal = 12.dp),
    ) {
        Column(Modifier.padding(horizontal = 10.dp, vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp).padding(top = if (tablet) 8.dp else 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    monthTitle,
                    fontFamily = SoraFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 21.sp,
                    color = Skj.colors.label,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                // Ikke i iOS-appen: «I dag» når uken som vises ikke er denne uken (Android hadde det fra før)
                if (onToday != null) {
                    Box(
                        Modifier
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.12f))
                            .trykkbar(onClick = onToday)
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(stringResource(R.string.calendar_today), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Skj.colors.label)
                    }
                }
                Spacer(Modifier.weight(1f))
                if (!tablet) HeaderActions(navigator)
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                WeekArrow(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, stringResource(R.string.calendar_previous_week)) { onShift(-1) }
                days.forEach { date ->
                    DayButton(date, date == selected, date == today, count(date), Modifier.weight(1f)) { onSelect(date) }
                }
                WeekArrow(Icons.AutoMirrored.Rounded.KeyboardArrowRight, stringResource(R.string.calendar_next_week)) { onShift(1) }
            }
        }
    }
}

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

/** Ukedagen, dagen (Sora 18; valgt i et hvitt avrundet felt 36 × 38) og antallet i en liten kapsel (Plex Mono 10). */
@Composable
private fun DayButton(date: LocalDate, isSelected: Boolean, isToday: Boolean, count: Int, modifier: Modifier, onClick: () -> Unit) {
    Column(
        modifier
            .clip(RoundedCornerShape(12.dp))
            .trykkbar(onClick = onClick)
            .semantics { contentDescription = "${longDay(date)}, $count utgivelser" },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(weekdaySymbols[date.dayOfWeek.value - 1], fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Skj.colors.secondaryLabel)
        Box(
            Modifier
                .size(width = 36.dp, height = 38.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(if (isSelected) Color.White else Color.Transparent),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                date.dayOfMonth.toString(),
                fontFamily = SoraFamily,
                fontWeight = FontWeight.SemiBold,
                fontSize = 18.sp,
                color = when {
                    isSelected -> Color.Black
                    isToday -> Brand.goldLight
                    else -> Color.White
                },
            )
        }
        Box(
            Modifier
                .defaultMinSize(minWidth = 22.dp, minHeight = 18.dp)
                .clip(CircleShape)
                .background(if (count > 0) Color.White.copy(alpha = 0.12f) else Color.Transparent),
            contentAlignment = Alignment.Center,
        ) {
            Text(if (count > 0) "$count" else " ", fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 10.sp, color = Color.White.copy(alpha = 0.85f))
        }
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

/** Plakatkortet i kalenderen (iOS: CalendarEntryCard): 150 bredt (157 på nettbrett), tittel i Sora 16 og linjen under. */
@Composable
private fun CalendarEntryCard(item: CalendarItem, onOpen: (() -> Unit)?, modifier: Modifier = Modifier) {
    val urls = Skjold.graph.urls
    val width: Dp = if (Skj.tablet) PhoneMetrics.siloPosterTablet else PhoneMetrics.siloPoster
    val state = item.state()
    val inLibrary = item.openItemId != null && state == ArrStatus.AVAILABLE
    val isMovie = item.type == ItemType.MOVIE
    val title = if (isMovie) item.title else item.showTitle ?: item.title
    val release = ArrLabels.releaseKind(item.releaseKind)?.let { stringResource(R.string.calendar_release, it) }
    val line = if (isMovie) {
        listOfNotNull(release, item.year?.toString()).joinToString(" · ").ifBlank { null }
    } else {
        listOfNotNull(item.episodeLabel, item.title.takeIf { it.isNotBlank() && it != item.showTitle && !isGenericEpisodeTitle(it) })
            .joinToString(" · ").ifBlank { null }
    }
    val shape = RoundedCornerShape(PhoneMetrics.posterRadius)
    Column(
        modifier
            .width(width)
            .then(if (onOpen != null) Modifier.trykkbar(onClick = onOpen) else Modifier),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .clip(shape)
                .border(0.5.dp, Color.White.copy(alpha = 0.06f), shape),
        ) {
            val poster = urls.image(item.posterUrl, 400) ?: item.showId?.let { urls.itemImage(it, "poster", 400) }
            SkjoldImage(
                poster, title,
                Modifier.fillMaxSize().alpha(if (inLibrary) 1f else 0.82f),
                placeholderText = title.take(14),
            )
            Column(Modifier.align(Alignment.TopStart).padding(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                val millis = item.airMillis
                if (millis != null && item.hasAirTime) CalendarPill(CalendarDates.clock(millis), size = 11f)
                if (item.premiere) CalendarPill(stringResource(R.string.calendar_premiere), prominent = true)
                if (isMovie && release != null) CalendarPill(release)
            }
            if (inLibrary && item.userData.played) {
                PlayedBadge(Modifier.align(Alignment.TopEnd).padding(6.dp))
            }
            Box(Modifier.align(Alignment.BottomStart).padding(8.dp)) {
                when {
                    inLibrary -> Box(
                        Modifier
                            .size(9.dp)
                            .clip(CircleShape)
                            .background(Skj.colors.success)
                            .border(1.dp, Color.Black.copy(alpha = 0.5f), CircleShape)
                            .semantics { contentDescription = "I biblioteket" },
                    )
                    state == ArrStatus.UPCOMING -> CalendarPill("Kommer")
                    else -> StatusBadge(state, item.progress)
                }
            }
            val progress = item.progress
            if (state == ArrStatus.DOWNLOADING && progress != null && progress > 0) {
                Box(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(start = 8.dp, end = 8.dp, bottom = 4.dp)
                        .height(4.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.3f)),
                ) {
                    Box(Modifier.fillMaxWidth(progress.toFloat().coerceIn(0f, 1f)).height(4.dp).background(Brand.goldLight))
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontFamily = SoraFamily, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, color = Skj.colors.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (line != null) {
                Text(line, fontSize = 15.sp, color = Skj.colors.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** Status med en farget prikk (iOS: ArrStatusBadge): «Mangler», «Laster ned 42 %». */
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
