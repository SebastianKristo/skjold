package no.skjold.app.screens.auth

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import no.skjold.core.Skjold
import no.skjold.core.api.AdminLibrary
import no.skjold.core.api.EncoderCapabilities
import no.skjold.core.api.FsListing
import no.skjold.core.api.LocalAddressInfo
import no.skjold.core.api.NewLibraryRequest
import no.skjold.core.api.SetupEndpoints
import no.skjold.core.api.userMessage

/** Stegene i oppsettveiviseren, i samme rekkefølge og med samme navn som på web (ServerSetupWizard.tsx). */
enum class WizardStep(val label: String) {
    KONTO("Konto"),
    SERVER("Server"),
    AVSPILLING("Avspilling"),
    BIBLIOTEKER("Biblioteker"),
    METADATA("Metadata og undertekster"),
    TILGANG("Tilgang og apper"),
    FUNKSJONER("Funksjoner"),
    FERDIG("Ferdig"),
}

/** Navnene på grafikkbrikkene (`hwAccel`). */
internal val HwLabels = mapOf(
    "vaapi" to "VA-API",
    "qsv" to "Intel Quick Sync",
    "nvenc" to "NVIDIA NVENC",
    "videotoolbox" to "VideoToolbox",
)

/** Kort forklaring under en brikke som ikke er funnet (som `HW_HINT` på web). */
internal val HwHints = mapOf(
    "vaapi" to "Intel/AMD på Linux",
    "qsv" to "Intel",
    "nvenc" to "NVIDIA",
    "videotoolbox" to "macOS",
)

/** Grafikkbrikkene i fast rekkefølge (som `HW_KINDS` på web). */
internal val HwKinds = listOf("vaapi", "qsv", "nvenc", "videotoolbox")

/** Språkene som får egne knapper; resten ligger i «Annet språk …» (som `QUICK_LANGS` på web). */
internal val QuickLanguages = listOf("nb-NO", "nn-NO", "sv-SE", "da-DK", "en-US")

/** Hvem gjør om videoen: grafikkbrikken, bare prosessoren eller ingen (videotranskoding av). */
enum class PlaybackMode { GPU, CPU, OFF }

/** Metadataspråkene, som `LANGS` på web (settings/langs.ts). */
internal val MetadataLanguages = listOf(
    "nb-NO" to "Norsk bokmål", "nn-NO" to "Norsk nynorsk", "sv-SE" to "Svensk", "da-DK" to "Dansk", "fi-FI" to "Finsk",
    "en-US" to "Engelsk (USA)", "en-GB" to "Engelsk (Storbritannia)", "de-DE" to "Tysk", "fr-FR" to "Fransk",
    "es-ES" to "Spansk", "it-IT" to "Italiensk", "nl-NL" to "Nederlandsk", "pl-PL" to "Polsk", "ja-JP" to "Japansk",
)

/** Intro, rulletekst og forhåndsbilder er på med mindre de står til `never` (som `markersOn` på web). */
internal fun markersOn(mode: String) = mode != "never"

/**
 * Tilstanden i oppsettveiviseren: innstillingene fra serveren ([base]) og det som er endret på steget ([draft]).
 * «Fortsett» sender bare feltene som er ulike [base] (hemmelige felt bare når de er endret), «Hopp over» glemmer dem.
 * Lever så lenge skjermen er i historikken, så ingenting forsvinner når skjermen snus.
 */
class SetupWizardModel : ViewModel() {
    private val api get() = SetupEndpoints.of(Skjold.graph.apiClient)

    var base by mutableStateOf<JsonObject?>(null)
        private set
    var draft by mutableStateOf<Map<String, JsonElement>>(emptyMap())
        private set
    var loadError by mutableStateOf<String?>(null)
        private set
    var step by mutableStateOf(WizardStep.SERVER)
        private set
    var visited by mutableStateOf(setOf(WizardStep.KONTO))
        private set
    var saving by mutableStateOf(false)
        private set
    var saveError by mutableStateOf<String?>(null)
        private set
    var libraries by mutableStateOf<List<AdminLibrary>>(emptyList())
        private set
    var capabilities by mutableStateOf<EncoderCapabilities?>(null)
        private set
    var localAddress by mutableStateOf<LocalAddressInfo?>(null)
        private set

    /** Kort beskjed nederst (f.eks. «Biblioteket er lagt til»). Skjermen viser den og tømmer den. */
    var notice by mutableStateOf<String?>(null)

    val index: Int get() = step.ordinal

    init {
        load()
    }

    fun load() {
        loadError = null
        viewModelScope.launch {
            try {
                base = api.settings()
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                loadError = e.userMessage()
            }
        }
        viewModelScope.launch { runCatching { api.adminLibraries() }.onSuccess { libraries = it.libraries } }
        viewModelScope.launch { runCatching { api.adminSystem() }.onSuccess { capabilities = it.capabilities } }
        viewModelScope.launch { runCatching { api.localAddress() }.onSuccess { localAddress = it } }
    }

    // ---- verdiene (utkastet over det serveren har)

    private fun value(key: String): JsonElement? = draft[key] ?: base?.get(key)

    fun string(key: String, default: String = ""): String = (value(key) as? JsonPrimitive)?.contentOrNull ?: default

    fun bool(key: String, default: Boolean = false): Boolean = (value(key) as? JsonPrimitive)?.booleanOrNull ?: default

