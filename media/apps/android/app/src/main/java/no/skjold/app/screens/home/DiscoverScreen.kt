package no.skjold.app.screens.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.EmptyState
import no.skjold.app.ui.components.FloatingSegmentBar
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.LocalBottomChrome
import no.skjold.app.ui.components.PhoneHeader
import no.skjold.app.ui.components.PhoneTitle
import no.skjold.app.ui.components.SiloPosterCard
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.rememberFirstAppearance
import no.skjold.app.ui.staggeredEntrance
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.repo.ItemsQuery

/** Visningene under bokmerket (iOS: DiscoverView.Mode). */
enum class DiscoverMode(val title: String) {
    FAVORITES("Favoritter"),
    UNWATCHED("Usett"),
}

/** Valgt visning, så bokmerket oppe til høyre kan åpne «Favoritter» direkte. */
object DiscoverModeStore {
    private val _mode = MutableStateFlow(DiscoverMode.FAVORITES)
    val mode: StateFlow<DiscoverMode> = _mode.asStateFlow()
    fun set(mode: DiscoverMode) { _mode.value = mode }
}

private data class DiscoverContent(val grid: List<ItemSummary>)

@Composable
fun DiscoverScreen(navigator: Navigator) {
    val mode by DiscoverModeStore.mode.collectAsStateWithLifecycle()
    var content by remember { mutableStateOf<DiscoverContent?>(null) }
    var loading by remember { mutableStateOf(true) }
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)

    LaunchedEffect(mode, libraryVersion) {
        loading = true
        content = runCatching { load(mode) }.getOrNull()
        loading = false
    }

    val tablet = Skj.tablet
    val firstAppearance = rememberFirstAppearance()
    Box(Modifier.fillMaxSize().skjoldCanvas()) {
        LazyColumn(
            contentPadding = PaddingValues(bottom = bottomChromePadding(extra = 24.dp + 60.dp)),
            modifier = Modifier.fillMaxSize(),
        ) {
            item("header") {
                val title = mode.title
                if (tablet) {
                    PhoneTitle(title, Modifier.padding(horizontal = Skj.gutter).padding(top = 14.dp))
                } else {
                    PhoneHeader(navigator) { PhoneTitle(title) }
                }
            }
            val c = content
            if (c != null && !loading) {
                if (c.grid.isEmpty()) {
                    item("empty") {
                        if (mode == DiscoverMode.FAVORITES) {
                            EmptyState("Ingen favoritter", "Trykk på hjertet på en film eller serie for å legge den her.", Icons.Outlined.FavoriteBorder,
                                Modifier.padding(top = 40.dp))
                        } else {
                            EmptyState("Alt er sett", "Du har sett alt i biblioteket.", Icons.Outlined.CheckCircle, Modifier.padding(top = 40.dp))
                        }
                    }
                } else {
                    // Tre kolonner, 12 mellom og 22 mellom radene (iOS: LazyVGrid med tre fleksible kolonner)
                    val chunks = c.grid.chunked(3)
                    itemsIndexed(chunks, key = { i, _ -> "grid-$i" }) { rowIndex, chunk ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .padding(horizontal = Skj.gutter)
                                .padding(top = if (rowIndex == 0) 30.dp else 22.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            for (col in 0 until 3) {
                                val item = chunk.getOrNull(col)
                                Box(Modifier.weight(1f)) {
                                    if (item != null) {
                                        SiloPosterCard(
                                            item,
                                            onClick = { navigator.detail(item.id) },
                                            width = null,
                                            modifier = Modifier.staggeredEntrance(rowIndex * 3 + col, firstAppearance),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            if (loading) {
                item("loading") {
                    LoadingBox(Modifier.fillMaxWidth().height(300.dp))
                }
            }
        }
        FloatingSegmentBar(
            options = DiscoverMode.entries.toList(),
            selected = mode,
            onSelect = { DiscoverModeStore.set(it) },
            title = { it.title },
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = LocalBottomChrome.current),
        ) {
            Icon(Icons.Outlined.Layers, contentDescription = null, tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(22.dp))
        }
    }
}

private suspend fun load(mode: DiscoverMode): DiscoverContent {
    val query = ItemsQuery(
        types = listOf(ItemType.MOVIE, ItemType.SHOW),
        limit = 120,
        sort = if (mode == DiscoverMode.FAVORITES) "title" else "random",
        order = "asc",
        favorite = mode == DiscoverMode.FAVORITES,
        unplayed = mode == DiscoverMode.UNWATCHED,
    )
    return DiscoverContent(runCatching { Skjold.graph.repo.items(query).items }.getOrDefault(emptyList()))
}
