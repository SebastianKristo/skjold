import Foundation
import Observation

// Oppsettveiviseren for serveren: samme steg, rekkefølge og tekster som på web (web/src/pages/ServerSetupWizard.tsx).
// Vises rett etter at administratoren er opprettet, og fra «Kjør veiviseren» i innstillingene. «Fortsett» lagrer bare
// det som er endret (PATCH /api/settings) og går videre; «Hopp over» går videre uten å lagre.
// Visningene: ServerSetupWizard.swift (iPhone og iPad) og Mac/MacSetupWizard.swift (Mac). Ikke på Apple TV.

// MARK: - Stegene

enum SetupStep: String, CaseIterable, Identifiable, Hashable, Sendable {
    case konto, server, avspilling, biblioteker, metadata, tilgang, funksjoner, ferdig

    var id: String { rawValue }

    var index: Int { Self.allCases.firstIndex(of: self) ?? 0 }

    var label: String {
        switch self {
        case .konto: "Konto"
        case .server: "Server"
        case .avspilling: "Avspilling"
        case .biblioteker: "Biblioteker"
        case .metadata: "Metadata og undertekster"
        case .tilgang: "Tilgang og apper"
        case .funksjoner: "Funksjoner"
        case .ferdig: "Ferdig"
        }
    }

    /// Overskriften på steget (samme som på web).
    var title: String {
        switch self {
        case .konto: "Konto"
        case .server: "Gi serveren et navn"
        case .avspilling: "Hvem gjør om videoen?"
        case .biblioteker: "Legg til mediene dine"
        case .metadata: "Hvilket språk vil du ha?"
        case .tilgang: "Slik når appene deg"
        case .funksjoner: "Slå på det du vil ha"
        case .ferdig: "Alt er klart"
        }
    }

    /// Setningen under overskriften (Ferdig: se `SetupWizardModel.doneText`).
    var text: String {
        switch self {
        case .konto: ""
        case .server: "Det folk ser når de logger inn, og adressen appene bruker for å nå deg."
        case .avspilling: "Når en enhet ikke kan spille en fil som den er, gjør Skjold den om underveis. En grafikkbrikke gjør det billig, uten tar prosessoren jobben."
        case .biblioteker: "Pek Skjold på mappene der filene ligger. Hvert bibliotek har én type innhold og skannes av seg selv."
        case .metadata: "Skjold henter omslag, beskrivelser og rollelister av seg selv. Mangler en fil undertekster på språket du vil ha, kan Skjold hente dem."
        case .tilgang: "Skjold Media finnes for iPhone, iPad, Mac, Apple TV og Android. Hjemme finner appene serveren selv. Utenfra går de via Skjold Cloud eller den offentlige adressen."
        case .funksjoner: "Alt kan endres senere i Innstillinger."
        case .ferdig: ""
        }
    }

    /// Stegnummeret over tittelen og i telleren øverst («03»).
    var number: String { String(format: "%02d", index + 1) }

    /// Hvor innstillingene finnes senere (samme tekst som på web). `onWeb` legger til «på web» (iPhone og iPad, der
    /// serverinnstillingene ligger i nettleseren).
    func hint(onWeb: Bool) -> String? {
        let text: String
        switch self {
        case .server: text = "Alt her finnes i Innstillinger › Server › Generelt og Fjerntilgang."
        case .avspilling: text = "Mer i Innstillinger › Server › Transkoding."
        case .biblioteker: text = "Skanning og papirkurv finnes i Innstillinger › Biblioteker."
        case .metadata: text = "Plugins og flere kilder finnes i Innstillinger › Metadata og plugins."
        case .tilgang: text = "Skjold Cloud og lokal adresse finnes i Innstillinger › Fjerntilgang."
        case .funksjoner: text = "Mer i Innstillinger › Intro og forhåndsbilder og Planlagte oppgaver."
        default: return nil
        }
        return onWeb ? String(text.dropLast()) + " på web." : text
    }
}

// MARK: - Innstillingene veiviseren endrer (GET/PATCH /api/settings)

