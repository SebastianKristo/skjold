package no.skjold.tv.screens

import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.PlayCircle
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import android.widget.Toast
import androidx.compose.ui.platform.LocalContext
import androidx.compose.material.icons.rounded.Groups
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Text
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.ui.Async
import no.skjold.core.ui.AsyncViewModel
import no.skjold.core.util.displayRole
import no.skjold.core.util.episodeCode
import no.skjold.core.util.subtitleLine
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.Motion
import no.skjold.tv.ui.TvAction
import no.skjold.tv.ui.TvActionRow
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvBackdrop
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvChipBar
import no.skjold.tv.ui.TvClock
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.TvItemCard
import no.skjold.tv.ui.TvLogoOrTitle
import no.skjold.tv.ui.TvRatingTag
import no.skjold.tv.ui.TvRowTitle
import no.skjold.tv.ui.heroBackdrop
import no.skjold.tv.ui.heroLogo
import no.skjold.tv.ui.heroMeta
import no.skjold.tv.ui.heroTitle
import no.skjold.tv.ui.entranceOnce
import no.skjold.tv.ui.overviewText
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.background
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.sp
import no.skjold.core.util.creditGroups

private class TvDetailViewModel(private val id: String) : ViewModel() {
    data class State(
        val loading: Boolean = true,
        val error: String? = null,
        val detail: ItemDetail? = null,
        val seasons: List<ItemSummary> = emptyList(),
        val seasonId: String? = null,
        val episodes: List<ItemSummary> = emptyList(),
        val similar: List<ItemSummary> = emptyList(),
    )

    private val repo = Skjold.graph.repo
    private val _state = MutableStateFlow(State())
    val state = _state.asStateFlow()
    private var episodesJob: Job? = null

    init { load() }

    fun load() {
        viewModelScope.launch {
            try {
                val d = repo.item(id)
                _state.update { it.copy(loading = false, error = null, detail = d) }
                if (d.type == ItemType.SHOW) {
                    val seasons = d.seasons ?: repo.children(d.id)
                    _state.update { it.copy(seasons = seasons) }
                    val initial = _state.value.seasonId ?: d.nextUp?.seasonId?.takeIf { sid -> seasons.any { it.id == sid } } ?: seasons.firstOrNull()?.id
                    initial?.let { selectSeason(it) }
                } else if (d.type == ItemType.SEASON) {
                    selectSeason(d.id)
                }
                _state.update { it.copy(similar = repo.similar(id)) }
            } catch (e: Throwable) {
                if (_state.value.detail == null) _state.update { it.copy(loading = false, error = e.userMessage()) }
            }
        }
    }

    fun selectSeason(seasonId: String) {
        _state.update { it.copy(seasonId = seasonId) }
        episodesJob?.cancel()
        episodesJob = viewModelScope.launch {
            runCatching { repo.children(seasonId) }.getOrNull()?.let { eps -> _state.update { it.copy(episodes = eps) } }
        }
    }

    fun togglePlayed() {
        val d = _state.value.detail ?: return
        viewModelScope.launch {
            runCatching { repo.setPlayed(d.id, !d.userData.played) }.getOrNull()?.let { ud ->
                _state.update { it.copy(detail = it.detail?.copy(userData = ud)) }
                if (d.type != ItemType.MOVIE) load()
            }
        }
    }

    fun toggleEpisodePlayed(ep: ItemSummary) {
        viewModelScope.launch {
            runCatching { repo.setPlayed(ep.id, !ep.userData.played) }.getOrNull()?.let { ud ->
                _state.update { s -> s.copy(episodes = s.episodes.map { if (it.id == ep.id) it.copy(userData = ud) else it }) }
                load()
            }
        }
    }

    fun toggleFavorite() {
        val d = _state.value.detail ?: return
        viewModelScope.launch {
            runCatching { repo.setFavorite(d.id, !d.userData.favorite) }.getOrNull()?.let { ud ->
                _state.update { it.copy(detail = it.detail?.copy(userData = ud)) }
            }
        }
    }
}

