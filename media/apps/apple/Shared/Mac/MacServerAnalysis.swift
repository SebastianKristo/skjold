#if os(macOS)
import SwiftUI
import AppKit

// Innstillinger › Server › «Intro og forhåndsbilder» på Mac, som web/src/pages/settings/AnalysisPage.tsx: når intro,
// rulletekst og forhåndsbilder i tidslinjen (trickplay) lages, jobbene med status og «Sist kjørt», oversikten med tall,
// siste feil og listen over serier – og knapper for å starte jobbene selv. Samme API-kall som webklienten
// (docs/API.md: `GET /api/admin/analysis`, `POST /api/admin/analysis/run`, `GET /api/admin/markers`).

// MARK: - API

/// `GET /api/admin/analysis`. `supported: false` (med `reason`) med den innebygde motoren eller når Jellyfin ikke er klar.
struct MSEAnalysis: Decodable, Sendable {
    struct Modes: Decodable, Sendable {
        var intro: String
        var credits: String
        var trickplay: String

        enum CodingKeys: String, CodingKey { case intro, credits, trickplay }

        init() {
            intro = "scheduledAndAdded"
            credits = "scheduledAndAdded"
            trickplay = "scheduledAndAdded"
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            intro = c.value(.intro, "scheduledAndAdded")
            credits = c.value(.credits, "scheduledAndAdded")
            trickplay = c.value(.trickplay, "scheduledAndAdded")
        }
    }

    struct Show: Decodable, Identifiable, Sendable {
        var id: String
        var title: String
        var episodes: Int
        var intro: Int
        var credits: Int
        var manual: Int
        var analysed: Int
        var trickplay: Int
        var error: String?

        enum CodingKeys: String, CodingKey { case id, title, episodes, intro, credits, manual, analysed, trickplay, error }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            title = c.value(.title, "")
            episodes = c.value(.episodes, 0)
            intro = c.value(.intro, 0)
            credits = c.value(.credits, 0)
            manual = c.value(.manual, 0)
            analysed = c.value(.analysed, 0)
            trickplay = c.value(.trickplay, 0)
            error = c.optional(.error)
        }
    }

    struct Movies: Decodable, Sendable {
        var total: Int
        var trickplay: Int
        var credits: Int

        enum CodingKeys: String, CodingKey { case total, trickplay, credits }

        init() {
            total = 0
            trickplay = 0
            credits = 0
        }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            total = c.value(.total, 0)
            trickplay = c.value(.trickplay, 0)
            credits = c.value(.credits, 0)
        }
    }

    /// Tellingen av episoder og filmer går i bakgrunnen (kan ta litt tid på store biblioteker).
    struct Coverage: Decodable, Sendable {
        var loading: Bool
        var refreshing: Bool
        var at: String?
        var error: String?

        enum CodingKeys: String, CodingKey { case loading, refreshing, at, error }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            loading = c.value(.loading, false)
            refreshing = c.value(.refreshing, false)
            at = c.optional(.at)
            error = c.optional(.error)
        }
    }

    struct QueueEntry: Decodable, Identifiable, Sendable {
        var id: String
        var title: String
        var status: String
        var progress: Double

        enum CodingKeys: String, CodingKey { case id, title, status, progress }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = c.value(.id, UUID().uuidString)
            title = c.value(.title, "")
            status = c.value(.status, "queued")
            progress = c.value(.progress, 0)
        }
    }

    struct Failure: Decodable, Identifiable, Sendable {
        var label: String
        var message: String
        var at: String

        var id: String { "\(label)-\(at)" }

        enum CodingKeys: String, CodingKey { case label, message, at }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            label = c.value(.label, "")
            message = c.value(.message, "")
            at = c.value(.at, "")
        }
    }

    var supported: Bool
    var reason: String?
    var modes: Modes
    var shows: [Show]
    var movies: Movies
    var coverage: Coverage?
    var tasks: [MSEAnalysisTask]
    var queue: [QueueEntry]
    var failures: [Failure]

    enum CodingKeys: String, CodingKey { case supported, reason, modes, shows, movies, coverage, tasks, queue, failures }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        supported = c.value(.supported, false)
        reason = c.optional(.reason)
        modes = c.value(.modes, Modes())
        shows = (c.optional(.shows) as LenientList<Show>?)?.values ?? []
        movies = c.value(.movies, Movies())
        coverage = c.optional(.coverage)
        tasks = (c.optional(.tasks) as LenientList<MSEAnalysisTask>?)?.values ?? []
        queue = (c.optional(.queue) as LenientList<QueueEntry>?)?.values ?? []
        failures = (c.optional(.failures) as LenientList<Failure>?)?.values ?? []
    }
}

