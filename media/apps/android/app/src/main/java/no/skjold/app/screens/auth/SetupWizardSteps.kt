package no.skjold.app.screens.auth

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextFieldColors
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import no.skjold.app.nav.Navigator
import no.skjold.app.screens.settings.FormSheet
import no.skjold.app.screens.settings.FormSheetHeader
import no.skjold.app.screens.settings.HeaderTextButton
import no.skjold.app.screens.settings.SkjoldFilledButton
import no.skjold.app.screens.settings.SkjoldLoading
import no.skjold.app.screens.settings.SkjoldMenu
import no.skjold.app.screens.settings.SkjoldSwitch
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.FsListing
import no.skjold.core.api.userMessage

// Innholdet i hvert steg i oppsettveiviseren (SetupWizard.kt), med samme tekster og rekkefølge som på web
// (ServerSetupWizard.tsx). Gruppene er mørke kort over gløden; kontrollene er Material 3 Expressive i Skjold-fargene:
// brytere, ekspressive menyer og konturfelt.

private val GroupShape = RoundedCornerShape(20.dp)
private val GroupFill = Color(0xFF1A1A1E).copy(alpha = 0.82f)
private val GroupStroke = Color.White.copy(alpha = 0.08f)
private val FieldShape = RoundedCornerShape(14.dp)
private val OkGreen = Color(0xFF4ADE80)

@Composable
internal fun WizardStepBody(model: SetupWizardModel, username: String?, navigator: Navigator, wide: Boolean) {
    val error = model.loadError
    when {
        error != null -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OnboardingErrorRow("Fikk ikke hentet innstillingene: $error")
            WizardLinkButton("Prøv igjen", onClick = { model.load() })
        }
        model.base == null -> Row(verticalAlignment = Alignment.CenterVertically) {
            SkjoldLoading(size = 32.dp)
            Spacer(Modifier.width(12.dp))
            Text("Henter innstillingene …", color = OnboardingPalette.secondary, fontSize = 15.sp)
        }
        else -> when (model.step) {
            WizardStep.KONTO, WizardStep.SERVER -> ServerStep(model, wide)
            WizardStep.AVSPILLING -> PlaybackStep(model, wide)
            WizardStep.BIBLIOTEKER -> LibrariesStep(model, wide)
            WizardStep.METADATA -> MetadataStep(model, wide)
            WizardStep.TILGANG -> AccessStep(model, navigator, wide)
            WizardStep.FUNKSJONER -> FeaturesStep(model, wide)
            WizardStep.FERDIG -> DoneStep(model, username, wide)
        }
    }
}

// ---------------------------------------------------------------- stegene

@Composable
private fun ServerStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead("Gi serveren et navn", "Det folk ser når de logger inn, og adressen appene bruker for å nå deg.", wide)
    WizardGroup {
        WizardFieldRow(
            title = "Servernavn",
            help = "Vises på innloggingen og i appene.",
            value = model.string("serverName"),
            onChange = { model.set("serverName", it) },
            placeholder = "Skjold",
            capitalization = KeyboardCapitalization.Sentences,
        )
        OnboardingFieldDivider()
        WizardFieldRow(
            title = "Offentlig adresse",
            help = "Adressen folk åpner i nettleseren utenfra. Brukes også i lenker og varsler. Tomt = bare hjemme eller via Skjold Cloud.",
            value = model.string("remoteUrl"),
            onChange = { model.set("remoteUrl", it) },
            placeholder = "https://media.eksempel.no",
            mono = true,
            keyboardType = KeyboardType.Uri,
        )
    }
    WizardDisclosure("Bak en omvendt proxy eller VPN?", "Valgfritt") {
        WizardGroup {
            WizardFieldRow(
                title = "Lokale nettverk",
                help = "Adresser (CIDR) som alltid regnes som hjemme, i tillegg til private adresser. Tomt = bare private nett.",
                value = model.string("localNetworks"),
                onChange = { model.set("localNetworks", it) },
                placeholder = "192.168.1.0/24, 10.8.0.0/16",
                mono = true,
                keyboardType = KeyboardType.Uri,
            )
        }
    }
}