struct SetupWizardSettings: Decodable, Equatable, Sendable {
    var serverName = ""
    var remoteUrl = ""
    var localNetworks = ""
    var disableVideoTranscoding = false
    var hwAccel = "none"
    var transcodeQuality = "auto"
    var hdrToneMapping = true
    var metadataLanguage = "nb-NO"
    var subtitleLanguages = ""
    var tmdbApiKey = ""
    var openSubtitlesUsername = ""
    var openSubtitlesPassword = ""
    var openSubtitlesApiKey = ""
    var introMarkersMode = "scheduledAndAdded"
    var creditsMarkersMode = "scheduledAndAdded"
    var trickplayMode = "scheduledAndAdded"
    var libraryAutoScan = true
    var autoCollections = false
    var themeMusicEnabled = true
    var backupEnabled = true
    var allowMediaDeletion = false
    /// Koblet til Skjold Cloud (endres ikke av veiviseren).
    var cloudPairedAt: String?

    init() {}

    enum CodingKeys: String, CodingKey {
        case serverName, remoteUrl, localNetworks, disableVideoTranscoding, hwAccel, transcodeQuality, hdrToneMapping
        case metadataLanguage, subtitleLanguages, tmdbApiKey, openSubtitlesUsername, openSubtitlesPassword, openSubtitlesApiKey
        case introMarkersMode, creditsMarkersMode, trickplayMode, libraryAutoScan, autoCollections, themeMusicEnabled
        case backupEnabled, allowMediaDeletion, cloudPairedAt
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let d = SetupWizardSettings()
        serverName = c.value(.serverName, d.serverName)
        remoteUrl = c.value(.remoteUrl, d.remoteUrl)
        localNetworks = c.value(.localNetworks, d.localNetworks)
        disableVideoTranscoding = c.value(.disableVideoTranscoding, d.disableVideoTranscoding)
        hwAccel = c.value(.hwAccel, d.hwAccel)
        transcodeQuality = c.value(.transcodeQuality, d.transcodeQuality)
        hdrToneMapping = c.value(.hdrToneMapping, d.hdrToneMapping)
        metadataLanguage = c.value(.metadataLanguage, d.metadataLanguage)
        subtitleLanguages = c.value(.subtitleLanguages, d.subtitleLanguages)
        tmdbApiKey = c.value(.tmdbApiKey, d.tmdbApiKey)
        openSubtitlesUsername = c.value(.openSubtitlesUsername, d.openSubtitlesUsername)
        openSubtitlesPassword = c.value(.openSubtitlesPassword, d.openSubtitlesPassword)
        openSubtitlesApiKey = c.value(.openSubtitlesApiKey, d.openSubtitlesApiKey)
        introMarkersMode = c.value(.introMarkersMode, d.introMarkersMode)
        creditsMarkersMode = c.value(.creditsMarkersMode, d.creditsMarkersMode)
        trickplayMode = c.value(.trickplayMode, d.trickplayMode)
        libraryAutoScan = c.value(.libraryAutoScan, d.libraryAutoScan)
        autoCollections = c.value(.autoCollections, d.autoCollections)
        themeMusicEnabled = c.value(.themeMusicEnabled, d.themeMusicEnabled)
        backupEnabled = c.value(.backupEnabled, d.backupEnabled)
        allowMediaDeletion = c.value(.allowMediaDeletion, d.allowMediaDeletion)
        cloudPairedAt = c.optional(.cloudPairedAt)
    }

    /// Feltene veiviseren kan lagre, med nøkkelen i API-et.
    private static var fields: [(key: String, value: (SetupWizardSettings) -> SetupPatchValue)] {
        [
            ("serverName", { .string($0.serverName) }),
            ("remoteUrl", { .string($0.remoteUrl) }),
            ("localNetworks", { .string($0.localNetworks) }),
            ("disableVideoTranscoding", { .bool($0.disableVideoTranscoding) }),
            ("hwAccel", { .string($0.hwAccel) }),
            ("transcodeQuality", { .string($0.transcodeQuality) }),
            ("hdrToneMapping", { .bool($0.hdrToneMapping) }),
            ("metadataLanguage", { .string($0.metadataLanguage) }),
            ("subtitleLanguages", { .string($0.subtitleLanguages) }),
            ("tmdbApiKey", { .string($0.tmdbApiKey) }),
            ("openSubtitlesUsername", { .string($0.openSubtitlesUsername) }),
            ("openSubtitlesPassword", { .string($0.openSubtitlesPassword) }),
            ("openSubtitlesApiKey", { .string($0.openSubtitlesApiKey) }),
            ("introMarkersMode", { .string($0.introMarkersMode) }),
            ("creditsMarkersMode", { .string($0.creditsMarkersMode) }),
            ("trickplayMode", { .string($0.trickplayMode) }),
            ("libraryAutoScan", { .bool($0.libraryAutoScan) }),
            ("autoCollections", { .bool($0.autoCollections) }),
            ("themeMusicEnabled", { .bool($0.themeMusicEnabled) }),
            ("backupEnabled", { .bool($0.backupEnabled) }),
            ("allowMediaDeletion", { .bool($0.allowMediaDeletion) }),
        ]
    }