/// En planlagt oppgave i Jellyfin (`tasks` i oversikten): forhåndsbilder eller markører.
struct MSEAnalysisTask: Decodable, Identifiable, Sendable {
    var id: String
    var kind: String
    var name: String
    var state: String
    var progress: Double?
    var lastStatus: String?
    var lastEnd: String?
    var lastError: String?

    enum CodingKeys: String, CodingKey { case id, kind, name, state, progress, lastStatus, lastEnd, lastError }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = c.value(.id, UUID().uuidString)
        kind = c.value(.kind, "")
        name = c.value(.name, "")
        state = c.value(.state, "idle")
        progress = c.optional(.progress)
        lastStatus = c.optional(.lastStatus)
        lastEnd = c.optional(.lastEnd)
        lastError = c.optional(.lastError)
    }
}

/// Svaret på `POST /api/admin/analysis/run`. For én serie kommer bare `queued`, `episodes` og `disabled`;
/// «Finn intro og rulletekst» for alt gir hele `MarkerRun`. Forhåndsbilder gir `started`.
struct MSEMarkerRun: Decodable, Sendable {
    /// Sesonger lagt i kø nå.
    var queued: Int?
    var episodes: Int?
    /// Nye, endrede eller ikke analysert.
    var fresh: Int?
    /// Analysert før, men mangler intro eller rulletekst: prøves på nytt (én gang).
    var retry: Int?
    var retryEpisodes: Int?
    /// Står allerede i kø.
    var inQueue: Int?
    /// Prøvd på nytt uten funn: tas bare med `force`.
    var exhausted: Int?
    var exhaustedEpisodes: Int?
    /// Feilet de siste seks timene (tas med `force`).
    var failedRecently: Int?
    /// Intro- og rulletekstmarkører står på «Aldri».
    var disabled: Bool?
    var started: String?

    enum CodingKeys: String, CodingKey {
        case queued, episodes, fresh, retry, retryEpisodes, inQueue, exhausted, exhaustedEpisodes, failedRecently, disabled, started
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        queued = c.optional(.queued)
        episodes = c.optional(.episodes)
        fresh = c.optional(.fresh)
        retry = c.optional(.retry)
        retryEpisodes = c.optional(.retryEpisodes)
        inQueue = c.optional(.inQueue)
        exhausted = c.optional(.exhausted)
        exhaustedEpisodes = c.optional(.exhaustedEpisodes)
        failedRecently = c.optional(.failedRecently)
        disabled = c.optional(.disabled)
        started = c.optional(.started)
    }
}

/// `GET /api/admin/markers` (dekningen av hopp-over-markører med den innebygde motoren).
struct MSEMarkersOverview: Decodable, Sendable {
    struct Show: Decodable, Identifiable, Sendable {
        var id: String
        var title: String
        var episodes: Int
        var intro: Int
        var credits: Int
        var manual: Int
        var analysed: Int

        enum CodingKeys: String, CodingKey { case id, title, episodes, intro, credits, manual, analysed }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            title = c.value(.title, "")
            episodes = c.value(.episodes, 0)
            intro = c.value(.intro, 0)
            credits = c.value(.credits, 0)
            manual = c.value(.manual, 0)
            analysed = c.value(.analysed, 0)
        }
    }

    struct Movies: Decodable, Sendable {
        var total: Int
        var credits: Int

        enum CodingKeys: String, CodingKey { case total, credits }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            total = c.value(.total, 0)
            credits = c.value(.credits, 0)
        }
    }

    var supported: Bool
    var reason: String?
    var overrides: Int?
    var shows: [Show]
    var movies: Movies?

    enum CodingKeys: String, CodingKey { case supported, reason, overrides, shows, movies }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        supported = c.value(.supported, false)
        reason = c.optional(.reason)
        overrides = c.optional(.overrides)
        shows = (c.optional(.shows) as LenientList<Show>?)?.values ?? []
        movies = c.optional(.movies)
    }
}

/// Feltene i `GET /api/settings` som siden bruker.
struct MSEAnalysisSettings: Decodable, Sendable {
    var trickplayMode: String?
    var introMarkersMode: String?
    var creditsMarkersMode: String?
    var engineMode: String?

    enum CodingKeys: String, CodingKey { case trickplayMode, introMarkersMode, creditsMarkersMode, engineMode }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        trickplayMode = c.optional(.trickplayMode)
        introMarkersMode = c.optional(.introMarkersMode)
        creditsMarkersMode = c.optional(.creditsMarkersMode)
        engineMode = c.optional(.engineMode)
    }
}

/// Motoren fra `GET /api/admin/system` (reserve når innstillingene ikke har `engineMode`).
private struct MSESystemInfo: Decodable {
    struct Engine: Decodable { var mode: String? }
    var engine: Engine?
}

private struct MSERunBody: Encodable {
    var what: String
    var itemId: String?
    var force: Bool?
}