@Composable
private fun PlaybackStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead(
        "Avspilling",
        "Når en enhet ikke kan spille en fil som den er, gjør Skjold den om underveis. En grafikkbrikke gjør det billig, uten en tar prosessoren jobben.",
        wide,
    )
    val off = model.bool("disableVideoTranscoding")
    val caps = model.capabilities
    WizardGroup {
        WizardSwitchRow(
            title = "Videotranskoding",
            help = "Av: video gjøres aldri om. Skjold pakker fortsatt om filer og gjør om lyd for enheter som trenger det.",
            checked = !off,
            onChange = { model.set("disableVideoTranscoding", !it) },
        )
        OnboardingFieldDivider()
        WizardPickerRow(
            title = "Maskinvareakselerasjon",
            help = "Bruk grafikkbrikken til å dekode og kode video.",
            options = listOf(
                WizardOption("none", "Av (bare prosessor)"),
                WizardOption("vaapi", "VA-API", "Intel/AMD på Linux"),
                WizardOption("qsv", "Intel Quick Sync"),
                WizardOption("nvenc", "NVIDIA NVENC"),
                WizardOption("videotoolbox", "VideoToolbox", "macOS"),
            ),
            selected = model.string("hwAccel", "none"),
            onSelect = { model.set("hwAccel", it) },
            enabled = !off,
        )
        if (caps != null && caps.ready) {
            val found = listOf("vaapi", "qsv", "nvenc", "videotoolbox").filter {
                when (it) {
                    "vaapi" -> caps.encoders.vaapi
                    "qsv" -> caps.encoders.qsv
                    "nvenc" -> caps.encoders.nvenc
                    else -> caps.encoders.videotoolbox
                }
            }
            val text = if (found.isNotEmpty()) {
                val devices = if (caps.renderDevices.isNotEmpty()) " (${caps.renderDevices.joinToString(", ")})" else ""
                "Fant: ${found.joinToString(", ") { HwLabels[it] ?: it }}$devices"
            } else {
                "Fant ingen grafikkbrikke ffmpeg kan bruke. Prosessoren tar jobben."
            }
            Row(
                Modifier.padding(start = 18.dp, end = 18.dp, bottom = 14.dp),
                verticalAlignment = Alignment.Top,
            ) {
                val color = if (found.isNotEmpty()) OkGreen else Brand.goldLight
                Icon(
                    if (found.isNotEmpty()) Icons.Rounded.Check else Icons.Rounded.Warning,
                    contentDescription = null,
                    tint = color,
                    modifier = Modifier.padding(top = 1.dp).size(16.dp),
                )
                Spacer(Modifier.width(8.dp))
                Text(text, color = color, fontSize = 13.5.sp, lineHeight = 18.sp)
            }
        }
        OnboardingFieldDivider()
        WizardPickerRow(
            title = "Kvalitet",
            help = "Raskere bruker mindre kraft, bedre gir et finere bilde.",
            options = listOf(
                WizardOption("auto", "Automatisk"),
                WizardOption("speed", "Raskere"),
                WizardOption("quality", "Bedre bilde"),
            ),
            selected = model.string("transcodeQuality", "auto"),
            onSelect = { model.set("transcodeQuality", it) },
            enabled = !off,
        )
    }
    WizardGroup {
        WizardSwitchRow(
            title = "HDR-tonemapping",
            help = "Gjør HDR-video om til vanlig bilde for skjermer som ikke kan vise HDR, så fargene ikke blir bleke.",
            checked = model.bool("hdrToneMapping", true),
            onChange = { model.set("hdrToneMapping", it) },
            enabled = !off,
        )
    }
}

