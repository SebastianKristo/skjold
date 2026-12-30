package no.skjold.tv

import android.net.Uri
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.model.BaseItem
import no.skjold.core.model.ItemType
import no.skjold.tv.screens.TvConnectScreen
import no.skjold.tv.screens.TvDetailScreen
import no.skjold.tv.screens.TvLoginScreen
import no.skjold.tv.screens.TvMainScreen
import no.skjold.tv.screens.TvPersonScreen
import no.skjold.tv.screens.TvPlayerScreen
import no.skjold.tv.screens.TvProfilesScreen
import no.skjold.tv.screens.TvSetupScreen
import no.skjold.tv.screens.party.TvPartyRoomScreen
import no.skjold.core.party.PartyCode
import no.skjold.tv.ui.Motion
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.rememberReducedMotion

object TvRoutes {
    const val CONNECT = "connect"
    const val LOGIN = "login"
    const val SETUP = "setup"
    const val MAIN = "main"
    const val DETAIL = "detail/{id}"
    const val PERSON = "person/{id}"
    const val PLAYER = "player/{id}?start={start}&party={party}"
    /** «Se sammen»-rommet (blir med når siden åpnes). */
    const val PARTY_ROOM = "party/{code}"
    /** «Hvem ser på?» from the avatar / settings. */
    const val PROFILES = "profiles"
    /** «Hvem ser på?» after sign-in / at start of a household device (continues on when there is nothing to pick). */
    const val PROFILES_START = "profiles-start"
    /** Direkte-TV-spilleren for en kanal. */
    const val LIVE_PLAYER = "live/{id}"
}

class TvNavigator(private val nav: NavHostController) {
    fun back() { nav.popBackStack() }
    fun detail(id: String) = nav.navigate("detail/${Uri.encode(id)}")

    /**
     * «Gå til» i spilleren (serie, sesong, episode eller film): TV-en har ingen minispiller, så spilleren lukkes
     * (posisjonen lagres som vanlig) og siden åpnes. Lå siden rett under spilleren, går vi bare tilbake til den.
     */
    fun openFromPlayer(id: String) {
        nav.popBackStack()
        val below = nav.currentBackStackEntry
        if (below?.destination?.route == TvRoutes.DETAIL && below.arguments?.getString("id") == id) return
        detail(id)
    }
    fun person(id: String) = nav.navigate("person/${Uri.encode(id)}")
    /** Direkte-TV-spilleren. */
    fun liveTvPlay(channelId: String) = nav.navigate("live/${Uri.encode(channelId)}")
    fun play(id: String, start: Double? = null) = nav.navigate("player/${Uri.encode(id)}?start=${start ?: ""}&party=")
    /** Avspilleren som følger «Se sammen»-rommet [code]. */
    fun playParty(id: String, start: Double?, code: String) = nav.navigate("player/${Uri.encode(id)}?start=${start ?: ""}&party=${Uri.encode(code)}")
    /** «Se sammen»-rommet. */
    fun partyRoom(code: String) = nav.navigate("party/${Uri.encode(code)}") { launchSingleTop = true }
    fun toMain() = nav.navigate(TvRoutes.MAIN) { popUpTo(nav.graph.id) { inclusive = true } }
    fun toLogin() = nav.navigate(TvRoutes.LOGIN) { popUpTo(nav.graph.id) { inclusive = true } }
    fun toConnect() = nav.navigate(TvRoutes.CONNECT) { popUpTo(nav.graph.id) { inclusive = true } }
    fun toSetup() = nav.navigate(TvRoutes.SETUP)
    fun switchProfile() = nav.navigate(TvRoutes.PROFILES) { launchSingleTop = true }

    /** After sign-in: «Hvem ser på?» on a household device (docs/PROFILES.md – on by default for Android TV). */
    fun afterSignIn() {
        val s = Skjold.graph.session.current
        if (s.profilesEnabled && s.householdDevice != false) {
            nav.navigate(TvRoutes.PROFILES_START) { popUpTo(nav.graph.id) { inclusive = true } }
        } else {
            toMain()
        }
    }
    fun toLoginFromConnect() = nav.navigate(TvRoutes.LOGIN)

    /** Movies/episodes with [playDirectly] start playback (resuming), everything else opens detail. */
    fun open(item: BaseItem, playDirectly: Boolean = false) {
        if (playDirectly && (item.type == ItemType.MOVIE || item.type == ItemType.EPISODE)) {
            val ud = item.userData
            play(item.id, ud.position.takeIf { !ud.played && it > 0 })
        } else {
            detail(item.id)
        }
    }
}

