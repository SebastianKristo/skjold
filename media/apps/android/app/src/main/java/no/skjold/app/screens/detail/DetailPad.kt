package no.skjold.app.screens.detail

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import no.skjold.app.screens.arr.MissingEpisodesSection
import no.skjold.app.ui.components.CreditDivider
import no.skjold.app.ui.components.Img
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.core.Skjold
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemType
import no.skjold.core.util.creditGroups
import no.skjold.core.util.displayRole

// Detaljsiden på nettbrett, som iPad-siden i iOS-appen (DetailView.swift, `padContent`): toppen med bakgrunnsbildet oppe
// til høyre ruller med innholdet, fargefeltet bak ligger fast. Logoen nede til venstre, metalinjen, vurderingene,
// «Spill av» og de runde knappene på én rad, omtalen og tabellen; så seksjonene.

private object PadMetrics {
    val gutter = 48.dp
    val titleBlockBottom = 308.dp
    val logoWidth = 294.dp
    val logoHeight = 127.dp
    val logoToTitle = 12.5.dp
    val metaTop = 9.5.dp
    val metaHeight = 22.dp
    val ratingsTop = 8.dp
    val actionsTop = 24.dp
    val circle = 40.dp
    val slot = 72.dp
    val playToCircle = 32.dp
    val actionsWidth = 662.dp
    val overviewTop = 30.dp
    val overviewWidth = 680.dp
    val crewTop = 10.dp
    val tableTop = 34.dp
    const val backdropFraction = 0.72f
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun PadDetail(ui: DetailUi) {
    val d = ui.detail
    val tint = rememberTintField(d)
    val listState = rememberLazyListState()
    val density = LocalDensity.current
    val limit = with(density) { (PadMetrics.titleBlockBottom - 40.dp).toPx() }
    val scrolled by remember { derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > limit } }
    val bottomInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    Box(Modifier.fillMaxSize()) {
        TintBackground(tint)
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(bottom = 60.dp + bottomInset),
            verticalArrangement = Arrangement.spacedBy(Plex.padSection),
        ) {
            item("header") { PadHeader(ui) }
            padSections(ui)
        }

        // Rullet: tittelen i et bånd øverst (som navigasjonslinjen på iPad)
        AnimatedVisibility(scrolled, enter = fadeIn(tween(200)), exit = fadeOut(tween(200))) {
            Box(
                Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            0f to (tint?.palette?.topColor ?: ArtworkTint.base).copy(alpha = 0.94f),
                            0.7f to (tint?.palette?.topColor ?: ArtworkTint.base).copy(alpha = 0.94f),
                            1f to Color.Transparent,
                        ),
                    )
                    .statusBarsPadding()
                    .height(76.dp),
                contentAlignment = Alignment.TopCenter,
            ) {
                Text(
                    padScrolledTitle(d),
                    style = sys(16f, FontWeight.SemiBold),
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(top = 26.dp, start = 120.dp, end = 120.dp),
                )
            }
        }
        Box(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 24.dp, end = 24.dp, top = 14.dp)) {
            DetailCircleButton(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, "Tilbake", { ui.navigator.back() })
            CastCircle(Modifier.align(Alignment.TopEnd))
        }
    }
}

/** Tittelen i båndet: «Serie», «Sesong 2», episodens tittel eller filmen. */
private fun padScrolledTitle(d: ItemDetail): String = when (d.type) {
    ItemType.SEASON, ItemType.EPISODE -> listOfNotNull(d.showTitle, d.title).joinToString(" – ")
    else -> d.title
}