@Composable
private fun LibrariesStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead(
        "Legg til mediene dine",
        "Pek Skjold på mappene der filene ligger. Hvert bibliotek har én type innhold og skannes av seg selv.",
        wide,
    )
    if (model.libraries.isNotEmpty()) {
        WizardGroup {
            model.libraries.forEachIndexed { i, lib ->
                if (i > 0) OnboardingFieldDivider()
                Row(
                    Modifier.padding(horizontal = 18.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        if (lib.type == "shows") Icons.Rounded.Tv else Icons.Rounded.Movie,
                        contentDescription = null,
                        tint = OnboardingPalette.secondary,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(lib.name, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            lib.paths.joinToString(" · "),
                            color = OnboardingPalette.secondary,
                            fontFamily = PlexMonoFamily,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    WizardPill(if (lib.type == "shows") "Serier" else "Filmer")
                }
            }
        }
    }
    NewLibraryCard(model, wide)
}

@Composable
private fun MetadataStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead(
        "Metadata og undertekster",
        "Skjold henter omslag, beskrivelser og rollelister av seg selv. Mangler en fil undertekster på språket du vil ha, kan Skjold hente dem.",
        wide,
    )
    val language = model.string("metadataLanguage")
    WizardGroup {
        WizardPickerRow(
            title = "Metadataspråk",
            help = "Titler og beskrivelser hentes på dette språket når det finnes.",
            options = MetadataLanguages.map { (code, label) -> WizardOption(code, label) }.let { list ->
                // Et språk serveren har som ikke står i listen, vises likevel
                if (language.isNotBlank() && list.none { it.value == language }) list + WizardOption(language, language) else list
            },
            selected = language,
            onSelect = { model.set("metadataLanguage", it) },
        )
        OnboardingFieldDivider()
        WizardFieldRow(
            title = "Undertekstspråk",
            help = "Språkkoder i rekkefølge, f.eks. nor,eng.",
            value = model.string("subtitleLanguages"),
            onChange = { model.set("subtitleLanguages", it) },
            placeholder = "nor,eng",
            mono = true,
        )
    }
    // OpenSubtitles: bryteren viser feltene (åpen fra start når en konto er lagt inn)
    var openSubtitles by rememberSaveable {
        mutableStateOf(model.string("openSubtitlesUsername").isNotBlank() || model.string("openSubtitlesApiKey").isNotBlank())
    }
    WizardGroup {
        WizardSwitchRow(
            title = "OpenSubtitles",
            help = "Den største samlingen av undertekster. Krever en gratis konto.",
            checked = openSubtitles,
            onChange = { openSubtitles = it },
        )
        AnimatedVisibility(
            visible = openSubtitles,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(),
        ) {
            Column {
                OnboardingFieldDivider()
                WizardFieldRow(
                    title = "Brukernavn",
                    value = model.string("openSubtitlesUsername"),
                    onChange = { model.set("openSubtitlesUsername", it) },
                )
                OnboardingFieldDivider()
                WizardFieldRow(
                    title = "Passord",
                    value = model.string("openSubtitlesPassword"),
                    onChange = { model.set("openSubtitlesPassword", it) },
                    secret = true,
                )
                OnboardingFieldDivider()
                WizardFieldRow(
                    title = "API-nøkkel",
                    help = "Valgfritt. Lag en under «API consumers» på kontoen din.",
                    value = model.string("openSubtitlesApiKey"),
                    onChange = { model.set("openSubtitlesApiKey", it) },
                    mono = true,
                    secret = true,
                )
            }
        }
    }
    WizardDisclosure("Egen TMDB-nøkkel", "Valgfritt. Skjold virker uten.") {
        WizardGroup {
            WizardFieldRow(
                title = "TMDB API-nøkkel",
                help = "Gratis på themoviedb.org. Gir egne grenser for oppslag.",
                value = model.string("tmdbApiKey"),
                onChange = { model.set("tmdbApiKey", it) },
                mono = true,
                secret = true,
            )
        }
    }
}

@Composable
private fun AccessStep(model: SetupWizardModel, navigator: Navigator, wide: Boolean) {
    val serverUrl = Skjold.graph.session.current.serverUrl
    WizardHead(
        "Tilgang og apper",
        "Skjold Media finnes for iPhone, iPad, Mac, Apple TV og Android. Hjemme finner appene serveren på adressen under. Utenfra går de via Skjold Cloud eller den offentlige adressen.",
        wide,
    )
    val local = model.localAddress
    val lan = local?.url ?: local?.urls?.firstOrNull()
    val remoteUrl = model.string("remoteUrl")
    val cloudPaired = model.string("cloudPairedAt").isNotBlank()
    WizardGroup {
        WizardRow(title = "Hjemme", help = "Den lokale adressen. Brukes også til casting.", below = {
            WizardAddress(lan ?: "Finner adressen …")
        })
        OnboardingFieldDivider()
        WizardRow(
            title = "Utenfra",
            help = when {
                remoteUrl.isNotBlank() -> "Den offentlige adressen du valgte."
                cloudPaired -> "Koblet til Skjold Cloud."
                else -> "Ikke satt opp ennå. Koble til Skjold Cloud for tilgang uten å åpne porter."
            },
            below = {
                AccessRemote(remoteUrl, cloudPaired, serverUrl)
            },
        )
        OnboardingFieldDivider()
        WizardRow(
            title = "Logg inn på en TV eller ny enhet",
            help = "Vis koden fra appen her, så slipper du å skrive passord på fjernkontrollen.",
            below = { WizardLinkButton("Koble til en enhet", onClick = { navigator.linkDevice() }) },
        )
    }
}

