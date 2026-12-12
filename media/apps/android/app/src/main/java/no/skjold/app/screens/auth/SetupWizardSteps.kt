package no.skjold.app.screens.auth

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.TextSelectionColors
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Autorenew
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ClosedCaption
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Devices
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.Memory
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.MusicNote
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.SkipNext
import androidx.compose.material.icons.rounded.Tv
import androidx.compose.material.icons.rounded.ViewModule
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextFieldColors
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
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
import no.skjold.app.screens.settings.SkjoldMenuItem
import no.skjold.app.screens.settings.SkjoldSwitch
import no.skjold.app.ui.theme.Brand
import no.skjold.app.ui.theme.PlexMonoFamily
import no.skjold.app.ui.theme.Skj
import no.skjold.core.Skjold
import no.skjold.core.api.AdminLibrary
import no.skjold.core.api.FsListing
import no.skjold.core.api.userMessage

// Innholdet i hvert steg i oppsettveiviseren (SetupWizard.kt), med samme titler, tekster og valglogikk som på web
// (ServerSetupWizard.tsx, setupwizard.css). Ett tema per steg: store feltkort med ikon foran etiketten, store valgkort,
// brikker, en hylle med bibliotekene og funksjonskort med bryter. Kontrollene er Material 3 Expressive i Skjold-fargene
// (FilterChip, tilkoblede ToggleButton-er, brytere, ekspressive menyer og konturfelt).