extension APIClient {
    func mseAnalysis() async throws -> MSEAnalysis {
        try await get("/api/admin/analysis")
    }

    /// `what` = «markers» eller «trickplay». `force` tar også sesonger som er prøvd uten funn eller feilet nylig.
    func mseRunAnalysis(what: String, itemId: String?, force: Bool) async throws -> MSEMarkerRun {
        try await send("POST", "/api/admin/analysis/run", body: MSERunBody(what: what, itemId: itemId, force: force ? true : nil))
    }

    func mseMarkers() async throws -> MSEMarkersOverview {
        try await get("/api/admin/markers")
    }

    func mseDetectSegments(_ id: String) async throws {
        try await perform("POST", "/api/items/\(APIClient.pathComponent(id))/detect-segments")
    }

    func mseAnalysisSettings() async throws -> MSEAnalysisSettings {
        try await get("/api/settings")
    }

    func msePatchSettings(_ patch: [String: MacJSON]) async throws {
        try await perform("PATCH", "/api/settings", body: patch)
    }

    func mseEngineMode() async -> String? {
        let system: MSESystemInfo? = try? await get("/api/admin/system")
        return system?.engine?.mode
    }
}

// MARK: - Tekster og formatering

private enum MSEText {
    static let markerOptions: [(value: String, label: String)] = [
        ("never", "Aldri"),
        ("scheduled", "I vedlikeholdsvinduet"),
        ("scheduledAndAdded", "I vinduet og når noe legges til"),
    ]

    static let offText = "Intro- og rulletekstmarkører står på «Aldri» – slå dem på under «Når de lages» øverst."

    /// «Aborted»: Jellyfin startet på nytt midt i jobben (serveren fortsetter den av seg selv). «Cancelled»: stoppet for
    /// hånd eller fordi vedlikeholdsvinduet tok slutt – den fortsetter neste natt.
    static let status: [String: String] = [
        "Completed": "fullført",
        "Failed": "feilet",
        "Cancelled": "stoppet – fortsetter i neste vedlikeholdsvindu",
        "Aborted": "stoppet fordi serveren startet på nytt – fortsetter av seg selv",
    ]

    private static let numberFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.numberStyle = .decimal
        f.maximumFractionDigits = 0
        return f
    }()

    private static let percentFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.numberStyle = .decimal
        f.minimumFractionDigits = 0
        return f
    }()

    /// Tall med mellomrom som tusenskille (`toLocaleString('nb-NO')`).
    static func number(_ n: Int) -> String {
        numberFormatter.string(from: NSNumber(value: n)) ?? "\(n)"
    }

    /// Jobbens fremdrift: én desimal under 10 % (med tusenvis av titler går den sakte forbi 0 %).
    static func percent(_ p: Double) -> String {
        percentFormatter.maximumFractionDigits = p < 0.1 ? 1 : 0
        return "\(percentFormatter.string(from: NSNumber(value: p * 100)) ?? "\(Int(p * 100))") %"
    }

    static func pct(_ a: Int, _ b: Int) -> Int {
        b > 0 ? Int((Double(a) / Double(b) * 100).rounded()) : 0
    }

    static func seasons(_ n: Int) -> String { "\(number(n)) \(n == 1 ? "sesong" : "sesonger")" }
    static func episodes(_ n: Int) -> String { "\(number(n)) \(n == 1 ? "episode" : "episoder")" }
    static func cap(_ t: String) -> String { t.prefix(1).uppercased() + t.dropFirst() }

    /// Meldingen etter «Finn intro og rulletekst» for alt: hva som ble startet, og hvorfor resten ikke ble det.
    static func markerRun(_ r: MSEMarkerRun) -> (text: String, tone: MacToast.Tone) {
        if r.disabled == true { return (offText, .info) }
        var rest: [String] = []
        if let n = r.inQueue, n > 0 { rest.append("\(seasons(n)) står allerede i kø") }
        if let n = r.exhausted, n > 0 {
            rest.append("\(seasons(n)) (\(episodes(r.exhaustedEpisodes ?? 0))) mangler fortsatt intro eller rulletekst etter et nytt forsøk – trolig har de ingen. «Prøv alle på nytt» analyserer dem likevel")
        }
        if let n = r.failedRecently, n > 0 { rest.append("\(seasons(n)) feilet nylig og prøves igjen om noen timer") }
        let tail = rest.isEmpty ? "" : " \(rest.map(cap).joined(separator: ". "))."
        if let queued = r.queued, queued > 0 {
            var parts: [String] = []
            if let n = r.fresh, n > 0 { parts.append("\(seasons(n)) er nye eller ikke analysert") }
            if let n = r.retry, n > 0 {
                parts.append("\(seasons(n)) med \(episodes(r.retryEpisodes ?? 0)) uten intro eller rulletekst prøves på nytt")
            }
            let detail = parts.isEmpty ? "" : ": \(parts.joined(separator: ", "))"
            return ("Starter analyse av \(seasons(queued)) (\(episodes(r.episodes ?? 0)))\(detail).\(tail)", .success)
        }
        if !rest.isEmpty { return ("Ingenting å starte nå.\(tail)", .info) }
        return ("Alle sesonger er analysert, og ingen episoder mangler intro eller rulletekst.", .info)
    }

    private static let isoFull: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let isoPlain = ISO8601DateFormatter()
    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.setLocalizedDateFormatFromTemplate("dMMM")
        return f
    }()
    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "HH:mm"
        return f
    }()

    /// `formatDateTime` på web: «13. des. 14:05».
    static func dateTime(_ iso: String) -> String {
        guard let date = isoFull.date(from: iso) ?? isoPlain.date(from: iso) else { return iso }
        return "\(dayFormatter.string(from: date)) \(timeFormatter.string(from: date))"
    }

    static func taskLine(_ t: MSEAnalysisTask) -> String {
        if t.state == "running" {
            return "Kjører nå" + (t.progress.map { " – \(percent($0))" } ?? "")
        }
        if let end = t.lastEnd {
            let status = t.lastStatus.map { " (\(Self.status[$0] ?? $0))" } ?? ""
            return "Sist kjørt \(dateTime(end))\(status)"
        }
        return "Har ikke kjørt ennå"
    }
}

