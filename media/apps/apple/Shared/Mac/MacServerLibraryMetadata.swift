#if os(macOS)
import AppKit
import SwiftUI

// Server › Metadata og plugins i Mac-appen (MetadataPage.tsx): motoren (innebygd eller Jellyfin), kildene for metadata,
// undertekster og markører (TMDB, OpenSubtitles), Jellyfin-plugins med kildene sine, og undertekstfilene Skjold har.

// MARK: - Svarene (web/src/api/engine.ts og admin.ts)

struct MSBEngineStatus: Decodable, Sendable {
    var mode: String
    var running: Bool
    var ready: Bool
    var starting: Bool
    var version: String?
    var url: String?
    var managed: Bool
    var managedAvailable: Bool
    var externalUrl: String?
    var hasExternalApiKey: Bool
    var serverName: String?
    var restartRequired: Bool
    var error: String?
    var startedAt: String?
    var migratedAt: String?
    var hasBuiltinLibraries: Bool

    enum CodingKeys: String, CodingKey {
        case mode, running, ready, starting, version, url, managed, managedAvailable, externalUrl, hasExternalApiKey, serverName
        case restartRequired, error, startedAt, migratedAt, hasBuiltinLibraries
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        mode = c.value(.mode, "builtin")
        running = c.value(.running, false)
        ready = c.value(.ready, false)
        starting = c.value(.starting, false)
        version = c.optional(.version)
        url = c.optional(.url)
        managed = c.value(.managed, false)
        managedAvailable = c.value(.managedAvailable, false)
        externalUrl = c.optional(.externalUrl)
        hasExternalApiKey = c.value(.hasExternalApiKey, false)
        serverName = c.optional(.serverName)
        restartRequired = c.value(.restartRequired, false)
        error = c.optional(.error)
        startedAt = c.optional(.startedAt)
        migratedAt = c.optional(.migratedAt)
        hasBuiltinLibraries = c.value(.hasBuiltinLibraries, false)
    }
}

struct MSBEngineTestResult: Decodable, Sendable {
    var ok: Bool
    var version: String?
    var serverName: String?
    var error: String?
}

struct MSBFfmpegLog: Decodable, Sendable {
    var file: String
    var modified: String
    var lines: [String]
    var errors: [String]
}

struct MSBEngineLog: Decodable, Sendable {
    var lines: [String]
    var ffmpeg: MSBFfmpegLog?
}

struct MSBProviderInfo: Decodable, Identifiable, Sendable {
    var id: String
    var name: String
    /// connected | disconnected | needsSetup
    var status: String
    var detail: String?
    /// Bare TMDB: om Skjold selv har en nøkkel.
    var keySet: Bool?
}

struct MSBProviders: Decodable, Sendable {
    var engine: String
    var subtitles: [MSBProviderInfo]
    var markers: [MSBProviderInfo]
    var metadata: [MSBProviderInfo]

    enum CodingKeys: String, CodingKey { case engine, subtitles, markers, metadata }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        engine = c.value(.engine, "builtin")
        subtitles = (c.optional(.subtitles) as LenientList<MSBProviderInfo>?)?.values ?? []
        markers = (c.optional(.markers) as LenientList<MSBProviderInfo>?)?.values ?? []
        metadata = (c.optional(.metadata) as LenientList<MSBProviderInfo>?)?.values ?? []
    }
}

struct MSBProviderTest: Decodable, Sendable {
    var ok: Bool
    var detail: String?
    var error: String?
}

struct MSBSubtitleFile: Decodable, Identifiable, Sendable {
    var id: String
    var itemId: String
    var itemTitle: String?
    var source: String
    var language: String?
    var provider: String?
    var edited: Bool
    var offsetMs: Double
    var sizeBytes: Double

    enum CodingKeys: String, CodingKey { case id, itemId, itemTitle, source, language, provider, edited, offsetMs, sizeBytes }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        itemId = c.value(.itemId, "")
        itemTitle = c.optional(.itemTitle)
        source = c.value(.source, "")
        language = c.optional(.language)
        provider = c.optional(.provider)
        edited = c.value(.edited, false)
        offsetMs = c.value(.offsetMs, 0)
        sizeBytes = c.value(.sizeBytes, 0)
    }
}

