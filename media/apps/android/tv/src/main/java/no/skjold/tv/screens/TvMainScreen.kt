package no.skjold.tv.screens

import android.content.Context
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.FiberManualRecord
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.LiveTv
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Tv
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.FiberManualRecord
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.LiveTv
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.LocalContentColor
import androidx.tv.material3.Text
import coil3.SingletonImageLoader
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.Qualities
import no.skjold.core.model.Quality
import no.skjold.core.net.connectionStatusText
import no.skjold.core.net.isConnectedLocally
import no.skjold.core.util.formatBytes
import no.skjold.core.util.languageName
import no.skjold.tv.TvNavigator
import no.skjold.tv.screens.livetv.TvLiveTv
import no.skjold.tv.screens.livetv.TvRecordings
import no.skjold.tv.screens.party.TvPartyStart
import no.skjold.tv.ui.LocalTvFocusMemory
import no.skjold.tv.ui.TvButton
import no.skjold.tv.ui.TvChrome
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvFocusMemory
import no.skjold.tv.ui.TvFocusSurface
import no.skjold.tv.ui.TvMenuEntry
import no.skjold.tv.ui.TvMenuOption
import no.skjold.tv.ui.TvMenuOverlay
import no.skjold.tv.ui.TvSideMenuScaffold
import no.skjold.tv.ui.TvSora
import no.skjold.tv.ui.entranceOnce
import no.skjold.tv.ui.rememberedFocus
import no.skjold.tv.ui.tvSora

private enum class TvTab(val key: String) {
    Search("search"), Home("home"), LiveTv("livetv"), Recordings("recordings"), Movies("movies"), Shows("shows"), Favorites("favorites"),
    Discover("discover"), Calendar("calendar"), Party("party"), Settings("settings"),
}

/**
 * Den innloggede appen, som på Apple TV (TVNavigation.swift): sidemenyen til venstre (profil, Søk, Hjem, «BIBLIOTEK» ›
 * Filmer / Serier / Favoritter, «MER» › For deg / Kalender / Se sammen, Innstillinger) over innhold i full skjerm.
 * Tilbake fra innholdet åpner menyen; Tilbake i menyen går til Hjem, og fra Hjem ut av appen.
 */
