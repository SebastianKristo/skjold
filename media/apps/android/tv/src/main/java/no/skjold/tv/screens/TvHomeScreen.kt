package no.skjold.tv.screens

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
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
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.Genre
import no.skjold.core.model.HomeResponse
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.repo.ItemsQuery
import no.skjold.core.ui.Async
import no.skjold.core.ui.AsyncViewModel
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.Motion
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvBackdrop
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvEpisodeMetaLine
import no.skjold.tv.ui.TvGlassChip
import no.skjold.tv.ui.TvImage
import no.skjold.tv.ui.TvLogoOrTitle
import no.skjold.tv.ui.TvMetaLine
import no.skjold.tv.ui.TvPillButton
import no.skjold.tv.ui.TvPillGroup
import no.skjold.tv.ui.TvQualityPills
import no.skjold.tv.ui.TvShelfTitle
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.cardGlow
import no.skjold.tv.ui.heroBackdrop
import no.skjold.tv.ui.heroLogo
import no.skjold.tv.ui.heroTitle
import no.skjold.tv.ui.overviewText
import no.skjold.tv.ui.premiereText
import no.skjold.tv.ui.rememberFirstAppearance
import no.skjold.tv.ui.rememberedFocus
import no.skjold.tv.ui.staggeredEntrance
import no.skjold.tv.ui.tvMono
import no.skjold.tv.ui.tvSora
import no.skjold.tv.ui.tvUniqueKeys
import no.skjold.core.util.episodeName

// Hjem og bibliotekene (Filmer / Serier) som på Apple TV (TVHome.swift): «Anbefalt / Bla gjennom / Kategorier» i en
// glasskapsel øverst (bibliotekets navn foran på Filmer / Serier). «Anbefalt» har helskjerms bakgrunn av kortet i fokus
// med tittelkunst, én metalinje, omtale (3 linjer), medvirkende og kvalitetspiller til venstre; under kommer radene.
// Når fokus går ned forbi første rad, glir radene opp over omtalen og bakgrunnen dempes.

/** Filmer eller Serier (null = Hjem, begge deler). */
enum class TvLibraryKind(val itemType: String, val title: String) {
    Movies(ItemType.MOVIE, "Filmer"),
    Shows(ItemType.SHOW, "Serier"),
}

/** Én rad med kort (TVRowModel). [play] = filmer og episoder spilles av (fortsetter) ved trykk. */
class TvRowModel(
    val id: String,
    val title: String,
    val items: List<BaseItem>,
    val style: TvCardStyle = TvCardStyle.Poster,
    val play: Boolean = false,
)

private val modeTitles = listOf("Anbefalt", "Bla gjennom", "Kategorier")

/** Hjem (`kind == null`) eller ett bibliotek. */
@Composable
fun TvBrowse(kind: TvLibraryKind?, navigator: TvNavigator) {
    var mode by rememberSaveable(kind) { mutableIntStateOf(0) }
    // Valget i kapselen bygger siden på nytt; fokus blir stående på brikken som ble valgt.
    var fromBar by remember { mutableStateOf(false) }
    val barFocus = remember { FocusRequester() }
    val onMode: (Int) -> Unit = {
        fromBar = true
        mode = it
    }
    LaunchedEffect(mode) {
        if (!fromBar) return@LaunchedEffect
        repeat(6) {
            delay(50)
            if (runCatching { barFocus.requestFocus() }.isSuccess) return@LaunchedEffect
        }
    }
    CompositionLocalProvider(LocalModeBarFocus provides barFocus) {
        Box(Modifier.fillMaxSize().background(TvColors.background)) {
            when (mode) {
                0 -> TvRecommended(kind, mode, onMode, navigator, autoFocus = !fromBar)
                1 -> TvBrowseGrid(kind, mode, onMode, navigator)
                else -> TvCategories(kind, mode, onMode, navigator)
            }
        }
    }
}

/** Brikken som er valgt i «Anbefalt / Bla gjennom / Kategorier» (fokus etter et bytte). */
private val LocalModeBarFocus = staticCompositionLocalOf<FocusRequester?> { null }

