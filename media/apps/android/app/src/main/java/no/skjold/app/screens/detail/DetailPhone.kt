package no.skjold.app.screens.detail

import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.rounded.Bookmark
import androidx.compose.material.icons.rounded.BookmarkBorder
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.CheckCircleOutline
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.DownloadDone
import androidx.compose.material.icons.rounded.ExpandCircleDown
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material.icons.rounded.StarBorder
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import no.skjold.app.cast.CastButton
import no.skjold.app.cast.CastController
import no.skjold.app.screens.arr.MissingEpisodesSection
import no.skjold.app.ui.components.Img
import no.skjold.core.model.ItemDetail
import no.skjold.core.model.ItemType
import no.skjold.core.util.creditGroups
import no.skjold.core.util.displayRole
import kotlin.math.max
import kotlin.math.min

// Detaljsiden på telefonen, som iPhone-siden i iOS-appen (DetailView.swift, `phoneContent`): et kort under statuslinjen
// med hjørner 40, bildet øverst ruller med innholdet og fargefeltet fra bildet ligger fast bak. Rullet: et fargebånd med
// tittelen i midten og (filmer og episoder) «Se» festet under den. Dra ned fra toppen for å lukke.

private object PhoneMetrics {
    val cardRadius = 40.dp
    val dismissPull = 110.dp
    val titleBlockBottom = 391.5.dp
    val logoWidth = 370.dp
    val logoHeight = 125.dp
    val logoToTitle = 9.5.dp
    val metaTop = 6.dp
    val metaHeight = 24.dp
    val ratingsTop = 6.dp
    val playTop = 23.dp
    val circlesTop = 16.dp
    val textTop = 26.dp
    val tableTop = 31.5.dp
    val artHeight = 400.dp
    val pinnedPlayTop = 53.7.dp
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun PhoneDetail(ui: DetailUi) {
    val d = ui.detail
    val state = ui.state
    val tint = rememberTintField(d)
    val listState = rememberLazyListState()
    val density = LocalDensity.current
    val view = LocalView.current
    val isFirst = remember { ui.navigator.isFirstDetailPage() }

    // ---- dra ned for å lukke
    var pull by remember { mutableFloatStateOf(0f) }
    var dismissed by remember { mutableStateOf(false) }
    val dismissPx = with(density) { PhoneMetrics.dismissPull.toPx() }
    val armed = pull > dismissPx
    LaunchedEffect(armed) {
        if (armed) {
            view.performHapticFeedback(
                if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE else HapticFeedbackConstants.CLOCK_TICK,
            )
        }
    }
    val connection = remember(listState) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                // Drar du opp igjen mens siden er dratt ned, går kortet tilbake før listen ruller.
                if (pull > 0f && available.y < 0f && source == NestedScrollSource.UserInput) {
                    val used = max(available.y, -pull)
                    pull += used
                    return Offset(0f, used)
                }
                return Offset.Zero
            }

            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source == NestedScrollSource.UserInput && available.y > 0f && !listState.canScrollBackward) {
                    // Gummistrikk: kortet følger fingeren halvveis (som når en side i iOS dras forbi toppen)
                    pull += available.y * 0.5f
                    return Offset(0f, available.y)
                }
                return Offset.Zero
            }

            override suspend fun onPreFling(available: Velocity): Velocity {
                if (pull <= 0f) return Velocity.Zero
                if (pull > dismissPx && !dismissed) {
                    dismissed = true
                    ui.navigator.back()
                    return available
                }
                animate(pull, 0f, animationSpec = spring(stiffness = 600f)) { value, _ -> pull = value }
                return available
            }
        }
    }
    val pullDp = with(density) { pull.toDp().value }

    // ---- rullet: båndet og den festede «Se»-knappen
    val scrolledLimit = with(density) { (PhoneMetrics.titleBlockBottom - 50.dp).toPx() }
    val scrolled by remember {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > scrolledLimit }
    }
    var cardTop by remember { mutableFloatStateOf(0f) }
    var playTop by remember { mutableFloatStateOf(Float.MAX_VALUE) }
    val pinLimit = with(density) { PhoneMetrics.pinnedPlayTop.toPx() }
    val pinsPlay = d.type == ItemType.MOVIE || d.type == ItemType.EPISODE
    val pinPlay = pinsPlay && (listState.firstVisibleItemIndex > 0 || playTop - cardTop < pinLimit)

    val bottomInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    Box(Modifier.fillMaxSize()) {
        Box(
            Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .graphicsLayer {
                    val s = 1f - min(pullDp, 240f) / 2400f
                    scaleX = s
                    scaleY = s
                    transformOrigin = TransformOrigin(0.5f, 1f)
                    shape = RoundedCornerShape(topStart = PhoneMetrics.cardRadius, topEnd = PhoneMetrics.cardRadius)
                    clip = true
                }
                .onGloballyPositioned { cardTop = it.positionInRoot().y },
        ) {
            TintBackground(tint)
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize().nestedScroll(connection),
                contentPadding = PaddingValues(bottom = 60.dp + bottomInset),
                verticalArrangement = Arrangement.spacedBy(Plex.section),
            ) {
                item("header") {
                    PhoneHeader(ui, hidePlay = pinPlay) { y -> playTop = y }
                }
                phoneSections(ui)
            }

            // Toppen: båndet, knappene, tittelen og den festede «Se»
            Box(Modifier.fillMaxWidth()) {
                AnimatedVisibility(scrolled, enter = fadeIn(tween(200)), exit = fadeOut(tween(200))) {
                    ScrolledBand(tint?.palette?.topColor ?: Color.Black, if (pinPlay) 124.dp else 120.dp)
                }
                Box(Modifier.fillMaxWidth().padding(start = Plex.gutter, end = Plex.gutter, top = 16.dp)) {
                    DetailCircleButton(
                        if (isFirst) Icons.Rounded.Close else Icons.AutoMirrored.Rounded.KeyboardArrowLeft,
                        if (isFirst) "Lukk" else "Tilbake",
                        { ui.navigator.back() },
                    )
                    CastCircle(Modifier.align(Alignment.TopEnd))
                    AnimatedVisibility(
                        scrolled,
                        enter = fadeIn(tween(200)),
                        exit = fadeOut(tween(200)),
                        modifier = Modifier.align(Alignment.Center).padding(horizontal = 44.dp),
                    ) {
                        Text(
                            scrolledTitle(d),
                            style = sys(17.5f, FontWeight.SemiBold),
                            color = Color.White,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
                if (pinPlay) {
                    WhitePlayButton(
                        phonePlayTitle(d, state), resumeProgress(d), { ui.playMain() },
                        Modifier.padding(start = Plex.gutter, end = Plex.gutter, top = PhoneMetrics.pinnedPlayTop).fillMaxWidth(),
                        pinned = true,
                    )
                }
            }

            // ⌄ øverst mens siden dras ned; fylt sirkel når slipp lukker den
            val progress = min(1f, pull / dismissPx)
            Icon(
                if (armed) Icons.Rounded.ExpandCircleDown else Icons.Rounded.KeyboardArrowDown,
                null,
                tint = Color.White,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 22.dp)
                    .size(26.dp)
                    .alpha(progress)
                    .scale(0.8f + 0.2f * progress),
            )
        }
    }
}

