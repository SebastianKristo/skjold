package no.skjold.app.screens.person

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.AlternateEmail
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.material.icons.rounded.SmartDisplay
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.detail.ArtworkTint
import no.skjold.app.screens.detail.DetailCircleButton
import no.skjold.app.screens.detail.ExpressiveSheet
import no.skjold.app.screens.detail.PlexPosterCard
import no.skjold.app.screens.detail.sys
import no.skjold.app.ui.components.ErrorBox
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.components.SkjoldImage
import no.skjold.app.ui.components.uniqueKeys
import no.skjold.app.ui.rememberAsync
import no.skjold.core.Skjold
import no.skjold.core.api.DetailEndpoints
import no.skjold.core.model.FilmographyEntry
import no.skjold.core.model.ItemSummary
import no.skjold.core.model.ItemType
import no.skjold.core.model.PersonExtra
import no.skjold.core.model.PersonKnownFor
import no.skjold.core.model.PersonLibrary
import no.skjold.core.model.PersonPage
import no.skjold.core.ui.Async
import no.skjold.core.util.formatDate
import java.time.LocalDate
import java.time.Period

// Personsiden, som PersonPage.swift i iOS-appen (målt hos Plex): portrettet med navnet, yrket og lenkene ved siden av,
// biografien og «Født»; så «Filmer og serier i mediebiblioteker», «Mediebiblioteker», «Kjent for», «Utvalgte videoer»,
// «Du har sett dem i» og «Filmografi» med faner. Telefon og nettbrett har hvert sitt sett mål.

private class PersonMetrics(
    val compact: Boolean,
    val gutter: Dp,
    val top: Dp,
    val portraitWidth: Dp,
    val portraitHeight: Dp,
    val columnGap: Dp,
    val nameSize: Float,
    val jobSize: Float,
    val nameTop: Dp,
    val jobTop: Dp,
    val linksTop: Dp,
    val circle: Dp,
    val shareWidth: Dp,
    val bioTop: Dp,
    val bornTop: Dp,
    val bornLabelWidth: Dp,
    val firstHeadingTop: Dp,
    val headingToContent: Dp,
    val posterWidth: Dp,
    val cardWidth: Dp,
    val cardHeight: Dp,
    val videoWidth: Dp,
    val videoHeight: Dp,
    val rowFont: Float,
    val tabFont: Float,
    val tabHeight: Dp,
) {
    companion object {
        val pad = PersonMetrics(
            compact = false, gutter = 48.dp, top = 101.6.dp, portraitWidth = 240.dp, portraitHeight = 360.dp, columnGap = 32.6.dp,
            nameSize = 32f, jobSize = 20f, nameTop = 2.dp, jobTop = 4.dp, linksTop = 28.dp, circle = 31.5.dp, shareWidth = 79.dp,
            bioTop = 24.5.dp, bornTop = 24.dp, bornLabelWidth = 52.dp, firstHeadingTop = 28.4.dp, headingToContent = 15.5.dp,
            posterWidth = 157.dp, cardWidth = 270.dp, cardHeight = 83.5.dp, videoWidth = 287.dp, videoHeight = 161.dp,
            rowFont = 16.5f, tabFont = 15f, tabHeight = 24.8.dp,
        )
        val phone = PersonMetrics(
            compact = true, gutter = 20.dp, top = 112.dp, portraitWidth = 112.dp, portraitHeight = 168.dp, columnGap = 16.dp,
            nameSize = 24f, jobSize = 16f, nameTop = 0.dp, jobTop = 2.dp, linksTop = 16.dp, circle = 30.dp, shareWidth = 70.dp,
            bioTop = 20.dp, bornTop = 14.dp, bornLabelWidth = 48.dp, firstHeadingTop = 30.dp, headingToContent = 12.dp,
            posterWidth = 120.dp, cardWidth = 250.dp, cardHeight = 74.dp, videoWidth = 250.dp, videoHeight = 140.dp,
            rowFont = 15f, tabFont = 14f, tabHeight = 26.dp,
        )
    }
}