/** «Anbefalt / Bla gjennom / Kategorier» i en glasskapsel; bibliotekets navn foran den på Filmer / Serier. */
@Composable
private fun TvModeBar(kind: TvLibraryKind?, mode: Int, onMode: (Int) -> Unit, modifier: Modifier = Modifier, inset: Boolean = true) {
    Row(
        modifier
            .fillMaxWidth()
            .padding(start = if (inset) TvChrome.rail else 0.dp, end = if (inset) TvChrome.trailing else 0.dp, top = 30.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (kind != null) Text(kind.title, style = tvSora(20.sp), color = Color.White)
        val barFocus = LocalModeBarFocus.current
        TvPillGroup {
            modeTitles.forEachIndexed { i, title ->
                TvPillButton(
                    title,
                    selected = i == mode,
                    onClick = { onMode(i) },
                    modifier = if (i == mode && barFocus != null) Modifier.focusRequester(barFocus) else Modifier,
                )
            }
        }
    }
}

// ------------------------------------------------------------------ Anbefalt

private class TvRecommendedData(val rows: List<TvRowModel>, val featured: Map<String, ItemDetail>)

private fun dedupe(items: List<ItemSummary>): List<ItemSummary> {
    val seen = HashSet<String>()
    return items.filter { seen.add(it.id) }
}

/**
 * «Nylig utgitte episoder» og «Nylig utgitte filmer» fra `/api/home` (utgitt de siste 60 dagene, nyeste først, sette
 * med ✓). Som Plex og Apple TV: serieplakaten med serienavnet og «S1:E3» under; trykk åpner episoden.
 */
private fun releasedRows(home: HomeResponse, kind: TvLibraryKind? = null): List<TvRowModel> = buildList {
    if (kind != TvLibraryKind.Movies && home.recentlyReleasedEpisodes.isNotEmpty()) {
        add(TvRowModel("released", "Nylig utgitte episoder", home.recentlyReleasedEpisodes))
    }
    if (kind != TvLibraryKind.Shows && home.recentlyReleasedMovies.isNotEmpty()) {
        add(TvRowModel("releasedMovies", "Nylig utgitte filmer", home.recentlyReleasedMovies))
    }
}

private suspend fun popular(home: HomeResponse, limit: Int = 20): List<ItemSummary> {
    home.popular.takeIf { it.isNotEmpty() }?.let { return it.take(limit) }
    home.rows.firstOrNull { it.reason == "popular" }?.items?.takeIf { it.isNotEmpty() }?.let { return it.take(limit) }
    return runCatching {
        Skjold.graph.repo.items(ItemsQuery(types = listOf(ItemType.MOVIE, ItemType.SHOW), sort = "rating", order = "desc", limit = limit)).items
    }.getOrDefault(emptyList())
}

private suspend fun loadRecommended(kind: TvLibraryKind?): TvRecommendedData = coroutineScope {
    val repo = Skjold.graph.repo
    val home = repo.home()
    val featured = home.featured.associateBy { it.id }
    val rows = mutableListOf<TvRowModel>()
    if (kind == null) {
        val popularItems = async { popular(home) }
        val resume = dedupe(home.continueWatching + home.nextUp)
        if (resume.isNotEmpty()) rows += TvRowModel("resume", "Fortsett å se", resume, play = true)
        rows += releasedRows(home)
        popularItems.await().takeIf { it.isNotEmpty() }?.let { rows += TvRowModel("popular", "Populært på serveren", it) }
        if (home.recentMovies.isNotEmpty()) rows += TvRowModel("recentMovies", "Nylig lagt til i Filmer", home.recentMovies)
        if (home.recentShows.isNotEmpty()) rows += TvRowModel("recentShows", "Nylig lagt til i Serier", home.recentShows)
        home.rows.forEachIndexed { i, row ->
            if (row.items.isNotEmpty() && row.reason != "popular") rows += TvRowModel("row$i", row.title, row.items)
        }
        if (rows.isEmpty() && home.featured.isNotEmpty()) rows += TvRowModel("featured", "Utvalgt", home.featured)
    } else {
        val type = kind.itemType
        val base = ItemsQuery(types = listOf(type), limit = 24)
        val rated = async { runCatching { repo.items(base.copy(sort = "rating", order = "desc")).items }.getOrDefault(emptyList()) }
        val unwatched = async { runCatching { repo.items(base.copy(sort = "random", unplayed = true)).items }.getOrDefault(emptyList()) }
        val favorites = async { runCatching { repo.items(base.copy(favorite = true, sort = "added", order = "desc")).items }.getOrDefault(emptyList()) }
        val resumeType = if (kind == TvLibraryKind.Movies) ItemType.MOVIE else ItemType.EPISODE
        val resume = dedupe(home.continueWatching + home.nextUp).filter { it.type == resumeType }
        if (resume.isNotEmpty()) rows += TvRowModel("resume", "Fortsett å se", resume, play = true)
        rows += releasedRows(home, kind)
        val recent = if (kind == TvLibraryKind.Movies) home.recentMovies else home.recentShows
        if (recent.isNotEmpty()) rows += TvRowModel("recent", "Nylig lagt til", recent)
        rated.await().takeIf { it.isNotEmpty() }?.let { rows += TvRowModel("rated", "Høyest vurdert", it) }
        unwatched.await().takeIf { it.isNotEmpty() }?.let { rows += TvRowModel("unwatched", "Ikke sett ennå", it) }
        home.rows.forEachIndexed { i, row ->
            val own = row.items.filter { it.type == type }
            if (own.size >= 3) rows += TvRowModel("row$i", row.title, own)
        }
        favorites.await().takeIf { it.isNotEmpty() }?.let { rows += TvRowModel("favorites", "Favoritter", it) }
    }
    TvRecommendedData(rows, featured)
}

/** Nøkkelen detaljene hentes med: episoder bruker serien (logo, medvirkende). */
private fun detailKey(item: BaseItem): String =
    if (item.type == ItemType.EPISODE) item.showId ?: item.id else item.id

@Composable
private fun TvRecommended(kind: TvLibraryKind?, mode: Int, onMode: (Int) -> Unit, navigator: TvNavigator, autoFocus: Boolean = true) {
    val vm: AsyncViewModel<TvRecommendedData> = viewModel(key = "tv-recommended-${kind?.name ?: "home"}") { AsyncViewModel { loadRecommended(kind) } }
    val state by vm.state.collectAsStateWithLifecycle()
    // Tilbake fra spilleren eller etter en endring: hent på nytt i stillhet; ellers bare når radene er over ett minutt gamle.
    LaunchedEffect(Unit) { vm.refreshIfStale(60_000, Skjold.graph.repo.lastChangeAt) }
    // Nytt i biblioteket (GET /api/libraries/changes hvert 30. sekund mens appen er i forgrunnen, for alle brukere):
    // Radene lastes på nytt i stillhet, det som vises står til de nye dataene er hentet. Første svar er utgangspunktet.
    val libraryVersion by remember { Skjold.graph.repo.libraryVersions() }.collectAsStateWithLifecycle(initialValue = null)
    var seenLibraryVersion by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(libraryVersion) {
        val v = libraryVersion ?: return@LaunchedEffect
        if (seenLibraryVersion != null && seenLibraryVersion != v) vm.reload(silent = true)
        seenLibraryVersion = v
    }
    val data = (state as? Async.Success)?.value
    var hero by remember { mutableStateOf<BaseItem?>(null) }
    var focusedRow by rememberSaveable { mutableIntStateOf(0) }
    val details = remember { mutableStateMapOf<String, ItemDetail>() }
    LaunchedEffect(data) { data?.featured?.let { details.putAll(it) } }
    val shownHero = hero ?: data?.rows?.firstOrNull()?.items?.firstOrNull()
    val heroDetail = shownHero?.let { details[detailKey(it)] }
    // Detaljene (logo, medvirkende, kvalitet) hentes når fokus har roet seg.
    LaunchedEffect(shownHero?.id) {
        val item = shownHero ?: return@LaunchedEffect
        val key = detailKey(item)
        if (details.containsKey(key)) return@LaunchedEffect
        delay(350)
        runCatching { Skjold.graph.repo.item(key) }.getOrNull()?.let { details[key] = it }
    }
    val collapsed = focusedRow > 0
    val backdrop = shownHero?.let { heroDetail?.takeIf { d -> d.id == it.id }?.let { d -> heroBackdrop(d) } ?: heroBackdrop(it) }

    Box(Modifier.fillMaxSize()) {
        TvBackdrop(backdrop, dim = if (collapsed) 0.55f else 0f)
        Column(Modifier.fillMaxSize()) {
            TvModeBar(kind, mode, onMode)
            when (val s = state) {
                is Async.Loading -> CenterText("Laster …")
                is Async.Failure -> TvError(s.message) { vm.reload() }
                is Async.Success -> if (s.value.rows.isEmpty()) {
                    TvEmptyState(
                        if (kind == null) "Biblioteket er tomt" else "Ingenting her ennå",
                        "Legg til et bibliotek i serverens administrasjon, så dukker filmer og serier opp her.",
                    )
                } else {
                    AnimatedVisibility(
                        !collapsed,
                        enter = fadeIn(Motion.enter()) + expandVertically(Motion.enter()),
                        exit = fadeOut(Motion.exit()) + shrinkVertically(Motion.exit()),
                    ) {
                        TvHeroInfo(shownHero, heroDetail, Modifier.fillMaxWidth().height(235.dp))
                    }
                    TvShelfColumn(
                        s.value.rows,
                        navigator,
                        Modifier.fillMaxWidth().weight(1f),
                        autoFocus = autoFocus,
                        onFocusItem = { rowIndex, item ->
                            if (rowIndex != focusedRow) focusedRow = rowIndex
                            hero = item
                        },
                    )
                }
            }
        }
    }
}

/**
 * Radene under hverandre (TVShelfRow). Fokus kommer tilbake til kortet som hadde det sist (etter detaljsiden eller
 * spilleren), ellers det første kortet.
 */
@Composable
fun TvShelfColumn(
    rows: List<TvRowModel>,
    navigator: TvNavigator,
    modifier: Modifier = Modifier,
    contentPadding: PaddingValues = PaddingValues(top = 7.dp, bottom = 45.dp),
    header: (@Composable () -> Unit)? = null,
    autoFocus: Boolean = true,
    onFocusItem: (Int, BaseItem) -> Unit = { _, _ -> },
) {
    var savedRow by rememberSaveable { mutableStateOf<String?>(null) }
    var savedIndex by rememberSaveable { mutableIntStateOf(0) }
    val restoreFocus = remember { FocusRequester() }
    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        if (!autoFocus) return@LaunchedEffect
        delay(80)
        val restored = savedRow != null && runCatching { restoreFocus.requestFocus() }.isSuccess
        if (!restored) runCatching { firstFocus.requestFocus() }
    }
    // Teksten over følger fokus uten å blafre når man blar fort.
    var pending by remember { mutableStateOf<Pair<Int, BaseItem>?>(null) }
    LaunchedEffect(pending) {
        val p = pending ?: return@LaunchedEffect
        delay(160)
        onFocusItem(p.first, p.second)
    }
    val firstAppearance = rememberFirstAppearance()
    LazyColumn(modifier, contentPadding = contentPadding, verticalArrangement = Arrangement.spacedBy(TvChrome.rowSpacing)) {
        if (header != null) item("header") { header() }
        itemsIndexed(rows, key = { _, r -> r.id }) { rowIndex, row ->
            Column {
                TvShelfTitle(row.title)
                LazyRow(
                    contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 13.dp, bottom = 13.dp),
                    horizontalArrangement = Arrangement.spacedBy(TvChrome.cardSpacing),
                ) {
                    val keys = tvUniqueKeys(row.items.map { it.id })
                    itemsIndexed(row.items, key = { i, _ -> keys[i] }) { i, item ->
                        val requester = when {
                            savedRow == row.id && savedIndex == i -> restoreFocus
                            rowIndex == 0 && i == 0 -> firstFocus
                            else -> null
                        }
                        TvArtCard(
                            item,
                            // Kortene kommer inn diagonalt (rad + plass) første gang siden vises.
                            modifier = Modifier.staggeredEntrance(rowIndex + i, firstAppearance),
                            style = row.style,
                            focusRequester = requester,
                            onFocus = {
                                savedRow = row.id
                                savedIndex = i
                                pending = rowIndex to item
                            },
                            onClick = { navigator.open(item, playDirectly = row.play) },
                            onLongClick = { navigator.detail(if (item.type == ItemType.EPISODE) item.showId ?: item.id else item.id) },
                        )
                    }
                }
            }
        }
    }
}

