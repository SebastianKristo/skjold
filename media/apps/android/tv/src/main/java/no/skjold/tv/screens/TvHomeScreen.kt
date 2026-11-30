package no.skjold.tv.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInVertically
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.FilterList
import androidx.compose.material.icons.rounded.SwapVert
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.Genre
import no.skjold.core.model.HomeResponse
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.repo.ItemsQuery
import no.skjold.core.ui.Async
import no.skjold.core.ui.AsyncViewModel
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvBackdrop
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvChip
import no.skjold.tv.ui.TvChipBar
import no.skjold.tv.ui.TvClock
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.TvImage
import no.skjold.tv.ui.TvLogoOrTitle
import no.skjold.tv.ui.TvRatingTag
import no.skjold.tv.ui.TvRowTitle
import no.skjold.tv.ui.Motion
import no.skjold.tv.ui.cardBorder
import no.skjold.tv.ui.cardGlow
import no.skjold.tv.ui.heroBackdrop
import no.skjold.tv.ui.heroLogo
import no.skjold.tv.ui.heroMeta
import no.skjold.tv.ui.heroTitle
import no.skjold.tv.ui.overviewText
import no.skjold.tv.ui.rememberFirstAppearance
import no.skjold.tv.ui.rememberedFocus
import no.skjold.tv.ui.staggeredEntrance

/** /api/home plus «Nylig utgitte episoder» (newest episodes among the recently added ones). */
private data class TvHomeData(val home: HomeResponse, val recentEpisodes: List<ItemSummary>)

private suspend fun loadTvHome(): TvHomeData = coroutineScope {
    val repo = Skjold.graph.repo
    val episodes = async {
        runCatching {
            repo.items(ItemsQuery(types = listOf(ItemType.EPISODE), sort = "added", order = "desc", limit = 40)).items
        }.getOrDefault(emptyList())
    }
    val home = repo.home()
    TvHomeData(home, episodes.await().sortedByDescending { it.premiereDate ?: "" }.take(20))
}

/**
 * Hjem: «Anbefalt / Bla gjennom / Kategorier» at the top, clock on the right. «Anbefalt» = full-bleed backdrop of the
 * focused title (crossfades as focus moves) with logo, one meta line and a three-line overview, and rows underneath.
 */
@Composable
fun TvHome(navigator: TvNavigator) {
    val vm: AsyncViewModel<TvHomeData> = viewModel(key = "tv-home") { AsyncViewModel { loadTvHome() } }
    val state by vm.state.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { vm.refreshIfOlderThan(5_000) }
    var mode by rememberSaveable { mutableIntStateOf(0) }
    var hero by remember { mutableStateOf<BaseItem?>(null) }
    val data = (state as? Async.Success)?.value
    val shownHero = hero ?: data?.home?.let { it.featured.firstOrNull() ?: it.continueWatching.firstOrNull() }

    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        if (mode == 0) TvBackdrop(shownHero?.let { heroBackdrop(it) })

        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(start = TvGutter, end = 48.dp, top = 22.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TvChipBar(
                    listOf(stringResource(R.string.home_recommended), stringResource(R.string.home_browse), stringResource(R.string.home_categories)),
                    selected = mode,
                    onSelect = { mode = it },
                )
                Spacer(Modifier.weight(1f))
                TvClock()
            }
            when (mode) {
                0 -> when (val s = state) {
                    is Async.Loading -> CenterText(stringResource(R.string.loading))
                    is Async.Failure -> TvError(s.message) { vm.reload() }
                    is Async.Success -> TvRecommended(s.value, shownHero, onHero = { hero = it }, navigator = navigator)
                }
                1 -> TvBrowse(navigator)
                else -> TvCategories(navigator)
            }
        }
    }
}

// ------------------------------------------------------------------ Anbefalt

private class HomeShelf(
    val key: String,
    val title: String,
    val items: List<BaseItem>,
    val style: TvCardStyle,
    /** Movies/episodes start playing (resuming) on OK; long press opens the detail page. */
    val play: Boolean = false,
)

