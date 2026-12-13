#if os(macOS)
import SwiftUI

// Innstillinger › Server › Gratis filmer på Mac, som web/src/pages/settings/FreeFilmsSettingsPage.tsx
// (docs/GRATIS-FILMER.md): slå modulen på, hvem som ser den, kildene, en valgfri YouTube Data API-nøkkel, mappene og
// grensene for nedlasting til biblioteket, nedlastingskøen og «Sjekk kildene». Innstillingene er et utkast med
// lagrelinjen nederst (GET/PATCH /api/settings); køen og testene bruker /api/admin/free/* (docs/API.md «Gratis filmer»).

// MARK: - API

/// Feltene i `/api/settings` som siden bruker. YouTube-nøkkelen sendes aldri tilbake, bare `youtubeHasKey`.
struct MSCFreeSettings: Decodable, Sendable {
    var freeFilmsEnabled: Bool?
    var freeFilmsVisibility: String?
    var freeFilmsSources: [String]?
    var youtubeHasKey: Bool?
    var freeMoviesFolder: String?
    var freeShowsFolder: String?
    var freeDownloadConcurrency: Int?
    var freeDownloadMaxGb: Double?
}

/// En bibliotekmappe nedlastingene kan legges i, og om Skjold kan skrive dit.
struct MSCFreeFolder: Decodable, Sendable, Identifiable {
    var path: String?
    var enginePath: String
    var library: String?
    var writable: Bool?
    var error: String?
    var freeBytes: Double?

    var id: String { enginePath }
    var canWrite: Bool { writable ?? false }
    var libraryName: String { library ?? "Bibliotek" }
}

struct MSCFreeFolders: Decodable, Sendable {
    var movies: [MSCFreeFolder]?
    var shows: [MSCFreeFolder]?
}

struct MSCFreeDownload: Decodable, Sendable, Identifiable {
    var id: String
    var title: String?
    var status: String?
    var progress: Double?
    var bytesDone: Double?
    var bytesTotal: Double?
    var speed: Double?
    var error: String?
    var folder: String?
    var path: String?
    var finishedAt: String?
    var missing: Bool?

    var state: String { status ?? "queued" }
    var active: Bool { state == "running" || state == "queued" }
}

private struct MSCFreeDownloads: Decodable { var downloads: [MSCFreeDownload]? }

struct MSCFreeSourceTest: Decodable, Sendable, Identifiable {
    var source: String
    var label: String?
    var ok: Bool?
    var ms: Double?
    var count: Int?
    var error: String?

    var id: String { source }
}

private struct MSCFreeTests: Decodable { var sources: [MSCFreeSourceTest]? }

extension APIClient {
    func mscFreeSettings() async throws -> MSCFreeSettings { try await get("/api/settings") }

    func mscPatchFreeSettings(_ patch: [String: MSCJSON]) async throws -> MSCFreeSettings {
        try await send("PATCH", "/api/settings", body: patch)
    }

    func mscFreeFolders() async throws -> MSCFreeFolders { try await get("/api/admin/free/folders") }

    func mscFreeDownloads() async throws -> [MSCFreeDownload] {
        let r: MSCFreeDownloads = try await get("/api/admin/free/downloads")
        return r.downloads ?? []
    }

    func mscFreeCancel(_ id: String) async throws {
        try await perform("POST", "/api/admin/free/downloads/\(APIClient.pathComponent(id))/cancel")
    }

    func mscFreeRetry(_ id: String) async throws {
        try await perform("POST", "/api/admin/free/downloads/\(APIClient.pathComponent(id))/retry")
    }

    func mscFreeRemove(_ id: String) async throws {
        try await perform("DELETE", "/api/admin/free/downloads/\(APIClient.pathComponent(id))")
    }

    func mscFreeTest() async throws -> [MSCFreeSourceTest] {
        let r: MSCFreeTests = try await send("POST", "/api/admin/free/test")
        return r.sources ?? []
    }

    func mscFreeClearCache() async throws {
        try await perform("POST", "/api/admin/free/clear-cache")
    }
}

// MARK: - Utkastet