// MARK: - Skjemaet («Når de lages»)

/// Utkastet for «Når de lages» (som `useSettingsForm`): lagres med «Lagre endringer» i lagrelinjen (`PATCH /api/settings`).
@MainActor
@Observable
final class MSEAnalysisForm: MacDraftForm {
    struct Values: Equatable {
        var trickplayMode = "scheduledAndAdded"
        var introMarkersMode = "scheduledAndAdded"
        var creditsMarkersMode = "scheduledAndAdded"
    }

    var values = Values()
    private(set) var base = Values()
    private(set) var loaded = false
    private(set) var isSaving = false
    private(set) var loadError: String?
    /// «jellyfin» eller «builtin».
    private(set) var engineMode: String?
    private let model: AppModel
    private let router: MacRouter

    init(model: AppModel, router: MacRouter) {
        self.model = model
        self.router = router
    }

    var isDirty: Bool { loaded && values != base }
    var isJellyfin: Bool { engineMode == "jellyfin" }

    func load() async {
        do {
            let s = try await model.api.mseAnalysisSettings()
            var v = Values()
            v.trickplayMode = s.trickplayMode ?? v.trickplayMode
            v.introMarkersMode = s.introMarkersMode ?? v.introMarkersMode
            v.creditsMarkersMode = s.creditsMarkersMode ?? v.creditsMarkersMode
            if let mode = s.engineMode {
                engineMode = mode
            } else {
                engineMode = await model.api.mseEngineMode()
            }
            values = v
            base = v
            loaded = true
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
    }

    func save() async {
        var patch: [String: MacJSON] = [:]
        let v = values, b = base
        if v.trickplayMode != b.trickplayMode { patch["trickplayMode"] = .string(v.trickplayMode) }
        if v.introMarkersMode != b.introMarkersMode { patch["introMarkersMode"] = .string(v.introMarkersMode) }
        if v.creditsMarkersMode != b.creditsMarkersMode { patch["creditsMarkersMode"] = .string(v.creditsMarkersMode) }
        guard !patch.isEmpty else { return }
        isSaving = true
        defer { isSaving = false }
        do {
            try await model.api.msePatchSettings(patch)
            base = v
            router.show("Endringene er lagret", tone: .success)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    func discard() {
        values = base
        router.show("Endringene er forkastet")
    }

    func binding<T>(_ keyPath: WritableKeyPath<Values, T>) -> Binding<T> {
        Binding(get: { self.values[keyPath: keyPath] }, set: { self.values[keyPath: keyPath] = $0 })
    }
}

// MARK: - Siden

private enum MSEFilter: Hashable {
    case alle, intro, trickplay, feil

    static let options: [(value: MSEFilter, label: String)] = [
        (.alle, "Alle"), (.intro, "Mangler intro"), (.trickplay, "Mangler forhåndsbilder"), (.feil, "Feil"),
    ]
}

struct MSEAnalysisPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var form: MSEAnalysisForm?
    @State private var data: MSEAnalysis?
    @State private var loadError: String?
    @State private var loading = false
    @State private var filter: MSEFilter = .alle
    @State private var busy: String?
    /// Siste svar på «Finn intro og rulletekst» for alt (vises under knappen, med «Prøv alle på nytt» når noe ble holdt igjen).
    @State private var lastRun: MSEMarkerRun?
    @State private var coverageOpen = false

    var body: some View {
        MacSettingsPageLayout(page: .intro) {
            Button {
                Task { await reload() }
            } label: {
                Label("Oppdater", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.web)
        } content: {
            settingsSection
            overview
        }
        .task {
            let f = MSEAnalysisForm(model: model, router: router)
            await f.load()
            form = f
        }
        .task {
            // Som `usePoll(…, 5000)`: hvert femte sekund mens appen er i forgrunnen.
            while !Task.isCancelled {
                if data == nil || NSApplication.shared.isActive { await reload() }
                try? await Task.sleep(for: .seconds(5))
            }
        }
        .onAppear {
            // «Vis dekning» direkte (`?vis=markorer` på web)
            if let query = router.settingsQuery, query.page == .intro {
                if query.items.contains(where: { $0.name == "vis" && $0.value == "markorer" }) { coverageOpen = true }
                router.settingsQuery = nil
            }
        }
        .sheet(isPresented: $coverageOpen) {
            MSEMarkersDialog(model: model, router: router)
        }
    }

    private func reload() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            data = try await model.api.mseAnalysis()
            loadError = nil
        } catch {
            if !Task.isCancelled { loadError = error.localizedDescription }
        }
    }

    // MARK: «Når de lages»

    @ViewBuilder
    private var settingsSection: some View {
        if let form, form.loaded {
            MacSettingsGroup(title: "Når de lages",
                             description: "Gjelder alle bibliotekene. «I vedlikeholdsvinduet» følger tidene under Planlagte oppgaver."
                                 + (form.isJellyfin ? "\nLagres i Skjold og overføres til Jellyfin." : "")) {
                MacSettingsRow(title: "Forhåndsvisninger i tidslinjen", detail: "Små bilder når du drar i tidslinjen.") {
                    WebSelect(label: "Forhåndsvisninger i tidslinjen", value: form.binding(\.trickplayMode),
                              options: MSEText.markerOptions, minWidth: 280)
                }
                MacSettingsRow(title: "Intromarkører", detail: "Finner introen så «Hopp over intro» kan vises.") {
                    WebSelect(label: "Intromarkører", value: form.binding(\.introMarkersMode),
                              options: MSEText.markerOptions, minWidth: 280)
                }
                MacSettingsRow(title: "Rulletekstmarkører", detail: "Finner rulleteksten for «Neste episode».") {
                    WebSelect(label: "Rulletekstmarkører", value: form.binding(\.creditsMarkersMode),
                              options: MSEText.markerOptions, minWidth: 280)
                }
                if !form.isJellyfin {
                    MacSettingsRow(title: "Hopp-over-markører", detail: "Lydavtrykk sammenlignet mellom episoder, pluss kapittelnavn.") {
                        Button("Vis dekning") { coverageOpen = true }.buttonStyle(.web)
                    }
                }
            }
            .macDraftForm(form)
        } else if let error = form?.loadError {
            MSEErrorBox(message: error) {
                Task { await form?.load() }
            }
        } else {
            MSELoading()
        }
    }

    // MARK: Oversikten

    @ViewBuilder
    private var overview: some View {
        if let data {
            if !data.supported {
                MacSettingsGroup(title: "Oversikt") {
                    MacSettingsEmpty(title: "Oversikten krever Jellyfin som motor", message: data.reason)
                }
            } else {
                startSection(data)
                summarySection(data)
                if !data.failures.isEmpty {
                    MacSettingsGroup(title: "Siste feil") {
                        ForEach(data.failures) { failure in
                            MSERow {
                                Text(failure.label)
                            } help: {
                                Text(failure.message).foregroundStyle(WebUI.danger)
                            } control: {
                                Text(MSEText.dateTime(failure.at))
                                    .font(.web(WebUI.fsSmall))
                                    .monospacedDigit()
                                    .foregroundStyle(WebUI.text2)
                            }
                        }
                    }
                }
                showsSection(data)
            }
        } else if let loadError {
            MSEErrorBox(message: loadError) { Task { await reload() } }
        } else {
            MSELoading()
        }
    }

    private struct Totals {
        var episodes = 0, intro = 0, credits = 0, trickplay = 0
    }

    private func totals(_ data: MSEAnalysis) -> Totals {
        data.shows.reduce(into: Totals()) { t, s in
            t.episodes += s.episodes
            t.intro += s.intro
            t.credits += s.credits
            t.trickplay += s.trickplay
        }
    }

    private func startSection(_ data: MSEAnalysis) -> some View {
        let trickTask = data.tasks.first { $0.kind == "trickplay" }
        let otherTasks = data.tasks.filter { $0.kind != "trickplay" }
        let running = data.queue.first { $0.status == "running" }
        let waiting = data.queue.filter { $0.status == "queued" }.count
        let t = totals(data)
        let all = t.episodes + data.movies.total
        let heldBack = (lastRun?.exhausted ?? 0) > 0 || (lastRun?.failedRecently ?? 0) > 0
        let off = [
            data.modes.intro == "never" ? "intromarkører" : nil,
            data.modes.credits == "never" ? "rulletekstmarkører" : nil,
            data.modes.trickplay == "never" ? "forhåndsbilder" : nil,
        ].compactMap { $0 }

        return MacSettingsGroup(title: "Start nå") {
            MSERow {
                Text("Finn intro og rulletekst")
            } help: {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Sammenligner lyden i episodene i hver sesong, én sesong om gangen. Tar sesonger som er nye, endret eller ikke analysert, og prøver én gang til der episoder mangler intro eller rulletekst.")
                    if let lastRun {
                        Text(MSEText.markerRun(lastRun).text).foregroundStyle(WebUI.text2)
                    }
                    if let running {
                        Text("\(running.title) – \(Int((running.progress * 100).rounded())) %\(waiting > 0 ? " (\(waiting) til i kø)" : "")")
                            .fontWeight(.semibold)
                            .foregroundStyle(WebUI.text)
                    } else if waiting > 0 {
                        Text("\(waiting) i kø").fontWeight(.semibold).foregroundStyle(WebUI.text)
                    } else {
                        Text("Ingenting i kø akkurat nå.")
                    }
                }
            } control: {
                if heldBack {
                    Button {
                        Task { await start("markers", force: true) }
                    } label: {
                        Label("Prøv alle på nytt", systemImage: "arrow.clockwise")
                    }
                    .buttonStyle(.web)
                    .disabled(busy == "markers:")
                }
                Button {
                    Task { await start("markers") }
                } label: {
                    Label("Start", systemImage: "play.fill")
                }
                .buttonStyle(.web)
                .disabled(busy == "markers:")
            }

            MSERow {
                Text("Lag forhåndsbilder (trickplay)")
            } help: {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Jellyfin lager små bilder for tidslinjen for alt som mangler, fra nøkkelbildene i filen og med lav prioritet. Prosenten gjelder alle filmer og episoder, så den går sakte."
                        + (all > 0 ? " Har forhåndsbilder nå: \(MSEText.number(t.trickplay + data.movies.trickplay)) av \(MSEText.number(all))." : ""))
                    if let trickTask {
                        (Text(MSEText.taskLine(trickTask)).fontWeight(.semibold).foregroundColor(WebUI.text)
                            + Text(trickTask.lastError.map { " · \($0)" } ?? "").foregroundColor(WebUI.danger))
                    } else {
                        Text("Fant ikke oppgaven i Jellyfin.")
                    }
                }
            } control: {
                Button {
                    Task { await start("trickplay") }
                } label: {
                    Label(trickTask?.state == "running" ? "Kjører" : "Start", systemImage: "play.fill")
                }
                .buttonStyle(.web)
                .disabled(busy == "trickplay:" || trickTask?.state == "running")
            }