/** «Serie (2026)»; episoder og sesonger viser serien. */
private fun scrolledTitle(d: ItemDetail): String {
    if (d.type == ItemType.EPISODE || d.type == ItemType.SEASON) return d.showTitle ?: d.title
    return d.year?.let { "${d.title} ($it)" } ?: d.title
}

/** Fargen fra toppen av bildet bak tittelen når siden er rullet (tonet ut nederst). */
@Composable
private fun ScrolledBand(color: Color, height: androidx.compose.ui.unit.Dp) {
    Box(
        Modifier
            .fillMaxWidth()
            .height(height)
            .background(
                Brush.verticalGradient(
                    0f to color.copy(alpha = 0.92f),
                    0.62f to color.copy(alpha = 0.92f),
                    1f to color.copy(alpha = 0f),
                ),
            ),
    )
}

/** Cast i den runde knappen oppe til høyre (bare når Google Cast finnes på telefonen). */
@Composable
internal fun CastCircle(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    if (remember { CastController.get(context) } == null) return
    Box(
        modifier
            .size(44.dp)
            .clip(CircleShape)
            .background(Color.Black.copy(alpha = 0.32f)),
        contentAlignment = Alignment.Center,
    ) {
        CastButton()
    }
}

// ---------------------------------------------------------------- toppen