private val CardShape = RoundedCornerShape(20.dp)
private val CardFill = Color(0xFF16161A).copy(alpha = 0.72f)
private val CardStroke = Color.White.copy(alpha = 0.09f)
private val GroupShape = RoundedCornerShape(20.dp)
private val GroupFill = Color(0xFF18181C).copy(alpha = 0.78f)
private val GroupStroke = Color.White.copy(alpha = 0.08f)
private val FieldShape = RoundedCornerShape(14.dp)
private val OkGreen = Color(0xFF4ADE80)
private val Ink = Color(0xFF111111)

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
    WizardHead(WizardStep.SERVER, "Gi serveren et navn", "Det folk ser når de logger inn, og adressen appene bruker for å nå deg.", wide)
    FieldCard(Icons.Rounded.Dns, "Servernavn", "Vises på innloggingen og i appene.") {
        WizardTextField(
            value = model.string("serverName"),
            onChange = { model.set("serverName", it) },
            label = "Servernavn",
            placeholder = "Skjold",
            capitalization = KeyboardCapitalization.Sentences,
        )
    }
    FieldCard(
        Icons.Rounded.Public,
        "Offentlig adresse",
        "Adressen folk åpner i nettleseren utenfra. Brukes også i lenker og varsler. Tomt = bare hjemme eller via Skjold Cloud.",
    ) {
        WizardTextField(
            value = model.string("remoteUrl"),
            onChange = { model.set("remoteUrl", it) },
            label = "Offentlig adresse",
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
        WizardStep.AVSPILLING,
        "Hvem gjør om videoen?",
        "Når en enhet ikke kan spille en fil som den er, gjør Skjold den om underveis. En grafikkbrikke gjør det billig, uten tar prosessoren jobben.",
        wide,
    )
    val mode = model.playbackMode
    val found = model.foundHw
    val caps = model.capabilities
    AdaptiveCards(count = 3, minCell = 180.dp, maxColumns = 3, semanticsLabel = "Videotranskoding") { i, columns, cellModifier ->
        val stacked = columns == 1
        when (i) {
            0 -> ChoiceCard(
                on = mode == PlaybackMode.GPU,
                icon = Icons.Rounded.FlashOn,
                title = "Grafikkbrikken",
                text = "Raskest og sparer strøm. Anbefalt når serveren har en.",
                badge = if (found.isNotEmpty()) "Fant ${found.joinToString(", ") { HwLabels[it] ?: it }}" else null,
                stacked = stacked,
                onClick = { model.pickPlaybackMode(PlaybackMode.GPU) },
                modifier = cellModifier,
            )
            1 -> ChoiceCard(
                on = mode == PlaybackMode.CPU,
                icon = Icons.Rounded.Memory,
                title = "Bare prosessoren",
                text = "Virker overalt, men bruker mer kraft på 4K.",
                stacked = stacked,
                onClick = { model.pickPlaybackMode(PlaybackMode.CPU) },
                modifier = cellModifier,
            )
            else -> ChoiceCard(
                on = mode == PlaybackMode.OFF,
                icon = Icons.Rounded.Block,
                title = "Ikke gjør om video",
                text = "Filene spilles som de er. Lyd og pakking gjøres fortsatt om.",
                stacked = stacked,
                onClick = { model.pickPlaybackMode(PlaybackMode.OFF) },
                modifier = cellModifier,
            )
        }
    }
    AnimatedVisibility(
        visible = mode == PlaybackMode.GPU,
        enter = fadeIn() + expandVertically(),
        exit = fadeOut() + shrinkVertically(),
    ) {
        SubSection("Hvilken brikke?") {
            val selected = model.string("hwAccel", "none")
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                HwKinds.forEach { kind ->
                    WizardChip(
                        label = HwLabels[kind] ?: kind,
                        sub = if (kind in found) "funnet" else HwHints[kind],
                        selected = selected == kind,
                        onClick = { model.set("hwAccel", kind) },
                    )
                }
            }
            if (caps != null && caps.ready && found.isEmpty()) {
                Row(verticalAlignment = Alignment.Top) {
                    Icon(
                        Icons.Rounded.Warning,
                        contentDescription = null,
                        tint = Brand.goldLight,
                        modifier = Modifier.padding(top = 1.dp).size(16.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "Fant ingen grafikkbrikke ffmpeg kan bruke. Velg «Bare prosessoren» hvis du er usikker.",
                        color = Brand.goldLight,
                        fontSize = 13.5.sp,
                        lineHeight = 18.sp,
                    )
                }
            }
        }
    }
    AnimatedVisibility(
        visible = mode != PlaybackMode.OFF,
        enter = fadeIn() + expandVertically(),
        exit = fadeOut() + shrinkVertically(),
    ) {
        SubSection("Kvalitet") {
            WizardSegmented(
                options = listOf("speed" to "Raskere", "auto" to "Automatisk", "quality" to "Bedre bilde"),
                selected = model.string("transcodeQuality", "auto"),
                onSelect = { model.set("transcodeQuality", it) },
                fill = !wide,
            )
        }
    }
    val off = model.bool("disableVideoTranscoding")
    FeatureCard(
        icon = Icons.Rounded.Visibility,
        title = "HDR-tonemapping",
        text = "Gjør HDR-video om til vanlig bilde for skjermer som ikke kan vise HDR, så fargene ikke blir bleke.",
        checked = model.bool("hdrToneMapping", true),
        enabled = !off,
        onChange = { model.set("hdrToneMapping", it) },
    )
}

@Composable
private fun LibrariesStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead(
        WizardStep.BIBLIOTEKER,
        "Legg til mediene dine",
        "Pek Skjold på mappene der filene ligger. Hvert bibliotek har én type innhold og skannes av seg selv.",
        wide,
    )
    val libraries = model.libraries
    if (libraries.isNotEmpty()) {
        AdaptiveCards(count = libraries.size, minCell = 150.dp, maxColumns = 4, gap = 10.dp, equalHeight = false) { i, _, cellModifier ->
            LibrarySpine(libraries[i], cellModifier)
        }
    }
    NewLibraryCard(model, wide)
}