/** «Utenfra»: den offentlige adressen, «Skjold Cloud» eller «Sett opp» (åpner fjerntilgang i nettleseren). */
@Composable
private fun AccessRemote(remoteUrl: String, cloudPaired: Boolean, serverUrl: String?) {
    val context = LocalContext.current
    when {
        remoteUrl.isNotBlank() -> WizardAddress(remoteUrl)
        cloudPaired -> Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.Check, contentDescription = null, tint = OkGreen, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Skjold Cloud", color = OkGreen, fontSize = 14.sp, fontWeight = FontWeight.Medium)
        }
        // Fjerntilgang settes opp i nettleseren
        serverUrl != null -> WizardLinkButton("Sett opp", onClick = {
            val url = "${serverUrl.trimEnd('/')}/settings/server/fjerntilgang"
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        })
    }
}

@Composable
private fun FeaturesStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead("Funksjoner", "Velg hva du vil bruke. Alt kan endres senere.", wide)
    WizardGroup {
        WizardSwitchRow(
            title = "Hopp over intro og rulletekst",
            help = "Skjold finner introer og rulletekster, så du kan hoppe over dem. Bruker prosessoren når nye episoder kommer.",
            checked = markersOn(model.string("introMarkersMode")) || markersOn(model.string("creditsMarkersMode")),
            onChange = { model.setMarkers(it) },
        )
        OnboardingFieldDivider()
        WizardSwitchRow(
            title = "Forhåndsbilder i tidslinjen",
            help = "Små bilder når du spoler. Lages om natten og når nye filer kommer.",
            checked = markersOn(model.string("trickplayMode")),
            onChange = { model.set("trickplayMode", if (it) "scheduledAndAdded" else "never") },
        )
        OnboardingFieldDivider()
        WizardSwitchRow(
            title = "Skann biblioteker automatisk",
            help = "Nye filer dukker opp av seg selv når de legges i mappene.",
            checked = model.bool("libraryAutoScan", true),
            onChange = { model.set("libraryAutoScan", it) },
        )
        OnboardingFieldDivider()
        WizardSwitchRow(
            title = "Lag samlinger automatisk",
            help = "Filmserier samles, f.eks. alle filmene i en trilogi.",
            checked = model.bool("autoCollections"),
            onChange = { model.set("autoCollections", it) },
        )
        OnboardingFieldDivider()
        WizardSwitchRow(
            title = "Temamusikk på detaljsider",
            help = "Spiller seriens kjenningsmelodi lavt når du åpner den.",
            checked = model.bool("themeMusicEnabled", true),
            onChange = { model.set("themeMusicEnabled", it) },
        )
        OnboardingFieldDivider()
        WizardSwitchRow(
            title = "Sikkerhetskopi av databasen",
            help = "Hver natt i vedlikeholdsvinduet. Filmene og seriene kopieres ikke.",
            checked = model.bool("backupEnabled", true),
            onChange = { model.set("backupEnabled", it) },
        )
        OnboardingFieldDivider()
        WizardSwitchRow(
            title = "Tillat sletting av media",
            help = "Administratorer kan slette filer fra disken i appene og på web.",
            checked = model.bool("allowMediaDeletion"),
            onChange = { model.set("allowMediaDeletion", it) },
        )
    }
}