@Composable
private fun PadHeader(ui: DetailUi) {
    val d = ui.detail
    Box(Modifier.fillMaxWidth()) {
        PadArtwork(d, Modifier.align(Alignment.TopEnd))
        Column(Modifier.fillMaxWidth().padding(horizontal = PadMetrics.gutter)) {
            Box(Modifier.fillMaxWidth().height(PadMetrics.titleBlockBottom), contentAlignment = Alignment.BottomStart) {
                PadTitleBlock(ui)
            }
            if (hasMeta(d)) {
                DetailMetaLine(
                    d, pad = true, onSeason = { ui.navigator.detail(it) },
                    modifier = Modifier.padding(top = PadMetrics.metaTop).height(PadMetrics.metaHeight),
                )
            }
            if (hasRatings(d)) DetailRatings(d, pad = true, modifier = Modifier.padding(top = PadMetrics.ratingsTop))
            PadActions(ui, Modifier.padding(top = PadMetrics.actionsTop))
            val crew = crewLine(d)
            val overview = d.overview.orEmpty()
            if (overview.isNotEmpty() || crew != null) {
                PadOverview(overview, crew, Modifier.padding(top = PadMetrics.overviewTop))
            }
            if (d.type == ItemType.MOVIE || d.type == ItemType.EPISODE) {
                d.mediaSources.firstOrNull()?.let { source ->
                    TechTable(
                        source, pad = true,
                        modifier = Modifier.padding(top = if (overview.isNotEmpty() || crew != null) PadMetrics.tableTop else PadMetrics.overviewTop),
                    )
                }
            }
        }
    }
}

/**
 * Bakgrunnsbildet oppe til høyre (72 % av bredden, 16:9): borte til venstre og sterkt fra 42 % av bredden; nedover
 * fullt til 58 % av høyden og borte ved 80 %.
 */
@Composable
private fun PadArtwork(d: ItemDetail, modifier: Modifier) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val width = maxWidth * PadMetrics.backdropFraction
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopEnd) {
            AsyncImage(
                model = Skjold.graph.urls.image(d.backdropUrl ?: d.thumbUrl, 1600),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = modifier
                    .width(width)
                    .height(width * 9f / 16f)
                    .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                    .drawWithContent {
                        drawContent()
                        drawRect(
                            Brush.horizontalGradient(0f to Color.Transparent, 0.22f to Color.Black.copy(alpha = 0.55f), 0.42f to Color.Black),
                            blendMode = BlendMode.DstIn,
                        )
                        drawRect(
                            Brush.verticalGradient(0f to Color.Black, 0.58f to Color.Black, 0.69f to Color.Black.copy(alpha = 0.4f), 0.8f to Color.Transparent),
                            blendMode = BlendMode.DstIn,
                        )
                    },
            )
        }
    }
}

/** Logoen (høyst 294 × 127, nede til venstre) og på sesonger og episoder tittelen med ⌄ (12,5 under). */
@Composable
private fun PadTitleBlock(ui: DetailUi) {
    val d = ui.detail
    val nested = d.type == ItemType.SEASON || d.type == ItemType.EPISODE
    val showId = d.showId
    Column(verticalArrangement = Arrangement.spacedBy(PadMetrics.logoToTitle)) {
        Box(
            if (nested && showId != null) {
                Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClickLabel = "Gå til serien") { ui.navigator.detail(showId) }
            } else Modifier,
        ) {
            val logo = Img.logo(d, 600)
            val name = if (nested) d.showTitle ?: d.title else d.title
            if (logo != null) {
                AsyncImage(
                    model = logo,
                    contentDescription = name,
                    contentScale = ContentScale.Fit,
                    alignment = Alignment.BottomStart,
                    modifier = Modifier.width(PadMetrics.logoWidth).height(PadMetrics.logoHeight),
                )
            } else {
                Text(
                    name,
                    style = TextStyle(
                        fontFamily = SoraFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 44.sp,
                        lineHeight = 48.sp,
                        letterSpacing = (-0.6).sp,
                        shadow = Shadow(Color.Black.copy(alpha = 0.35f), blurRadius = 20f),
                    ),
                    color = Color.White,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = 560.dp),
                )
            }
        }
        if (nested) {
            val episode = d.type == ItemType.EPISODE
            Row(
                Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable(role = Role.Button, onClickLabel = if (episode) "Velg episode" else "Velg sesong") {
                        ui.onSheet(if (episode) DetailSheet.EpisodePicker else DetailSheet.SeasonPicker)
                    },
                horizontalArrangement = Arrangement.spacedBy(5.5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(d.title, style = sys(20.5f, FontWeight.Bold), color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                Icon(Icons.Rounded.KeyboardArrowDown, null, tint = Color.White, modifier = Modifier.size(18.dp))
            }
        }
    }
}

