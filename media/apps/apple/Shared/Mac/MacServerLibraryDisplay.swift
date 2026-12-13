#if os(macOS)
import SwiftUI
import UniformTypeIdentifiers

// Innstillinger › Server › Forside og visning i Mac-appen, som DisplayPage.tsx: radene på forsiden (rekkefølge og av/på),
// «Fortsett å se», når noe regnes som sett, samlinger og temamusikk (med pluginen Theme Songs når Jellyfin er motoren).
// Ett skjema mot /api/settings med lagrelinjen.

// MARK: - Svarene

struct MSBCollectionsInfo: Decodable, Sendable {
    struct Item: Decodable, Identifiable, Sendable {
        var id: String
        var name: String?
        var count: Int?
        var posterUrl: String?
    }
    var supported: Bool?
    var reason: String?
    var items: [Item]?
}

/// Pluginen «Theme Songs» (`GET /api/plugins/theme-songs`).
struct MSBThemeSongsStatus: Decodable, Sendable {
    struct Repository: Decodable, Sendable { var name: String?; var url: String? }
    var installed: Bool?
    var installedVersion: String?
    var status: String?
    var inCatalog: Bool?
    var repository: Repository?
}

private struct MSBThemeRun: Decodable { var alreadyRunning: Bool? }

extension APIClient {
    func msbCollectionsInfo() async throws -> MSBCollectionsInfo {
        try await get("/api/admin/collections")
    }

    func msbThemeSongs() async throws -> MSBThemeSongsStatus {
        try await get("/api/plugins/theme-songs")
    }

    func msbInstallThemeSongs() async throws {
        try await perform("POST", "/api/plugins/theme-songs/install")
    }

    /// Starter oppgaven «Download Theme Songs». true når den kjørte allerede.
    func msbRunThemeSongs() async throws -> Bool {
        let r: MSBThemeRun = try await send("POST", "/api/plugins/theme-songs/run")
        return r.alreadyRunning ?? false
    }
}

// MARK: - Siden

/// Navnet og forklaringen på radene på forsiden (`SECTION_LABEL`).
private let msbHomeLabels: [String: (String, String)] = [
    "continueWatching": ("Fortsett å se", "Påbegynte filmer og episoder"),
    "nextUp": ("Neste episode", "Neste uspilte episode i serier du følger"),
    "recentMovies": ("Nylig lagt til – filmer", "De nyeste filmene"),
    "recentShows": ("Nylig lagt til – serier", "Serier med nye episoder"),
    "because": ("Fordi du så …", "Anbefalt ut fra det du har sett"),
    "genre": ("Sjangre", "Rader for sjangrene du ser mest"),
    "toprated": ("Høyest rangert", "Best vurdert på TMDB"),
    "favorites": ("Favoritter", "Det du har merket som favoritt"),
    "unwatched": ("Noe du ikke har sett", "Tilfeldige filmer du ikke har sett"),
]

