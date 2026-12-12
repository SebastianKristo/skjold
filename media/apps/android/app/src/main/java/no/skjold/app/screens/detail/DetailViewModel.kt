package no.skjold.app.screens.detail

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.api.DetailEndpoints
import no.skjold.core.model.ArrEpisode
import no.skjold.core.model.Credit
import no.skjold.core.model.ItemExtra
import no.skjold.core.model.ItemPatch
import no.skjold.core.model.UserRatingBody
import no.skjold.core.model.BaseItem
import no.skjold.core.model.EpisodeRef
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.Quality

data class DetailUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val offline: Boolean = false,
    val detail: ItemDetail? = null,
    val seasons: List<ItemSummary> = emptyList(),
    val selectedSeasonId: String? = null,
    val episodes: List<ItemSummary> = emptyList(),
    val episodesLoading: Boolean = false,
    val similar: List<ItemSummary> = emptyList(),
    val busy: Boolean = false,
    val message: String? = null,
    /** «Manglende episoder» from Sonarr (docs/ARR.md) – only for shows with a tvdb id when Sonarr is set up. */
    val missing: List<ArrEpisode> = emptyList(),
    val missingTvdbId: Long? = null,
    val missingBusy: Set<String> = emptySet(),
    val missingRequested: Set<String> = emptySet(),
    /** «Trailere og ekstra» (filmer og serier). */
    val extras: List<ItemExtra> = emptyList(),
    /** Brukerens egen vurdering, 1–10 (null = ikke vurdert). */
    val userRating: Int? = null,
    /** «Mer fra <studio>». */
    val studioName: String? = null,
    val studioItems: List<ItemSummary> = emptyList(),
    /** «Mer med <skuespiller>»: den første av de tre øverste i rollelisten som er med i noe annet i biblioteket. */
    val moreWith: Credit? = null,
    val moreWithItems: List<ItemSummary> = emptyList(),
)

/** Så gammel kan detaljsiden være før den hentes på nytt når du kommer tilbake til den. */
private const val DETAIL_REFRESH_MS = no.skjold.core.repo.SkjoldRepository.CACHE_TTL_MS

class DetailViewModel(private val id: String) : ViewModel() {
    private val graph = Skjold.graph
    private val repo = graph.repo
    private val _state = MutableStateFlow(DetailUiState())
    val state: StateFlow<DetailUiState> = _state.asStateFlow()
    private var episodesJob: Job? = null
    /** Sesongen episodene hentes for, og i hvilken runde av [load]: samme sesong i samme runde hentes ikke to ganger. */
    private var episodesKey: Pair<String, Int>? = null
    private var loadRound = 0
    /** Når lastingen som ga siden som vises, startet (0 = ikke lastet fra serveren ennå). */
    private var loadStartedAt = 0L
    private var loadJob: Job? = null
    /** Runden «Manglende episoder» sist ble hentet i (én gang per runde, ikke både for bufferen og svaret). */
    private var missingRound = -1

    init {
        load()
    }

    /**
     * Tilbake til siden (fra spilleren, en person, en annen tittel …): hent på nytt i stillhet bare når noe er spilt av
     * eller endret siden siden ble lastet, eller når den er over ett minutt gammel.
     */
    fun refreshOnReturn() {
        if (_state.value.detail == null || loadJob?.isActive == true) return
        val now = System.currentTimeMillis()
        // loadStartedAt = 0: siden kom fra bufferen eller nedlastingene uten at serveren svarte – prøv igjen.
        if (loadStartedAt == 0L || now - loadStartedAt > DETAIL_REFRESH_MS || repo.lastChangeAt >= loadStartedAt) {
            load(silent = true)
        }
    }

    fun load(silent: Boolean = false) {
        val round = ++loadRound
        val startedAt = System.currentTimeMillis()
        loadJob = viewModelScope.launch {
            // Ferskt svar i bufferen (du var nettopp her): vis det med en gang, og hent på nytt i bakgrunnen.
            val cached = if (_state.value.detail == null) repo.cachedItem(id) else null
            if (!silent && cached == null) _state.update { it.copy(loading = true, error = null) }
            try {
                // Alt starter samtidig: selve siden, «Lignende» og (for en kjent sesong) episodene.
                val detailAsync = async { runCatching { repo.item(id) } }
                val similarAsync = async { repo.similar(id) }
                if (cached == null && repo.isKnownSeason(id)) {
                    _state.update { it.copy(selectedSeasonId = id) }
                    loadEpisodes(id, round)
                }
                if (cached != null) applyDetail(cached, round)
                val detail = detailAsync.await().getOrThrow()
                loadStartedAt = startedAt
                applyDetail(detail, round)
                _state.update { it.copy(similar = similarAsync.await()) }
                loadExtras(detail)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (cached != null) {
                    // Bufferen vises allerede; feilen skjules som ved en stille omlasting.
                    _state.update { it.copy(loading = false) }
                    return@launch
                }
                val offlineDetail = graph.downloads.readDetail(id)
                if (offlineDetail != null) {
                    applyDetail(offlineDetail)
                    _state.update { it.copy(offline = true) }
                } else if (!silent) {
                    _state.update { it.copy(loading = false, error = e.userMessage(), offline = e is java.io.IOException) }
                }
            }
        }
    }