@Composable
private fun PhoneHeader(ui: DetailUi, hidePlay: Boolean, onPlayTop: (Float) -> Unit) {
    val d = ui.detail
    Box(Modifier.fillMaxWidth()) {
        PhoneArtwork(d)
        Column(
            Modifier.fillMaxWidth().padding(horizontal = Plex.gutter),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.fillMaxWidth().height(PhoneMetrics.titleBlockBottom), contentAlignment = Alignment.BottomCenter) {
                PhoneTitleBlock(ui)
            }
            if (hasMeta(d)) {
                DetailMetaLine(
                    d, pad = false, onSeason = { ui.navigator.detail(it) },
                    modifier = Modifier.padding(top = PhoneMetrics.metaTop).height(PhoneMetrics.metaHeight),
                )
            }
            if (d.type != ItemType.EPISODE && hasRatings(d)) {
                DetailRatings(d, pad = false, modifier = Modifier.padding(top = PhoneMetrics.ratingsTop))
            }
            WhitePlayButton(
                phonePlayTitle(d, ui.state), resumeProgress(d), { ui.playMain() },
                Modifier
                    .padding(top = PhoneMetrics.playTop)
                    .fillMaxWidth()
                    .alpha(if (hidePlay) 0f else 1f)
                    .onGloballyPositioned { onPlayTop(it.positionInRoot().y) },
            )
            PhoneActionRow(ui, Modifier.padding(top = PhoneMetrics.circlesTop))
            PhoneTextBlock(d)
        }
    }
}

/** Bildet øverst: hele bredden, 400 høyt, tonet ut nedover. Episoder viser bildet dempet. */
@Composable
private fun PhoneArtwork(d: ItemDetail) {
    val url = no.skjold.core.Skjold.graph.urls.image(d.backdropUrl ?: d.thumbUrl ?: d.posterUrl, 1280)
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = Modifier
            .fillMaxWidth()
            .height(PhoneMetrics.artHeight)
            .graphicsLayer {
                alpha = if (d.type == ItemType.EPISODE) 0.42f else 1f
                compositingStrategy = CompositingStrategy.Offscreen
            }
            .drawWithContent {
                drawContent()
                drawRect(
                    Brush.verticalGradient(
                        0f to Color.Black,
                        0.4f to Color.Black,
                        0.62f to Color.Black.copy(alpha = 0.45f),
                        0.9f to Color.Transparent,
                    ),
                    blendMode = BlendMode.DstIn,
                )
            },
    )
}