/** Fargene på personsiden: navn (218), biografi (215), «Født» (167), grått (165), lenkeknappene (54), kortene. */
private object PersonColor {
    val name = Color(0xFFDADADA)
    val bio = Color(0xFFD7D7D7)
    val label = Color(0xFFA7A7A7)
    val muted = Color(0xFFA5A5A5)
    val button = Color(0xFF363636)
    val card = Color.Black.copy(alpha = 0.34f)
    val tabBorder = Color.White.copy(alpha = 0.42f)
    val tabIdle = Color(0xFFD6D6D6)
    val highlight = Color(0xFFECAA20)
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PersonScreen(id: String, navigator: Navigator) {
    val vm = rememberAsync("person-page-$id") { DetailEndpoints.of(Skjold.graph.apiClient).personPage(id) }
    val state by vm.state.collectAsStateWithLifecycle()
    Box(Modifier.fillMaxSize().background(ArtworkTint.base)) {
        when (val s = state) {
            is Async.Loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                LoadingIndicator(color = MaterialTheme.colorScheme.primary)
            }
            is Async.Failure -> ErrorBox(s.message, offline = s.offline, onRetry = { vm.reload() })
            is Async.Success -> PersonContent(s.value, navigator)
        }
        if (state !is Async.Success) {
            DetailCircleButton(
                Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Tilbake", { navigator.back() },
                Modifier.statusBarsPadding().padding(start = 16.dp, top = 12.dp),
            )
        }
    }
}

@Composable
private fun PersonContent(person: PersonPage, navigator: Navigator) {
    val tablet = LocalConfiguration.current.screenWidthDp >= 600
    val m = if (tablet) PersonMetrics.pad else PersonMetrics.phone
    val serverName = person.serverName ?: Skjold.graph.session.current.serverName ?: "Skjold Media"
    val listState = rememberLazyListState()
    val density = LocalDensity.current
    val nameLimit = with(density) { (m.top + 40.dp).toPx() }
    val scrolled by remember { derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > nameLimit } }
    var showBio by remember { mutableStateOf(false) }
    var library by remember { mutableStateOf<PersonLibrary?>(null) }
    val tabs = remember(person) { filmographyTabs(person.filmography) }
    var tabKey by rememberSaveable { mutableStateOf<String?>(null) }
    val tab = tabs.firstOrNull { it.key == tabKey } ?: tabs.firstOrNull()
    val bottomInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    // Avstandene til overskriftene (målt hos Plex): 75,5 etter den første plakatraden, 68,5 etter bibliotekkortene, 37 ellers
    val firstGap = if (m.compact) 30.dp else m.firstHeadingTop

    Box(Modifier.fillMaxSize()) {
        LazyColumn(state = listState, modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp + bottomInset)) {
            item("header") { PersonHeader(person, m, onBio = { showBio = true }) }

            val local = person.items
            if (local.isNotEmpty()) {
                item("local") {
                    PersonSection("Filmer og serier i mediebiblioteker", firstGap, m) {
                        PosterRow(local, m, { navigator.detail(it.id) }) { countLine(it) to serverName }
                    }
                }
            }
            if (person.libraries.isNotEmpty()) {
                val top = if (local.isEmpty()) firstGap else if (m.compact) 34.dp else 75.5.dp
                item("libraries") {
                    PersonSection("Mediebiblioteker", top, m) {
                        LazyRow(contentPadding = PaddingValues(horizontal = m.gutter), horizontalArrangement = Arrangement.spacedBy(17.dp)) {
                            items(person.libraries.distinctBy { it.id }, key = { it.id }) { lib -> LibraryCard(lib, serverName, m) { library = lib } }
                        }
                    }
                }
            }
            if (person.knownForTitles.isNotEmpty()) {
                val top = if (person.libraries.isEmpty()) 37.dp else if (m.compact) 34.dp else 68.5.dp
                item("known") {
                    PersonSection("Kjent for", top, m) {
                        LazyRow(contentPadding = PaddingValues(horizontal = m.gutter), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            items(person.knownForTitles.distinctBy { "${it.mediaType}-${it.tmdbId}" }, key = { "${it.mediaType}-${it.tmdbId}" }) { title ->
                                val item = title.item
                                if (item != null) {
                                    PlexPosterCard(item, pad = !m.compact, onClick = { navigator.detail(item.id) }, subtitle = knownForLine(title), width = m.posterWidth)
                                } else {
                                    ExternalPosterCard(title, m)
                                }
                            }
                        }
                    }
                }
            }
            if (person.extras.isNotEmpty()) {
                item("videos") {
                    PersonSection("Utvalgte videoer", 37.dp, m) {
                        LazyRow(contentPadding = PaddingValues(horizontal = m.gutter), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            items(person.extras.distinctBy { it.id }, key = { it.id }) { extra -> VideoCard(extra, m) { navigator.play(extra.id) } }
                        }
                    }
                }
            }
            if (person.watched.isNotEmpty()) {
                item("watched") {
                    PersonSection("Du har sett dem i", 37.dp, m) {
                        PosterRow(person.watched, m, { navigator.detail(it.id) }) { countLine(it) to null }
                    }
                }
            }
            if (tab != null) {
                item("filmography") {
                    PersonSection("Filmografi", 37.dp, m) {
                        LazyRow(contentPadding = PaddingValues(horizontal = m.gutter), horizontalArrangement = Arrangement.spacedBy(17.dp)) {
                            items(tabs, key = { it.key }) { t -> FilmTab(t, t.key == tab.key, m) { tabKey = t.key } }
                        }
                    }
                }
                items(tab.entries.size, key = { "f-${tab.key}-$it" }) { index ->
                    val entry = tab.entries[index]
                    FilmographyRow(entry, serverName, m, Modifier.padding(top = if (index == 0) 5.dp else 0.dp)) {
                        entry.itemId?.let(navigator::detail)
                    }
                }
            }
        }

        // Navnet i midten øverst når navnet på siden er rullet bort
        AnimatedVisibility(scrolled, enter = fadeIn(tween(200)), exit = fadeOut(tween(200))) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(Brush.verticalGradient(0f to ArtworkTint.base, 0.7f to ArtworkTint.base.copy(alpha = 0.94f), 1f to Color.Transparent))
                    .statusBarsPadding()
                    .height(72.dp),
                contentAlignment = Alignment.TopCenter,
            ) {
                Text(
                    person.name,
                    style = sys(17f, FontWeight.SemiBold),
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 24.dp, start = 72.dp, end = 72.dp),
                )
            }
        }
        DetailCircleButton(
            Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Tilbake", { navigator.back() },
            Modifier.statusBarsPadding().padding(start = 16.dp, top = 12.dp),
        )
    }

    if (showBio) {
        ExpressiveSheet(
            person.name, { showBio = false },
            trailing = { TextButton(onClick = { showBio = false }) { Text("Ferdig", fontWeight = FontWeight.SemiBold) } },
        ) {
            Text(
                person.biography.orEmpty(),
                style = sys(16f, lineHeight = 23f),
                color = PersonColor.bio,
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .widthIn(max = 680.dp)
                    .padding(24.dp),
            )
        }
    }
    library?.let { lib ->
        val items = person.items.filter { it.libraryId == lib.id }.distinctBy { it.id }
        ExpressiveSheet("${person.name} i ${lib.name}", { library = null }) {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(if (m.compact) 112.dp else 150.dp),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalArrangement = Arrangement.spacedBy(18.dp),
                modifier = Modifier.fillMaxWidth().height(560.dp),
            ) {
                gridItems(items) { item ->
                    BoxWithConstraints {
                        PlexPosterCard(item, pad = !m.compact, onClick = { library = null; navigator.detail(item.id) }, subtitle = countLine(item), width = maxWidth)
                    }
                }
            }
        }
    }
}

