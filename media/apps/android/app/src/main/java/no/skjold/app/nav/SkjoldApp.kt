package no.skjold.app.nav

import android.net.Uri
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfo
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.sp
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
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
import no.skjold.app.cast.CastMiniController
import no.skjold.app.screens.arr.ArrSearchScreen
import no.skjold.app.screens.arr.RequestsScreen
import no.skjold.app.screens.auth.ConnectScreen
import no.skjold.app.screens.calendar.CalendarScreen
import no.skjold.app.screens.profiles.ProfilesScreen
import no.skjold.app.screens.auth.LoginScreen
import no.skjold.app.screens.auth.SetupScreen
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
import no.skjold.app.screens.player.PlayerScreen
import no.skjold.app.screens.search.SearchScreen
import no.skjold.app.screens.settings.SettingsScreen
import no.skjold.app.ui.Motion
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

    val fullscreen = setOf(CONNECT, LOGIN, SETUP, PLAYER, PROFILES, PROFILES_START, LIVE_PLAYER)
}

/** Navigation actions passed to screens. */
class Navigator(private val nav: NavHostController) {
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
    fun downloads() = tab(Routes.DOWNLOADS)
    fun calendar() = nav.navigate(Routes.CALENDAR) { launchSingleTop = true }
    /** Direkte-TV ([tab]: 0 = Nå, 1 = TV-guide, 2 = Opptak). */
    fun liveTv(tab: Int = 0) = nav.navigate(Routes.liveTv(tab)) { launchSingleTop = true }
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
    fun toLoginFromConnect() = nav.navigate(Routes.LOGIN)
    fun toHome() = nav.navigate(Routes.HOME) { popUpTo(nav.graph.id) { inclusive = true } }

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

private data class Tab(val route: String, val label: Int, val icon: ImageVector)

private val tabs = listOf(
    Tab(Routes.HOME, R.string.tab_home, Icons.Rounded.Home),
    Tab(Routes.MOVIES, R.string.tab_movies, Icons.Rounded.Movie),
    Tab(Routes.SHOWS, R.string.tab_shows, Icons.Rounded.Tv),
    Tab(Routes.SEARCH, R.string.tab_search, Icons.Rounded.Search),
    Tab(Routes.DOWNLOADS, R.string.tab_downloads, Icons.Rounded.Download),
)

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
    var selectedTab by rememberSaveable { mutableStateOf(Routes.HOME) }
    LaunchedEffect(route) {
        if (route != null && tabs.any { it.route == route }) selectedTab = route
    }

    val c = Skj.colors
    val adaptive = NavigationSuiteScaffoldDefaults.calculateFromAdaptiveInfo(currentWindowAdaptiveInfo())
    val layoutType = if (route == null || route in Routes.fullscreen) NavigationSuiteType.None else adaptive

