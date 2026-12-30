package no.skjold.app.screens.library

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.ArrowDownward
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Cancel
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material3.IconToggleButton
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.genreColor
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SwapVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.home.RecentEntry
import no.skjold.app.screens.home.RecentlyAdded
import no.skjold.app.ui.components.EmptyState
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.GenreTile
import no.skjold.app.ui.components.HeaderActions
import no.skjold.app.ui.components.ItemActionsSheet
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.PadMetrics
import no.skjold.app.ui.components.PadPill
import no.skjold.app.ui.components.PadPosterCard
import no.skjold.app.ui.components.PhoneHeader
import no.skjold.app.ui.components.PosterCard
import no.skjold.app.ui.components.PosterRow
import no.skjold.app.ui.components.WatchedRowKeys
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.libraryCardSubtitle
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.components.sortedGenres
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.ui.trykkbar
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.Genre
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.LibraryRow
import no.skjold.core.repo.ItemsQuery

data class SortOption(val sort: String, val order: String, val label: Int)

val sortOptions = listOf(
    SortOption("title", "asc", R.string.sort_title),
    SortOption("added", "desc", R.string.sort_added),
    SortOption("year", "desc", R.string.sort_year),
    SortOption("rating", "desc", R.string.sort_rating),
    SortOption("played", "desc", R.string.sort_played),
    SortOption("random", "asc", R.string.sort_random),
)

data class LibraryUiState(
    val items: List<ItemSummary> = emptyList(),
    val total: Int = 0,
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val error: String? = null,
    val offline: Boolean = false,
    val sort: SortOption = sortOptions.first(),
    /** Stigende eller synkende (iOS: «Rekkefølge»). Følger sorteringens standard når den byttes. */
    val ascending: Boolean = true,
    val genre: String? = null,
    val missingText: Boolean = false,
    val unplayed: Boolean = false,
    val favorite: Boolean = false,
    /** Nettbrett, Serier: «Episoder» i stedet for seriene (iOS: «Vis»-pillen). */
    val episodes: Boolean = false,
    val genres: List<Genre> = emptyList(),
)

class LibraryViewModel(private val type: String, initialGenre: String?) : ViewModel() {
    private val repo = Skjold.graph.repo
    private val _state = MutableStateFlow(LibraryUiState(genre = initialGenre))
    val state: StateFlow<LibraryUiState> = _state.asStateFlow()
    private var job: Job? = null

    init {
        viewModelScope.launch { _state.update { it.copy(genres = repo.genres(type)) } }
        reload()
    }

    fun setSort(option: SortOption) { _state.update { it.copy(sort = option, ascending = option.order == "asc") }; reload() }
    fun setAscending(ascending: Boolean) { _state.update { it.copy(ascending = ascending) }; reload() }
    fun setGenre(genre: String?) { _state.update { it.copy(genre = genre) }; reload() }
    fun toggleMissing() { _state.update { it.copy(missingText = !it.missingText) }; reload() }
    fun toggleUnplayed() { _state.update { it.copy(unplayed = !it.unplayed) }; reload() }
    fun toggleFavorite() { _state.update { it.copy(favorite = !it.favorite) }; reload() }
    fun setEpisodes(episodes: Boolean) { _state.update { it.copy(episodes = episodes) }; reload() }

    /** Nettbrettets filterpille: Alle / Usette / Favoritter / en sjanger – bare ett om gangen (som iOS). */
    fun setPadFilter(unplayed: Boolean, favorite: Boolean, genre: String?, missing: Boolean = false) {
        _state.update { it.copy(unplayed = unplayed, favorite = favorite, genre = genre, missingText = missing) }
        reload()
    }

    /** «Se alle» fra en rad i «Anbefalt»: spørrestrengen fra serveren («?sort=added&order=desc&genre=Drama»). */
    fun applySeeAll(seeAll: String?) {
        val params = seeAll.orEmpty().substringAfter('?', seeAll.orEmpty()).split('&').mapNotNull {
            val parts = it.split('=', limit = 2)
            if (parts.size == 2) parts[0] to android.net.Uri.decode(parts[1]) else null
        }.toMap()
        val sort = sortOptions.firstOrNull { it.sort == params["sort"] } ?: sortOptions.first()
        _state.update {
            it.copy(
                sort = sort,
                ascending = params["order"]?.let { o -> o == "asc" } ?: (sort.order == "asc"),
                genre = params["genre"],
                unplayed = params["unplayed"] == "1",
                favorite = params["favorite"] == "1",
                episodes = false,
            )
        }
        reload()
    }