@Composable
private fun MetadataStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead(
        WizardStep.METADATA,
        "Hvilket språk vil du ha?",
        "Skjold henter omslag, beskrivelser og rollelister av seg selv. Mangler en fil undertekster på språket du vil ha, kan Skjold hente dem.",
        wide,
    )
    val language = model.string("metadataLanguage")
    SubSection("Titler og beskrivelser") {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            QuickLanguages.forEach { code ->
                WizardChip(
                    label = model.languageLabel(code),
                    selected = language == code,
                    onClick = { model.set("metadataLanguage", code) },
                )
            }
            OtherLanguageChip(model, language)
        }
    }
    FieldCard(Icons.Rounded.ClosedCaption, "Undertekstspråk", "Språkkoder i rekkefølge, f.eks. nor,eng.") {
        WizardTextField(
            value = model.string("subtitleLanguages"),
            onChange = { model.set("subtitleLanguages", it) },
            label = "Undertekstspråk",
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

/** «Annet språk …»: en brikke som åpner en ekspressiv meny med resten av språkene. Valgt når språket står der. */
@Composable
private fun OtherLanguageChip(model: SetupWizardModel, language: String) {
    var open by remember { mutableStateOf(false) }
    val other = language.isNotBlank() && language !in QuickLanguages
    val options = MetadataLanguages.filter { it.first !in QuickLanguages }.let { list ->
        // Et språk serveren har som ikke står i listen, vises likevel
        if (other && list.none { it.first == language }) list + (language to language) else list
    }
    Box {
        WizardChip(
            label = if (other) model.languageLabel(language) else "Annet språk …",
            selected = other,
            onClick = { open = true },
            trailing = Icons.Rounded.KeyboardArrowDown,
        )
        SkjoldMenu(expanded = open, onDismiss = { open = false }) {
            options.forEach { (code, label) ->
                SkjoldMenuItem(
                    text = label,
                    checked = code == language,
                    onClick = {
                        open = false
                        if (code != language) model.set("metadataLanguage", code)
                    },
                )
            }
        }
    }
}

@Composable
private fun AccessStep(model: SetupWizardModel, navigator: Navigator, wide: Boolean) {
    val serverUrl = Skjold.graph.session.current.serverUrl
    WizardHead(
        WizardStep.TILGANG,
        "Slik når appene deg",
        "Skjold Media finnes for iPhone, iPad, Mac, Apple TV og Android. Hjemme finner appene serveren selv. Utenfra går de via Skjold Cloud eller den offentlige adressen.",
        wide,
    )
    val local = model.localAddress
    val lan = local?.url ?: local?.urls?.firstOrNull()
    val remoteUrl = model.string("remoteUrl")
    val cloudPaired = model.string("cloudPairedAt").isNotBlank()
    AdaptiveCards(count = 3, minCell = 190.dp, maxColumns = 3) { i, _, cellModifier ->
        when (i) {
            0 -> RouteCard(Icons.Rounded.Home, "Hjemme", "Den lokale adressen. Brukes også til casting.", cellModifier) {
                WizardAddress(lan ?: "Finner adressen …")
            }
            1 -> RouteCard(
                Icons.Rounded.Public,
                "Utenfra",
                when {
                    remoteUrl.isNotBlank() -> "Den offentlige adressen du valgte."
                    cloudPaired -> "Koblet til Skjold Cloud."
                    else -> "Ikke satt opp ennå. Skjold Cloud gir tilgang uten å åpne porter."
                },
                cellModifier,
            ) {
                AccessRemote(remoteUrl, cloudPaired, serverUrl)
            }
            else -> RouteCard(
                Icons.Rounded.Tv,
                "TV eller ny enhet",
                "Vis koden fra appen her, så slipper du å skrive passord på fjernkontrollen.",
                cellModifier,
            ) {
                WizardLinkButton("Koble til en enhet", icon = Icons.Rounded.Devices, onClick = { navigator.linkDevice() })
            }
        }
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
        serverUrl != null -> WizardLinkButton("Sett opp", icon = Icons.AutoMirrored.Rounded.OpenInNew, onClick = {
            val url = "${serverUrl.trimEnd('/')}/settings/server/fjerntilgang"
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
        })
    }
}

/** Én funksjon på «Slå på det du vil ha». */
private class Feature(
    val icon: ImageVector,
    val title: String,
    val text: String,
    val checked: Boolean,
    val onChange: (Boolean) -> Unit,
)

@Composable
private fun FeaturesStep(model: SetupWizardModel, wide: Boolean) {
    WizardHead(WizardStep.FUNKSJONER, "Slå på det du vil ha", "Alt kan endres senere i Innstillinger.", wide)
    val features = listOf(
        Feature(
            Icons.Rounded.SkipNext,
            "Hopp over intro og rulletekst",
            "Skjold finner introer og rulletekster. Bruker prosessoren når nye episoder kommer.",
            markersOn(model.string("introMarkersMode")) || markersOn(model.string("creditsMarkersMode")),
        ) { model.setMarkers(it) },
        Feature(
            Icons.Rounded.ViewModule,
            "Forhåndsbilder i tidslinjen",
            "Små bilder når du spoler. Lages om natten og når nye filer kommer.",
            markersOn(model.string("trickplayMode")),
        ) { model.set("trickplayMode", if (it) "scheduledAndAdded" else "never") },
        Feature(
            Icons.Rounded.Autorenew,
            "Skann automatisk",
            "Nye filer dukker opp av seg selv når de legges i mappene.",
            model.bool("libraryAutoScan", true),
        ) { model.set("libraryAutoScan", it) },
        Feature(
            Icons.Rounded.Layers,
            "Lag samlinger",
            "Filmserier samles, f.eks. alle filmene i en trilogi.",
            model.bool("autoCollections"),
        ) { model.set("autoCollections", it) },
        Feature(
            Icons.Rounded.MusicNote,
            "Temamusikk",
            "Spiller seriens kjenningsmelodi lavt på detaljsiden.",
            model.bool("themeMusicEnabled", true),
        ) { model.set("themeMusicEnabled", it) },
        Feature(
            Icons.Rounded.Shield,
            "Sikkerhetskopi av databasen",
            "Hver natt i vedlikeholdsvinduet. Filmene og seriene kopieres ikke.",
            model.bool("backupEnabled", true),
        ) { model.set("backupEnabled", it) },
        Feature(
            Icons.Rounded.Delete,
            "Tillat sletting av media",
            "Administratorer kan slette filer fra disken i appene og på web.",
            model.bool("allowMediaDeletion"),
        ) { model.set("allowMediaDeletion", it) },
    )
    // To kolonner på nettbrett, én på telefon
    AdaptiveCards(count = features.size, minCell = 260.dp, maxColumns = 2) { i, _, cellModifier ->
        val f = features[i]
        FeatureCard(f.icon, f.title, f.text, f.checked, onChange = f.onChange, modifier = cellModifier)
    }
}

@Composable
private fun DoneStep(model: SetupWizardModel, username: String?, wide: Boolean) {
    WizardHead(
        WizardStep.FERDIG,
        "Alt er klart",
        if (model.libraries.isNotEmpty()) {
            "Skjold skanner bibliotekene nå. Filmer og serier dukker opp på Hjem etter hvert."
        } else {
            "Du kan legge til biblioteker når du vil, under Innstillinger › Biblioteker."
        },
        wide,
    )
    Box(Modifier.widthIn(max = 520.dp)) {
        ServerCard(model, username, done = true)
    }
}

// ---------------------------------------------------------------- biblioteker

private const val TYPE_MOVIES = "movies"
private const val TYPE_SHOWS = "shows"

/** Et bibliotek i hylla: kort med gradient (rødlig for filmer, blålig for serier), ikon, navn og mappene. */
@Composable
private fun LibrarySpine(lib: AdminLibrary, modifier: Modifier = Modifier) {
    val shows = lib.type == TYPE_SHOWS
    val tint = if (shows) Color(0xFF7A8CFF).copy(alpha = 0.22f) else Color(0xFFE0705A).copy(alpha = 0.24f)
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier
            .heightIn(min = 120.dp)
            .clip(shape)
            .background(
                Brush.linearGradient(
                    0f to tint,
                    0.7f to Color(0xFF18181C).copy(alpha = 0.8f),
                    start = Offset.Zero,
                    end = Offset.Infinite,
                ),
            )
            .border(1.dp, CardStroke, shape)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(
            if (shows) Icons.Rounded.Tv else Icons.Rounded.Movie,
            contentDescription = if (shows) "Serier" else "Filmer",
            tint = Color.White.copy(alpha = 0.85f),
            modifier = Modifier.size(20.dp),
        )
        Spacer(Modifier.weight(1f))
        Text(lib.name, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            lib.paths.joinToString(" · "),
            color = OnboardingPalette.secondary,
            fontFamily = PlexMonoFamily,
            fontSize = 11.5.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * Skjemaet for et nytt bibliotek (stiplet kant): «Første bibliotek» eller «Ett til?», typen med to knapper (den valgte
 * er hvit), navn og mapper (med «Bla gjennom»), så «Legg til bibliotek».
 */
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

    val dash = Color.White.copy(alpha = 0.18f)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(GroupShape)
            .background(Color(0xFF141418).copy(alpha = 0.6f))
            .drawBehind {
                val w = 1.dp.toPx()
                drawRoundRect(
                    color = dash,
                    topLeft = Offset(w / 2f, w / 2f),
                    size = Size(size.width - w, size.height - w),
                    cornerRadius = CornerRadius(20.dp.toPx()),
                    style = Stroke(width = w, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 5.dp.toPx()))),
                )
            }
            .padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 22.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            if (model.libraries.isEmpty()) "Første bibliotek" else "Ett til?",
            color = Color.White,
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold,
        )
        MonoLabel("Type", Modifier.padding(top = 6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            LibraryTypeButton("Filmer", Icons.Rounded.Movie, type == TYPE_MOVIES, Modifier.weight(1f)) { type = TYPE_MOVIES }
            LibraryTypeButton("Serier", Icons.Rounded.Tv, type == TYPE_SHOWS, Modifier.weight(1f)) { type = TYPE_SHOWS }
        }
        MonoLabel("Navn", Modifier.padding(top = 6.dp))
        WizardTextField(
            value = name,
            onChange = { name = it },
            placeholder = fallbackName,
            label = "Navn",
            capitalization = KeyboardCapitalization.Sentences,
        )
        MonoLabel("Mapper", Modifier.padding(top = 6.dp))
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

/** Filmer eller Serier: stor knapp med ikon; den valgte er hvit (som på web). */
@Composable
private fun LibraryTypeButton(label: String, icon: ImageVector, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier
            .height(64.dp)
            .clip(shape)
            .background(if (selected) Color.White else Color.White.copy(alpha = 0.04f))
            .border(1.dp, if (selected) Color.White else Color.White.copy(alpha = 0.07f), shape)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val color = if (selected) Ink else OnboardingPalette.secondary
        Icon(icon, contentDescription = null, tint = color, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(10.dp))
        Text(label, color = color, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    }
}

// ---------------------------------------------------------------- kort og valg

/**
 * Kort i et rutenett som tilpasser seg bredden: så mange kolonner som får plass med minst [minCell] per kort, høyst
 * [maxColumns]. Kortene i en rad blir like høye ([equalHeight]). [cell] får nummeret, antall kolonner og modifieren
 * kortet skal bruke.
 */
@Composable
private fun AdaptiveCards(
    count: Int,
    minCell: Dp,
    maxColumns: Int,
    gap: Dp = 12.dp,
    equalHeight: Boolean = true,
    semanticsLabel: String? = null,
    cell: @Composable (index: Int, columns: Int, modifier: Modifier) -> Unit,
) {
    BoxWithConstraints(
        Modifier
            .fillMaxWidth()
            .then(if (semanticsLabel != null) Modifier.semantics { contentDescription = semanticsLabel } else Modifier),
    ) {
        val fit = ((maxWidth + gap) / (minCell + gap)).toInt()
        val columns = fit.coerceIn(1, maxColumns.coerceAtLeast(1))
        val sameHeight = equalHeight && columns > 1
        Column(verticalArrangement = Arrangement.spacedBy(gap)) {
            (0 until count).chunked(columns).forEach { row ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .then(if (sameHeight) Modifier.height(IntrinsicSize.Min) else Modifier),
                    horizontalArrangement = Arrangement.spacedBy(gap),
                ) {
                    row.forEach { i ->
                        cell(i, columns, Modifier.weight(1f).then(if (sameHeight) Modifier.fillMaxHeight() else Modifier))
                    }
                    // Tomme plasser i siste rad, så kortene beholder bredden
                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

/** Ikonet i en avrundet rute foran eller over et kort. [active] = gull, ellers grått. */
@Composable
private fun CardIcon(icon: ImageVector, active: Boolean = true) {
    Box(
        Modifier
            .size(38.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (active) Brand.goldLight.copy(alpha = 0.10f) else Color.White.copy(alpha = 0.06f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = if (active) Brand.goldLight else OnboardingPalette.secondary, modifier = Modifier.size(20.dp))
    }
}

/**
 * Stort valgkort (radioknapp): ikon, tittel, tekst og en valgfri grønn pille («Fant …»). Det valgte har gullkant,
 * gylden glød og en prikk øverst til høyre. [stacked] = én kolonne: ikonet står foran teksten.
 */
@Composable
private fun ChoiceCard(
    on: Boolean,
    icon: ImageVector,
    title: String,
    text: String,
    stacked: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    badge: String? = null,
) {
    val fill = if (on) {
        Brush.linearGradient(
            0f to Brand.goldLight.copy(alpha = 0.16f),
            0.6f to CardFill,
            start = Offset.Zero,
            end = Offset.Infinite,
        )
    } else {
        SolidColor(CardFill)
    }
    Box(
        modifier
            .clip(CardShape)
            .background(fill)
            .border(1.dp, if (on) Brand.goldLight else CardStroke, CardShape)
            .selectable(selected = on, role = Role.RadioButton, onClick = onClick),
    ) {
        val texts: @Composable () -> Unit = {
            Text(title, color = Color.White, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)
            Text(text, color = OnboardingPalette.secondary, fontSize = 13.5.sp, lineHeight = 19.sp)
            badge?.let { FoundBadge(it, Modifier.padding(top = 4.dp)) }
        }
        if (stacked) {
            Row(Modifier.padding(start = 18.dp, end = 40.dp, top = 18.dp, bottom = 18.dp)) {
                CardIcon(icon)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) { texts() }
            }
        } else {
            Column(
                Modifier.padding(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                CardIcon(icon)
                Spacer(Modifier.height(4.dp))
                texts()
            }
        }
        if (on) {
            Box(
                Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 16.dp, end = 16.dp)
                    .size(18.dp)
                    .clip(CircleShape)
                    .background(Brand.goldLight.copy(alpha = 0.22f)),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(Brand.goldLight),
                )
            }
        }
    }
}

/** Grønn pille med hake: «Fant VA-API». */
@Composable
private fun FoundBadge(text: String, modifier: Modifier = Modifier) {
    Row(
        modifier
            .clip(CircleShape)
            .background(OkGreen.copy(alpha = 0.12f))
            .padding(horizontal = 9.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Check, contentDescription = null, tint = OkGreen, modifier = Modifier.size(12.dp))
        Spacer(Modifier.width(5.dp))
        Text(text, color = OkGreen, fontFamily = PlexMonoFamily, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
    }
}

/** Funksjonskort: ikon, tittel, tekst og Material 3-bryter. Gullkant når den er på; hele kortet kan trykkes. */
@Composable
private fun FeatureCard(
    icon: ImageVector,
    title: String,
    text: String,
    checked: Boolean,
    enabled: Boolean = true,
    onChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val on = checked && enabled
    val fill = if (on) {
        Brush.linearGradient(
            0f to Brand.goldLight.copy(alpha = 0.10f),
            0.55f to CardFill,
            start = Offset.Zero,
            end = Offset.Infinite,
        )
    } else {
        SolidColor(CardFill)
    }
    Row(
        modifier
            .fillMaxWidth()
            .alpha(if (enabled) 1f else 0.5f)
            .clip(CardShape)
            .background(fill)
            .border(1.dp, if (on) Brand.goldLight.copy(alpha = 0.55f) else CardStroke, CardShape)
            .clickable(enabled = enabled, role = Role.Switch) { onChange(!checked) }
            .padding(16.dp),
        verticalAlignment = Alignment.Top,
    ) {
        CardIcon(icon, active = on)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, color = Color.White, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold)
            Text(text, color = OnboardingPalette.secondary, fontSize = 13.sp, lineHeight = 18.sp)
        }
        Spacer(Modifier.width(10.dp))
        SkjoldSwitch(checked, onChange, enabled = enabled)
    }
}

/** «Vei inn» på tilgangssteget: ikon, tittel, tekst og adressen eller en knapp under. */
@Composable
private fun RouteCard(icon: ImageVector, title: String, text: String, modifier: Modifier, bottom: @Composable () -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(CardFill)
            .border(1.dp, CardStroke, CardShape)
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        CardIcon(icon)
        Text(title, color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp))
        Text(text, color = OnboardingPalette.secondary, fontSize = 13.5.sp, lineHeight = 19.sp)
        Spacer(Modifier.height(2.dp))
        bottom()
    }
}

/** Stort feltkort: ikon foran etiketten, feltet og en kort hjelpetekst under. */
@Composable
private fun FieldCard(icon: ImageVector, label: String, help: String?, content: @Composable () -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(CardShape)
            .background(CardFill)
            .border(1.dp, CardStroke, CardShape)
            .padding(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = Brand.goldLight, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(8.dp))
            Text(label, color = Color.White, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
        }
        content()
        help?.let { Text(it, color = OnboardingPalette.tertiary, fontSize = 13.sp, lineHeight = 18.sp) }
    }
}

/** En del av steget med en liten etikett i mono over («HVILKEN BRIKKE?», «KVALITET»). */
@Composable
private fun SubSection(label: String, content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 4.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        MonoLabel(label)
        content()
    }
}

