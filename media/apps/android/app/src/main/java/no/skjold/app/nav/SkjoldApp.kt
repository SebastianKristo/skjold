package no.skjold.app.nav

import android.net.Uri
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.layout
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.IntState
import androidx.compose.ui.graphics.drawscope.clipRect
import no.skjold.app.ui.components.rememberCanvasCover
import androidx.compose.ui.unit.toSize
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.animation.core.LinearEasing
import android.provider.Settings
import androidx.compose.ui.platform.LocalDensity
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NamedNavArgument
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.layout.Box
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.LiveTv
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.dp
import no.skjold.app.screens.home.DiscoverScreen
import no.skjold.app.ui.components.LocalBottomChrome
import no.skjold.app.ui.components.LocalSharedCanvas
import no.skjold.app.ui.components.skjoldCanvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import kotlinx.coroutines.launch
import no.skjold.app.R
import no.skjold.app.cast.CastController
import no.skjold.app.cast.CastExpandedSheet
import no.skjold.app.screens.arr.ArrSearchScreen
import no.skjold.app.screens.arr.RequestsScreen
import no.skjold.app.screens.auth.ConnectScreen
import no.skjold.app.screens.calendar.CalendarScreen
import no.skjold.app.screens.profiles.ProfilesScreen
import no.skjold.app.screens.auth.LoginScreen
import no.skjold.app.screens.auth.SetupScreen
import no.skjold.app.screens.auth.SetupWizardScreen
import no.skjold.app.screens.detail.DetailScreen
import no.skjold.app.screens.downloads.DownloadsScreen
import no.skjold.app.screens.home.HomeScreen
import no.skjold.app.screens.library.LibraryScreen
import no.skjold.app.screens.livetv.LivePlayerScreen
import no.skjold.app.screens.livetv.LiveTvScreen
import no.skjold.app.screens.link.LinkDeviceScreen
import no.skjold.app.screens.party.PartyRoomScreen
import no.skjold.app.screens.party.PartyStartScreen
import no.skjold.app.screens.person.PersonScreen
import no.skjold.app.screens.player.BottomPlayerSlot
import no.skjold.app.screens.player.PlayerScreen
import no.skjold.app.screens.search.SearchScreen
import no.skjold.app.screens.settings.SettingsScreen
import no.skjold.app.ui.LocalPageEntering
import no.skjold.app.ui.PageEntering
import no.skjold.app.ui.Motion
import no.skjold.app.ui.Nyhet
import no.skjold.app.ui.Nyheter
import no.skjold.app.ui.NyheterArk
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.delay
import no.skjold.app.ui.rememberReducedMotion
import no.skjold.app.ui.theme.Skj
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import no.skjold.core.Skjold
import no.skjold.core.SkjoldGraph
import no.skjold.core.model.ItemType
import no.skjold.core.party.PartyCode

object Routes {
    const val CONNECT = "connect"
    const val LOGIN = "login"
    const val CLOUD_LOGIN = "cloud-login"
    const val SETUP = "setup"
    const val HOME = "home"
    const val MOVIES = "movies"
    const val SHOWS = "shows"
    const val SEARCH = "search"
    const val DOWNLOADS = "downloads"
    const val SETTINGS = "settings"
    const val DETAIL = "detail/{id}"
    const val PERSON = "person/{id}"
    const val GENRE = "genre/{type}/{name}"
    const val PLAYER = "player/{id}?start={start}&offline={offline}&party={party}"
    const val LINK = "link?code={code}"
    const val CALENDAR = "calendar"
    /** Favoritter og usett. */
    const val DISCOVER = "discover"
    const val ARR_SEARCH = "arr-search?q={q}"
    const val REQUESTS = "requests"
    /** «Hvem ser på?» from the profile menu. */
    const val PROFILES = "profiles"
    /** «Hvem ser på?» as the start screen of a household device (no args: safe as start destination). */
    const val PROFILES_START = "profiles-start"
    /** «Se sammen»: start en visning eller bli med med en kode. */
    const val PARTY = "party"
    /** «Se sammen»-rommet (blir med når siden åpnes). */
    const val PARTY_ROOM = "party/{code}"
    /** Direkte-TV: «Nå», «TV-guide» og «Opptak» (tab 0, 1, 2). */
    const val LIVETV = "livetv?tab={tab}"
    /** Direkte-TV-spilleren for en kanal. */
    const val LIVE_PLAYER = "live/{id}"
    /** Oppsettveiviseren for serveren (administrator). `again` = åpnet fra innstillingene. */
    const val SETUP_WIZARD = "setup-wizard?again={again}"