    /// Bare feltene som er endret siden `base`. Hemmelige felt (passord, nøkler) kommer maskert fra serveren og sendes
    /// derfor bare når brukeren har skrevet noe nytt.
    func changes(from base: SetupWizardSettings) -> [String: SetupPatchValue] {
        var patch: [String: SetupPatchValue] = [:]
        for field in Self.fields {
            let value = field.value(self)
            if value != field.value(base) { patch[field.key] = value }
        }
        return patch
    }
}

/// En verdi i PATCH-kroppen.
enum SetupPatchValue: Encodable, Equatable, Sendable {
    case string(String)
    case bool(Bool)

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let text): try c.encode(text)
        case .bool(let on): try c.encode(on)
        }
    }
}

// MARK: - Svarene veiviseren leser

/// `GET /api/admin/system` → `capabilities`: hva ffmpeg kan bruke.
struct SetupWizardCapabilities: Decodable, Sendable {
    var ready = false
    var encoders: [String: Bool] = [:]
    var renderDevices: [String] = []

    enum CodingKeys: String, CodingKey { case ready, encoders, renderDevices }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ready = c.value(.ready, false)
        encoders = c.value(.encoders, [:])
        renderDevices = c.value(.renderDevices, [])
    }
}

private struct SetupWizardSystem: Decodable {
    var capabilities: SetupWizardCapabilities?
}

struct SetupWizardLibrary: Decodable, Identifiable, Hashable, Sendable {
    var id: String
    var name: String
    var type: String
    var paths: [String]

    var isShows: Bool { type == "shows" }

    init(id: String, name: String, type: String, paths: [String]) {
        self.id = id
        self.name = name
        self.type = type
        self.paths = paths
    }

    enum CodingKeys: String, CodingKey { case id, name, type, paths }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let text: String = c.optional(.id) {
            id = text
        } else if let number: Int = c.optional(.id) {
            id = String(number)
        } else {
            id = UUID().uuidString
        }
        name = c.value(.name, "")
        type = c.value(.type, "movies")
        paths = c.value(.paths, [])
    }
}

private struct SetupWizardLibraries: Decodable {
    var libraries: [SetupWizardLibrary]

    enum CodingKeys: String, CodingKey { case libraries }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        libraries = c.value(.libraries, [])
    }
}

private struct SetupNewLibraryBody: Encodable {
    var name: String
    var type: String
    var paths: [String]
}

/// `GET /api/fs?path=`: mappene på serveren.
struct SetupFolderListing: Decodable, Sendable {
    var path: String
    var parent: String?
    var dirs: [String]

    enum CodingKeys: String, CodingKey { case path, parent, dirs }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        path = c.value(.path, "/")
        parent = c.optional(.parent)
        dirs = c.value(.dirs, [])
    }

    /// Samme regel som `join` i FolderBrowser.tsx: absolutte stier brukes som de er.
    static func join(_ base: String, _ dir: String) -> String {
        if dir.hasPrefix("/") { return dir }
        if dir.count >= 3, dir.dropFirst().hasPrefix(":\\") || dir.dropFirst().hasPrefix(":/") { return dir }
        let separator = base.contains("\\") && !base.contains("/") ? "\\" : "/"
        return base.hasSuffix(separator) ? base + dir : base + separator + dir
    }

    /// Siste del av stien (navnet i listen).
    static func name(_ dir: String) -> String {
        dir.split(whereSeparator: { $0 == "/" || $0 == "\\" }).last.map(String.init) ?? dir
    }
}

private struct SetupLocalAddress: Decodable {
    var url: String?
    var urls: [String]

    enum CodingKeys: String, CodingKey { case url, urls }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        url = c.optional(.url)
        urls = c.value(.urls, [])
    }
}

// MARK: - API

extension APIClient {
    func setupSettings() async throws -> SetupWizardSettings {
        try await get("/api/settings")
    }

