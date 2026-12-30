package no.skjold.tv.screens

import android.widget.Toast
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ClosedCaption
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.PlayCircle
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.SkipPrevious
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.Text
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.AudioTrack
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.MediaSource
import no.skjold.core.model.SubtitleTrack
import no.skjold.core.ui.Async
import no.skjold.core.ui.AsyncViewModel
import no.skjold.core.util.creditGroups
import no.skjold.core.util.crewLines
import no.skjold.core.util.displayRole
import no.skjold.core.util.episodeTitle
import no.skjold.core.util.formatClock
import no.skjold.core.util.formatDate
import no.skjold.core.util.formatRuntime
import no.skjold.core.util.languageName
import no.skjold.core.util.seasonEpisodeText
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvAgeBadge
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvBackdrop
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvCardTag
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.TvCircleButton
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvEpisodeMetaLine
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvImg
import no.skjold.tv.ui.TvLogoOrTitle
import no.skjold.tv.ui.TvMenuOption
import no.skjold.tv.ui.TvMenuOverlay
import no.skjold.tv.ui.TvMetaLine
import no.skjold.tv.ui.TvPillButton
import no.skjold.tv.ui.TvPillGroup
import no.skjold.tv.ui.TvPlayCapsule
import no.skjold.tv.ui.TvRatingChip
import no.skjold.tv.ui.TvShelfTitle
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.dotCode
import no.skjold.tv.ui.entranceOnce
import no.skjold.tv.ui.heroBackdrop
import no.skjold.tv.ui.heroLogo
import no.skjold.tv.ui.isResumable
import no.skjold.tv.ui.formatRemaining
import no.skjold.tv.ui.tvGlass
import no.skjold.tv.ui.tvMono
import no.skjold.tv.ui.tvSora
import no.skjold.tv.ui.tvUniqueKeys
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

private class TvDetailViewModel(private val id: String) : ViewModel() {
    data class State(
        val loading: Boolean = true,
        val error: String? = null,
        val detail: ItemDetail? = null,
        /** Serien når siden er en sesong (logo, bakgrunn, favoritt). */
        val show: ItemDetail? = null,
        val seasons: List<ItemSummary> = emptyList(),
        val seasonId: String? = null,
        val episodes: List<ItemSummary> = emptyList(),
        val episodesLoaded: Boolean = false,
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
                    val seasons = d.seasons?.takeIf { it.isNotEmpty() } ?: repo.children(d.id)
                    _state.update { it.copy(seasons = seasons) }
                    val current = _state.value.seasonId?.takeIf { sid -> seasons.any { it.id == sid } }
                    val initial = current
                        ?: d.nextUp?.seasonId?.takeIf { sid -> seasons.any { it.id == sid } }
                        ?: seasons.firstOrNull { (it.seasonNumber ?: 0) > 0 }?.id
                        ?: seasons.firstOrNull()?.id
                    initial?.let { selectSeason(it, force = true) }
                } else if (d.type == ItemType.SEASON) {
                    val showId = d.showId
                    if (showId != null) {
                        val show = runCatching { repo.item(showId) }.getOrNull()
                        val seasons = runCatching { repo.children(showId) }.getOrNull()?.takeIf { it.isNotEmpty() } ?: listOf(d.toSummaryItem())
                        _state.update { it.copy(show = show, seasons = seasons) }
                    } else {
                        _state.update { it.copy(seasons = listOf(d.toSummaryItem())) }
                    }
                    selectSeason(_state.value.seasonId ?: d.id, force = true)
                }
                if (d.type == ItemType.MOVIE || d.type == ItemType.SHOW) {
                    _state.update { it.copy(similar = repo.similar(id)) }
                }
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                if (_state.value.detail == null) _state.update { it.copy(loading = false, error = e.userMessage()) }
            }
        }
    }

    fun selectSeason(seasonId: String, force: Boolean = false) {
        if (!force && seasonId == _state.value.seasonId) return
        _state.update { it.copy(seasonId = seasonId, episodesLoaded = it.episodesLoaded && it.seasonId == seasonId) }
        episodesJob?.cancel()
        episodesJob = viewModelScope.launch {
            val eps = runCatching { repo.children(seasonId) }.getOrNull()
            _state.update { it.copy(episodes = eps ?: it.episodes, episodesLoaded = true) }
        }
    }

    fun setPlayed(itemId: String, played: Boolean, onError: (String) -> Unit) {
        viewModelScope.launch {
            try {
                val ud = repo.setPlayed(itemId, played)
                if (itemId == _state.value.detail?.id) _state.update { it.copy(detail = it.detail?.copy(userData = ud)) }
                _state.update { s -> s.copy(episodes = s.episodes.map { if (it.id == itemId) it.copy(userData = ud) else it }) }
                load()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                onError(e.userMessage())
            }
        }
    }

    /** Favoritt: for en sesong er det serien som blir favoritt. */
    fun toggleFavorite(onError: (String) -> Unit) {
        val s = _state.value
        val target = s.show ?: s.detail ?: return
        viewModelScope.launch {
            try {
                val ud = repo.setFavorite(target.id, !target.userData.favorite)
                _state.update {
                    if (it.show != null && it.show.id == target.id) it.copy(show = it.show.copy(userData = ud))
                    else it.copy(detail = it.detail?.copy(userData = ud))
                }
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                onError(e.userMessage())
            }
        }
    }

    fun refreshMetadata(itemId: String, onDone: (String) -> Unit) {
        viewModelScope.launch {
            try {
                repo.refreshMetadata(itemId)
                onDone("Metadata er oppdatert.")
                load()
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                onDone(e.userMessage())
            }
        }
    }
}