private struct MSBEngineConfig: Encodable {
    var mode: String
    var managed: Bool?
    var url: String?
    var apiKey: String?
}

private struct MSBEngineTestBody: Encodable {
    var url: String
    var apiKey: String?
}

private struct MSBMigrateBody: Encodable {
    var libraries = true
    var watchState = true
}

extension APIClient {
    func msbEngineStatus() async throws -> MSBEngineStatus {
        try await get("/api/engine/status")
    }

    fileprivate func msbConfigureEngine(_ body: MSBEngineConfig) async throws -> MSBEngineStatus {
        try await send("POST", "/api/engine/configure", body: body)
    }

    func msbTestEngine(url: String, apiKey: String?) async throws -> MSBEngineTestResult {
        try await send("POST", "/api/engine/test", body: MSBEngineTestBody(url: url, apiKey: apiKey))
    }

    func msbRestartEngine() async throws -> MSBEngineStatus {
        try await send("POST", "/api/engine/restart")
    }

    func msbMigrateEngine() async throws {
        try await perform("POST", "/api/engine/migrate", body: MSBMigrateBody())
    }

    func msbEngineLog() async throws -> MSBEngineLog {
        try await get("/api/engine/log")
    }

    func msbProviders() async throws -> MSBProviders {
        try await get("/api/admin/providers")
    }

    func msbTestOpenSubtitles() async throws -> MSBProviderTest {
        try await send("POST", "/api/admin/providers/opensubtitles/test")
    }

    func msbSubtitleFiles() async throws -> [MSBSubtitleFile] {
        let list: LenientList<MSBSubtitleFile> = try await get("/api/admin/subtitle-files")
        return list.values
    }

    func msbDeleteSubtitle(_ id: String, revert: Bool = false) async throws {
        try await perform("DELETE", "/api/subtitles/\(APIClient.pathComponent(id))",
                          query: [URLQueryItem(name: "revert", value: revert ? "true" : "false")])
    }
}

// MARK: - Motoren som utkast (EngineSection)

enum MSBEngineChoice: Hashable { case builtin, managed, external }

/// Valget av motor er et utkast: det byttes først når du lagrer i lagrelinjen.
@MainActor
@Observable
final class MSBEngineForm: MacDraftForm {
    static let mask = "••••••••"

    private(set) var status: MSBEngineStatus?
    private(set) var loadError: String?
    var choice: MSBEngineChoice = .builtin
    var url = ""
    var apiKey = ""
    private(set) var busy: String?
    /// «Bytte til Jellyfin?» venter på svar.
    var confirmingSwitch = false
    private var syncedKey: String?
    private let model: AppModel
    private let router: MacRouter
    private let shell: MacShellData

    init(model: AppModel, router: MacRouter, shell: MacShellData) {
        self.model = model
        self.router = router
        self.shell = shell
    }

    static func choice(of s: MSBEngineStatus) -> MSBEngineChoice {
        s.mode == "builtin" ? .builtin : s.managed ? .managed : .external
    }

    var isDirty: Bool {
        guard let s = status else { return false }
        if choice != Self.choice(of: s) { return true }
        return choice == .external && (url != (s.externalUrl ?? "") || (!apiKey.isEmpty && apiKey != Self.mask))
    }

    var isSaving: Bool { busy == "save" }
    var choiceChanged: Bool { status.map { choice != Self.choice(of: $0) } ?? false }
    var jellyfin: Bool { status?.mode == "jellyfin" }
    /// Hent oftere mens Jellyfin starter.
    var fast: Bool { jellyfin && status?.ready == false }

    func reload() async {
        do {
            apply(try await model.api.msbEngineStatus())
            loadError = nil
        } catch is CancellationError {
        } catch {
            loadError = error.localizedDescription
        }
    }

    /// Feltene følger serveren bare første gang og etter lagring (når modus, styring eller adresse endres).
    private func apply(_ s: MSBEngineStatus) {
        status = s
        let key = "\(s.mode)|\(s.managed)|\(s.externalUrl ?? "")"
        if key != syncedKey {
            syncedKey = key
            reset(s)
        }
    }