/** Logoen (høyst 370 × 125, bunnstilt) og på sesonger og episoder tittelen med ⌄ under. Logoen går til serien. */
@Composable
private fun PhoneTitleBlock(ui: DetailUi) {
    val d = ui.detail
    val nested = d.type == ItemType.SEASON || d.type == ItemType.EPISODE
    val showId = d.showId
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(PhoneMetrics.logoToTitle)) {
        Box(
            if (nested && showId != null) {
                Modifier.clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClickLabel = "Gå til serien") { ui.navigator.detail(showId) }
            } else Modifier,
        ) {
            val logo = Img.logo(d, 740)
            val name = if (nested) d.showTitle ?: d.title else d.title
            if (logo != null) {
                AsyncImage(
                    model = logo,
                    contentDescription = name,
                    contentScale = ContentScale.Fit,
                    alignment = Alignment.BottomCenter,
                    modifier = Modifier.widthIn(max = PhoneMetrics.logoWidth).fillMaxWidth().height(PhoneMetrics.logoHeight),
                )
            } else {
                Text(
                    name,
                    style = sys(34f, FontWeight.ExtraBold, lineHeight = 38f).copy(
                        letterSpacing = (-0.6).sp,
                        shadow = Shadow(Color.Black.copy(alpha = 0.35f), blurRadius = 20f),
                    ),
                    color = Color.White,
                    textAlign = TextAlign.Center,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.widthIn(max = PhoneMetrics.logoWidth),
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
                    }
                    .padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(d.title, style = sys(18.5f, FontWeight.SemiBold), color = Color.White.copy(alpha = 0.88f), maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                Icon(Icons.Rounded.KeyboardArrowDown, null, tint = Color.White.copy(alpha = 0.88f), modifier = Modifier.size(20.dp))
            }
        }
    }
}

// ---------------------------------------------------------------- de runde knappene

private enum class PhoneAction { Favorite, Trailer, Rate, Played, Download, More }

private fun phoneActions(ui: DetailUi): List<PhoneAction> {
    val trailer = ui.hasTrailer
    val list = mutableListOf(PhoneAction.Favorite)
    when (ui.detail.type) {
        ItemType.SHOW -> {
            if (trailer) list += PhoneAction.Trailer
            list += listOf(PhoneAction.Rate, PhoneAction.Played, PhoneAction.More)
        }
        ItemType.MOVIE -> list += if (trailer) {
            listOf(PhoneAction.Trailer, PhoneAction.Played, PhoneAction.Download, PhoneAction.More)
        } else {
            listOf(PhoneAction.Rate, PhoneAction.Played, PhoneAction.Download, PhoneAction.More)
        }
        else -> list += listOf(PhoneAction.Rate, PhoneAction.Played, PhoneAction.Download, PhoneAction.More)
    }
    return list
}

/** Knappene under «Se»: 40 dp sirkler, 72 fra midte til midte (smalere på smale telefoner), midtstilt. */
@Composable
private fun PhoneActionRow(ui: DetailUi, modifier: Modifier) {
    val d = ui.detail
    val actions = phoneActions(ui)
    BoxWithConstraints(modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        val slot = minOf(72.dp, maxWidth / actions.size)
        Row(horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.Top) {
            for (action in actions) {
                val m = Modifier.widthIn(max = slot)
                when (action) {
                    PhoneAction.Favorite -> ActionSlot(
                        if (d.userData.favorite) Icons.Rounded.Bookmark else Icons.Rounded.BookmarkBorder,
                        if (d.userData.favorite) "I favoritter" else "Legg til i favoritter",
                        { ui.vm.toggleFavorite() }, modifier = m,
                    )
                    PhoneAction.Trailer -> ActionSlot(Icons.Rounded.Movie, "Se trailer", { ui.playTrailer() }, modifier = m)
                    PhoneAction.Rate -> Box(m) {
                        var open by remember { mutableStateOf(false) }
                        val rating = ui.state.userRating
                        ActionSlot(
                            if (rating == null) Icons.Rounded.StarBorder else Icons.Rounded.Star,
                            rating?.let { "Vurdert ${it / 2} av 5" } ?: "Vurder",
                            { open = true },
                        )
                        ExpressiveMenu(open, { open = false }) {
                            RatingMenuItems(rating) { stars -> open = false; ui.vm.setRating(stars) }
                        }
                    }
                    PhoneAction.Played -> ActionSlot(
                        if (d.userData.played) Icons.Rounded.CheckCircle else Icons.Rounded.CheckCircleOutline,
                        if (d.userData.played) "Merk som usett" else "Merk som sett",
                        { ui.vm.togglePlayed() }, modifier = m,
                    )
                    PhoneAction.Download -> DownloadSlot(ui, pad = false, modifier = m)
                    PhoneAction.More -> Box(m) {
                        var open by remember { mutableStateOf(false) }
                        ActionSlot(Icons.Rounded.MoreVert, "Mer", { open = true })
                        DetailMoreMenu(
                            ui, open, { open = false },
                            phoneRate = PhoneAction.Rate !in actions,
                            phoneDownloadShow = d.type == ItemType.SHOW,
                        )
                    }
                }
            }
        }
    }
}

