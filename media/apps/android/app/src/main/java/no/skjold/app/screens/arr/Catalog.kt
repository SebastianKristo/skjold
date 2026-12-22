@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package no.skjold.app.screens.arr

import android.text.format.Formatter
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.*

private data class Hit(
    val id: Long, val show: Boolean, val title: String, val poster: String?, val art: String?,
    val summary: String?, val status: String, val year: Int?, val rating: Double?, val genres: List<String>,
    val runtime: Double?, val partial: Boolean = false, val libraryId: String? = null,
) {
    val label get() = when {
        status == "available" -> "Lastet ned"
        status == "downloading" -> "Lastes ned"
        partial -> "Delvis lastet ned"
        status == "requested" -> "Forespurt"
        else -> "Ikke lastet ned"
    }
}

@Composable
internal fun CatalogResults(query: String, empty: Boolean, includeMovies: Boolean, includeShows: Boolean, openLibrary: (String) -> Unit) {
    var hits by remember(query) { mutableStateOf<List<Hit>?>(null) }
    var selected by remember(query) { mutableStateOf<Hit?>(null) }
    var error by remember(query) { mutableStateOf<String?>(null) }
    LaunchedEffect(query) {
        try {
            val r = Skjold.graph.repo.arrSearch(query)
            hits = r.shows.map { Hit(it.tvdbId, true, it.title, it.posterUrl, it.fanartUrl, it.overview, it.status,
                it.year, it.rating, it.genres, it.runtime, (it.episodeFileCount ?: 0) > 0, it.libraryItemId) } +
                r.movies.map { Hit(it.tmdbId, false, it.title, it.posterUrl, it.fanartUrl, it.overview, it.status,
                    it.year, it.rating, it.genres, it.runtime, libraryId = it.libraryItemId) }
        } catch (e: CancellationException) { throw e } catch (e: Exception) { error = e.userMessage() }
    }
    val visible = hits?.filter { if (it.show) includeShows else includeMovies }
    Column(Modifier.padding(horizontal = Skj.gutter), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        error?.let { Text(it) }
        if (hits == null && error == null) CircularProgressIndicator()
        if (empty && visible?.isEmpty() == true) Text("Ingen treff")
        if (!visible.isNullOrEmpty()) Text("I katalogen", style = MaterialTheme.typography.titleLarge, color = Skj.colors.label)
        LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            items(visible.orEmpty()) { h ->
                Column(Modifier.width(136.dp).clickable { selected = h }) {
                    SkjoldImage(Skjold.graph.urls.image(h.poster, 320), h.title, Modifier.fillMaxWidth().aspectRatio(2f/3).clip(RoundedCornerShape(12.dp)))
                    Text(h.title, maxLines = 1, color = Skj.colors.label)
                    Text(h.label, style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel)
                }
            }
        }
    }
    selected?.let { TitleSheet(it, openLibrary) { selected = null } }
}

