package no.skjold.tv.screens

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.rounded.Mic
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.ui.TvArtCard
import no.skjold.tv.ui.TvCardStyle
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvGlassChip
import no.skjold.tv.ui.TvIcon
import no.skjold.tv.ui.TvPlexMono
import no.skjold.tv.ui.TvShelfTitle
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.tvGlass
import no.skjold.tv.ui.tvSora
import no.skjold.tv.ui.tvUniqueKeys

/** De siste søkene, lagret bare på denne TV-en. */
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

/** Populære titler når feltet er tomt: serverens «Populært» eller de høyest vurderte. */
private suspend fun loadPopular(): List<ItemSummary> {
    val repo = Skjold.graph.repo
    runCatching { repo.home() }.getOrNull()?.let { home ->
        val items = home.popular.ifEmpty { home.rows.firstOrNull { it.reason == "popular" }?.items.orEmpty() }
        if (items.isNotEmpty()) return items.take(18)
    }
    return repo.items(ItemsQuery(types = listOf(ItemType.MOVIE, ItemType.SHOW), sort = "rating", order = "desc", limit = 18)).items
}

/** Finnes Androids talegjenkjenning på denne TV-en? */
private fun speechAvailable(context: Context): Boolean =
    SpeechRecognizer.isRecognitionAvailable(context) ||
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).resolveActivity(context.packageManager) != null