/**
 * Last ned: filmer og episoder viser fremdriften mens de lastes (trykk: nedlastingene) og «Lastet ned» når de er ferdige
 * (trykk: slett); serier og sesonger laster ned alt («Last ned serien» / «Last ned sesongen»).
 */
@Composable
internal fun DownloadSlot(ui: DetailUi, pad: Boolean, modifier: Modifier = Modifier) {
    val d = ui.detail
    if (d.type == ItemType.MOVIE || d.type == ItemType.EPISODE) {
        val o = ui.offline
        when {
            o != null && o.isActive -> ActionSlot(null, "Laster ned", { ui.navigator.downloads() }, pad, modifier) {
                ResumeRing(o.progress, 20.dp, Color.White, Color.White.copy(alpha = 0.25f), 2.dp)
            }
            o != null && o.isCompleted -> ActionSlot(Icons.Rounded.DownloadDone, "Lastet ned", { ui.downloadTapped() }, pad, modifier)
            else -> ActionSlot(Icons.Rounded.Download, "Last ned", { ui.downloadTapped() }, pad, modifier)
        }
    } else {
        ActionSlot(
            Icons.Rounded.Download,
            if (d.type == ItemType.SHOW) "Last ned serien" else "Last ned sesongen",
            { ui.onSheet(DetailSheet.QualityAll) }, pad, modifier,
        )
    }
}

