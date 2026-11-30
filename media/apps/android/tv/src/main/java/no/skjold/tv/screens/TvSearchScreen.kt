package no.skjold.tv.screens

import android.content.Context
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Backspace
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.Search
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import kotlinx.coroutines.delay
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.SearchResults
import no.skjold.core.repo.ItemsQuery
import no.skjold.core.ui.Async
import no.skjold.core.ui.AsyncViewModel
import no.skjold.core.util.episodeCode
import no.skjold.core.util.subtitleLine
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvChip
import no.skjold.tv.ui.TvClock
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvPlexMono
import no.skjold.tv.ui.TvRowTitle

/** The last searches, kept on this TV only. */
private class RecentSearches(context: Context) {
    private val prefs = context.getSharedPreferences("skjold_tv_search", Context.MODE_PRIVATE)

    fun load(): List<String> = prefs.getString(KEY, null).orEmpty().split('\n').filter { it.isNotBlank() }

    fun save(list: List<String>) {
        prefs.edit().putString(KEY, list.joinToString("\n")).apply()
    }

    private companion object {
        const val KEY = "recent"
    }
}

private val letters = "abcdefghijklmnopqrstuvwxyzæøå".map { it.toString() }
private val numbers = "1234567890".map { it.toString() }

/**
 * Søk: the query in large type, one row of on-screen keys (a–å or 0–9, mellomrom, slett), recent searches as chips
 * (hold OK to remove one, «Slett søkehistorikk»), «Populære søk» when empty and results that update while typing.
 * Letters and digits from the remote or a keyboard are typed directly.
 */
