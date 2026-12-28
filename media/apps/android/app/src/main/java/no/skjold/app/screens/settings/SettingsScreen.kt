package no.skjold.app.screens.settings

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material.icons.rounded.SignalCellularAlt
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Subject
import androidx.compose.material.icons.rounded.LiveTv
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.AutoFixHigh
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Language
import androidx.compose.material.icons.rounded.Laptop
import androidx.compose.material.icons.rounded.ManageAccounts
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.PhoneIphone
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.SupervisedUserCircle
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.SingletonImageLoader
import kotlinx.coroutines.launch
import no.skjold.app.AppIcon
import no.skjold.app.AppSettings
import no.skjold.app.BuildConfigInfo
import no.skjold.app.nav.Navigator
import no.skjold.app.ui.theme.SoraFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import no.skjold.core.api.userMessage
import no.skjold.core.model.Device
import no.skjold.core.model.Qualities
import no.skjold.core.model.SystemInfo
import no.skjold.core.net.connectionStatusText
import no.skjold.core.net.isConnectedLocally
import no.skjold.core.util.formatBytes
import no.skjold.core.util.formatDate

/** Språkene i valgene for lyd og undertekster (ISO 639-2/B som serveren bruker), som `Lang.common` i iOS-appen. */
val preferenceLanguages = listOf(
    "nor", "eng", "swe", "dan", "fin", "ice", "ger", "fre", "spa", "ita", "dut", "por", "pol", "rus", "jpn", "kor", "chi", "ara", "tur",
)