    private func reset(_ s: MSBEngineStatus) {
        choice = Self.choice(of: s)
        url = s.externalUrl ?? ""
        apiKey = s.hasExternalApiKey ? Self.mask : ""
    }

    private func run(_ label: String, _ work: () async throws -> Void) async {
        busy = label
        defer { busy = nil }
        do {
            try await work()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    func save() async {
        guard let s = status else { return }
        if choice != .builtin && s.mode == "builtin" && s.hasBuiltinLibraries {
            confirmingSwitch = true
            return
        }
        await commit()
    }

    func commit() async {
        confirmingSwitch = false
        let choice = self.choice
        let key = apiKey.trimmingCharacters(in: .whitespaces)
        let body: MSBEngineConfig = switch choice {
        case .builtin: MSBEngineConfig(mode: "builtin")
        case .managed: MSBEngineConfig(mode: "jellyfin", managed: true)
        case .external: MSBEngineConfig(mode: "jellyfin", managed: false, url: url.trimmingCharacters(in: .whitespaces),
                                        apiKey: !key.isEmpty && apiKey != Self.mask ? key : nil)
        }
        await run("save") {
            let next = try await model.api.msbConfigureEngine(body)
            apply(next)
            await shell.load(model)
            model.libraryVersion += 1
            router.show(choice == .builtin ? "Bruker innebygd motor" : next.ready ? "Koblet til Jellyfin \(next.version ?? "")" : "Lagret – Jellyfin starter",
                        tone: .success)
        }
    }

    func discard() {
        guard let s = status else { return }
        reset(s)
        router.show("Endringene er forkastet")
    }

    func test() async {
        let key = apiKey.trimmingCharacters(in: .whitespaces)
        await run("test") {
            let r = try await model.api.msbTestEngine(url: url.trimmingCharacters(in: .whitespaces),
                                                      apiKey: !key.isEmpty && apiKey != Self.mask ? key : nil)
            if r.ok {
                router.show("Tilkoblet: \(r.serverName ?? "Jellyfin") \(r.version ?? "")", tone: .success)
            } else {
                router.show(r.error ?? "Tilkoblingen feilet", tone: .error)
            }
        }
    }

    func restart() async {
        await run("restart") {
            apply(try await model.api.msbRestartEngine())
            router.show("Jellyfin startes på nytt", tone: .success)
        }
    }

    func migrate() async {
        await run("migrate") {
            try await model.api.msbMigrateEngine()
            router.show("Flytter biblioteker og historikk – følg med under Aktivitet", tone: .success)
            router.activityPoke += 1
        }
    }
}

// MARK: - Siden

private enum MSBMetadataSheet: String, Identifiable {
    case tmdb, opensubtitles, subtitleFiles, log, confirmSwitch
    var id: String { rawValue }
}

/// Server › Metadata og plugins.
struct MSBMetadataPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var shell
    @State private var engine: MSBEngineForm?
    @State private var providers: MSBProviders?
    @State private var providersError: String?
    @State private var advanced = false
    @State private var sheet: MSBMetadataSheet?
    @State private var openRepos = false
    @State private var scrollTarget: String?

    var body: some View {
        ScrollViewReader { proxy in
            MacSettingsPageLayout(page: .metadata) {
                if engine?.jellyfin == true {
                    MSBAdvancedToggle(isOn: $advanced)
                }
            } content: {
                engineSection
                providersSection.id("kilder")
                MSBPluginsSection(status: engine?.status, onChanged: { Task { await engine?.reload() } },
                                  openRepos: $openRepos, onOpenSources: { scrollTarget = "kilder" })
                    .id("plugins")
            }
            .onChange(of: scrollTarget) { _, target in
                guard let target else { return }
                withAnimation(.easeOut(duration: 0.25)) { proxy.scrollTo(target, anchor: .top) }
                scrollTarget = nil
            }
        }
        .task {
            let form = MSBEngineForm(model: model, router: router, shell: shell)
            engine = form
            await form.reload()
        }
        .task(id: engine?.fast ?? false) {
            // Som usePoll på web: hvert 15. sekund, hvert 2. mens Jellyfin starter.
            let fast = engine?.fast ?? false
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(fast ? 2 : 15))
                if Task.isCancelled { break }
                await engine?.reload()
            }
        }
        .task { await loadProviders() }
        .onAppear { readQuery() }
        .onChange(of: router.settingsQuery?.items) { _, _ in readQuery() }
        .onChange(of: engine?.confirmingSwitch ?? false) { _, on in
            if on { sheet = .confirmSwitch }
        }
        .sheet(item: $sheet, onDismiss: { engine?.confirmingSwitch = false }) { kind in
            Group {
                switch kind {
                case .tmdb:
                    MSBTmdbSheet {
                        sheet = nil
                        Task { await loadProviders() }
                    }
                case .opensubtitles:
                    MSBOpenSubtitlesSheet {
                        sheet = nil
                        Task { await loadProviders() }
                    }
                case .subtitleFiles:
                    MSBSubtitleFilesDrawer(onClose: { sheet = nil }, onOpenItem: { id in
                        sheet = nil
                        router.open(item: id)
                    })
                case .log:
                    MSBEngineLogDrawer { sheet = nil }
                case .confirmSwitch:
                    MSBConfirmDialog(title: "Bytte til Jellyfin?",
                                     message: "Bibliotekene opprettes i Jellyfin med de samme mappene, og historikk og favoritter flyttes etter første skanning. Nedlastinger i appene må lastes ned på nytt.",
                                     confirmTitle: "Bytt", onCancel: {
                                         engine?.confirmingSwitch = false
                                         sheet = nil
                                     }) {
                        sheet = nil
                        Task { await engine?.commit() }
                    }
                }
            }
            .environment(model)
            .environment(router)
        }
    }

    /// `?vis=undertekstfiler`, `?vis=kilder` (Plugin-kilder) og `?til=kilder` (Sett opp TMDB fra Biblioteker).
    private func readQuery() {
        let vis = router.msbQueryValue("vis", for: .metadata)
        let til = router.msbQueryValue("til", for: .metadata)
        guard vis != nil || til != nil else { return }
        if vis == "undertekstfiler" { sheet = .subtitleFiles }
        if vis == "kilder" { openRepos = true }
        if til == "kilder" {
            Task {
                try? await Task.sleep(for: .milliseconds(400))
                scrollTarget = "kilder"
            }
        }
        router.msbClearQuery(for: .metadata)
    }

    private func loadProviders() async {
        do {
            providers = try await model.api.msbProviders()
            providersError = nil
        } catch is CancellationError {
        } catch {
            providersError = error.localizedDescription
        }
    }

    // MARK: Motor

    @ViewBuilder
    private var engineSection: some View {
        let description = "Skanning, metadata, omslag, gjenkjenning, transkoding og forhåndsvisninger. Skjold beholder brukere, innlogging og design."
        if let engine, let data = engine.status {
            @Bindable var engine = engine
            MacSettingsGroup(title: "Motor", description: description) {
                stateRow(engine, data)
                if data.mode == "jellyfin" && data.restartRequired {
                    MSBNote(tone: .amber, text: Text("Endringer i plugins tas i bruk når Jellyfin starter på nytt.")) {
                        Button("Start på nytt") { Task { await engine.restart() } }
                            .buttonStyle(.webSmallPrimary)
                            .disabled(engine.busy != nil)
                    }
                    .msbNoteRow()
                }
                MSBChoice(label: "Medie-motor", value: $engine.choice, options: [
                    MSBChoiceOption<MSBEngineChoice>(value: .builtin, label: "Innebygd", hint: "Skjolds egen motor. Krever en TMDB-nøkkel under Kilder."),
                    MSBChoiceOption<MSBEngineChoice>(value: .managed, label: "Jellyfin, innebygd", badge: "Anbefalt",
                                    hint: data.managedAvailable
                                        ? "Kjører i samme container og lytter bare lokalt – ingen ekstra porter."
                                        : "Finnes ikke i denne installasjonen. Bruk Docker-imaget, eller velg ekstern Jellyfin.",
                                    disabled: !data.managedAvailable),
                    MSBChoiceOption<MSBEngineChoice>(value: .external, label: "Ekstern Jellyfin", hint: "En Jellyfin-server du allerede har, med en API-nøkkel."),
                ])
                .padding(.horizontal, 24)
                .padding(.vertical, 16)
                if engine.choiceChanged {
                    MSBNote(text: Text("Motoren byttes når du lagrer.")).msbNoteRow()
                }
                if engine.choice == .external {
                    MSBRow {
                        Text("Adresse")
                    } help: {
                        Text("Mediemappene må ha de samme stiene for Skjold og Jellyfin.")
                    } control: {
                        WebTextField(label: "Jellyfin-adresse", text: $engine.url, prompt: "http://192.168.1.10:8096", width: 320, mono: true)
                    }
                    MSBRow {
                        Text("API-nøkkel")
                    } help: {
                        Text("Jellyfin › Kontrollpanel › API-nøkler.")
                    } control: {
                        WebTextField(label: "Jellyfin API-nøkkel", text: $engine.apiKey, secure: true, width: 260)
                        Button(engine.busy == "test" ? "Tester …" : "Test") { Task { await engine.test() } }
                            .buttonStyle(.web)
                            .disabled(engine.url.trimmingCharacters(in: .whitespaces).isEmpty || engine.busy != nil)
                    }
                }
                if data.mode == "jellyfin" && advanced {
                    MSBRow {
                        Text("Flytt fra innebygd motor")
                    } help: {
                        Text("Oppretter bibliotekene i Jellyfin og flytter sett, posisjon og favoritter. Trygt å kjøre flere ganger."
                             + (MSBFormat.relative(data.migratedAt).map { " Sist flyttet \($0)." } ?? ""))
                    } control: {
                        Button(engine.busy == "migrate" ? "Starter …" : "Flytt nå") { Task { await engine.migrate() } }
                            .buttonStyle(.web)
                            .disabled(!data.ready || engine.busy != nil)
                    }
                }
            }
            .macDraftForm(engine)
        } else if let error = engine?.loadError {
            MacSettingsGroup(title: "Motor", description: description) {
                MacSettingsEmpty(title: "Kunne ikke hente motoren", message: error)
            }
        } else {
            MacSettingsGroup(title: "Motor", description: description) {
                MacSettingsEmpty(title: "Laster …")
            }
        }
    }

    private func stateRow(_ engine: MSBEngineForm, _ data: MSBEngineStatus) -> some View {
        let jellyfin = data.mode == "jellyfin"
        let state: (String, MacDot.Tone) = !jellyfin ? ("Innebygd motor", .green)
            : data.ready ? ("Jellyfin \(data.version ?? "") kjører", .green)
            : data.starting ? ("Jellyfin starter …", .amber)
            : ("Jellyfin svarer ikke", .red)
        let help = jellyfin
            ? [data.managed ? "Innebygd i Skjold" : "Ekstern server", data.url, MSBFormat.relative(data.startedAt).map { "startet \($0)" }]
                .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
            : "Skjolds egen skanner, metadata og transkoder."
        return MSBRow(disabledReason: jellyfin && !data.ready ? data.error : nil) {
            MacDot(tone: state.1)
            Text(state.0)
        } help: {
            Text(help)
        } control: {
            if jellyfin && data.managed {
                Button("Logg") { sheet = .log }.buttonStyle(.webSmallGhost)
            }
            if jellyfin {
                Button { Task { await engine.restart() } } label: { Label("Start på nytt", systemImage: "arrow.clockwise") }
                    .buttonStyle(.webSmall)
                    .disabled(engine.busy != nil)
            }
        }
    }

    // MARK: Kilder

    @ViewBuilder
    private var providersSection: some View {
        let description = "Hvor Skjold henter titler, omslag, undertekster og markører."
        if let p = providers {
            let jf = p.engine == "jellyfin"
            MacSettingsGroup(title: "Kilder", description: description) {
                // Også med Jellyfin som motor: Skjold bruker sin egen TMDB-nøkkel til episodenavn, personsider og trailere.
                ForEach(p.metadata) { x in
                    providerRow(x, icon: "film", setup: x.id == "tmdb" || !jf ? { sheet = .tmdb } : nil)
                }
                if jf {
                    MSBRow {
                        Text("Flere metadatakilder")
                    } help: {
                        Text("TVDB, OMDb, AniDB og andre installeres som plugins.")
                    } control: {
                        Button("Til plugins") { scrollTarget = "plugins" }.buttonStyle(.webSmall)
                    }
                }
                ForEach(p.subtitles) { x in
                    providerRow(x, icon: "captions.bubble", setup: { sheet = .opensubtitles })
                }
                ForEach(p.markers) { x in
                    MSBRow {
                        Image(systemName: "wand.and.stars").font(.system(size: 14)).foregroundStyle(WebUI.text2)
                        Text(x.name)
                    } help: {
                        HStack(spacing: 6) {
                            MacDot(tone: .green)
                            Text("Alltid på") + Text(x.detail.map { " · \($0)" } ?? "").foregroundColor(WebUI.text3)
                        }
                    } control: {
                        Button("Vis dekning") { router.openSettings(.intro, query: [URLQueryItem(name: "vis", value: "markorer")]) }
                            .buttonStyle(.webSmall)
                    }
                }
                MSBRow {
                    Text("Undertekstfiler")
                } help: {
                    Text("Undertekster som er lastet ned, lastet opp eller redigert i Skjold.")
                } control: {
                    Button("Vis filer") { sheet = .subtitleFiles }.buttonStyle(.webSmall)
                }
            }
        } else if let providersError {
            MacSettingsGroup(title: "Kilder", description: description) {
                MacSettingsEmpty(title: "Kunne ikke hente kildene", message: providersError)
            }
        } else {
            MacSettingsGroup(title: "Kilder", description: description) {
                MacSettingsEmpty(title: "Laster …")
            }
        }
    }

    private func providerRow(_ x: MSBProviderInfo, icon: String, setup: (() -> Void)?) -> some View {
        let status: (String, MacDot.Tone) = switch x.status {
        case "connected": ("Tilkoblet", .green)
        case "needsSetup": ("Trenger oppsett", .amber)
        default: ("Ikke tilkoblet", .none)
        }
        return MSBRow {
            Image(systemName: icon).font(.system(size: 14)).foregroundStyle(WebUI.text2)
            Text(x.name)
        } help: {
            HStack(spacing: 6) {
                MacDot(tone: status.1)
                Text(status.0) + Text(x.detail.map { " · \($0)" } ?? "").foregroundColor(WebUI.text3)
            }
        } control: {
            if let setup {
                let primary = !(x.status == "connected" && x.keySet != false)
                Button(x.keySet == false ? "Legg inn nøkkel" : x.status == "connected" ? "Endre" : "Sett opp", action: setup)
                    .buttonStyle(primary ? WebButtonStyle.webSmallPrimary : WebButtonStyle.webSmall)
            }
        }
    }
}