    private suspend fun applyDetail(detail: ItemDetail, round: Int = loadRound) {
        _state.update { it.copy(loading = false, error = null, detail = detail) }
        when (detail.type) {
            ItemType.SHOW -> {
                val seasons = detail.seasons ?: repo.cachedChildren(detail.id)
                    ?: runCatching { repo.children(detail.id) }.getOrDefault(emptyList())
                val keep = _state.value.selectedSeasonId?.takeIf { sel -> seasons.any { it.id == sel } }
                // Default: season of the next-up episode, else the first season.
                val initial = keep ?: detail.nextUp?.seasonId?.takeIf { sid -> seasons.any { it.id == sid } } ?: seasons.firstOrNull { (it.seasonNumber ?: 0) > 0 }?.id ?: seasons.firstOrNull()?.id
                _state.update { it.copy(seasons = seasons) }
                if (initial != null) {
                    _state.update { it.copy(selectedSeasonId = initial) }
                    loadEpisodes(initial, round)
                }
                if (missingRound != round) {
                    missingRound = round
                    loadMissing(detail)
                }
            }
            ItemType.SEASON -> {
                _state.update { it.copy(selectedSeasonId = detail.id) }
                loadEpisodes(detail.id, round)
            }
            else -> Unit
        }
    }

    private val detailApi get() = DetailEndpoints.of(graph.apiClient)

    /**
     * Det iPhone-siden viser i tillegg: brukerens vurdering, «Trailere og ekstra», «Mer fra <studio>» og
     * «Mer med <skuespiller>» (som `loadPhoneExtras` i iOS-appen). Feil her skjuler bare radene.
     */
    private fun loadExtras(detail: ItemDetail) {
        viewModelScope.launch {
            val rating = runCatching { detailApi.userRating(detail.id).rating?.let { Math.round(it).toInt() } }.getOrNull()
            _state.update { it.copy(userRating = rating) }
            if (detail.type != ItemType.MOVIE && detail.type != ItemType.SHOW) return@launch
            val extras = runCatching { detailApi.extras(detail.id) }.getOrDefault(emptyList())
            _state.update { it.copy(extras = extras) }
            val studio = detail.studios.firstOrNull()?.takeIf { it.isNotBlank() }
            if (studio != null) {
                val query = no.skjold.core.repo.ItemsQuery(types = listOf(detail.type), sort = "rating", order = "desc", limit = 21)
                    .toMap() + ("studio" to studio)
                val items = runCatching { graph.api.items(query).items }.getOrDefault(emptyList())
                    .filter { it.id != detail.id }.take(20)
                _state.update { it.copy(studioName = studio, studioItems = items) }
            }
            for (credit in detail.cast.take(3)) {
                val person = runCatching { repo.person(credit.personId) }.getOrNull() ?: continue
                val items = person.items
                    .filter { it.id != detail.id && (it.type == ItemType.MOVIE || it.type == ItemType.SHOW) }
                    .distinctBy { it.id }
                if (items.isNotEmpty()) {
                    _state.update { it.copy(moreWith = credit, moreWithItems = items) }
                    break
                }
            }
        }
    }

    /** 1–5 stjerner (serveren lagrer 1–10, 2 per stjerne); null fjerner vurderingen. */
    fun setRating(stars: Int?) {
        val d = _state.value.detail ?: return
        launchAction {
            detailApi.setUserRating(d.id, UserRatingBody(stars?.let { it * 2 } ?: 0))
            repo.invalidateCache()
            _state.update { it.copy(userRating = stars?.let { s -> s * 2 }) }
        }
    }

    /** «Rediger metadata»: lagrer de endrede feltene og viser siden med de nye verdiene. */
    fun updateMetadata(patch: ItemPatch, done: String, onSaved: () -> Unit, onError: (String) -> Unit) {
        viewModelScope.launch {
            try {
                val updated = detailApi.updateItem(id, patch)
                repo.invalidateCache()
                _state.update { it.copy(detail = updated, message = done) }
                onSaved()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                onError(e.userMessage())
            }
        }
    }

    fun selectSeason(seasonId: String) {
        _state.update { it.copy(selectedSeasonId = seasonId) }
        loadEpisodes(seasonId, round = -1)
    }

    /**
     * Episodene i [seasonId]: fra bufferen med en gang når de er ferske, og alltid fra serveren. Samme sesong i samme
     * [round] hentes bare én gang (bufferen og svaret fra serveren gir begge et kall hit). [round] = -1 henter alltid.
     */
    private fun loadEpisodes(seasonId: String, round: Int) {
        val key = seasonId to round
        if (round >= 0 && episodesKey == key) return
        episodesKey = key
        episodesJob?.cancel()
        repo.cachedChildren(seasonId)?.let { cached -> _state.update { it.copy(episodes = cached, episodesLoading = false) } }
        episodesJob = viewModelScope.launch {
            _state.update { it.copy(episodesLoading = it.episodes.isEmpty()) }
            val episodes = runCatching { repo.children(seasonId) }.getOrNull()
            _state.update { it.copy(episodes = episodes ?: it.episodes, episodesLoading = false) }
        }
    }