    func patchSetupSettings(_ patch: [String: SetupPatchValue]) async throws -> SetupWizardSettings {
        try await send("PATCH", "/api/settings", body: patch)
    }

    func setupCapabilities() async throws -> SetupWizardCapabilities? {
        let system: SetupWizardSystem = try await get("/api/admin/system")
        return system.capabilities
    }

    func setupLibraries() async throws -> [SetupWizardLibrary] {
        let response: SetupWizardLibraries = try await get("/api/admin/libraries")
        return response.libraries
    }

    /// `POST /api/libraries`. Svaret er biblioteket; mangler feltene, brukes det som ble sendt.
    func createSetupLibrary(name: String, type: String, paths: [String]) async throws -> SetupWizardLibrary {
        let data = try await self.data("POST", "/api/libraries", body: SetupNewLibraryBody(name: name, type: type, paths: paths))
        let created = try? JSONDecoder().decode(SetupWizardLibrary.self, from: data)
        return SetupWizardLibrary(id: created?.id ?? UUID().uuidString,
                                  name: created?.name.isEmpty == false ? created?.name ?? name : name,
                                  type: type, paths: paths)
    }

    func setupFolders(path: String?) async throws -> SetupFolderListing {
        var query: [URLQueryItem] = []
        if let path, !path.isEmpty { query.append(URLQueryItem(name: "path", value: path)) }
        return try await get("/api/fs", query: query)
    }

    /// Den lokale adressen til serveren (`GET /api/admin/local-address`).
    func setupLocalAddress() async throws -> String? {
        let info: SetupLocalAddress = try await get("/api/admin/local-address")
        return info.url ?? info.urls.first
    }
}

// MARK: - Valgene

enum SetupOptions {
    /// Grafikkbrikkene ffmpeg kan bruke, i samme rekkefølge som på web (`HW_KINDS`).
    static let hardwareKinds = ["vaapi", "qsv", "nvenc", "videotoolbox"]

    static let hardwareNames: [String: String] = [
        "vaapi": "VA-API", "qsv": "Intel Quick Sync", "nvenc": "NVIDIA NVENC", "videotoolbox": "VideoToolbox",
    ]

    /// Den lille teksten i brikken når brikken ikke er funnet (`HW_HINT`).
    static let hardwareHints: [String: String] = [
        "vaapi": "Intel/AMD på Linux", "qsv": "Intel", "nvenc": "NVIDIA", "videotoolbox": "macOS",
    ]

    /// Kvaliteten som segmentvalg: Raskere / Automatisk / Bedre bilde.
    static let quality: [(value: String, label: String)] = [
        ("speed", "Raskere"),
        ("auto", "Automatisk"),
        ("quality", "Bedre bilde"),
    ]

    /// Språkene som får egne knapper; resten ligger i «Annet språk …» (`QUICK_LANGS`).
    static let quickLanguages = ["nb-NO", "nn-NO", "sv-SE", "da-DK", "en-US"]

    /// Metadataspråkene (web/src/pages/settings/langs.ts).
    static let languages: [(value: String, label: String)] = [
        ("nb-NO", "Norsk bokmål"), ("nn-NO", "Norsk nynorsk"), ("sv-SE", "Svensk"), ("da-DK", "Dansk"), ("fi-FI", "Finsk"),
        ("en-US", "Engelsk (USA)"), ("en-GB", "Engelsk (Storbritannia)"), ("de-DE", "Tysk"), ("fr-FR", "Fransk"),
        ("es-ES", "Spansk"), ("it-IT", "Italiensk"), ("nl-NL", "Nederlandsk"), ("pl-PL", "Polsk"), ("ja-JP", "Japansk"),
    ]

    /// Språkene, med serverens verdi til slutt når den ikke er i listen.
    static func languages(including current: String) -> [(value: String, label: String)] {
        languages.contains(where: { $0.value == current }) || current.isEmpty ? languages : languages + [(current, current)]
    }

    static func languageName(_ code: String) -> String {
        languages.first(where: { $0.value == code })?.label ?? code
    }

    /// Språkene i «Annet språk …»: alle uten egen knapp, med serverens verdi til slutt når den ikke er i listen.
    static func otherLanguages(including current: String) -> [(value: String, label: String)] {
        languages(including: current).filter { !quickLanguages.contains($0.value) }
    }
}