@Composable
fun TvMainScreen(navigator: TvNavigator) {
    var tab by rememberSaveable { mutableStateOf(TvTab.Home) }
    val session by Skjold.graph.session.state.collectAsStateWithLifecycle()
    val memory = remember { TvFocusMemory() }
    val menuFocus = remember { FocusRequester() }
    var menuFocused by remember { mutableStateOf(false) }

    BackHandler(enabled = !menuFocused || tab != TvTab.Home) {
        if (!menuFocused) {
            runCatching { menuFocus.requestFocus() }
        } else {
            tab = TvTab.Home
        }
    }

    fun select(t: TvTab) {
        if (t != tab) memory.last = null
        tab = t
    }

    val user = session.user
    val profilesOn = session.profilesEnabled && session.householdDevice != false
    val entries = listOfNotNull(
        TvMenuEntry(
            key = "profile",
            label = user?.displayName ?: "Profil",
            subtitle = "Bytt profil",
            leading = { _ ->
                if (user != null) TvAvatar(user.displayName, user.avatarUrl, user.avatar, 25.dp)
            },
            onClick = { if (profilesOn) navigator.switchProfile() else select(TvTab.Settings) },
        ),
        TvMenuEntry(TvTab.Search.key, "Søk", Icons.Rounded.Search, onClick = { select(TvTab.Search) }),
        TvMenuEntry(TvTab.Home.key, "Hjem", Icons.Outlined.Home, selectedIcon = Icons.Rounded.Home, onClick = { select(TvTab.Home) }),
        // Direkte-TV og Opptak som på web og Apple TV: bare når serveren har kanaler (Opptak ikke for barneprofiler)
        if (session.liveTvEnabled) {
            TvMenuEntry(TvTab.LiveTv.key, "Direkte-TV", Icons.Outlined.LiveTv, selectedIcon = Icons.Rounded.LiveTv, onClick = { select(TvTab.LiveTv) })
        } else {
            null
        },
        if (session.canRecordLiveTv) {
            TvMenuEntry(TvTab.Recordings.key, "Opptak", Icons.Outlined.FiberManualRecord, selectedIcon = Icons.Rounded.FiberManualRecord, onClick = { select(TvTab.Recordings) })
        } else {
            null
        },
        TvMenuEntry(TvTab.Movies.key, "Filmer", Icons.Outlined.Movie, section = "Bibliotek", selectedIcon = Icons.Rounded.Movie, onClick = { select(TvTab.Movies) }),
        TvMenuEntry(TvTab.Shows.key, "Serier", Icons.Outlined.Tv, selectedIcon = Icons.Rounded.Tv, onClick = { select(TvTab.Shows) }),
        TvMenuEntry(TvTab.Favorites.key, "Favoritter", Icons.Rounded.FavoriteBorder, selectedIcon = Icons.Rounded.Favorite, onClick = { select(TvTab.Favorites) }),
        TvMenuEntry(TvTab.Discover.key, "For deg", Icons.Rounded.AutoAwesome, section = "Mer", onClick = { select(TvTab.Discover) }),
        TvMenuEntry(TvTab.Calendar.key, "Kalender", Icons.Outlined.CalendarMonth, selectedIcon = Icons.Rounded.CalendarMonth, onClick = { select(TvTab.Calendar) }),
        TvMenuEntry(TvTab.Party.key, "Se sammen", Icons.Outlined.Group, selectedIcon = Icons.Rounded.Group, onClick = { select(TvTab.Party) }),
        TvMenuEntry(TvTab.Settings.key, "Innstillinger", Icons.Outlined.Settings, section = "", selectedIcon = Icons.Rounded.Settings, onClick = { select(TvTab.Settings) }),
    )

    CompositionLocalProvider(LocalTvFocusMemory provides memory) {
        TvSideMenuScaffold(
            entries = entries,
            selectedKey = tab.key,
            menuFocus = menuFocus,
            memory = memory,
            onMenuFocusChanged = { menuFocused = it },
        ) {
            // Ny side i menyen toner inn (bare inn: den gamle forsvinner med en gang, så fokus aldri havner i den).
            key(tab) {
                Box(Modifier.fillMaxSize().entranceOnce()) {
                    when (tab) {
                        TvTab.Home -> TvBrowse(null, navigator)
                        TvTab.LiveTv -> TvLiveTv(navigator)
                        TvTab.Recordings -> TvRecordings(navigator)
                        TvTab.Search -> TvSearch(navigator)
                        TvTab.Movies -> TvBrowse(TvLibraryKind.Movies, navigator)
                        TvTab.Shows -> TvBrowse(TvLibraryKind.Shows, navigator)
                        TvTab.Favorites -> TvFavorites(navigator)
                        TvTab.Discover -> TvDiscover(navigator)
                        TvTab.Calendar -> Column(Modifier.fillMaxSize()) {
                            TvPageHeader("Kalender")
                            TvCalendar(navigator)
                        }
                        TvTab.Party -> TvPartyStart(navigator)
                        TvTab.Settings -> TvSettings(navigator)
                    }
                }
            }
        }
    }
}

// ------------------------------------------------------------------ innstillinger

private val languages = listOf(
    "nor" to "Norsk", "eng" to "Engelsk", "swe" to "Svensk", "dan" to "Dansk", "fin" to "Finsk", "ice" to "Islandsk",
    "ger" to "Tysk", "fre" to "Fransk", "spa" to "Spansk", "ita" to "Italiensk", "dut" to "Nederlandsk", "por" to "Portugisisk",
    "pol" to "Polsk", "rus" to "Russisk", "jpn" to "Japansk", "kor" to "Koreansk", "chi" to "Kinesisk", "ara" to "Arabisk", "tur" to "Tyrkisk",
)

private val subtitleModes = listOf("off" to "Av", "auto" to "Automatisk", "always" to "Alltid", "forcedOnly" to "Kun tvungne")

private fun appVersion(context: Context): String = runCatching {
    val info = context.packageManager.getPackageInfo(context.packageName, 0)
    val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
    "${info.versionName} ($code)"
}.getOrDefault("–")

/**
 * Innstillinger som på Apple TV (SettingsView i Form): Avspilling, Undertekster, Konto, Server og Appen. Valg åpner
 * en liste (som tvOS sin Picker), av/på skifter med et trykk.
 */