    fun detail(id: String) = "detail/${Uri.encode(id)}"
    fun person(id: String) = "person/${Uri.encode(id)}"
    fun genre(type: String, name: String) = "genre/${Uri.encode(type)}/${Uri.encode(name)}"
    fun link(code: String?) = "link?code=${Uri.encode(code.orEmpty())}"
    fun player(id: String, start: Double? = null, offline: Boolean = false, party: String? = null) =
        "player/${Uri.encode(id)}?start=${start ?: ""}&offline=$offline&party=${party.orEmpty()}"
    fun partyRoom(code: String) = "party/${Uri.encode(code)}"
    fun arrSearch(query: String?) = "arr-search?q=${Uri.encode(query.orEmpty())}"
    fun liveTv(tab: Int = 0) = "livetv?tab=$tab"
    fun livePlayer(channelId: String) = "live/${Uri.encode(channelId)}"
    fun setupWizard(again: Boolean) = "setup-wizard?again=$again"

    val fullscreen = setOf(CONNECT, LOGIN, CLOUD_LOGIN, SETUP, SETUP_WIZARD, PLAYER, PROFILES, PROFILES_START, LIVE_PLAYER)
}

/** Navigation actions passed to screens. */
class Navigator(private val nav: NavHostController) {
    /** På nettbrett åpnes Direkte-TV som fane. Settes av [SkjoldApp]. */
    var tablet: Boolean = false

    fun back() { nav.popBackStack() }
    fun detail(id: String) = nav.navigate(Routes.detail(id))

    /**
     * Tittelen i spilleren (serie, sesong, episode eller film): telefonen har ingen minispiller, så spilleren lukkes
     * (posisjonen lagres som vanlig) og siden åpnes. Lå siden rett under spilleren, går vi bare tilbake til den.
     */
    fun openFromPlayer(id: String) {
        nav.popBackStack()
        val below = nav.currentBackStackEntry
        if (below?.destination?.route == Routes.DETAIL && below.arguments?.getString("id") == id) return
        nav.navigate(Routes.detail(id))
    }
    fun person(id: String) = nav.navigate(Routes.person(id))

    /** Detaljsiden på telefonen: ✕ på den første siden, ‹ når den ligger over en annen detalj- eller personside. */
    fun isFirstDetailPage(): Boolean =
        nav.previousBackStackEntry?.destination?.route.let { it != Routes.DETAIL && it != Routes.PERSON }
    fun genre(type: String, name: String) = nav.navigate(Routes.genre(type, name))
    fun play(id: String, start: Double? = null, offline: Boolean = false) {
        // A Chromecast is connected: play on the TV, the phone is the remote (the series continues as a queue).
        val cast = CastController.current
        if (!offline && cast != null && cast.isConnected) {
            cast.cast(id, start)
            return
        }
        nav.navigate(Routes.player(id, start, offline))
    }

