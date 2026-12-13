#if os(macOS)
import SwiftUI
import UniformTypeIdentifiers

// Innstillinger › Server › Biblioteker i Mac-appen, som LibrariesPage.tsx (med FolderBrowser.tsx): mappene (legg til,
// rediger, skann, oppdater, analyser, slett, rekkefølge), den automatiske skanningen med Jellyfin, helsen (uten treff,
// venter på metadata, mapper å se på) og skjemaet «Skanning» med lagrelinjen. Byggeklossene ligger i
// MacServerLibraryKit.swift.

// MARK: - Svarene (web/src/api/admin.ts)

struct MSBFolderMonitor: Decodable, Sendable {
    var path: String?
    var status: String?
    var fsType: String?
    var message: String?
    /// events = filsystemet varsler; poll = nettverksdisk som Skjold sjekker jevnlig
    var mode: String?
    var pollSec: Int?
    /// Hvorfor Skjold sjekker mappen selv: «Unraid-share (FUSE)», «Montert inn i containeren» …
    var reason: String?
}

struct MSBAdminLibrary: Decodable, Identifiable, Sendable {
    var id: String
    var name: String
    var type: String
    var paths: [String]
    var itemCount: Int
    var lastScanAt: String?
    var monitors: [MSBFolderMonitor]
    var files: Int?
    var sizeBytes: Double?
    var trash: Int
    var refreshStatus: String?

    var isShows: Bool { type == "shows" }

    enum CodingKeys: String, CodingKey { case id, name, type, paths, itemCount, lastScanAt, monitors, files, sizeBytes, trash, refreshStatus }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = c.value(.name, "")
        type = c.value(.type, "movies")
        paths = c.value(.paths, [])
        itemCount = c.value(.itemCount, 0)
        lastScanAt = c.optional(.lastScanAt)
        monitors = (c.optional(.monitors) as LenientList<MSBFolderMonitor>?)?.values ?? []
        files = c.optional(.files)
        sizeBytes = c.optional(.sizeBytes)
        trash = c.value(.trash, 0)
        refreshStatus = c.optional(.refreshStatus)
    }
}

/// Automatisk skanning med Jellyfin (`AutoScanStatus`).
struct MSBAutoScanStatus: Decodable, Sendable {
    struct Found: Decodable, Sendable { var name: String?; var library: String?; var at: String? }
    struct Scan: Decodable, Sendable { var summary: String?; var at: String?; var added: Int? }
    var enabled: Bool?
    var watching: Int?
    var pollSec: Int?
    var lastFound: Found?
    var fullScanHours: Int?
    var nextFullScanAt: String?
    var lastScan: Scan?
}

struct MSBLibrariesResponse: Decodable, Sendable {
    var engine: String?
    var trash: Int
    var autoScanStatus: MSBAutoScanStatus?
    var libraries: [MSBAdminLibrary]

    enum CodingKeys: String, CodingKey { case engine, trash, autoScanStatus, libraries }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        engine = c.optional(.engine)
        trash = c.value(.trash, 0)
        autoScanStatus = c.optional(.autoScanStatus)
        libraries = (c.optional(.libraries) as LenientList<MSBAdminLibrary>?)?.values ?? []
    }
}

struct MSBHealthItem: Decodable, Identifiable, Sendable {
    var id: String
    var title: String?
    var year: Int?
    var type: String?
    var path: String?
}

struct MSBLibraryHealth: Decodable, Sendable {
    struct Items: Decodable, Sendable {
        var count: Int?
        var items: [MSBHealthItem]?
    }
    struct Pending: Decodable, Sendable {
        var count: Int?
        var tmdb: Bool?
    }
    var unmatched: Items?
    var pending: Pending?
    var troubleshooting: Items?
}

private struct MSBLibraryBody: Encodable {
    var name: String
    var type: String?
    var paths: [String]
}

extension APIClient {
    func msbAdminLibraries() async throws -> MSBLibrariesResponse {
        try await get("/api/admin/libraries")
    }

    func msbLibraryHealth() async throws -> MSBLibraryHealth {
        try await get("/api/admin/library-health")
    }