// MARK: - TMDB og OpenSubtitles (Sheet)

private struct MSBTmdbSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let onClose: () -> Void
    @State private var form: MSBSettingsForm?

    var body: some View {
        MSBSheet("TMDB", systemImage: "film", onClose: onClose) {
            if let form, form.loaded {
                Text("Gratis nøkkel på themoviedb.org under Innstillinger › API. Skjold bruker den til ekte episodenavn (i stedet for «Episode 3»), biografier, filmografi og «Kjent for» på personsidene, og trailere. Med den innebygde motoren også omslag, beskrivelser og rollelister. Både den korte API-nøkkelen og den lange lesetokenen virker.")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .fixedSize(horizontal: false, vertical: true)
                WebFieldGroup(label: "API-nøkkel eller lesetoken") {
                    WebTextField(label: "TMDB API-nøkkel", text: form.stringBinding("tmdbApiKey"), secure: true, width: nil)
                }
            } else if let error = form?.error {
                WebErrorLine(text: error)
            } else {
                WebLoader()
            }
        } footer: {
            Spacer(minLength: 0)
            Button("Lagre") {
                guard let form else { return }
                Task { if await form.commit() { onClose() } }
            }
            .buttonStyle(.webPrimary)
            .disabled(!(form?.isDirty ?? false) || (form?.isSaving ?? false))
        }
        .task {
            let f = MSBSettingsForm(model: model, router: router)
            form = f
            await f.load()
        }
    }
}

private struct MSBOpenSubtitlesSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let onClose: () -> Void
    @State private var form: MSBSettingsForm?
    @State private var test: String?

    var body: some View {
        MSBSheet("OpenSubtitles.com", systemImage: "captions.bubble", onClose: onClose) {
            if let form, form.loaded {
                Text("Lag en gratis konto og en API-nøkkel på opensubtitles.com under Konto › API-forbrukere.")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .fixedSize(horizontal: false, vertical: true)
                WebFieldGroup(label: "API-nøkkel") {
                    WebTextField(label: "API-nøkkel", text: form.stringBinding("openSubtitlesApiKey"), secure: true, width: nil)
                }
                WebFieldGroup(label: "Brukernavn") {
                    WebTextField(label: "Brukernavn", text: form.stringBinding("openSubtitlesUsername"), width: nil)
                }
                WebFieldGroup(label: "Passord") {
                    WebTextField(label: "Passord", text: form.stringBinding("openSubtitlesPassword"), secure: true, width: nil)
                }
                WebFieldGroup(label: "Språk som søkes først", hint: "Språkkoder i rekkefølge, f.eks. nor,eng.") {
                    WebTextField(label: "Språk som søkes først", text: form.stringBinding("subtitleLanguages"), prompt: "nor,eng", width: nil, mono: true)
                }
                if let test {
                    if test.hasPrefix("✓") {
                        Text(test).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.success)
                    } else {
                        WebErrorLine(text: test)
                    }
                }
                if form.isDirty {
                    Text("Lagre før du tester.").font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3)
                }
            } else if let error = form?.error {
                WebErrorLine(text: error)
            } else {
                WebLoader()
            }
        } footer: {
            Button("Test tilkobling") { runTest() }
                .buttonStyle(.web)
                .disabled(form?.isDirty ?? true)
            Spacer(minLength: 0)
            Button("Lagre") {
                guard let form else { return }
                Task {
                    await form.commit()
                    test = nil
                }
            }
            .buttonStyle(.webPrimary)
            .disabled(!(form?.isDirty ?? false) || (form?.isSaving ?? false))
        }
        .task {
            let f = MSBSettingsForm(model: model, router: router)
            form = f
            await f.load()
        }
    }

    private func runTest() {
        let api = model.api
        Task {
            do {
                let r = try await api.msbTestOpenSubtitles()
                test = r.ok ? "✓ \(r.detail ?? "")" : "✕ \(r.error ?? "Tilkoblingen feilet")"
            } catch {
                test = "✕ \(error.localizedDescription)"
            }
        }
    }
}