    /** Local playback even while casting (e.g. «Fortsett på telefonen»). */
    fun playLocally(id: String, start: Double? = null) = nav.navigate(Routes.player(id, start, false))
    fun settings() = nav.navigate(Routes.SETTINGS) { launchSingleTop = true }
    /** «Koble til en enhet» (approve a device that shows «Logg inn med kode»). */
    fun linkDevice(code: String? = null) = nav.navigate(Routes.link(code)) { launchSingleTop = true }
    /** Nedlastinger (fra profilmenyen, som på iPhone og iPad: ikke en fane). */
    fun downloads() = nav.navigate(Routes.DOWNLOADS) { launchSingleTop = true }
    /** Kalender er en fane (iOS: Kalender i fanelinjen). */
    fun calendar() = tab(Routes.CALENDAR)
    /** Søk åpnes over siden som er aktiv på både telefon og nettbrett. */
    fun search() = nav.navigate(Routes.SEARCH) { launchSingleTop = true }
    /** Favoritter (bokmerket oppe til høyre, som på iOS). */
    fun favorites() {
        nav.navigate(Routes.DISCOVER) { launchSingleTop = true }
    }
    /** Direkte-TV ([tab]: 0 = Nå, 1 = TV-guide, 2 = Opptak). En fane på nettbrett (iPad), en side på telefon. */
    fun liveTv(tab: Int = 0) =
        if (tablet) tab(Routes.liveTv(tab)) else nav.navigate(Routes.liveTv(tab)) { launchSingleTop = true }
    /** Direkte-TV-spilleren (alltid på denne enheten). */
    fun liveTvPlay(channelId: String) = nav.navigate(Routes.livePlayer(channelId))
    /** «Søk og last ned» (Sonarr/Radarr through Skjold). */
    fun arrSearch(query: String? = null) = nav.navigate(Routes.arrSearch(query)) { launchSingleTop = true }
    /** Admin «Forespørsler». */
    fun requests() = nav.navigate(Routes.REQUESTS) { launchSingleTop = true }
    /** «Bytt profil» from the profile menu. */
    fun switchProfile() = nav.navigate(Routes.PROFILES) { launchSingleTop = true }

    /** «Se sammen»-startsiden. [replaceRoom]: etter «Forlat rommet» / «Avslutt for alle» (rommet fjernes fra historikken). */
    fun party(replaceRoom: Boolean = false) {
        if (replaceRoom && nav.popBackStack(Routes.PARTY, inclusive = false)) return
        nav.navigate(Routes.PARTY) {
            launchSingleTop = true
            if (replaceRoom) popUpTo(Routes.PARTY_ROOM) { inclusive = true }
        }
    }

    /** «Se sammen»-rommet; fra avspilleren tilbake til rommet som allerede ligger i historikken. */
    fun partyRoom(code: String) {
        val current = nav.currentBackStackEntry
        if (current?.destination?.route == Routes.PARTY_ROOM && current.arguments?.getString("code") == code) return
        val previous = nav.previousBackStackEntry
        if (current?.destination?.route == Routes.PLAYER && previous?.destination?.route == Routes.PARTY_ROOM &&
            previous.arguments?.getString("code") == code
        ) {
            nav.popBackStack()
            return
        }
        nav.navigate(Routes.partyRoom(code)) { launchSingleTop = true }
    }

    /** Avspilleren som følger «Se sammen»-rommet [code] (alltid på denne enheten, ikke Chromecast). */
    fun playParty(id: String, start: Double?, code: String) = nav.navigate(Routes.player(id, start, false, code))

    fun tab(route: String) = nav.navigate(route) {
        popUpTo(Routes.HOME) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }

    fun toLogin() = nav.navigate(Routes.LOGIN) { popUpTo(nav.graph.id) { inclusive = true } }
    fun toConnect() = nav.navigate(Routes.CONNECT) { popUpTo(nav.graph.id) { inclusive = true } }
    fun toSetup() = nav.navigate(Routes.SETUP)
    fun toLoginFromConnect(cloud: Boolean = false) = nav.navigate(if (cloud) Routes.CLOUD_LOGIN else Routes.LOGIN)
    fun toHome() = nav.navigate(Routes.HOME) { popUpTo(nav.graph.id) { inclusive = true } }
    /** Oppsettveiviseren rett etter at administratoren er opprettet (oppsettet fjernes fra historikken). */
    fun toSetupWizard() = nav.navigate(Routes.setupWizard(again = false)) { popUpTo(nav.graph.id) { inclusive = true } }
    /** «Kjør veiviseren» fra innstillingene. */
    fun setupWizard() = nav.navigate(Routes.setupWizard(again = true)) { launchSingleTop = true }

    /** Movies & episodes play, shows/seasons open detail. */
    fun open(item: no.skjold.core.model.BaseItem, playDirectly: Boolean = false) {
        if (playDirectly && (item.type == ItemType.MOVIE || item.type == ItemType.EPISODE)) {
            val ud = item.userData
            play(item.id, ud.position.takeIf { !ud.played && it > 0 })
        } else {
            detail(item.id)
        }
    }
}

/**
 * Fanene som på iPhone og iPad (iOS: CompactTabs / PadTabItems): Hjem, Filmer, Serier og Kalender. Brede nettbrett
 * har Direkte-TV mellom Serier og Kalender når serveren har kanaler, og søk ved siden av kapselen.
 */