    fun set(key: String, value: String) {
        draft = draft + (key to JsonPrimitive(value))
    }

    fun set(key: String, value: Boolean) {
        draft = draft + (key to JsonPrimitive(value))
    }

    /** Hopp over intro og rulletekst: begge av eller på samtidig. */
    fun setMarkers(on: Boolean) {
        val mode = JsonPrimitive(if (on) "scheduledAndAdded" else "never")
        draft = draft + ("introMarkersMode" to mode) + ("creditsMarkersMode" to mode)
    }

    // ---- avspilling

    /** Grafikkbrikkene ffmpeg fant (tom til serveren har sjekket). */
    val foundHw: List<String>
        get() {
            val caps = capabilities?.takeIf { it.ready } ?: return emptyList()
            return HwKinds.filter {
                when (it) {
                    "vaapi" -> caps.encoders.vaapi
                    "qsv" -> caps.encoders.qsv
                    "nvenc" -> caps.encoders.nvenc
                    else -> caps.encoders.videotoolbox
                }
            }
        }

    val playbackMode: PlaybackMode
        get() = when {
            bool("disableVideoTranscoding") -> PlaybackMode.OFF
            string("hwAccel", "none") != "none" -> PlaybackMode.GPU
            else -> PlaybackMode.CPU
        }

    /**
     * Valgkortene på avspillingssteget, med samme logikk som på web: «Ikke gjør om video» slår av videotranskoding,
     * «Bare prosessoren» setter `hwAccel` til `none`, og «Grafikkbrikken» velger den første brikken som er funnet
     * hvis det ikke var valgt en fra før.
     */
    fun pickPlaybackMode(mode: PlaybackMode) {
        var next = draft + ("disableVideoTranscoding" to JsonPrimitive(mode == PlaybackMode.OFF))
        if (mode == PlaybackMode.CPU) next = next + ("hwAccel" to JsonPrimitive("none"))
        if (mode == PlaybackMode.GPU && string("hwAccel", "none") == "none") {
            next = next + ("hwAccel" to JsonPrimitive(foundHw.firstOrNull() ?: "vaapi"))
        }
        draft = next
    }

    // ---- stegene

    /** Om et steg kan åpnes fra viften eller serverkortet: et steg du har vært på, eller det du står på (ikke Konto). */
    fun canOpen(to: WizardStep): Boolean = to != WizardStep.KONTO && (to in visited || to == step)

    /** Til et steg i viften eller serverkortet. */
    fun jump(to: WizardStep) {
        if (!canOpen(to) || to == step) return
        saveError = null
        step = to
    }

    private fun next() {
        visited = visited + step
        saveError = null
        step = WizardStep.entries[minOf(index + 1, WizardStep.entries.lastIndex)]
    }

    /** Ett steg tilbake (ikke til Konto). False når det ikke går lenger tilbake. */
    fun back(): Boolean {
        if (index <= 1) return false
        saveError = null
        step = WizardStep.entries[index - 1]
        return true
    }

    /** «Fortsett»: lagrer det som er endret på steget og går videre. */
    fun saveAndNext() {
        val current = base
        if (current == null) {
            next()
            return
        }
        val patch = draft.filter { (key, value) -> current[key] != value }
        if (patch.isEmpty()) {
            draft = emptyMap()
            next()
            return
        }
        if (saving) return
        saving = true
        saveError = null
        viewModelScope.launch {
            try {
                val saved = api.patchSettings(JsonObject(patch))
                base = JsonObject(current + patch + saved)
                draft = emptyMap()
                next()
            } catch (e: Throwable) {
                if (e is CancellationException) throw e
                saveError = e.userMessage()
            } finally {
                saving = false
            }
        }
    }

    /** «Hopp over»: videre uten å lagre. */
    fun skip() {
        draft = emptyMap()
        next()
    }

    // ---- biblioteker og mapper

    /** Lager biblioteket. Kaster feilen videre, så skjemaet kan vise den. */
    suspend fun addLibrary(name: String, type: String, paths: List<String>) {
        val created = api.createLibrary(NewLibraryRequest(name, type, paths))
        val id = (created["id"] as? JsonPrimitive)?.contentOrNull.orEmpty()
        val savedName = (created["name"] as? JsonPrimitive)?.contentOrNull ?: name
        libraries = libraries + AdminLibrary(id = id, name = savedName, type = type, paths = paths)
        notice = "Biblioteket er lagt til – skanningen har startet"
    }

    suspend fun folders(path: String?): FsListing = api.folders(path?.takeIf { it.isNotBlank() })

    // ---- serverkortet

    /** Metadataspråket som tekst («Norsk bokmål»), eller koden når den ikke står i listen. */
    fun languageLabel(code: String = string("metadataLanguage")): String =
        MetadataLanguages.firstOrNull { it.first == code }?.second ?: code

    /** Funksjonene som er slått på, kort (linjen «Funksjoner» på serverkortet, som på web). */
    fun enabledFeatures(): List<String> = listOfNotNull(
        "Hopp over intro".takeIf { markersOn(string("introMarkersMode")) || markersOn(string("creditsMarkersMode")) },
        "Forhåndsbilder".takeIf { markersOn(string("trickplayMode")) },
        "Autoskann".takeIf { bool("libraryAutoScan", true) },
        "Samlinger".takeIf { bool("autoCollections") },
        "Sikkerhetskopi".takeIf { bool("backupEnabled", true) },
    )
}