/**
 * «Spill av» og de runde knappene på samme rad, 32 fra knappen til første sirkel. Knappen fyller det som er igjen av
 * 662 (minst 220). Er det ikke plass, står knappen over knappene.
 */
@Composable
private fun PadActions(ui: DetailUi, modifier: Modifier) {
    val d = ui.detail
    val resumable = resumeProgress(d) != null
    val count = 3 + (if (resumable) 1 else 0) + (if (ui.hasTrailer) 1 else 0) +
        (if (d.type in listOf(ItemType.MOVIE, ItemType.EPISODE, ItemType.SHOW, ItemType.SEASON)) 1 else 0)
    val playWidth = maxOf(220.dp, PadMetrics.actionsWidth - PadMetrics.slot * count)
    val inset = (PadMetrics.slot - PadMetrics.circle) / 2
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val fits = playWidth + PadMetrics.playToCircle - inset + PadMetrics.slot * count <= maxWidth
        val play: @Composable () -> Unit = {
            Box(Modifier.width(playWidth).height(PadMetrics.circle), contentAlignment = Alignment.Center) {
                WhitePlayButton(padPlayTitle(d, ui.state), resumeProgress(d), { ui.playMain() }, Modifier.fillMaxWidth(), fontSize = 17f, iconSize = 14.dp)
            }
        }
        if (fits) {
            Row(horizontalArrangement = Arrangement.spacedBy(PadMetrics.playToCircle - inset), verticalAlignment = Alignment.Top) {
                play()
                PadActionIcons(ui)
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
                play()
                Box(Modifier.offset(x = -inset)) { PadActionIcons(ui) }
            }
        }
    }
}

/** Start på nytt, favoritt, trailer, sett, last ned og «Mer». */
@Composable
private fun PadActionIcons(ui: DetailUi) {
    val d = ui.detail
    Row(verticalAlignment = Alignment.Top) {
        if (resumeProgress(d) != null) {
            ActionSlot(Icons.Rounded.Replay, "Start på nytt", { playTarget(d, ui.state)?.let { ui.play(it, fromStart = true) } }, pad = true)
        }
        ActionSlot(
            if (d.userData.favorite) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
            if (d.userData.favorite) "I favoritter" else "Legg til i favoritter",
            { ui.vm.toggleFavorite() }, pad = true,
        )
        if (ui.hasTrailer) ActionSlot(Icons.Rounded.Movie, "Se trailer", { ui.playTrailer() }, pad = true)
        ActionSlot(
            if (d.userData.played) Icons.Rounded.CheckCircle else Icons.Rounded.CheckCircleOutline,
            if (d.userData.played) "Merk som usett" else "Merk som sett",
            { ui.vm.togglePlayed() }, pad = true,
        )
        if (d.type in listOf(ItemType.MOVIE, ItemType.EPISODE, ItemType.SHOW, ItemType.SEASON)) DownloadSlot(ui, pad = true)
        Box {
            var open by remember { mutableStateOf(false) }
            ActionSlot(Icons.Rounded.MoreHoriz, "Mer", { open = true }, pad = true)
            DetailMoreMenu(ui, open, { open = false }, phoneRate = true, phoneDownloadShow = false)
        }
    }
}

