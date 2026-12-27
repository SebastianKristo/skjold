package no.skjold.tv.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemSummary
import no.skjold.core.repo.ItemsQuery
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.rememberFirstAppearance
import no.skjold.tv.ui.staggeredEntrance
import no.skjold.tv.ui.tvMono

/** Sider med alle titlene i et bibliotek: typer + valgfri sjanger / favoritter, sortering og «Usett». */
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
        val missingText: Boolean = false,
    val unplayed: Boolean = false,
    )

    /** Samme rekkefølge som Apple TV: Tittel, Nylig lagt til, Vurdering, Utgivelsesår. */
    val sorts = listOf("title" to "asc", "added" to "desc", "rating" to "desc", "year" to "desc")
    private val _state = MutableStateFlow(State(sort = if (favorite) 1 else 0))
    val state = _state.asStateFlow()
    private var loadingMore = false

    init { reload() }

    fun setSort(index: Int) {
        if (index == _state.value.sort) return
        _state.update { it.copy(sort = index) }
        reload()
    }

    fun toggleMissing() { _state.update { it.copy(missingText = !it.missingText) }; reload() }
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
                        missingText = s.missingText, unplayed = s.unplayed, limit = 70, offset = if (reset) 0 else s.items.size,
                    ),
                )
                _state.update { st ->
                    val merged = if (reset) page.items else st.items + page.items.filter { n -> st.items.none { it.id == n.id } }
                    st.copy(items = merged, total = page.total, loading = false)
                }
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                _state.update { it.copy(loading = false, error = e.userMessage()) }
            } finally {
                loadingMore = false
            }
        }
    }
}

/**
 * Plakatrutenett som på Apple TV (TVBrowseGrid): faste kolonner på 110 dp (220 pt) med 22 dp mellom, tittel og år
 * under hver plakat, og «N titler» nederst. [header] ligger øverst og ruller med.
 */
@Composable
internal fun TvItemGrid(
    state: TvLibraryViewModel.State,
    onLoadMore: () -> Unit,
    onRetry: () -> Unit,
    navigator: TvNavigator,
    emptyTitle: String,
    emptyText: String,
    requestInitialFocus: Boolean = true,
    header: (@Composable () -> Unit)? = null,
) {
    val first = remember { FocusRequester() }
    val firstAppearance = rememberFirstAppearance()
    if (requestInitialFocus && state.items.isNotEmpty()) {
        LaunchedEffect(Unit) {
            delay(60)
            runCatching { first.requestFocus() }
        }
    }
    LazyVerticalGrid(
        columns = GridCells.FixedSize(TvChrome.posterWidth),
        contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, bottom = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(22.dp),
        verticalArrangement = Arrangement.spacedBy(25.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        if (header != null) item(span = { GridItemSpan(maxLineSpan) }, key = "header") { header() }
        when {
            state.loading && state.items.isEmpty() -> item(span = { GridItemSpan(maxLineSpan) }) { CenterText("Laster …") }
            state.error != null && state.items.isEmpty() -> item(span = { GridItemSpan(maxLineSpan) }) { TvError(state.error) { onRetry() } }
            state.items.isEmpty() -> item(span = { GridItemSpan(maxLineSpan) }) { TvEmptyState(emptyTitle, emptyText) }
            else -> {
                itemsIndexed(state.items, key = { _, it -> it.id }) { index, item ->
                    if (index >= state.items.size - 18) LaunchedEffect(state.items.size) { onLoadMore() }
                    TvArtCard(
                        item,
                        onClick = { navigator.detail(item.id) },
                        modifier = Modifier.staggeredEntrance(index, firstAppearance),
                        width = null,
                        focusRequester = if (index == 0) first else null,
                    )
                }
                if (state.total > 0) {
                    item(span = { GridItemSpan(maxLineSpan) }, key = "count") {
                        Text(
                            if (state.total == 1) "1 tittel" else "${state.total} titler",
                            style = tvMono(10.sp, medium = false),
                            color = Color.White.copy(alpha = 0.5f),
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                        )
                    }
                }
            }
        }
    }
}