/** Omtalen (15, tre linjer til du trykker), «Regissert av …» og tabellen (filmer og episoder). */
@Composable
private fun PhoneTextBlock(d: ItemDetail) {
    val crew = crewLine(d)
    val overview = d.overview.orEmpty()
    val source = if (d.type == ItemType.MOVIE || d.type == ItemType.EPISODE) d.mediaSources.firstOrNull() else null
    var expanded by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        if (overview.isNotEmpty() || crew != null) {
            Column(Modifier.padding(top = PhoneMetrics.textTop), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (overview.isNotEmpty()) {
                    Text(
                        overview,
                        style = sys(15f, lineHeight = 20f),
                        color = Color.White.copy(alpha = 0.9f),
                        maxLines = if (expanded) Int.MAX_VALUE else 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clickable(
                            interactionSource = null,
                            indication = null,
                            role = Role.Button,
                            onClickLabel = if (expanded) "Vis mindre" else "Vis mer",
                        ) { expanded = !expanded },
                    )
                }
                if (crew != null) {
                    Text(crew, style = sys(12.5f, FontWeight.SemiBold), color = White60, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        if (source != null) {
            TechTable(
                source, pad = false,
                modifier = Modifier.padding(top = if (overview.isEmpty() && crew == null) PhoneMetrics.textTop else PhoneMetrics.tableTop),
            )
        }
    }
}

// ---------------------------------------------------------------- seksjonene

/**
 * Sesongene, episodene, rolleliste og stab, manglende episoder, trailere og ekstra, lignende, «Mer fra <studio>»,
 * «Mer med <skuespiller>» og informasjonen, 34 mellom hver.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun androidx.compose.foundation.lazy.LazyListScope.phoneSections(ui: DetailUi) {
    val d = ui.detail
    val state = ui.state
    val nav = ui.navigator
    if (d.type == ItemType.SHOW && state.seasons.isNotEmpty()) {
        item("seasons") {
            PlexPosterRow(
                if (state.seasons.size == 1) "1 sesong" else "${state.seasons.size} sesonger",
                state.seasons, pad = false, onOpen = { nav.detail(it.id) },
                cardSubtitle = { s -> s.childCount?.let { if (it == 1) "1 episode" else "$it episoder" } },
            )
        }
    }
    if (d.type == ItemType.SEASON) {
        item("episodes") {
            Column(verticalArrangement = Arrangement.spacedBy(Plex.headerToContent)) {
                val eps = state.episodes
                PlexHeader(if (eps.size == 1) "1 episode" else if (eps.isEmpty()) "Episoder" else "${eps.size} episoder", pad = false)
                if (state.episodesLoading) {
                    Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator(color = MaterialTheme.colorScheme.primary)
                    }
                }
                Column(Modifier.padding(horizontal = Plex.gutter)) {
                    eps.forEachIndexed { index, ep ->
                        PlexEpisodeRow(
                            ep, pad = false, offline = ui.offlineFor(ep.id),
                            onPlay = { fromStart -> ui.play(ep, fromStart) },
                            onOpen = { nav.detail(ep.id) },
                            onTogglePlayed = { ui.vm.toggleEpisodePlayed(ep) },
                            onDownload = { ui.vm.download(ep, defaultQuality()) { "«${ep.title}» er lagt i nedlastingskøen." } },
                            modifier = Modifier.padding(vertical = 6.25.dp),
                        )
                        if (index < eps.lastIndex) HorizontalDivider(thickness = 0.5.dp, color = Color.White.copy(alpha = 0.1f))
                    }
                }
            }
        }
    }
    val (behind, actors) = d.creditGroups()
    if (behind.isNotEmpty() || actors.isNotEmpty()) {
        item("cast") {
            Column(verticalArrangement = Arrangement.spacedBy(Plex.headerToContent)) {
                PlexHeader("Rolleliste og stab", pad = false, onClick = { ui.onSheet(DetailSheet.Credits) })
                LazyRow(contentPadding = PaddingValues(horizontal = Plex.gutter), horizontalArrangement = Arrangement.spacedBy(Plex.posterSpacing)) {
                    items((actors + behind).distinctBy { it.personId + "|" + it.role }, key = { it.personId + "|" + it.role }) { credit ->
                        PlexPersonCircle(credit.name, credit.displayRole(), credit.profileUrl, pad = false, onClick = { nav.person(credit.personId) })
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
                modifier = Modifier.padding(horizontal = Plex.gutter),
            )
        }
    }
    if (state.extras.isNotEmpty()) {
        item("extras") { PlexExtrasRow(state.extras, d.backdropUrl) { nav.play(it.id) } }
    }
    if ((d.type == ItemType.MOVIE || d.type == ItemType.SHOW) && state.similar.isNotEmpty()) {
        item("similar") {
            PlexPosterRow(if (d.type == ItemType.SHOW) "Lignende serier" else "Lignende filmer", state.similar, pad = false, onOpen = { nav.detail(it.id) })
        }
    }
    val studio = state.studioName
    if (studio != null && state.studioItems.isNotEmpty()) {
        item("studio") { PlexPosterRow("Mer fra $studio", state.studioItems, pad = false, onOpen = { nav.detail(it.id) }) }
    }
    val with = state.moreWith
    if (with != null && state.moreWithItems.isNotEmpty()) {
        item("more-with") {
            PlexPosterRow(
                "Mer med ${with.name}", state.moreWithItems, pad = false, onOpen = { nav.detail(it.id) },
                onHeaderClick = { nav.person(with.personId) },
            )
        }
    }
    item("info") { DetailInfoSection(d, pad = false, modifier = Modifier.padding(horizontal = Plex.gutter)) }
}

/** Kvaliteten «Last ned» i episodemenyen bruker (brukerens valg for mobilnett, ellers 720p). */
internal fun defaultQuality(): no.skjold.core.model.Quality {
    val id = no.skjold.core.Skjold.graph.session.current.user?.preferences?.qualityCellular ?: "720p-3"
    return no.skjold.core.model.Quality(id = id, label = id)
}