private fun ItemDetail.toSummaryItem(): ItemSummary = ItemSummary(
    id = id, type = type, title = title, year = year, posterUrl = posterUrl, backdropUrl = backdropUrl, thumbUrl = thumbUrl,
    logoUrl = logoUrl, rating = rating, officialRating = officialRating, runtime = runtime, genres = genres, showId = showId,
    showTitle = showTitle, seasonId = seasonId, seasonNumber = seasonNumber, episodeNumber = episodeNumber, childCount = childCount,
    unplayedCount = unplayedCount, userData = userData, overview = overview, premiereDate = premiereDate,
)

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
    LaunchedEffect(Unit) { if (state.detail != null) vm.load() } // oppdater etter avspilling
    val d = state.detail
    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        when {
            d != null && (d.type == ItemType.SHOW || d.type == ItemType.SEASON) -> TvShowPage(d, state, vm, navigator)
            d != null -> TvItemPage(d, state, vm, navigator)
            state.loading -> CenterText("Laster …")
            else -> TvError(state.error ?: "") { vm.load() }
        }
    }
}

// ------------------------------------------------------------------ felles

/** «Regi: … · Manus: … · Kanal: NRK1 · Første episode: …» */
private fun creditLine(d: ItemDetail): String? {
    val parts = d.crewLines().map { "${it.first}: ${it.second}" }.toMutableList()
    if (d.studios.isNotEmpty()) parts += (if (d.type == ItemType.MOVIE) "Studio" else "Kanal") + ": " + d.studios.take(2).joinToString(", ")
    if (d.type == ItemType.SHOW || d.type == ItemType.SEASON) {
        formatDate(d.premiereDate)?.let { parts += (if (d.type == ItemType.SHOW) "Første episode: " else "Premiere: ") + it }
    }
    return parts.takeIf { it.isNotEmpty() }?.joinToString("  ·  ")
}

private val shortDate: DateTimeFormatter = DateTimeFormatter.ofPattern("d. MMM yyyy", Locale.forLanguageTag("nb-NO"))

/** «12. nov. 2026» */
private fun formatShortDate(iso: String?): String? {
    val day = iso?.take(10)?.takeIf { it.length == 10 } ?: return null
    return runCatching { LocalDate.parse(day).format(shortDate) }.getOrNull()
}

/** Overskrift og knapp-tekst under handlingsraden (bytter med fokus). */
@Composable
private fun ActionCaption(text: String, size: Float = 10.5f, alpha: Float = 0.6f) {
    AnimatedContent(targetState = text, transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(200)) }, label = "action-caption") { t ->
        Text(t, style = TextStyle(fontFamily = TvSora, fontSize = size.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = alpha), maxLines = 1, modifier = Modifier.height(15.dp))
    }
}

/** «Skuespillere og team»: regi, skapt av og manus først, en strek merket SKUESPILLERE, så rollelisten (TVCastRow). */
@Composable
private fun TvCastRow(d: ItemDetail, navigator: TvNavigator, firstFocus: FocusRequester? = null) {
    val (behind, actors) = d.creditGroups()
    if (behind.isEmpty() && actors.isEmpty()) return
    Column {
        TvShelfTitle("Skuespillere og team")
        LazyRow(
            contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 13.dp, bottom = 13.dp),
            horizontalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            val people = behind + actors
            // Samme person kan stå både i teamet og blant skuespillerne, eller ha to roller: nøkkelen tar med delen og rollen.
            val keys = tvUniqueKeys(people.mapIndexed { i, c -> (if (i < behind.size) "b-" else "a-") + c.personId + "|" + c.role })
            itemsIndexed(people, key = { i, _ -> keys[i] }) { i, c ->
                Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    if (i == behind.size && behind.isNotEmpty() && actors.isNotEmpty()) TvCreditDivider(80.dp)
                    TvPersonCard(
                        c.name, c.displayRole(), Skjold.graph.urls.image(c.profileUrl, 300),
                        modifier = if (i == 0 && firstFocus != null) Modifier.focusRequester(firstFocus) else Modifier,
                    ) { navigator.person(c.personId) }
                }
            }
        }
    }
}

@Composable
private fun TvSimilarRow(items: List<ItemSummary>, navigator: TvNavigator) {
    if (items.isEmpty()) return
    Column {
        TvShelfTitle("Mer som dette")
        LazyRow(
            contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 13.dp, bottom = 13.dp),
            horizontalArrangement = Arrangement.spacedBy(TvChrome.cardSpacing),
        ) {
            val keys = tvUniqueKeys(items.map { it.id })
            itemsIndexed(items, key = { i, _ -> keys[i] }) { _, item ->
                TvArtCard(item, onClick = { navigator.detail(item.id) })
            }
        }
    }
}