@Composable
fun TvApp() {
    val nav = rememberNavController()
    val navigator = remember(nav) { TvNavigator(nav) }
    val remoteRoute = nav.currentBackStackEntryAsState().value?.destination?.route
    no.skjold.player.Remote.Receiver(Skjold.graph.session.state.collectAsStateWithLifecycle().value,
        remoteRoute in listOf(TvRoutes.MAIN, TvRoutes.PLAYER, TvRoutes.DETAIL, TvRoutes.PERSON)) { id, pos -> navigator.play(id,pos) }
    val graph = Skjold.graph
    val start = remember {
        val s = graph.session.current
        when {
            !s.hasServer -> TvRoutes.CONNECT
            !s.isLoggedIn -> TvRoutes.LOGIN
            s.profilesEnabled && s.householdDevice != false -> TvRoutes.PROFILES_START
            else -> TvRoutes.MAIN
        }
    }
    LaunchedEffect(Unit) {
        graph.session.unauthorized.collect {
            launch { graph.session.clearAuth() }
            navigator.toLogin()
        }
    }
    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        // Sidene toner over i hverandre (kortere enn standarden på 700 ms); en ny side vokser fra 98 %.
        val reduced = rememberReducedMotion()
        NavHost(
            nav,
            startDestination = start,
            modifier = Modifier.fillMaxSize(),
            enterTransition = {
                val fade = fadeIn(tween(Motion.ENTER, easing = Motion.EaseOut))
                if (reduced) fade else fade + scaleIn(tween(Motion.ENTER, easing = Motion.EaseOut), initialScale = 0.98f)
            },
            exitTransition = { fadeOut(tween(Motion.EXIT, easing = Motion.EaseIn)) },
            popEnterTransition = { fadeIn(tween(Motion.ENTER, easing = Motion.EaseOut)) },
            popExitTransition = {
                val fade = fadeOut(tween(Motion.EXIT, easing = Motion.EaseIn))
                if (reduced) fade else fade + scaleOut(tween(Motion.EXIT, easing = Motion.EaseIn), targetScale = 0.98f)
            },
        ) {
            composable(TvRoutes.CONNECT) { TvConnectScreen(navigator) }
            composable(TvRoutes.LOGIN) { TvLoginScreen(navigator) }
            composable(TvRoutes.SETUP) { TvSetupScreen(navigator) }
            composable(TvRoutes.MAIN) { TvMainScreen(navigator) }
            composable(TvRoutes.PROFILES) { TvProfilesScreen(atStart = false, navigator = navigator) }
            composable(TvRoutes.PROFILES_START) { TvProfilesScreen(atStart = true, navigator = navigator) }
            composable(TvRoutes.DETAIL, arguments = listOf(navArgument("id") { type = NavType.StringType })) {
                TvDetailScreen(it.arguments?.getString("id").orEmpty(), navigator)
            }
            composable(TvRoutes.PERSON, arguments = listOf(navArgument("id") { type = NavType.StringType })) {
                TvPersonScreen(it.arguments?.getString("id").orEmpty(), navigator)
            }
            composable(
                TvRoutes.PLAYER,
                arguments = listOf(
                    navArgument("id") { type = NavType.StringType },
                    navArgument("start") {
                        type = NavType.StringType
                        nullable = true
                        defaultValue = null
                    },
                    navArgument("party") {
                        type = NavType.StringType
                        nullable = true
                        defaultValue = null
                    },
                ),
            ) {
                TvPlayerScreen(
                    it.arguments?.getString("id").orEmpty(),
                    it.arguments?.getString("start")?.toDoubleOrNull(),
                    navigator,
                    partyCode = it.arguments?.getString("party")?.takeIf { code -> code.isNotBlank() },
                )
            }
            composable(TvRoutes.LIVE_PLAYER, arguments = listOf(navArgument("id") { type = NavType.StringType })) {
                no.skjold.tv.screens.livetv.TvLivePlayerScreen(it.arguments?.getString("id").orEmpty(), navigator)
            }
            composable(TvRoutes.PARTY_ROOM, arguments = listOf(navArgument("code") { type = NavType.StringType })) {
                TvPartyRoomScreen(PartyCode.clean(it.arguments?.getString("code").orEmpty()), navigator)
            }
        }
    }
}