private fun LazyGridScope.gridItems(list: List<ItemSummary>, content: @Composable (ItemSummary) -> Unit) {
    // ID-en som nøkkel, og ID + plass for en eventuell dublett (to like nøkler krasjer listen).
    val keys = uniqueKeys(list)
    items(list.size, key = { keys[it] }, contentType = { "poster" }) { content(list[it]) }
}

// ---------------------------------------------------------------- toppen

@Composable
private fun PersonHeader(person: PersonPage, m: PersonMetrics, onBio: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = m.top).padding(horizontal = m.gutter)) {
        Row(horizontalArrangement = Arrangement.spacedBy(m.columnGap), verticalAlignment = Alignment.Top) {
            SkjoldImage(
                Img.person(person.profileUrl, 600), null,
                Modifier
                    .size(m.portraitWidth, m.portraitHeight)
                    .clip(RoundedCornerShape(3.dp))
                    .background(Color.White.copy(alpha = 0.06f)),
            )
            Column(Modifier.weight(1f)) {
                Text(
                    person.name,
                    style = sys(m.nameSize, FontWeight.Bold),
                    color = PersonColor.name,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = m.nameTop).semantics { heading() },
                )
                jobLine(person)?.let {
                    Text(it, style = sys(m.jobSize, FontWeight.SemiBold), color = PersonColor.name, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = m.jobTop))
                }
                LinkRow(person, m, Modifier.padding(top = m.linksTop))
                if (!m.compact) PersonDetails(person, m, onBio, Modifier.padding(top = m.bioTop, end = m.gutter))
            }
        }
        if (m.compact) PersonDetails(person, m, onBio, Modifier.padding(top = m.bioTop))
    }
}