/** Kvalitetspillene for helten: «4K», «HDR», «TRUEHD 5.1» (TVFormat.qualityPills). */
fun qualityPills(detail: ItemDetail?): List<String> {
    val source = detail?.mediaSources?.firstOrNull() ?: return emptyList()
    val pills = mutableListOf<String>()
    source.video?.let { v ->
        if (v.width >= 3200 || v.height >= 2000) pills += "4K" else if (v.height >= 1000) pills += "HD"
        if (v.hdr != "SDR") pills += if (v.hdr == "DV") "Dolby Vision" else "HDR"
    }
    source.audioTracks.maxByOrNull { it.channels }?.let { pills += "${codecName(it.codec)} ${channelText(it.channels)}" }
    return pills
}

/** Kodeknavn som Apple TV viser dem. */
fun codecName(codec: String): String = when (codec.lowercase()) {
    "truehd" -> "TrueHD"
    "eac3" -> "E-AC-3"
    "ac3" -> "AC-3"
    "dts", "dca" -> "DTS"
    "aac" -> "AAC"
    "flac" -> "FLAC"
    "opus" -> "Opus"
    "mp3" -> "MP3"
    else -> codec.uppercase()
}

fun channelText(channels: Int): String = when (channels) {
    1 -> "Mono"
    2 -> "Stereo"
    6 -> "5.1"
    8 -> "7.1"
    else -> "$channels kanaler"
}

