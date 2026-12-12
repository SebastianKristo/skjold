package no.skjold.app.screens.search

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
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
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.EmptyState
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.PersonCircle
import no.skjold.app.ui.components.SectionHeader
import no.skjold.app.ui.components.Shelf
import no.skjold.app.ui.components.ShelfStyle
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.Genre
import no.skjold.core.model.ItemType
import no.skjold.core.model.SearchResults

/**
 * Søk som på iPhone og iPad (iOS: SearchView): tittelen «Søk» og søkefeltet «Filmer, serier, episoder og personer».
 * Før du skriver: «Utforsk sjangre» med 16:9-fliser. Treffene står i rader: Filmer, Serier, Episoder og Personer, og
 * «Ikke i biblioteket?» (Søk og last ned) når serveren har Sonarr/Radarr. Telefon: åpnet fra søkeknappen ved fanelinjen,
 * med ← tilbake. Nettbrett: en fane i kapselen øverst.
 */
@Composable
fun SearchScreen(navigator: Navigator) {
    val repo = Skjold.graph.repo
    val tablet = Skj.tablet
    var query by rememberSaveable { mutableStateOf("") }
    var results by remember { mutableStateOf<SearchResults?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var genres by remember { mutableStateOf<List<Genre>>(emptyList()) }
    var attempt by remember { mutableStateOf(0) }

    // Som iOS: filmsjangrene, de største først
    LaunchedEffect(Unit) { genres = repo.genres(ItemType.MOVIE).sortedByDescending { it.count } }
    // Søker mens du skriver (300 ms pause)
    LaunchedEffect(query, attempt) {
        val q = query.trim()
        if (q.isEmpty()) {
            results = null
            loading = false
            error = null
            return@LaunchedEffect
        }
        delay(300)
        loading = true
        try {
            results = repo.search(q)
            error = null
        } catch (e: Throwable) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            error = e.userMessage()
            results = null
        } finally {
            loading = false
        }
    }

    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val arr = session.arr
    val focus = remember { FocusRequester() }
    // Telefon: rett til tastaturet når søket åpnes fra knappen ved fanelinjen
    LaunchedEffect(Unit) { if (!tablet && query.isEmpty()) runCatching { focus.requestFocus() } }

    Column(Modifier.fillMaxSize().skjoldCanvas()) {
        Column(
            Modifier
                .fillMaxWidth()
                .then(if (tablet) Modifier else Modifier.statusBarsPadding())
                .padding(horizontal = Skj.gutter)
                .padding(top = if (tablet) 12.dp else 4.dp, bottom = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (!tablet) {
                    IconButton(onClick = { navigator.back() }, modifier = Modifier.size(40.dp)) {
                        Icon(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), tint = Skj.colors.label)
                    }
                    Spacer(Modifier.width(4.dp))
                }
                Text(
                    stringResource(R.string.tab_search),
                    fontSize = 34.sp,
                    lineHeight = 41.sp,
                    fontWeight = FontWeight.Bold,
                    color = Skj.colors.label,
                    modifier = Modifier.weight(1f),
                )
                // «Søk og last ned» – Sonarr/Radarr (skjult når serveren ikke har dem)
                if (arr != null) {
                    IconButton(onClick = { navigator.arrSearch(query.trim().takeIf { it.isNotEmpty() }) }) {
                        Icon(Icons.Rounded.CloudDownload, stringResource(R.string.arr_search_title), tint = Skj.colors.label)
                    }
                }
            }
            SearchField(query, { query = it }, stringResource(R.string.search_hint), Modifier.focusRequester(focus))
        }

        val r = results
        val trimmed = query.trim()
        when {
            trimmed.isEmpty() -> Suggestions(genres) { navigator.genre(ItemType.MOVIE, it.name) }
            r == null && error != null -> ErrorBox(error ?: "", onRetry = { attempt++ })
            r == null -> LoadingBox(Modifier.fillMaxWidth().height(240.dp))
            r.isEmpty && arr == null -> EmptyState(
                stringResource(R.string.no_results), stringResource(R.string.no_results_for, trimmed), Icons.Rounded.SearchOff,
                Modifier.padding(top = 40.dp),
            )
            else -> LazyColumn(contentPadding = PaddingValues(top = 4.dp, bottom = bottomChromePadding())) {
                item("movies") { Shelf(stringResource(R.string.section_movies), r.movies, onClick = { navigator.detail(it.id) }) }
                item("shows") { Shelf(stringResource(R.string.section_shows), r.shows, onClick = { navigator.detail(it.id) }) }
                item("episodes") {
                    Shelf(
                        stringResource(R.string.section_episodes), r.episodes, onClick = { navigator.detail(it.id) },
                        style = ShelfStyle.Thumb, onOpenItem = { navigator.detail(it) },
                    )
                }
                if (r.people.isNotEmpty()) {
                    item("people") {
                        Column {
                            SectionHeader(stringResource(R.string.section_people))
                            LazyRow(
                                contentPadding = PaddingValues(horizontal = Skj.gutter),
                                horizontalArrangement = Arrangement.spacedBy(if (tablet) 22.dp else 12.dp),
                            ) {
                                items(r.people.distinctBy { it.id }, key = { it.id }) { p ->
                                    PersonCircle(
                                        p.name, p.knownFor, Img.rememberPerson(p.profileUrl), onClick = { navigator.person(p.id) },
                                        size = if (tablet) 140.dp else 76.dp,
                                    )
                                }
                            }
                        }
                    }
                }
                if (arr != null) {
                    item("arr-hint") { ArrSearchHint(trimmed) { navigator.arrSearch(trimmed) } }
                }
                if (r.isEmpty) {
                    item("empty") {
                        EmptyState(
                            stringResource(R.string.no_results), stringResource(R.string.no_results_for, trimmed), Icons.Rounded.SearchOff,
                            Modifier.padding(top = 24.dp),
                        )
                    }
                }
            }
        }
    }
}