/** Opptil to yrker; ellers avdelingen personen er kjent for. */
private fun jobLine(person: PersonPage): String? {
    val jobs = person.jobs.ifEmpty {
        listOfNotNull(
            when (val k = person.knownFor.orEmpty()) {
                "Acting" -> "Skuespiller"
                "Directing" -> "Regissør"
                "Writing" -> "Manusforfatter"
                "Production" -> "Produsent"
                "Sound" -> "Komponist"
                else -> k.takeIf { it.isNotEmpty() && ' ' !in it }
            },
        )
    }
    return jobs.take(2).joinToString(", ").ifEmpty { null }
}

/** Biografien (fire linjer på telefon, tre på nettbrett; trykk for alt) og «Født» / «Død». */
@Composable
private fun PersonDetails(person: PersonPage, m: PersonMetrics, onBio: () -> Unit, modifier: Modifier) {
    val bio = person.biography.orEmpty()
    val facts = lifeFacts(person)
    if (bio.isEmpty() && facts.isEmpty()) return
    Column(modifier.fillMaxWidth()) {
        if (bio.isNotEmpty()) {
            Text(
                bio,
                style = sys(15f, lineHeight = 20f),
                color = PersonColor.bio,
                maxLines = if (m.compact) 4 else 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clickable(interactionSource = null, indication = null, role = Role.Button, onClickLabel = "Vis hele biografien", onClick = onBio),
            )
        }
        if (facts.isNotEmpty()) {
            Column(Modifier.padding(top = if (bio.isEmpty()) 0.dp else m.bornTop), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                facts.forEach { (label, value) ->
                    Row(Modifier.semantics(mergeDescendants = true) {}) {
                        Text(label, style = sys(15f), color = PersonColor.label, modifier = Modifier.width(m.bornLabelWidth))
                        Text(value, style = sys(15f), color = Color.White)
                    }
                }
            }
        }
    }
}

private fun parseDay(iso: String?): LocalDate? = iso?.take(10)?.takeIf { it.length == 10 }?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

private fun years(from: LocalDate?, to: LocalDate): Int? = from?.let { Period.between(it, to).years }?.takeIf { it in 0..129 }

/** «Født  5. januar 2009 (17 år)»; med dødsdato står alderen der i stedet. */
private fun lifeFacts(person: PersonPage): List<Pair<String, String>> {
    val born = parseDay(person.birthday)
    val died = parseDay(person.deathday)
    return buildList {
        formatDate(person.birthday)?.let { text ->
            val age = if (died == null) years(born, LocalDate.now()) else null
            add("Født" to text + (age?.let { " ($it år)" } ?: ""))
        }
        formatDate(person.deathday)?.let { text ->
            val age = died?.let { years(born, it) }
            add("Død" to text + (age?.let { " ($it år)" } ?: ""))
        }
    }
}

private val socialKinds = listOf("instagram", "x", "facebook", "tiktok", "youtube", "web")

private fun linkIcon(kind: String): ImageVector = when (kind) {
    "instagram" -> Icons.Rounded.PhotoCamera
    "x" -> Icons.Rounded.AlternateEmail
    "facebook" -> Icons.Rounded.People
    "tiktok" -> Icons.Rounded.MusicNote
    "youtube" -> Icons.Rounded.SmartDisplay
    else -> Icons.Rounded.Language
}

private fun linkLabel(kind: String): String = when (kind) {
    "instagram" -> "Instagram"
    "x" -> "X"
    "facebook" -> "Facebook"
    "tiktok" -> "TikTok"
    "youtube" -> "YouTube"
    else -> "Nettside"
}

