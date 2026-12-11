package no.skjold.app.screens.arr

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.CloudDownload
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormEmptyState
import no.skjold.app.screens.settings.FormLargeHeader
import no.skjold.app.screens.settings.FormMetrics
import no.skjold.app.screens.settings.FormSection
import no.skjold.app.screens.settings.HeaderIconButton
import no.skjold.app.screens.settings.SkjoldLoading
import no.skjold.app.screens.settings.SkjoldSegmented
import no.skjold.app.screens.settings.formRowColor
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ArrMovie
import no.skjold.core.model.ArrSearchResults
import no.skjold.core.model.ArrShow
import no.skjold.core.model.ArrStatus
import no.skjold.core.util.ArrLabels

private enum class ArrFilter(val type: String) { All("all"), Movies("movie"), Shows("show") }

/** «Søk og last ned»: Sonarr/Radarr lookup through Skjold with status pills; movies are requested directly, shows open the sheet. */
@Composable
fun ArrSearchScreen(initialQuery: String?, navigator: Navigator) {
    val graph = Skjold.graph
    val session by graph.session.state.collectAsStateWithLifecycle()
    val arr = session.arr
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }
    var query by rememberSaveable { mutableStateOf(initialQuery.orEmpty()) }
    var filter by rememberSaveable { mutableStateOf(ArrFilter.All) }
    var results by remember { mutableStateOf<ArrSearchResults?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busyIds by remember { mutableStateOf(setOf<Long>()) }
    var sheetShow by remember { mutableStateOf<ArrShow?>(null) }

    val effectiveFilter = when {
        arr?.radarr == true && arr.sonarr -> filter
        arr?.radarr == true -> ArrFilter.Movies
        arr?.sonarr == true -> ArrFilter.Shows
        else -> filter
    }

    LaunchedEffect(query, effectiveFilter) {
        val q = query.trim()
        if (q.length < 2) {
            results = null
            loading = false
            error = null
            return@LaunchedEffect
        }
        delay(400)
        loading = true
        error = null
        try {
            results = graph.repo.arrSearch(q, effectiveFilter.type)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.userMessage()
        } finally {
            loading = false
        }
    }

    fun requestMovie(movie: ArrMovie) {
        busyIds = busyIds + movie.tmdbId
        scope.launch {
            try {
                val request = graph.repo.requestMovie(movie.tmdbId)
                results = results?.let { r ->
                    r.copy(movies = r.movies.map { if (it.tmdbId == movie.tmdbId) it.copy(status = ArrStatus.REQUESTED) else it })
                }
                snackbar.showSnackbar(ArrLabels.requestCreated(request))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                snackbar.showSnackbar(e.userMessage())
            } finally {
                busyIds = busyIds - movie.tmdbId
            }
        }
    }

    val verb = if (session.isAdmin) stringResource(R.string.download) else "Be om"
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            FormLargeHeader(
                stringResource(R.string.arr_search_title),
                leading = { HeaderIconButton(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), { navigator.back() }) },
            )
            if (arr == null) {
                FormEmptyState(stringResource(R.string.arr_not_configured_title), stringResource(R.string.arr_not_configured_message), Icons.Rounded.CloudDownload)
                return@Column
            }
            Column(
                Modifier
                    .align(Alignment.CenterHorizontally)
                    .widthIn(max = FormMetrics.maxWidth)
                    .fillMaxWidth()
                    .padding(horizontal = Skj.gutter)
                    .padding(top = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                ArrSearchField(query, { query = it }, stringResource(R.string.arr_search_hint))
                if (arr.radarr && arr.sonarr) {
                    SkjoldSegmented(
                        listOf(stringResource(R.string.arr_filter_all), stringResource(R.string.section_movies), stringResource(R.string.section_shows)),
                        filter.ordinal,
                        { filter = ArrFilter.values()[it] },
                    )
                }
            }
            val r = results
            when {
                loading && r == null -> Row(
                    Modifier.fillMaxWidth().padding(32.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SkjoldLoading(size = 28.dp)
                    Text("Søker i Sonarr og Radarr …", style = MaterialTheme.typography.bodyMedium, color = Skj.colors.secondaryLabel)
                }
                error != null -> FormEmptyState(error ?: "", null, Icons.Rounded.SearchOff)
                r == null -> FormEmptyState(stringResource(R.string.arr_search_empty_title), stringResource(R.string.arr_search_empty_message), Icons.Rounded.CloudDownload)
                r.isEmpty -> FormEmptyState(stringResource(R.string.no_results), stringResource(R.string.no_results_for, query), Icons.Rounded.SearchOff)
                else -> LazyColumn(
                    Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, bottom = 32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    if (r.movies.isNotEmpty() && effectiveFilter != ArrFilter.Shows) {
                        item("movies") {
                            FormSection(stringResource(R.string.section_movies), Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth()) {
                                r.movies.forEach { movie ->
                                    androidx.compose.runtime.key("m" + movie.tmdbId) {
                                        ArrResultRow(
                                            title = movie.title,
                                            subtitle = listOfNotNull(movie.year?.toString(), "Film").joinToString(" · "),
                                            overview = movie.overview,
                                            posterUrl = movie.posterUrl,
                                            status = movie.status,
                                            progress = movie.progress,
                                            onClick = { movie.libraryItemId?.let(navigator::detail) },
                                            action = {
                                                when {
                                                    movie.status == ArrStatus.AVAILABLE && movie.libraryItemId != null ->
                                                        ArrCapsule(stringResource(R.string.arr_open), { navigator.detail(movie.libraryItemId!!) }, accent = false)
                                                    movie.status == ArrStatus.NOT_REQUESTED || movie.status == ArrStatus.MISSING ->
                                                        ArrCapsule(verb, { requestMovie(movie) }, busy = movie.tmdbId in busyIds)
                                                    else -> Unit
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                    if (r.shows.isNotEmpty() && effectiveFilter != ArrFilter.Movies) {
                        item("shows") {
                            FormSection(stringResource(R.string.section_shows), Modifier.widthIn(max = FormMetrics.maxWidth).fillMaxWidth()) {
                                r.shows.forEach { show ->
                                    androidx.compose.runtime.key("s" + show.tvdbId) {
                                        ArrResultRow(
                                            title = show.title,
                                            subtitle = listOfNotNull(
                                                show.year?.toString(),
                                                show.network,
                                                show.seasonCount.takeIf { it > 0 }?.let { n -> if (n == 1) "1 sesong" else "$n sesonger" },
                                            ).joinToString(" · "),
                                            overview = show.overview,
                                            posterUrl = show.posterUrl,
                                            status = show.status,
                                            progress = null,
                                            onClick = { sheetShow = show },
                                            action = {
                                                if (show.status == ArrStatus.AVAILABLE) {
                                                    ArrCapsule(stringResource(R.string.arr_more), { sheetShow = show }, accent = false)
                                                } else {
                                                    ArrCapsule(verb, { sheetShow = show })
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(16.dp))
    }

    sheetShow?.let { show ->
        ShowRequestSheet(
            tvdbId = show.tvdbId,
            title = show.title,
            fallbackSeasonCount = show.seasonCount,
            libraryItemId = show.libraryItemId,
            onOpenLibrary = { id ->
                sheetShow = null
                navigator.detail(id)
            },
            onDismiss = { sheetShow = null },
            onRequested = { message, requested ->
                sheetShow = null
                if (requested) {
                    results = results?.let { r ->
                        r.copy(shows = r.shows.map { if (it.tvdbId == show.tvdbId && it.status != ArrStatus.AVAILABLE) it.copy(status = ArrStatus.REQUESTED) else it })
                    }
                }
                scope.launch { snackbar.showSnackbar(message) }
            },
        )
    }
}

@Composable
internal fun GroupTitle(title: String, modifier: Modifier = Modifier) {
    Text(title, style = MaterialTheme.typography.titleLarge, color = Skj.colors.label, modifier = modifier.padding(top = 14.dp, bottom = 2.dp))
}

/** Søkefeltet som kapsel (iOS `.searchable`): forstørrelsesglass, tekst og ✕ når noe er skrevet. */
@Composable
private fun ArrSearchField(value: String, onChange: (String) -> Unit, placeholder: String) {
    val c = Skj.colors
    Row(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
            .padding(start = 16.dp, end = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Search, null, tint = c.secondaryLabel, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(10.dp))
        BasicTextField(
            value = value,
            onValueChange = onChange,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = c.label),
            cursorBrush = SolidColor(c.accent),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search, autoCorrectEnabled = false),
            modifier = Modifier.weight(1f),
            decorationBox = { inner ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (value.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = c.secondaryLabel, maxLines = 1)
                    inner()
                }
            },
        )
        if (value.isNotEmpty()) {
            IconButton(onClick = { onChange("") }, modifier = Modifier.size(36.dp)) {
                Icon(Icons.Rounded.Cancel, "Tøm", tint = c.secondaryLabel, modifier = Modifier.size(18.dp))
            }
        }
    }
}

/** iOS `ArrStatusBadge`: mørk kapsel med farget prikk og status i IBM Plex Mono. */
@Composable
internal fun ArrStatusBadge(status: String, progress: Double? = null) {
    Row(
        Modifier
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.55f))
            .border(0.5.dp, Color.White.copy(alpha = 0.14f), CircleShape)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(7.dp).clip(CircleShape).background(arrStatusColor(status)))
        Text(ArrLabels.status(status, progress), fontFamily = PlexMonoFamily, fontWeight = FontWeight.Medium, fontSize = 11.sp, color = Color.White, maxLines = 1)
    }
}

private fun arrStatusColor(status: String): Color = when (status) {
    ArrStatus.AVAILABLE -> Brand.green
    ArrStatus.DOWNLOADING, ArrStatus.QUEUED -> Brand.goldLight
    ArrStatus.REQUESTED, "pending" -> Color(0xFF738CFF)
    ArrStatus.MISSING -> Brand.red
    else -> Brand.muted
}

/** «Last ned» / «Be om» som gull kapsel (eller tonal «Åpne» / «Mer»). */
@Composable
private fun ArrCapsule(text: String, onClick: () -> Unit, accent: Boolean = true, busy: Boolean = false) {
    val c = Skj.colors
    Box(
        Modifier
            .height(34.dp)
            .clip(CircleShape)
            .background(if (accent) c.accent else MaterialTheme.colorScheme.surfaceContainerHighest)
            .clickable(enabled = !busy, onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) {
            SkjoldLoading(size = 22.dp, color = if (accent) c.onAccent else c.accent)
        } else {
            Text(text, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = if (accent) c.onAccent else c.label, maxLines = 1)
        }
    }
}

/** Et treff (iOS «Ikke i biblioteket»-raden): omslag, tittel, linje, status og knappen til høyre. */
@Composable
private fun ArrResultRow(
    title: String,
    subtitle: String,
    overview: String?,
    posterUrl: String?,
    status: String,
    progress: Double?,
    onClick: () -> Unit,
    action: @Composable () -> Unit,
) {
    val c = Skj.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(FormMetrics.inner))
            .background(formRowColor())
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .width(58.dp)
                .aspectRatio(2f / 3f)
                .clip(RoundedCornerShape(8.dp)),
        ) {
            SkjoldImage(Skjold.graph.urls.image(posterUrl, 240), title, Modifier.fillMaxSize(), placeholderText = title.take(14))
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, color = c.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotBlank()) Text(subtitle, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 1)
            overview?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = c.secondaryLabel, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            ArrStatusBadge(status, progress)
        }
        Spacer(Modifier.width(12.dp))
        action()
    }
}