/** Rommet denne TV-en er med i (null = ingen). */
@Composable
private fun activePartyRoom(): no.skjold.core.party.PartyRoom? {
    val active by Skjold.graph.party.active.collectAsStateWithLifecycle()
    val snap = active?.state?.collectAsStateWithLifecycle()?.value
    return snap?.room?.takeIf { snap.closed == null && snap.error == null }
}

@Composable
fun TvDetailScreen(id: String, navigator: TvNavigator) {
    val vm: TvDetailViewModel = viewModel(key = "tv-detail-$id") { TvDetailViewModel(id) }
    val state by vm.state.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { if (state.detail != null) vm.load() } // refresh after playback
    val d = state.detail
    when {
        d != null -> TvDetailContent(d, state, vm, navigator)
        state.loading -> CenterText(stringResource(R.string.loading))
        else -> TvError(state.error ?: "") { vm.load() }
    }
}

/**
 * Detail page, TV layout: full-bleed backdrop, season chips at the top (shows), logo/title, season or episode line,
 * one meta line and three lines of overview; for shows a row of 16:9 episode stills (✓ / progress) – the focused
 * episode drives the text above and the actions below; then round actions (spill av / fortsett, start på nytt,
 * favoritt, merk som sett, mer). Cast and «Mer som dette» sit below the fold.
 */