@Composable
private fun TvSettings(navigator: TvNavigator) {
    val graph = Skjold.graph
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val session by graph.session.state.collectAsStateWithLifecycle()
    val routeState by graph.routes.localState.collectAsStateWithLifecycle()
    val prefs = session.user?.preferences ?: no.skjold.core.model.UserPreferences()
    var error by remember { mutableStateOf<String?>(null) }
    var qualities by remember { mutableStateOf(Qualities.defaults) }
    var menu by remember { mutableStateOf<Pair<String?, List<TvMenuOption>>?>(null) }
    var cacheBytes by remember { mutableLongStateOf(0L) }
    val loader = remember(context) { SingletonImageLoader.get(context) }
    LaunchedEffect(Unit) {
        qualities = graph.repo.qualities()
        graph.repo.refreshUser()
        cacheBytes = loader.diskCache?.size ?: 0L
    }

    fun update(key: String, value: Any?) {
        scope.launch {
            try {
                graph.repo.updatePreferences(mapOf(key to value))
                error = null
            } catch (e: Throwable) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = e.userMessage()
            }
        }
    }
    fun qualityLabel(id: String): String = qualities.firstOrNull { it.id == id }?.label ?: Qualities.label(id)
    fun qualityMenu(key: String, current: String) {
        menu = null to qualities.map { q: Quality -> TvMenuOption(q.label, { update(key, q.id) }, checked = q.id == current) }
    }
    fun languageMenu(key: String, current: String?, noneLabel: String) {
        menu = null to (listOf(TvMenuOption(noneLabel, { update(key, null) }, checked = current == null)) +
            languages.map { (code, name) -> TvMenuOption(name, { update(key, code) }, checked = code == current) })
    }
    val on = "På"
    val off = "Av"

    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { firstFocus.requestFocus() } }
    Box(Modifier.fillMaxSize().background(TvColors.background)) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = TvChrome.rail, end = TvChrome.trailing, bottom = 40.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            item { TvPageHeader("Innstillinger", gutter = false) }

            item {
                val remote = no.skjold.player.Remote
                SettingsRow("Fjernkontroll fra samme profil", if (remote.enabled(session)) "På" else "Av") {
                    remote.enable(session,!remote.enabled(session))
                }
            }
            val captions = no.skjold.player.CaptionOptions
            for ((name,choices) in captions.fields) item {
                SettingsRow(name,captions.current(name)) {
                    menu = null to choices.map { choice -> TvMenuOption(choice, { captions.save(name,choice) }, checked = captions.current(name) == choice) }
                }
            }
            item { SettingsHeader("Avspilling") }
            item { SettingsRow("Kvalitet hjemme", qualityLabel(prefs.qualityWifi), Modifier.focusRequester(firstFocus)) { qualityMenu("qualityWifi", prefs.qualityWifi) } }
            item { SettingsRow("Kvalitet via internett", qualityLabel(prefs.qualityCellular)) { qualityMenu("qualityCellular", prefs.qualityCellular) } }
            item {
                SettingsRow("Lydspråk", prefs.audioLanguage?.let { languageName(it) } ?: "Standard for filen") {
                    languageMenu("audioLanguage", prefs.audioLanguage, "Standard for filen")
                }
            }
            item { SettingsRow("Hopp over intro automatisk", if (prefs.autoSkipIntro) on else off) { update("autoSkipIntro", !prefs.autoSkipIntro) } }
            item { SettingsRow("Hopp automatisk over reklame", if (prefs.skipCommercials == "auto") on else off) { update("skipCommercials", if (prefs.skipCommercials == "auto") "ask" else "auto") } }
            item { SettingsRow("Spill av neste episode automatisk", if (prefs.autoPlayNext) on else off) { update("autoPlayNext", !prefs.autoPlayNext) } }
            item { SettingsFooter("Kvaliteten for mobildata brukes også når du er koblet til serveren via internett.") }
            error?.let { e -> item { Text(e, style = TextStyle(fontFamily = TvSora, fontSize = 12.sp), color = TvColors.errorRed, modifier = Modifier.padding(8.dp)) } }

            item { SettingsHeader("Undertekster") }
            item {
                SettingsRow("Vis undertekster", subtitleModes.firstOrNull { it.first == prefs.subtitleMode }?.second ?: prefs.subtitleMode) {
                    menu = null to subtitleModes.map { (id, label) -> TvMenuOption(label, { update("subtitleMode", id) }, checked = id == prefs.subtitleMode) }
                }
            }
            item {
                SettingsRow("Foretrukket språk", prefs.subtitleLanguage?.let { languageName(it) } ?: "Ingen") {
                    languageMenu("subtitleLanguage", prefs.subtitleLanguage, "Ingen")
                }
            }

            item { SettingsHeader("Konto") }
            item { SettingsRow("Bruker", session.user?.displayName ?: "–", enabled = false) {} }
            if (session.isAdmin) {
                item { SettingsRow("Rolle", "Administrator", enabled = false) {} }
            } else if (session.user?.isKid == true) {
                item { SettingsRow("Rolle", "Barneprofil", enabled = false) {} }
            }
            if (session.profilesEnabled && session.householdDevice != false) {
                item { SettingsRow("Bytt profil …") { navigator.switchProfile() } }
            }
            if (session.profilesEnabled && session.isAdmin) {
                item {
                    SettingsRow("Del enheten med husstanden", if (session.householdDevice != false) on else off) {
                        scope.launch {
                            try {
                                graph.repo.setHouseholdDevice(session.householdDevice == false)
                                error = null
                            } catch (e: Throwable) {
                                if (e is kotlinx.coroutines.CancellationException) throw e
                                error = e.userMessage()
                            }
                        }
                    }
                }
            }
            item {
                SettingsRow("Logg ut", destructive = true) {
                    menu = "Logge ut av ${session.serverName ?: "serveren"}?" to listOf(
                        TvMenuOption("Logg ut", {
                            scope.launch {
                                graph.repo.logout()
                                navigator.toLogin()
                            }
                        }),
                        TvMenuOption("Avbryt", {}),
                    )
                }
            }

            item { SettingsHeader("Server") }
            item { SettingsRow("Navn", session.serverName ?: session.info?.name ?: "–", enabled = false) {} }
            item { SettingsRow("Adresse", session.enteredUrl ?: session.serverUrl ?: "–", enabled = false) {} }
            session.info?.version?.takeIf { it.isNotBlank() }?.let { v -> item { SettingsRow("Versjon", v, enabled = false) {} } }
            // Lokal forbindelse (core/net/ServerRoutes.kt): «Tilkoblet lokalt (192.168.1.20)» / «Tilkoblet via internett»
            item { SettingsRow("Tilkobling", session.connectionStatusText(), enabled = false) {} }
            // Hvorfor TV-en ikke er lokal (VPN, fant ikke serveren …), og en rad for å lete på nytt.
            graph.routes.localNote(session, routeState)?.let { note -> item { SettingsFooter(note) } }
            if (session.serverUrl != null && !session.isConnectedLocally) {
                item {
                    SettingsRow(if (routeState.searching) "Leter på hjemmenettet …" else "Sjekk tilkoblingen") {
                        if (!routeState.searching && !session.routeChecking) scope.launch { graph.routes.recheck() }
                    }
                }
            }
            item {
                SettingsRow("Foretrekk lokal forbindelse", if (session.preferLocal) on else off) {
                    scope.launch {
                        graph.session.setPreferLocal(!session.preferLocal)
                        graph.routes.evaluate()
                    }
                }
            }
            item {
                SettingsRow("Bytt server") {
                    scope.launch {
                        graph.session.forgetServer()
                        navigator.toConnect()
                    }
                }
            }
            if (session.isAdmin) item { SettingsFooter("Biblioteker, brukere, metadata-nøkler og fjerntilgang administreres i nettleseren.") }

            item { SettingsHeader("Appen") }
            item { SettingsRow("Bildebuffer", formatBytes(cacheBytes), enabled = false) {} }
            item {
                SettingsRow("Tøm bildebuffer") {
                    loader.diskCache?.clear()
                    loader.memoryCache?.clear()
                    cacheBytes = 0L
                }
            }
            item { SettingsRow("Versjon", appVersion(context), enabled = false) {} }
        }
        TvMenuOverlay(menu?.second, onDismiss = { menu = null }, title = menu?.first)
    }
}