// MARK: - Jellyfin-logg (EngineLogDrawer)

private struct MSBEngineLogDrawer: View {
    @Environment(AppModel.self) private var model
    let onClose: () -> Void
    @State private var log: MSBEngineLog?
    @State private var error: String?

    var body: some View {
        MSBDrawer("Jellyfin-logg", systemImage: "doc.text", wide: true, onClose: onClose) {
            if let error, log == nil {
                MSBErrorBox(message: error) { Task { await load() } }
            } else if let log {
                if let ff = log.ffmpeg {
                    Text("Siste ffmpeg-logg").font(.web(WebUI.fsBody, .semibold))
                    Text("\(ff.file) · \(MSBFormat.full(ff.modified))")
                        .font(.web(WebUI.fsSmall))
                        .foregroundStyle(WebUI.text3)
                    if !ff.errors.isEmpty {
                        MSBPre(text: ff.errors.joined(separator: "\n"), color: WebUI.danger)
                    }
                    MSBPre(text: ff.lines.joined(separator: "\n"))
                    Text("Jellyfin").font(.web(WebUI.fsBody, .semibold)).padding(.top, 8)
                }
                MSBPre(text: log.lines.isEmpty ? "Ingen linjer ennå." : log.lines.joined(separator: "\n"))
            } else {
                MSBLoadingCard()
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private func load() async {
        do {
            log = try await model.api.msbEngineLog()
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - Undertekstfiler (SubtitleFilesDrawer)

private struct MSBSubtitleFilesDrawer: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.openURL) private var openURL
    let onClose: () -> Void
    let onOpenItem: (String) -> Void
    @State private var files: [MSBSubtitleFile]?
    @State private var error: String?
    @State private var filter = "all"
    @State private var deleting: MSBSubtitleFile?

    private static let sources: [String: String] = [
        "downloaded": "Lastet ned", "uploaded": "Lastet opp", "embedded": "Innebygd", "external": "Ved siden av filen",
    ]

    private var rows: [MSBSubtitleFile] {
        (files ?? []).filter { x in
            filter == "all" || (filter == "edited" ? x.edited || x.offsetMs != 0 : x.source == filter)
        }
    }

    var body: some View {
        MSBDrawer("Undertekstfiler", systemImage: "captions.bubble", wide: true, onClose: onClose) {
            WebSeg(value: $filter, options: [
                (value: "all", label: "Alle"), (value: "downloaded", label: "Lastet ned"),
                (value: "uploaded", label: "Lastet opp"), (value: "edited", label: "Redigert"),
            ])
            .accessibilityLabel("Filter")
            if let error, files == nil {
                MSBErrorBox(message: error) { Task { await load() } }
            } else if files == nil {
                MSBLoadingCard()
            } else if rows.isEmpty {
                MacSettingsGroup { MacSettingsEmpty(title: "Ingen undertekstfiler") }
            } else {
                MacSettingsGroup {
                    ForEach(rows) { x in row(x) }
                }
            }
        }
        .task { await load() }
        .sheet(item: $deleting) { x in
            MSBConfirmDialog(title: "Slette undertekstfilen?", message: "Slette undertekstfilen?", confirmTitle: "Slett", danger: true,
                             onCancel: { deleting = nil }) {
                deleting = nil
                remove(x, revert: false)
            }
        }
    }

    private func row(_ x: MSBSubtitleFile) -> some View {
        let offset = x.offsetMs != 0
        return MSBRow {
            Button { onOpenItem(x.itemId) } label: {
                Text(x.itemTitle ?? x.itemId).foregroundStyle(WebUI.text)
            }
            .buttonStyle(.plain)
            .onHover { inside in if inside { NSCursor.pointingHand.push() } else { NSCursor.pop() } }
        } help: {
            HStack(spacing: 6) {
                Text([x.language.map { Lang.name($0) } ?? "Ukjent språk",
                      (Self.sources[x.source] ?? x.source) + (x.provider.map { " (\($0))" } ?? ""),
                      MSBFormat.bytes(x.sizeBytes)].joined(separator: " · "))
                if x.edited { MacAPill(text: "Redigert", tone: .gold) }
                if offset {
                    MacAPill(text: "\(x.offsetMs > 0 ? "+" : "")\(String(format: "%.1f", x.offsetMs / 1000).replacingOccurrences(of: ".", with: ",")) s", mono: true)
                }
            }
        } control: {
            // Mac-appen har ikke egen undertekstredigerer ennå: Rediger åpner webklienten.
            Button("Rediger") {
                if let url = model.api.url("/subtitles/\(APIClient.pathComponent(x.id))/edit") { openURL(url) }
            }
            .buttonStyle(.webSmall)
            .help("Åpnes i nettleseren")
            if (x.edited || offset) && (x.source == "embedded" || x.source == "external") {
                Button("Tilbakestill") { remove(x, revert: true) }.buttonStyle(.webSmallGhost)
            } else {
                MSBIconButton(systemImage: "trash", label: "Slett") { deleting = x }
            }
        }
    }

    private func load() async {
        do {
            files = try await model.api.msbSubtitleFiles()
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func remove(_ x: MSBSubtitleFile, revert: Bool) {
        let api = model.api
        Task {
            do {
                try await api.msbDeleteSubtitle(x.id, revert: revert)
                router.show(revert ? "Endringene er fjernet" : "Undertekstfilen er slettet", tone: .success)
                await load()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}
#endif