/** Starter «Se sammen» med [item] og går til rommet. */
private fun startParty(item: BaseItem, navigator: TvNavigator, scope: kotlinx.coroutines.CoroutineScope, onError: (String) -> Unit) {
    scope.launch {
        try {
            navigator.partyRoom(Skjold.graph.party.watchTogether(item.id, item.type).code)
        } catch (e: Throwable) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            onError(e.userMessage())
        }
    }
}

// ------------------------------------------------------------------ spor (VERSJON / LYD / UNDERTEKSTER)

/** «2160p · HDR10» */
private fun versionText(source: MediaSource): String {
    val v = source.video ?: return source.container.uppercase()
    val res = when {
        v.height >= 2000 || v.width >= 3800 -> "2160p"
        v.height > 0 -> "${v.height}p"
        else -> "Video"
    }
    val hdr = when (v.hdr) {
        "SDR" -> null
        "DV" -> "Dolby Vision"
        else -> v.hdr
    }
    return listOfNotNull(res, hdr).joinToString(" · ")
}

/** «Engelsk · TrueHD 5.1» (TVFormat.audio). */
private fun audioText(t: AudioTrack): String {
    var codec = codecName(t.codec)
    if (t.title.orEmpty().lowercase().contains("atmos")) codec += " Atmos"
    return "${languageName(t.language)} · $codec ${channelText(t.channels)}"
}

/** «Engelsk – SDH (tvungen)» */
private fun subtitleText(t: SubtitleTrack): String {
    var name = languageName(t.language)
    val title = t.title?.takeIf { it.isNotBlank() && !it.equals(name, ignoreCase = true) }
    if (title != null) name += " – $title"
    if (t.forced) name += " (tvungen)"
    if (!t.textBased) name += " (bilde)"
    return name
}

/** Lyd og undertekster valgt på detaljsiden, brukt når spilleren har lastet tittelen (se TvPlayerScreen). */
object TvPlaybackChoice {
    data class Choice(val itemId: String, val audioIndex: Int?, val subtitleId: String?)

    @Volatile
    var pending: Choice? = null

    /** Henter og fjerner valget for [itemId]. */
    fun take(itemId: String): Choice? = pending?.takeIf { it.itemId == itemId }?.also { pending = null }
}

/** Tekst som får en myk glasskapsel i fokus (TVTextButtonStyle): «LYD  Engelsk · TrueHD 5.1». */
@Composable
private fun TrackButton(label: String, value: String, onClick: (() -> Unit)?) {
    val content: @Composable (Boolean) -> Unit = { _ ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, style = tvMono(9.sp, tracking = 0.06.em), color = Color.White.copy(alpha = 0.5f))
            Spacer(Modifier.width(6.dp))
            Text(value, style = TextStyle(fontFamily = TvSora, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold), color = Color.White, maxLines = 1)
        }
    }
    if (onClick == null) {
        Box(Modifier.padding(horizontal = 10.dp, vertical = 5.dp)) { content(false) }
    } else {
        TvFocusSurface(
            onClick = onClick,
            focusedScale = 1.05f,
            fill = Color.Transparent,
            focusedFill = Color.White.copy(alpha = 0.18f),
            focusedContentColor = Color.White,
            shadow = false,
        ) { focused ->
            Box(
                Modifier
                    .then(if (focused) Modifier.border(1.dp, Color.White.copy(alpha = 0.6f), CircleShape) else Modifier)
                    .padding(horizontal = 10.dp, vertical = 5.dp),
            ) { content(focused) }
        }
    }
}

// ------------------------------------------------------------------ film og episode

/**
 * Film- og episodesiden som på Apple TV (TVDetailView): bakgrunn med mørk gradient fra venstre, tittelkunst,
 * metalinje, omtale, kreditlinje, sporlinje (VERSJON / LYD / UNDERTEKSTER), hvit «Spill av»-kapsel og runde
 * glassknapper med navnet på knappen i fokus under. Lenger ned: «Skuespillere og team» og «Mer som dette».
 */
