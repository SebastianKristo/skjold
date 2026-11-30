package no.skjold.tv.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.ClickableSurfaceDefaults
import androidx.tv.material3.MaterialTheme
import androidx.tv.material3.Surface
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
import kotlinx.coroutines.launch
import no.skjold.core.Skjold
import no.skjold.core.api.userMessage
import no.skjold.core.model.ItemType
import no.skjold.core.model.Qualities
import no.skjold.core.util.languageName
import no.skjold.tv.R
import no.skjold.tv.TvNavigator
import no.skjold.tv.screens.party.TvPartyStart
import no.skjold.tv.ui.LocalTvFocusMemory
import no.skjold.tv.ui.TvButton
import no.skjold.tv.ui.TvClock
import no.skjold.tv.ui.TvColors
import no.skjold.tv.ui.TvFocusMemory
import no.skjold.tv.ui.TvGutter
import no.skjold.tv.ui.TvListRow
import no.skjold.tv.ui.TvMenuEntry
import no.skjold.tv.ui.TvSideMenuScaffold
import no.skjold.tv.ui.entranceOnce
import no.skjold.tv.ui.rememberedFocus

private enum class TvTab(val key: String) {
    Search("search"), Home("home"), Movies("movies"), Shows("shows"), Favorites("favorites"), Party("party"), Calendar("calendar"), Settings("settings"),
}