@Composable
private fun MonoLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(),
        color = OnboardingPalette.tertiary,
        fontFamily = PlexMonoFamily,
        fontSize = 12.sp,
        fontWeight = FontWeight.Medium,
        letterSpacing = 0.1.em,
        modifier = modifier,
    )
}

/**
 * Brikke (Material 3 FilterChip) i Skjold-stil: mørk med tynn kant, hvit når den er valgt. [sub] er en liten tekst i
 * mono etter navnet («funnet», «Intel»). [trailing] er et ikon etter teksten (pil for en meny).
 */
@Composable
private fun WizardChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    sub: String? = null,
    trailing: ImageVector? = null,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                if (sub != null) {
                    Spacer(Modifier.width(8.dp))
                    Text(
                        sub,
                        color = if (selected) Color.Black.copy(alpha = 0.55f) else OnboardingPalette.tertiary,
                        fontFamily = PlexMonoFamily,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                    )
                }
                if (trailing != null) {
                    Spacer(Modifier.width(4.dp))
                    Icon(trailing, contentDescription = null, modifier = Modifier.size(18.dp))
                }
            }
        },
        leadingIcon = if (selected) {
            { Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(16.dp)) }
        } else {
            null
        },
        shape = CircleShape,
        colors = FilterChipDefaults.filterChipColors(
            containerColor = Color.White.copy(alpha = 0.05f),
            labelColor = Color.White,
            selectedContainerColor = Color.White,
            selectedLabelColor = Ink,
            selectedLeadingIconColor = Ink,
        ),
        border = BorderStroke(1.dp, if (selected) Color.White else CardStroke),
        modifier = Modifier.height(40.dp),
    )
}