@Composable
private fun DoneStep(model: SetupWizardModel, username: String?, wide: Boolean) {
    WizardHead(
        "Alt er klart",
        if (model.libraries.isNotEmpty()) {
            "Skjold skanner bibliotekene nå. Filmer og serier dukker opp på Hjem etter hvert."
        } else {
            "Du kan legge til biblioteker når du vil, under Innstillinger › Biblioteker."
        },
        wide,
    )
    WizardGroup {
        WizardStep.entries.dropLast(1).forEachIndexed { i, s ->
            if (i > 0) OnboardingFieldDivider()
            val summary = model.summary(s, username) ?: if (s in model.visited) "Standard" else "Hoppet over"
            Row(
                Modifier
                    .fillMaxWidth()
                    .clickable(enabled = s != WizardStep.KONTO, role = Role.Button) { model.jump(s) }
                    .padding(horizontal = 18.dp, vertical = 13.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier
                        .size(22.dp)
                        .clip(CircleShape)
                        .background(Brand.gold),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Rounded.Check, contentDescription = null, tint = Color(0xFF111111), modifier = Modifier.size(14.dp))
                }
                Spacer(Modifier.width(14.dp))
                Text(s.label, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.width(12.dp))
                Text(
                    summary,
                    color = OnboardingPalette.secondary,
                    fontSize = 13.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    textAlign = androidx.compose.ui.text.style.TextAlign.End,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

// ---------------------------------------------------------------- nytt bibliotek

private const val TYPE_MOVIES = "movies"
private const val TYPE_SHOWS = "shows"

/** «Nytt bibliotek»: type, navn og mapper (med «Bla gjennom»), så «Legg til bibliotek». */
@Composable
private fun NewLibraryCard(model: SetupWizardModel, wide: Boolean) {
    val scope = rememberCoroutineScope()
    var type by rememberSaveable { mutableStateOf(TYPE_MOVIES) }
    var name by rememberSaveable { mutableStateOf("") }
    var paths by rememberSaveable { mutableStateOf(listOf("")) }
    var browse by remember { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val clean = paths.map { it.trim() }.filter { it.isNotEmpty() }
    val fallbackName = if (type == TYPE_SHOWS) "Serier" else "Filmer"

    fun add() {
        if (busy) return
        if (clean.isEmpty()) {
            error = "Velg minst én mappe."
            return
        }
        busy = true
        error = null
        scope.launch {
            try {
                model.addLibrary(name.trim().ifEmpty { fallbackName }, type, clean)
                name = ""
                paths = listOf("")
                type = if (type == TYPE_MOVIES) TYPE_SHOWS else TYPE_MOVIES
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                error = e.userMessage()
            } finally {
                busy = false
            }
        }
    }

    WizardGroup {
        Column(
            Modifier.padding(horizontal = 18.dp, vertical = 18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Nytt bibliotek", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            WizardLabel("Type")
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LibraryTypeTile("Filmer", Icons.Rounded.Movie, type == TYPE_MOVIES, Modifier.weight(1f)) { type = TYPE_MOVIES }
                LibraryTypeTile("Serier", Icons.Rounded.Tv, type == TYPE_SHOWS, Modifier.weight(1f)) { type = TYPE_SHOWS }
            }
            WizardLabel("Navn")
            WizardTextField(
                value = name,
                onChange = { name = it },
                placeholder = fallbackName,
                label = "Navn",
                capitalization = KeyboardCapitalization.Sentences,
            )
            WizardLabel("Mapper")
            paths.forEachIndexed { i, p ->
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    WizardTextField(
                        value = p,
                        onChange = { v ->
                            paths = paths.mapIndexed { j, old -> if (j == i) v else old }
                            error = null
                        },
                        placeholder = if (type == TYPE_SHOWS) "/media/serier" else "/media/filmer",
                        label = "Mappe ${i + 1}",
                        mono = true,
                        keyboardType = KeyboardType.Uri,
                        leadingIcon = Icons.Rounded.Folder,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        WizardLinkButton("Bla gjennom", icon = Icons.Rounded.FolderOpen, onClick = { browse = i })
                        if (paths.size > 1) {
                            WizardLinkButton("Fjern", icon = Icons.Rounded.Close, onClick = {
                                paths = paths.filterIndexed { j, _ -> j != i }
                            })
                        }
                    }
                }
            }
            OnboardingErrorSlot(error)
            if (wide) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                    WizardLinkButton("Legg til mappe", icon = Icons.Rounded.Add, onClick = { paths = paths + "" })
                    Spacer(Modifier.weight(1f))
                    SkjoldFilledButton(
                        if (busy) "Legger til …" else "Legg til bibliotek",
                        onClick = { add() },
                        busy = busy,
                        enabled = clean.isNotEmpty(),
                    )
                }
            } else {
                WizardLinkButton("Legg til mappe", icon = Icons.Rounded.Add, onClick = { paths = paths + "" })
                SkjoldFilledButton(
                    if (busy) "Legger til …" else "Legg til bibliotek",
                    onClick = { add() },
                    busy = busy,
                    enabled = clean.isNotEmpty(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp),
                )
            }
        }
    }

    browse?.let { index ->
        FolderPickerSheet(
            model = model,
            initial = paths.getOrNull(index)?.trim()?.takeIf { it.isNotEmpty() },
            onPick = { picked ->
                paths = paths.mapIndexed { j, old -> if (j == index) picked else old }
                error = null
            },
            onDismiss = { browse = null },
        )
    }
}

/** Valget mellom Filmer og Serier: to fliser med ikon, den valgte har lys ramme (som på web). */
@Composable
private fun LibraryTypeTile(label: String, icon: ImageVector, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier
            .height(78.dp)
            .clip(shape)
            .background(Color.White.copy(alpha = if (selected) 0.10f else 0.04f))
            .border(1.dp, Color.White.copy(alpha = if (selected) 0.5f else 0.06f), shape)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = if (selected) Color.White else OnboardingPalette.secondary, modifier = Modifier.size(22.dp))
        Spacer(Modifier.height(8.dp))
        Text(label, color = if (selected) Color.White else OnboardingPalette.secondary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

// ---------------------------------------------------------------- mappevelgeren

/** Velg en mappe på serveren (`/api/fs`): stien øverst, «..» for mappen over, trykk på en mappe for å gå inn i den. */
@Composable
private fun FolderPickerSheet(model: SetupWizardModel, initial: String?, onPick: (String) -> Unit, onDismiss: () -> Unit) {
    var path by remember { mutableStateOf(initial) }
    var listing by remember { mutableStateOf<FsListing?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var manual by remember { mutableStateOf(initial.orEmpty()) }
    var reload by remember { mutableIntStateOf(0) }

    LaunchedEffect(path, reload) {
        loading = true
        error = null
        try {
            val l = model.folders(path)
            listing = l
            manual = l.path
        } catch (e: Throwable) {
            if (e is CancellationException) throw e
            error = e.userMessage()
        } finally {
            loading = false
        }
    }

    FormSheet(onDismiss = onDismiss) { close ->
        FormSheetHeader("Velg mappe", leading = { HeaderTextButton("Avbryt", close) })
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = Skj.gutter)
                .padding(bottom = 20.dp)
                .navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                WizardTextField(
                    value = manual,
                    onChange = { manual = it },
                    label = "Sti",
                    mono = true,
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Go,
                    onSubmit = { path = manual.trim().ifEmpty { null } },
                    modifier = Modifier.weight(1f),
                )
                Spacer(Modifier.width(8.dp))
                WizardLinkButton("Gå", onClick = { path = manual.trim().ifEmpty { null } })
            }
            error?.let {
                OnboardingErrorRow(it)
                WizardLinkButton("Prøv igjen", onClick = { reload++ })
            }
            val l = listing
            if (l == null) {
                if (loading) Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { SkjoldLoading() }
            } else {
                LazyColumn(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp)
                        .clip(GroupShape)
                        .background(MaterialTheme.colorScheme.surfaceContainerHigh),
                ) {
                    l.parent?.let { parent ->
                        item(key = "..") {
                            FolderRow("..", Icons.Rounded.ArrowUpward) { path = parent }
                        }
                    }
                    if (l.dirs.isEmpty()) {
                        item(key = "empty") {
                            Text(
                                "Ingen undermapper",
                                color = Skj.colors.secondaryLabel,
                                fontSize = 15.sp,
                                modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp),
                            )
                        }
                    }
                    items(l.dirs, key = { it }) { dir ->
                        val label = dir.split('/', '\\').lastOrNull { it.isNotEmpty() } ?: dir
                        FolderRow(label, Icons.Rounded.Folder) { path = joinPath(l.path, dir) }
                    }
                }
            }
            SkjoldFilledButton(
                "Velg denne mappen",
                onClick = {
                    listing?.let {
                        onPick(it.path)
                        close()
                    }
                },
                enabled = listing != null && !loading,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun FolderRow(label: String, icon: ImageVector, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = Skj.colors.accent, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(14.dp))
        Text(label, color = Skj.colors.label, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Mappen [dir] under [base] (som `join` i FolderBrowser.tsx): hele stier brukes som de er. */
private fun joinPath(base: String, dir: String): String {
    if (dir.startsWith("/") || Regex("^[A-Za-z]:[\\\\/]").containsMatchIn(dir)) return dir
    val sep = if (base.contains('\\') && !base.contains('/')) "\\" else "/"
    return if (base.endsWith(sep)) "$base$dir" else "$base$sep$dir"
}

// ---------------------------------------------------------------- byggeklosser

/** Mørkt avrundet kort over gløden, med radene under hverandre. */
@Composable
private fun WizardGroup(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(GroupShape)
            .background(GroupFill)
            .border(1.dp, GroupStroke, GroupShape),
        content = content,
    )
}

/** En rad: tittel og hjelpetekst, en kontroll til høyre ([trailing]) og/eller under ([below]). */
@Composable
private fun WizardRow(
    title: String,
    help: String? = null,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    trailing: (@Composable () -> Unit)? = null,
    below: (@Composable () -> Unit)? = null,
) {
    val alpha = if (enabled) 1f else 0.5f
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, color = Color.White.copy(alpha = alpha), fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)
                help?.let {
                    Text(it, color = OnboardingPalette.secondary.copy(alpha = OnboardingPalette.secondary.alpha * alpha), fontSize = 13.sp, lineHeight = 18.sp)
                }
            }
            trailing?.let {
                Spacer(Modifier.width(14.dp))
                it()
            }
        }
        below?.let {
            Spacer(Modifier.height(10.dp))
            it()
        }
    }
}