            ForEach(otherTasks) { task in
                MSERow {
                    Text(task.name)
                } help: {
                    Text(MSEText.taskLine(task)).fontWeight(.semibold).foregroundStyle(WebUI.text)
                }
            }

            if !off.isEmpty {
                MSERow {
                    Text("Slått av")
                } help: {
                    Text("\(off.joined(separator: ", ")) er satt til «Aldri» under «Når de lages» øverst.")
                }
            }
        }
    }

    private func summarySection(_ data: MSEAnalysis) -> some View {
        let t = totals(data)
        return MacSettingsGroup(title: "Oversikt") {
            VStack(alignment: .leading, spacing: 10) {
                if data.coverage?.loading == true {
                    Text("Teller episoder og filmer i Jellyfin … Det kan ta et minutt på store biblioteker. Siden oppdateres av seg selv.")
                        .font(.web(WebUI.fsSmall))
                        .foregroundStyle(WebUI.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let error = data.coverage?.error {
                    Text("Fikk ikke telt episodene: \(error)")
                        .font(.web(WebUI.fsSmall))
                        .foregroundStyle(WebUI.danger)
                        .fixedSize(horizontal: false, vertical: true)
                }
                MacSettingsFlow(spacing: 8) {
                    MacAPill(text: "Episoder med intro: \(t.intro)/\(t.episodes)")
                    MacAPill(text: "Med rulletekst: \(t.credits)/\(t.episodes)")
                    MacAPill(text: "Med forhåndsbilder: \(t.trickplay)/\(t.episodes)")
                    MacAPill(text: "Filmer med forhåndsbilder: \(data.movies.trickplay)/\(data.movies.total)")
                    MacAPill(text: "Filmer med rulletekst: \(data.movies.credits)/\(data.movies.total)")
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 24)
            .padding(.vertical, 18)
        }
    }

    private func filtered(_ data: MSEAnalysis) -> [MSEAnalysis.Show] {
        switch filter {
        case .alle: data.shows
        case .intro: data.shows.filter { $0.intro < $0.episodes }
        case .trickplay: data.shows.filter { $0.trickplay < $0.episodes }
        case .feil: data.shows.filter { ($0.error ?? "").isEmpty == false }
        }
    }

    private func showsSection(_ data: MSEAnalysis) -> some View {
        let shows = filtered(data)
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 16) {
                Text("Serier").font(.web(WebUI.fsSmall, .semibold)).tracking(0.3).foregroundStyle(WebUI.text2)
                Spacer(minLength: 8)
                WebSeg(value: $filter, options: MSEFilter.options)
                    .accessibilityLabel("Vis")
            }
            .padding(.horizontal, 4)
            MacSettingsGroup {
                if shows.isEmpty {
                    MacSettingsEmpty(title: data.coverage?.loading == true ? "Teller serier …"
                        : (data.shows.isEmpty ? "Ingen serier ennå" : "Ingen serier her"))
                } else {
                    ForEach(shows) { show in
                        showRow(show)
                    }
                }
            }
        }
    }

    private func showRow(_ s: MSEAnalysis.Show) -> some View {
        MSERow {
            MSEItemLink(title: s.title) { router.go(.item(s.id)) }
        } help: {
            VStack(alignment: .leading, spacing: 6) {
                MacSettingsFlow(spacing: 16) {
                    MSECoverage(label: "Intro", n: s.intro, total: s.episodes)
                    MSECoverage(label: "Rulletekst", n: s.credits, total: s.episodes)
                    MSECoverage(label: "Forhåndsbilder", n: s.trickplay, total: s.episodes)
                    if s.manual > 0 {
                        Text("\(s.manual) manuelle").monospacedDigit()
                    }
                    if s.analysed < s.episodes {
                        Text("\(s.episodes - s.analysed) ikke analysert").monospacedDigit().foregroundStyle(WebUI.text3)
                    }
                }
                if let error = s.error, !error.isEmpty {
                    Text(error).foregroundStyle(WebUI.danger).fixedSize(horizontal: false, vertical: true)
                }
            }
        } control: {
            Button("Finn intro") {
                Task { await start("markers", itemId: s.id, title: s.title) }
            }
            .buttonStyle(.webSmall)
            .disabled(busy == "markers:\(s.id)")
            Button("Lag forhåndsbilder") {
                Task { await start("trickplay", itemId: s.id, title: s.title) }
            }
            .buttonStyle(.webSmall)
            .disabled(busy == "trickplay:\(s.id)")
        }
    }

    // MARK: Handlinger

    private func start(_ what: String, itemId: String? = nil, title: String? = nil, force: Bool = false) async {
        busy = "\(what):\(itemId ?? "")"
        defer { busy = nil }
        do {
            let r = try await model.api.mseRunAnalysis(what: what, itemId: itemId, force: force)
            if what == "markers", itemId != nil {
                // Én serie: analyseres alltid på nytt fra filene (lagrede lydavtrykk slettes)
                let n = r.queued ?? 0
                let prefix = title.map { "\($0): " } ?? ""
                if r.disabled == true {
                    router.show(MSEText.offText, tone: .info)
                } else if n > 0 {
                    router.show("\(prefix)analyserer \(MSEText.seasons(n)) (\(MSEText.episodes(r.episodes ?? 0))) på nytt", tone: .success)
                } else {
                    router.show("\(prefix)fant ingen episoder å analysere", tone: .info)
                }
            } else if what == "markers" {
                let m = MSEText.markerRun(r)
                lastRun = r
                router.show(m.text, tone: m.tone)
            } else {
                router.show(title.map { "Lager forhåndsbilder for \($0)" } ?? "Jellyfin lager forhåndsbilder for alt som mangler", tone: .success)
            }
            await reload()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - «Hopp-over-markører» (den innebygde motoren)

/// `MarkersDrawer` på web: dekningen av intro og rulletekst per serie, med «Analyser».
private struct MSEMarkersDialog: View {
    let model: AppModel
    let router: MacRouter
    @Environment(\.dismiss) private var dismiss
    @State private var data: MSEMarkersOverview?
    @State private var error: String?

    var body: some View {
        MacDialogShell(title: "Hopp-over-markører", width: 820, height: 640, onClose: { dismiss() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    content
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .macDialogBody()
            }
        }
        .task { await load() }
    }

    private func load() async {
        do {
            data = try await model.api.mseMarkers()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    @ViewBuilder
    private var content: some View {
        if let data {
            if !data.supported {
                MacSettingsGroup {
                    VStack(spacing: 6) {
                        Text("Markørene kommer fra Jellyfin").font(.web(WebUI.fsBody, .semibold))
                        if let reason = data.reason {
                            Text(reason).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).multilineTextAlignment(.center)
                        }
                        Text("Manuelle markører i Skjold: \(data.overrides ?? 0)")
                            .font(.web(WebUI.fsSmall))
                            .monospacedDigit()
                            .foregroundStyle(WebUI.text2)
                            .padding(.top, 6)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
                    .padding(.horizontal, 24)
                }
            } else {
                if let movies = data.movies {
                    MacSettingsFlow(spacing: 8) {
                        MacAPill(text: "Filmer med rulletekst: \(movies.credits)/\(movies.total)")
                    }
                }
                MacSettingsGroup {
                    if data.shows.isEmpty {
                        MacSettingsEmpty(title: "Ingen serier ennå")
                    } else {
                        ForEach(data.shows) { show in
                            MSERow {
                                MSEItemLink(title: show.title) {
                                    dismiss()
                                    router.go(.item(show.id))
                                }
                            } help: {
                                MacSettingsFlow(spacing: 16) {
                                    MSECoverage(label: "Intro", n: show.intro, total: show.episodes)
                                    MSECoverage(label: "Rulletekst", n: show.credits, total: show.episodes)
                                    if show.manual > 0 {
                                        Text("\(show.manual) manuelle").monospacedDigit()
                                    }
                                }
                            } control: {
                                Button("Analyser") {
                                    Task {
                                        do {
                                            try await model.api.mseDetectSegments(show.id)
                                            router.show("Analyserer \(show.title)", tone: .success)
                                        } catch {
                                            router.show(error.localizedDescription, tone: .error)
                                        }
                                    }
                                }
                                .buttonStyle(.webSmall)
                            }
                        }
                    }
                }
            }
        } else if let error {
            MSEErrorBox(message: error) { Task { await load() } }
        } else {
            WebLoader()
        }
    }
}

// MARK: - Byggeklosser

/// `Row` med rik hjelpetekst (fet linje, feil i rødt, dekningsstolper): som `MacSettingsRow`, men med visninger.
private struct MSERow<Title: View, Help: View, Control: View>: View {
    @ViewBuilder var title: Title
    @ViewBuilder var help: Help
    @ViewBuilder var control: Control

    var body: some View {
        HStack(alignment: .center, spacing: 24) {
            VStack(alignment: .leading, spacing: 4) {
                title
                    .font(.web(WebUI.fsBody, .medium))
                    .foregroundStyle(WebUI.text)
                help
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 8) { control }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(minHeight: 64)
    }
}

extension MSERow where Control == EmptyView {
    init(@ViewBuilder title: () -> Title, @ViewBuilder help: () -> Help) {
        self.init(title: title, help: help, control: { EmptyView() })
    }
}

/// Seriens navn som lenke til detaljsiden (`.a-link` i tekstfargen, understreket ved hover).
private struct MSEItemLink: View {
    let title: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.web(WebUI.fsBody, .medium))
                .foregroundStyle(WebUI.text)
                .underline(hovering)
                .multilineTextAlignment(.leading)
        }
        .skjoldPlainButton()
        .onHover { hovering = $0 }
    }
}

/// `.scover__item`: navn, en 72 pt bred stolpe (grønn ≥ 80 %, gull ≥ 30 %, ellers oransje) og «n/total».
private struct MSECoverage: View {
    let label: String
    let n: Int
    let total: Int

    var body: some View {
        let p = MSEText.pct(n, total)
        HStack(spacing: 8) {
            Text(label)
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 4, style: .continuous).fill(WebUI.surface3)
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .fill(p >= 80 ? WebUI.success : p >= 30 ? WebUI.accentBase : WebUI.warning)
                    .frame(width: 72 * CGFloat(p) / 100)
            }
            .frame(width: 72, height: 4)
            Text("\(n)/\(total)").monospacedDigit()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label): \(n) av \(total)")
    }
}

/// `ErrorBox`: «Kunne ikke laste» med feilen og «Prøv igjen» i et kort.
private struct MSEErrorBox: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        MacSettingsGroup {
            VStack(spacing: 6) {
                Text("Kunne ikke laste").font(.web(WebUI.fsBody, .semibold))
                Text(message).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).multilineTextAlignment(.center)
                Button("Prøv igjen", action: retry)
                    .buttonStyle(.webSmall)
                    .padding(.top, 12)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 32)
            .padding(.horizontal, 24)
        }
    }
}

/// `Loading`: «Laster …».
private struct MSELoading: View {
    var body: some View {
        MacSettingsEmpty(title: "Laster …")
    }
}
#endif
