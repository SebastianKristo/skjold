package no.skjold.app.screens.home

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.VideoLibrary
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.nav.Routes
import no.skjold.app.ui.components.BrandWordmark
import no.skjold.app.ui.components.EmptyState
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.ItemActionsSheet
import no.skjold.app.ui.components.LoadingBox
import no.skjold.app.ui.components.PadMetrics
import no.skjold.app.ui.components.PhoneHeader
import no.skjold.app.ui.components.PhoneMetrics
import no.skjold.app.ui.components.PosterRow
import no.skjold.app.ui.components.bottomChromePadding
import no.skjold.app.ui.components.skjoldCanvas
import no.skjold.app.ui.rememberAsync
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.model.HomeResponse
import no.skjold.core.model.ItemSummary
import no.skjold.core.ui.Async

/**
 * Hjem som på iPhone og iPad (iOS: PhoneHomeView): Skjold-logoen og knappene øverst (telefon; på nettbrett står de i
 * raden med fanekapselen), så «Fortsett å se», «Nylig utgitte episoder», «Nylig utgitte filmer», «Nylig lagt til i
 * Serier ›» og «Nylig lagt til i Filmer ›» med servernavnet under, og resten av radene – alle med de samme plakatkortene.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(navigator: Navigator) {
    // Kald start: Hjem slik det var sist (lagret på disk per server og bruker) vises straks, det ferske kommer etter.
    val vm = rememberAsync("home", cached = { Skjold.graph.repo.cachedHome() }) { Skjold.graph.repo.home() }
    val state by vm.state.collectAsStateWithLifecycle()
    // Seriene som i iOS-appen: de nyeste episodene samlet per sesong («S2 • E8» / «Sesong 3»)
    val recentVm = rememberAsync("home-recent-shows") { runCatching { RecentlyAdded.shows() }.getOrDefault(emptyList()) }
    val recentState by recentVm.state.collectAsStateWithLifecycle()
    // Tilbake fra spilleren (eller etter en endring): «Fortsett å se» oppdateres i stillhet. Ellers bare når Hjem er
    // eldre enn ett minutt, så du ikke venter på /api/home hver gang du går tilbake hit.
    LaunchedEffect(Unit) { vm.refreshIfStale(60_000, Skjold.graph.repo.lastChangeAt) }
    // Nytt i biblioteket (GET /api/libraries/changes hvert 30. sekund mens appen er i forgrunnen, for alle brukere):
    // Hjem lastes på nytt i stillhet, det som vises står til de nye dataene er hentet. Første svar er utgangspunktet.
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    var seenLibraryVersion by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(libraryVersion) {
        val v = libraryVersion ?: return@LaunchedEffect
        if (seenLibraryVersion != null && seenLibraryVersion != v) {
            vm.reload(silent = true)
            recentVm.reload(silent = true)
        }
        seenLibraryVersion = v
    }

    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val recent = (recentState as? Async.Success)?.value.orEmpty()

    PullToRefreshBox(
        isRefreshing = refreshing,
        onRefresh = {
            scope.launch {
                refreshing = true
                vm.reload(silent = true)
                recentVm.reload(silent = true)
                delay(900)
                refreshing = false
            }
        },
        modifier = Modifier.fillMaxSize().skjoldCanvas(),
    ) {
        when (val s = state) {
            is Async.Loading -> Column(Modifier.fillMaxSize()) {
                HomeHeader(navigator)
                LoadingBox(Modifier.fillMaxWidth().height(320.dp))
            }
            is Async.Failure -> Column(Modifier.fillMaxSize()) {
                HomeHeader(navigator)
                ErrorBox(
                    message = s.message,
                    offline = s.offline,
                    onRetry = { vm.reload() },
                    secondaryAction = stringResource(R.string.go_to_downloads) to { navigator.downloads() },
                )
            }
            is Async.Success -> HomeContent(s.value, recent, navigator, onChanged = { vm.reload(silent = true) })
        }
    }
}

/** Telefon: Skjold-logoen til venstre og knappene til høyre. Nettbrett: ingenting (raden med fanekapselen har dem). */
@Composable
private fun HomeHeader(navigator: Navigator, modifier: Modifier = Modifier) {
    if (Skj.tablet) return
    PhoneHeader(navigator, modifier, showFavorites = false) { BrandWordmark(22.dp) }
}