    // @Composable defaults must be read here – navigationSuiteItems is not a composable scope
    val tabItemColors = NavigationSuiteDefaults.itemColors(
        navigationBarItemColors = NavigationBarItemDefaults.colors(
            selectedIconColor = c.accent,
            selectedTextColor = c.accent,
            indicatorColor = Color.Transparent,
            unselectedIconColor = c.secondaryLabel,
            unselectedTextColor = c.secondaryLabel,
        ),
        navigationRailItemColors = NavigationRailItemDefaults.colors(
            selectedIconColor = c.accent,
            selectedTextColor = c.accent,
            indicatorColor = c.accent.copy(alpha = 0.16f),
            unselectedIconColor = c.secondaryLabel,
            unselectedTextColor = c.secondaryLabel,
        ),
    )
    NavigationSuiteScaffold(
        layoutType = layoutType,
        containerColor = c.background,
        contentColor = c.label,
        navigationSuiteColors = NavigationSuiteDefaults.colors(
            navigationBarContainerColor = c.glassStrong,
            navigationBarContentColor = c.label,
            navigationRailContainerColor = c.background,
            navigationRailContentColor = c.label,
        ),
        navigationSuiteItems = {
            tabs.forEach { tab ->
                item(
                    selected = selectedTab == tab.route,
                    onClick = { navigator.tab(tab.route) },
                    icon = { Icon(tab.icon, contentDescription = null) },
                    label = { TabLabel(stringResource(tab.label)) },
                    colors = tabItemColors,
                )
            }
        },
    ) {
        Box(Modifier.fillMaxSize()) {
            val reduced = rememberReducedMotion()
            NavHost(
                navController = nav,
                startDestination = start,
                modifier = Modifier.fillMaxSize(),
                enterTransition = { navEnter(reduced, pop = false) },
                exitTransition = { navExit(reduced, pop = false) },
                popEnterTransition = { navEnter(reduced, pop = true) },
                popExitTransition = { navExit(reduced, pop = true) },
            ) {
                composable(Routes.CONNECT) { ConnectScreen(navigator) }
                composable(Routes.LOGIN) { LoginScreen(navigator) }
                composable(Routes.SETUP) { SetupScreen(navigator) }
                composable(Routes.HOME) { HomeScreen(navigator) }
                composable(Routes.MOVIES) { LibraryScreen(type = ItemType.MOVIE, initialGenre = null, navigator = navigator) }
                composable(Routes.SHOWS) { LibraryScreen(type = ItemType.SHOW, initialGenre = null, navigator = navigator) }
                composable(Routes.SEARCH) { SearchScreen(navigator) }
                composable(Routes.DOWNLOADS) { DownloadsScreen(navigator) }
                composable(Routes.CALENDAR) { CalendarScreen(navigator) }
                composable(Routes.LIVETV, arguments = listOf(navArgument("tab") { type = NavType.IntType; defaultValue = 0 })) { entry ->
                    LiveTvScreen(navigator, initialTab = entry.arguments?.getInt("tab") ?: 0)
                }
                composable(Routes.LIVE_PLAYER, arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                    LivePlayerScreen(entry.arguments?.getString("id").orEmpty(), navigator)
                }
                composable(Routes.REQUESTS) { RequestsScreen(navigator) }
                composable(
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
                composable(Routes.PROFILES) { ProfilesScreen(atStart = false, navigator = navigator) }
                composable(Routes.PROFILES_START) { ProfilesScreen(atStart = true, navigator = navigator) }
                composable(Routes.SETTINGS) { SettingsScreen(navigator) }
                composable(Routes.PARTY) { PartyStartScreen(navigator) }
                composable(Routes.PARTY_ROOM, arguments = listOf(navArgument("code") { type = NavType.StringType })) { entry ->
                    PartyRoomScreen(PartyCode.clean(entry.arguments?.getString("code").orEmpty()), navigator)
                }
                composable(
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
                composable(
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
                composable(Routes.DETAIL, arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                    DetailScreen(entry.arguments?.getString("id").orEmpty(), navigator)
                }
                composable(Routes.PERSON, arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                    PersonScreen(entry.arguments?.getString("id").orEmpty(), navigator)
                }
                composable(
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
            // Chromecast mini-controller above the navigation bar (or «Fortsett på telefonen» after casting).
            if (route != null && route !in Routes.fullscreen) {
                CastMiniController(
                    onResumeOnPhone = { offer -> navigator.playLocally(offer.itemId, offer.positionSec) },
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
            CastExpandedSheet()
        }
    }
}

/**
 * Etikett i bunnlinja: alltid én linje. «Nedlastinger» ble brutt som «Nedlasting / er» på smale telefoner (fem faner
 * deler bredden). Får ikke teksten plass, krympes skriften litt (ned til 9 sp), og til slutt kuttes den med «…».
 */
@Composable
private fun TabLabel(text: String) {
    val base = LocalTextStyle.current
    val start = if (base.fontSize.isSp) base.fontSize else 12.sp
    var size by remember(text) { mutableStateOf(start) }
    Text(
        text,
        maxLines = 1,
        softWrap = false,
        // Clip mens vi måler (da melder layouten at teksten er for bred), «…» først når skriften er så liten den kan bli.
        overflow = if (size.value > 9f) TextOverflow.Clip else TextOverflow.Ellipsis,
        style = base.copy(fontSize = size, letterSpacing = 0.sp),
        onTextLayout = { layout ->
            if (layout.hasVisualOverflow && size.value > 9f) size = (size.value - 0.5f).sp
        },
    )
}

// ---------------------------------------------------------------- overganger

private val tabRoutes = tabs.map { it.route }.toSet()

/** Fanebytte, avspilleren og innlogging toner bare; andre sider toner inn og glir et lite stykke. */
private fun AnimatedContentTransitionScope<NavBackStackEntry>.fadeOnly(reduced: Boolean): Boolean {
    val from = initialState.destination.route.orEmpty()
    val to = targetState.destination.route.orEmpty()
    return reduced || (from in tabRoutes && to in tabRoutes) || from in Routes.fullscreen || to in Routes.fullscreen
}

private fun AnimatedContentTransitionScope<NavBackStackEntry>.navEnter(reduced: Boolean, pop: Boolean): EnterTransition {
    val fade = fadeIn(tween(if (reduced) Motion.MICRO else Motion.ENTER, easing = Motion.EaseOut))
    if (fadeOnly(reduced)) return fade
    return fade + slideInHorizontally(tween(Motion.ENTER, easing = Motion.EaseOut)) { w -> if (pop) -w / 24 else w / 12 }
}

private fun AnimatedContentTransitionScope<NavBackStackEntry>.navExit(reduced: Boolean, pop: Boolean): ExitTransition {
    val fade = fadeOut(tween(if (reduced) Motion.MICRO else Motion.EXIT, easing = Motion.EaseIn))
    if (fadeOnly(reduced)) return fade
    return fade + slideOutHorizontally(tween(Motion.ENTER, easing = Motion.EaseOut)) { w -> if (pop) w / 12 else -w / 24 }
}

private fun derivedLoggedIn(graph: SkjoldGraph): Flow<Boolean> =
    graph.session.state.map { it.isLoggedIn }.distinctUntilChanged()