@Composable
private fun appTabs(liveTv: Boolean, tablet: Boolean): List<NavTab> {
    val home = NavTab(Routes.HOME, stringResource(R.string.tab_home), Icons.Outlined.Home)
    val movies = NavTab(Routes.MOVIES, stringResource(R.string.tab_movies), Icons.Outlined.Movie)
    val shows = NavTab(Routes.SHOWS, stringResource(R.string.tab_shows), Icons.Outlined.Tv)
    val calendar = NavTab(Routes.CALENDAR, stringResource(R.string.calendar), Icons.Outlined.CalendarToday)
    val live = NavTab(Routes.LIVETV, "Direkte-TV", Icons.Outlined.LiveTv)
    return if (tablet && liveTv) listOf(home, movies, shows, live, calendar) else listOf(home, movies, shows, calendar)
}

/** Fanesidene: her vises navigasjonslinjen (telefon) eller fanekapselen (nettbrett). */
private val tabRoutes = setOf(Routes.HOME, Routes.MOVIES, Routes.SHOWS, Routes.CALENDAR)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SkjoldApp() {
    val nav = rememberNavController()
    val navigator = remember(nav) { Navigator(nav) }
    val graph = Skjold.graph
    val session = graph.session.current
    val start = remember {
        when {
            !session.hasServer -> Routes.CONNECT
            !session.isLoggedIn -> Routes.LOGIN
            // Household device: «Hvem ser på?» first (docs/PROFILES.md).
            session.profilesEnabled && session.householdDevice == true -> Routes.PROFILES_START
            else -> Routes.HOME
        }
    }

    // Learn whether this is a household device (the server only lists profiles on one) for the next start.
    val loggedIn by remember { derivedLoggedIn(graph) }.collectAsStateWithLifecycle(initialValue = session.isLoggedIn)
    LaunchedEffect(loggedIn) {
        val s = graph.session.current
        if (loggedIn && s.profilesEnabled && s.householdDevice == null) runCatching { graph.repo.profiles() }
    }

    // Token rejected → back to login.
    LaunchedEffect(Unit) {
        graph.session.unauthorized.collect {
            launch { graph.session.clearAuth() }
            navigator.toLogin()
        }
    }

    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route

    // skjold://link?code=… → «Koble til en enhet» once signed in.
    val pendingLink by graph.deepLinks.linkCode.collectAsStateWithLifecycle()
    val sessionState by graph.session.state.collectAsStateWithLifecycle()
    val widgetKey by no.skjold.app.WidgetStore.pending.collectAsStateWithLifecycle()
    LaunchedEffect(widgetKey, sessionState.isLoggedIn, route) {
        val key = widgetKey ?: return@LaunchedEffect
        if (route == null || route in Routes.fullscreen || !sessionState.isLoggedIn) return@LaunchedEffect
        no.skjold.app.WidgetStore.pending.value = null
        val row = no.skjold.app.WidgetStore.target(key) ?: return@LaunchedEffect
        val id = row.getString("id")
        when (row.getString("feed")) {
            "RESUME", "NEXT" -> navigator.play(id, row.optDouble("position", 0.0).takeIf { it > 0 })
            "CALENDAR" -> if (id.isEmpty()) {
                no.skjold.app.WidgetStore.calendarDay.value = java.time.Instant.ofEpochMilli(row.getLong("time"))
                    .atZone(java.time.ZoneId.systemDefault()).toLocalDate()
                navigator.calendar()
            } else navigator.detail(id)
            else -> navigator.detail(id)
        }
    }
    LaunchedEffect(pendingLink, sessionState.isLoggedIn, route) {
        if (pendingLink != null && sessionState.isLoggedIn && route != null && route !in Routes.fullscreen) {
            val code = graph.deepLinks.consumeLinkCode()
            navigator.linkDevice(code?.takeIf { it.isNotBlank() })
        }
    }
    // skjold://party?code=… («Se sammen»-invitasjon) → rommet når du er logget inn.
    val pendingParty by graph.deepLinks.partyCode.collectAsStateWithLifecycle()
    LaunchedEffect(pendingParty, sessionState.isLoggedIn, route) {
        if (pendingParty != null && sessionState.isLoggedIn && route != null && route !in Routes.fullscreen) {
            graph.deepLinks.consumePartyCode()?.let { navigator.partyRoom(it) }
        }
    }
    val tablet = Skj.tablet
    // La aktiv skjerm styre plasseringen, også når Fold åpnes eller lukkes.
    navigator.tablet = tablet
    val tabs = appTabs(sessionState.liveTvEnabled, tablet && androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 1100)
    var selectedTab by rememberSaveable { mutableStateOf(Routes.HOME) }
    LaunchedEffect(route) {
        if (route != null && (route in tabRoutes || route == Routes.LIVETV && tablet)) selectedTab = route
    }

    // Telefon: den flytende linjen vises på fanesidene og på bibliotekssidene åpnet fra en sjanger (som på iPhone).
    // Nettbrett: fanekapselen øverst på fanesidene og Direkte-TV; skjult lenger inn (som på iPad).
    // Søk åpnes over den aktive fanen, slik at lukk går tilbake til samme sted.
    val imeOpen = WindowInsets.isImeVisible
    val showPhoneBar = !tablet && !imeOpen && route != null &&
        (route in tabRoutes || route == Routes.GENRE)
    val wantTabletBar = tablet && route != null && (route in tabRoutes || route == Routes.LIVETV)
    // Fanekapselen kommer og går idet den gamle siden er tonet helt mot bakgrunnen (sidebyttet lenger ned), så siden
    // under ikke hopper synlig når høyden endres.
    var showTabletBar by remember { mutableStateOf(wantTabletBar) }
    val barContext = LocalContext.current
    LaunchedEffect(wantTabletBar) {
        if (showTabletBar != wantTabletBar) {
            val scale = Settings.Global.getFloat(barContext.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
            delay((Motion.PAGE_OUT * scale).toLong())
            showTabletBar = wantTabletBar
        }
    }

    // Material 3 Expressive: den flytende linjen trekker seg sammen til den valgte fanen når siden rulles nedover,
    // og folder seg ut igjen når den rulles oppover.
    var barCollapsed by remember(route, tablet) { mutableStateOf(false) }
    val collapseOnScroll = remember(route, tablet) {
        object : NestedScrollConnection {
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput) return Offset.Zero
                if (consumed.y < -6f) barCollapsed = true else if (consumed.y > 6f) barCollapsed = false
                return Offset.Zero
            }
        }
    }
    val navInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val bottomChrome = if (showPhoneBar) PhoneBarHeight + navInset else 0.dp
    // Minispilleren står rett over den flytende linjen, ellers over systemlinjen
    val playerBottom by animateDpAsState(
        if (showPhoneBar) bottomChrome else navInset,
        animationSpec = tween(no.skjold.app.ui.Motion.ENTER),
        label = "minispiller",
    )

    val c = Skj.colors
    // Høyden på fanekapselen. Fanesidene på nettbrett rykker selv ned under den (se [side]); sidene legges derfor ikke
    // ut på nytt når kapselen kommer og går. Det kostet et bilde på 10–15 ms midt i toningen (Galaxy Z Fold7).
    val tabletBarHeight = remember { mutableIntStateOf(0) }
    Box(
        Modifier
            .fillMaxSize()
            // Lerretet ligger alltid bak sidene: sidebyttet toner mot det.
            .skjoldCanvas(),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .nestedScroll(collapseOnScroll),
        ) {
          CompositionLocalProvider(
              LocalBottomChrome provides bottomChrome,
              LocalTabletBarHeight provides tabletBarHeight,
          ) {
        Box(Modifier.fillMaxSize()) {
            val reduced = rememberReducedMotion()
            val slide = with(LocalDensity.current) { Motion.PAGE_DISTANCE_DP.dp.roundToPx() }
            NavHost(
                navController = nav,
                startDestination = start,
                modifier = Modifier.fillMaxSize(),
                enterTransition = { navEnter(reduced, slide, pop = false) },
                exitTransition = { navExit(reduced, pop = false) },
                popEnterTransition = { navEnter(reduced, slide, pop = true) },
                popExitTransition = { navExit(reduced, pop = true) },
            ) {
                side(reduced, Routes.CONNECT) { ConnectScreen(navigator) }
                side(reduced, Routes.LOGIN) { LoginScreen(navigator) }
                side(reduced, Routes.CLOUD_LOGIN) { LoginScreen(navigator, fromCloud = true) }
                side(reduced, Routes.SETUP) { SetupScreen(navigator) }
                side(reduced, 
                    Routes.SETUP_WIZARD,
                    arguments = listOf(navArgument("again") { type = NavType.BoolType; defaultValue = false }),
                ) { entry ->
                    SetupWizardScreen(navigator, again = entry.arguments?.getBoolean("again") ?: false)
                }
                side(reduced, Routes.HOME) { HomeScreen(navigator) }
                side(reduced, Routes.MOVIES) { LibraryScreen(type = ItemType.MOVIE, initialGenre = null, navigator = navigator) }
                side(reduced, Routes.SHOWS) { LibraryScreen(type = ItemType.SHOW, initialGenre = null, navigator = navigator) }
                side(reduced, Routes.SEARCH) { SearchScreen(navigator) }
                side(reduced, Routes.DOWNLOADS) { DownloadsScreen(navigator) }
                side(reduced, Routes.CALENDAR) { CalendarScreen(navigator) }
                side(reduced, Routes.DISCOVER) { DiscoverScreen(navigator) }
                side(reduced, Routes.LIVETV, arguments = listOf(navArgument("tab") { type = NavType.IntType; defaultValue = 0 })) { entry ->
                    LiveTvScreen(navigator, initialTab = entry.arguments?.getInt("tab") ?: 0)
                }
                side(reduced, Routes.LIVE_PLAYER, arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                    LivePlayerScreen(entry.arguments?.getString("id").orEmpty(), navigator)
                }
                side(reduced, Routes.REQUESTS) { RequestsScreen(navigator) }
                side(reduced, 
                    Routes.ARR_SEARCH,
                    arguments = listOf(
                        navArgument("q") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                    ),
                ) { entry ->
                    ArrSearchScreen(entry.arguments?.getString("q")?.takeIf { it.isNotBlank() }, navigator)
                }
                side(reduced, Routes.PROFILES) { ProfilesScreen(atStart = false, navigator = navigator) }
                side(reduced, Routes.PROFILES_START) { ProfilesScreen(atStart = true, navigator = navigator) }
                side(reduced, Routes.SETTINGS) { SettingsScreen(navigator) }
                side(reduced, Routes.PARTY) { PartyStartScreen(navigator) }
                side(reduced, Routes.PARTY_ROOM, arguments = listOf(navArgument("code") { type = NavType.StringType })) { entry ->
                    PartyRoomScreen(PartyCode.clean(entry.arguments?.getString("code").orEmpty()), navigator)
                }
                side(reduced, 
                    Routes.LINK,
                    arguments = listOf(
                        navArgument("code") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                    ),
                ) { entry ->
                    LinkDeviceScreen(entry.arguments?.getString("code")?.takeIf { it.isNotBlank() }, navigator)
                }
                side(reduced, 
                    Routes.GENRE,
                    arguments = listOf(
                        navArgument("type") { type = NavType.StringType },
                        navArgument("name") { type = NavType.StringType },
                    ),
                ) { entry ->
                    val type = entry.arguments?.getString("type") ?: ItemType.MOVIE
                    val name = entry.arguments?.getString("name")
                    LibraryScreen(type = type, initialGenre = name, navigator = navigator, showBack = true)
                }
                side(reduced, Routes.DETAIL, arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                    DetailScreen(entry.arguments?.getString("id").orEmpty(), navigator)
                }
                side(reduced, Routes.PERSON, arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                    PersonScreen(entry.arguments?.getString("id").orEmpty(), navigator)
                }
                side(reduced, 
                    Routes.PLAYER,
                    arguments = listOf(
                        navArgument("id") { type = NavType.StringType },
                        navArgument("start") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                        navArgument("offline") {
                            type = NavType.BoolType
                            defaultValue = false
                        },
                        navArgument("party") {
                            type = NavType.StringType
                            nullable = true
                            defaultValue = null
                        },
                    ),
                ) { entry ->
                    PlayerScreen(
                        itemId = entry.arguments?.getString("id").orEmpty(),
                        startPosition = entry.arguments?.getString("start")?.toDoubleOrNull(),
                        offline = entry.arguments?.getBoolean("offline") ?: false,
                        partyCode = entry.arguments?.getString("party")?.takeIf { it.isNotBlank() },
                        navigator = navigator,
                    )
                }
            }
            // Minispilleren (som på iPhone), ellers Chromecast-kontrollen (eller «Fortsett på telefonen» etter casting).
            if (route != null && route !in Routes.fullscreen) {
                // Over den flytende fanelinjen på telefon, ellers over systemlinjen
                BottomPlayerSlot(
                    navigator,
                    Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = playerBottom),
                )
            }
            // Telefon: flytende verktøylinje nederst (Material 3 Expressive) med søk som egen knapp
            AnimatedPhoneBar(visible = showPhoneBar, modifier = Modifier.align(Alignment.BottomCenter)) {
                FloatingNavBar(
                    bottom = true,
                    tabs = tabs,
                    selected = selectedTab,
                    collapsed = barCollapsed,
                    onTab = { tab ->
                        // Trykk på fanen du står på: tilbake til toppen av fanen (forsiden)
                        if (tab.route == route) barCollapsed = false
                        navigator.tab(tab.route)
                    },
                    onSearch = { navigator.search() },
                    onExpand = { barCollapsed = false },
                )
            }
            CastExpandedSheet()
        }
          }
        }
        if (showTabletBar) {
            TabletTabBar(
                tabs = tabs,
                selected = selectedTab,
                onTab = { navigator.tab(if (it.route == Routes.LIVETV) Routes.liveTv(0) else it.route) },
                onSearch = { navigator.search() },
                navigator = navigator,
                modifier = Modifier.align(Alignment.TopCenter).onSizeChanged { tabletBarHeight.intValue = it.height },
            )
        }
    }

    // «Hva er nytt» én gang etter en oppdatering (ui/Nyheter.kt): bare på fanesidene, aldri under innlogging,
    // oppsett, veiviseren eller «Hvem ser på?».
    val context = LocalContext.current
    var nyheter by remember { mutableStateOf<List<Nyhet>>(emptyList()) }
    var nyheterSjekket by rememberSaveable { mutableStateOf(false) }
    val iAppen = sessionState.isLoggedIn && route != null && route in tabRoutes
    LaunchedEffect(iAppen) {
        if (!iAppen || nyheterSjekket) return@LaunchedEffect
        // La appen tegne seg ferdig først
        delay(900)
        nyheterSjekket = true
        nyheter = Nyheter.usette(context)
    }
    if (nyheter.isNotEmpty()) {
        val viste = nyheter
        NyheterArk(viste) {
            Nyheter.merkSett(context, viste.map { it.id })
            nyheter = emptyList()
        }
    }
}