private val languageNames = mapOf(
    "nor" to "Norsk", "eng" to "Engelsk", "swe" to "Svensk", "dan" to "Dansk", "fin" to "Finsk", "ice" to "Islandsk",
    "ger" to "Tysk", "fre" to "Fransk", "spa" to "Spansk", "ita" to "Italiensk", "dut" to "Nederlandsk", "por" to "Portugisisk",
    "pol" to "Polsk", "rus" to "Russisk", "jpn" to "Japansk", "kor" to "Koreansk", "chi" to "Kinesisk", "ara" to "Arabisk",
    "tur" to "Tyrkisk",
)
/** Samme valg og handlinger i kompakt visning og i detaljruten på Fold. */
@Composable
fun SettingsScreen(navigator: Navigator) {
    val graph = Skjold.graph
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val session by graph.session.state.collectAsStateWithLifecycle()
    val routeState by graph.routes.localState.collectAsStateWithLifecycle()
    val theme by AppSettings.theme.collectAsStateWithLifecycle()
    val downloads by graph.downloads.items.collectAsStateWithLifecycle()
    val prefs = session.user?.preferences ?: no.skjold.core.model.UserPreferences()
    val snackbar = remember { SnackbarHostState() }
    var qualities by remember { mutableStateOf(Qualities.defaults) }
    var info by remember { mutableStateOf<SystemInfo?>(null) }
    var confirmLogout by remember { mutableStateOf(false) }
    var confirmDeleteAll by remember { mutableStateOf(false) }
    var showPassword by remember { mutableStateOf(false) }
    var showDevices by remember { mutableStateOf(false) }
    var showNyheter by remember { mutableStateOf(false) }
    var crashReport by remember { mutableStateOf(no.skjold.core.util.CrashLog.read()) }
    var appIcon by remember { mutableStateOf(AppIcon.current(context)) }
    var imageCacheSize by remember { mutableLongStateOf(0L) }

    LaunchedEffect(Unit) {
        imageCacheSize = runCatching { SingletonImageLoader.get(context).diskCache?.size ?: 0L }.getOrDefault(0L)
        qualities = graph.repo.qualities()
        info = runCatching { graph.repo.systemInfo() }.getOrNull()
        graph.repo.refreshUser()
    }

    fun update(values: Map<String, Any?>) {
        scope.launch {
            try {
                graph.repo.updatePreferences(values)
            } catch (e: Throwable) {
                snackbar.showSnackbar(e.userMessage())
            }
        }
    }
    fun update(key: String, value: Any?) = update(mapOf(key to value))
    fun open(url: String) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
    }

    val qualityOptions = qualities.map { it.id to it.label }
    val languageOptions = preferenceLanguages.map { it to (languageNames[it] ?: it) }
    val skipOptions = listOf("auto" to "Hopp automatisk", "ask" to "Vis knapp", "off" to "Av")
    val serverName = info?.name ?: session.serverName ?: "–"

    Box(Modifier.fillMaxSize()) {
        SettingsLayout(close = { navigator.back() }) { page ->
            when (page) {
                SettingsPage.Playback -> {
                    // ---- Avspilling
                    FormSection(
                        "Videokvalitet",
                        footer = "Kvaliteten for mobildata brukes også når du er koblet til serveren via internett.",
                    ) {
                        FormPickerRow("Wi-Fi", qualityOptions, prefs.qualityWifi, { update("qualityWifi", it) }, icon = Icons.Rounded.Wifi)
                        FormPickerRow("Mobildata", qualityOptions, prefs.qualityCellular, { update("qualityCellular", it) }, icon = Icons.Rounded.SignalCellularAlt)
                    }
                    FormSection("Fjernkontroll") {
                        val remote = no.skjold.player.Remote
                        FormSwitchRow("Styr fra samme profil", remote.enabled(session), { remote.enable(session,it) }, icon = Icons.Rounded.LiveTv)
                        if (remote.enabled(session)) {
                            if (remote.error.isNotEmpty()) FormValueRow("Status", remote.error)
                            for (p in remote.peers) {
                                FormValueRow(p.name, p.title.ifBlank { "Klar" })
                                if (p.itemId.isNotEmpty()) {
                                    FormButtonRow(if (p.paused) "Spill" else "Pause", { scope.launch { remote.send(p, if (p.paused) "play" else "pause") } })
                                    FormButtonRow("Tilbake 15 s", { scope.launch { remote.send(p,"seek",-15.0) } })
                                    FormButtonRow("Frem 15 s", { scope.launch { remote.send(p,"seek",15.0) } })
                                    for (other in remote.peers.filter { it.id != p.id }) {
                                        FormButtonRow("Flytt til " + other.name, { scope.launch { remote.send(other,"move",source=p) } })
                                    }
                                }
                            }
                        }
                    }
                    FormSection("Tekst i spilleren") {
                        val captions = no.skjold.player.CaptionOptions
                        for ((name,choices) in captions.fields) {
                            FormPickerRow(name, choices.map { it to it }, captions.current(name), { captions.save(name,it) }, icon = Icons.Rounded.Subject)
                        }
                    }
                    FormSection("Automatikk") {
                        FormPickerRow("Intro og sammendrag", skipOptions, prefs.introMode, { v ->
                            update(mapOf("skipIntro" to v, "skipRecap" to v))
                        }, icon = Icons.Rounded.AutoAwesome)
                        FormPickerRow("Rulletekst", skipOptions, prefs.creditsMode, { update("skipCredits", it) }, icon = Icons.Rounded.Subject)
                        FormSwitchRow("Hopp over reklame", prefs.skipCommercials == "auto", { update("skipCommercials", if (it) "auto" else "ask") }, icon = Icons.Rounded.LiveTv)
                        FormSwitchRow("Spill neste episode", prefs.autoPlayNext, { update("autoPlayNext", it) }, icon = Icons.Rounded.SkipNext)
                    }
                    FormSection("Lyd") {
                        FormPickerRow(
                            "Lydspråk",
                            listOf<Pair<String?, String>>(null to "Standard for filen") + languageOptions,
                            prefs.audioLanguage,
                            { update("audioLanguage", it) },
                        )
                    }
                }
                SettingsPage.Subtitles -> {
                    // ---- Undertekster
                    FormSection("Visning og språk") {
                        FormPickerRow(
                            "Vis undertekster",
                            listOf("off" to "Av", "auto" to "Automatisk", "always" to "Alltid", "forcedOnly" to "Kun tvungne"),
                            prefs.subtitleMode,
                            { update("subtitleMode", it) },
                        )
                        FormPickerRow(
                            "Foretrukket språk",
                            listOf<Pair<String?, String>>(null to "Ingen") + languageOptions,
                            prefs.subtitleLanguage,
                            { update("subtitleLanguage", it) },
                        )
                    }
                }
                SettingsPage.Downloads -> {
                    // ---- Nedlastinger
                    FormSection("Lagring") {
                        FormButtonRow("På enheten", { navigator.downloads() })
                        FormSwitchRow("Slett etter sett", prefs.downloadsDeleteWatched, { update("downloadsDeleteWatched", it) })
                        FormValueRow("Lagringsplass brukt", formatBytes(remember(downloads) { graph.downloads.usedBytes() }))
                        val free = remember { runCatching { context.filesDir.usableSpace }.getOrDefault(0L) }
                        if (free > 0) FormValueRow("Ledig på enheten", formatBytes(free))
                        FormButtonRow("Slett alle nedlastinger", { confirmDeleteAll = true }, destructive = true, enabled = downloads.isNotEmpty())
                    }
                }
                SettingsPage.Account -> {
                    // ---- Konto
                    FormSection(
                        "Konto",
                        footer = "«Koble til en enhet» logger inn en TV, telefon eller nettleser som viser en kode – uten å skrive passord der.",
                    ) {
                        FormValueRow("Bruker", session.user?.displayName ?: "–")
                        if (session.isAdmin) {
                            FormValueRow("Rolle", "Administrator")
                        } else if (session.user?.isKid == true) {
                            FormValueRow("Rolle", "Barneprofil")
                        }
                        if (session.profilesEnabled && session.householdDevice != false) {
                            FormButtonRow("Bytt profil …", { navigator.switchProfile() }, icon = Icons.Rounded.SupervisedUserCircle)
                        }
                        // Android: administratoren bestemmer om enheten deles med husstanden («Hvem ser på?» ved start).
                        if (session.profilesEnabled && session.isAdmin) {
                            FormSwitchRow("Del enheten med husstanden", session.householdDevice == true, { enabled ->
                                scope.launch {
                                    try {
                                        graph.repo.setHouseholdDevice(enabled)
                                    } catch (e: Throwable) {
                                        snackbar.showSnackbar(e.userMessage())
                                    }
                                }
                            })
                        }
                        FormButtonRow("Endre passord …", { showPassword = true })
                        FormButtonRow("Koble til en enhet …", { navigator.linkDevice() }, icon = Icons.Rounded.QrCodeScanner)
                        FormLinkRow("Påloggede enheter", { showDevices = true })
                        FormButtonRow("Logg ut", { confirmLogout = true }, destructive = true)
                    }

                    // ---- Passkeys: koblet til Skjold Cloud → den universelle Skjold-passkeyen øverst, de lokale er valgfrie
                    val skjoldId = info?.auth?.skjoldId
                    if (skjoldId != null && skjoldId.enabled && skjoldId.passkey) {
                        FormSection(
                            "Passkeys",
                            footer = "Lokale passkeys virker bare på denne serveren og legges til i nettleseren. Du trenger dem ikke når du har Skjold-passkeyen.",
                        ) {
                            FormBlock {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Rounded.Key, null, tint = Skj.colors.accent, modifier = Modifier.size(22.dp))
                                    Spacer(Modifier.width(12.dp))
                                    Text("Skjold-passkey (universell)", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = Skj.colors.label)
                                }
                                Spacer(Modifier.size(6.dp))
                                Text(
                                    "Én passkey for alle Skjold-tjenestene. «Logg inn med passkey» bruker den: ett trykk med fingeravtrykk eller ansikt.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Skj.colors.secondaryLabel,
                                )
                            }
                            skjoldId.passkeyAccountUrl?.let { url ->
                                FormButtonRow("Administrer i Skjold Cloud", { open(url) }, icon = Icons.AutoMirrored.Rounded.OpenInNew)
                            }
                            if (info?.auth?.passkeys == true) {
                                session.serverUrl?.let { base ->
                                    FormButtonRow(
                                        "Bare for denne serveren",
                                        { open("${base.trimEnd('/')}/settings/innlogging") },
                                        icon = Icons.Rounded.Key,
                                        value = "Valgfritt",
                                    )
                                }
                            }
                        }
                    }
                }
                SettingsPage.Server -> {
                    // ---- Server
                    FormSection(
                        "Tilkobling",
                        footerContent = {
                            Text(
                                "Hjemme bruker appen serverens lokale adresse, så den virker selv om internett er nede.",
                                style = MaterialTheme.typography.bodySmall,
                                color = Skj.colors.secondaryLabel,
                            )
                            if (session.isAdmin) {
                                Text(
                                    "Biblioteker, brukere, metadata-nøkler og fjerntilgang administreres i nettleseren.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Skj.colors.secondaryLabel,
                                )
                            }
                        },
                    ) {
                        FormValueRow("Navn", serverName)
                        FormValueRow("Adresse", session.enteredUrl ?: session.serverUrl ?: "–")
                        info?.version?.takeIf { it.isNotBlank() }?.let { FormValueRow("Versjon", it) }
                        // Lokal forbindelse (core/net/ServerRoutes.kt): hvilken adresse appen bruker nå, som et merke.
                        FormRow {
                            Text("Tilkobling", style = MaterialTheme.typography.bodyLarge, color = Skj.colors.label)
                            Spacer(Modifier.width(16.dp).weight(1f))
                            ConnectionBadge(session.connectionStatusText(), session.isConnectedLocally)
                        }
                        // Hvorfor appen ikke er lokal (mobilnett, VPN, fant ikke serveren …)
                        graph.routes.localNote(session, routeState)?.let { FormNoteRow(it) }
                        if (session.serverUrl != null && !session.isConnectedLocally) {
                            FormButtonRow(
                                if (routeState.searching) "Leter på hjemmenettet …" else "Sjekk tilkoblingen",
                                { scope.launch { graph.routes.recheck() } },
                                enabled = !routeState.searching && !session.routeChecking,
                            )
                        }
                        FormSwitchRow("Foretrekk lokal forbindelse", session.preferLocal, { enabled ->
                            scope.launch {
                                graph.session.setPreferLocal(enabled)
                                graph.routes.evaluate()
                            }
                        })
                        // Android: forespørslene om nedlasting (Sonarr/Radarr) for administratorer.
                        if (session.isAdmin && session.arr != null) {
                            FormLinkRow("Forespørsler", { navigator.requests() })
                        }
                        if (session.isAdmin) {
                            FormButtonRow("Oppdater Media-serveren", {
                                scope.launch {
                                    try {
                                        val apps = graph.repo.skjoldApps().getValue("apps").jsonArray
                                        val lab = apps.first { it.jsonObject["id"]?.jsonPrimitive?.content == "lab" }
                                            .jsonObject.getValue("url").jsonPrimitive.content
                                        require(lab.startsWith("https://"))
                                        open(Uri.parse(lab).buildUpon().path("/oppdater/media").clearQuery().fragment(null).build().toString())
                                    } catch (_: Exception) {
                                        snackbar.showSnackbar("Kunne ikke åpne Skjoldlab. Sjekk tilkoblingen i Skjold Cloud.")
                                    }
                                }
                            })
                            session.serverUrl?.let { url -> FormButtonRow("Åpne administrasjon i nettleseren", { open(url) }) }
                        }
                        FormButtonRow("Bytt server", {
                            scope.launch {
                                graph.session.forgetServer()
                                navigator.toConnect()
                            }
                        })
                    }

                    // ---- Oppsettveiviseren (administrator): førstegangsoppsettet på nytt, som på web
                    if (session.isAdmin) {
                        FormSection(
                            "Oppsettveiviseren",
                            footer = "Gå gjennom førstegangsoppsettet på nytt: server, avspilling, biblioteker, undertekster og funksjoner.",
                        ) {
                            FormLinkRow("Kjør veiviseren", { navigator.setupWizard() }, icon = Icons.Rounded.AutoFixHigh)
                        }
                    }
                }
                SettingsPage.AppIcon -> {
                    // ---- Appikon (activity-alias per ikon, se AppIcon.kt)
                    FormSection(footer = "Velg hvilket ikon Skjold Media har på Hjem-skjermen.") {
                        FormBlock(contentPadding = androidx.compose.foundation.layout.PaddingValues(10.dp)) {
                            AppIconPicker(appIcon) { picked ->
                                if (picked != appIcon) {
                                    AppIcon.set(context, picked)
                                    appIcon = picked
                                }
                            }
                        }
                    }
                }
                SettingsPage.About -> {
                    // ---- Appen
                    FormSection("Appen") {
                        FormPickerRow(
                            "Utseende",
                            listOf("dark" to "Mørkt", "light" to "Lyst", "system" to "Følg systemet"),
                            theme,
                            { AppSettings.setTheme(context, it) },
                        )
                        FormValueRow("Bildebuffer", formatBytes(imageCacheSize))
                        FormButtonRow("Tøm bildebuffer", {
                            runCatching {
                                val loader = SingletonImageLoader.get(context)
                                loader.memoryCache?.clear()
                                loader.diskCache?.clear()
                            }
                            imageCacheSize = 0L
                        })
                        // «Hva er nytt»: alle nyhetene igjen, også de som er sett (ui/Nyheter.kt)
                        FormButtonRow("Hva er nytt", { showNyheter = true })
                        FormValueRow("Versjon", BuildConfigInfo.versionName(context))
                    }

                    // ---- Siste krasj (core/util/CrashLog.kt): bare når appen har krasjet. Ingenting sendes av seg selv.
                    crashReport?.let { report ->
                        FormSection("Siste krasj", footer = "Rapporten sendes ikke av seg selv. Del den hvis du vil melde feilen.") {
                            FormNoteRow(report.lineSequence().take(4).joinToString("\n"))
                            FormButtonRow("Del krasjrapport", {
                                val send = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_SUBJECT, "Skjold Media – krasjrapport")
                                    putExtra(Intent.EXTRA_TEXT, report)
                                }
                                runCatching { context.startActivity(Intent.createChooser(send, null)) }
                            })
                            FormButtonRow("Slett krasjrapport", {
                                no.skjold.core.util.CrashLog.clear()
                                crashReport = null
                            }, destructive = true)
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(16.dp))
    }

    if (confirmLogout) {
        SkjoldActionSheet(
            title = "Logge ut av $serverName?",
            message = null,
            actions = listOf(
                SheetAction("Logg ut", Icons.AutoMirrored.Rounded.Logout, destructive = true) {
                    scope.launch {
                        graph.repo.logout()
                        navigator.toLogin()
                    }
                },
            ),
            onDismiss = { confirmLogout = false },
        )
    }
    if (confirmDeleteAll) {
        SkjoldActionSheet(
            title = "Slette alle nedlastinger?",
            message = null,
            actions = listOf(
                SheetAction("Slett alle", destructive = true) {
                    scope.launch { downloads.forEach { graph.downloadManager.delete(it.itemId) } }
                },
            ),
            onDismiss = { confirmDeleteAll = false },
        )
    }
    if (showPassword) {
        ChangePasswordSheet(onDismiss = { showPassword = false }, onChanged = { scope.launch { snackbar.showSnackbar("Passordet er endret.") } })
    }
    if (showDevices) DevicesSheet(onDismiss = { showDevices = false })
    if (showNyheter) {
        no.skjold.app.ui.NyheterArk(no.skjold.app.ui.Nyheter.alle) {
            no.skjold.app.ui.Nyheter.merkSett(context, no.skjold.app.ui.Nyheter.alle.map { it.id })
            showNyheter = false
        }
    }
}