@Composable
private fun TvRecommended(data: TvHomeData, hero: BaseItem?, onHero: (BaseItem) -> Unit, navigator: TvNavigator) {
    val home = data.home
    val shelves = listOf(
        HomeShelf("cw", stringResource(R.string.continue_watching), home.continueWatching, TvCardStyle.Poster, play = true),
        HomeShelf("nu", stringResource(R.string.next_up), home.nextUp, TvCardStyle.Thumb, play = true),
        HomeShelf("re", stringResource(R.string.recent_episodes), data.recentEpisodes, TvCardStyle.Thumb),
        HomeShelf("ft", stringResource(R.string.featured), home.featured, TvCardStyle.Poster),
        HomeShelf("rm", stringResource(R.string.recent_movies), home.recentMovies, TvCardStyle.Poster),
        HomeShelf("rs", stringResource(R.string.recent_shows), home.recentShows, TvCardStyle.Poster),
    ) + home.rows.mapIndexed { i, row -> HomeShelf("row-$i", row.title, row.items, TvCardStyle.Poster) }
    val visible = shelves.filter { it.items.isNotEmpty() }

    // Focus: back on the card that was focused before (detail/player and back), else the first card.
    var savedRow by rememberSaveable { mutableStateOf<String?>(null) }
    var savedIndex by rememberSaveable { mutableIntStateOf(0) }
    val restoreFocus = remember { FocusRequester() }
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        delay(80)
        val restored = savedRow != null && runCatching { restoreFocus.requestFocus() }.isSuccess
        if (!restored) runCatching { firstFocus.requestFocus() }
    }

    // Debounced: the hero follows focus without flickering while scrolling fast.
    var pending by remember { mutableStateOf<BaseItem?>(null) }
    LaunchedEffect(pending) {
        val p = pending ?: return@LaunchedEffect
        delay(160)
        onHero(p)
    }

    val firstAppearance = rememberFirstAppearance()
    Column(Modifier.fillMaxSize()) {
        TvHeroInfo(hero, Modifier.height(222.dp))
        if (visible.isEmpty()) CenterText(stringResource(R.string.nothing_here))
        else LazyColumn(Modifier.fillMaxWidth().weight(1f), contentPadding = PaddingValues(bottom = 40.dp)) {
            itemsIndexed(visible, key = { _, s -> s.key }) { rowIndex, shelf ->
                Column(Modifier.padding(top = 6.dp)) {
                    TvRowTitle(shelf.title)
                    LazyRow(
                        contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 10.dp, bottom = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        itemsIndexed(shelf.items) { i, item ->
                            val requester = when {
                                savedRow == shelf.key && savedIndex == i -> restoreFocus
                                rowIndex == 0 && i == 0 -> firstFocus
                                else -> null
                            }
                            TvArtCard(
                                item,
                                // Kortene kommer inn diagonalt (rad + plass) første gang Hjem vises.
                                modifier = Modifier.staggeredEntrance(rowIndex + i, firstAppearance),
                                style = shelf.style,
                                badge = if (shelf.style == TvCardStyle.Thumb) item.episodeNumber?.let { "E$it" } else null,
                                focusRequester = requester,
                                onFocus = {
                                    savedRow = shelf.key
                                    savedIndex = i
                                    pending = item
                                },
                                onClick = {
                                    if (shelf.play) navigator.open(item, playDirectly = true) else navigator.open(item)
                                },
                                onLongClick = { navigator.detail(if (item.type == ItemType.EPISODE) item.showId ?: item.id else item.id) },
                            )
                        }
                    }
                }
            }
        }
    }
}