/** Overskrift over en gruppe (Section header i et tvOS-skjema). */
@Composable
private fun SettingsHeader(text: String) {
    Text(
        text,
        style = TextStyle(fontFamily = TvSora, fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
        color = Color.White.copy(alpha = 0.55f),
        modifier = Modifier.padding(top = 18.dp, bottom = 4.dp, start = 12.dp),
    )
}

@Composable
private fun SettingsFooter(text: String) {
    Text(
        text,
        style = TextStyle(fontFamily = TvSora, fontSize = 11.sp),
        color = Color.White.copy(alpha = 0.5f),
        modifier = Modifier.padding(top = 2.dp, start = 12.dp, end = 12.dp).widthIn(max = 640.dp),
    )
}

/**
 * Rad i skjemaet: glassflate med tittel til venstre og verdien til høyre; hvit med svart tekst i fokus.
 * Rader uten handling ([enabled] = false) kan fortsatt få fokus, så lista kan leses med fjernkontrollen.
 */
@Composable
private fun SettingsRow(
    title: String,
    value: String? = null,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    TvFocusSurface(
        onClick = { if (enabled) onClick() },
        modifier = modifier.fillMaxWidth().heightIn(min = 34.dp),
        shape = RoundedCornerShape(12.dp),
        focusedScale = 1.02f,
        glass = true,
        glassTint = Color.White.copy(alpha = 0.03f),
        contentColor = if (destructive) TvColors.errorRed else Color.White,
        focusedContentColor = if (destructive) Color(0xFFC62828) else Color.Black,
    ) { focused ->
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = TextStyle(fontFamily = TvSora, fontSize = 14.sp, fontWeight = FontWeight.Medium), color = LocalContentColor.current, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            if (value != null) {
                Spacer(Modifier.width(12.dp))
                Text(
                    value,
                    style = TextStyle(fontFamily = TvSora, fontSize = 13.sp),
                    color = if (focused) Color.Black.copy(alpha = 0.6f) else Color.White.copy(alpha = 0.55f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = TextAlign.End,
                    modifier = Modifier.widthIn(max = 360.dp),
                )
            }
        }
    }
}

// ------------------------------------------------------------------ felles

/** Sidetittel i Sora (52 pt), som «Favoritter» og «Innstillinger» på Apple TV. */
@Composable
fun TvPageHeader(title: String, modifier: Modifier = Modifier, gutter: Boolean = true, trailing: @Composable () -> Unit = {}) {
    Row(
        modifier
            .fillMaxWidth()
            .padding(start = if (gutter) TvChrome.rail else 0.dp, end = if (gutter) TvChrome.trailing else 0.dp, top = 30.dp, bottom = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = tvSora(26.sp), color = Color.White, maxLines = 1)
        Spacer(Modifier.width(18.dp))
        trailing()
    }
}

@Composable
fun CenterText(text: String) {
    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) {
        Text(text, style = TextStyle(fontFamily = TvSora, fontSize = 14.sp, fontWeight = FontWeight.Medium), color = TvColors.secondaryLabel)
    }
}