/// Hvem gjør om videoen: de tre valgkortene på «Avspilling».
enum SetupPlaybackMode: String, CaseIterable, Identifiable, Sendable {
    case gpu, cpu, off

    var id: String { rawValue }
}

/// En linje i «Serverkortet»: steget den hører til, ikonet og etiketten.
struct SetupCardLine: Identifiable, Sendable {
    let step: SetupStep
    let systemImage: String
    let label: String

    var id: SetupStep { step }

    static let all: [SetupCardLine] = [
        SetupCardLine(step: .konto, systemImage: "person", label: "Administrator"),
        SetupCardLine(step: .avspilling, systemImage: "cpu", label: "Transkoding"),
        SetupCardLine(step: .biblioteker, systemImage: "books.vertical", label: "Biblioteker"),
        SetupCardLine(step: .metadata, systemImage: "captions.bubble", label: "Språk"),
        SetupCardLine(step: .tilgang, systemImage: "globe", label: "Utenfra"),
        SetupCardLine(step: .funksjoner, systemImage: "slider.horizontal.3", label: "Funksjoner"),
    ]
}

/// «Bla gjennom» for én av mappene i «Nytt bibliotek».
struct SetupFolderRequest: Identifiable, Hashable {
    let index: Int
    let initial: String?
    var id: Int { index }
}

// MARK: - Modellen

@MainActor
@Observable
final class SetupWizardModel {
    private(set) var step: SetupStep = .server
    private(set) var visited: Set<SetupStep> = [.konto]
    private(set) var base: SetupWizardSettings?
    var draft = SetupWizardSettings()
    private(set) var loadError: String?
    private(set) var isLoading = false
    private(set) var saving = false
    private(set) var saveError: String?
    private(set) var libraries: [SetupWizardLibrary] = []
    private(set) var capabilities: SetupWizardCapabilities?
    private(set) var localAddress: String?
    private(set) var localAddressLoaded = false
    /// OpenSubtitles-feltene vises (på når brukernavn eller nøkkel alt er satt).
    var openSubtitlesOn = false

    // «Nytt bibliotek»
    var newLibraryType = "movies"
    var newLibraryName = ""
    var newLibraryPaths: [String] = [""]
    private(set) var addingLibrary = false
    var libraryError: String?
    var libraryNotice: String?

    var index: Int { step.index }
    var isLoaded: Bool { base != nil }
    var canGoBack: Bool { index > 1 }

    // MARK: Lasting

    func load(_ api: APIClient) async {
        guard !isLoading else { return }
        isLoading = true
        loadError = nil
        async let caps = fetchIf(true) { try await api.setupCapabilities() }
        async let libs = fetchIf(true) { try await api.setupLibraries() }
        async let local = fetchIf(true) { try await api.setupLocalAddress() }
        do {
            let settings = try await api.setupSettings()
            base = settings
            draft = settings
            openSubtitlesOn = Self.hasOpenSubtitles(settings)
        } catch {
            loadError = error.localizedDescription
        }
        capabilities = (await caps) ?? nil
        if let list = await libs { libraries = list }
        localAddress = (await local) ?? nil
        localAddressLoaded = true
        isLoading = false
    }

    private static func hasOpenSubtitles(_ s: SetupWizardSettings) -> Bool {
        !s.openSubtitlesUsername.isEmpty || !s.openSubtitlesApiKey.isEmpty
    }

    // MARK: Navigasjon

    private func goTo(_ next: SetupStep) {
        visited.insert(step)
        show(next)
    }

    private func show(_ next: SetupStep) {
        saveError = nil
        libraryError = nil
        libraryNotice = nil
        if next == .metadata { openSubtitlesOn = Self.hasOpenSubtitles(draft) }
        step = next
    }

    func next() {
        let steps = SetupStep.allCases
        goTo(steps[min(index + 1, steps.count - 1)])
    }

    /// Rund tilbakeknapp: forrige steg (aldri Konto).
    func back() {
        guard canGoBack else { return }
        show(SetupStep.allCases[index - 1])
    }

    /// Viften og Serverkortet: steg du har vært på, eller steg før dette. Konto kan ikke åpnes.
    func canJump(to target: SetupStep) -> Bool {
        target != .konto && target != step && (visited.contains(target) || target.index < index)
    }

    func jump(to target: SetupStep) {
        guard canJump(to: target) else { return }
        show(target)
    }