/** Logo (or title), episode title, one meta line and three lines of overview, over the backdrop's dark side. */
@Composable
private fun TvHeroInfo(item: BaseItem?, modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(start = TvGutter, end = 48.dp, bottom = 6.dp), contentAlignment = Alignment.BottomStart) {
        AnimatedContent(
            targetState = item,
            // Teksten følger fokus: den gamle toner raskt ut, den nye toner inn og glir et lite stykke opp.
            transitionSpec = {
                (fadeIn(Motion.enter(delayMillis = 60)) + slideInVertically(Motion.enter(delayMillis = 60)) { it / 16 }) togetherWith
                    fadeOut(tween(Motion.MICRO, easing = Motion.EaseIn))
            },
            contentKey = { it?.id },
            label = "hero",
        ) { current ->
            if (current == null) {
                Spacer(Modifier.fillMaxWidth())
            } else {
                Column(Modifier.widthIn(max = 600.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    TvLogoOrTitle(heroLogo(current), heroTitle(current), height = 72.dp)
                    if (current.type == ItemType.EPISODE) {
                        Text(current.title, style = MaterialTheme.typography.titleLarge, color = TvColors.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(current.heroMeta(), style = MaterialTheme.typography.titleSmall, color = TvColors.label.copy(alpha = 0.9f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        current.officialRating?.takeIf { r -> r.isNotBlank() }?.let { r ->
                            Spacer(Modifier.width(10.dp))
                            TvRatingTag(r)
                        }
                    }
                    current.overviewText()?.let { o ->
                        Text(o, style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------ Bla gjennom

@Composable
private fun TvBrowse(navigator: TvNavigator) {
    val vm: TvLibraryViewModel = viewModel(key = "tv-browse") { TvLibraryViewModel(listOf(ItemType.MOVIE, ItemType.SHOW)) }
    val state by vm.state.collectAsStateWithLifecycle()
    val sortLabels = listOf(
        stringResource(R.string.sort_title), stringResource(R.string.sort_added),
        stringResource(R.string.sort_year), stringResource(R.string.sort_rating),
    )
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.padding(start = TvGutter, top = 8.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TvChip(sortLabels[state.sort], onClick = { vm.cycleSort() }, icon = Icons.Rounded.SwapVert)
            TvChip(stringResource(R.string.filter_unwatched), onClick = { vm.toggleUnplayed() }, selected = state.unplayed, icon = Icons.Rounded.FilterList)
        }
        TvItemGrid(state, onLoadMore = { vm.loadMore() }, onRetry = { vm.reload() }, navigator = navigator, emptyText = stringResource(R.string.nothing_here), requestInitialFocus = false)
    }
}

// ------------------------------------------------------------------ Kategorier

private suspend fun loadGenres(): List<Genre> = coroutineScope {
    val repo = Skjold.graph.repo
    val movies = async { repo.genres(ItemType.MOVIE) }
    val shows = async { repo.genres(ItemType.SHOW) }
    (movies.await() + shows.await())
        .groupBy { it.name }
        .map { (name, list) -> Genre(name, list.sumOf { it.count }, list.firstNotNullOfOrNull { it.backdropUrl }) }
        .sortedBy { it.name.lowercase() }
}

@Composable
private fun TvCategories(navigator: TvNavigator) {
    var genre by rememberSaveable { mutableStateOf<String?>(null) }
    BackHandler(enabled = genre != null) { genre = null }
    val selected = genre
    if (selected != null) {
        val vm: TvLibraryViewModel = viewModel(key = "tv-genre-$selected") { TvLibraryViewModel(listOf(ItemType.MOVIE, ItemType.SHOW), genre = selected) }
        val state by vm.state.collectAsStateWithLifecycle()
        Column(Modifier.fillMaxSize()) {
            Row(Modifier.padding(start = TvGutter, top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                TvChip(stringResource(R.string.home_categories), onClick = { genre = null }, icon = Icons.AutoMirrored.Rounded.ArrowBack)
                Spacer(Modifier.width(16.dp))
                Text(selected, style = MaterialTheme.typography.headlineMedium, color = TvColors.label)
            }
            TvItemGrid(state, onLoadMore = { vm.loadMore() }, onRetry = { vm.reload() }, navigator = navigator, emptyText = stringResource(R.string.nothing_here))
        }
        return
    }
    val vm: AsyncViewModel<List<Genre>> = viewModel(key = "tv-genres") { AsyncViewModel { loadGenres() } }
    val state by vm.state.collectAsStateWithLifecycle()
    when (val s = state) {
        is Async.Loading -> CenterText(stringResource(R.string.loading))
        is Async.Failure -> TvError(s.message) { vm.reload() }
        is Async.Success -> if (s.value.isEmpty()) {
            CenterText(stringResource(R.string.nothing_here))
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(230.dp),
                contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 12.dp, bottom = 48.dp),
                horizontalArrangement = Arrangement.spacedBy(20.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                itemsIndexed(s.value) { _, g -> TvGenreTile(g) { genre = g.name } }
            }
        }
    }
}

@Composable
private fun TvGenreTile(genre: Genre, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = Modifier
            .fillMaxWidth()
            .aspectRatio(16f / 9f)
            .rememberedFocus(),
        shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(14.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f),
        border = cardBorder(),
        glow = cardGlow(),
        colors = ClickableSurfaceDefaults.colors(containerColor = TvColors.placeholder, focusedContainerColor = TvColors.placeholder),
    ) {
        Box(Modifier.fillMaxSize()) {
            TvImage(Skjold.graph.urls.image(genre.backdropUrl, 640), genre.name, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.1f), 1f to Color.Black.copy(alpha = 0.8f))))
            Column(Modifier.align(Alignment.BottomStart).padding(14.dp)) {
                Text(genre.name, style = MaterialTheme.typography.titleLarge, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (genre.count > 0) {
                    Text(stringResource(R.string.genre_count, genre.count), style = MaterialTheme.typography.bodySmall, color = Color.White.copy(alpha = 0.75f))
                }
            }
        }
    }
}