@Composable
fun TvError(message: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(48.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(message, style = TextStyle(fontFamily = TvSora, fontSize = 14.sp, fontWeight = FontWeight.Medium), color = TvColors.label)
        TvButton("Prøv igjen", onClick = onRetry, accent = true)
    }
}

/**
 * Rundt portrett som åpner personsiden (PersonCircle, 160 pt): løftes og får skygge i fokus, navnet og rollen under.
 */
@Composable
fun TvPersonCard(name: String, role: String?, imageUrl: String?, modifier: Modifier = Modifier, size: androidx.compose.ui.unit.Dp = 80.dp, onClick: () -> Unit) {
    Column(Modifier.width(size + 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        TvFocusSurface(
            onClick = onClick,
            modifier = modifier.size(size).rememberedFocus(),
            shape = CircleShape,
            focusedScale = 1.1f,
            fill = TvColors.placeholder,
            focusedFill = TvColors.placeholder,
        ) {
            Box(Modifier.matchParentSize(), contentAlignment = Alignment.Center) {
                Text(
                    name.split(" ").mapNotNull { it.firstOrNull()?.toString() }.take(2).joinToString(""),
                    style = tvSora((size.value * 0.28f).sp),
                    color = Color.White.copy(alpha = 0.6f),
                )
                if (imageUrl != null) AsyncImage(model = imageUrl, contentDescription = name, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
            }
        }
        Spacer(Modifier.size(6.dp))
        Text(name, style = TextStyle(fontFamily = TvSora, fontSize = 11.5.sp, fontWeight = FontWeight.Medium), color = Color.White, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
        if (!role.isNullOrBlank()) {
            Text(role, style = TextStyle(fontFamily = TvSora, fontSize = 11.sp), color = Color.White.copy(alpha = 0.55f), maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
        }
    }
}
