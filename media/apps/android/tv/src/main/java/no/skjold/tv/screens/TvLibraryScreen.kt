package no.skjold.tv.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.SwapVert
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemSummary
import no.skjold.core.repo.ItemsQuery
import no.skjold.core.util.subtitleLine
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvChip
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.rememberFirstAppearance
import no.skjold.tv.ui.staggeredEntrance

/** Paged items for a library page: types + optional genre / favourites, sort cycling, «Bare usette». */
internal class TvLibraryViewModel(
    private val types: List<String>,
    private val genre: String? = null,
    private val favorite: Boolean = false,
) : ViewModel() {
    data class State(
        val items: List<ItemSummary> = emptyList(),
        val total: Int = 0,
        val loading: Boolean = true,
        val error: String? = null,
        val sort: Int = 0,
        val unplayed: Boolean = false,
    )

    val sorts = listOf("title" to "asc", "added" to "desc", "year" to "desc", "rating" to "desc")
    private val _state = MutableStateFlow(State(sort = if (favorite) 1 else 0))
    val state = _state.asStateFlow()
    private var loadingMore = false

    init { reload() }

    fun cycleSort() { _state.update { it.copy(sort = (it.sort + 1) % sorts.size) }; reload() }
    fun toggleUnplayed() { _state.update { it.copy(unplayed = !it.unplayed) }; reload() }

    fun reload() = load(reset = true)

    fun loadMore() {
        val s = _state.value
        if (s.loading || loadingMore || s.items.size >= s.total) return
        load(reset = false)
    }

    private fun load(reset: Boolean) {
        val s = _state.value
        if (reset) _state.update { it.copy(loading = true, error = null) } else loadingMore = true
        viewModelScope.launch {
            try {
                val (sort, order) = sorts[s.sort]
                val page = Skjold.graph.repo.items(
                    ItemsQuery(
                        types = types, genre = genre, favorite = favorite, sort = sort, order = order,
                        unplayed = s.unplayed, offset = if (reset) 0 else s.items.size,
                    ),
                )
                _state.update { it.copy(items = if (reset) page.items else it.items + page.items, total = page.total, loading = false) }
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                _state.update { it.copy(loading = false, error = e.userMessage()) }
            } finally {
                loadingMore = false
            }
        }
    }
}

/** Filmer / Serier / Favoritter: page title + sort / filter chips + poster grid. */
@Composable
fun TvLibraryPage(title: String, types: List<String>, navigator: TvNavigator, favorite: Boolean = false, genre: String? = null) {
    val key = "tv-library-${types.joinToString(",")}-${genre ?: ""}-$favorite"
    val vm: TvLibraryViewModel = viewModel(key = key) { TvLibraryViewModel(types, genre, favorite) }
    val state by vm.state.collectAsStateWithLifecycle()
    val sortLabels = listOf(
        stringResource(R.string.sort_title), stringResource(R.string.sort_added),
        stringResource(R.string.sort_year), stringResource(R.string.sort_rating),
    )
    Column(Modifier.fillMaxSize()) {
        TvPageHeader(title, trailing = {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TvChip(sortLabels[state.sort], onClick = { vm.cycleSort() }, icon = Icons.Rounded.SwapVert)
                TvChip(stringResource(R.string.filter_unwatched), onClick = { vm.toggleUnplayed() }, selected = state.unplayed, icon = Icons.Rounded.FilterList)
            }
        })
        TvItemGrid(state, onLoadMore = { vm.loadMore() }, onRetry = { vm.reload() }, navigator = navigator, emptyText = stringResource(if (favorite) R.string.favorites_empty else R.string.nothing_here))
    }
}

@Composable
internal fun TvItemGrid(
    state: TvLibraryViewModel.State,
    onLoadMore: () -> Unit,
    onRetry: () -> Unit,
    navigator: TvNavigator,
    emptyText: String,
    requestInitialFocus: Boolean = true,
) {
    val first = remember { FocusRequester() }
    when {
        state.loading && state.items.isEmpty() -> CenterText(stringResource(R.string.loading))
        state.error != null && state.items.isEmpty() -> TvError(state.error) { onRetry() }
        state.items.isEmpty() -> CenterText(emptyText)
        else -> {
            val firstAppearance = rememberFirstAppearance()
            if (requestInitialFocus) {
                LaunchedEffect(Unit) {
                    delay(60)
                    runCatching { first.requestFocus() }
                }
            }
            LazyVerticalGrid(
                columns = GridCells.Adaptive(140.dp),
                contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 12.dp, bottom = 48.dp),
                horizontalArrangement = Arrangement.spacedBy(22.dp),
                verticalArrangement = Arrangement.spacedBy(26.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                itemsIndexed(state.items) { index, item ->
                    if (index >= state.items.size - 18) LaunchedEffect(state.items.size) { onLoadMore() }
                    TvArtCard(
                        item,
                        onClick = { navigator.detail(item.id) },
                        modifier = Modifier.staggeredEntrance(index, firstAppearance),
                        width = null,
                        showTitle = true,
                        caption = item.subtitleLine(),
                        focusRequester = if (index == 0) first else null,
                    )
                }
            }
        }
    }
}