    /// «Skann alle»: `POST /api/libraries/scan`.
    func msbScanAll() async throws {
        try await perform("POST", "/api/libraries/scan")
    }

    /// «Rydd i katalogen»: `POST /api/admin/libraries/maintenance`.
    func msbCatalogMaintenance() async throws {
        try await perform("POST", "/api/admin/libraries/maintenance")
    }

    /// «Tøm papirkurven» for alle bibliotekene: `POST /api/admin/trash/empty`.
    func msbEmptyAllTrash() async throws {
        try await perform("POST", "/api/admin/trash/empty")
    }

    func msbCreateLibrary(name: String, type: String, paths: [String]) async throws {
        try await perform("POST", "/api/libraries", body: MSBLibraryBody(name: name, type: type, paths: paths))
    }

    func msbUpdateLibrary(_ id: String, name: String, paths: [String]) async throws {
        try await perform("PATCH", "/api/libraries/\(APIClient.pathComponent(id))", body: MSBLibraryBody(name: name, type: nil, paths: paths))
    }
}

// MARK: - Siden

private enum MSBHealthKind: String, Identifiable {
    case umatchede, matcher, feilsoking
    var id: String { rawValue }

    var title: String {
        switch self {
        case .umatchede: "Uten treff"
        case .matcher: "Venter på metadata"
        case .feilsoking: "Mapper å se på"
        }
    }
}

private enum MSBLibraryEdit: Identifiable {
    case new
    case edit(MSBAdminLibrary)

    var id: String {
        switch self {
        case .new: "ny"
        case .edit(let lib): lib.id
        }
    }

    var library: MSBAdminLibrary? {
        if case .edit(let lib) = self { return lib }
        return nil
    }
}

private let msbJF = "Med Jellyfin som motor"