@Composable
private fun TitleSheet(h: Hit, openLibrary: ((String) -> Unit)? = null, close: () -> Unit) {
    val repo = Skjold.graph.repo
    var libraryId by remember(h) { mutableStateOf(h.libraryId) }
    var seasons by remember { mutableStateOf<List<ArrSeason>>(emptyList()) }
    var season by remember { mutableStateOf<Int?>(null) }
    var episode by remember { mutableStateOf<Int?>(null) }
    var expanded by remember(season) { mutableStateOf<Int?>(null) }
    var options by remember { mutableStateOf(false) }
    var prepare by remember(season) { mutableStateOf(0) }
    var message by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    LaunchedEffect(season, prepare) {
        if (!h.show) return@LaunchedEffect
        loading = true
        message = ""
        try {
            if (prepare == 1) repo.prepareShow(h.id)
            val detail = repo.arrShow(h.id, season ?: -1)
            libraryId = detail.libraryItemId ?: libraryId
            seasons = detail.allSeasons()
        } catch (e: CancellationException) { throw e } catch (e: Exception) { message = e.userMessage() }
        loading = false
    }
    ModalBottomSheet(onDismissRequest = close, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color.Black, contentColor = Color.White) {
        LazyColumn(Modifier.background(Brush.verticalGradient(listOf(Color.Black, Color(0xff502315), Color.Black))),
            contentPadding = PaddingValues(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            item {
                SkjoldImage(Skjold.graph.urls.image(h.art ?: h.poster, 1200), h.title, Modifier.fillMaxWidth().aspectRatio(1.8f))
                val id = libraryId
                Text(h.title, style = MaterialTheme.typography.headlineLarge,
                    modifier = if (!id.isNullOrBlank() && openLibrary != null) Modifier.clickable {
                        close()
                        openLibrary(id)
                    } else Modifier)
                Text(listOfNotNull(h.year, h.runtime?.let { (it / 60).toInt().toString() + " min" }, h.genres.joinToString(", ").ifEmpty { null }, h.rating?.let { "★ " + it }).joinToString(" · "))
            }
            item {
                Row(Modifier.fillMaxWidth().background(Color.Black.copy(alpha = .35f), RoundedCornerShape(18.dp)).padding(12.dp),
                    verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Text(h.label, Modifier.weight(1f))
                    if (h.show) Button(onClick = { season = seasons.firstOrNull()?.seasonNumber }) { Text("Velg sesong") }
                    else if (h.status in listOf("missing", "notRequested")) Button(onClick = { options = true }) { Text("Last ned") }
                }
                TransferButton()
                Text(h.summary.orEmpty())
                if (message.isNotBlank()) Text(message)
            }
            if (h.show) item {
                Text(seasons.size.toString() + " sesonger", style = MaterialTheme.typography.titleLarge)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(seasons) { s ->
                        Column(Modifier.width(108.dp).clickable { season = s.seasonNumber }) {
                            SkjoldImage(Skjold.graph.urls.image(h.poster, 220), h.title, Modifier.fillMaxWidth().aspectRatio(2f/3))
                            Text("Sesong " + s.seasonNumber, color = if (season == s.seasonNumber) Color(0xffedb847) else Color.White)
                        }
                    }
                }
                if (loading) CircularProgressIndicator()
            }
            val current = seasons.find { it.seasonNumber == season }
            if (!loading && current != null) {
                item {
                    if ((current.episodes.isEmpty() || current.episodes.any { it.status in listOf("missing","unmonitored") }))
                        Button(onClick = { episode = null; options = true }) { Text("Last ned sesong " + current.seasonNumber) }
                    if (current.episodes.isEmpty()) TextButton(onClick = { prepare++ }) {
                        Text(if (prepare > 0) "Oppdater" else "Legg til i Sonarr og hent episoder")
                    }
                }
                items(current.episodes) { ep ->
                    Row {
                        Column(Modifier.weight(1f).clickable { expanded = if (expanded == ep.episodeNumber) null else ep.episodeNumber }) {
                            Text(ep.code + " · " + ep.title, style = MaterialTheme.typography.titleMedium)
                            Text(when (ep.status) {
                                "available" -> "Lastet ned"
                                "upcoming" -> "Kommer"
                                "queued", "downloading" -> "Lastes ned"
                                else -> "Ikke lastet ned"
                            })
                            if (expanded == ep.episodeNumber) Text(ep.airDateUtc.orEmpty().take(10))
                            Text(ep.overview.orEmpty(), maxLines = if (expanded == ep.episodeNumber) Int.MAX_VALUE else 2, color = Color.LightGray)
                        }
                        if (ep.status in listOf("missing", "unmonitored"))
                            TextButton(onClick = { episode = ep.episodeNumber; options = true }) { Text("Last ned") }
                    }
                }
            }
        }
    }
    if (options) Options(h.id, season, episode) { options = false }
}

@Composable
private fun Options(id: Long, season: Int?, episode: Int?, close: () -> Unit) {
    val repo = Skjold.graph.repo
    val scope = rememberCoroutineScope()
    var results by remember { mutableStateOf<List<ReleaseChoice>?>(null) }
    var selected by remember { mutableStateOf<ReleaseChoice?>(null) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf(false) }
    fun runAction(block: suspend () -> Unit) {
        if (busy) return
        busy = true
        message = ""
        scope.launch {
            try { block() } catch (e: CancellationException) { throw e } catch (e: Exception) { message = e.userMessage() }
            finally { busy = false }
        }
    }
    ModalBottomSheet(onDismissRequest = close) {
        LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item {
                Text(if (season == null) "Last ned film" else "Sesong " + season + (episode?.let { " · Episode " + it } ?: ""))
                Text(message)
                if (busy) CircularProgressIndicator()
                if (!done) {
                    Button(enabled = !busy, onClick = { runAction {
                        val r = when {
                            season == null -> repo.requestMovie(id)
                            episode == null -> repo.requestShow(id, SeasonSelection.Seasons(listOf(season)))
                            else -> repo.requestEpisodes(id, listOf(EpisodeRef(season, episode)))
                        }
                        done = r.status != "failed"
                        message = if (r.isPending) "Venter på godkjenning" else if (done) "Forespørselen er sendt" else r.message ?: "Kunne ikke starte"
                    } }) { Text("Automatisk søk") }
                    TextButton(enabled = !busy, onClick = { runAction { results = repo.releases(id, season, episode) } }) { Text("Interaktivt søk") }
                    Text("Interaktivt søk legger til tittelen ved behov. Du velger utgivelsen selv.")
                    if (results?.isEmpty() == true) Text("Ingen utgivelser funnet")
                }
                TransferButton()
            }
            if (!done) items(results.orEmpty()) { r ->
                Column(Modifier.fillMaxWidth().clickable(enabled = !busy && !r.rejected) { selected = r }) {
                    Text(r.title)
                    Text(listOfNotNull(r.quality, r.indexer, sizeLabel(r.size)).joinToString(" · "))
                    Text((r.seeders ?: 0).toString() + " seedere · " + (r.leechers ?: 0) + " leechere" + if (r.rejected) " · Avvist" else "")
                }
            }
        }
    }
    selected?.let { r ->
        AlertDialog(onDismissRequest = { selected = null }, title = { Text("Last ned utgivelsen?") }, text = { Text(r.title) },
            confirmButton = { Button(onClick = {
                selected = null
                runAction { repo.grab(r.id); done = true; message = "Sendt til nedlasteren" }
            }) { Text("Last ned") } }, dismissButton = { TextButton(onClick = { selected = null }) { Text("Avbryt") } })
    }
}