/** Rad med Material 3-bryter i Skjold-gull; hele raden kan trykkes. */
@Composable
private fun WizardSwitchRow(title: String, help: String?, checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean = true) {
    WizardRow(
        title = title,
        help = help,
        enabled = enabled,
        modifier = Modifier.clickable(enabled = enabled, role = Role.Switch) { onChange(!checked) },
        trailing = { SkjoldSwitch(checked, onChange, enabled = enabled) },
    )
}

/** Rad med tekstfelt under teksten. [secret] skjuler innholdet (nøkler og passord). */
@Composable
private fun WizardFieldRow(
    title: String,
    value: String,
    onChange: (String) -> Unit,
    help: String? = null,
    placeholder: String? = null,
    mono: Boolean = false,
    secret: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
) {
    WizardRow(title = title, help = help, below = {
        WizardTextField(
            value = value,
            onChange = onChange,
            placeholder = placeholder,
            label = title,
            mono = mono,
            secret = secret,
            keyboardType = keyboardType,
            capitalization = capitalization,
        )
    })
}

/** Konturfelt (Material 3) i Skjold-fargene: gul ramme og gul markør når feltet har fokus. */
@Composable
private fun WizardTextField(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    mono: Boolean = false,
    secret: Boolean = false,
    keyboardType: KeyboardType = KeyboardType.Text,
    capitalization: KeyboardCapitalization = KeyboardCapitalization.None,
    imeAction: ImeAction = ImeAction.Done,
    onSubmit: (() -> Unit)? = null,
    leadingIcon: ImageVector? = null,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = modifier
            .fillMaxWidth()
            .semantics { contentDescription = label },
        textStyle = TextStyle(fontSize = if (mono) 15.sp else 16.sp, fontFamily = if (mono) PlexMonoFamily else null),
        placeholder = placeholder?.let { { Text(it, fontSize = if (mono) 15.sp else 16.sp, fontFamily = if (mono) PlexMonoFamily else null, maxLines = 1) } },
        leadingIcon = leadingIcon?.let { { Icon(it, contentDescription = null, modifier = Modifier.size(20.dp)) } },
        visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            capitalization = capitalization,
            autoCorrectEnabled = false,
            keyboardType = if (secret) KeyboardType.Password else keyboardType,
            imeAction = imeAction,
        ),
        keyboardActions = if (onSubmit != null) KeyboardActions(onDone = { onSubmit() }, onGo = { onSubmit() }) else KeyboardActions.Default,
        singleLine = true,
        shape = FieldShape,
        colors = wizardFieldColors(),
    )
}