struct MSBLibrariesPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var shell
    @State private var libs: MSBLibrariesResponse?
    @State private var libsError: String?
    @State private var health: MSBLibraryHealth?
    @State private var form: MSBSettingsForm?
    @State private var advanced = false
    @State private var edit: MSBLibraryEdit?
    @State private var drawer: MSBHealthKind?
    @State private var deleting: MSBAdminLibrary?
    @State private var dragId: String?
    @State private var overId: String?

    private var jf: Bool {
        if let mode = form?.value("engineMode")?.stringValue { return mode == "jellyfin" }
        if let engine = libs?.engine { return engine == "jellyfin" }
        return shell.extras?.usesJellyfin ?? false
    }

    var body: some View {
        MacSettingsPageLayout(page: .biblioteker) {
            Button { scanAll() } label: { Label("Skann alle", systemImage: "viewfinder") }
                .buttonStyle(.web)
            Button { edit = .new } label: { Label("Legg til bibliotek", systemImage: "plus") }
                .buttonStyle(.webPrimary)
            MSBAdvancedToggle(isOn: $advanced)
        } content: {
            librariesSection
            if jf, let status = libs?.autoScanStatus {
                autoScanSection(status)
            }
            healthSection
            formSection
        }
        .task {
            let f = MSBSettingsForm(model: model, router: router)
            form = f
            await f.load()
        }
        .task {
            // Som usePoll(…, 15 000): bibliotekene hentes på nytt hvert 15. sekund (skanner, antall, overvåking)
            while !Task.isCancelled {
                await loadLibraries()
                try? await Task.sleep(for: .seconds(15))
            }
        }
        .task { await loadHealth() }
        .onChange(of: libs == nil) { _, _ in consumeQuery() }
        .onAppear { consumeQuery() }
        .sheet(item: $edit) { target in
            MSBLibrarySheet(library: target.library, onClose: { edit = nil }) {
                edit = nil
                model.libraryVersion += 1
                Task { await loadLibraries() }
            }
            .environment(model)
            .environment(router)
        }
        .sheet(item: $drawer) { kind in
            MSBHealthDrawer(kind: kind, health: health, onClose: { drawer = nil }) { action in
                drawer = nil
                switch action {
                case .fix(let id): router.open(item: id, action: .identify)
                case .tmdb: router.openSettings(.metadata, query: [URLQueryItem(name: "til", value: "kilder")])
                }
            }
        }
        .sheet(item: $deleting) { lib in
            MacDeleteLibraryDialog(name: lib.name, onCancel: { deleting = nil }) {
                deleting = nil
                act("Biblioteket er slettet") { try await $0.macDeleteLibrary(lib.id) }
                model.libraryVersion += 1
            }
        }
    }

    // MARK: Data

    private func loadLibraries() async {
        do {
            libs = try await model.api.msbAdminLibraries()
            libsError = nil
        } catch is CancellationError {
        } catch {
            libsError = error.localizedDescription
        }
    }

    private func loadHealth() async {
        health = try? await model.api.msbLibraryHealth()
    }

    /// `?rediger=<id>` fra «Rediger …» i bibliotekmenyen, `?vis=` for helsen.
    private func consumeQuery() {
        if let vis = router.msbQueryValue("vis", for: .biblioteker), let kind = MSBHealthKind(rawValue: vis) {
            drawer = kind
            router.msbClearQuery(for: .biblioteker)
        }
        if let id = router.msbQueryValue("rediger", for: .biblioteker), let libs {
            if let lib = libs.libraries.first(where: { $0.id == id }) { edit = .edit(lib) }
            router.msbClearQuery(for: .biblioteker)
        }
    }

    private func act(_ ok: String, _ work: @escaping (APIClient) async throws -> Void) {
        let api = model.api
        Task {
            do {
                try await work(api)
                router.show(ok, tone: .success)
                await loadLibraries()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    /// Skanning: melding med en gang, aktiviteten i toppfeltet spør med en gang (`pokeActivity`).
    private func scan(_ text: String, _ work: @escaping (APIClient) async throws -> Void) {
        let api = model.api
        Task {
            do {
                try await work(api)
                router.show("\(text) …", tone: .info)
                router.activityPoke += 1
                await loadLibraries()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    private func scanAll() {
        scan("Skanner alle biblioteker") { try await $0.msbScanAll() }
    }

    private func moveLibrary(_ from: String, _ to: String) {
        guard var current = libs, let a = current.libraries.firstIndex(where: { $0.id == from }),
              let b = current.libraries.firstIndex(where: { $0.id == to }), a != b else { return }
        let lib = current.libraries.remove(at: a)
        current.libraries.insert(lib, at: b)
        libs = current
    }

    private func saveOrder() {
        overId = nil
        guard let ids = libs?.libraries.map(\.id) else { return }
        let pairs = [MSBPair(key: "libraryOrder", value: .array(ids.map { MSBJSON.string($0) }))]
        let api = model.api
        Task {
            do {
                if let form { try await form.patchNow(pairs) } else { _ = try await api.msbJSON("PATCH", "/api/settings", body: MSBJSON.object(pairs)) }
                router.show("Rekkefølgen er lagret", tone: .success)
                model.libraryVersion += 1
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    // MARK: Bibliotekene dine

    @ViewBuilder
    private var librariesSection: some View {
        MacSettingsGroup(title: "Bibliotekene dine", description: "Dra i håndtaket for å endre rekkefølgen i menyen.",
                         aside: libs.map { "\($0.libraries.count)" }) {
            if let libsError, libs == nil {
                MacSettingsEmpty(title: "Kunne ikke hente bibliotekene", message: libsError)
            } else if let libs {
                if libs.libraries.isEmpty {
                    MacSettingsEmpty(title: "Ingen biblioteker ennå", message: "Legg til en mappe med filmer eller serier for å komme i gang.")
                } else {
                    ForEach(libs.libraries) { lib in
                        libraryRow(lib)
                    }
                }
                if !jf && libs.trash > 0 {
                    MSBNote(tone: .amber,
                            text: Text("\(libs.trash)").font(.webMono(WebUI.fsSmall)) + Text(libs.trash == 1 ? " fil mangler" : " filer mangler")
                                + Text(" på disken og ligger i papirkurven.")) {
                        Button("Tøm papirkurven") { act("Papirkurven er tømt") { try await $0.msbEmptyAllTrash() } }
                            .buttonStyle(.webSmall)
                    }
                    .msbNoteRow()
                }
            } else {
                MacSettingsEmpty(title: "Laster …")
            }
        }
    }

    private func libraryRow(_ x: MSBAdminLibrary) -> some View {
        HStack(alignment: .center, spacing: 16) {
            MSBDragHandle()
                .onDrag {
                    dragId = x.id
                    return NSItemProvider(object: x.id as NSString)
                }
                .help("Flytt \(x.name)")
                .accessibilityLabel("Flytt \(x.name)")
            Image(systemName: x.isShows ? "tv" : "film")
                .font(.system(size: 18))
                .foregroundStyle(WebUI.accentLight)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.accentBase.opacity(0.14)))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                MacSettingsFlow(spacing: 8) {
                    Text(x.name).font(.web(WebUI.fsBody, .medium)).foregroundStyle(WebUI.text)
                    if let pill = monitorPill(x) {
                        MacAPill(text: pill.text, tone: pill.tone).help(pill.help ?? "")
                    }
                    if x.trash > 0 { MacAPill(text: "\(x.trash) i papirkurven", tone: .amber) }
                    if let status = x.refreshStatus, status != "Idle" { MacAPill(text: "Skanner", tone: .blue) }
                }
                Text(meta(x))
                    .font(.web(WebUI.fsSmall))
                    .monospacedDigit()
                    .foregroundStyle(WebUI.text2)
                Text(x.paths.joined(separator: "  ·  "))
                    .font(.webMono(WebUI.fsCaption, medium: false))
                    .foregroundStyle(WebUI.text3)
                    .lineLimit(1)
                    .truncationMode(.tail)
                    .help(x.paths.joined(separator: "\n"))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 2) {
                MSBIconButton(systemImage: "viewfinder", label: "Skann") {
                    scan("Skanner \(x.name)") { try await $0.macScanLibrary(x.id, full: false) }
                }
                MSBIconButton(systemImage: "arrow.clockwise", label: "Oppdater metadata") {
                    act("Oppdaterer metadata for \(x.name)") { try await $0.macRefreshLibraryMetadata(x.id) }
                }
                MSBIconButton(systemImage: "wand.and.stars", label: "Analyser (markører og forhåndsvisninger)") {
                    act("Analyserer \(x.name)") { try await $0.macAnalyzeLibrary(x.id) }
                }
                MSBIconButton(systemImage: "pencil", label: "Rediger") { edit = .edit(x) }
                MSBIconButton(systemImage: "trash", label: "Slett") { deleting = x }
            }
        }
        .padding(.leading, 12)
        .padding(.trailing, 16)
        .padding(.vertical, 16)
        .opacity(dragId == x.id ? 0.5 : 1)
        .overlay(alignment: .top) {
            if overId == x.id && dragId != nil && dragId != x.id {
                Rectangle().fill(WebUI.accent).frame(height: 2)
            }
        }
        .contentShape(Rectangle())
        .onDrop(of: [UTType.text], delegate: MSBReorderDropDelegate(target: x.id, dragging: $dragId,
                                                                     move: { from, to in
                                                                         overId = to
                                                                         moveLibrary(from, to)
                                                                     },
                                                                     onDrop: saveOrder))
    }

    private func meta(_ x: MSBAdminLibrary) -> String {
        var text = "\(MSBFormat.number(x.itemCount)) \(x.isShows ? "serier" : "filmer")"
        if let files = x.files { text += " · \(MSBFormat.number(files)) filer" }
        if let size = x.sizeBytes, size > 0 { text += " · \(MSBFormat.bytes(size))" }
        text += " · skannet " + (x.lastScanAt != nil ? MSBFormat.dateTime(x.lastScanAt) : (jf ? "–" : "aldri"))
        return text
    }

    private func monitorPill(_ x: MSBAdminLibrary) -> (text: String, tone: MacAPill.Tone, help: String?)? {
        let ms = x.monitors
        guard !ms.isEmpty else { return nil }
        if let bad = ms.first(where: { $0.status == "unsupported" || $0.status == "error" }) {
            return ("Overvåking: \(bad.status == "error" ? "feil" : "støttes ikke")", .amber, bad.message)
        }
        if ms.allSatisfy({ $0.status == "active" }) {
            guard let poll = ms.first(where: { $0.mode == "poll" }) else { return ("Overvåkes", .green, nil) }
            return ("Overvåkes (sjekkes \(MSBFormat.every(poll.pollSec ?? 60)))", .green,
                    "\(poll.reason ?? "Nettverksdisk"): Jellyfin får ikke beskjed om endringer her. Skjold sjekker mappene og skanner bare det som er nytt.")
        }
        return nil
    }

    // MARK: Automatisk skanning

    private func autoScanSection(_ st: MSBAutoScanStatus) -> some View {
        let enabled = st.enabled ?? false
        let watching = st.watching ?? 0
        let text = !enabled
            ? "Automatisk skanning er av – nye filer kommer bare inn når du skanner selv."
            : watching > 0
                ? "Overvåker \(watching) \(watching == 1 ? "mappe" : "mapper") – sjekker \(MSBFormat.every(st.pollSec ?? 60))"
                : "Jellyfin følger med på mappene selv (lokale disker)."
        return MacSettingsGroup(title: "Automatisk skanning",
                                description: "Nye filmer og episoder kommer inn av seg selv, vanligvis innen et par minutter.") {
            MacSettingsRow(title: "Overvåking",
                           detail: "Mapper på Unraid-shares, nettverksdisker og mapper montert inn i en container sjekkes av Skjold, fordi Jellyfin ikke får beskjed om endringer der.") {
                valueText(text)
            }
            if enabled {
                MacSettingsRow(title: "Sist funnet") {
                    valueText(st.lastFound.map { "\($0.name ?? "") (\(MacAgo.text($0.at)))" } ?? "Ingenting nytt siden serveren startet")
                }
                MacSettingsRow(title: "Neste fulle skanning", detail: "Alt skannes som sikring med jevne mellomrom, i tilfelle noe ble oversett.") {
                    valueText(st.nextFullScanAt.map { "\(MSBFormat.when($0)) (hver \(st.fullScanHours ?? 24). time)" } ?? "Av – slå på «Skann jevnlig» under")
                }
            }
            if let last = st.lastScan {
                MacSettingsRow(title: "Siste skanning") {
                    valueText("\(last.summary ?? "") (\(MacAgo.text(last.at)))")
                }
            }
        }
    }

    private func valueText(_ text: String) -> some View {
        Text(text)
            .font(.web(WebUI.fsSmall))
            .monospacedDigit()
            .foregroundStyle(WebUI.text2)
            .multilineTextAlignment(.trailing)
            .frame(maxWidth: 420, alignment: .trailing)
            .fixedSize(horizontal: false, vertical: true)
    }

    // MARK: Helse

    private var healthSection: some View {
        MacSettingsGroup(title: "Helse") {
            healthRow(health?.unmatched?.count, "Uten treff", "Elementer som mangler metadata – velg riktig tittel.", .umatchede)
            healthRow(health?.pending?.count, "Venter på metadata",
                      health?.pending?.tmdb == false ? "TMDB-nøkkelen mangler." : "Hentes ved neste skanning.", .matcher)
            healthRow(health?.troubleshooting?.count, "Mapper å se på", "Mapper uten årstall eller id gir oftere feil treff.", .feilsoking)
        }
    }

    private func healthRow(_ n: Int?, _ title: String, _ help: String, _ kind: MSBHealthKind) -> some View {
        MacSettingsRow(title: title, detail: help) {
            Text(n.map(String.init) ?? "–")
                .font(.web(WebUI.fsHeadline))
                .monospacedDigit()
                .foregroundStyle((n ?? 0) > 0 ? WebUI.text : WebUI.text3)
                .frame(minWidth: 32, alignment: .trailing)
            Button("Vis") { drawer = kind }
                .buttonStyle(.webSmall)
                .disabled(n == nil)
        }
    }

    // MARK: Skanning (skjemaet)

    @ViewBuilder
    private var formSection: some View {
        if let form {
            if let error = form.error, !form.loaded {
                MSBErrorBox(message: error) { Task { await form.load() } }
            } else if !form.loaded {
                MSBLoadingCard()
            } else {
                scanningGroup(form).macDraftForm(form)
            }
        }
    }

    private static let intervals: [(value: Int, label: String)] = [1, 2, 3, 6, 12, 24, 48].map { n in
        (n, n == 1 ? "Hver time" : n < 24 ? "Hver \(n). time" : n == 24 ? "Hver dag" : "Annenhver dag")
    }

    private func scanningGroup(_ f: MSBSettingsForm) -> some View {
        let jf = self.jf
        let autoScan = f.bool("libraryAutoScan")
        let hours = f.int("libraryScanIntervalHours")
        return MacSettingsGroup(title: "Skanning") {
            MacSettingsRow(title: "Skann biblioteker automatisk",
                           detail: jf
                               ? "Nye filer kommer inn av seg selv, som i Plex. Unraid-shares, nettverksdisker og mapper i Docker sjekker Skjold hvert minutt."
                               : "Skanner når filer legges til, flyttes eller slettes. Nettverksdisker varsler ikke – bruk jevnlig skanning for dem.") {
                WebSwitch(isOn: f.boolBinding("libraryAutoScan"), label: "Skann biblioteker automatisk")
            }
            if autoScan {
                MacSettingsRow(title: "Skann bare mappen som endret seg",
                               detail: "Når en endring oppdages, skannes bare mappen som endret seg – nye filmer og episoder kommer inn med en gang.",
                               disabledReason: jf ? nil : "Gjelder Jellyfin-motoren. Den innebygde skanneren leser bare nye og endrede filer.") {
                    WebSwitch(isOn: f.boolBinding("partialScan"), label: "Skann bare mappen som endret seg")
                        .disabled(!jf)
                }
            }
            if advanced {
                MacSettingsRow(title: "Forsinkelse før skanning", detail: "Hvor lenge serveren venter etter siste endring, så kopier kan bli ferdige.") {
                    MSBNumberField(label: "Forsinkelse før skanning", int: f.intBinding("libraryMonitorDelaySec", 60), min: 5, max: 3600, unit: "sekunder")
                }
            }
            MacSettingsRow(title: "Skann jevnlig", detail: "Finner endringer som overvåkingen ikke ser.") {
                if hours > 0 {
                    WebSelect(label: "Hvor ofte", value: f.intBinding("libraryScanIntervalHours"), options: Self.intervals)
                }
                WebSwitch(isOn: Binding(get: { hours > 0 }, set: { f.set("libraryScanIntervalHours", .number($0 ? 6 : 0)) }), label: "Skann jevnlig")
            }
            MacSettingsRow(title: "Tøm papirkurven etter skanning",
                           detail: "Av: filer som mangler, beholdes til du tømmer papirkurven. Frakoblede disker tømmes aldri automatisk.",
                           disabledReason: jf ? "\(msbJF) fjerner Jellyfin manglende filer selv." : nil) {
                WebSwitch(isOn: f.boolBinding("libraryEmptyTrash"), label: "Tøm papirkurven etter skanning")
                    .disabled(jf)
            }
            MacSettingsRow(title: "Tillat sletting av media", detail: "Administratorer kan slette filer fra disken via «…»-menyen. Kan ikke angres.") {
                WebSwitch(isOn: f.boolBinding("allowMediaDeletion"), label: "Tillat sletting av media")
            }
            if advanced {
                MacSettingsRow(title: "Rydd i katalogen", detail: "Tømmer papirkurven, rydder bufferen og optimaliserer databasen nå.") {
                    Button {
                        act("Katalogvedlikehold er startet") { try await $0.msbCatalogMaintenance() }
                    } label: {
                        Label("Rydd nå", systemImage: "wand.and.stars")
                    }
                    .buttonStyle(.web)
                }
            }
        }
    }
}

// MARK: - Helsen (HealthDrawer)

private enum MSBHealthAction {
    case fix(String)
    case tmdb
}

private struct MSBHealthDrawer: View {
    let kind: MSBHealthKind
    let health: MSBLibraryHealth?
    let onClose: () -> Void
    let onAction: (MSBHealthAction) -> Void

    var body: some View {
        MSBDrawer(kind.title, onClose: onClose) {
            if let health {
                switch kind {
                case .umatchede:
                    list(health.unmatched?.items ?? [], empty: "Alle elementer har treff")
                case .matcher:
                    pending(health.pending)
                case .feilsoking:
                    (Text("Gi mappene navn som ") + Text("Tittel (2019)").font(.webMono(WebUI.fsSmall, medium: false))
                        + Text(" eller ") + Text("Tittel (2019) {tmdb-12345}").font(.webMono(WebUI.fsSmall, medium: false)) + Text("."))
                        .font(.web(WebUI.fsSmall))
                        .foregroundStyle(WebUI.text2)
                        .fixedSize(horizontal: false, vertical: true)
                    list(health.troubleshooting?.items ?? [], empty: "Ingen mapper å se på")
                }
            } else {
                MSBLoadingCard()
            }
        }
    }

    @ViewBuilder
    private func pending(_ p: MSBLibraryHealth.Pending?) -> some View {
        let count = p?.count ?? 0
        VStack(alignment: .leading, spacing: 16) {
            Text(count > 0
                 ? (p?.tmdb == false
                    ? "\(count) elementer venter på metadata. Legg inn en TMDB-nøkkel under Metadata og plugins."
                    : "\(count) elementer venter på metadata. De hentes ved neste skanning eller med «Oppdater metadata».")
                 : "Ingen elementer venter på metadata.")
                .font(.web(WebUI.fsBody))
                .foregroundStyle(WebUI.text2)
                .fixedSize(horizontal: false, vertical: true)
            if p?.tmdb == false {
                Button("Sett opp TMDB") { onAction(.tmdb) }.buttonStyle(.webSmall)
            }
        }
    }

    private func list(_ items: [MSBHealthItem], empty: String) -> some View {
        MacSettingsGroup {
            if items.isEmpty {
                MacSettingsEmpty(title: empty)
            } else {
                ForEach(items) { i in
                    MSBRow {
                        Text(i.title ?? i.id)
                        if let year = i.year { Text("(\(String(year)))").foregroundStyle(WebUI.text3).monospacedDigit() }
                        MacAPill(text: i.type == "show" ? "Serie" : "Film")
                    } help: {
                        if let path = i.path {
                            Text(path).font(.webMono(WebUI.fsCaption, medium: false)).textSelection(.enabled)
                        }
                    } control: {
                        Button("Fiks treff") { onAction(.fix(i.id)) }.buttonStyle(.webSmall)
                    }
                }
            }
        }
    }
}

// MARK: - Legg til / rediger bibliotek (LibrarySheet)

private struct MSBLibrarySheet: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let library: MSBAdminLibrary?
    let onClose: () -> Void
    let onSaved: () -> Void
    @State private var name: String
    @State private var type: String
    @State private var paths: [String]
    @State private var browse = false
    @State private var busy = false

    init(library: MSBAdminLibrary?, onClose: @escaping () -> Void, onSaved: @escaping () -> Void) {
        self.library = library
        self.onClose = onClose
        self.onSaved = onSaved
        _name = State(initialValue: library?.name ?? "")
        _type = State(initialValue: library?.type ?? "movies")
        _paths = State(initialValue: library?.paths ?? [])
    }

    var body: some View {
        MSBSheet(library.map { "Rediger \($0.name)" } ?? "Legg til bibliotek", systemImage: "books.vertical", onClose: onClose) {
            WebFieldGroup(label: "Type", hint: library == nil ? nil : "Typen kan ikke endres etterpå.") {
                if let library {
                    Text(library.isShows ? "Serier" : "Filmer").font(.web(WebUI.fsBody))
                } else {
                    WebSeg(value: $type, options: [("movies", "Filmer"), ("shows", "Serier")])
                }
            }
            WebFieldGroup(label: "Navn") {
                WebTextField(label: "Navn", text: $name, prompt: type == "shows" ? "Serier" : "Filmer", width: nil)
            }
            WebFieldGroup(label: "Mapper") {
                MacSettingsGroup {
                    if paths.isEmpty {
                        MacSettingsRow(title: "Ingen mapper ennå")
                    }
                    ForEach(paths, id: \.self) { p in
                        HStack(spacing: 12) {
                            Text(p)
                                .font(.webMono(WebUI.fsSmall, medium: false))
                                .foregroundStyle(WebUI.text)
                                .lineLimit(2)
                                .truncationMode(.middle)
                                .frame(maxWidth: .infinity, alignment: .leading)
                            MSBIconButton(systemImage: "xmark", label: "Fjern \(p)") { paths.removeAll { $0 == p } }
                        }
                        .padding(.leading, 20)
                        .padding(.trailing, 12)
                        .padding(.vertical, 10)
                    }
                }
                Button { browse = true } label: { Label("Legg til mappe", systemImage: "plus") }
                    .buttonStyle(.webSmall)
                    .padding(.top, 4)
            }
        } footer: {
            Button("Avbryt", action: onClose).buttonStyle(.web)
            Button(busy ? "Lagrer …" : library == nil ? "Legg til" : "Lagre endringer") { save() }
                .buttonStyle(.webPrimary)
                .disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty || paths.isEmpty)
        }
        .sheet(isPresented: $browse) {
            MSBFolderBrowser(initial: paths.last) { p in
                if !paths.contains(p) { paths.append(p) }
            }
            .environment(model)
        }
    }

    private func save() {
        busy = true
        let api = model.api
        let newName = name, newType = type, newPaths = paths, existing = library
        Task {
            defer { busy = false }
            do {
                if let existing {
                    try await api.msbUpdateLibrary(existing.id, name: newName, paths: newPaths)
                } else {
                    try await api.msbCreateLibrary(name: newName, type: newType, paths: newPaths)
                }
                router.show(existing != nil ? "Biblioteket er oppdatert" : "Biblioteket er lagt til – skanningen har startet", tone: .success)
                if existing == nil { router.activityPoke += 1 }
                onSaved()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}

// MARK: - Velg mappe (FolderBrowser.tsx)

/// Bla i mappene på serveren gjennom /api/fs og velg én (samme modell som oppsettveiviseren).
struct MSBFolderBrowser: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var browser: SetupFolderBrowserModel
    let onPick: (String) -> Void

    init(initial: String?, onPick: @escaping (String) -> Void) {
        _browser = State(initialValue: SetupFolderBrowserModel(initial: initial))
        self.onPick = onPick
    }

    var body: some View {
        WebDialog("Velg mappe", systemImage: "folder", width: 560, onClose: { dismiss() }) {
            HStack(spacing: 8) {
                WebTextField(label: "Sti", text: $browser.manual, width: nil, mono: true, onSubmit: { browser.go() })
                Button("Gå") { browser.go() }.buttonStyle(.webSmall)
            }
            if let error = browser.error {
                HStack(spacing: 8) {
                    WebErrorLine(text: error)
                    Spacer(minLength: 0)
                    Button("Prøv igjen") { Task { await browser.load(model.api) } }.buttonStyle(.webSmall)
                }
            }
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    if let listing = browser.listing {
                        if let parent = listing.parent {
                            MSBFolderRow(title: "..", systemImage: "arrow.turn.left.up") { browser.open(parent) }
                        }
                        if listing.dirs.isEmpty {
                            Text("Ingen undermapper")
                                .font(.web(WebUI.fsSmall))
                                .foregroundStyle(WebUI.text2)
                                .padding(12)
                        }
                        ForEach(listing.dirs, id: \.self) { dir in
                            MSBFolderRow(title: SetupFolderListing.name(dir), systemImage: "folder") { browser.openChild(dir) }
                        }
                    } else if browser.loading {
                        ProgressView().controlSize(.small).frame(maxWidth: .infinity).padding(20)
                    }
                }
            }
            .frame(height: 340)
        } footer: {
            Button("Avbryt") { dismiss() }.buttonStyle(.web)
            Button("Velg denne mappen") {
                if let listing = browser.listing {
                    onPick(listing.path)
                    dismiss()
                }
            }
            .buttonStyle(.webPrimary)
            .disabled(browser.listing == nil)
        }
        .environment(\.colorScheme, .dark)
        .task(id: browser.path) { await browser.load(model.api) }
    }
}

private struct MSBFolderRow: View {
    let title: String
    let systemImage: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: systemImage).font(.system(size: 15)).foregroundStyle(WebUI.text2).frame(width: 20)
                Text(title).font(.web(WebUI.fsControl)).foregroundStyle(WebUI.text).lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .frame(height: 38)
            .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(hovering ? WebUI.fillHover : Color.clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
    }
}
#endif