@Composable
private fun sizeLabel(bytes: Long) = Formatter.formatShortFileSize(LocalContext.current, bytes)

@Composable
internal fun TransferButton() {
    var open by remember { mutableStateOf(false) }
    TextButton(onClick = { open = true }) { Text("↓ Nedlastinger · qBittorrent") }
    if (open) TransferSheet { open = false }
}

@Composable
private fun TransferSheet(close: () -> Unit) {
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val repo = Skjold.graph.repo
    var rows by remember { mutableStateOf<List<TransferRow>?>(null) }
    var hash by remember { mutableStateOf<String?>(null) }
    var details by remember(hash) { mutableStateOf<TransferInfo?>(null) }
    var error by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(hash) {
        while (true) {
            try {
                rows = repo.torrents()
                details = hash?.let { repo.torrent(it) }
                error = ""
            } catch (e: CancellationException) { throw e } catch (e: Exception) { error = e.userMessage() }
            delay(5000)
        }
    }
    ModalBottomSheet(onDismissRequest = close) {
        LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            item {
                Text("Nedlastinger", style = MaterialTheme.typography.headlineSmall)
                if (error.isNotEmpty()) Text(error)
                else if (rows == null) CircularProgressIndicator()
                else if (rows?.isEmpty() == true) Text("Ingen torrenter")
            }
            items(rows.orEmpty(), key = { it.hash }) { t ->
                Column(Modifier.fillMaxWidth().clickable { hash = if (hash == t.hash) null else t.hash }) {
                    Text(t.name, style = MaterialTheme.typography.titleMedium)
                    LinearProgressIndicator(progress = { t.progress.toFloat() }, modifier = Modifier.fillMaxWidth())
                    Text((100*t.progress).toInt().toString() + " % · " + t.state + " · " + sizeLabel(t.size) + (t.eta?.let { " · " + it/60 + " min igjen" } ?: ""))
                    Text("↓ " + sizeLabel(t.down) + "/s ↑ " + sizeLabel(t.up) + "/s")
                    Text(t.seeds.toString() + " seedere · " + t.peers + " peers · Ratio " + t.ratio)
                    if (hash == t.hash) {
                        if (session.isAdmin) {
                            val start = t.state.startsWith("stopped") || t.state.startsWith("paused")
                            TextButton(onClick = { scope.launch {
                                try { repo.controlTorrent(t.hash, start); rows = repo.torrents() }
                                catch (e: Exception) { error = e.userMessage() }
                            } }) { Text(if (start) "Fortsett" else "Pause") }
                        }
                        details?.let { d ->
                            Text("Peers (" + d.peers.size + ")")
                            d.peers.forEach { Text(it.country + " · " + it.client + " · " + (it.progress*100).toInt() + " % ↓ " + sizeLabel(it.down) + "/s ↑ " + sizeLabel(it.up) + "/s") }
                            Text("Filer")
                            d.files.forEach { Text(it.name + " · " + sizeLabel(it.size) + " · " + (it.progress*100).toInt() + " %") }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun SeriesCatalogButton(id: Long, title: String, poster: String?, art: String?, overview: String?) {
    var open by remember { mutableStateOf(false) }
    TextButton(onClick = { open = true }) { Text("Alle sesonger og nedlastinger") }
    if (open) TitleSheet(Hit(id, true, title, poster, art, overview, "available", null, null, emptyList(), null)) { open = false }
}
