package no.skjold.app.screens.search

import android.content.Context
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridItemSpanScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.nav.navigationAccent
import no.skjold.app.ui.components.EmptyState
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.PosterCard
import no.skjold.app.ui.components.Shelf
import no.skjold.app.ui.components.ShelfStyle
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.theme.LocalGutter
import no.skjold.app.ui.theme.Skj
import no.skjold.app.ui.trykkbar
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.Genre
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.SearchResults

internal enum class SearchFilter(val title: String) {
    All("Alt"), Movies("Filmer"), Shows("Serier"), Episodes("Episoder")
}

internal fun updatedHistory(previous: List<String>, text: String): List<String> {
    val q = text.trim()
    if (q.isEmpty()) return previous
    val rest = previous.filterIndexed { index, old ->
        !old.equals(q, true) && !(index == 0 && (old.startsWith(q, true) || q.startsWith(old, true)))
    }
    return (listOf(q) + rest).take(10)
}

@Composable
fun SearchScreen(navigator: Navigator) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val owner = "${session.serverId ?: session.enteredUrl ?: session.serverUrl}|${session.user?.id}"
    key(owner) {
        CompositionLocalProvider(LocalGutter provides 16.dp) {
            SearchContent(navigator, owner, session.arr != null && session.user?.isKid == false)
        }
    }
}