@Composable
private fun wizardFieldColors(): TextFieldColors = OutlinedTextFieldDefaults.colors(
    focusedTextColor = Color.White,
    unfocusedTextColor = Color.White,
    disabledTextColor = OnboardingPalette.secondary,
    focusedContainerColor = Color.White.copy(alpha = 0.04f),
    unfocusedContainerColor = Color.White.copy(alpha = 0.04f),
    disabledContainerColor = Color.Transparent,
    cursorColor = Brand.goldLight,
    selectionColors = TextSelectionColors(handleColor = Brand.gold, backgroundColor = Brand.gold.copy(alpha = 0.35f)),
    focusedBorderColor = Brand.gold,
    unfocusedBorderColor = Color.White.copy(alpha = 0.14f),
    disabledBorderColor = Color.White.copy(alpha = 0.06f),
    focusedLeadingIconColor = Brand.goldLight,
    unfocusedLeadingIconColor = OnboardingPalette.tertiary,
    focusedPlaceholderColor = OnboardingPalette.tertiary,
    unfocusedPlaceholderColor = OnboardingPalette.tertiary,
)

/** Et valg i en meny, med en valgfri forklaring under. */
internal data class WizardOption(val value: String, val label: String, val hint: String? = null)

/** Rad med valgfelt under teksten: trykk åpner en ekspressiv meny med hake ved det valgte. */
@Composable
private fun WizardPickerRow(
    title: String,
    help: String?,
    options: List<WizardOption>,
    selected: String,
    onSelect: (String) -> Unit,
    enabled: Boolean = true,
) {
    var open by remember { mutableStateOf(false) }
    val current = options.firstOrNull { it.value == selected }?.label ?: selected
    WizardRow(title = title, help = help, enabled = enabled, below = {
        Box {
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 54.dp)
                    .clip(FieldShape)
                    .background(Color.White.copy(alpha = 0.04f))
                    .border(if (open) 2.dp else 1.dp, if (open) Brand.gold else Color.White.copy(alpha = 0.14f), FieldShape)
                    .clickable(enabled = enabled, role = Role.Button) { open = true }
                    .semantics { contentDescription = "$title: $current" }
                    .padding(start = 16.dp, end = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    current,
                    color = if (enabled) Color.White else OnboardingPalette.tertiary,
                    fontSize = 16.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Icon(Icons.Rounded.UnfoldMore, contentDescription = null, tint = OnboardingPalette.secondary, modifier = Modifier.size(20.dp))
            }
            SkjoldMenu(expanded = open, onDismiss = { open = false }) {
                options.forEach { option ->
                    val checked = option.value == selected
                    DropdownMenuItem(
                        text = {
                            Column {
                                Text(
                                    option.label,
                                    style = MaterialTheme.typography.bodyLarge,
                                    fontWeight = if (checked) FontWeight.SemiBold else null,
                                )
                                option.hint?.let {
                                    Text(it, style = MaterialTheme.typography.bodySmall, color = Skj.colors.secondaryLabel)
                                }
                            }
                        },
                        onClick = {
                            open = false
                            if (!checked) onSelect(option.value)
                        },
                        modifier = Modifier
                            .padding(horizontal = 6.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (checked) Skj.colors.accent.copy(alpha = 0.16f) else Color.Transparent),
                        trailingIcon = if (checked) {
                            { Icon(Icons.Rounded.Check, contentDescription = null, tint = Skj.colors.accent) }
                        } else null,
                        colors = MenuDefaults.itemColors(textColor = Skj.colors.label),
                    )
                }
            }
        }
    })
}