/** Runde grå knapper for profilene (egne symboler, ikke merkenes logoer) og kapselen «Del». */
@Composable
private fun LinkRow(person: PersonPage, m: PersonMetrics, modifier: Modifier) {
    val context = LocalContext.current
    val links = person.links.filter { it.kind in socialKinds && it.url.isNotBlank() }
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        links.forEach { link ->
            Box(
                Modifier
                    .size(m.circle)
                    .clip(CircleShape)
                    .background(PersonColor.button)
                    .clickable(role = Role.Button, onClickLabel = linkLabel(link.kind)) {
                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(link.url))) }
                    }
                    .semantics { contentDescription = linkLabel(link.kind) },
                contentAlignment = Alignment.Center,
            ) {
                Icon(linkIcon(link.kind), null, tint = Color.White, modifier = Modifier.size(m.circle * 0.5f))
            }
        }
        val share = (person.links.firstOrNull { it.kind == "tmdb" } ?: person.links.firstOrNull { it.kind == "imdb" })?.url
        Box(
            Modifier
                .size(m.shareWidth, m.circle)
                .clip(CircleShape)
                .background(PersonColor.button)
                .clickable(role = Role.Button) {
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, person.name)
                        putExtra(Intent.EXTRA_TEXT, share ?: person.name)
                    }
                    runCatching { context.startActivity(Intent.createChooser(send, "Del")) }
                },
            contentAlignment = Alignment.Center,
        ) {
            Text("Del", style = sys(15.5f, FontWeight.SemiBold), color = Color.White)
        }
    }
}

// ---------------------------------------------------------------- seksjonene

@Composable
private fun PersonSection(title: String, top: Dp, m: PersonMetrics, content: @Composable () -> Unit) {
    Column(Modifier.padding(top = top), verticalArrangement = Arrangement.spacedBy(m.headingToContent)) {
        Text(
            title,
            style = sys(if (m.compact) 19f else 20.5f, FontWeight.Bold),
            color = Color.White,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = m.gutter).semantics { heading() },
        )
        content()
    }
}

/** «3 sesonger» for serier, året ellers. */
private fun countLine(item: ItemSummary): String? {
    val n = item.childCount
    if (item.type == ItemType.SHOW && n != null && n > 0) return if (n == 1) "1 sesong" else "$n sesonger"
    return item.year?.toString()
}

private fun knownForLine(title: PersonKnownFor): String? {
    val n = title.seasonCount ?: title.item?.childCount
    if (title.mediaType == "show" && n != null && n > 0) return if (n == 1) "1 sesong" else "$n sesonger"
    return title.year?.toString()
}

@Composable
private fun PosterRow(items: List<ItemSummary>, m: PersonMetrics, onOpen: (ItemSummary) -> Unit, lines: (ItemSummary) -> Pair<String?, String?>) {
    LazyRow(contentPadding = PaddingValues(horizontal = m.gutter), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        items(items.distinctBy { it.id }, key = { it.id }) { item ->
            val (subtitle, detail) = lines(item)
            PlexPosterCard(item, pad = !m.compact, onClick = { onOpen(item) }, subtitle = subtitle, width = m.posterWidth, detail = detail)
        }
    }
}