/**
 * The signed-in shell: Skjold's side menu on the left (profile, Søk, Hjem, Bibliotek › Filmer / Serier, Favoritter,
 * Se sammen, Kalender, Innstillinger) over full-screen content. Back from the content opens the menu; Back in the menu goes to
 * Hjem, and from Hjem leaves the app.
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
    val entries = listOf(
        TvMenuEntry(
            key = "profile",
            label = user?.displayName ?: stringResource(R.string.settings_account),
            leading = { _ ->
                if (user != null) TvAvatar(user.displayName, user.avatarUrl, user.avatar, 44.dp)
            },
            onClick = { if (profilesOn) navigator.switchProfile() else select(TvTab.Settings) },
        ),
        TvMenuEntry(TvTab.Search.key, stringResource(R.string.tab_search), Icons.Rounded.Search, onClick = { select(TvTab.Search) }),
        TvMenuEntry(TvTab.Home.key, stringResource(R.string.tab_home), Icons.Rounded.Home, onClick = { select(TvTab.Home) }),
        TvMenuEntry(TvTab.Movies.key, stringResource(R.string.tab_movies), Icons.Rounded.Movie, section = stringResource(R.string.library), onClick = { select(TvTab.Movies) }),
        TvMenuEntry(TvTab.Shows.key, stringResource(R.string.tab_shows), Icons.Rounded.Tv, onClick = { select(TvTab.Shows) }),
        TvMenuEntry(TvTab.Favorites.key, stringResource(R.string.favorites), Icons.Rounded.FavoriteBorder, section = "", onClick = { select(TvTab.Favorites) }),
        TvMenuEntry(TvTab.Party.key, stringResource(R.string.party_title), Icons.Rounded.Groups, onClick = { select(TvTab.Party) }),
        TvMenuEntry(TvTab.Calendar.key, stringResource(R.string.calendar), Icons.Rounded.CalendarMonth, onClick = { select(TvTab.Calendar) }),
        TvMenuEntry(TvTab.Settings.key, stringResource(R.string.settings), Icons.Rounded.Settings, onClick = { select(TvTab.Settings) }),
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
                        TvTab.Home -> TvHome(navigator)
                        TvTab.Search -> TvSearch(navigator)
                        TvTab.Movies -> TvLibraryPage(stringResource(R.string.tab_movies), listOf(ItemType.MOVIE), navigator)
                        TvTab.Shows -> TvLibraryPage(stringResource(R.string.tab_shows), listOf(ItemType.SHOW), navigator)
                        TvTab.Favorites -> TvLibraryPage(stringResource(R.string.favorites), listOf(ItemType.MOVIE, ItemType.SHOW), navigator, favorite = true)
                        TvTab.Calendar -> Column(Modifier.fillMaxSize()) {
                            TvPageHeader(stringResource(R.string.calendar))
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

// ------------------------------------------------------------------ settings

@Composable
private fun TvSettings(navigator: TvNavigator) {
    val graph = Skjold.graph
    val scope = rememberCoroutineScope()
    val session by graph.session.state.collectAsStateWithLifecycle()
    val prefs = session.user?.preferences ?: no.skjold.core.model.UserPreferences()
    var error by remember { mutableStateOf<String?>(null) }
    var qualities by remember { mutableStateOf(Qualities.defaults) }
    LaunchedEffect(Unit) {
        qualities = graph.repo.qualities()
        graph.repo.refreshUser()
    }

    fun update(key: String, value: Any?) {
        scope.launch {
            try {
                graph.repo.updatePreferences(mapOf(key to value))
                error = null
            } catch (e: Throwable) {
                error = e.userMessage()
            }
        }
    }
    fun <T> next(list: List<T>, current: T): T = list[(list.indexOf(current) + 1).mod(list.size)]

    val langs = listOf(null, "nor", "eng", "swe", "dan", "fin", "ger", "fre", "spa")
    val modes = listOf("off", "auto", "always", "forcedOnly")
    val modeLabels = mapOf(
        "off" to stringResource(R.string.sub_mode_off), "auto" to stringResource(R.string.sub_mode_auto),
        "always" to stringResource(R.string.sub_mode_always), "forcedOnly" to stringResource(R.string.sub_mode_forced),
    )
    val none = stringResource(R.string.none)
    val on = stringResource(R.string.on)
    val off = stringResource(R.string.off)

    val firstFocus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { firstFocus.requestFocus() } }
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = TvGutter, end = TvGutter, bottom = 48.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        item { TvPageHeader(stringResource(R.string.settings), gutter = false) }
        item { SettingsHeader(stringResource(R.string.settings_playback)) }
        item {
            TvListRow(stringResource(R.string.quality), Qualities.label(prefs.qualityWifi), modifier = Modifier.focusRequester(firstFocus), onClick = {
                val ids = qualities.map { it.id }
                update("qualityWifi", next(ids, prefs.qualityWifi))
            })
        }
        item {
            TvListRow(stringResource(R.string.quality_remote), Qualities.label(prefs.qualityCellular), onClick = {
                val ids = qualities.map { it.id }
                update("qualityCellular", next(ids, prefs.qualityCellular))
            })
        }
        item {
            TvListRow(stringResource(R.string.subtitle_language), prefs.subtitleLanguage?.let { languageName(it) } ?: none, onClick = {
                update("subtitleLanguage", next(langs, prefs.subtitleLanguage))
            })
        }
        item {
            TvListRow(stringResource(R.string.subtitle_mode), modeLabels[prefs.subtitleMode] ?: prefs.subtitleMode, onClick = {
                update("subtitleMode", next(modes, prefs.subtitleMode))
            })
        }
        item {
            TvListRow(stringResource(R.string.audio_language), prefs.audioLanguage?.let { languageName(it) } ?: stringResource(R.string.original_language), onClick = {
                update("audioLanguage", next(langs, prefs.audioLanguage))
            })
        }
        item { TvListRow(stringResource(R.string.auto_skip_intro), if (prefs.autoSkipIntro) on else off, onClick = { update("autoSkipIntro", !prefs.autoSkipIntro) }) }
        item { TvListRow(stringResource(R.string.autoplay_next), if (prefs.autoPlayNext) on else off, onClick = { update("autoPlayNext", !prefs.autoPlayNext) }) }
        error?.let { e -> item { Text(e, color = Color(0xFFFF6961), modifier = Modifier.padding(8.dp)) } }

        item { SettingsHeader(stringResource(R.string.settings_account)) }
        item { TvListRow(stringResource(R.string.username), session.user?.displayName ?: "–", onClick = {}) }
        if (session.profilesEnabled && session.householdDevice != false) {
            item { TvListRow(stringResource(R.string.switch_profile), onClick = { navigator.switchProfile() }) }
        }
        if (session.profilesEnabled && session.isAdmin) {
            item {
                TvListRow(
                    stringResource(R.string.household_device),
                    if (session.householdDevice != false) on else off,
                    onClick = {
                        scope.launch {
                            try {
                                graph.repo.setHouseholdDevice(session.householdDevice == false)
                                error = null
                            } catch (e: Throwable) {
                                error = e.userMessage()
                            }
                        }
                    },
                )
            }
        }
        item {
            TvListRow(stringResource(R.string.log_out), onClick = {
                scope.launch {
                    graph.repo.logout()
                    navigator.toLogin()
                }
            })
        }
        item { SettingsHeader(stringResource(R.string.settings_server)) }
        item { TvListRow(stringResource(R.string.server_name), session.serverName ?: "–", onClick = {}) }
        item { TvListRow(stringResource(R.string.server_address), session.serverUrl ?: "–", onClick = {}) }
        item {
            TvListRow(stringResource(R.string.change_server), onClick = {
                scope.launch {
                    graph.session.forgetServer()
                    navigator.toConnect()
                }
            })
        }
        item {
            Text(
                stringResource(R.string.admin_web_hint),
                style = MaterialTheme.typography.bodySmall,
                color = TvColors.secondaryLabel,
                modifier = Modifier.padding(top = 24.dp),
            )
        }
    }
}

@Composable
private fun SettingsHeader(text: String) {
    Text(text.uppercase(), style = MaterialTheme.typography.labelSmall, color = TvColors.secondaryLabel, modifier = Modifier.padding(top = 20.dp, bottom = 6.dp, start = 18.dp))
}

// ------------------------------------------------------------------ shared bits

/** Page title on the left, clock on the right. */
@Composable
fun TvPageHeader(title: String, modifier: Modifier = Modifier, gutter: Boolean = true, trailing: @Composable () -> Unit = {}) {
    Row(
        modifier
            .fillMaxWidth()
            .padding(start = if (gutter) TvGutter else 0.dp, end = if (gutter) 48.dp else 0.dp, top = 28.dp, bottom = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.headlineLarge, color = TvColors.label, maxLines = 1)
        Spacer(Modifier.width(24.dp))
        trailing()
        Spacer(Modifier.weight(1f))
        TvClock()
    }
}