    fun reload() = fetch(reset = true)

    fun loadMore() {
        val s = _state.value
        if (s.loading || s.loadingMore || s.items.size >= s.total) return
        fetch(reset = false)
    }

    private fun fetch(reset: Boolean) {
        if (reset) job?.cancel()
        val s = _state.value
        val offset = if (reset) 0 else s.items.size
        _state.update { if (reset) it.copy(loading = true, error = null) else it.copy(loadingMore = true) }
        job = viewModelScope.launch {
            try {
                val page = repo.items(
                    ItemsQuery(
                        types = listOf(if (s.episodes) ItemType.EPISODE else type),
                        genre = s.genre,
                        sort = s.sort.sort,
                        order = if (s.ascending) "asc" else "desc",
                        missingText = s.missingText, unplayed = s.unplayed,
                        favorite = s.favorite,
                        limit = PAGE,
                        offset = offset,
                    ),
                )
                _state.update {
                    val known = if (reset) emptySet() else it.items.mapTo(HashSet()) { i -> i.id }
                    it.copy(
                        // Ingen dobbel id i rutenettet (den er nøkkelen i listen, og to like krasjer Compose).
                        items = if (reset) page.items.distinctBy { i -> i.id } else it.items + page.items.filter { i -> i.id !in known }.distinctBy { i -> i.id },
                        total = page.total,
                        loading = false,
                        loadingMore = false,
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(loading = false, loadingMore = false, error = e.userMessage(), offline = e is java.io.IOException) }
            }
        }
    }

    private companion object {
        const val PAGE = 100
    }
}

/** Faner på både telefon og nettbrett. En åpnet sjanger viser bare rutenettet. */
@Composable
fun LibraryScreen(type: String, initialGenre: String?, navigator: Navigator, showBack: Boolean = false) {
    val vm: LibraryViewModel = viewModel(key = "library-$type-${initialGenre.orEmpty()}") { LibraryViewModel(type, initialGenre) }
    if (showBack || initialGenre != null) {
        if (Skj.tablet) {
            Column(Modifier.fillMaxSize().skjoldCanvas()) {
                PadLibraryHeader(initialGenre ?: kindTitle(type), navigator)
                PadBrowse(type, initialGenre != null, navigator, vm, 16.dp)
            }
        } else PhoneLibrary(type, initialGenre, navigator, showBack, vm)
    } else {
        LibraryTabs(type, navigator, vm)
    }
}

private fun kindTitle(type: String): String = if (type == ItemType.SHOW) "Serier" else "Filmer"

private fun countText(total: Int): String = if (total == 1) "1 tittel" else "$total titler"

/** Laster mer når det er få kort igjen under skjermen. */
@Composable
private fun LoadMoreEffect(gridState: LazyGridState, vm: LibraryViewModel, size: Int) {
    val shouldLoadMore by remember {
        derivedStateOf {
            val last = gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            last >= gridState.layoutInfo.totalItemsCount - 12
        }
    }
    LaunchedEffect(shouldLoadMore, size) { if (shouldLoadMore) vm.loadMore() }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun MoreIndicator() {
    Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
        LoadingIndicator(color = Skj.colors.accent, modifier = Modifier.size(40.dp))
    }
}

// ---------------------------------------------------------------- telefon

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PhoneLibrary(type: String, initialGenre: String?, navigator: Navigator, showBack: Boolean, vm: LibraryViewModel) {
    val state by vm.state.collectAsStateWithLifecycle()
    val gridState = rememberLazyGridState()
    LoadMoreEffect(gridState, vm, state.items.size)
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val gutter = Skj.gutter

    Column(Modifier.fillMaxSize().then(if (showBack || initialGenre != null) Modifier.skjoldCanvas() else Modifier)) {
        if (showBack || initialGenre != null) LibraryPhoneHeader(initialGenre ?: kindTitle(type), navigator, showBack)
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                scope.launch {
                    refreshing = true
                    vm.reload()
                    delay(900)
                    refreshing = false
                }
            },
            modifier = Modifier.fillMaxSize().padding(top = 14.dp),
        ) {
            val firstAppearance = rememberFirstAppearance()
            LazyVerticalGrid(
                state = gridState,
                columns = libraryPhoneColumns,
                contentPadding = PaddingValues(start = gutter, end = gutter, bottom = bottomChromePadding()),
                horizontalArrangement = Arrangement.spacedBy(9.dp),
                verticalArrangement = Arrangement.spacedBy(19.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                item("top", span = { GridItemSpan(maxLineSpan) }) {
                    PhoneFilterBar(state, vm, showGenres = initialGenre == null)
                }
                when {
                    state.loading && state.items.isEmpty() -> item("loading", span = { GridItemSpan(maxLineSpan) }) {
                        LoadingBox(Modifier.fillMaxWidth().height(320.dp))
                    }
                    state.error != null && state.items.isEmpty() -> item("error", span = { GridItemSpan(maxLineSpan) }) {
                        ErrorBox(state.error ?: "", offline = state.offline, onRetry = { vm.reload() }, modifier = Modifier.padding(top = 40.dp))
                    }
                    state.items.isEmpty() -> item("empty", span = { GridItemSpan(maxLineSpan) }) {
                        val filtered = state.missingText || state.unplayed || state.favorite || state.genre != null
                        EmptyState(
                            if (filtered) "Ingen treff" else if (type == ItemType.SHOW) "Ingen serier ennå" else "Ingen filmer ennå",
                            "Prøv å endre filtrene.",
                            if (type == ItemType.SHOW) Icons.Outlined.Tv else Icons.Outlined.Movie,
                            Modifier.padding(top = 40.dp),
                        )
                    }
                    else -> {
                        itemsIndexed(state.items, key = { _, item -> item.id }, contentType = { _, _ -> "poster" }) { index, item ->
                            PosterCard(
                                item,
                                onClick = { navigator.detail(item.id) },
                                modifier = Modifier.fillMaxWidth().staggeredEntrance(index, firstAppearance),
                            )
                        }
                        item("footer", span = { GridItemSpan(maxLineSpan) }) {
                            if (state.loadingMore) {
                                MoreIndicator()
                            } else if (state.total > 0) {
                                Box(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 24.dp), contentAlignment = Alignment.Center) {
                                    Text(countText(state.total), fontSize = 13.sp, color = Skj.colors.secondaryLabel)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

internal val libraryPhoneColumns = GridCells.Fixed(3)

@Composable
private fun PhoneFilterBar(state: LibraryUiState, vm: LibraryViewModel, showGenres: Boolean) {
    var sortMenu by remember { mutableStateOf(false) }
    var genreMenu by remember { mutableStateOf(false) }
    val colors = Skj.colors
    Column {
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(colors.label.copy(alpha = 0.065f)),
            verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) {
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).trykkbar { sortMenu = true }
                    .padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (state.ascending) Icons.Rounded.ArrowUpward else Icons.Rounded.ArrowDownward,
                        if (state.ascending) "Stigende" else "Synkende", Modifier.size(18.dp), tint = colors.accent)
                    Text(stringResource(state.sort.label), Modifier.weight(1f, fill = false).padding(horizontal = 6.dp),
                        color = colors.label, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                    Icon(Icons.Rounded.KeyboardArrowDown, "Sorter", Modifier.size(18.dp), tint = colors.secondaryLabel)
                }
                SortMenu(sortMenu, { sortMenu = false }, state, vm)
            }
            IconToggleButton(checked = state.unplayed, onCheckedChange = { vm.toggleUnplayed() }) {
                Icon(Icons.Outlined.VisibilityOff, "Usett", Modifier.size(21.dp),
                    tint = if (state.unplayed) colors.accent else colors.label)
            }
            IconToggleButton(checked = state.favorite, onCheckedChange = { vm.toggleFavorite() }) {
                Icon(if (state.favorite) Icons.Rounded.Favorite else Icons.Outlined.FavoriteBorder, "Favoritter",
                    Modifier.size(21.dp), tint = if (state.favorite) colors.accent else colors.label)
            }
            if (showGenres && (state.genres.isNotEmpty() || state.genre != null || state.unplayed || state.favorite)) {
                Box {
                    IconButton(onClick = { genreMenu = true }) {
                        Icon(Icons.Rounded.Tune, "Filtre, " + (state.genre ?: "Alle sjangre"), Modifier.size(21.dp),
                            tint = if (state.genre != null) colors.accent else colors.label)
                    }
                    DropdownMenu(expanded = genreMenu, onDismissRequest = { genreMenu = false }) {
                        (listOf(null) + state.genres.map { it.name }).forEach { name ->
                            DropdownMenuItem(text = { Text(name ?: "Alle sjangre") },
                                onClick = { genreMenu = false; vm.setGenre(name) },
                                trailingIcon = { if (state.genre == name) Icon(Icons.Rounded.Check, "Valgt", tint = colors.accent) })
                        }
                        if (state.unplayed || state.favorite || state.genre != null) {
                            HorizontalDivider()
                            DropdownMenuItem(text = { Text("Nullstill filtre") },
                                onClick = { genreMenu = false; vm.setPadFilter(false, false, null) })
                        }
                    }
                }
            }
        }
        Row(Modifier.heightIn(min = 48.dp).trykkbar { vm.toggleMissing() },
            verticalAlignment = Alignment.CenterVertically) {
            val tint = if (state.missingText) colors.accent else colors.label
            Icon(Icons.Outlined.VisibilityOff, null, Modifier.size(18.dp), tint = tint)
            Text("Mangler norsk tekst", Modifier.padding(start = 6.dp), color = tint)
        }
        if (showGenres && state.genre != null) {
            Row(Modifier.heightIn(min = 48.dp).trykkbar { vm.setGenre(null) },
                verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Rounded.Cancel, "Fjern sjangerfilter", Modifier.size(18.dp), tint = colors.accent)
                Text(state.genre, Modifier.padding(start = 6.dp), color = colors.accent)
            }
        }
    }
}

/** Sorter etter … og Stigende / Synkende (iOS: sortOptions). */
@Composable
private fun SortMenu(expanded: Boolean, onDismiss: () -> Unit, state: LibraryUiState, vm: LibraryViewModel) {
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        sortOptions.forEach { option ->
            DropdownMenuItem(
                text = { Text(stringResource(option.label)) },
                onClick = { onDismiss(); vm.setSort(option) },
                trailingIcon = { if (option == state.sort) Icon(Icons.Rounded.Check, null, tint = Skj.colors.accent) },
            )
        }
        HorizontalDivider()
        listOf(true to "Stigende", false to "Synkende").forEach { (asc, label) ->
            DropdownMenuItem(
                text = { Text(label) },
                onClick = { onDismiss(); vm.setAscending(asc) },
                trailingIcon = { if (state.ascending == asc) Icon(Icons.Rounded.Check, null, tint = Skj.colors.accent) },
            )
        }
    }
}

// ---------------------------------------------------------------- felles bibliotekfaner

@Composable
private fun LibraryPhoneHeader(title: String, navigator: Navigator, showBack: Boolean) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    PhoneHeader(navigator) {
        if (showBack) {
            IconButton(onClick = { navigator.back() }, modifier = Modifier.size(38.dp)) {
                Icon(Icons.AutoMirrored.Rounded.ArrowBack, stringResource(R.string.back), tint = Skj.colors.label)
            }
        }
        Column(Modifier.weight(1f).padding(end = 8.dp)) {
            Text(title, fontSize = 20.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold,
                color = Skj.colors.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
            (session.info?.name ?: session.serverName)?.takeIf { it.isNotBlank() }?.let {
                Text(it, fontSize = 13.sp, lineHeight = 17.sp, color = Skj.colors.secondaryLabel,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private enum class LibraryTab(val title: String) { RECOMMENDED("Anbefalt"), BROWSE("Bla"), CATEGORIES("Kategorier") }

@Composable
private fun LibraryTabs(type: String, navigator: Navigator, vm: LibraryViewModel) {
    var tab by rememberSaveable(type) { mutableStateOf(LibraryTab.RECOMMENDED) }
    Column(Modifier.fillMaxSize().skjoldCanvas()) {
        if (!Skj.tablet) LibraryPhoneHeader(kindTitle(type), navigator, false)
        no.skjold.app.ui.components.MediaTabs(
            LibraryTab.entries.map { it.title }, tab.ordinal, { tab = LibraryTab.entries[it] },
            Modifier.padding(start = Skj.gutter, top = if (Skj.tablet) 4.dp else 16.dp),
        )
        when (tab) {
            LibraryTab.RECOMMENDED -> LibraryRecommendations(type, navigator, onSeeAll = { row ->
                vm.applySeeAll(row.seeAll ?: if (row.key == "added") "?sort=added&order=desc" else null)
                tab = LibraryTab.BROWSE
            })
            LibraryTab.BROWSE -> if (Skj.tablet) PadBrowse(type, false, navigator, vm, 16.dp)
                else PhoneLibrary(type, null, navigator, false, vm)
            LibraryTab.CATEGORIES -> LibraryCategories(type, navigator)
        }
    }
}

/** ‹ til venstre, tittelen (21 fet) og servernavnet midtstilt, knappene til høyre (iOS: PadLibraryHeader). */
@Composable
private fun PadLibraryHeader(title: String, navigator: Navigator) {
    val server = Skjold.graph.session.state.collectAsStateWithLifecycle().value.let { it.info?.name ?: it.serverName }
    Box(Modifier.fillMaxWidth().statusBarsPadding().height(65.5.dp)) {
        IconButton(
            onClick = { navigator.back() },
            modifier = Modifier.align(Alignment.CenterStart).padding(start = Skj.gutter - 6.dp).size(44.dp),
        ) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, stringResource(R.string.back), tint = Color.White, modifier = Modifier.size(30.dp))
        }
        Column(
            Modifier.align(Alignment.TopCenter).padding(top = 11.8.dp, start = 67.dp, end = 225.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Text(title, fontSize = 21.sp, fontWeight = FontWeight.Bold, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (!server.isNullOrBlank()) {
                Text(server, fontSize = 12.sp, color = Color.White.copy(alpha = 0.82f), maxLines = 1)
            }
        }
        HeaderActions(navigator, Modifier.align(Alignment.CenterEnd).padding(end = 24.dp))
    }
}

private data class Recommended(val rows: List<LibraryRow>, val recent: List<RecentEntry>)

/**
 * Sist viste rader per bruker og type, bare i minnet. Fanesiden bygges på nytt hver gang den åpnes; uten dette
 * starter den tom og viser lastesirkelen mens serveren svarer, også midt i sidebyttet. Radene hentes fortsatt på nytt.
 */
private object RecommendedCache {
    private val rows = HashMap<String, Recommended>()

    private fun key(type: String): String? {
        val session = Skjold.graph.session.current
        val user = session.user?.id ?: return null
        return "${session.serverId ?: session.serverUrl}|$user|$type"
    }

    @Synchronized fun get(type: String): Recommended? = key(type)?.let { rows[it] }

    @Synchronized fun put(type: String, value: Recommended) {
        val k = key(type) ?: return
        // Bare én bruker om gangen: ingenting blir liggende etter profilbytte eller utlogging.
        val owner = k.substringBeforeLast('|')
        rows.keys.removeAll { it.substringBeforeLast('|') != owner }
        rows[k] = value
    }
}

/** Radene fra serveren (`/api/recommended?layout=extended`), 36 mellom og 16 fra overskriften til plakatene. */
@Composable
private fun LibraryRecommendations(type: String, navigator: Navigator, onSeeAll: (LibraryRow) -> Unit) {
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    var data by remember(type) { mutableStateOf(RecommendedCache.get(type)) }
    var error by remember(type) { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    // Holde-inne-menyen (ItemActionsSheet): kortet og raden det står i
    var menu by remember { mutableStateOf<Pair<ItemSummary, String>?>(null) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(type, libraryVersion, attempt) {
        try {
            val rows = Skjold.graph.repo.libraryRows(type)
            val recent = if (type == ItemType.SHOW) runCatching { RecentlyAdded.shows() }.getOrDefault(emptyList()) else emptyList()
            data = Recommended(rows, recent).also { RecommendedCache.put(type, it) }
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (data == null) error = e.userMessage()
        }
    }
    val d = data
    when {
        error != null && d == null -> ErrorBox(error ?: "", onRetry = { error = null; attempt++ })
        d == null -> LoadingBox(Modifier.fillMaxWidth().height(320.dp))
        d.rows.all { it.items.isEmpty() } -> EmptyState(
            if (type == ItemType.SHOW) "Ingen serier ennå" else "Ingen filmer ennå",
            "Titlene dukker opp her når de legges til på serveren.",
            if (type == ItemType.SHOW) Icons.Outlined.Tv else Icons.Outlined.Movie,
            Modifier.padding(top = 40.dp),
        )
        else -> LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = 16.dp, bottom = bottomChromePadding(40.dp)),
        ) {
            d.rows.filter { it.items.isNotEmpty() }.forEachIndexed { index, row ->
                item("${row.key}-$index") {
                    val top = Modifier.padding(top = if (index == 0) 0.dp else 36.dp)
                    if (row.key == "added" && type == ItemType.SHOW && d.recent.isNotEmpty()) {
                        // Som på Hjem: de nyeste episodene samlet per sesong («S2 • E8» / «Sesong 3»)
                        val entries = d.recent.take(24)
                        val lines = remember(entries) { entries.associate { it.item.id to it.line1 } }
                        PosterRow(
                            row.title, entries.map { it.item }, onClick = { navigator.detail(it.id) }, modifier = top,
                            onHeaderClick = { onSeeAll(row) }, cardSubtitle = { lines[it.id] },
                            onLongClick = { menu = it to row.key },
                            onOpenItem = { navigator.detail(it) }, padHeaderSpacing = 16.dp,
                        )
                    } else {
                        PosterRow(
                            row.title, row.items, onClick = { navigator.detail(it.id) }, modifier = top,
                            onHeaderClick = { onSeeAll(row) }, cardSubtitle = { libraryCardSubtitle(it) },
                            onLongClick = { menu = it to row.key },
                            onOpenItem = { navigator.detail(it) }, padHeaderSpacing = 16.dp,
                        )
                    }
                }
            }
        }
    }
    menu?.let { (item, rowKey) ->
        ItemActionsSheet(
            item, navigator, scope, onDismiss = { menu = null }, rowKey = rowKey,
            onChanged = { attempt++ },
            onHiddenFromWatched = { gone ->
                // Kortet (og serien til en episode) går ut av raden med en gang; tom rad faller bort
                val drop = setOfNotNull(gone.id, gone.showId)
                data = data?.let { cur ->
                    cur.copy(rows = cur.rows.map { r ->
                        if (r.key in WatchedRowKeys) r.copy(items = r.items.filter { it.id !in drop && it.showId !in drop }) else r
                    })
                }
            },
        )
    }
}

// Bruk hele bredden mellom sidemargene, også når Fold åpnes eller vinduet endrer størrelse.
internal val libraryTabletColumns = GridCells.Adaptive(minSize = 138.dp)
internal val libraryTabletGap = PadMetrics.posterSpacing

/** Filtre, antall og plakater deler venstre og høyre kant. */
@Composable
private fun PadBrowse(type: String, genreLocked: Boolean, navigator: Navigator, vm: LibraryViewModel, topPadding: androidx.compose.ui.unit.Dp) {
    val state by vm.state.collectAsStateWithLifecycle()
    val gridState = rememberLazyGridState()
    LoadMoreEffect(gridState, vm, state.items.size)
    val gutter = Skj.gutter
    LazyVerticalGrid(
        state = gridState,
        columns = libraryTabletColumns,
        contentPadding = PaddingValues(start = gutter, end = gutter, top = topPadding, bottom = bottomChromePadding(40.dp)),
        horizontalArrangement = Arrangement.spacedBy(if (Skj.tablet) libraryTabletGap else 8.dp, Alignment.Start),
        verticalArrangement = Arrangement.spacedBy(PadMetrics.gridRowSpacing),
        modifier = Modifier.fillMaxSize(),
    ) {
        item("pills", span = { GridItemSpan(maxLineSpan) }) {
            PadPills(type, genreLocked, state, vm, Modifier)
        }
        when {
            state.loading && state.items.isEmpty() -> item("loading", span = { GridItemSpan(maxLineSpan) }) {
                LoadingBox(Modifier.fillMaxWidth().height(320.dp))
            }
            state.error != null && state.items.isEmpty() -> item("error", span = { GridItemSpan(maxLineSpan) }) {
                ErrorBox(state.error ?: "", offline = state.offline, onRetry = { vm.reload() })
            }
            state.items.isEmpty() -> item("empty", span = { GridItemSpan(maxLineSpan) }) {
                EmptyState("Ingen treff", "Prøv et annet filter.", if (type == ItemType.SHOW) Icons.Outlined.Tv else Icons.Outlined.Movie, Modifier.padding(top = 40.dp))
            }
            else -> {
                items(state.items, key = { it.id }, contentType = { "poster" }) { item ->
                    PadPosterCard(item, onClick = { navigator.detail(item.id) }, width = null, subtitle = libraryCardSubtitle(item))
                }
                if (state.loadingMore) item("more", span = { GridItemSpan(maxLineSpan) }) { MoreIndicator() }
            }
        }
    }
}

@Composable
private fun PadPills(type: String, genreLocked: Boolean, state: LibraryUiState, vm: LibraryViewModel, modifier: Modifier = Modifier) {
    var kindMenu by remember { mutableStateOf(false) }
    var filterMenu by remember { mutableStateOf(false) }
    var genreMenu by remember { mutableStateOf(false) }
    var sortMenu by remember { mutableStateOf(false) }
    var moreMenu by remember { mutableStateOf(false) }
    val filterTitle = when {
        state.missingText -> "Mangler norsk tekst"
        state.unplayed -> "Usette"
        state.favorite -> "Favoritter"
        !genreLocked && state.genre != null -> state.genre
        else -> "Alle"
    }
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.weight(1f).horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box {
                PadPill(if (state.episodes) "Episoder" else kindTitle(type), onClick = { if (type == ItemType.SHOW) kindMenu = true })
                DropdownMenu(expanded = kindMenu, onDismissRequest = { kindMenu = false }) {
                    listOf(false to kindTitle(type), true to "Episoder").forEach { (ep, label) ->
                        DropdownMenuItem(
                            text = { Text(label) },
                            onClick = { kindMenu = false; vm.setEpisodes(ep) },
                            trailingIcon = { if (state.episodes == ep) Icon(Icons.Rounded.Check, null, tint = Skj.colors.accent) },
                        )
                    }
                }
            }
            if (!genreLocked) {
                Box {
                    PadPill(filterTitle, onClick = { filterMenu = true }, icon = Icons.Rounded.FilterList)
                    DropdownMenu(expanded = filterMenu, onDismissRequest = { filterMenu = false }) {
                        listOf("Alle", "Usette", "Mangler norsk tekst", "Favoritter").forEach { label ->
                            DropdownMenuItem(
                                text = { Text(label) },
                                onClick = {
                                    filterMenu = false
                                    vm.setPadFilter(missing = label == "Mangler norsk tekst", unplayed = label == "Usette", favorite = label == "Favoritter", genre = null)
                                },
                                trailingIcon = { if (filterTitle == label) Icon(Icons.Rounded.Check, null, tint = Skj.colors.accent) },
                            )
                        }
                        if (state.genres.isNotEmpty()) {
                            HorizontalDivider()
                            DropdownMenuItem(text = { Text("Sjanger") }, onClick = { filterMenu = false; genreMenu = true })
                        }
                    }
                    DropdownMenu(expanded = genreMenu, onDismissRequest = { genreMenu = false }) {
                        state.genres.sortedBy { it.name.lowercase() }.forEach { genre ->
                            DropdownMenuItem(
                                text = { Text(genre.name) },
                                onClick = { genreMenu = false; vm.setPadFilter(unplayed = false, favorite = false, genre = genre.name) },
                                trailingIcon = { if (state.genre == genre.name) Icon(Icons.Rounded.Check, null, tint = Skj.colors.accent) },
                            )
                        }
                    }
                }
            }
            Box {
                PadPill(stringResource(state.sort.label), onClick = { sortMenu = true }, icon = Icons.Rounded.SwapVert)
                SortMenu(sortMenu, { sortMenu = false }, state, vm)
            }
            Box {
                Box(
                    Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.14f))
                        .trykkbar(onClick = { moreMenu = true }),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.MoreVert, "Flere valg", tint = Color.White, modifier = Modifier.size(18.dp))
                }
                DropdownMenu(expanded = moreMenu, onDismissRequest = { moreMenu = false }) {
                    DropdownMenuItem(
                        text = { Text("Oppdater") },
                        leadingIcon = { Icon(Icons.Rounded.Refresh, null) },
                        onClick = { moreMenu = false; vm.reload() },
                    )
                }
            }
        }
        Spacer(Modifier.width(12.dp))
        if (state.total > 0) {
            // Antallet i en mørk kapsel
            Box(
                Modifier
                    .defaultMinSize(minWidth = 36.dp, minHeight = 28.dp)
                    .clip(CircleShape)
                    .background(Color.Black.copy(alpha = 0.75f))
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("${state.total}", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
        }
    }
}

/** Sjangrene som fliser (157 × 88, 28 mellom kolonnene og 4 mellom radene). Et trykk åpner rutenettet for sjangeren. */
@Composable
private fun LibraryCategories(type: String, navigator: Navigator) {
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    var genres by remember(type) { mutableStateOf<List<Genre>?>(null) }
    LaunchedEffect(type, libraryVersion) { genres = sortedGenres(Skjold.graph.repo.genres(type)) }
    val list = genres
    when {
        list == null -> LoadingBox(Modifier.fillMaxWidth().height(320.dp))
        list.isEmpty() -> EmptyState(
            "Ingen kategorier",
            "Sjangrene dukker opp når titlene har fått metadata.",
            Icons.Outlined.GridView,
            Modifier.padding(top = 40.dp),
        )
        else -> LazyVerticalGrid(
            columns = if (Skj.tablet) libraryTabletColumns else GridCells.Fixed(1),
            contentPadding = PaddingValues(start = Skj.gutter, end = Skj.gutter, top = 16.dp, bottom = bottomChromePadding(40.dp)),
            horizontalArrangement = Arrangement.spacedBy(if (Skj.tablet) libraryTabletGap else 8.dp, Alignment.Start),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            items(list, key = { it.name }) { genre ->
                val open = { navigator.genre(type, genre.name); Unit }
                if (Skj.tablet) GenreTile(genre, onClick = open, height = 88.dp)
                else GenreRow(genre, open)
            }
        }
    }
}

private val angledArt = GenericShape { size, _ ->
    moveTo(size.width * 0.20f, 0f)
    lineTo(size.width, 0f)
    lineTo(size.width, size.height)
    lineTo(0f, size.height)
    close()
}

@Composable
private fun GenreRow(genre: Genre, open: () -> Unit) {
    val tint = genreColor(genre)
    Box(Modifier.fillMaxWidth().heightIn(min = 96.dp).clip(RoundedCornerShape(16.dp))
        .background(lerp(Color.Black, tint, 0.56f)).trykkbar(onClick = open), contentAlignment = Alignment.CenterStart) {
        Box(Modifier.matchParentSize(), contentAlignment = Alignment.CenterEnd) {
            Box(Modifier.fillMaxWidth(0.5f).fillMaxHeight().clip(angledArt).background(tint)
                .padding(start = 4.dp).clip(angledArt), contentAlignment = Alignment.Center) {
                if (genre.backdropUrl != null) {
                    SkjoldImage(Skjold.graph.urls.image(genre.backdropUrl, 500), null, Modifier.fillMaxSize())
                } else {
                    Icon(Icons.Outlined.Movie, null, Modifier.size(32.dp), tint = Color.White.copy(alpha = 0.75f))
                }
                Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.45f)))))
            }
        }
        Column(Modifier.fillMaxWidth(0.52f).padding(start = 16.dp, end = 8.dp, top = 14.dp, bottom = 14.dp)) {
            Text(genre.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 17.sp)
            if (genre.count > 0) Text(countText(genre.count), Modifier.padding(top = 4.dp),
                color = Color.White.copy(alpha = 0.8f), fontSize = 14.sp)
        }
    }
}