    /// Lagrer det som er endret og går videre.
    func saveAndNext(_ api: APIClient) async {
        guard let base, !saving else {
            if !saving { next() }
            return
        }
        let patch = draft.changes(from: base)
        if !patch.isEmpty {
            saving = true
            saveError = nil
            do {
                let saved = try await api.patchSetupSettings(patch)
                self.base = saved
                draft = saved
                saving = false
            } catch {
                saving = false
                saveError = error.localizedDescription
                Haptikk.feil()
                return
            }
        }
        next()
    }

    /// Går videre uten å lagre det som er endret.
    func skip() {
        if let base { draft = base }
        next()
    }

    // MARK: Serverkortet

    /// Linjen er utfylt: steget er besøkt eller vises nå (alle er utfylt på Ferdig).
    func isKnown(_ target: SetupStep) -> Bool {
        step == .ferdig || visited.contains(target) || target == step
    }

    /// Bladet i viften eller linjen i kortet kan trykkes: steget vises nå eller du har vært der.
    func canOpen(_ target: SetupStep) -> Bool {
        target == step || canJump(to: target)
    }

    /// Navnet stort øverst i kortet.
    var cardName: String { draft.serverName.isEmpty ? "Skjold" : draft.serverName }

    /// Adressen i mono under navnet.
    var cardAddress: String {
        draft.remoteUrl.isEmpty ? "bare på hjemmenettet" : Self.withoutScheme(draft.remoteUrl)
    }

    /// Verdien til høyre på en linje i kortet (Biblioteker vises som brikker, se `libraries`).
    func cardValue(_ target: SetupStep, username: String?) -> String {
        switch target {
        case .konto:
            return username ?? "—"
        case .avspilling:
            if draft.disableVideoTranscoding { return "Ikke video" }
            return draft.hwAccel != "none" ? SetupOptions.hardwareNames[draft.hwAccel] ?? draft.hwAccel : "Prosessoren"
        case .biblioteker:
            return libraries.isEmpty ? "Ingen ennå" : libraries.map(\.name).joined(separator: " · ")
        case .metadata:
            let subtitles = draft.subtitleLanguages.isEmpty ? "nor" : draft.subtitleLanguages
            return "\(SetupOptions.languageName(draft.metadataLanguage)) · \(subtitles)"
        case .tilgang:
            if !draft.remoteUrl.isEmpty { return Self.withoutScheme(draft.remoteUrl) }
            return draft.cloudPairedAt != nil ? "Skjold Cloud" : "Bare hjemme"
        case .funksjoner:
            var on: [String] = []
            if skipMarkers { on.append("Hopp over intro") }
            if trickplay { on.append("Forhåndsbilder") }
            if draft.libraryAutoScan { on.append("Autoskann") }
            if draft.autoCollections { on.append("Samlinger") }
            if draft.backupEnabled { on.append("Sikkerhetskopi") }
            return on.isEmpty ? "Ingen" : on.joined(separator: " · ")
        default:
            return ""
        }
    }

    /// Adressen uten «https://» eller «http://».
    static func withoutScheme(_ url: String) -> String {
        for scheme in ["https://", "http://"] where url.lowercased().hasPrefix(scheme) {
            return String(url.dropFirst(scheme.count))
        }
        return url
    }

    var doneText: String {
        libraries.isEmpty
            ? "Du kan legge til biblioteker når du vil, under Innstillinger › Biblioteker."
            : "Skjold skanner bibliotekene nå. Filmer og serier dukker opp på Hjem etter hvert."
    }

    // MARK: Avspilling

    /// Grafikkbrikkene ffmpeg fant (tom til serveren har sjekket).
    var foundHardware: [String] {
        guard let caps = capabilities, caps.ready else { return [] }
        return SetupOptions.hardwareKinds.filter { caps.encoders[$0] == true }
    }

    /// Serveren har sjekket ffmpeg og fant ingen grafikkbrikke.
    var foundNoHardware: Bool {
        capabilities?.ready == true && foundHardware.isEmpty
    }

    /// «Fant VA-API, NVIDIA NVENC» på kortet «Grafikkbrikken».
    var foundHardwareBadge: String? {
        let found = foundHardware
        guard !found.isEmpty else { return nil }
        return "Fant " + found.compactMap { SetupOptions.hardwareNames[$0] }.joined(separator: ", ")
    }