@Composable
private fun HomeContent(home: HomeResponse, recentShows: List<RecentEntry>, navigator: Navigator, onChanged: () -> Unit) {
    val tablet = Skj.tablet
    val server = Skjold.graph.session.state.collectAsStateWithLifecycle().value.let { it.info?.name ?: it.serverName }
    val resume = remember(home) { (home.continueWatching + home.nextUp).distinctBy { it.id } }
    val empty = resume.isEmpty() && home.recentMovies.isEmpty() && home.recentShows.isEmpty() &&
        home.rows.all { it.items.isEmpty() } && home.recentlyReleasedEpisodes.isEmpty() && home.recentlyReleasedMovies.isEmpty()
    // iPhone: 34 mellom radene og 24 fra toppraden til den første. iPad: 37 mellom radene, 12 ekstra øverst.
    val section = if (tablet) PadMetrics.section else PhoneMetrics.section
    val open: (ItemSummary) -> Unit = { navigator.detail(it.id) }
    // Langt trykk på «Fortsett å se»: handlingsarket (som menyen på iPhone), med «Fjern fra Fortsett å se»
    var menu by remember { mutableStateOf<ItemSummary?>(null) }
    val menuScope = rememberCoroutineScope()

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = bottomChromePadding())) {
        // Den første raden står 24 under toppraden (iPhone) / 12 under fanekapselen (iPad), resten med section mellom.
        var first = true
        fun rowTop(): Modifier {
            val top = if (first) (if (tablet) 12.dp else 24.dp) else section
            first = false
            return Modifier.padding(top = top)
        }
        if (!tablet) item("header") { HomeHeader(navigator) }
        if (resume.isNotEmpty()) {
            val top = rowTop()
            item("continue") {
                PosterRow(
                    "Fortsett å se", resume, onClick = open, modifier = top,
                    onLongClick = { menu = it },
                    onOpenItem = { navigator.detail(it) },
                )
            }
        }
        // «Nylig utgitte episoder» og «… filmer» rett etter «Fortsett å se», med de samme plakatkortene
        if (home.recentlyReleasedEpisodes.isNotEmpty()) {
            val top = rowTop()
            item("releasedEpisodes") {
                PosterRow(
                    stringResource(R.string.recently_released_episodes), home.recentlyReleasedEpisodes, onClick = open,
                    modifier = top, onOpenItem = { navigator.detail(it) },
                )
            }
        }
        if (home.recentlyReleasedMovies.isNotEmpty()) {
            val top = rowTop()
            item("releasedMovies") {
                PosterRow(stringResource(R.string.recently_released_movies), home.recentlyReleasedMovies, onClick = open, modifier = top)
            }
        }
        if (recentShows.isNotEmpty()) {
            val top = rowTop()
            item("recentShows") {
                val entries = recentShows.take(24)
                val lines = remember(entries) { entries.associate { it.item.id to it.line1 } }
                PosterRow(
                    "Nylig lagt til i Serier", entries.map { it.item }, onClick = open, modifier = top,
                    subtitle = server, onHeaderClick = { navigator.tab(Routes.SHOWS) },
                    cardSubtitle = { lines[it.id] },
                    onOpenItem = { navigator.detail(it) },
                )
            }
        } else if (home.recentShows.isNotEmpty()) {
            val top = rowTop()
            item("recentShows") {
                PosterRow(
                    "Nylig lagt til i Serier", home.recentShows, onClick = open, modifier = top,
                    subtitle = server, onHeaderClick = { navigator.tab(Routes.SHOWS) },
                )
            }
        }
        if (home.recentMovies.isNotEmpty()) {
            val top = rowTop()
            item("recentMovies") {
                PosterRow(
                    "Nylig lagt til i Filmer", home.recentMovies, onClick = open, modifier = top,
                    subtitle = server, onHeaderClick = { navigator.tab(Routes.MOVIES) },
                )
            }
        }
        home.rows.forEachIndexed { index, row ->
            if (row.items.isNotEmpty()) {
                val top = rowTop()
                item("row-$index") {
                    PosterRow(row.title, row.items, onClick = open, modifier = top, onOpenItem = { navigator.detail(it) })
                }
            }
        }
        if (empty) {
            item("empty") {
                EmptyState(
                    "Ingenting her ennå",
                    "Legg til et bibliotek på serveren, så dukker filmer og serier opp her.",
                    Icons.Outlined.VideoLibrary,
                    Modifier.padding(top = 60.dp),
                )
            }
        }
    }
    menu?.let { item ->
        ItemActionsSheet(item, navigator, menuScope, onDismiss = { menu = null }, rowKey = "continue", onChanged = onChanged)
    }
}