@Composable
private fun SearchContent(navigator: Navigator, owner: String, catalogEnabled: Boolean) {
    val repo = Skjold.graph.repo
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("media_search", Context.MODE_PRIVATE) }
    var history by remember { mutableStateOf(prefs.getString(owner, null)?.lines().orEmpty()) }
    fun save(values: List<String>) {
        history = values
        prefs.edit().putString(owner, values.takeIf { it.isNotEmpty() }?.joinToString("\n")).apply()
    }
    var people by rememberSaveable { mutableStateOf(false) }
    var filter by rememberSaveable { mutableStateOf(SearchFilter.All) }
    var query by rememberSaveable { mutableStateOf("") }
    val trimmed = query.trim()
    var results by remember(trimmed) { mutableStateOf<SearchResults?>(null) }
    var error by remember(trimmed) { mutableStateOf<String?>(null) }
    var genres by remember { mutableStateOf<List<Genre>>(emptyList()) }
    var popular by remember { mutableStateOf<List<ItemSummary>>(emptyList()) }
    var attempt by remember { mutableStateOf(0) }
    val keyboard = LocalSoftwareKeyboardController.current
    fun record() = save(updatedHistory(history, trimmed.replace(Regex("[\r\n]+"), " ")))

    LaunchedEffect(Unit) { genres = repo.genres(ItemType.MOVIE).sortedByDescending { it.count } }
    LaunchedEffect(Unit) {
        try {
            val home = repo.cachedHome() ?: repo.home()
            popular = home.popular.ifEmpty { home.recentMovies + home.recentShows }.distinctBy { it.id }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // Forslag er valgfrie. Søk fungerer også når forsiden er utilgjengelig.
        }
    }
    LaunchedEffect(trimmed, attempt) {
        if (trimmed.isEmpty()) return@LaunchedEffect
        error = null
        delay(300)
        try {
            val found = repo.search(trimmed)
            results = found
            if (!found.isEmpty) {
                delay(1200)
                record()
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.userMessage()
        }
    }
    Column(Modifier.fillMaxSize().skjoldCanvas().statusBarsPadding().imePadding()) {
        Column(Modifier.fillMaxWidth().padding(horizontal = Skj.gutter, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                IconButton(onClick = { navigator.back() }, modifier = Modifier.align(Alignment.CenterStart)
                    .clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                    Icon(Icons.Rounded.Close, "Lukk", tint = MaterialTheme.colorScheme.onSurface)
                }
                Text("Søk", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Skj.colors.label)
            }
            Row(Modifier.selectableGroup()) {
                listOf(false, true).forEach { person ->
                    val selected = people == person
                    Text(if (person) "Personer" else "Media", color = Skj.colors.label,
                        modifier = Modifier.clip(CircleShape)
                            .then(if (selected) Modifier.border(1.dp, Skj.colors.label.copy(alpha = 0.4f), CircleShape) else Modifier)
                            .selectable(selected, role = Role.Tab) { people = person }
                            .padding(horizontal = 22.dp, vertical = 10.dp))
                }
            }
            SearchField(query, { query = it }, if (people) null else filter, { filter = it }, { record() })
        }
        val movies = filter == SearchFilter.All || filter == SearchFilter.Movies
        val shows = filter == SearchFilter.All || filter == SearchFilter.Shows
        val episodes = filter == SearchFilter.All || filter == SearchFilter.Episodes
        val catalog = catalogEnabled && (movies || shows)
        val r = results
        val empty = r == null || ((!movies || r.movies.isEmpty()) && (!shows || r.shows.isEmpty()) && (!episodes || r.episodes.isEmpty()))
        key(trimmed, people, filter) {
            when {
                trimmed.isEmpty() -> Suggestions(history, if (people) emptyList() else popular, genres, people,
                    onClear = { save(emptyList()) }, onQuery = { query = it; keyboard?.hide() }, navigator = navigator)
                r == null && error != null -> ErrorBox(error ?: "", onRetry = { attempt++ })
                r == null -> LoadingBox(Modifier.fillMaxWidth().height(240.dp))
                people && r.people.isNotEmpty() -> LazyColumn(contentPadding = PaddingValues(bottom = bottomChromePadding())) {
                    items(r.people.distinctBy { it.id }, key = { it.id }) { person ->
                        Row(Modifier.fillMaxWidth().clickable { navigator.person(person.id) }.padding(horizontal = Skj.gutter, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            SkjoldImage(
                                Img.rememberPerson(person.profileUrl), null,
                                Modifier.size(56.dp).clip(CircleShape),
                            )
                            Text(person.name, Modifier.padding(start = 16.dp), color = Skj.colors.label)
                        }
                    }
                }
                people || (empty && !catalog) -> EmptyState(
                    stringResource(R.string.no_results), stringResource(R.string.no_results_for, trimmed), Icons.Rounded.SearchOff,
                    Modifier.padding(top = 40.dp),
                )
                else -> LazyColumn(contentPadding = PaddingValues(top = 4.dp, bottom = bottomChromePadding())) {
                    if (movies) item("movies") { Shelf(stringResource(R.string.section_movies), r.movies, onClick = { navigator.detail(it.id) }) }
                    if (shows) item("shows") { Shelf(stringResource(R.string.section_shows), r.shows, onClick = { navigator.detail(it.id) }) }
                    if (episodes) item("episodes") {
                        Shelf(
                            stringResource(R.string.section_episodes), r.episodes, onClick = { navigator.detail(it.id) },
                            style = ShelfStyle.Thumb, onOpenItem = { navigator.detail(it) },
                        )
                    }
                    if (catalog) {
                        item("catalog") { no.skjold.app.screens.arr.CatalogResults(trimmed, empty, movies, shows) { navigator.detail(it) } }
                    }
                }
            }
        }
    }
}

@Composable
private fun SearchField(value: String, onValueChange: (String) -> Unit, filter: SearchFilter?,
                        onFilter: (SearchFilter) -> Unit, onSubmit: () -> Unit) {
    val prompt = when (filter) {
        null -> "Søk etter personer"
        SearchFilter.All -> "Filmer, serier og episoder"
        else -> filter.title
    }
    val c = Skj.colors
    val keyboard = LocalSoftwareKeyboardController.current
    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = Modifier.fillMaxWidth().height(48.dp)) {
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
                    keyboardActions = KeyboardActions(onSearch = { onSubmit(); keyboard?.hide() }),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (value.isNotEmpty()) {
                IconButton(onClick = { onValueChange("") }, modifier = Modifier.size(40.dp)) {
                    Icon(Icons.Rounded.Cancel, "Tøm", tint = c.secondaryLabel, modifier = Modifier.size(20.dp))
                }
            }
            if (filter != null) {
                var open by remember { mutableStateOf(false) }
                Box {
                    IconButton(onClick = { open = true }) {
                        Icon(Icons.Rounded.Tune, "Filter, ${filter.title}",
                            tint = if (filter == SearchFilter.All) c.label else c.accent)
                    }
                    DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                        SearchFilter.entries.forEach { option ->
                            DropdownMenuItem(text = { Text(option.title) }, onClick = { onFilter(option); open = false },
                                trailingIcon = { if (option == filter) Icon(Icons.Rounded.Check, null) })
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Suggestions(history: List<String>, popular: List<ItemSummary>, genres: List<Genre>, people: Boolean,
                        onClear: () -> Unit, onQuery: (String) -> Unit, navigator: Navigator) {
    val tablet = Skj.tablet
    val full: LazyGridItemSpanScope.() -> GridItemSpan = { GridItemSpan(maxLineSpan) }
    LazyVerticalGrid(
        columns = GridCells.Fixed(if (tablet) 12 else 6),
        contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, top = 8.dp, bottom = bottomChromePadding()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (history.isNotEmpty()) {
            item(span = full) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Nylige søk", Modifier.weight(1f), color = Skj.colors.label, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                    TextButton(onClick = onClear) { Text("Slett historikk", color = navigationAccent()) }
                }
            }
            item(span = full) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(history) { text ->
                        Text(text, Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh)
                            .clickable { onQuery(text) }.padding(horizontal = 14.dp, vertical = 9.dp),
                            color = Skj.colors.label, maxLines = 1)
                    }
                }
            }
        }
        if (people) {
            item(span = full) { Text("Søk etter skuespillere og andre medvirkende.", color = Skj.colors.secondaryLabel) }
            return@LazyVerticalGrid
        }
        if (popular.isNotEmpty()) {
            item(span = full) {
                Text("Populære søk", Modifier.padding(top = 12.dp), fontSize = 19.sp, fontWeight = FontWeight.Bold, color = Skj.colors.label)
            }
            items(popular.take(if (tablet) 12 else 18), span = { GridItemSpan(2) }) { item ->
                PosterCard(item, onClick = { navigator.detail(item.id) }, modifier = Modifier.fillMaxWidth())
            }
        }
        if (genres.isNotEmpty()) item(span = full) {
            Text("Utforsk sjangre", Modifier.padding(top = 12.dp), fontSize = 19.sp, fontWeight = FontWeight.Bold, color = Skj.colors.label)
        }
        items(genres, span = { GridItemSpan(3) }) { g ->
            Box(
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(12.dp))
                    .trykkbar(onClick = { navigator.genre(ItemType.MOVIE, g.name) }),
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