    /// Valgkortet som er på. Samme regel som på web: Av setter `disableVideoTranscoding`, Prosessoren setter
    /// `hwAccel = none`, og Grafikkbrikken velger den første brikken som er funnet når `hwAccel` var `none`.
    var playbackMode: SetupPlaybackMode {
        get {
            if draft.disableVideoTranscoding { return .off }
            return draft.hwAccel != "none" ? .gpu : .cpu
        }
        set {
            draft.disableVideoTranscoding = newValue == .off
            switch newValue {
            case .cpu:
                draft.hwAccel = "none"
            case .gpu:
                if draft.hwAccel == "none" { draft.hwAccel = foundHardware.first ?? "vaapi" }
            case .off:
                break
            }
        }
    }

    // MARK: Brytere som ikke er én innstilling

    static func markersOn(_ mode: String) -> Bool { mode != "never" }

    /// «Hopp over intro og rulletekst» styrer både intro- og rulletekstmarkørene.
    var skipMarkers: Bool {
        get { Self.markersOn(draft.introMarkersMode) || Self.markersOn(draft.creditsMarkersMode) }
        set {
            draft.introMarkersMode = newValue ? "scheduledAndAdded" : "never"
            draft.creditsMarkersMode = newValue ? "scheduledAndAdded" : "never"
        }
    }

    var trickplay: Bool {
        get { Self.markersOn(draft.trickplayMode) }
        set { draft.trickplayMode = newValue ? "scheduledAndAdded" : "never" }
    }

    // MARK: Nytt bibliotek

    var cleanLibraryPaths: [String] {
        newLibraryPaths.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }

    var fallbackLibraryName: String { newLibraryType == "shows" ? "Serier" : "Filmer" }

    var pathPrompt: String { newLibraryType == "shows" ? "/media/serier" : "/media/filmer" }

    func addPath() {
        newLibraryPaths.append("")
    }

    func removePath(at index: Int) {
        guard newLibraryPaths.indices.contains(index), newLibraryPaths.count > 1 else { return }
        newLibraryPaths.remove(at: index)
    }

    func setPath(_ path: String, at index: Int) {
        guard newLibraryPaths.indices.contains(index) else { return }
        newLibraryPaths[index] = path
    }

    func addLibrary(_ api: APIClient) async {
        let paths = cleanLibraryPaths
        guard !paths.isEmpty else {
            libraryError = "Velg minst én mappe."
            return
        }
        guard !addingLibrary else { return }
        addingLibrary = true
        libraryError = nil
        libraryNotice = nil
        let type = newLibraryType
        let trimmed = newLibraryName.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = trimmed.isEmpty ? fallbackLibraryName : trimmed
        do {
            let library = try await api.createSetupLibrary(name: name, type: type, paths: paths)
            libraries.append(library)
            libraryNotice = "Biblioteket er lagt til – skanningen har startet"
            Haptikk.suksess()
            newLibraryName = ""
            newLibraryPaths = [""]
            newLibraryType = type == "movies" ? "shows" : "movies"
        } catch {
            libraryError = error.localizedDescription
        }
        addingLibrary = false
    }
}

// MARK: - Mappevelgeren

/// «Velg mappe» (FolderBrowser.tsx): bla i mappene på serveren og velg én.
@MainActor
@Observable
final class SetupFolderBrowserModel {
    /// Mappen som vises (nil = serverens start, ofte /).
    private(set) var path: String?
    private(set) var listing: SetupFolderListing?
    var manual = ""
    private(set) var error: String?
    private(set) var loading = false

    init(initial: String?) {
        let trimmed = initial?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        path = trimmed.isEmpty ? nil : trimmed
    }

    func load(_ api: APIClient) async {
        loading = true
        error = nil
        do {
            let result = try await api.setupFolders(path: path)
            listing = result
            manual = result.path
        } catch is CancellationError {
            // En ny mappe ble valgt før svaret kom.
        } catch {
            self.error = error.localizedDescription
        }
        loading = false
    }

    func open(_ target: String?) {
        path = target
    }

    func openChild(_ dir: String) {
        guard let listing else { return }
        path = SetupFolderListing.join(listing.path, dir)
    }

    /// «Gå»: stien som er skrevet inn.
    func go() {
        let trimmed = manual.trimmingCharacters(in: .whitespacesAndNewlines)
        path = trimmed.isEmpty ? nil : trimmed
    }
}