@Composable
private fun TvItemPage(d: ItemDetail, state: TvDetailViewModel.State, vm: TvDetailViewModel, navigator: TvNavigator) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val playFocus = remember { FocusRequester() }
    val listState = rememberLazyListState()
    var actionKey by remember { mutableStateOf<String?>(null) }
    var menu by remember { mutableStateOf<List<TvMenuOption>?>(null) }
    var audioIndex by remember(d.id) { mutableStateOf<Int?>(null) }
    var subtitleChoice by remember(d.id) { mutableStateOf<String?>(null) } // null = Auto, "" = av
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val prefs = session.user?.preferences ?: no.skjold.core.model.UserPreferences()
    LaunchedEffect(d.id) {
        delay(60)
        runCatching { playFocus.requestFocus() }
    }
    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()

    val source = d.mediaSources.firstOrNull()
    val playable = d.type == ItemType.MOVIE || d.type == ItemType.EPISODE
    val autoAudio = source?.audioTracks?.let { tracks ->
        tracks.firstOrNull { prefs.audioLanguage != null && it.language == prefs.audioLanguage } ?: tracks.firstOrNull { it.default } ?: tracks.firstOrNull()
    }
    val chosenAudio = source?.audioTracks?.firstOrNull { it.index == audioIndex }
    val autoSubtitle = source?.subtitleTracks?.let { tracks ->
        if (prefs.subtitleMode == "off") null
        else tracks.firstOrNull { prefs.subtitleLanguage != null && it.language == prefs.subtitleLanguage && (prefs.subtitleMode != "forcedOnly" || it.forced) }
            ?: tracks.firstOrNull { it.forced }
    }
    val resume = d.userData.isResumable
    val dvd = d.mediaSources.firstOrNull { it.container == "dvd" }
    val discOpen = remember(d.id) { mutableStateOf(false) }
    if (dvd != null && discOpen.value) {
        no.skjold.player.DiscPlayer(d.id, dvd.id) { discOpen.value = false }
    }
    val playTitle = if (dvd != null) "DVD-meny" else if (resume) "Fortsett ${formatClock(d.userData.position)}" else "Spill av"
    val partyRoom = activePartyRoom()

    fun play(fromStart: Boolean) {
        if (dvd != null) { discOpen.value = true; return }
        if (audioIndex != null || subtitleChoice != null) TvPlaybackChoice.pending = TvPlaybackChoice.Choice(d.id, audioIndex, subtitleChoice)
        navigator.play(d.id, if (fromStart) 0.0 else if (resume) d.userData.position else null)
    }
    fun audioOptions(): List<TvMenuOption> = listOf(TvMenuOption("Auto", { audioIndex = null }, checked = audioIndex == null)) +
        source?.audioTracks.orEmpty().map { t -> TvMenuOption(audioText(t), { audioIndex = t.index }, checked = audioIndex == t.index) }
    fun subtitleOptions(): List<TvMenuOption> = listOf(
        TvMenuOption("Auto", { subtitleChoice = null }, checked = subtitleChoice == null),
        TvMenuOption("Av", { subtitleChoice = "" }, checked = subtitleChoice == ""),
    ) + source?.subtitleTracks.orEmpty().map { t -> TvMenuOption(subtitleText(t), { subtitleChoice = t.id }, checked = subtitleChoice == t.id) }

    fun caption(key: String?): String = when (key) {
        "play" -> playTitle
        "start" -> "Spill fra begynnelsen"
        "played" -> if (d.userData.played) "Merk som usett" else "Merk som sett"
        "audio" -> "Lyd"
        "subtitles" -> "Undertekster"
        "favorite" -> if (d.userData.favorite) "Fjern fra favoritter" else "Legg til i favoritter"
        "party" -> when {
            partyRoom?.isVote == true -> "Foreslå i rommet"
            partyRoom?.isHost == true -> "Vis i rommet"
            else -> "Se sammen"
        }
        "more" -> "Mer"
        else -> " "
    }

    Box(Modifier.fillMaxSize()) {
        TvBackdrop(heroBackdrop(d), strongLeft = true)
        LazyColumn(Modifier.fillMaxSize(), state = listState, verticalArrangement = Arrangement.spacedBy(25.dp), contentPadding = PaddingValues(bottom = 45.dp)) {
            item("header") {
                Box(Modifier.fillParentMaxHeight().fillMaxWidth().entranceOnce(), contentAlignment = Alignment.BottomStart) {
                    Column(
                        Modifier.padding(start = TvChrome.rail, end = TvChrome.trailing, bottom = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(11.dp),
                    ) {
                        TvLogoOrTitle(
                            d.logoUrl?.let { Skjold.graph.urls.image(it, 800) } ?: heroLogo(d),
                            if (d.type == ItemType.EPISODE) d.showTitle ?: d.title else d.title,
                            height = 105.dp,
                            maxWidth = 380.dp,
                            style = tvSora(48.sp),
                        )
                        if (d.type == ItemType.EPISODE) {
                            Text(d.title, style = TextStyle(fontFamily = TvSora, fontSize = 15.sp, fontWeight = FontWeight.SemiBold), color = Color.White.copy(alpha = 0.92f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val info = listOfNotNull(d.seasonEpisodeText(), formatDate(d.premiereDate)?.let { "Sendt $it" }).joinToString(" · ")
                            if (info.isNotBlank()) Text(info, style = TextStyle(fontFamily = TvSora, fontSize = 11.5.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = 0.7f))
                        }
                        TvMetaLine(d)
                        d.overview?.takeIf { it.isNotBlank() }?.let {
                            Text(it, style = TextStyle(fontFamily = TvSora, fontSize = TvChrome.body), color = Color.White.copy(alpha = 0.82f), maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 550.dp))
                        }
                        creditLine(d)?.let {
                            Text(it, style = TextStyle(fontFamily = TvSora, fontSize = 11.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = 0.6f), maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 650.dp))
                        }
                        if (playable && source != null) {
                            Row(Modifier.padding(start = 0.dp).graphicsLayer { translationX = -10.dp.toPx() }, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                                TrackButton("VERSJON", "Auto · " + versionText(source), null)
                                if (source.audioTracks.isNotEmpty()) {
                                    TrackButton("LYD", chosenAudio?.let { audioText(it) } ?: ("Auto · " + (autoAudio?.let { audioText(it) } ?: "–"))) { menu = audioOptions() }
                                }
                                if (source.subtitleTracks.isNotEmpty()) {
                                    val subText = when (subtitleChoice) {
                                        null -> "Auto · " + (autoSubtitle?.let { languageName(it.language) } ?: "Ingen")
                                        "" -> "Av"
                                        else -> source.subtitleTracks.firstOrNull { it.id == subtitleChoice }?.let { subtitleText(it) } ?: "Auto"
                                    }
                                    TrackButton("UNDERTEKSTER", subText) { menu = subtitleOptions() }
                                }
                            }
                        }
                        Row(Modifier.padding(top = 3.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            TvPlayCapsule(
                                playTitle,
                                onClick = { play(false) },
                                modifier = Modifier.focusRequester(playFocus),
                                leading = { TvIcon(Icons.Rounded.PlayArrow, Color.Black, Modifier.size(18.dp)) },
                                onFocus = { if (it) actionKey = "play" },
                            )
                            TvCircleButton(Icons.Rounded.SkipPrevious, caption("start"), { play(true) }, onFocus = { if (it) actionKey = "start" })
                            TvCircleButton(
                                if (d.userData.played) Icons.Rounded.CheckCircle else Icons.Rounded.Check, caption("played"),
                                { vm.setPlayed(d.id, !d.userData.played, ::toast) },
                                onFocus = { if (it) actionKey = "played" },
                            )
                            if (playable && (source?.audioTracks?.size ?: 0) > 1) {
                                TvCircleButton(Icons.AutoMirrored.Rounded.VolumeUp, "Lyd", { menu = audioOptions() }, onFocus = { if (it) actionKey = "audio" })
                            }
                            if (playable && !source?.subtitleTracks.isNullOrEmpty()) {
                                TvCircleButton(Icons.Rounded.ClosedCaption, "Undertekster", { menu = subtitleOptions() }, onFocus = { if (it) actionKey = "subtitles" })
                            }
                            TvCircleButton(
                                if (d.userData.favorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder, caption("favorite"),
                                { vm.toggleFavorite(::toast) },
                                onFocus = { if (it) actionKey = "favorite" },
                            )
                            TvCircleButton(Icons.Rounded.Group, caption("party"), { startParty(d, navigator, scope, ::toast) }, onFocus = { if (it) actionKey = "party" })
                            TvCircleButton(Icons.Rounded.MoreHoriz, "Mer", {
                                menu = buildList {
                                    val showId = d.showId
                                    val seasonId = d.seasonId
                                    if (d.type == ItemType.EPISODE && showId != null) add(TvMenuOption("Gå til serien", { navigator.detail(showId) }))
                                    if (d.type == ItemType.EPISODE && seasonId != null) add(TvMenuOption("Gå til sesongen", { navigator.detail(seasonId) }))
                                    if (session.isAdmin) add(TvMenuOption("Oppdater metadata", { vm.refreshMetadata(d.id, ::toast) }))
                                    add(TvMenuOption(if (d.userData.played) "Merk som usett" else "Merk som sett", { vm.setPlayed(d.id, !d.userData.played, ::toast) }))
                                }
                            }, onFocus = { if (it) actionKey = "more" })
                        }
                        ActionCaption(caption(actionKey))
                    }
                }
            }
            item("cast") { TvCastRow(d, navigator) }
            item("similar") { TvSimilarRow(state.similar, navigator) }
        }
        TvMenuOverlay(menu, onDismiss = { menu = null })
    }
}

// ------------------------------------------------------------------ serie og sesong

/**
 * Serie- og sesongsiden som på Apple TV (TVShowPage): «SERIE» og sesongene i en glasskapsel øverst, tittelkunst og
 * omtalen til det som har fokus, en rad med 16:9-kort (sesongen selv først, så episodene), runde handlinger for kortet
 * som sist hadde fokus, «Aktivitet fra deg», og lenger ned rollelisten og «Mer som dette».
 */
@Composable
private fun TvShowPage(d: ItemDetail, state: TvDetailViewModel.State, vm: TvDetailViewModel, navigator: TvNavigator) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    var currentId by remember(d.id) { mutableStateOf<String?>(null) }
    var actionKey by remember { mutableStateOf<String?>(null) }
    var menu by remember { mutableStateOf<List<TvMenuOption>?>(null) }
    val seasonFocus = remember { FocusRequester() }
    val nextFocus = remember { FocusRequester() }
    val episodeRow = rememberLazyListState()
    fun toast(text: String) = Toast.makeText(context, text, Toast.LENGTH_LONG).show()

    val show = state.show ?: d
    val episodes = state.episodes
    val current = currentId?.let { id -> episodes.firstOrNull { it.id == id } }
    val selectedSeason = state.seasons.firstOrNull { it.id == state.seasonId } ?: if (d.type == ItemType.SEASON) d.toSummaryItem() else null
    val seasonTitle = selectedSeason?.let { s ->
        s.title.takeIf { it.isNotBlank() } ?: s.seasonNumber?.let { if (it == 0) "Ekstramateriale" else "Sesong $it" } ?: "Sesong"
    } ?: "Episoder"
    val nextInSeason: ItemSummary? = (d.nextUp ?: state.show?.nextUp)?.let { n -> episodes.firstOrNull { it.id == n.id } }
        ?: episodes.firstOrNull { !it.userData.played } ?: episodes.firstOrNull()
    val target = current ?: nextInSeason
    val inProgress = episodes.any { it.userData.played || it.userData.isResumable }
    val defaultEpisodeId = nextInSeason?.id?.takeIf { inProgress }
    val isPlayed = current?.userData?.played ?: (episodes.isNotEmpty() && episodes.all { it.userData.played })
    val backdrop = selectedSeason?.backdropUrl?.let { Skjold.graph.urls.image(it, 1920) } ?: heroBackdrop(d)

    // Fokus: neste episode når sesongen er påbegynt, ellers sesongkortet (bare første gang; et sesongbytte lar fokus
    // bli stående på sesongbrikken).
    var autoFocused by remember(d.id) { mutableStateOf(false) }
    LaunchedEffect(state.episodesLoaded, state.seasonId) {
        if (!state.episodesLoaded || autoFocused) return@LaunchedEffect
        autoFocused = true
        val index = episodes.indexOfFirst { it.id == defaultEpisodeId }
        if (index >= 0) episodeRow.scrollToItem(index + 1)
        delay(80)
        if (currentId == null) runCatching { if (index >= 0) nextFocus.requestFocus() else seasonFocus.requestFocus() }
    }

    fun play(episode: ItemSummary?, fromStart: Boolean) {
        val ep = episode ?: if (fromStart) episodes.firstOrNull() else nextInSeason
        ep ?: return
        navigator.play(ep.id, if (fromStart) 0.0 else ep.userData.position.takeIf { ep.userData.isResumable })
    }

    fun caption(key: String?): String {
        val code = target?.dotCode()?.let { " $it" } ?: ""
        return when (key) {
            "play" -> {
                val t = target ?: return "Spill av"
                if (t.userData.isResumable) {
                    formatRemaining(t.userData.position, t.runtime)?.let { "Fortsett$code · $it" } ?: "Fortsett$code"
                } else {
                    "Spill av$code"
                }
            }
            "restart" -> if (current == null) "Start sesongen på nytt" else "Start$code på nytt"
            "favorite" -> if (show.userData.favorite) "Fjern serien fra favoritter" else "Legg serien til i favoritter"
            "party" -> "Se sammen"
            "played" -> {
                val what = if (current == null) "sesongen" else "episoden"
                if (isPlayed) "Merk $what som usett" else "Merk $what som sett"
            }
            "more" -> "Mer"
            else -> " "
        }
    }

    Box(Modifier.fillMaxSize()) {
        TvBackdrop(backdrop)
        LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(25.dp), contentPadding = PaddingValues(bottom = 45.dp)) {
            item("top") {
                Column(Modifier.fillMaxWidth().entranceOnce()) {
                    // «SERIE» og sesongene.
                    Row(
                        Modifier.padding(start = TvChrome.rail, top = 24.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Box(
                            Modifier
                                .border(1.dp, TvColors.accentLight.copy(alpha = 0.5f), CircleShape)
                                .padding(horizontal = 9.dp, vertical = 5.dp),
                        ) { Text("SERIE", style = tvMono(9.5.sp, tracking = 0.1.em), color = TvColors.accentLight) }
                        if (state.seasons.size > 1) {
                            Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 6.dp).padding(end = TvChrome.trailing)) {
                                TvPillGroup {
                                    state.seasons.forEach { s ->
                                        TvPillButton(
                                            s.title.ifBlank { s.seasonNumber?.let { "Sesong $it" } ?: "Sesong" },
                                            selected = s.id == state.seasonId,
                                            onClick = {
                                                if (s.id != state.seasonId) {
                                                    currentId = null
                                                    vm.selectSeason(s.id)
                                                }
                                            },
                                            fontSize = 11.5.sp,
                                        )
                                    }
                                }
                            }
                        } else {
                            Text(seasonTitle, style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.SemiBold), color = Color.White.copy(alpha = 0.85f))
                        }
                    }

                    // Tittelkunst og omtalen til det som har fokus.
                    Box(Modifier.fillMaxWidth().height(205.dp).padding(start = TvChrome.rail, end = TvChrome.trailing), contentAlignment = Alignment.BottomStart) {
                        AnimatedContent(
                            targetState = current?.id ?: "season",
                            transitionSpec = { fadeIn(tween(300)) togetherWith fadeOut(tween(200)) },
                            label = "show-info",
                        ) { key ->
                            val ep = episodes.firstOrNull { it.id == key }
                            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                TvLogoOrTitle(
                                    (d.logoUrl ?: state.show?.logoUrl)?.let { Skjold.graph.urls.image(it, 800) } ?: heroLogo(d),
                                    d.showTitle ?: show.title,
                                    height = 75.dp,
                                    maxWidth = 300.dp,
                                    style = tvSora(34.sp),
                                )
                                if (ep != null) {
                                    Text(ep.episodeTitle(), style = TextStyle(fontFamily = TvSora, fontSize = 17.sp, fontWeight = FontWeight.Bold), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    TvEpisodeMetaLine(ep, ep.premiereDate)
                                    OverviewText(ep.overview)
                                } else {
                                    Text(seasonTitle, style = tvSora(17.sp), color = Color.White)
                                    SeasonMeta(episodes, selectedSeason?.year ?: show.year, show)
                                    OverviewText(selectedSeason?.overview ?: d.overview ?: state.show?.overview)
                                }
                            }
                        }
                    }

                    // Sesongkortet og episodene.
                    if (!state.episodesLoaded) {
                        Box(Modifier.height(150.dp).padding(start = TvChrome.rail), contentAlignment = Alignment.CenterStart) {
                            Text("Laster …", style = TextStyle(fontFamily = TvSora, fontSize = 12.sp), color = Color.White.copy(alpha = 0.6f))
                        }
                    } else {
                        LazyRow(
                            state = episodeRow,
                            contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 13.dp, bottom = 13.dp),
                            horizontalArrangement = Arrangement.spacedBy(17.dp),
                        ) {
                            item("season") {
                                TvArtCard(
                                    selectedSeason ?: d,
                                    onClick = { play(null, false) },
                                    style = TvCardStyle.Thumb,
                                    imageUrl = selectedSeason?.let { TvImg.thumb(it) } ?: TvImg.thumb(d),
                                    title = seasonTitle,
                                    caption = nextInSeason?.dotCode()?.let { (if (nextInSeason.userData.isResumable) "Fortsett " else "Spill av ") + it },
                                    extra = null,
                                    focusRequester = seasonFocus,
                                    onFocus = { currentId = null },
                                    overlay = {
                                        TvCardTag(seasonTitle, Modifier.align(Alignment.TopEnd).padding(6.dp), prominent = true)
                                        Box(
                                            Modifier
                                                .align(Alignment.BottomStart)
                                                .padding(7.dp)
                                                .size(29.dp)
                                                .tvGlass(CircleShape, tint = Color.Black.copy(alpha = 0.2f)),
                                            contentAlignment = Alignment.Center,
                                        ) { TvIcon(Icons.Rounded.PlayArrow, Color.White, Modifier.size(16.dp)) }
                                    },
                                )
                            }
                            itemsIndexed(episodes, key = { _, ep -> ep.id }) { _, ep ->
                                TvArtCard(
                                    ep,
                                    onClick = { play(ep, false) },
                                    style = TvCardStyle.Thumb,
                                    badge = ep.episodeNumber?.let { "E$it" } ?: "Ekstra",
                                    title = ep.episodeTitle(),
                                    caption = if (ep.userData.isResumable) formatRemaining(ep.userData.position, ep.runtime)
                                    else listOfNotNull(formatRuntime(ep.runtime), formatShortDate(ep.premiereDate)).joinToString(" · ").ifBlank { null },
                                    extra = null,
                                    focusRequester = if (ep.id == defaultEpisodeId) nextFocus else null,
                                    onFocus = { currentId = ep.id },
                                    onLongClick = { vm.setPlayed(ep.id, !ep.userData.played, ::toast) },
                                )
                            }
                        }
                    }

                    // Runde handlinger for kortet som sist hadde fokus.
                    Column(Modifier.padding(start = TvChrome.rail, end = TvChrome.trailing, top = 1.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            TvCircleButton(
                                if (target?.userData?.isResumable == true) Icons.Rounded.PlayCircle else Icons.Rounded.PlayArrow, caption("play"),
                                { play(current, false) }, onFocus = { if (it) actionKey = "play" },
                            )
                            TvCircleButton(Icons.Rounded.Replay, caption("restart"), { play(current, true) }, onFocus = { if (it) actionKey = "restart" })
                            TvCircleButton(
                                if (show.userData.favorite) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder, caption("favorite"),
                                { vm.toggleFavorite(::toast) }, onFocus = { if (it) actionKey = "favorite" },
                            )
                            TvCircleButton(
                                if (isPlayed) Icons.Rounded.CheckCircle else Icons.Rounded.Check, caption("played"),
                                { vm.setPlayed(current?.id ?: state.seasonId ?: d.id, !isPlayed, ::toast) },
                                onFocus = { if (it) actionKey = "played" },
                            )
                            TvCircleButton(Icons.Rounded.Group, "Se sammen", { startParty(current ?: show, navigator, scope, ::toast) }, onFocus = { if (it) actionKey = "party" })
                            TvCircleButton(Icons.Rounded.MoreHoriz, "Mer", {
                                menu = buildList {
                                    current?.let { ep -> add(TvMenuOption("Om episoden", { navigator.detail(ep.id) })) }
                                    val showId = d.showId
                                    if (d.type == ItemType.SEASON && showId != null) add(TvMenuOption("Gå til serien", { navigator.detail(showId) }))
                                    if (d.type == ItemType.SHOW && selectedSeason != null) add(TvMenuOption("Åpne ${seasonTitle.lowercase()}", { navigator.detail(selectedSeason.id) }))
                                    if (session.isAdmin) add(TvMenuOption("Oppdater metadata", { vm.refreshMetadata(current?.id ?: d.id, ::toast) }))
                                }
                            }, onFocus = { if (it) actionKey = "more" })
                        }
                        ActionCaption(caption(actionKey), size = 12f, alpha = 0.7f)
                    }

                    // «Aktivitet fra deg».
                    Row(Modifier.padding(start = TvChrome.rail, end = TvChrome.trailing, top = 11.dp), verticalAlignment = Alignment.CenterVertically) {
                        val user = session.user
                        if (user != null) TvAvatar(user.displayName, user.avatarUrl, user.avatar, 23.dp)
                        Spacer(Modifier.width(8.dp))
                        Text("Aktivitet fra deg", style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.SemiBold), color = Color.White)
                        activitySummary(episodes, seasonTitle)?.let {
                            Spacer(Modifier.width(8.dp))
                            Text(it, style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = 0.6f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
            item("cast") { Box(Modifier.padding(top = 20.dp)) { TvCastRow(d, navigator) } }
            item("similar") { TvSimilarRow(state.similar, navigator) }
        }
        TvMenuOverlay(menu, onDismiss = { menu = null })
    }
}

@Composable
private fun OverviewText(text: String?) {
    if (text.isNullOrBlank()) return
    Text(text, style = TextStyle(fontFamily = TvSora, fontSize = TvChrome.body), color = Color.White.copy(alpha = 0.82f), maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 530.dp))
}