@Composable
fun TvSearch(navigator: TvNavigator) {
    val context = LocalContext.current
    val store = remember { RecentSearches(context.applicationContext) }
    var recent by remember { mutableStateOf(store.load()) }
    var query by rememberSaveable { mutableStateOf("") }
    var digits by rememberSaveable { mutableStateOf(false) }
    var results by remember { mutableStateOf<SearchResults?>(null) }
    var searching by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val keyFocus = remember { FocusRequester() }
    val popularVm: AsyncViewModel<List<ItemSummary>> = viewModel(key = "tv-popular") {
        AsyncViewModel {
            Skjold.graph.repo.items(ItemsQuery(types = listOf(ItemType.MOVIE, ItemType.SHOW), sort = "rating", order = "desc", limit = 18)).items
        }
    }
    val popular by popularVm.state.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) {
        delay(60)
        runCatching { keyFocus.requestFocus() }
    }
    LaunchedEffect(query) {
        val q = query.trim()
        if (q.length < 2) {
            results = null
            searching = false
            error = null
            return@LaunchedEffect
        }
        searching = true
        delay(300)
        try {
            results = Skjold.graph.repo.search(q)
            error = null
        } catch (e: Throwable) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            error = e.userMessage()
        } finally {
            searching = false
        }
    }

    fun type(text: String) {
        if (query.length < 60) query += text
    }
    fun erase() {
        if (query.isNotEmpty()) query = query.dropLast(1)
    }
    fun rememberQuery() {
        val q = query.trim()
        if (q.length < 2) return
        recent = (listOf(q) + recent.filterNot { it.equals(q, ignoreCase = true) }).take(8)
        store.save(recent)
    }
    fun openItem(id: String) {
        rememberQuery()
        navigator.detail(id)
    }

    val moviesTitle = stringResource(R.string.section_movies)
    val showsTitle = stringResource(R.string.section_shows)
    val episodesTitle = stringResource(R.string.section_episodes)

    LazyColumn(
        Modifier
            .fillMaxSize()
            .onPreviewKeyEvent { e ->
                if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                val native = e.nativeKeyEvent
                if (native.keyCode == android.view.KeyEvent.KEYCODE_DEL) {
                    erase()
                    return@onPreviewKeyEvent true
                }
                val ch = native.unicodeChar
                if (ch != 0 && (Character.isLetterOrDigit(ch) || ch == ' '.code)) {
                    type(String(Character.toChars(ch)).lowercase())
                    true
                } else {
                    false
                }
            },
        contentPadding = PaddingValues(bottom = 48.dp),
    ) {
        item("query") {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(start = TvGutter, end = 48.dp, top = 26.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TvIcon(Icons.Rounded.Search, if (query.isEmpty()) TvColors.secondaryLabel else TvColors.label, Modifier.size(34.dp))
                Spacer(Modifier.width(14.dp))
                Text(
                    query.ifEmpty { stringResource(R.string.tab_search) },
                    style = MaterialTheme.typography.headlineLarge,
                    color = if (query.isEmpty()) TvColors.secondaryLabel else TvColors.label,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                // Caret in Skjold gold.
                Box(Modifier.padding(start = 3.dp).width(3.dp).height(34.dp).background(TvColors.accent))
                Spacer(Modifier.weight(1f))
                if (searching) {
                    Text(stringResource(R.string.searching), style = MaterialTheme.typography.bodyMedium, color = TvColors.secondaryLabel, modifier = Modifier.padding(end = 16.dp))
                }
                TvClock()
            }
        }
        item("keys") {
            TvKeyboardRow(
                digits = digits,
                onKey = { type(it) },
                onDelete = { erase() },
                onClear = { query = "" },
                onToggle = { digits = !digits },
                firstFocus = keyFocus,
            )
        }
        item("divider") {
            Box(Modifier.padding(start = TvGutter, end = 48.dp, top = 6.dp, bottom = 10.dp).fillMaxWidth().height(1.dp).background(TvColors.separator))
        }
        if (recent.isNotEmpty()) {
            item("recent") {
                LazyRow(
                    contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 4.dp, bottom = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(recent) { q ->
                        TvChip(
                            q,
                            onClick = { query = q },
                            onLongClick = {
                                recent = recent - q
                                store.save(recent)
                            },
                            icon = Icons.Rounded.History,
                            containerColor = TvColors.chip,
                        )
                    }
                    item {
                        TvChip(
                            stringResource(R.string.clear_search_history),
                            onClick = {
                                recent = emptyList()
                                store.save(recent)
                            },
                            icon = Icons.Rounded.Close,
                            containerColor = TvColors.chip,
                        )
                    }
                }
            }
            item("recent-hint") {
                Text(
                    stringResource(R.string.recent_search_hint),
                    style = MaterialTheme.typography.bodySmall,
                    color = TvColors.secondaryLabel,
                    modifier = Modifier.padding(start = TvGutter, top = 6.dp),
                )
            }
        }

        val r = results
        when {
            query.trim().length < 2 -> {
                item("hint") {
                    Text(
                        stringResource(R.string.search_hint_tv),
                        style = MaterialTheme.typography.titleSmall,
                        color = TvColors.label.copy(alpha = 0.85f),
                        modifier = Modifier.padding(start = TvGutter, top = 18.dp, bottom = 6.dp),
                    )
                }
                val list = (popular as? Async.Success)?.value.orEmpty()
                if (list.isNotEmpty()) {
                    item("popular-title") { TvRowTitle(stringResource(R.string.popular_searches), Modifier.padding(top = 12.dp)) }
                    list.chunked(6).forEachIndexed { i, chunk ->
                        item("popular-$i") {
                            Row(
                                Modifier.padding(start = TvGutter, end = 48.dp, top = 10.dp, bottom = 12.dp),
                                horizontalArrangement = Arrangement.spacedBy(20.dp),
                            ) {
                                chunk.forEach { item ->
                                    TvArtCard(item, onClick = { navigator.detail(item.id) }, showTitle = true, caption = item.subtitleLine())
                                }
                            }
                        }
                    }
                }
            }
            error != null -> item("error") { CenterText(error ?: "") }
            r == null -> Unit
            r.isEmpty -> item("empty") { CenterText(stringResource(R.string.no_results)) }
            else -> {
                resultRow("movies", r.movies, moviesTitle, TvCardStyle.Poster) { openItem(it.id) }
                resultRow("shows", r.shows, showsTitle, TvCardStyle.Poster) { openItem(it.id) }
                resultRow("episodes", r.episodes, episodesTitle, TvCardStyle.Thumb) { openItem(it.id) }
                if (r.people.isNotEmpty()) {
                    item("people") {
                        Column(Modifier.padding(top = 10.dp)) {
                            TvRowTitle(stringResource(R.string.section_people))
                            LazyRow(contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 12.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                                items(r.people) { p ->
                                    TvPersonCard(p.name, p.knownFor, Skjold.graph.urls.image(p.profileUrl, 300)) {
                                        rememberQuery()
                                        navigator.person(p.id)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.resultRow(
    key: String,
    items: List<ItemSummary>,
    title: String,
    style: TvCardStyle,
    onClick: (ItemSummary) -> Unit,
) {
    if (items.isEmpty()) return
    item(key) {
        Column(Modifier.padding(top = 10.dp)) {
            TvRowTitle(title)
            LazyRow(
                contentPadding = PaddingValues(start = TvGutter, end = 48.dp, top = 10.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                itemsIndexed(items) { _, item ->
                    TvArtCard(
                        item,
                        onClick = { onClick(item) },
                        style = style,
                        showTitle = true,
                        caption = if (item.type == ItemType.EPISODE) listOfNotNull(item.showTitle, item.episodeCode()).joinToString(" · ") else item.subtitleLine(),
                    )
                }
            }
        }
    }
}

/** One row of on-screen keys: 123/abc, mellomrom, a–å (or 0–9) and slett (hold = tøm). */
@Composable
private fun TvKeyboardRow(
    digits: Boolean,
    onKey: (String) -> Unit,
    onDelete: () -> Unit,
    onClear: () -> Unit,
    onToggle: () -> Unit,
    firstFocus: FocusRequester,
) {
    val keys = if (digits) numbers else letters
    LazyRow(
        contentPadding = PaddingValues(start = TvGutter - 6.dp, end = 48.dp, top = 6.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(1.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        item("toggle") { TvKeyPill(if (digits) "abc" else "123", onToggle) }
        item("space") { TvKeyPill(stringResource(R.string.key_space), { onKey(" ") }, Modifier.padding(end = 6.dp)) }
        items(keys, key = { it }) { k ->
            TvKey(k, onClick = { onKey(k) }, modifier = if (k == keys.first()) Modifier.focusRequester(firstFocus) else Modifier)
        }
        item("delete") { TvKeyIcon(Icons.AutoMirrored.Rounded.Backspace, onDelete, onClear, Modifier.padding(start = 6.dp)) }
    }
}

@Composable
private fun TvKey(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier.size(width = 30.dp, height = 40.dp),
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.2f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.Transparent,
            contentColor = TvColors.label.copy(alpha = 0.85f),
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(text, style = MaterialTheme.typography.titleLarge, color = LocalContentColor.current)
        }
    }
}

@Composable
private fun TvKeyPill(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        modifier = modifier.height(32.dp),
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.1f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.White.copy(alpha = 0.12f),
            contentColor = TvColors.label.copy(alpha = 0.85f),
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
    ) {
        Box(Modifier.fillMaxHeight().padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
            Text(text.uppercase(), fontFamily = TvPlexMono, style = MaterialTheme.typography.labelSmall, color = LocalContentColor.current)
        }
    }
}

@Composable
private fun TvKeyIcon(icon: ImageVector, onClick: () -> Unit, onLongClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        onClick = onClick,
        onLongClick = onLongClick,
        modifier = modifier.size(width = 48.dp, height = 36.dp),
        shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.12f),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = Color.White.copy(alpha = 0.12f),
            contentColor = TvColors.label,
            focusedContainerColor = TvColors.focusFill,
            focusedContentColor = TvColors.onFocusFill,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            TvIcon(icon, LocalContentColor.current, Modifier.size(22.dp))
        }
    }
}