@Composable
private fun TvDetailContent(d: ItemDetail, state: TvDetailViewModel.State, vm: TvDetailViewModel, navigator: TvNavigator) {
    val playFocus = remember { FocusRequester() }
    val moreFocus = remember { FocusRequester() }
    val listState = rememberLazyListState()
    val episodeRow = rememberLazyListState()
    val scope = rememberCoroutineScope()
    var focusedEpisodeId by remember(d.id) { mutableStateOf<String?>(null) }
    LaunchedEffect(d.id) {
        delay(60)
        runCatching { playFocus.requestFocus() }
    }

    val isShowLike = d.type == ItemType.SHOW || d.type == ItemType.SEASON
    val focusedEpisode = focusedEpisodeId?.let { id -> state.episodes.firstOrNull { it.id == id } }
    val defaultTarget: BaseItem? = when (d.type) {
        ItemType.SHOW -> d.nextUp ?: state.episodes.firstOrNull { !it.userData.played } ?: state.episodes.firstOrNull()
        ItemType.SEASON -> state.episodes.firstOrNull { !it.userData.played } ?: state.episodes.firstOrNull()
        else -> d
    }
    val target: BaseItem? = focusedEpisode ?: defaultTarget

    // Start the episode row at the episode «Spill av» would play.
    LaunchedEffect(state.episodes, defaultTarget?.id) {
        val i = state.episodes.indexOfFirst { it.id == defaultTarget?.id }
        if (i > 0 && focusedEpisodeId == null) episodeRow.scrollToItem(i)
    }

    val hasMore = d.cast.isNotEmpty() || d.crew.isNotEmpty() || state.similar.isNotEmpty()
    val seasonTitle = state.seasons.firstOrNull { it.id == state.seasonId }?.title ?: d.title.takeIf { d.type == ItemType.SEASON }

    Box(Modifier.fillMaxSize()) {
        TvBackdrop(heroBackdrop(d), leftShade = 0.6f)

        LazyColumn(Modifier.fillMaxSize(), state = listState) {
            item("fold") {
                // Siden toner inn og løftes litt første gang (ikke når man kommer tilbake fra avspilleren).
                Column(Modifier.fillParentMaxHeight().fillMaxWidth().entranceOnce().padding(top = 22.dp, bottom = 14.dp)) {
                    // Season chips (shows) and the clock.
                    Row(Modifier.fillMaxWidth().padding(start = TvGutter, end = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (d.type == ItemType.SHOW && state.seasons.isNotEmpty()) {
                            val selected = state.seasons.indexOfFirst { it.id == state.seasonId }.coerceAtLeast(0)
                            TvChipBar(
                                state.seasons.map { it.title },
                                selected = selected,
                                onSelect = { i ->
                                    focusedEpisodeId = null
                                    vm.selectSeason(state.seasons[i].id)
                                },
                            )
                        } else {
                            Text(
                                stringResource(
                                    when (d.type) {
                                        ItemType.MOVIE -> R.string.type_movie
                                        ItemType.EPISODE -> R.string.type_episode
                                        else -> R.string.type_show
                                    },
                                ).uppercase(),
                                style = MaterialTheme.typography.labelSmall,
                                color = TvColors.secondaryLabel,
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        TvClock()
                    }
                    Spacer(Modifier.weight(1f))

                    // Title block – follows the focused episode.
                    Column(Modifier.padding(start = TvGutter, end = 48.dp).widthIn(max = 640.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        TvLogoOrTitle(heroLogo(d), heroTitle(d), height = 66.dp)
                        val info: BaseItem = focusedEpisode ?: d
                        val line = when {
                            focusedEpisode != null -> listOfNotNull(focusedEpisode.episodeCode(), focusedEpisode.title).joinToString(" · ")
                            d.type == ItemType.EPISODE -> listOfNotNull(d.episodeCode(), d.title).joinToString(" · ")
                            isShowLike -> seasonTitle
                            else -> d.tagline?.takeIf { it.isNotBlank() }
                        }
                        if (!line.isNullOrBlank()) {
                            Text(line, style = MaterialTheme.typography.titleLarge, color = TvColors.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(info.heroMeta(), style = MaterialTheme.typography.titleSmall, color = TvColors.label.copy(alpha = 0.9f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            info.officialRating?.takeIf { it.isNotBlank() }?.let {
                                Spacer(Modifier.width(10.dp))
                                TvRatingTag(it)
                            }
                            if (focusedEpisode == null) {
                                d.mediaSources.firstOrNull()?.video?.let { v ->
                                    if (v.width >= 3200 || v.height >= 2000) {
                                        Spacer(Modifier.width(8.dp))
                                        TvRatingTag("4K")
                                    }
                                    if (v.hdr != "SDR") {
                                        Spacer(Modifier.width(8.dp))
                                        TvRatingTag(if (v.hdr == "DV") "Dolby Vision" else v.hdr)
                                    }
                                }
                            }
                        }
                        (info.overviewText() ?: d.overview)?.let {
                            Text(it, style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        }
                    }

                    // Episodes of the selected season.
                    if (isShowLike && state.episodes.isNotEmpty()) {
                        LazyRow(
                            state = episodeRow,
                            contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 14.dp, bottom = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(16.dp),
                        ) {
                            itemsIndexed(state.episodes, key = { _, ep -> ep.id }) { _, ep ->
                                // Sesongbytte: de gamle episodene toner ut og de nye toner inn.
                                TvArtCard(
                                    ep,
                                    modifier = Modifier.animateItem(
                                        fadeInSpec = tween(Motion.ENTER, easing = Motion.EaseOut),
                                        fadeOutSpec = tween(Motion.EXIT, easing = Motion.EaseIn),
                                    ),
                                    style = TvCardStyle.Thumb,
                                    width = 208.dp,
                                    badge = ep.episodeNumber?.let { "E$it" },
                                    onFocus = { focusedEpisodeId = ep.id },
                                    onClick = { navigator.play(ep.id, ep.userData.position.takeIf { !ep.userData.played && it > 0 }) },
                                    onLongClick = { vm.toggleEpisodePlayed(ep) },
                                )
                            }
                        }
                    } else {
                        Spacer(Modifier.height(18.dp))
                    }

                    // Round actions.
                    val playLabel: String
                    val resume: Boolean
                    if (target != null) {
                        val ud = target.userData
                        resume = !ud.played && ud.position > 30
                        val code = if (target.type == ItemType.EPISODE) target.episodeCode().orEmpty() else ""
                        playLabel = when {
                            code.isNotEmpty() -> stringResource(if (resume) R.string.resume_episode else R.string.play_episode, code)
                            resume -> stringResource(R.string.resume)
                            else -> stringResource(R.string.play)
                        }
                    } else {
                        resume = false
                        playLabel = ""
                    }
                    val restartLabel = stringResource(R.string.restart)
                    val favoriteLabel = stringResource(if (d.userData.favorite) R.string.remove_favorite else R.string.add_favorite)
                    val watchedTarget: BaseItem = focusedEpisode ?: d
                    val watched = watchedTarget.userData.played
                    val watchedLabel = if (focusedEpisode != null) {
                        stringResource(if (watched) R.string.mark_episode_unwatched else R.string.mark_episode_watched, focusedEpisode.episodeCode().orEmpty())
                    } else {
                        stringResource(if (watched) R.string.mark_unwatched else R.string.mark_watched)
                    }
                    val moreLabel = stringResource(R.string.more)
                    // «Se sammen»: vis i rommet du er vert for, foreslå i et «Alle stemmer»-rom, eller start et nytt.
                    val partyRoom = activePartyRoom()
                    val partyLabel = stringResource(
                        when {
                            partyRoom?.isVote == true -> R.string.party_suggest_in_room
                            partyRoom?.isHost == true -> R.string.party_show_in_room
                            else -> R.string.party_start_with_this
                        },
                    )
                    val context = LocalContext.current
                    val actions = buildList {
                        if (target != null) {
                            val position = target.userData.position
                            add(
                                TvAction(
                                    if (resume) Icons.Rounded.PlayCircle else Icons.Rounded.PlayArrow,
                                    playLabel,
                                    onClick = { navigator.play(target.id, if (resume) position else null) },
                                ),
                            )
                            if (resume) add(TvAction(Icons.Rounded.Replay, restartLabel, onClick = { navigator.play(target.id, 0.0) }))
                        }
                        add(
                            TvAction(
                                if (d.userData.favorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                                favoriteLabel,
                                onClick = { vm.toggleFavorite() },
                                active = d.userData.favorite,
                            ),
                        )
                        add(
                            TvAction(
                                if (watched) Icons.Rounded.CheckCircle else Icons.Rounded.Check,
                                watchedLabel,
                                onClick = { if (focusedEpisode != null) vm.toggleEpisodePlayed(focusedEpisode) else vm.togglePlayed() },
                                active = watched,
                            ),
                        )
                        add(
                            TvAction(Icons.Rounded.Groups, partyLabel, onClick = {
                                val playable = target ?: d
                                scope.launch {
                                    try {
                                        navigator.partyRoom(Skjold.graph.party.watchTogether(playable.id, playable.type).code)
                                    } catch (e: Throwable) {
                                        if (e is kotlinx.coroutines.CancellationException) throw e
                                        Toast.makeText(context, e.userMessage(), Toast.LENGTH_LONG).show()
                                    }
                                }
                            }),
                        )
                        if (hasMore) {
                            add(
                                TvAction(Icons.Rounded.MoreHoriz, moreLabel, onClick = {
                                    scope.launch {
                                        listState.animateScrollToItem(1)
                                        delay(80)
                                        runCatching { moreFocus.requestFocus() }
                                    }
                                }),
                            )
                        }
                    }
                    TvActionRow(actions, Modifier.padding(start = TvGutter, top = 6.dp), firstFocus = playFocus)
                }
            }

            if (d.cast.isNotEmpty() || d.crew.isNotEmpty()) {
                item("cast") {
                    Column(Modifier.padding(top = 20.dp)) {
                        TvRowTitle(stringResource(R.string.cast_and_crew))
                        LazyRow(contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 12.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                            // Regi, skapt av og manus først, så skuespillerne – med en skillelinje imellom
                            val (behind, actors) = d.creditGroups()
                            val people = behind + actors
                            itemsIndexed(people) { i, c ->
                                androidx.compose.foundation.layout.Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                                    if (i == behind.size && behind.isNotEmpty() && actors.isNotEmpty()) TvCreditDivider()
                                    TvPersonCard(
                                        c.name, c.displayRole(), Skjold.graph.urls.image(c.profileUrl, 300),
                                        modifier = if (i == 0) Modifier.focusRequester(moreFocus) else Modifier,
                                    ) { navigator.person(c.personId) }
                                }
                            }
                        }
                    }
                }
            }
            if (state.similar.isNotEmpty()) {
                item("similar") {
                    Column(Modifier.padding(top = 20.dp, bottom = 48.dp)) {
                        TvRowTitle(stringResource(R.string.more_like_this))
                        LazyRow(contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 12.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                            itemsIndexed(state.similar) { i, item ->
                                TvArtCard(
                                    item,
                                    onClick = { navigator.detail(item.id) },
                                    showTitle = true,
                                    caption = item.subtitleLine(),
                                    focusRequester = if (i == 0 && d.cast.isEmpty() && d.crew.isEmpty()) moreFocus else null,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun TvPersonScreen(id: String, navigator: TvNavigator) {
    val vm: AsyncViewModel<no.skjold.core.model.PersonDetail> = viewModel(key = "tv-person-$id") { AsyncViewModel { Skjold.graph.repo.person(id) } }
    val state by vm.state.collectAsStateWithLifecycle()
    when (val s = state) {
        is Async.Loading -> CenterText(stringResource(R.string.loading))
        is Async.Failure -> TvError(s.message) { vm.reload() }
        is Async.Success -> {
            val p = s.value
            LazyVerticalGrid(
                columns = GridCells.Adaptive(150.dp),
                contentPadding = PaddingValues(horizontal = TvGutter, vertical = 48.dp),
                horizontalArrangement = Arrangement.spacedBy(24.dp),
                verticalArrangement = Arrangement.spacedBy(28.dp),
                modifier = Modifier.fillMaxSize(),
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(p.name, style = MaterialTheme.typography.displaySmall, color = TvColors.label)
                        p.knownFor?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = TvColors.secondaryLabel) }
                        p.biography?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel, maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 900.dp)) }
                    }
                }
                items(p.items) { item ->
                    TvItemCard(item, onClick = { navigator.detail(item.id) }, caption = item.role ?: item.year?.toString())
                }
            }
        }
    }
}

/** Thin line with «SKUESPILLERE» written upwards, between the crew and the cast in «Skuespillere og team». */
@androidx.compose.runtime.Composable
fun TvCreditDivider(height: androidx.compose.ui.unit.Dp = 120.dp) {
    androidx.compose.foundation.layout.Row(
        androidx.compose.ui.Modifier.height(height).padding(horizontal = 6.dp),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
        horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp),
    ) {
        androidx.compose.foundation.layout.Box(
            androidx.compose.ui.Modifier.width(1.dp).fillMaxHeight()
                .background(androidx.compose.ui.graphics.Color.White.copy(alpha = 0.16f)),
        )
        androidx.compose.foundation.layout.Box(
            androidx.compose.ui.Modifier.width(16.dp).fillMaxHeight(),
            contentAlignment = androidx.compose.ui.Alignment.Center,
        ) {
            androidx.tv.material3.Text(
                "SKUESPILLERE",
                fontSize = 13.sp,
                letterSpacing = 3.sp,
                color = androidx.compose.ui.graphics.Color.White.copy(alpha = 0.5f),
                maxLines = 1,
                softWrap = false,
                modifier = androidx.compose.ui.Modifier.wrapContentSize(unbounded = true).graphicsLayer { rotationZ = -90f },
            )
        }
    }
}