/** «8 episoder · 2024 · [15] · ★ 8,1 · ✓ Sett» */
@Composable
private fun SeasonMeta(episodes: List<ItemSummary>, year: Int?, show: ItemDetail) {
    val style = TextStyle(fontFamily = TvSora, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val color = Color.White.copy(alpha = 0.86f)
    val count = episodes.size
    val seen = episodes.count { it.userData.played }
    Row(horizontalArrangement = Arrangement.spacedBy(11.dp), verticalAlignment = Alignment.CenterVertically) {
        if (count > 0) Text(if (count == 1) "1 episode" else "$count episoder", style = style, color = color)
        year?.let { Text(it.toString(), style = style, color = color) }
        show.officialRating?.takeIf { it.isNotBlank() }?.let { TvAgeBadge(it) }
        show.rating?.takeIf { it > 0 }?.let { r ->
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.tv.material3.LocalTextStyle provides style,
                androidx.tv.material3.LocalContentColor provides color,
            ) { TvRatingChip(r) }
        }
        if (count > 0 && seen == count) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                TvIcon(Icons.Rounded.Check, TvColors.played, Modifier.size(13.dp))
                Spacer(Modifier.width(3.dp))
                Text("Sett", style = style, color = TvColors.played)
            }
        }
    }
}

/** «Sett 3 av 8 episoder · midt i S1 · E4 · sist sett 12. nov. 2026» */
private fun activitySummary(episodes: List<ItemSummary>, seasonTitle: String): String? {
    if (episodes.isEmpty()) return null
    val seen = episodes.count { it.userData.played }
    val parts = mutableListOf<String>()
    parts += when (seen) {
        0 -> "Ingenting sett i ${seasonTitle.lowercase()} ennå"
        episodes.size -> "Du har sett hele ${seasonTitle.lowercase()}"
        else -> "Sett $seen av ${episodes.size} episoder"
    }
    episodes.firstOrNull { it.userData.isResumable }?.dotCode()?.let { parts += "midt i $it" }
    episodes.mapNotNull { it.userData.lastPlayedAt }.maxOrNull()?.let { formatShortDate(it) }?.let { parts += "sist sett $it" }
    return parts.joinToString(" · ")
}