/** Tilkoblingen som et lite merke: hus (lokalt) eller globus (via internett). */
@Composable
private fun ConnectionBadge(status: String, local: Boolean) {
    Row(
        Modifier
            .clip(RoundedCornerShape(50))
            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            if (local) Icons.Rounded.Home else Icons.Rounded.Public,
            contentDescription = null,
            tint = if (local) Skj.colors.accent else Skj.colors.secondaryLabel,
            modifier = Modifier.size(16.dp),
        )
        Spacer(Modifier.width(6.dp))
        Text(status, style = MaterialTheme.typography.labelMedium, color = Skj.colors.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Tre valg side om side med forhåndsvisning (58 dp); det valgte er tonet i Skjold-gull med ring (iOS: glasskort). */
@Composable
private fun AppIconPicker(selected: AppIcon, onPick: (AppIcon) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        AppIcon.entries.forEach { icon ->
            val isSelected = icon == selected
            val shape = RoundedCornerShape(18.dp)
            Column(
                Modifier
                    .weight(1f)
                    .clip(shape)
                    .background(if (isSelected) Skj.colors.accent.copy(alpha = 0.22f) else MaterialTheme.colorScheme.surfaceContainerHighest)
                    .border(if (isSelected) 1.5.dp else 0.dp, if (isSelected) Skj.colors.accent else Color.Transparent, shape)
                    .selectable(selected = isSelected, role = Role.RadioButton) { onPick(icon) }
                    .padding(vertical = 12.dp, horizontal = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Image(
                    painterResource(icon.preview),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(58.dp).clip(RoundedCornerShape(14.dp)),
                )
                Spacer(Modifier.size(8.dp))
                Text(
                    stringResource(icon.title),
                    fontFamily = SoraFamily,
                    fontSize = 12.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (isSelected) Skj.colors.label else Skj.colors.secondaryLabel,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** «Endre passord» (iOS: ark med skjema og «Avbryt» / «Lagre»). */
@Composable
private fun ChangePasswordSheet(onDismiss: () -> Unit, onChanged: () -> Unit) {
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf("") }
    var new by remember { mutableStateOf("") }
    var repeated by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    FormSheet(onDismiss = onDismiss) { close ->
        fun save() {
            busy = true
            error = null
            scope.launch {
                try {
                    Skjold.graph.repo.changePassword(current, new)
                    onChanged()
                    close()
                } catch (e: retrofit2.HttpException) {
                    error = if (e.code() == 401 || e.code() == 403) "Nåværende passord er feil." else e.userMessage()
                } catch (e: Throwable) {
                    error = e.userMessage()
                } finally {
                    busy = false
                }
            }
        }
        val canSave = current.isNotEmpty() && new.length >= 4 && new == repeated && !busy
        FormSheetHeader(
            "Endre passord",
            leading = { HeaderTextButton("Avbryt", close) },
            trailing = { HeaderTextButton(if (busy) "Lagrer …" else "Lagre", { save() }, emphasized = true, enabled = canSave) },
        )
        Column(Modifier.padding(horizontal = Skj.gutter).padding(bottom = 32.dp).navigationBarsPadding()) {
            FormSection(
                footer = if (repeated.isNotEmpty() && new != repeated) "Passordene er ikke like." else null,
                footerColor = MaterialTheme.colorScheme.error,
            ) {
                FormTextFieldRow(current, { current = it; error = null }, "Nåværende passord", password = true)
                FormTextFieldRow(new, { new = it; error = null }, "Nytt passord", password = true)
                FormTextFieldRow(repeated, { repeated = it; error = null }, "Gjenta nytt passord", password = true, onSubmit = { if (canSave) save() })
            }
            error?.let { msg ->
                FormSection { FormNoteRow(msg, color = MaterialTheme.colorScheme.error) }
            }
        }
    }
}

/** «Påloggede enheter» (iOS: liste med ikon, navn, «Sist aktiv …» og «Denne enheten»). */
@Composable
private fun DevicesSheet(onDismiss: () -> Unit) {
    var devices by remember { mutableStateOf<List<Device>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) {
        try {
            devices = Skjold.graph.repo.devices()
        } catch (e: Throwable) {
            error = e.userMessage()
            devices = emptyList()
        }
    }
    FormSheet(onDismiss = onDismiss) { close ->
        FormSheetHeader("Påloggede enheter", trailing = { HeaderTextButton("Ferdig", close, emphasized = true) })
        Column(
            Modifier
                .heightIn(min = 320.dp)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Skj.gutter)
                .padding(bottom = 32.dp)
                .navigationBarsPadding(),
        ) {
            val list = devices
            when {
                list == null -> Box(Modifier.fillMaxWidth().padding(48.dp), contentAlignment = Alignment.Center) { SkjoldLoading() }
                list.isEmpty() && error == null -> FormEmptyState("Ingen enheter", null, Icons.Rounded.Devices)
                else -> FormSection {
                    error?.let { FormNoteRow(it, color = MaterialTheme.colorScheme.error) }
                    list.forEach { d ->
                        FormRow {
                            Icon(deviceIcon(d.type), null, tint = Skj.colors.accent, modifier = Modifier.width(30.dp).size(24.dp))
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(d.name.ifBlank { d.type }, style = MaterialTheme.typography.titleMedium, color = Skj.colors.label)
                                formatDate(d.lastSeenAt)?.let {
                                    Text("Sist aktiv $it", style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel)
                                }
                            }
                            if (d.current) {
                                Text("Denne enheten", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = Skj.colors.accent)
                            }
                        }
                    }
                }
            }
        }
    }
}

internal fun deviceIcon(type: String): ImageVector = when (type.lowercase()) {
    "ios" -> Icons.Rounded.PhoneIphone
    "android" -> Icons.Rounded.PhoneAndroid
    "androidtv", "tvos" -> Icons.Rounded.Tv
    "macos" -> Icons.Rounded.Laptop
    "web", "browser" -> Icons.Rounded.Language
    "admin" -> Icons.Rounded.ManageAccounts
    else -> Icons.Rounded.Devices
}