struct MSBDisplayPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var shell
    @State private var form: MSBSettingsForm?
    @State private var collections: MSBCollectionsInfo?
    @State private var collectionsError: String?
    @State private var advanced = false
    @State private var showCollections = false
    @State private var dragRow: String?
    @State private var themeSongs: MSBThemeSongsStatus?
    @State private var themeError = false
    @State private var themeBusy = false

    private var jf: Bool {
        if let mode = form?.value("engineMode")?.stringValue { return mode == "jellyfin" }
        return shell.extras?.usesJellyfin ?? false
    }

    var body: some View {
        MacSettingsPageLayout(page: .visning) {
            MSBAdvancedToggle(isOn: $advanced)
        } content: {
            if let form {
                if let error = form.error, !form.loaded {
                    MSBErrorBox(message: error) { Task { await form.load() } }
                } else if !form.loaded {
                    MSBLoadingCard()
                } else {
                    sections(form).macDraftForm(form)
                }
            } else {
                MSBLoadingCard()
            }
        }
        .task {
            let f = MSBSettingsForm(model: model, router: router)
            form = f
            await f.load()
        }
        .task { await loadCollections() }
        .task(id: jf) { await loadThemeSongs() }
        .onAppear {
            if router.msbQueryValue("vis", for: .visning) == "samlinger" {
                showCollections = true
                router.msbClearQuery(for: .visning)
            }
        }
        .sheet(isPresented: $showCollections) {
            MSBCollectionsDrawer(info: collections, error: collectionsError, onRetry: { Task { await loadCollections() } }) {
                showCollections = false
            }
            .environment(model)
        }
    }

    private func loadCollections() async {
        do {
            collections = try await model.api.msbCollectionsInfo()
            collectionsError = nil
        } catch is CancellationError {
        } catch {
            collectionsError = error.localizedDescription
        }
    }

    private func loadThemeSongs() async {
        guard jf else {
            themeSongs = nil
            return
        }
        do {
            themeSongs = try await model.api.msbThemeSongs()
            themeError = false
        } catch is CancellationError {
        } catch {
            themeError = true
        }
    }

    // MARK: Seksjonene

    private static let weeks: [(value: Int, label: String)] = [1, 2, 4, 8, 12, 16, 26, 52].map { ($0, $0 == 1 ? "1 uke" : "\($0) uker") }
    private static let maxItems: [(value: Int, label: String)] = [10, 15, 20, 30, 40, 60, 100].map { ($0, String($0)) }
    private static let thresholds: [(value: Int, label: String)] = [70, 75, 80, 85, 90, 92, 95, 98, 100].map { ($0, "\($0) %") }
    private static let completion: [(value: String, label: String)] = [
        ("threshold", "Ved andelen over"), ("credits", "Når rulleteksten starter"), ("earliest", "Det som kommer først"),
    ]

    private func sections(_ f: MSBSettingsForm) -> some View {
        let jf = self.jf
        let unsupported = collections.map { $0.supported != true } ?? false
        return VStack(alignment: .leading, spacing: 32) {
            homeSection(f)
            MacSettingsGroup(title: "Fortsett å se") {
                MacSettingsRow(title: "Hvor lenge", detail: "Påbegynte filmer og episoder som er sett innenfor perioden.") {
                    WebSelect(label: "Hvor lenge", value: f.intBinding("cwWeeks", 4), options: Self.weeks)
                }
                MacSettingsRow(title: "Maks antall", detail: "Påbegynte og neste episoder til sammen.") {
                    WebSelect(label: "Maks antall", value: f.intBinding("cwMaxItems", 20), options: Self.maxItems)
                }
                MacSettingsRow(title: "Ta med sesongpremierer", detail: "Første episode i en ny sesong når du har sett forrige.") {
                    WebSwitch(isOn: f.boolBinding("cwSeasonPremieres"), label: "Ta med sesongpremierer")
                }
            }
            MacSettingsGroup(title: "Sett") {
                MacSettingsRow(title: "Regnes som sett etter", detail: "Andel av spilletiden.") {
                    WebSelect(label: "Regnes som sett etter", value: f.intBinding("playedThresholdPct", 90), options: Self.thresholds)
                }
                if advanced {
                    MacSettingsRow(title: "Merk som sett", detail: "Når en video merkes som sett mens den spilles.",
                                   disabledReason: jf ? "Med Jellyfin som motor gjelder det som kommer først." : nil) {
                        WebSelect(label: "Merk som sett",
                                  value: Binding(get: { f.string("playCompletion").isEmpty ? "threshold" : f.string("playCompletion") },
                                                 set: { f.set("playCompletion", .string($0)) }),
                                  options: Self.completion)
                            .disabled(jf)
                    }
                }
            }
            MacSettingsGroup(title: "Samlinger") {
                MacSettingsRow(title: "Lag samlinger automatisk", detail: "Filmer i samme filmserie samles i én flis ved skanning.",
                               disabledReason: unsupported ? collections?.reason : nil) {
                    WebSwitch(isOn: f.boolBinding("autoCollections"), label: "Lag samlinger automatisk")
                        .disabled(unsupported)
                }
                if collections?.supported == true {
                    MacSettingsRow(title: "Samlinger", detail: "\(collections?.items?.count ?? 0) filmserier.") {
                        Button("Vis samlinger") { showCollections = true }.buttonStyle(.web)
                    }
                }
            }
            MacSettingsGroup(title: "Temamusikk") {
                MacSettingsRow(title: "Temamusikk på detaljsider",
                               detail: "Temasangen til serien eller filmen spilles lavt når noen åpner siden. Hver bruker kan slå den av under Denne nettleseren › Avspilling.") {
                    WebSwitch(isOn: f.boolBinding("themeMusicEnabled", true), label: "Temamusikk på detaljsider")
                }
                if f.bool("themeMusicEnabled", true) {
                    if !jf {
                        MacSettingsRow(title: "Egne filer", detail: Self.filesText + " Sesonger og episoder bruker seriens sang.")
                    } else {
                        MacSettingsRow(title: "Egne filer", detail: Self.filesText + " Jellyfin finner dem ved neste skanning.")
                        themeSongsRow
                        if let t = themeSongs, t.installed != true, t.inCatalog != true {
                            MSBNote(text: Text("Pluginen finnes ikke i plugin-kildene dine. Legg til kilden «\(t.repository?.name ?? "Theme Songs")» under Metadata og plugins › Plugin-kilder (adresse ")
                                    + Text(t.repository?.url ?? "").font(.webMono(WebUI.fsSmall, medium: false))
                                    + Text("), så kan du installere den her. Skjold legger ikke til kilder fra andre utviklere av seg selv.")) {
                                Button("Plugin-kilder") {
                                    router.openSettings(.metadata, query: [URLQueryItem(name: "vis", value: "kilder")])
                                }
                                .buttonStyle(.webSmall)
                            }
                            .msbNoteRow()
                        }
                    }
                }
            }
        }
    }

    private static let filesText = "Legg theme.mp3 (eller .m4a, .ogg, .flac) i mappen til serien eller filmen, eller lydfiler i en undermappe theme-music."

    // MARK: Forsiden

    private func homeItems(_ f: MSBSettingsForm) -> [MSBJSON] {
        f.value("homeSections")?.arrayValue ?? []
    }

    private func moveHome(_ f: MSBSettingsForm, from: Int, to: Int) {
        var items = homeItems(f)
        guard from != to, items.indices.contains(from), to >= 0, to < items.count else { return }
        let x = items.remove(at: from)
        items.insert(x, at: to)
        f.set("homeSections", .array(items))
    }

    private func homeSection(_ f: MSBSettingsForm) -> some View {
        let items = homeItems(f)
        return MacSettingsGroup(title: "Forsiden", description: "Radene på forsiden for alle brukere. Dra eller bruk pilene for å endre rekkefølgen.") {
            ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                homeRow(f, item: item, index: index, count: items.count)
            }
        }
    }

    private func homeRow(_ f: MSBSettingsForm, item: MSBJSON, index: Int, count: Int) -> some View {
        let id = item["id"]?.stringValue ?? "\(index)"
        let label = msbHomeLabels[id] ?? (id, "")
        let enabled = item["enabled"]?.boolValue ?? true
        return HStack(spacing: 16) {
            MSBDragHandle().accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(label.0).font(.web(WebUI.fsBody, .medium)).foregroundStyle(WebUI.text)
                if !label.1.isEmpty {
                    Text(label.1).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                }
            }
            Spacer(minLength: 0)
            MSBIconButton(systemImage: "arrow.up", label: "Flytt opp") { moveHome(f, from: index, to: index - 1) }
                .disabled(index == 0)
            MSBIconButton(systemImage: "arrow.down", label: "Flytt ned") { moveHome(f, from: index, to: index + 1) }
                .disabled(index == count - 1)
            WebSwitch(isOn: Binding(get: { enabled }, set: { on in
                var all = homeItems(f)
                guard all.indices.contains(index) else { return }
                all[index] = all[index].setting("enabled", .bool(on))
                f.set("homeSections", .array(all))
            }), label: label.0)
        }
        .padding(.leading, 12)
        .padding(.trailing, 24)
        .padding(.vertical, 14)
        .frame(minHeight: 64)
        .opacity(dragRow == id ? 0.5 : 1)
        .contentShape(Rectangle())
        .onDrag {
            dragRow = id
            return NSItemProvider(object: id as NSString)
        }
        .onDrop(of: [UTType.text], delegate: MSBReorderDropDelegate(target: id, dragging: $dragRow, move: { from, to in
            let ids = homeItems(f).map { $0["id"]?.stringValue ?? "" }
            if let a = ids.firstIndex(of: from), let b = ids.firstIndex(of: to) { moveHome(f, from: a, to: b) }
        }))
    }

    // MARK: Temamusikk (ThemeMusicRows)

    @ViewBuilder
    private var themeSongsRow: some View {
        let t = themeSongs
        MSBRow {
            Text("Hent temasanger automatisk")
        } help: {
            Text(t?.installed == true
                 ? "Pluginen Theme Songs laster ned temasanger til seriene og filmene dine (oppgaven «Download Theme Songs» i Jellyfin). Når en ny serie eller film kommer inn, starter Skjold oppgaven av seg selv etter et par minutter."
                 : "Pluginen Theme Songs for Jellyfin laster ned temasanger til seriene og filmene dine.")
        } control: {
            if themeError && t == nil {
                Text("Får ikke kontakt med Jellyfin").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            } else if let t {
                if t.installed == true {
                    let active = t.status == "active"
                    MacAPill(text: active ? "Installert\(t.installedVersion.map { " · v\($0)" } ?? "")" : t.status == "restart" ? "Omstart kreves" : "Installert",
                             tone: active ? .green : .amber)
                    if active {
                        Button { runThemeSongs() } label: { Label("Hent temasanger nå", systemImage: "arrow.clockwise") }
                            .buttonStyle(.webSmall)
                            .disabled(themeBusy)
                    }
                } else if t.inCatalog == true {
                    Button { installThemeSongs() } label: { Label("Installer Theme Songs-pluginen", systemImage: "plus") }
                        .buttonStyle(.webSmallPrimary)
                        .disabled(themeBusy)
                }
            }
        }
    }

    private func installThemeSongs() {
        themeBusy = true
        let api = model.api
        Task {
            defer { themeBusy = false }
            do {
                try await api.msbInstallThemeSongs()
                router.show("Theme Songs installeres – start Jellyfin på nytt for å ta den i bruk", tone: .success)
                await loadThemeSongs()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    private func runThemeSongs() {
        themeBusy = true
        let api = model.api
        Task {
            defer { themeBusy = false }
            do {
                let already = try await api.msbRunThemeSongs()
                router.show(already ? "Jellyfin henter temasanger allerede"
                                    : "Jellyfin henter temasanger nå – nye serier og filmer får sangen om noen minutter", tone: .success)
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}

// MARK: - Samlinger (CollectionsDrawer)

private struct MSBCollectionsDrawer: View {
    @Environment(AppModel.self) private var model
    let info: MSBCollectionsInfo?
    let error: String?
    let onRetry: () -> Void
    let onClose: () -> Void

    var body: some View {
        MSBDrawer("Samlinger", systemImage: "square.stack", onClose: onClose) {
            if let error, info == nil {
                MSBErrorBox(message: error, retry: onRetry)
            } else if let info {
                MacSettingsGroup {
                    if info.supported != true {
                        MacSettingsEmpty(title: "Samlinger er ikke tilgjengelig", message: info.reason)
                    } else if (info.items ?? []).isEmpty {
                        MacSettingsEmpty(title: "Ingen samlinger ennå")
                    } else {
                        ForEach(info.items ?? []) { x in
                            HStack(spacing: 16) {
                                MacArtwork(url: model.api.imageURL(x.posterUrl, width: 100), title: "", cornerRadius: WebUI.rSM, showsTitle: false)
                                    .frame(width: 36, height: 54)
                                Text(x.name ?? "").font(.web(WebUI.fsBody, .medium))
                                Spacer(minLength: 0)
                                Text("\(x.count ?? 0) filmer").font(.web(WebUI.fsSmall)).monospacedDigit().foregroundStyle(WebUI.text2)
                            }
                            .padding(.horizontal, 24)
                            .padding(.vertical, 10)
                        }
                    }
                }
            } else {
                MSBLoadingCard()
            }
        }
    }
}
#endif