/**
 * Søk som på Apple TV (TVSearchView): søkefeltet i en glasskapsel, én rad med taster (a–å eller 0–9, mellomrom,
 * mikrofon, slett), nylige søk som glassbrikker (hold OK for å fjerne ett, «Tøm søkehistorikk»), og «Populære søk» som
 * plakater når feltet er tomt. Resultatene (Filmer, Serier, Episoder, Personer) oppdateres mens du skriver eller snakker.
 * Mikrofonen bruker Androids talesøk når TV-en har det. Bokstaver og tall fra fjernkontrollen eller et tastatur skrives rett inn.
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
    var attempt by remember { mutableStateOf(0) }
    val keyFocus = remember { FocusRequester() }
    val popularVm: AsyncViewModel<List<ItemSummary>> = viewModel(key = "tv-popular") { AsyncViewModel { loadPopular() } }
    val popular by popularVm.state.collectAsStateWithLifecycle()
    val canSpeak = remember(context) { speechAvailable(context) }
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK) {
            result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.takeIf { it.isNotBlank() }?.let { query = it.trim().take(60) }
        }
    }
    fun listen() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "nb-NO")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Si hva du leter etter")
        try {
            speech.launch(intent)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(context, "Talesøk finnes ikke på denne TV-en.", Toast.LENGTH_LONG).show()
        }
    }

    LaunchedEffect(Unit) {
        delay(60)
        runCatching { keyFocus.requestFocus() }
    }
    LaunchedEffect(query, attempt) {
        val q = query.trim()
        if (q.isEmpty()) {
            results = null
            searching = false
            error = null
            return@LaunchedEffect
        }
        // Vent på en pause i skrivingen.
        delay(280)
        searching = true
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
        if (q.isEmpty()) return
        recent = (listOf(q) + recent.filterNot { it.equals(q, ignoreCase = true) }).take(8)
        store.save(recent)
    }
    fun openItem(id: String) {
        rememberQuery()
        navigator.detail(id)
    }

    LazyColumn(
        Modifier
            .fillMaxSize()
            .background(TvColors.background)
            .drawBehind {
                // Svak gull glød øverst til høyre, som Apple TV-søket.
                drawRect(
                    Brush.radialGradient(
                        listOf(TvColors.accent.copy(alpha = 0.14f), Color.Transparent),
                        center = Offset(size.width, 0f),
                        radius = 550.dp.toPx(),
                    ),
                )
            }
            .onPreviewKeyEvent { e ->
                if (e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                val native = e.nativeKeyEvent
                if (native.keyCode == android.view.KeyEvent.KEYCODE_DEL) {
                    erase()
                    return@onPreviewKeyEvent true
                }
                if (native.keyCode == android.view.KeyEvent.KEYCODE_SEARCH && canSpeak) {
                    listen()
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
        contentPadding = PaddingValues(bottom = 45.dp),
        verticalArrangement = Arrangement.spacedBy(13.dp),
    ) {
        item("query") {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(start = TvChrome.rail, end = TvChrome.trailing, top = 30.dp)
                    .height(34.dp)
                    .tvGlass(CircleShape, tint = Color.White.copy(alpha = 0.04f))
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TvIcon(Icons.Rounded.Search, Color.White.copy(alpha = 0.6f), Modifier.size(16.dp))
                Spacer(Modifier.width(9.dp))
                val style = TextStyle(fontFamily = TvSora, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                if (query.isEmpty()) {
                    Text("Søk etter filmer, serier og personer", style = style, color = Color.White.copy(alpha = 0.45f), maxLines = 1)
                } else {
                    Text(query, style = style, color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    // Skrivemerke i Skjold-gull.
                    Box(Modifier.padding(start = 2.dp).width(2.dp).height(17.dp).background(TvColors.accentLight))
                }
                Spacer(Modifier.weight(1f))
                if (searching) {
                    Text("Søker …", style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = Color.White.copy(alpha = 0.55f))
                }
            }
        }
        item("keys") {
            TvKeyboardRow(
                digits = digits,
                onKey = { type(it) },
                onDelete = { erase() },
                onClear = { query = "" },
                onToggle = { digits = !digits },
                onMic = if (canSpeak) ({ listen() }) else null,
                firstFocus = keyFocus,
            )
        }
        if (recent.isNotEmpty()) {
            item("recent") {
                LazyRow(
                    contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 5.dp, bottom = 5.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    items(recent) { q ->
                        TvGlassChip(
                            q,
                            onClick = { query = q },
                            onLongClick = {
                                recent = recent - q
                                store.save(recent)
                            },
                            icon = Icons.Rounded.History,
                        )
                    }
                    item {
                        TvGlassChip(
                            "Tøm søkehistorikk",
                            onClick = {
                                recent = emptyList()
                                store.save(recent)
                            },
                            icon = Icons.Rounded.Close,
                            subtle = true,
                        )
                    }
                }
            }
        }
        item("divider") {
            Box(Modifier.padding(start = TvChrome.rail, end = TvChrome.trailing).fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
        }

        val r = results
        when {
            query.isBlank() -> {
                item("hint") {
                    Column(Modifier.padding(start = TvChrome.rail, end = TvChrome.trailing), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text("Du kan søke etter filmer, serier, episoder og personer.", style = TextStyle(fontFamily = TvSora, fontSize = 13.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = 0.6f))
                        if (canSpeak) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                TvIcon(Icons.Rounded.Mic, TvColors.accentLight, Modifier.size(13.dp))
                                Spacer(Modifier.width(7.dp))
                                Text("Velg mikrofonen i tastaturet for å snakke", style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.Medium), color = Color.White.copy(alpha = 0.6f))
                            }
                        }
                    }
                }
                val list = (popular as? Async.Success)?.value.orEmpty()
                if (list.isNotEmpty()) {
                    item("popular-title") { TvShelfTitle("Populære søk") }
                    list.chunked(6).forEachIndexed { i, chunk ->
                        item("popular-$i") {
                            Row(
                                Modifier.padding(start = TvChrome.rail, end = TvChrome.trailing, top = 6.dp, bottom = 6.dp),
                                horizontalArrangement = Arrangement.spacedBy(22.dp),
                            ) {
                                chunk.forEach { item -> TvArtCard(item, onClick = { navigator.detail(item.id) }) }
                            }
                        }
                    }
                }
            }
            error != null -> item("error") { TvError(error ?: "") { attempt++ } }
            r == null -> Unit
            r.isEmpty && !searching -> item("empty") { TvEmptyState("Ingen resultater for «${query.trim()}»", "Sjekk stavemåten eller prøv et nytt søk.") }
            else -> {
                resultRow("movies", r.movies, "Filmer", TvCardStyle.Poster) { openItem(it.id) }
                resultRow("shows", r.shows, "Serier", TvCardStyle.Poster) { openItem(it.id) }
                resultRow("episodes", r.episodes, "Episoder", TvCardStyle.Thumb) { openItem(it.id) }
                if (r.people.isNotEmpty()) {
                    item("people") {
                        Column {
                            TvShelfTitle("Personer")
                            LazyRow(contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 13.dp, bottom = 13.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                                items(r.people.distinctBy { it.id }, key = { it.id }) { p ->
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
        Column {
            TvShelfTitle(title)
            LazyRow(
                contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, top = 13.dp, bottom = 13.dp),
                horizontalArrangement = Arrangement.spacedBy(TvChrome.cardSpacing),
            ) {
                val keys = tvUniqueKeys(items.map { it.id })
                itemsIndexed(items, key = { i, _ -> keys[i] }, contentType = { _, _ -> style }) { _, item ->
                    TvArtCard(item, onClick = { onClick(item) }, style = style)
                }
            }
        }
    }
}

/** Én rad med taster (som tvOS-tastaturet): 123/abc, mellomrom, mikrofon, a–å (eller 0–9) og slett (hold = tøm). */
@Composable
private fun TvKeyboardRow(
    digits: Boolean,
    onKey: (String) -> Unit,
    onDelete: () -> Unit,
    onClear: () -> Unit,
    onToggle: () -> Unit,
    onMic: (() -> Unit)?,
    firstFocus: FocusRequester,
) {
    val keys = if (digits) numbers else letters
    LazyRow(
        contentPadding = PaddingValues(start = TvChrome.rail - 6.dp, end = TvChrome.trailing, top = 2.dp, bottom = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(1.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        item("toggle") { TvKeyPill(if (digits) "abc" else "123", onToggle) }
        item("space") { TvKeyPill(stringResource(R.string.key_space), { onKey(" ") }, Modifier.padding(end = if (onMic == null) 6.dp else 1.dp)) }
        if (onMic != null) item("mic") { TvKeyIcon(Icons.Rounded.Mic, onMic, onMic, Modifier.padding(end = 6.dp)) }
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
            focusedContainerColor = Color.White,
            focusedContentColor = Color.Black,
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
            focusedContainerColor = Color.White,
            focusedContentColor = Color.Black,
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
            focusedContainerColor = Color.White,
            focusedContentColor = Color.Black,
        ),
    ) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            TvIcon(icon, LocalContentColor.current, Modifier.size(22.dp))
        }
    }
}