/// Som `useSettingsForm`: bare nøklene som er endret sendes, og lagrelinjen vises mens noe er ulagret.
@MainActor
@Observable
final class MSCFreeForm: MacDraftForm {
    struct Values: Equatable {
        var enabled = false
        var visibility = "admins"
        var sources: [String] = []
        /// nil = ikke rørt (nøkkelen beholdes); "" = fjern nøkkelen
        var youtubeKey: String?
        var moviesFolder = ""
        var showsFolder = ""
        var concurrency = 1
        var maxGb = 20
    }

    var values = Values()
    private(set) var base = Values()
    private(set) var hasKey = false
    private(set) var loaded = false
    private(set) var isSaving = false
    var error: String?
    private let model: AppModel
    private let router: MacRouter
    private let onSaved: () async -> Void

    init(model: AppModel, router: MacRouter, onSaved: @escaping () async -> Void) {
        self.model = model
        self.router = router
        self.onSaved = onSaved
    }

    var isDirty: Bool { loaded && values != base }

    func load() async {
        do {
            apply(try await model.api.mscFreeSettings())
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func apply(_ s: MSCFreeSettings) {
        var v = Values()
        v.enabled = s.freeFilmsEnabled ?? false
        v.visibility = s.freeFilmsVisibility ?? "admins"
        v.sources = s.freeFilmsSources ?? []
        v.moviesFolder = s.freeMoviesFolder ?? ""
        v.showsFolder = s.freeShowsFolder ?? ""
        v.concurrency = s.freeDownloadConcurrency ?? 1
        v.maxGb = Int((s.freeDownloadMaxGb ?? 20).rounded())
        hasKey = s.youtubeHasKey ?? false
        values = v
        base = v
        loaded = true
    }

    func save() async {
        let v = values, b = base
        var patch: [String: MSCJSON] = [:]
        if v.enabled != b.enabled { patch["freeFilmsEnabled"] = .bool(v.enabled) }
        if v.visibility != b.visibility { patch["freeFilmsVisibility"] = .string(v.visibility) }
        if v.sources != b.sources { patch["freeFilmsSources"] = .strings(v.sources) }
        if let key = v.youtubeKey, v.youtubeKey != b.youtubeKey { patch["youtubeApiKey"] = .string(key) }
        if v.moviesFolder != b.moviesFolder { patch["freeMoviesFolder"] = .string(v.moviesFolder) }
        if v.showsFolder != b.showsFolder { patch["freeShowsFolder"] = .string(v.showsFolder) }
        if v.concurrency != b.concurrency { patch["freeDownloadConcurrency"] = .int(v.concurrency) }
        if v.maxGb != b.maxGb { patch["freeDownloadMaxGb"] = .int(v.maxGb) }
        guard !patch.isEmpty else { return }
        isSaving = true
        defer { isSaving = false }
        do {
            apply(try await model.api.mscPatchFreeSettings(patch))
            router.show("Endringene er lagret", tone: .success)
            await onSaved()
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

    /// Kildene i fast rekkefølge (archive, youtube, blender, commons).
    func setSource(_ id: String, _ on: Bool) {
        var next = Set(values.sources)
        if on { next.insert(id) } else { next.remove(id) }
        values.sources = MSCFreeFilmsPage.sources.map { $0.id }.filter { next.contains($0) }
    }
}

// MARK: - Siden

struct MSCFreeSource: Identifiable {
    let id: String
    let label: String
    let help: String
}

struct MSCFreeFilmsPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var shell
    @State private var form: MSCFreeForm?
    @State private var tests: [MSCFreeSourceTest]?
    @State private var testing = false

    init() {}

    static let sources: [MSCFreeSource] = [
        MSCFreeSource(id: "archive", label: "Internet Archive", help: "Spillefilmer i offentlig eiendom fra de kuraterte samlingene (klassikere, film noir, skrekk, stumfilm, komedie). Nyere filmer uten fri lisens hoppes over."),
        MSCFreeSource(id: "youtube", label: "YouTube", help: "Hele filmer som studioene selv legger ut gratis på sine offisielle kanaler. Spilles i YouTube sin egen spiller."),
        MSCFreeSource(id: "blender", label: "Blender Studio", help: "De åpne filmene fra Blender (Big Buck Bunny, Sintel, Tears of Steel, Spring …), CC BY."),
        MSCFreeSource(id: "commons", label: "Wikimedia Commons", help: "Kortfilmer og dokumentarer med fri lisens. Opphav og lisens vises på hver film."),
    ]

    var body: some View {
        MacSettingsPageLayout(page: .gratisFilmer) {
            if let form, form.loaded {
                sections(form).macDraftForm(form)
            } else if let error = form?.error {
                WebErrorState(message: error) { Task { await form?.load() } }
            } else {
                WebLoader()
            }
        }
        .task {
            let f = MSCFreeForm(model: model, router: router) { [shell, model] in await shell.load(model) }
            form = f
            await f.load()
        }
    }

    @ViewBuilder
    private func sections(_ form: MSCFreeForm) -> some View {
        let v = form.values
        VStack(alignment: .leading, spacing: 32) {
            MacSettingsGroup(title: "Modulen") {
                MacSettingsRow(title: "Slå på Gratis filmer", detail: "Av: menypunktet og sidene finnes ikke for noen.") {
                    WebSwitch(isOn: form.binding(\.enabled), label: "Slå på Gratis filmer")
                }
                MacSettingsRow(title: "Hvem ser Gratis filmer", detail: "Barneprofiler ser aldri Gratis filmer – kildene har ingen aldersgrenser.") {
                    WebSeg(value: form.binding(\.visibility), options: [("admins", "Bare administratorer"), ("all", "Alle brukere")])
                }
                if v.enabled {
                    MacSettingsRow(title: "Åpne Gratis filmer", detail: "Finnes også under «Mer» i sidemenyen.") {
                        Button { router.go(.freeFilms) } label: { MSCIconLabel("Gå til Gratis filmer", systemImage: "film") }
                            .buttonStyle(.web)
                    }
                }
            }

            MacSettingsGroup(title: "Kilder",
                             description: "Bare innhold i offentlig eiendom, med Creative Commons-lisens, eller lagt ut gratis av rettighetshaveren.") {
                ForEach(Self.sources) { s in
                    MacSettingsRow(title: s.label, detail: s.help) {
                        WebSwitch(isOn: Binding(get: { form.values.sources.contains(s.id) }, set: { form.setSource(s.id, $0) }),
                                  label: s.label)
                    }
                }
            }

            if v.sources.contains("youtube") {
                MacSettingsGroup(title: "YouTube",
                                 description: "Kanalene står i server/src/free/channels.ts og kan endres der. Uten nøkkel brukes de offentlige RSS-strømmene (de siste 15 videoene per kanal).") {
                    MacSettingsRow(title: "YouTube Data API-nøkkel",
                                   detail: form.hasKey
                                       ? "En nøkkel er lagret. Skriv en ny for å bytte den, eller tøm feltet for å fjerne den."
                                       : "Valgfri. Gir lengden på videoene (korte klipp filtreres bort) og søk i kanalene.") {
                        WebTextField(label: "YouTube Data API-nøkkel",
                                     text: Binding(get: { form.values.youtubeKey ?? "" }, set: { form.values.youtubeKey = $0 }),
                                     prompt: form.hasKey && (v.youtubeKey ?? "").isEmpty ? "•••••••• lagret" : "AIza…",
                                     secure: true, width: 360, mono: true)
                    }
                }
            }

            MacSettingsGroup(title: "Last ned til biblioteket",
                             description: "Administratorer kan laste ned filmer og serier fra Internet Archive, Blender Studio og Wikimedia Commons til bibliotekene. YouTube-filmer kan bare strømmes. Lisensen og kilden skrives i en .nfo ved siden av filen og i kilde.txt.") {
                MSCFreeFolderRows(form: form)
                MacSettingsRow(title: "Samtidige nedlastinger", detail: "Én om gangen skåner nettet og kildene.") {
                    WebSeg(value: form.binding(\.concurrency), options: [(1, "Én"), (2, "To")])
                }
                MacSettingsRow(title: "Største fil",
                               detail: "Større filer lastes ikke ned. Skjold sjekker også at det er nok ledig plass (minst 1 GB igjen).") {
                    MSCNumberField(label: "Største fil", value: v.maxGb, min: 1, max: 500, unit: "GB") { form.values.maxGb = $0 }
                }
            }

            MSCFreeDownloadList()

            MacSettingsGroup(title: "Sjekk kildene", description: "Henter litt fra hver kilde og viser om den svarer. Tømmer bufferen først.") {
                MacSettingsRow(title: "Test kildene", detail: tests == nil ? "Tar noen sekunder." : nil) {
                    Button { runTest() } label: { MSCIconLabel(testing ? "Tester …" : "Test kildene", systemImage: "arrow.clockwise") }
                        .buttonStyle(.web)
                        .disabled(testing)
                }
                if let tests {
                    ForEach(tests) { t in
                        MSCRow {
                            MacDot(tone: t.ok == true ? .green : .red)
                            Text(t.label ?? t.source)
                        } help: {
                            if t.ok == true {
                                Text("\(t.count ?? 0) filmer · \(MSCFormat.ms(t.ms))")
                            } else {
                                MSCError(t.error ?? "Svarte ikke")
                            }
                        }
                    }
                }
                MacSettingsRow(title: "Tøm bufferen", detail: "Svarene fra kildene huskes i noen timer. Tøm bufferen for å hente alt på nytt.") {
                    Button { clear() } label: { MSCIconLabel("Tøm bufferen", systemImage: "trash") }
                        .buttonStyle(.web)
                }
            }

            MSCNote("«Offentlig eiendom» er slik Internet Archive oppgir det, som regel etter amerikansk lov. Reglene kan være annerledes i Norge. Du bestemmer selv om modulen skal være på – se docs/GRATIS-FILMER.md.")
                .padding(.horizontal, 4)
        }
    }

    private func runTest() {
        testing = true
        Task {
            defer { testing = false }
            do {
                tests = try await model.api.mscFreeTest()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    private func clear() {
        Task {
            do {
                try await model.api.mscFreeClearCache()
                router.show("Bufferen er tømt", tone: .success)
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}

// MARK: - Mappene

/// «Mappe for filmer» og «Mappe for serier»: bibliotekmappene i Skjold/Jellyfin, med om Skjold kan skrive dit.
private struct MSCFreeFolderRows: View {
    @Environment(AppModel.self) private var model
    let form: MSCFreeForm
    @State private var folders: MSCFreeFolders?
    @State private var error: String?

    var body: some View {
        Group {
            if let error {
                MacSettingsRow(title: "Mapper", error: error) {
                    Button { Task { await load() } } label: { MSCIconLabel("Prøv igjen", systemImage: "arrow.clockwise") }
                        .buttonStyle(.web)
                }
            } else {
                row(\.moviesFolder, "Mappe for filmer", folders.map { $0.movies ?? [] }, "filmer")
                row(\.showsFolder, "Mappe for serier", folders.map { $0.shows ?? [] }, "serier")
            }
        }
        .task { await load() }
    }

    private func load() async {
        do {
            folders = try await model.api.mscFreeFolders()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    @ViewBuilder
    private func row(_ key: WritableKeyPath<MSCFreeForm.Values, String>, _ label: String, _ list: [MSCFreeFolder]?, _ what: String) -> some View {
        let value = form.values[keyPath: key]
        let chosen = list?.first { $0.enginePath == value } ?? list?.first { $0.canWrite } ?? list?.first
        let firstWritable = list?.first { $0.canWrite }?.enginePath
        MSCRow {
            Text(label)
        } help: {
            if list == nil {
                Text("Henter bibliotekmappene …")
            } else if list?.isEmpty == true {
                Text("Det finnes ikke noe bibliotek for \(what). Lag et under Biblioteker.")
            } else if let chosen, !chosen.canWrite {
                MSCError(chosen.error ?? "Skjold kan ikke skrive hit")
            } else if let chosen {
                Text(chosen.libraryName + (chosen.freeBytes.map { " · \(MSCFormat.bytes($0)) ledig" } ?? ""))
            }
        } control: {
            if let list, !list.isEmpty {
                MSCSelect(label: label, value: value,
                          options: [MSCOption(value: "", label: "Den første Skjold kan skrive til", hint: firstWritable ?? "Ingen kan skrives til")]
                              + list.map { MSCOption(value: $0.enginePath, label: $0.enginePath,
                                                     hint: $0.canWrite ? $0.libraryName : "\($0.libraryName) · kan ikke skrive hit") },
                          minWidth: 320, maxWidth: 420) { form.values[keyPath: key] = $0 }
            }
        }
    }
}

// MARK: - Nedlastingene

/// «Nedlastinger»: køen med fremdrift, avbryt, prøv igjen og fjern. Spør hvert 2. sekund mens noe lastes ned, ellers
/// hvert 15. sekund.
private struct MSCFreeDownloadList: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var list: [MSCFreeDownload]?
    @State private var error: String?

    var body: some View {
        MacSettingsGroup(title: "Nedlastinger",
                         description: "Filmer og serier som lastes ned eller er lastet ned til biblioteket. Avbrutte nedlastinger fortsetter der de slapp når de prøves igjen.") {
            if let error, list == nil {
                MacSettingsRow(title: "Nedlastinger", error: error) { EmptyView() }
            } else if let list {
                if list.isEmpty {
                    MacSettingsEmpty(title: "Ingen nedlastinger ennå", message: "Velg «Last ned til biblioteket» på en film i Gratis filmer.")
                }
                ForEach(list) { d in row(d) }
            } else {
                WebLoader().frame(minHeight: 80, maxHeight: 120)
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                let fast = list?.contains { $0.active } ?? false
                try? await Task.sleep(for: .seconds(fast ? 2 : 15))
            }
        }
    }

    private func load() async {
        do {
            list = try await model.api.mscFreeDownloads()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func act(_ work: @escaping () async throws -> Void) {
        Task {
            do {
                try await work()
                await load()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    private static func status(_ s: String) -> (String, MacAPill.Tone) {
        switch s {
        case "queued": ("I kø", .blue)
        case "running": ("Lastes ned", .gold)
        case "done": ("I biblioteket", .green)
        case "failed": ("Feilet", .red)
        default: ("Avbrutt", .plain)
        }
    }

    private func row(_ d: MSCFreeDownload) -> some View {
        let (label, tone) = Self.status(d.state)
        let pct = Int(((d.progress ?? 0) * 100).rounded())
        let sizes: String? = d.bytesTotal.map { "\(MSCFormat.bytes(d.bytesDone ?? 0)) av \(MSCFormat.bytes($0))" }
            ?? ((d.bytesDone ?? 0) > 0 ? MSCFormat.bytes(d.bytesDone) : nil)
        let place = "\(d.folder ?? "")/\(d.path ?? "")"
        return MSCRow {
            MacAPill(text: d.state == "running" ? "\(label) \(pct) %" : label, tone: tone)
            Text(d.title ?? "Uten tittel").lineLimit(1)
        } help: {
            switch d.state {
            case "running":
                Text(["\(pct) %", sizes, d.speed.map { "\(MSCFormat.bytes($0))/s" }].compactMap { $0 }.joined(separator: " · "))
                MSCProgressBar(value: d.progress ?? 0).padding(.top, 4)
            case "failed":
                MSCError(d.error ?? "Feilet")
            case "done":
                if d.missing == true {
                    MSCError("Filen er borte fra biblioteket")
                } else {
                    Text(place + (d.finishedAt.map { " · \(MSCFormat.ago($0))" } ?? ""))
                }
            default:
                Text(place)
            }
        } control: {
            if d.active {
                Button { act { try await model.api.mscFreeCancel(d.id) } } label: { MSCIconLabel("Avbryt", systemImage: "stop.fill") }
                    .buttonStyle(.webSmall)
            }
            if d.state == "failed" || d.state == "cancelled" || (d.state == "done" && d.missing == true) {
                Button { act { try await model.api.mscFreeRetry(d.id) } } label: { MSCIconLabel("Prøv igjen", systemImage: "arrow.clockwise") }
                    .buttonStyle(.webSmall)
            }
            if !d.active {
                WebIconButton(systemImage: "trash", label: "Fjern fra listen (filen blir liggende)", size: 32, iconSize: 13) {
                    act { try await model.api.mscFreeRemove(d.id) }
                }
            }
        }
    }
}
#endif