// ---------------------------------------------------------------- overganger

/** Høyden på fanekapselen på nettbrett i piksler (0 til den er målt). */
private val LocalTabletBarHeight = staticCompositionLocalOf<IntState> { mutableIntStateOf(0) }

/** Avspilleren, innlogging og «reduser bevegelse»: bare toning, ingen forflytning. */
private fun AnimatedContentTransitionScope<NavBackStackEntry>.fadeOnly(reduced: Boolean): Boolean {
    val from = initialState.destination.route.orEmpty()
    val to = targetState.destination.route.orEmpty()
    return reduced || from in Routes.fullscreen || to in Routes.fullscreen
}

/** Retningen den nye siden kommer fra: fanene ligger side om side i rekkefølge, ellers fram fra høyre og tilbake fra venstre. */
private fun AnimatedContentTransitionScope<NavBackStackEntry>.direction(pop: Boolean): Int {
    val from = tabRoutes.indexOf(initialState.destination.route.orEmpty())
    val to = tabRoutes.indexOf(targetState.destination.route.orEmpty())
    if (from >= 0 && to >= 0) return if (to >= from) 1 else -1
    return if (pop) -1 else 1
}

/**
 * Sidebyttet (transitions.dev, «page side-by-side», uten uskarpheten): den gamle siden tones mot bakgrunnen på
 * [Motion.PAGE_OUT], så tones den nye fram på [Motion.PAGE_IN] mens den glir [Motion.PAGE_DISTANCE_DP] på plass.
 * Toningen ligger i [side]. Her står bare forflytningen og hvor lenge sidene holdes.
 */
