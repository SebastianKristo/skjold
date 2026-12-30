package no.skjold.app.screens.detail

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import no.skjold.app.R
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.components.ErrorBox
import no.skjold.core.Skjold
import no.skjold.core.download.OfflineItem
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemType

/**
 * Detaljsiden (film, serie, sesong og episode). Telefon: kortet med bildet øverst og fargefeltet bak (DetailPhone.kt,
 * som iPhone); nettbrett (600 dp og bredere): iPad-oppsettet (DetailPad.kt). Menyene, arkene og dialogene er
 * Material 3 Expressive.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun DetailScreen(id: String, navigator: Navigator) {
    val vm: DetailViewModel = viewModel(key = "detail-$id") { DetailViewModel(id) }
    val state by vm.state.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val isTablet = LocalConfiguration.current.screenWidthDp >= 600

    LaunchedEffect(state.message) {
        state.message?.let {
            snackbar.showSnackbar(it)
            vm.consumeMessage()
        }
    }
    // Oppdater fremdrift og sett-status når du kommer tilbake fra spilleren (eller noe er endret, eller siden er over
    // ett minutt gammel). Ellers vises siden som den var, uten et nytt kall.
    LaunchedEffect(Unit) { vm.refreshOnReturn() }

    Box(Modifier.fillMaxSize().background(if (isTablet) ArtworkTint.base else Plex.statusZone)) {
        val detail = state.detail
        when {
            detail != null -> DetailContent(detail, state, vm, navigator, isTablet)
            state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                LoadingIndicator(color = MaterialTheme.colorScheme.primary)
            }
            else -> Box(Modifier.fillMaxSize()) {
                ErrorBox(state.error ?: "", offline = state.offline, onRetry = { vm.load() })
                DetailCircleButton(
                    Icons.AutoMirrored.Rounded.KeyboardArrowLeft, stringResource(R.string.back), { navigator.back() },
                    Modifier.statusBarsPadding().padding(start = 16.dp, top = 16.dp),
                )
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp))
        if (state.busy) {
            LoadingIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 18.dp)
                    .size(40.dp),
            )
        }
    }
}

/** Nedlastingene i [list] for [ids], per id (den første vinner, som før). */
private fun pageDownloads(list: List<OfflineItem>, ids: Set<String>): Map<String, OfflineItem> = buildMap {
    for (o in list) if (o.itemId in ids && !containsKey(o.itemId)) put(o.itemId, o)
}

/** Arkene og dialogene på detaljsiden. */
internal enum class DetailSheet {
    None, Quality, QualityAll, QualitySeason, Identify, Segments, DeleteDownload, MediaInfo, Metadata, Credits, SeasonPicker, EpisodePicker,
}

internal data class DetailTexts(
    val refreshed: String,
    val matched: String,
    val detectQueued: String,
)

/** Alt telefon- og nettbrettoppsettet trenger: siden, tilstanden og handlingene. */
internal class DetailUi(
    val detail: ItemDetail,
    val state: DetailUiState,
    val vm: DetailViewModel,
    val navigator: Navigator,
    val offline: OfflineItem?,
    /** Nedlastingene for denne siden (tittelen og episodene), per element-id. */
    val downloads: Map<String, OfflineItem>,
    val isAdmin: Boolean,
    val partyLabel: String,
    val texts: DetailTexts,
    val onSheet: (DetailSheet) -> Unit,
    val openDisc: () -> Unit,
    val onParty: () -> Unit,
    private val openUrl: (String) -> Unit,
) {
    /** Spiller [item]: fra start, fra der du slapp (påbegynt) eller fra begynnelsen; den lokale kopien når den finnes. */
    fun play(item: BaseItem, fromStart: Boolean) {
        if (item.id == detail.id && detail.mediaSources.any { it.container == "dvd" }) return openDisc()
        val ud = item.userData
        val start = if (fromStart) 0.0 else ud.position.takeIf { ud.isResumable }
        val local = Skjold.graph.downloads.completed(item.id) != null
        navigator.play(item.id, start, local)
    }

    fun playMain() {
        playTarget(detail, state)?.let { play(it, fromStart = false) }
    }

    val hasTrailer: Boolean get() = state.extras.any { it.kind == "trailer" } || !detail.trailerUrl.isNullOrBlank()

    /** En lokal trailer spilles i spilleren, ellers åpnes lenken. */
    fun playTrailer() {
        val local = state.extras.firstOrNull { it.kind == "trailer" }
        if (local != null) navigator.play(local.id) else detail.trailerUrl?.let(openUrl)
    }

    /** Last ned-knappen (filmer og episoder): velg kvalitet, gå til nedlastingene mens den lastes, slett når den er ferdig. */
    fun downloadTapped() {
        val o = offline
        when {
            o == null || o.status == "failed" -> onSheet(DetailSheet.Quality)
            o.isCompleted -> onSheet(DetailSheet.DeleteDownload)
            else -> navigator.downloads()
        }
    }

    fun offlineFor(id: String): OfflineItem? = downloads[id]
}