/** Logo, episodetittel, én metalinje, omtale (3 linjer), «Medvirkende: …» og kvalitetspiller (TVHeroInfo). */
@Composable
private fun TvHeroInfo(item: BaseItem?, detail: ItemDetail?, modifier: Modifier = Modifier) {
    Box(modifier.padding(start = TvChrome.rail, end = TvChrome.trailing, bottom = 4.dp), contentAlignment = Alignment.BottomStart) {
        AnimatedContent(
            targetState = item,
            transitionSpec = { fadeIn(tween(350, easing = Motion.EaseOut)) togetherWith fadeOut(tween(Motion.MICRO, easing = Motion.EaseIn)) },
            contentKey = { it?.id },
            label = "hero",
        ) { current ->
            if (current == null) {
                Spacer(Modifier.fillMaxWidth())
            } else {
                val own = detail?.takeIf { it.id == current.id }
                Column(Modifier.widthIn(max = 560.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    TvLogoOrTitle(
                        detail?.logoUrl?.let { Skjold.graph.urls.image(it, 800) } ?: heroLogo(current),
                        heroTitle(current),
                        height = 75.dp,
                        maxWidth = 310.dp,
                        style = tvSora(34.sp),
                    )
                    val epName = if (current.type == ItemType.EPISODE) current.episodeName() else null
                    if (epName != null) {
                        Text(epName, style = TextStyle(fontFamily = TvSora, fontSize = 16.5.sp, fontWeight = FontWeight.Bold), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    if (current.type == ItemType.EPISODE) {
                        TvEpisodeMetaLine(current, current.premiereText())
                    } else {
                        TvMetaLine(current, genres = if (current.genres.isEmpty()) detail?.genres else null)
                    }
                    (current.overviewText() ?: detail?.overview?.takeIf { it.isNotBlank() })?.let {
                        Text(it, style = TextStyle(fontFamily = TvSora, fontSize = TvChrome.body), color = Color.White.copy(alpha = 0.82f), maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 530.dp))
                    }
                    val cast = detail?.cast.orEmpty().take(4).joinToString(", ") { it.name }
                    if (cast.isNotBlank()) {
                        Row {
                            val style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            Text("Medvirkende: ", style = style, color = Color.White.copy(alpha = 0.5f), maxLines = 1)
                            Text(cast, style = style, color = Color.White.copy(alpha = 0.82f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    val pills = qualityPills(own)
                    if (pills.isNotEmpty()) TvQualityPills(pills)
                }
            }
        }
    }
}

// ------------------------------------------------------------------ Bla gjennom

private val sortTitles = listOf("Tittel", "Nylig lagt til", "Vurdering", "Utgivelsesår")

/** Plakatrutenett for hele biblioteket (Hjem: filmer og serier sammen) med sortering som brikker (TVBrowseGrid). */
@Composable
private fun TvBrowseGrid(kind: TvLibraryKind?, mode: Int, onMode: (Int) -> Unit, navigator: TvNavigator) {
    val types = kind?.let { listOf(it.itemType) } ?: listOf(ItemType.MOVIE, ItemType.SHOW)
    val vm: TvLibraryViewModel = viewModel(key = "tv-browse-${kind?.name ?: "all"}") { TvLibraryViewModel(types) }
    val state by vm.state.collectAsStateWithLifecycle()
    TvItemGrid(
        state,
        onLoadMore = { vm.loadMore() },
        onRetry = { vm.reload() },
        navigator = navigator,
        emptyTitle = "Ingen titler",
        emptyText = if (state.unplayed) "Du har sett alt her." else "Biblioteket er tomt.",
        requestInitialFocus = false,
        header = {
            Column(verticalArrangement = Arrangement.spacedBy(13.dp)) {
                TvModeBar(kind, mode, onMode, inset = false)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    sortTitles.forEachIndexed { i, title ->
                        TvPillButton(title, selected = state.sort == i, onClick = { vm.setSort(i) }, fontSize = 11.sp)
                    }
                    Box(Modifier.padding(horizontal = 5.dp).width(1.dp).height(17.dp).background(Color.White.copy(alpha = 0.2f)))
                    TvPillButton("Mangler norsk tekst", selected = state.missingText, onClick = { vm.toggleMissing() }, fontSize = 11.sp, icon = Icons.Rounded.VisibilityOff)
                    TvPillButton("Usett", selected = state.unplayed, onClick = { vm.toggleUnplayed() }, fontSize = 11.sp, icon = Icons.Rounded.VisibilityOff)
                }
            }
        },
    )
}

// ------------------------------------------------------------------ Kategorier

private class GenreSection(val kind: TvLibraryKind, val genres: List<Genre>)

private suspend fun loadGenres(kind: TvLibraryKind?): List<GenreSection> = coroutineScope {
    val repo = Skjold.graph.repo
    val kinds = kind?.let { listOf(it) } ?: listOf(TvLibraryKind.Movies, TvLibraryKind.Shows)
    kinds.map { k -> async { GenreSection(k, repo.genres(k.itemType).sortedByDescending { it.count }) } }.map { it.await() }
}

/** Sjangerfliser (16:9 med navnet i Sora og antall i gull). Åpner biblioteket filtrert på sjangeren. */
@Composable
private fun TvCategories(kind: TvLibraryKind?, mode: Int, onMode: (Int) -> Unit, navigator: TvNavigator) {
    var genre by rememberSaveable(kind) { mutableStateOf<String?>(null) }
    var genreKind by rememberSaveable(kind) { mutableStateOf<String?>(null) }
    BackHandler(enabled = genre != null) { genre = null }
    val selected = genre
    if (selected != null) {
        val types = listOf(genreKind ?: ItemType.MOVIE)
        val vm: TvLibraryViewModel = viewModel(key = "tv-genre-${types.first()}-$selected") { TvLibraryViewModel(types, genre = selected) }
        val state by vm.state.collectAsStateWithLifecycle()
        TvItemGrid(
            state, onLoadMore = { vm.loadMore() }, onRetry = { vm.reload() }, navigator = navigator,
            emptyTitle = "Ingen titler", emptyText = "Ingenting i denne sjangeren ennå.",
            header = {
                Row(Modifier.padding(top = 30.dp), verticalAlignment = Alignment.CenterVertically) {
                    TvGlassChip("Kategorier", onClick = { genre = null }, icon = Icons.AutoMirrored.Rounded.ArrowBack)
                    Spacer(Modifier.width(14.dp))
                    Text(selected, style = tvSora(20.sp), color = Color.White)
                }
            },
        )
        return
    }
    val vm: AsyncViewModel<List<GenreSection>> = viewModel(key = "tv-genres-${kind?.name ?: "all"}") { AsyncViewModel { loadGenres(kind) } }
    val state by vm.state.collectAsStateWithLifecycle()
    val first = remember { FocusRequester() }
    LazyVerticalGrid(
        columns = GridCells.FixedSize(180.dp),
        contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, bottom = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(20.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }, key = "bar") { TvModeBar(kind, mode, onMode, Modifier.padding(bottom = 5.dp), inset = false) }
        when (val s = state) {
            is Async.Loading -> item(span = { GridItemSpan(maxLineSpan) }) { CenterText("Laster …") }
            is Async.Failure -> item(span = { GridItemSpan(maxLineSpan) }) { TvError(s.message) { vm.reload() } }
            is Async.Success -> {
                if (s.value.all { it.genres.isEmpty() }) {
                    item(span = { GridItemSpan(maxLineSpan) }) { TvEmptyState("Ingen kategorier", "Sjangrene dukker opp når biblioteket er skannet.") }
                }
                s.value.filter { it.genres.isNotEmpty() }.forEach { section ->
                    if (kind == null) {
                        item(span = { GridItemSpan(maxLineSpan) }, key = "h-${section.kind.name}") {
                            Text(section.kind.title, style = tvSora(15.5.sp), color = Color.White, modifier = Modifier.padding(top = 6.dp))
                        }
                    }
                    itemsIndexed(section.genres, key = { _, g -> section.kind.name + g.name }) { _, g ->
                        TvGenreTile(g) {
                            genreKind = section.kind.itemType
                            genre = g.name
                        }
                    }
                }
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
        shape = ClickableSurfaceDefaults.shape(shape = RoundedCornerShape(8.dp)),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.1f),
        glow = cardGlow(),
        colors = ClickableSurfaceDefaults.colors(containerColor = TvColors.placeholder, focusedContainerColor = TvColors.placeholder),
    ) {
        Box(Modifier.fillMaxSize()) {
            TvImage(Skjold.graph.urls.image(genre.backdropUrl, 640), genre.name, Modifier.fillMaxSize())
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.5f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.8f))))
            Column(Modifier.align(Alignment.BottomStart).padding(10.dp)) {
                Text(genre.name, style = tvSora(15.sp), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (genre.count > 0) {
                    Text(if (genre.count == 1) "1 tittel" else "${genre.count} titler", style = tvMono(8.5.sp), color = TvColors.accentLight)
                }
            }
        }
    }
}

// ------------------------------------------------------------------ Favoritter og For deg

private suspend fun loadFavorites(): List<TvRowModel> = coroutineScope {
    val repo = Skjold.graph.repo
    fun q(type: String) = ItemsQuery(types = listOf(type), favorite = true, sort = "added", order = "desc", limit = 60)
    val movies = async { runCatching { repo.items(q(ItemType.MOVIE)).items }.getOrDefault(emptyList()) }
    val shows = async { runCatching { repo.items(q(ItemType.SHOW)).items }.getOrDefault(emptyList()) }
    val episodes = async { runCatching { repo.items(q(ItemType.EPISODE)).items }.getOrDefault(emptyList()) }
    buildList {
        movies.await().takeIf { it.isNotEmpty() }?.let { add(TvRowModel("movies", "Filmer", it)) }
        shows.await().takeIf { it.isNotEmpty() }?.let { add(TvRowModel("shows", "Serier", it)) }
        episodes.await().takeIf { it.isNotEmpty() }?.let { add(TvRowModel("episodes", "Episoder", it, TvCardStyle.Thumb, play = true)) }
    }
}

private suspend fun loadDiscover(): List<TvRowModel> = coroutineScope {
    val repo = Skjold.graph.repo
    val base = ItemsQuery(types = listOf(ItemType.MOVIE, ItemType.SHOW), limit = 24)
    val home = async { runCatching { repo.home() }.getOrNull() }
    val rated = async { runCatching { repo.items(base.copy(sort = "rating", order = "desc")).items }.getOrDefault(emptyList()) }
    val unwatched = async { runCatching { repo.items(base.copy(sort = "random", unplayed = true)).items }.getOrDefault(emptyList()) }
    val favorites = async { runCatching { repo.items(base.copy(favorite = true, sort = "added", order = "desc")).items }.getOrDefault(emptyList()) }
    buildList {
        home.await()?.rows?.forEachIndexed { i, row -> if (row.items.isNotEmpty()) add(TvRowModel("row$i", row.title, row.items)) }
        rated.await().takeIf { it.isNotEmpty() }?.let { add(TvRowModel("rated", "Høyt vurdert i biblioteket ditt", it)) }
        unwatched.await().takeIf { it.isNotEmpty() }?.let { add(TvRowModel("unwatched", "Ikke sett ennå", it)) }
        favorites.await().takeIf { it.isNotEmpty() }?.let { add(TvRowModel("favorites", "Favoritter", it)) }
    }
}

/** Favoritter: filmer, serier og episoder som rader (TVFavoritesView). */
@Composable
fun TvFavorites(navigator: TvNavigator) {
    TvRowsPage(
        "tv-favorites", "Favoritter", { loadFavorites() }, navigator,
        emptyTitle = "Ingen favoritter ennå",
        emptyText = "Trykk på hjertet på en film eller serie, så havner den her.",
    )
}

/** For deg: anbefalingene fra serveren og et par egne rader (TVDiscoverView). */
@Composable
fun TvDiscover(navigator: TvNavigator) {
    TvRowsPage(
        "tv-discover", null, { loadDiscover() }, navigator,
        emptyTitle = "Ingen anbefalinger ennå",
        emptyText = "Se noe, så lærer Skjold hva du liker.",
    )
}

@Composable
private fun TvRowsPage(
    key: String,
    title: String?,
    load: suspend () -> List<TvRowModel>,
    navigator: TvNavigator,
    emptyTitle: String,
    emptyText: String,
) {
    val vm: AsyncViewModel<List<TvRowModel>> = viewModel(key = key) { AsyncViewModel { load() } }
    val state by vm.state.collectAsStateWithLifecycle()
    // Tilbake fra spilleren eller etter en endring: hent på nytt i stillhet; ellers bare når radene er over ett minutt gamle.
    LaunchedEffect(Unit) { vm.refreshIfStale(60_000, Skjold.graph.repo.lastChangeAt) }
    Column(Modifier.fillMaxSize().background(TvColors.background)) {
        when (val s = state) {
            is Async.Loading -> {
                if (title != null) TvPageHeader(title)
                CenterText("Laster …")
            }
            is Async.Failure -> {
                if (title != null) TvPageHeader(title)
                TvError(s.message) { vm.reload() }
            }
            is Async.Success -> if (s.value.isEmpty()) {
                if (title != null) TvPageHeader(title)
                TvEmptyState(emptyTitle, emptyText)
            } else {
                TvShelfColumn(
                    s.value, navigator, Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(top = if (title == null) 30.dp else 0.dp, bottom = 40.dp),
                    header = title?.let { t -> @Composable { TvPageHeader(t) } },
                )
            }
        }
    }
}

/** Tom side (ContentUnavailableView): tittel og forklaring midt på. */
@Composable
fun TvEmptyState(title: String, text: String, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(start = TvChrome.rail, end = TvChrome.trailing, top = 60.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(title, style = tvSora(19.sp), color = Color.White)
        Text(text, style = TextStyle(fontFamily = TvSora, fontSize = 13.sp), color = Color.White.copy(alpha = 0.6f))
    }
}