private fun AnimatedContentTransitionScope<NavBackStackEntry>.navEnter(reduced: Boolean, slide: Int, pop: Boolean): EnterTransition {
    if (fadeOnly(reduced)) return slideInHorizontally(tween(if (reduced) Motion.MICRO else Motion.PAGE_OUT + Motion.PAGE_IN)) { 0 }
    val from = direction(pop) * slide
    return slideInHorizontally(tween(Motion.PAGE_IN, delayMillis = Motion.PAGE_OUT, easing = Motion.EaseOut)) { from }
}

private fun AnimatedContentTransitionScope<NavBackStackEntry>.navExit(reduced: Boolean, pop: Boolean): ExitTransition =
    slideOutHorizontally(tween(if (reduced) Motion.MICRO else Motion.PAGE_OUT + Motion.PAGE_IN)) { 0 }

/**
 * En side i navigasjonen. Siden tones ved at lerretet tegnes over den ([rememberCanvasCover]), ikke ved at innholdet
 * gjøres gjennomsiktig: fadeIn/fadeOut ga hver side et eget lag på størrelse med skjermen (16–25 ms å opprette på
 * Galaxy Z Fold7), og gjennomsiktighet per tegneoperasjon lot plassholdere synes gjennom plakatene.
 */
private fun NavGraphBuilder.side(
    reduced: Boolean,
    route: String,
    arguments: List<NamedNavArgument> = emptyList(),
    content: @Composable (NavBackStackEntry) -> Unit,
) {
    composable(route, arguments = arguments) { entry ->
        val cover by transition.animateFloat(
            transitionSpec = {
                when {
                    reduced -> tween(Motion.MICRO)
                    targetState == EnterExitState.Visible -> tween(Motion.PAGE_IN, delayMillis = Motion.PAGE_OUT, easing = Motion.EaseOut)
                    else -> tween(Motion.PAGE_OUT, easing = LinearEasing)
                }
            },
            label = "side",
        ) { if (it == EnterExitState.Visible) 0f else 1f }
        val drawCover = rememberCanvasCover()
        var origin by remember { mutableStateOf(Offset.Zero) }
        var root by remember { mutableStateOf(Size.Zero) }
        // Fanesidene på nettbrett står under fanekapselen, som allerede har tatt statuslinjen
        val underBar = Skj.tablet && (route in tabRoutes || route == Routes.LIVETV)
        val barHeight = LocalTabletBarHeight.current
        Box(
            Modifier
                .fillMaxSize()
                .then(
                    if (underBar) {
                        Modifier
                            .layout { measurable, constraints ->
                                val top = barHeight.intValue.coerceAtMost(constraints.maxHeight)
                                val placeable = measurable.measure(
                                    constraints.copy(minHeight = (constraints.minHeight - top).coerceAtLeast(0), maxHeight = constraints.maxHeight - top),
                                )
                                layout(constraints.maxWidth, constraints.maxHeight) { placeable.place(0, top) }
                            }
                            .consumeWindowInsets(WindowInsets.statusBars)
                    } else {
                        Modifier
                    },
                )
                .onGloballyPositioned {
                    origin = it.positionInRoot()
                    root = it.findRootCoordinates().size.toSize()
                }
                .drawWithContent {
                    val a = cover
                    // Helt tonet: tegn ingenting, så lerretet bak NavHost vises. Den nye siden venter slik mens den
                    // gamle tones ut, og den gamle skjuler ikke den nye når den ligger øverst (tilbake).
                    if (a >= 1f) return@drawWithContent
                    drawContent()
                    if (a > 0f) clipRect { drawCover(a, origin, if (root == Size.Zero) size else root) }
                },
        ) {
            // Sann fra første bilde og til siden er helt framme; rader som bygges da, bygger kortene over flere bilder.
            val pageEntering = remember { PageEntering() }
            pageEntering.value = transition.targetState == EnterExitState.Visible && transition.currentState != EnterExitState.Visible
            CompositionLocalProvider(LocalPageEntering provides pageEntering, LocalSharedCanvas provides underBar) { content(entry) }
        }
    }
}

private fun derivedLoggedIn(graph: SkjoldGraph): Flow<Boolean> =
    graph.session.state.map { it.isLoggedIn }.distinctUntilChanged()