/** Omtalen 14 (høyst 680 bred, tre linjer til du trykker) og «Regissert av …» 10 under. */
@Composable
private fun PadOverview(overview: String, crew: String?, modifier: Modifier) {
    var expanded by remember { mutableStateOf(false) }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(PadMetrics.crewTop)) {
        if (overview.isNotEmpty()) {
            Text(
                overview,
                style = sys(14f, lineHeight = 19.3f),
                color = Color.White.copy(alpha = 0.85f),
                maxLines = if (expanded) Int.MAX_VALUE else 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .widthIn(max = PadMetrics.overviewWidth)
                    .clickable(interactionSource = null, indication = null, role = Role.Button, onClickLabel = if (expanded) "Vis mindre" else "Vis mer") {
                        expanded = !expanded
                    },
            )
        }
        if (crew != null) Text(crew, style = sys(12f, FontWeight.SemiBold), color = White60, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

/** Sesongene, episodene (sesonger), rolleliste og stab, manglende episoder, «Mer som dette» og informasjonen. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun LazyListScope.padSections(ui: DetailUi) {
    val d = ui.detail
    val state = ui.state
    val nav = ui.navigator
    if (d.type == ItemType.SHOW && state.seasons.isNotEmpty()) {
        item("seasons") {
            PlexPosterRow(
                if (state.seasons.size == 1) "1 sesong" else "${state.seasons.size} sesonger",
                state.seasons, pad = true, onOpen = { nav.detail(it.id) },
                cardSubtitle = { s -> s.childCount?.let { if (it == 1) "1 episode" else "$it episoder" } },
            )
        }
    }
    if (d.type == ItemType.SEASON) {
        item("episodes") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                val eps = state.episodes
                PlexHeader(if (eps.isEmpty()) "Episoder" else if (eps.size == 1) "1 episode" else "${eps.size} episoder", pad = true)
                if (state.episodesLoading) {
                    Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator(color = MaterialTheme.colorScheme.primary)
                    }
                }
                Column(Modifier.padding(horizontal = PadMetrics.gutter - 6.dp)) {
                    eps.forEachIndexed { index, ep ->
                        PlexEpisodeRow(
                            ep, pad = true, offline = ui.offlineFor(ep.id),
                            onPlay = { fromStart -> ui.play(ep, fromStart) },
                            onOpen = { nav.detail(ep.id) },
                            onTogglePlayed = { ui.vm.toggleEpisodePlayed(ep) },
                            onDownload = { ui.vm.download(ep, defaultQuality()) { "«${ep.title}» er lagt i nedlastingskøen." } },
                            modifier = Modifier.padding(vertical = 6.dp),
                        )
                        if (index < eps.lastIndex) {
                            HorizontalDivider(Modifier.padding(start = 6.dp), thickness = 0.5.dp, color = Color.White.copy(alpha = 0.1f))
                        }
                    }
                }
            }
        }
    }
    val (behind, actors) = d.creditGroups()
    if (behind.isNotEmpty() || actors.isNotEmpty()) {
        item("cast") {
            Column(verticalArrangement = Arrangement.spacedBy(15.dp)) {
                PlexHeader("Rolleliste og stab", pad = true, onClick = { ui.onSheet(DetailSheet.Credits) })
                LazyRow(contentPadding = PaddingValues(horizontal = PadMetrics.gutter), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    items(behind, key = { "b-" + it.personId }) { c ->
                        PlexPersonCircle(c.name, c.displayRole(), c.profileUrl, pad = true, onClick = { nav.person(c.personId) })
                    }
                    if (behind.isNotEmpty() && actors.isNotEmpty()) item("divider") { CreditDivider(135.dp) }
                    items(actors.distinctBy { it.personId + "|" + it.role }, key = { "a-" + it.personId + "|" + it.role }) { c ->
                        PlexPersonCircle(c.name, c.displayRole(), c.profileUrl, pad = true, onClick = { nav.person(c.personId) })
                    }
                }
            }
        }
    }
    if (d.type == ItemType.SHOW && state.missingTvdbId != null) {
        item("catalog") {
            state.missingTvdbId?.let { no.skjold.app.screens.arr.SeriesCatalogButton(it, d.title, d.posterUrl, d.backdropUrl, d.overview) }
        }
    }
    if (d.type == ItemType.SHOW && state.missing.isNotEmpty()) {
        item("missing") {
            MissingEpisodesSection(
                episodes = state.missing,
                busy = state.missingBusy,
                requested = state.missingRequested,
                onDownload = { eps -> ui.vm.requestMissing(eps) { it.serverText } },
                modifier = Modifier.padding(horizontal = PadMetrics.gutter),
            )
        }
    }
    if (state.similar.isNotEmpty()) {
        item("similar") { PlexPosterRow("Mer som dette", state.similar, pad = true, onOpen = { nav.detail(it.id) }) }
    }
    item("info") { DetailInfoSection(d, pad = true, modifier = Modifier.padding(horizontal = PadMetrics.gutter)) }
}