    private fun loadMissing(detail: ItemDetail) {
        val tvdb = detail.externalIds.tvdb ?: return
        if (graph.session.current.arr?.sonarr != true) return
        viewModelScope.launch {
            val show = runCatching { repo.arrShow(tvdb) }.getOrNull() ?: return@launch
            _state.update { it.copy(missing = show.missingEpisodes(), missingTvdbId = tvdb) }
        }
    }

    /** «Last ned» for one or all missing episodes. */
    fun requestMissing(episodes: List<ArrEpisode>, done: (ArrRequestText) -> String) {
        val tvdb = _state.value.missingTvdbId ?: return
        val keys = episodes.map { it.code }.toSet()
        if (keys.isEmpty()) return
        _state.update { it.copy(missingBusy = it.missingBusy + keys) }
        viewModelScope.launch {
            try {
                val request = repo.requestEpisodes(tvdb, episodes.map { EpisodeRef(it.seasonNumber, it.episodeNumber) })
                _state.update {
                    it.copy(
                        missingRequested = it.missingRequested + keys,
                        message = done(ArrRequestText(no.skjold.core.util.ArrLabels.requestCreated(request), keys.size)),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(message = e.userMessage()) }
            } finally {
                _state.update { it.copy(missingBusy = it.missingBusy - keys) }
            }
        }
    }

    fun togglePlayed() {
        val d = _state.value.detail ?: return
        launchAction {
            val ud = repo.setPlayed(d.id, !d.userData.played)
            _state.update { s -> s.copy(detail = s.detail?.copy(userData = ud)) }
            if (d.type == ItemType.SHOW || d.type == ItemType.SEASON) load(silent = true)
        }
    }

    fun toggleFavorite() {
        val d = _state.value.detail ?: return
        launchAction {
            val ud = repo.setFavorite(d.id, !d.userData.favorite)
            _state.update { s -> s.copy(detail = s.detail?.copy(userData = ud)) }
        }
    }

    fun toggleEpisodePlayed(episode: ItemSummary) {
        launchAction {
            val ud = repo.setPlayed(episode.id, !episode.userData.played)
            _state.update { s -> s.copy(episodes = s.episodes.map { if (it.id == episode.id) it.copy(userData = ud) else it }) }
        }
    }

    fun refreshMetadata(done: String) {
        launchAction {
            val d = repo.refreshMetadata(id)
            _state.update { it.copy(detail = d, message = done) }
        }
    }

    fun identify(tmdbId: Long, done: String) {
        launchAction {
            val d = repo.identify(id, tmdbId)
            _state.update { it.copy(detail = d, message = done) }
            load(silent = true)
        }
    }

    fun detectSegments(done: String) {
        launchAction {
            repo.detectSegments(id)
            _state.update { it.copy(message = done) }
        }
    }

    fun download(item: BaseItem, quality: Quality, done: (Int) -> String) {
        launchAction {
            val count = graph.downloadManager.download(item, quality.id)
            _state.update { it.copy(message = done(count)) }
        }
    }

    fun deleteDownload(itemId: String) {
        viewModelScope.launch { graph.downloadManager.delete(itemId) }
    }

    fun consumeMessage() = _state.update { it.copy(message = null) }

    fun showMessage(message: String) = _state.update { it.copy(message = message) }

    /**
     * «Se sammen» med [item] (serier og sesonger: neste episode). Er du vert i et rom, vises den der; i et
     * «Alle stemmer»-rom foreslås den; ellers åpnes et nytt rom. [onRoom] får romkoden.
     */
    fun watchTogether(item: BaseItem, texts: PartyTexts, onRoom: (String) -> Unit) = launchAction {
        val party = no.skjold.core.Skjold.graph.party
        val target = party.playableFor(item.id, item.type) ?: throw IllegalStateException(texts.noEpisode)
        val active = party.active.value
        val room = active?.state?.value?.room
        when {
            active != null && room != null && room.isVote -> {
                active.suggest(target)
                _state.update { it.copy(message = texts.suggested) }
                onRoom(active.code)
            }
            active != null && room != null && room.isHost -> {
                val r = active.setItem(target)
                _state.update { it.copy(message = texts.nowShowing(r.item?.displayTitle ?: item.title)) }
                onRoom(active.code)
            }
            else -> onRoom(party.create(no.skjold.core.party.PartyMode.HOST, target).code)
        }
    }

    private fun launchAction(block: suspend () -> Unit) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true) }
            try {
                block()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(message = e.userMessage()) }
            } finally {
                _state.update { it.copy(busy = false) }
            }
        }
    }
}

/** Tekster for «Se sammen» fra detaljsiden (strengressurser leses i komposisjonen). */
class PartyTexts(val noEpisode: String, val suggested: String, val nowShowing: (String) -> String)

/** Server text for a created request + how many episodes it covered. */
data class ArrRequestText(val serverText: String, val count: Int)