@Composable
fun CenterText(text: String) {
    Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) {
        Text(text, style = MaterialTheme.typography.titleMedium, color = TvColors.secondaryLabel)
    }
}

@Composable
fun TvError(message: String, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(48.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(message, style = MaterialTheme.typography.titleMedium, color = TvColors.label)
        TvButton(stringResource(R.string.retry), onClick = onRetry, accent = true)
    }
}

@Composable
fun TvPersonCard(name: String, role: String?, imageUrl: String?, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(Modifier.width(130.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Surface(
            onClick = onClick,
            modifier = modifier.size(120.dp).rememberedFocus(),
            shape = ClickableSurfaceDefaults.shape(shape = CircleShape),
            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.08f),
            border = ClickableSurfaceDefaults.border(
                focusedBorder = androidx.tv.material3.Border(androidx.compose.foundation.BorderStroke(3.dp, TvColors.accent), shape = CircleShape),
            ),
            colors = ClickableSurfaceDefaults.colors(containerColor = TvColors.placeholder, focusedContainerColor = TvColors.placeholder),
        ) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(name.split(" ").mapNotNull { it.firstOrNull()?.toString() }.take(2).joinToString(""), color = TvColors.secondaryLabel)
                if (imageUrl != null) AsyncImage(model = imageUrl, contentDescription = name, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(CircleShape))
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(name, style = MaterialTheme.typography.titleSmall, color = TvColors.label, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (!role.isNullOrBlank()) Text(role, style = MaterialTheme.typography.bodySmall, color = TvColors.secondaryLabel, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