@Composable
private fun DetailContent(detail: ItemDetail, state: DetailUiState, vm: DetailViewModel, navigator: Navigator, isTablet: Boolean) {
    val context = LocalContext.current
    val graph = Skjold.graph
    val session by graph.session.state.collectAsStateWithLifecycle()
    // Bare nedlastingene som hører til siden (tittelen og episodene som vises), som et oppslag per id. Nedlasteren
    // melder fremdrift flere ganger i sekundet; andre titler som lastes ned, tegner da ikke hele siden på nytt.
    val relevantIds = remember(detail.id, state.episodes) {
        buildSet {
            add(detail.id)
            state.episodes.forEach { add(it.id) }
        }
    }
    val downloadsFlow = remember(relevantIds) {
        graph.downloads.items
            .map { list -> pageDownloads(list, relevantIds) }
            .distinctUntilChanged()
    }
    val downloads by downloadsFlow.collectAsStateWithLifecycle(
        initialValue = remember(relevantIds) { pageDownloads(graph.downloads.items.value, relevantIds) },
    )
    val offline: OfflineItem? = downloads[detail.id]
    var sheet by rememberSaveable { mutableStateOf(DetailSheet.None) }

    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    fun requestNotificationsIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    // «Se sammen»: vis i rommet du er vert for, foreslå i et «Alle stemmer»-rom, eller start et nytt.
    val activeParty by graph.party.active.collectAsStateWithLifecycle()
    val partyRoom = activeParty?.state?.collectAsStateWithLifecycle()?.value?.room
    val partyLabel = stringResource(
        when {
            partyRoom?.isVote == true -> R.string.party_suggest_in_room
            partyRoom?.isHost == true -> R.string.party_show_in_room
            else -> R.string.party_start_with_this
        },
    )
    val nowShowingTemplate = stringResource(R.string.party_now_showing, "%s")
    val partyTexts = PartyTexts(
        noEpisode = stringResource(R.string.party_no_episode),
        suggested = stringResource(R.string.party_suggested),
        nowShowing = { title -> nowShowingTemplate.replace("%s", title) },
    )
    val texts = DetailTexts(
        refreshed = stringResource(R.string.metadata_refreshed),
        matched = stringResource(R.string.match_updated),
        detectQueued = stringResource(R.string.segments_detect_queued),
    )

    val dvd = detail.mediaSources.firstOrNull { it.container == "dvd" }
    val discOpen = remember(detail.id) { mutableStateOf(false) }
    if (dvd != null && discOpen.value) {
        no.skjold.player.DiscPlayer(detail.id, dvd.id) { discOpen.value = false }
    }
    val ui = DetailUi(
        detail = detail,
        state = state,
        vm = vm,
        navigator = navigator,
        offline = offline,
        downloads = downloads,
        isAdmin = session.isAdmin,
        partyLabel = partyLabel,
        texts = texts,
        onSheet = { sheet = it },
        openDisc = { discOpen.value = true },
        onParty = { vm.watchTogether(detail, partyTexts) { code -> navigator.partyRoom(code) } },
        openUrl = { url -> runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } },
    )

    if (isTablet) PadDetail(ui) else PhoneDetail(ui)

    // ---- arkene og dialogene
    val close = { sheet = DetailSheet.None }
    when (sheet) {
        DetailSheet.Quality, DetailSheet.QualityAll, DetailSheet.QualitySeason -> {
            val target: BaseItem = when (sheet) {
                DetailSheet.QualitySeason -> state.seasons.firstOrNull { it.id == state.selectedSeasonId } ?: detail
                else -> detail
            }
            val message = when (target.type) {
                ItemType.SHOW -> "Alle episoder av «${target.title}» lastes ned."
                ItemType.SEASON -> "Alle episoder i ${seasonTitle(target.title).replaceFirstChar { it.lowercase() }} lastes ned."
                else -> null
            }
            QualitySheet(
                message = message,
                initial = session.user?.preferences?.qualityCellular,
                onDismiss = close,
                onPick = { q ->
                    close()
                    requestNotificationsIfNeeded()
                    vm.download(target, q) { n -> if (n > 1) "Episodene er lagt i nedlastingskøen." else "«${target.title}» er lagt i nedlastingskøen." }
                },
            )
        }
        DetailSheet.Identify -> IdentifySheet(detail, onDismiss = close) { r -> vm.identify(r.tmdbId, texts.matched) }
        DetailSheet.Segments -> SegmentsSheet(detail, onDismiss = close) { msg -> vm.showMessage(msg) }
        DetailSheet.Metadata -> MetadataEditSheet(detail, vm, onDismiss = close)
        DetailSheet.DeleteDownload -> ConfirmDialog(
            title = stringResource(R.string.delete_download),
            message = stringResource(R.string.delete_download_message),
            confirmText = stringResource(R.string.delete),
            onConfirm = { vm.deleteDownload(detail.id) },
            onDismiss = close,
        )
        // «Medieinfo»: arket henter selv; etter «Slett filer» finnes ikke elementet lenger → tilbake
        DetailSheet.MediaInfo -> MediaInfoSheet(
            itemId = detail.id,
            isAdmin = session.isAdmin,
            onDismiss = close,
            onDeleted = { navigator.back() },
        )
        DetailSheet.Credits -> CreditsListSheet(detail, onDismiss = close, onPerson = { close(); navigator.person(it) })
        DetailSheet.SeasonPicker -> SeasonPickerSheet(
            detail = detail,
            onDismiss = close,
            onPick = { season -> close(); if (season.id != detail.id) navigator.detail(season.id) },
            onShow = { close(); detail.showId?.let(navigator::detail) },
        )
        DetailSheet.EpisodePicker -> EpisodePickerSheet(
            detail = detail,
            onDismiss = close,
            onOpen = { id -> close(); if (id != detail.id) navigator.detail(id) },
        )
        DetailSheet.None -> Unit
    }
}