// ------------------------------------------------------------------ person

@Composable
fun TvPersonScreen(id: String, navigator: TvNavigator) {
    val vm: AsyncViewModel<no.skjold.core.model.PersonDetail> = viewModel(key = "tv-person-$id") { AsyncViewModel { Skjold.graph.repo.person(id) } }
    val state by vm.state.collectAsStateWithLifecycle()
    when (val s = state) {
        is Async.Loading -> CenterText("Laster …")
        is Async.Failure -> TvError(s.message) { vm.reload() }
        is Async.Success -> {
            val p = s.value
            LazyVerticalGrid(
                columns = GridCells.FixedSize(TvChrome.posterWidth),
                contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 40.dp, bottom = 40.dp),
                horizontalArrangement = Arrangement.spacedBy(22.dp),
                verticalArrangement = Arrangement.spacedBy(25.dp),
                modifier = Modifier.fillMaxSize().background(TvColors.background),
            ) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(p.name, style = tvSora(30.sp), color = Color.White)
                        p.knownFor?.let { Text(it, style = TextStyle(fontFamily = TvSora, fontSize = 14.sp, fontWeight = FontWeight.SemiBold), color = Color.White.copy(alpha = 0.6f)) }
                        p.biography?.let { Text(it, style = TextStyle(fontFamily = TvSora, fontSize = 13.sp), color = Color.White.copy(alpha = 0.75f), maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 700.dp)) }
                    }
                }
                // Samme tittel kan stå to ganger (to roller): ID + plass for dubletten, så alle vises og ingen nøkler kolliderer.
                val keys = tvUniqueKeys(p.items.map { it.id })
                items(p.items.size, key = { keys[it] }) { index ->
                    val item = p.items[index]
                    TvArtCard(item, onClick = { navigator.detail(item.id) }, width = null, caption = item.role ?: item.year?.toString())
                }
            }
        }
    }
}

/** Tynn strek med «SKUESPILLERE» skrevet oppover, mellom teamet og rollelisten i «Skuespillere og team». */
@Composable
fun TvCreditDivider(height: Dp = 80.dp) {
    Row(
        Modifier.height(height).padding(horizontal = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.width(1.dp).fillMaxHeight().background(Color.White.copy(alpha = 0.16f)))
        Box(Modifier.width(12.dp).fillMaxHeight(), contentAlignment = Alignment.Center) {
            Text(
                "SKUESPILLERE",
                style = tvMono(8.5.sp, tracking = 0.18.em),
                color = Color.White.copy(alpha = 0.5f),
                maxLines = 1,
                softWrap = false,
                modifier = Modifier.wrapContentSize(unbounded = true).graphicsLayer { rotationZ = -90f },
            )
        }
    }
}