/** Søkefeltet: en kapsel med 🔍 foran og ✕ for å tømme (iOS: .searchable). */
@Composable
private fun SearchField(value: String, onValueChange: (String) -> Unit, prompt: String, modifier: Modifier = Modifier) {
    val c = Skj.colors
    val keyboard = LocalSoftwareKeyboardController.current
    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = modifier.fillMaxWidth().height(48.dp)) {
        Row(Modifier.padding(start = 14.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Search, null, tint = c.secondaryLabel, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(10.dp))
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                if (value.isEmpty()) {
                    Text(prompt, color = c.secondaryLabel, fontSize = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                BasicTextField(
                    value = value,
                    onValueChange = onValueChange,
                    singleLine = true,
                    textStyle = TextStyle(color = c.label, fontSize = 17.sp),
                    cursorBrush = SolidColor(c.accent),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search, autoCorrectEnabled = false),
                    keyboardActions = KeyboardActions(onSearch = { keyboard?.hide() }),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (value.isNotEmpty()) {
                IconButton(onClick = { onValueChange("") }, modifier = Modifier.size(40.dp)) {
                    Icon(Icons.Rounded.Cancel, "Tøm", tint = c.secondaryLabel, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
}

/** «Ikke i biblioteket? Søk og last ned «q»». */
@Composable
private fun ArrSearchHint(query: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = Skj.gutter, vertical = 16.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .trykkbar(onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.CloudDownload, contentDescription = null, tint = Skj.colors.accent)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.arr_not_in_library), style = MaterialTheme.typography.titleSmall, color = Skj.colors.label)
            Text(stringResource(R.string.arr_search_for, query), style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel)
        }
    }
}

/** «Utforsk sjangre»: 16:9-fliser med bildet, mørk overgang og navnet nede til venstre. Uten sjangre: «Søk i biblioteket». */
@Composable
private fun Suggestions(genres: List<Genre>, onClick: (Genre) -> Unit) {
    if (genres.isEmpty()) {
        EmptyState("Søk i biblioteket", "Finn filmer, serier, episoder og skuespillere.", Icons.Rounded.Search, Modifier.padding(top = 60.dp))
        return
    }
    val tablet = Skj.tablet
    val spacing = if (tablet) 22.dp else 12.dp
    LazyVerticalGrid(
        // iOS: minst 80 % av episodekortet (250 på telefon, 300 på nettbrett)
        columns = GridCells.Adaptive(if (tablet) 240.dp else 200.dp),
        contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, top = 8.dp, bottom = bottomChromePadding()),
        horizontalArrangement = Arrangement.spacedBy(spacing),
        verticalArrangement = Arrangement.spacedBy(spacing),
    ) {
        item("title", span = { GridItemSpan(maxLineSpan) }) {
            Text(stringResource(R.string.browse_genres), fontSize = 22.sp, fontWeight = FontWeight.Bold, color = Skj.colors.label)
        }
        items(genres, key = { it.name }) { g ->
            Box(
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(12.dp))
                    .trykkbar(onClick = { onClick(g) }),
            ) {
                SkjoldImage(Skjold.graph.urls.image(g.backdropUrl, 500), g.name, Modifier.fillMaxSize())
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.7f)))))
                Text(
                    g.name,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.align(Alignment.BottomStart).padding(12.dp),
                )
            }
        }
    }
}