/** «Mediebiblioteker»: mørkt kort med en rund brikke og servernavnet over biblioteksnavnet. */
@Composable
private fun LibraryCard(library: PersonLibrary, serverName: String, m: PersonMetrics, onClick: () -> Unit) {
    Row(
        Modifier
            .size(m.cardWidth, m.cardHeight)
            .clip(RoundedCornerShape(8.dp))
            .background(PersonColor.card)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Box(
            Modifier
                .size(52.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.1f))
                .border(0.5.dp, Color.White.copy(alpha = 0.08f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(if (library.type == "shows") Icons.Rounded.Tv else Icons.Rounded.Movie, null, tint = Color.White.copy(alpha = 0.9f), modifier = Modifier.size(24.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(serverName, style = sys(16f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(library.name, style = sys(14f, FontWeight.Medium), color = Color(0xFFA9A9A9), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** «Kjent for»: en tittel som ikke finnes på serveren (TMDB-plakaten gjennom Skjold). Ikke trykkbar. */
@Composable
private fun ExternalPosterCard(title: PersonKnownFor, m: PersonMetrics) {
    Column(Modifier.width(m.posterWidth), verticalArrangement = Arrangement.spacedBy(8.5.dp)) {
        SkjoldImage(
            Skjold.graph.urls.image(title.posterUrl), null,
            Modifier.size(m.posterWidth, m.posterWidth * 1.5f).clip(RoundedCornerShape(7.dp)),
            placeholderText = title.title,
        )
        Column(verticalArrangement = Arrangement.spacedBy(1.5.dp)) {
            Text(title.title, style = sys(13.5f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            knownForLine(title)?.let { Text(it, style = sys(12f, FontWeight.Medium), color = Color.White.copy(alpha = 0.62f), maxLines = 1) }
        }
    }
}

/** «Utvalgte videoer»: 16:9-kort, «Tittel • Video» og «Hadde premiere …». Trykk spiller. */
@Composable
private fun VideoCard(extra: PersonExtra, m: PersonMetrics, onPlay: () -> Unit) {
    Column(
        Modifier
            .width(m.videoWidth)
            .clip(RoundedCornerShape(7.dp))
            .clickable(onClickLabel = "Spill av", onClick = onPlay),
        verticalArrangement = Arrangement.spacedBy(8.5.dp),
    ) {
        SkjoldImage(Skjold.graph.urls.image(extra.thumbUrl, 560), null, Modifier.size(m.videoWidth, m.videoHeight).clip(RoundedCornerShape(7.dp)))
        Column(verticalArrangement = Arrangement.spacedBy(1.5.dp)) {
            Text(listOf(extra.parentTitle, extra.title).filter { it.isNotEmpty() }.joinToString(" • "), style = sys(13.5f), color = Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis)
            formatDate(extra.premiereDate)?.let {
                Text("Hadde premiere $it", style = sys(12f, FontWeight.Medium), color = Color.White.copy(alpha = 0.62f), maxLines = 1)
            }
        }
    }
}

// ---------------------------------------------------------------- filmografi

private class FilmTabData(val key: String, val name: String, val entries: List<FilmographyEntry>) {
    val title: String get() = "$name (${entries.size})"
}

/** «Skuespiller», «Opptredener» og én fane per stabsavdeling («Regi», «Manus», «Produksjon» først). */
private fun filmographyTabs(list: List<FilmographyEntry>): List<FilmTabData> {
    val tabs = mutableListOf<FilmTabData>()
    list.filter { it.kind == "acting" }.takeIf { it.isNotEmpty() }?.let { tabs += FilmTabData("acting", "Skuespiller", it) }
    list.filter { it.kind == "self" }.takeIf { it.isNotEmpty() }?.let { tabs += FilmTabData("self", "Opptredener", it) }
    val first = listOf("Regi", "Manus", "Produksjon")
    val departments = list.filter { it.kind == "crew" }.map { it.department ?: "Stab" }.distinct()
        .sortedWith(compareBy<String> { first.indexOf(it).let { i -> if (i < 0) first.size else i } }.thenBy { it })
    departments.forEach { name ->
        tabs += FilmTabData("crew:$name", name, list.filter { it.kind == "crew" && (it.department ?: "Stab") == name })
    }
    return tabs
}

@Composable
private fun FilmTab(tab: FilmTabData, selected: Boolean, m: PersonMetrics, onClick: () -> Unit) {
    Box(
        Modifier
            .height(m.tabHeight)
            .clip(CircleShape)
            .then(if (selected) Modifier.border(1.dp, PersonColor.tabBorder, CircleShape) else Modifier)
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(horizontal = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(tab.title, style = sys(m.tabFont, FontWeight.SemiBold), color = if (selected) Color.White else PersonColor.tabIdle, maxLines = 1)
    }
}

/** År (grått), «Tittel som Rolle» og «På <server>» i gult under titler som finnes her (raden åpner da siden). */
@Composable
private fun FilmographyRow(entry: FilmographyEntry, serverName: String, m: PersonMetrics, modifier: Modifier, onOpen: () -> Unit) {
    val local = entry.itemId != null
    Row(
        modifier
            .fillMaxWidth()
            .then(if (local) Modifier.clickable(onClick = onOpen) else Modifier)
            .padding(horizontal = m.gutter, vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(17.dp),
    ) {
        Text(entry.year?.toString() ?: "", style = sys(m.rowFont).copy(fontFeatureSettings = "tnum"), color = PersonColor.muted, modifier = Modifier.widthIn(min = 40.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            val line = buildAnnotatedString {
                withStyle(SpanStyle(color = Color.White)) { append(entry.title) }
                val role = entry.role
                if (!role.isNullOrEmpty()) {
                    withStyle(SpanStyle(color = PersonColor.muted)) { append(if (entry.kind == "crew") " – $role" else " som $role") }
                }
            }
            Text(line, style = sys(m.rowFont), maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (local) Text("På $serverName", style = sys(13f), color = PersonColor.highlight, maxLines = 1)
        }
    }
}