/** Valgfri del som åpnes med en pil (som `Disclosure` på web). */
@Composable
private fun WizardDisclosure(title: String, description: String, content: @Composable ColumnScope.() -> Unit) {
    var open by rememberSaveable(title) { mutableStateOf(false) }
    val rotation by animateFloatAsState(if (open) 180f else 0f, label = "disclosure")
    Column(
        Modifier
            .fillMaxWidth()
            .clip(GroupShape)
            .background(Color(0xFF1A1A1E).copy(alpha = 0.6f)),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button) { open = !open }
                .padding(horizontal = 18.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(description, color = OnboardingPalette.secondary, fontSize = 13.sp)
            }
            Icon(
                Icons.Rounded.KeyboardArrowDown,
                contentDescription = null,
                tint = OnboardingPalette.secondary,
                modifier = Modifier.size(22.dp).rotate(rotation),
            )
        }
        AnimatedVisibility(
            visible = open,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(),
        ) {
            Column(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp), content = content)
        }
    }
}

/** Liten tonal knapp («Bla gjennom», «Sett opp», «Koble til en enhet»). */
@Composable
private fun WizardLinkButton(text: String, onClick: () -> Unit, icon: ImageVector? = null) {
    FilledTonalButton(
        onClick = onClick,
        colors = ButtonDefaults.filledTonalButtonColors(containerColor = Color.White.copy(alpha = 0.08f), contentColor = Color.White),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
        modifier = Modifier.heightIn(min = 40.dp),
    ) {
        icon?.let {
            Icon(it, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

/** Adresse i monospace på en lys flate. */
@Composable
private fun WizardAddress(text: String) {
    Text(
        text,
        color = Color.White,
        fontFamily = PlexMonoFamily,
        fontSize = 13.sp,
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .padding(horizontal = 10.dp, vertical = 6.dp),
    )
}

@Composable
private fun WizardPill(text: String) {
    Text(
        text,
        color = Brand.goldLight,
        fontSize = 12.sp,
        fontWeight = FontWeight.Medium,
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(Brand.gold.copy(alpha = 0.14f))
            .padding(horizontal = 10.dp, vertical = 3.dp),
    )
}

@Composable
private fun WizardLabel(text: String) {
    Text(text, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
}