/**
 * Valg i én rad (Raskere / Automatisk / Bedre bilde) som tilkoblede Material 3 Expressive-knapper. [fill] = hele
 * bredden (telefon).
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun WizardSegmented(
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
    fill: Boolean,
) {
    Row(
        Modifier.then(if (fill) Modifier.fillMaxWidth() else Modifier),
        horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
    ) {
        options.forEachIndexed { index, (value, label) ->
            val checked = selected == value
            ToggleButton(
                checked = checked,
                onCheckedChange = { onSelect(value) },
                shapes = when (index) {
                    0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                    options.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                    else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                },
                colors = ToggleButtonDefaults.toggleButtonColors(
                    containerColor = Color.White.copy(alpha = 0.06f),
                    contentColor = OnboardingPalette.secondary,
                    checkedContainerColor = Color.White,
                    checkedContentColor = Ink,
                ),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                modifier = Modifier
                    .then(if (fill) Modifier.weight(1f) else Modifier)
                    .heightIn(min = 44.dp)
                    .semantics {
                        role = Role.RadioButton
                        this.selected = checked
                    },
            ) {
                Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
        }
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
        fontSize = 12.5.sp,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(Color.White.copy(alpha = 0.06f))
            .padding(horizontal = 10.dp, vertical = 6.dp),
    )
}
