#if os(macOS)
import SwiftUI

// Jellyfin-plugins under Metadata og plugins i Mac-appen: kortene med de installerte (søk og filtre, på/av, oppdater,
// konfigurer, avinstaller), katalogen («Installer plugins»), plugin-kildene, Skjolds egne ikoner og norske beskrivelser
// (pluginCatalog.ts / pluginIcons.tsx) og innstillingsarket med Skjolds egne skjemaer (PluginSettings.tsx, pluginForm.ts).
// Ikonene er SF Symbols på samme dempede flater og farger som webens egne glyfer (ingen merkelogoer).

// MARK: - Svarene (web/src/api/engine.ts)

struct MSBInstalledPlugin: Decodable, Identifiable, Sendable {
    var pluginId: String
    var name: String
    var version: String
    var description: String
    /// active | restart | disabled | malfunctioned | notSupported | superseded | deleted
    var status: String
    var canUninstall: Bool
    var hasConfiguration: Bool

    var id: String { "\(pluginId)-\(version)" }

    enum CodingKeys: String, CodingKey {
        case pluginId = "id"
        case name, version, description, status, canUninstall, hasConfiguration
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        pluginId = try c.decode(String.self, forKey: .pluginId)
        name = c.value(.name, "")
        version = c.value(.version, "")
        description = c.value(.description, "")
        status = c.value(.status, "active")
        canUninstall = c.value(.canUninstall, false)
        hasConfiguration = c.value(.hasConfiguration, false)
    }
}

struct MSBCatalogVersion: Decodable, Sendable {
    var version: String
    var repositoryUrl: String?
    var repositoryName: String?
}

struct MSBCatalogPlugin: Decodable, Identifiable, Sendable {
    var guid: String
    var name: String
    var category: String
    var description: String
    var owner: String?
    var installed: Bool
    var installedVersion: String?
    var versions: [MSBCatalogVersion]

    var id: String { guid }

    enum CodingKeys: String, CodingKey { case guid, name, category, description, owner, installed, installedVersion, versions }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        guid = try c.decode(String.self, forKey: .guid)
        name = c.value(.name, "")
        category = c.value(.category, "")
        description = c.value(.description, "")
        owner = c.optional(.owner)
        installed = c.value(.installed, false)
        installedVersion = c.optional(.installedVersion)
        versions = (c.optional(.versions) as LenientList<MSBCatalogVersion>?)?.values ?? []
    }
}

struct MSBPluginRepo: Codable, Equatable, Sendable {
    var name: String
    var url: String
    var enabled: Bool

    init(name: String, url: String, enabled: Bool) {
        self.name = name
        self.url = url
        self.enabled = enabled
    }

    enum CodingKeys: String, CodingKey { case name, url, enabled }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = c.value(.name, "")
        url = c.value(.url, "")
        enabled = c.value(.enabled, true)
    }
}

struct MSBSuggestedRepo: Decodable, Sendable {
    var name: String
    var url: String
    var description: String?
}

private struct MSBInstallBody: Encodable {
    var guid: String
    var name: String
    var version: String?
    var repositoryUrl: String?
}

extension APIClient {
    private func msbP(_ s: String) -> String { APIClient.pathComponent(s) }

    func msbPlugins() async throws -> [MSBInstalledPlugin] {
        let list: LenientList<MSBInstalledPlugin> = try await get("/api/plugins")
        return list.values
    }

    func msbPluginCatalog() async throws -> [MSBCatalogPlugin] {
        let list: LenientList<MSBCatalogPlugin> = try await get("/api/plugins/catalog")
        return list.values
    }

    func msbInstallPlugin(guid: String, name: String, version: String?, repositoryUrl: String?) async throws {
        try await perform("POST", "/api/plugins/install", body: MSBInstallBody(guid: guid, name: name, version: version, repositoryUrl: repositoryUrl))
    }

    func msbSetPluginEnabled(_ p: MSBInstalledPlugin, _ enabled: Bool) async throws {
        try await perform("POST", "/api/plugins/\(msbP(p.pluginId))/\(msbP(p.version))/\(enabled ? "enable" : "disable")")
    }

    func msbUninstallPlugin(_ p: MSBInstalledPlugin) async throws {
        try await perform("DELETE", "/api/plugins/\(msbP(p.pluginId))/\(msbP(p.version))")
    }

    func msbPluginConfiguration(_ id: String) async throws -> MSBJSON {
        try await msbJSON("GET", "/api/plugins/\(msbP(id))/configuration")
    }

    func msbSavePluginConfiguration(_ id: String, _ config: MSBJSON) async throws -> MSBJSON {
        try await msbJSON("PUT", "/api/plugins/\(msbP(id))/configuration", body: config)
    }

    func msbPluginRepositories() async throws -> [MSBPluginRepo] {
        let list: LenientList<MSBPluginRepo> = try await get("/api/plugins/repositories")
        return list.values
    }

    func msbSavePluginRepositories(_ list: [MSBPluginRepo]) async throws -> [MSBPluginRepo] {
        let data = try await self.data("PUT", "/api/plugins/repositories", body: list)
        return (try? JSONDecoder().decode(LenientList<MSBPluginRepo>.self, from: data))?.values ?? list
    }

    func msbSuggestedRepositories() async throws -> [MSBSuggestedRepo] {
        let list: LenientList<MSBSuggestedRepo> = try await get("/api/plugins/repositories/suggested")
        return list.values
    }
}

// MARK: - Kjente plugins, kategorier og ikoner (pluginCatalog.ts)

enum MSBPluginCategory: String {
    case metadata, bilder, undertekster, musikk, statistikk, verktoy

    var label: String {
        switch self {
        case .metadata: "Metadata"
        case .bilder: "Bilder"
        case .undertekster: "Undertekster"
        case .musikk: "Musikk"
        case .statistikk: "Statistikk"
        case .verktoy: "Verktøy"
        }
    }

    var tone: String {
        switch self {
        case .metadata: "teal"
        case .bilder: "khaki"
        case .undertekster: "blue"
        case .musikk: "violet"
        case .statistikk: "green"
        case .verktoy: "slate"
        }
    }

    var symbol: String {
        switch self {
        case .metadata: "doc.text.magnifyingglass"
        case .bilder: "photo"
        case .undertekster: "captions.bubble"
        case .musikk: "music.note"
        case .statistikk: "chart.bar"
        case .verktoy: "wrench.and.screwdriver"
        }
    }
}

struct MSBKnownPlugin {
    var key: String
    var name: String
    var aliases: [String]
    var guids: [String]
    var category: MSBPluginCategory
    var tone: String
    var symbol: String
    var description: String
}

struct MSBPluginVisual {
    var glyph: String
    var symbol: String
    var bg: Color
    var fg: Color
    var category: MSBPluginCategory
    var known: MSBKnownPlugin?
}

enum MSBPluginCatalog {
    /// Dempede flater i Skjold-stil (mørk bakgrunn, lys glyf i samme fargetone).
    static let tones: [String: (bg: UInt32, fg: UInt32)] = [
        "gold": (0x3A2E17, 0xF0C46A), "teal": (0x15332F, 0x7FD6C4), "blue": (0x1A2940, 0x93B6FF), "indigo": (0x24223F, 0xB3A8FF),
        "rose": (0x3A1F2A, 0xF2A3BA), "green": (0x1D3222, 0x8FDC9C), "khaki": (0x2E2B22, 0xD8CFB4), "red": (0x3A1F1C, 0xF0938A),
        "slate": (0x252A31, 0xB9C3D0), "violet": (0x30203D, 0xD3A6F5),
    ]

    static let known: [MSBKnownPlugin] = [
        .init(key: "tmdb", name: "TMDb", aliases: ["tmdb", "themoviedb", "themoviedatabase"], guids: ["b8715ed16c4745289ad3f72deb539cd4"], category: .metadata, tone: "teal", symbol: "film",
              description: "Henter beskrivelser, omslag, rollelister og bilder for filmer og serier fra The Movie Database."),
        .init(key: "omdb", name: "OMDb", aliases: ["omdb", "openmoviedatabase"], guids: ["a628c0dafac54c7e9d1a7134223f14c8"], category: .metadata, tone: "gold", symbol: "star.square",
              description: "Henter karakterer, priser og beskrivelser for filmer og serier fra OMDb."),
        .init(key: "tvdb", name: "TheTVDB", aliases: ["thetvdb", "tvdb"], guids: ["a677c0dafac54cde941a7134223f14c8"], category: .metadata, tone: "green", symbol: "tv",
              description: "Henter episodelister, sesonger, spesialepisoder og bilder for serier fra TheTVDB."),
        .init(key: "anidb", name: "AniDB", aliases: ["anidb"], guids: ["a2b2a7edaa284521a64a63d86901f246"], category: .metadata, tone: "indigo", symbol: "sparkles",
              description: "Henter titler, episoder, sjangre og stikkord for anime fra AniDB."),
        .init(key: "anilist", name: "AniList", aliases: ["anilist"], guids: [], category: .metadata, tone: "blue", symbol: "list.star",
              description: "Henter beskrivelser, personer og bilder for anime fra AniList."),
        .init(key: "musicbrainz", name: "MusicBrainz", aliases: ["musicbrainz"], guids: ["8c95c4d2e50c4fb0a4f36c06ff0f9a1a"], category: .musikk, tone: "violet", symbol: "music.note.list",
              description: "Henter artister, album og utgivelser fra MusicBrainz."),
        .init(key: "audiodb", name: "AudioDB", aliases: ["audiodb", "theaudiodb"], guids: ["a629c0dafac54c7e931a7174223f14c8"], category: .musikk, tone: "rose", symbol: "opticaldisc",
              description: "Henter biografier, albuminformasjon og bilder for musikk fra AudioDB."),
        .init(key: "studio", name: "Studio Images", aliases: ["studioimages"], guids: ["872a78491171458da6fb3de3d442ad30"], category: .bilder, tone: "khaki", symbol: "building.2",
              description: "Henter logoer for filmstudioer og TV-kanaler fra et bildearkiv."),
        .init(key: "fanart", name: "Fanart", aliases: ["fanart", "fanarttv"], guids: ["170a157fac6c437aabddca9c25cebd39"], category: .bilder, tone: "rose", symbol: "photo.on.rectangle",
              description: "Henter logoer, bakgrunner, plateomslag og bannere fra fanart.tv."),
        .init(key: "opensubtitles", name: "Open Subtitles", aliases: ["opensubtitles", "opensubtitlescom"], guids: [], category: .undertekster, tone: "blue", symbol: "captions.bubble",
              description: "Laster ned undertekster fra OpenSubtitles.com."),
        .init(key: "trakt", name: "Trakt", aliases: ["trakt", "trakttv"], guids: ["4fe3201ed6ae4f2e8917e12bda571281"], category: .statistikk, tone: "red", symbol: "checkmark.circle",
              description: "Synkroniserer biblioteket og det du har sett med trakt.tv."),
        .init(key: "introskipper", name: "Intro Skipper", aliases: ["introskipper", "introskip"], guids: ["c83d86bba1e04c35a113e2101cf4ee6b"], category: .verktoy, tone: "gold", symbol: "forward.end",
              description: "Finner intro, rulletekst og «Tidligere i serien» med lydavtrykk, så du kan hoppe over dem."),
        .init(key: "playback", name: "Playback Reporting", aliases: ["playbackreporting"], guids: ["5c53438191a343cb907a35aa02eb9d2c"], category: .statistikk, tone: "teal", symbol: "chart.bar.xaxis",
              description: "Lagrer hva som spilles, av hvem og på hvilken enhet, til statistikk og rapporter."),
        .init(key: "merge", name: "Merge Versions", aliases: ["mergeversions"], guids: ["f21bbed83a974d8b88b248aaa65427cb"], category: .verktoy, tone: "slate", symbol: "arrow.triangle.merge",
              description: "Slår sammen flere utgaver av samme film eller episode til én tittel."),
        .init(key: "kodi", name: "Kodi Sync Queue", aliases: ["kodisyncqueue", "kodisync"], guids: [], category: .verktoy, tone: "indigo", symbol: "arrow.triangle.2.circlepath",
              description: "Holder Kodi med Jellyfin-tillegget oppdatert med endringene i biblioteket."),
        .init(key: "themesongs", name: "Theme Songs", aliases: ["themesongs"], guids: ["afe1de9c63e446928d8c7c964df19eb2"], category: .musikk, tone: "gold", symbol: "music.quarternote.3",
              description: "Henter temasanger til serier og filmer, så Temamusikk virker uten egne filer."),
    ]

    static func squash(_ s: String?) -> String {
        (s ?? "").lowercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    static func normGuid(_ g: String?) -> String {
        (g ?? "").replacingOccurrences(of: "-", with: "").lowercased()
    }

    static func findKnown(name: String?, id: String?) -> MSBKnownPlugin? {
        let g = normGuid(id)
        if !g.isEmpty, let byId = known.first(where: { $0.guids.contains(g) }) { return byId }
        let n = squash(name)
        guard !n.isEmpty else { return nil }
        return known.first { $0.aliases.contains(n) } ?? known.first { $0.aliases.contains { a in a.count >= 5 && n.hasPrefix(a) } }
    }

    private static func matches(_ text: String, _ pattern: String) -> Bool {
        text.range(of: pattern, options: .regularExpression) != nil
    }

    /// Kategori for en ukjent plugin: katalogens kategori først, ellers ord i navnet og beskrivelsen.
    static func guessCategory(name: String?, description: String?, catalogCategory: String?) -> MSBPluginCategory {
        let c = (catalogCategory ?? "").lowercased()
        if matches(c, "subtit") { return .undertekster }
        if matches(c, "music|audio") { return .musikk }
        if matches(c, "metadata|anime") { return .metadata }
        if matches(c, "notif|report|stat") { return .statistikk }
        let t = "\(name ?? "") \(description ?? "")".lowercased()
        if matches(t, "subtit|undertekst|caption") { return .undertekster }
        if matches(t, "music|musikk|audio|lyric|song|artist|album") { return .musikk }
        if matches(t, "image|artwork|poster|fanart|logo|banner|backdrop|cover|bilde") { return .bilder }
        if matches(t, "report|statistic|stats|playback|activity|scrobbl|history") { return .statistikk }
        if matches(t, "metadata|provider|database|\\bdb\\b|movie|series|tv|anime|film") { return .metadata }
        return .verktoy
    }

    static func visual(name: String?, id: String?, description: String?, category: String?) -> MSBPluginVisual {
        func colors(_ tone: String) -> (Color, Color) {
            let t = tones[tone] ?? tones["slate"]!
            return (Color(macHex: t.bg), Color(macHex: t.fg))
        }
        if let k = findKnown(name: name, id: id) {
            let (bg, fg) = colors(k.tone)
            return MSBPluginVisual(glyph: k.key, symbol: k.symbol, bg: bg, fg: fg, category: k.category, known: k)
        }
        let cat = guessCategory(name: name, description: description, catalogCategory: category)
        let (bg, fg) = colors(cat.tone)
        return MSBPluginVisual(glyph: "cat-\(cat.rawValue)", symbol: cat.symbol, bg: bg, fg: fg, category: cat, known: nil)
    }

    /// Norsk beskrivelse for kjente plugins; ellers Jellyfins egen (engelske) tekst.
    static func description(name: String?, id: String?, description: String?) -> String {
        findKnown(name: name, id: id)?.description ?? (description ?? "")
    }
}

/// Ikonet på plugin-kortene, i katalogen og øverst i innstillingsarket (`PluginIcon`).
struct MSBPluginIcon: View {
    let name: String
    var id: String?
    var description: String?
    var category: String?
    var size: CGFloat = 40

    var body: some View {
        let v = MSBPluginCatalog.visual(name: name, id: id, description: description, category: category)
        let shape = RoundedRectangle(cornerRadius: (size * 0.28).rounded(), style: .continuous)
        Image(systemName: v.symbol)
            .font(.system(size: size * 0.46, weight: .medium))
            .foregroundStyle(v.fg)
            .frame(width: size, height: size)
            .background(shape.fill(v.bg))
            .overlay(shape.strokeBorder(v.fg.opacity(0.18), lineWidth: 1))
            .help(v.known == nil ? "Kategori: \(v.category.label.lowercased())" : "")
            .accessibilityHidden(true)
    }
}

// MARK: - Plugins-seksjonen (PluginsSection)

private enum MSBPluginFilter: String, CaseIterable {
    case all, attention, update, off

    var label: String {
        switch self {
        case .all: "Alle"
        case .attention: "Trenger oppmerksomhet"
        case .update: "Oppdatering"
        case .off: "Av"
        }
    }
}

private let msbAttention: Set<String> = ["malfunctioned", "restart", "notSupported"]
private let msbPluginStatus: [String: String] = [
    "active": "Aktiv", "restart": "Omstart kreves", "disabled": "Av", "malfunctioned": "Feilet", "notSupported": "Ikke støttet",
    "superseded": "Erstattet", "deleted": "Avinstalleres",
]

private enum MSBPluginDrawer: String, Identifiable {
    case catalog, repos
    var id: String { rawValue }
}

struct MSBPluginsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let status: MSBEngineStatus?
    let onChanged: () -> Void
    /// `?vis=kilder` (fra Forside og visning › Temamusikk) åpner Plugin-kilder.
    @Binding var openRepos: Bool
    let onOpenSources: () -> Void
    @State private var installed: [MSBInstalledPlugin]?
    @State private var installedError: String?
    @State private var catalog: [MSBCatalogPlugin]?
    @State private var catalogError: String?
    @State private var query = ""
    @State private var filter: MSBPluginFilter = .all
    @State private var configuring: MSBInstalledPlugin?
    @State private var drawer: MSBPluginDrawer?
    @State private var uninstalling: MSBInstalledPlugin?

    private var ready: Bool { status?.mode == "jellyfin" && status?.ready == true }

    var body: some View {
        if let status {
            if status.mode != "jellyfin" {
                MacSettingsGroup(title: "Plugins") {
                    MacSettingsRow(title: "Plugins krever Jellyfin som motor",
                                   detail: "Med Jellyfin kan du installere Intro Skipper, flere metadatakilder og undertekstleverandører. Velg motor over.")
                }
            } else {
                content(status)
            }
        }
    }

    private var updates: [String: MSBCatalogPlugin] {
        var m: [String: MSBCatalogPlugin] = [:]
        for c in catalog ?? [] where c.installed {
            if let installedVersion = c.installedVersion, let latest = c.versions.first, latest.version != installedVersion {
                m[c.name.lowercased()] = c
            }
        }
        return m
    }

    private var categories: [String: String] {
        var m: [String: String] = [:]
        for c in catalog ?? [] { m[MSBPluginCatalog.normGuid(c.guid)] = c.category }
        return m
    }

    private var visible: [MSBInstalledPlugin] {
        let n = query.trimmingCharacters(in: .whitespaces).lowercased()
        let ups = updates
        return (installed ?? []).filter { p in
            n.isEmpty || "\(p.name) \(p.description) \(MSBPluginCatalog.description(name: p.name, id: p.pluginId, description: p.description))"
                .lowercased().contains(n)
        }.filter { p in
            switch filter {
            case .all: true
            case .attention: msbAttention.contains(p.status)
            case .update: ups[p.name.lowercased()] != nil
            case .off: p.status == "disabled"
            }
        }
    }

    private func content(_ status: MSBEngineStatus) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            MSBSectionHead(title: "Plugins") {
                Button("Plugin-kilder") { drawer = .repos }.buttonStyle(.webSmallGhost)
                Button {
                    Task { await load() }
                    router.show("Ser etter oppdateringer …")
                } label: { Label("Se etter oppdateringer", systemImage: "arrow.clockwise") }
                    .buttonStyle(.webSmall)
                Button { drawer = .catalog } label: { Label("Installer", systemImage: "plus") }
                    .buttonStyle(.webSmallPrimary)
                    .disabled(!ready)
            }
            if status.ready != true {
                MacSettingsGroup {
                    MSBNote(tone: .amber, text: Text("Jellyfin er ikke klar\(status.error.map { ": \($0)" } ?? " – prøv igjen om litt")."))
                        .msbNoteRow()
                }
                .padding(.bottom, 4)
            }
            HStack(spacing: 8) {
                WebTextField(label: "Søk i installerte plugins", text: $query, prompt: "Søk i plugins", width: 240)
                ForEach(MSBPluginFilter.allCases, id: \.self) { f in
                    WebChip(title: f.label, isActive: filter == f) { filter = f }
                }
            }
            .padding(.bottom, 2)
            if let installedError, installed == nil {
                MSBErrorBox(message: installedError) { Task { await load() } }
            } else if installed == nil {
                MSBLoadingCard()
            } else if visible.isEmpty {
                MacSettingsGroup { MacSettingsEmpty(title: "Ingen plugins her") }
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 300), spacing: 12, alignment: .top)], alignment: .leading, spacing: 12) {
                    ForEach(visible) { p in card(p) }
                }
            }
        }
        .task(id: ready) { await load() }
        .onChange(of: openRepos, initial: true) { _, open in
            if open {
                drawer = .repos
                openRepos = false
            }
        }
        .sheet(item: $configuring) { p in
            MSBPluginSettingsDrawer(plugin: p, category: categories[MSBPluginCatalog.normGuid(p.pluginId)],
                                    onClose: { configuring = nil },
                                    onOpenSources: {
                                        configuring = nil
                                        onOpenSources()
                                    })
                .environment(model)
                .environment(router)
        }
        .sheet(item: $drawer) { kind in
            Group {
            switch kind {
            case .catalog:
                MSBCatalogDrawer(catalog: catalog, error: catalogError, onRetry: { Task { await load() } },
                                 onInstall: { p in
                                     act("\(p.name) installeres – start Jellyfin på nytt for å ta den i bruk") {
                                         try await $0.msbInstallPlugin(guid: p.guid, name: p.name, version: p.versions.first?.version,
                                                                       repositoryUrl: p.versions.first?.repositoryUrl)
                                     }
                                 },
                                 onClose: { drawer = nil })
            case .repos:
                MSBReposDrawer(onClose: {
                    drawer = nil
                    Task { await load() }
                })
                .environment(model)
                .environment(router)
            }
            }
        }
        .sheet(item: $uninstalling) { p in
            MSBConfirmDialog(title: "Avinstallere?", message: "Avinstallere \(p.name)?", confirmTitle: "Avinstaller", danger: true,
                             onCancel: { uninstalling = nil }) {
                uninstalling = nil
                act("\(p.name) fjernes ved neste omstart") { try await $0.msbUninstallPlugin(p) }
            }
        }
    }

    private func load() async {
        guard ready else {
            installed = []
            catalog = []
            return
        }
        let api = model.api
        async let i = api.msbPlugins()
        async let c = api.msbPluginCatalog()
        do {
            installed = try await i
            installedError = nil
        } catch is CancellationError {
        } catch {
            installedError = error.localizedDescription
        }
        do {
            catalog = try await c
            catalogError = nil
        } catch is CancellationError {
        } catch {
            catalogError = error.localizedDescription
        }
    }

    private func act(_ ok: String, _ work: @escaping (APIClient) async throws -> Void) {
        let api = model.api
        Task {
            do {
                try await work(api)
                router.show(ok, tone: .success)
                await load()
                onChanged()
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }

    private func versionText(_ p: MSBInstalledPlugin, _ up: MSBCatalogPlugin?) -> Text {
        let base = Text("v\(p.version)")
        guard let latest = up?.versions.first else { return base }
        let next = Text("v\(latest.version)").foregroundColor(WebUI.accentLight)
        return base + Text(" → ") + next
    }

    private func card(_ p: MSBInstalledPlugin) -> some View {
        let up = updates[p.name.lowercased()]
        let tone: MacDot.Tone = p.status == "active" ? .green : msbAttention.contains(p.status) ? (p.status == "malfunctioned" ? .red : .amber) : .none
        let desc = MSBPluginCatalog.description(name: p.name, id: p.pluginId, description: p.description)
        let shape = RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous)
        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                MSBPluginIcon(name: p.name, id: p.pluginId, description: p.description, category: categories[MSBPluginCatalog.normGuid(p.pluginId)])
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.name).font(.web(WebUI.fsBody, .semibold)).lineLimit(2)
                    versionText(p, up)
                        .font(.web(WebUI.fsCaption))
                        .monospacedDigit()
                        .foregroundStyle(WebUI.text3)
                }
            }
            Text(desc.isEmpty ? "Ingen beskrivelse." : desc)
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
                .lineSpacing(2)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 8) {
                MacDot(tone: tone)
                Text(msbPluginStatus[p.status] ?? p.status).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                Spacer(minLength: 0)
                if p.status != "deleted" {
                    WebSwitch(isOn: Binding(get: { p.status != "disabled" }, set: { on in
                        act(on ? "\(p.name) slås på ved neste omstart" : "\(p.name) slås av ved neste omstart") {
                            try await $0.msbSetPluginEnabled(p, on)
                        }
                    }), label: "\(p.name) på")
                }
            }
            HStack(spacing: 6) {
                if let up, let latest = up.versions.first {
                    Button("Oppdater") {
                        act("Oppdaterer \(p.name)") {
                            try await $0.msbInstallPlugin(guid: up.guid, name: up.name, version: latest.version, repositoryUrl: latest.repositoryUrl)
                        }
                    }
                    .buttonStyle(.webSmallPrimary)
                }
                if p.hasConfiguration {
                    Button("Konfigurer") { configuring = p }.buttonStyle(.webSmall)
                }
                if p.canUninstall {
                    Button("Avinstaller") { uninstalling = p }.buttonStyle(.webSmallGhost)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(shape.fill(WebUI.surface2))
        .overlay(shape.strokeBorder(WebUI.line, lineWidth: 1))
    }
}

// MARK: - Installer plugins (CatalogDrawer)

private struct MSBCatalogDrawer: View {
    let catalog: [MSBCatalogPlugin]?
    let error: String?
    let onRetry: () -> Void
    let onInstall: (MSBCatalogPlugin) -> Void
    let onClose: () -> Void
    @State private var query = ""
    @State private var category = ""

    private var categories: [String] {
        Array(Set((catalog ?? []).map(\.category))).sorted()
    }

    private var list: [MSBCatalogPlugin] {
        let n = query.trimmingCharacters(in: .whitespaces).lowercased()
        return (catalog ?? []).filter { p in
            (category.isEmpty || p.category == category)
                && (n.isEmpty || "\(p.name) \(p.description) \(p.owner ?? "")".lowercased().contains(n))
        }
    }

    var body: some View {
        MSBDrawer("Installer plugins", systemImage: "puzzlepiece", wide: true, onClose: onClose) {
            MacSettingsFlow(spacing: 8) {
                WebTextField(label: "Søk i katalogen", text: $query, prompt: "Søk i katalogen", width: 240)
                WebChip(title: "Alle", isActive: category.isEmpty) { category = "" }
                ForEach(categories, id: \.self) { c in
                    WebChip(title: c, isActive: category == c) { category = c }
                }
            }
            if let error, catalog == nil {
                MSBErrorBox(message: error, retry: onRetry)
            } else if let catalog {
                if list.isEmpty {
                    MacSettingsGroup {
                        MacSettingsEmpty(title: catalog.isEmpty ? "Katalogen er tom" : "Ingen treff",
                                         message: catalog.isEmpty ? "Sjekk plugin-kildene og at serveren har internettilgang." : nil)
                    }
                } else {
                    MacSettingsGroup {
                        ForEach(list) { p in row(p) }
                    }
                }
            } else {
                MSBLoadingCard()
            }
        }
    }

    private func row(_ p: MSBCatalogPlugin) -> some View {
        let desc = MSBPluginCatalog.description(name: p.name, id: p.guid, description: p.description)
        let meta = [p.category, p.versions.first.map { "v\($0.version)" }, p.versions.first?.repositoryName ?? p.owner]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return HStack(alignment: .center, spacing: 16) {
            MSBPluginIcon(name: p.name, id: p.guid, description: p.description, category: p.category, size: 36)
            VStack(alignment: .leading, spacing: 4) {
                Text(p.name).font(.web(WebUI.fsBody, .medium))
                Text(meta).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                if !desc.isEmpty {
                    Text(desc).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if p.installed {
                MacAPill(text: "Installert", tone: .green)
            } else {
                Button("Installer") { onInstall(p) }
                    .buttonStyle(.webSmallPrimary)
                    .disabled(p.versions.isEmpty)
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
    }
}

// MARK: - Plugin-kilder (ReposDrawer)

private struct MSBReposDrawer: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let onClose: () -> Void
    @State private var repos: [MSBPluginRepo]?
    @State private var error: String?
    @State private var suggested: [MSBSuggestedRepo] = []
    @State private var draft: [MSBPluginRepo]?
    @State private var busy = false

    private var list: [MSBPluginRepo] { draft ?? repos ?? [] }
    private var introSkipper: MSBSuggestedRepo? { suggested.first { $0.name.range(of: "intro", options: .caseInsensitive) != nil } }
    private var hasIntroSkipper: Bool { list.contains { $0.url.range(of: "intro-skipper", options: .caseInsensitive) != nil } }
    private var themeSongs: MSBSuggestedRepo? { suggested.first { $0.name.range(of: "theme songs", options: .caseInsensitive) != nil } }
    private var hasThemeSongs: Bool {
        guard let themeSongs else { return false }
        return list.contains { $0.url.trimmingCharacters(in: .whitespaces) == themeSongs.url }
    }

    var body: some View {
        MSBDrawer("Plugin-kilder", systemImage: "shippingbox", onClose: onClose) {
            if let s = introSkipper, !hasIntroSkipper {
                MacSettingsGroup {
                    MSBNote(text: Text("Intro Skipper").bold() + Text(" finner intro og rulletekst automatisk, så «Hopp over intro» virker på alle serier.")) {
                        Button("Legg til") { save(list + [MSBPluginRepo(name: s.name, url: s.url, enabled: true)]) }
                            .buttonStyle(.webSmallPrimary)
                            .disabled(busy)
                    }
                    .msbNoteRow()
                }
            }
            if let s = themeSongs, !hasThemeSongs, repos != nil {
                MacSettingsGroup {
                    MSBNote(text: Text("Theme Songs").bold()
                            + Text(" henter temasanger til serier og filmer, så Temamusikk virker uten egne filer. Kilden er fra en annen utvikler (danieladov), ikke Jellyfin.")) {
                        Button("Legg til") { save(list + [MSBPluginRepo(name: s.name, url: s.url, enabled: true)]) }
                            .buttonStyle(.webSmallPrimary)
                            .disabled(busy)
                    }
                    .msbNoteRow()
                }
            }
            if let error, repos == nil {
                MSBErrorBox(message: error) { Task { await load() } }
            } else if repos == nil {
                MSBLoadingCard()
            } else {
                MacSettingsGroup {
                    if list.isEmpty {
                        MacSettingsEmpty(title: "Ingen kilder")
                    }
                    ForEach(Array(list.enumerated()), id: \.offset) { i, x in
                        HStack(spacing: 8) {
                            WebTextField(label: "Navn", text: Binding(get: { list.indices.contains(i) ? list[i].name : "" },
                                                                      set: { v in update(i) { $0.name = v } }),
                                         prompt: "Navn", width: 140)
                            WebTextField(label: "Adresse", text: Binding(get: { list.indices.contains(i) ? list[i].url : "" },
                                                                         set: { v in update(i) { $0.url = v } }),
                                         prompt: "https://…/manifest.json", width: nil, mono: true)
                            WebSwitch(isOn: Binding(get: { list.indices.contains(i) ? list[i].enabled : false },
                                                    set: { v in update(i) { $0.enabled = v } }),
                                      label: "Bruk \(x.name.isEmpty ? "kilden" : x.name)")
                            MSBIconButton(systemImage: "trash", label: "Fjern \(x.name.isEmpty ? "kilden" : x.name)") {
                                var next = list
                                next.remove(at: i)
                                draft = next
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 12)
                    }
                }
            }
        } footer: {
            Button { draft = list + [MSBPluginRepo(name: "", url: "", enabled: true)] } label: { Label("Legg til kilde", systemImage: "plus") }
                .buttonStyle(.web)
            Spacer(minLength: 0)
            Button("Forkast") { draft = nil }
                .buttonStyle(.web)
                .disabled(draft == nil || busy)
            Button("Lagre") { save(list) }
                .buttonStyle(.webPrimary)
                .disabled(busy || draft == nil)
        }
        .task { await load() }
    }

    private func update(_ i: Int, _ change: (inout MSBPluginRepo) -> Void) {
        var next = list
        guard next.indices.contains(i) else { return }
        change(&next[i])
        draft = next
    }

    private func load() async {
        let api = model.api
        do {
            repos = try await api.msbPluginRepositories()
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
        suggested = (try? await api.msbSuggestedRepositories()) ?? []
    }

    private func save(_ next: [MSBPluginRepo]) {
        busy = true
        let api = model.api
        let cleaned = next.filter { !$0.url.trimmingCharacters(in: .whitespaces).isEmpty }
        Task {
            defer { busy = false }
            do {
                repos = try await api.msbSavePluginRepositories(cleaned)
                draft = nil
                router.show("Plugin-kildene er lagret – katalogen oppdateres", tone: .success)
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}

// MARK: - Skjemaene for kjente plugins (pluginForm.ts)

enum MSBFieldKind { case bool, number, text, secret, url, select, list, json }

struct MSBFormField {
    var key: String
    var kind: MSBFieldKind
    var label: String
    var help: String? = nil
    var options: [(value: String, label: String)] = []
    var min: Double? = nil
    var max: Double? = nil
    var unit: String? = nil
    var placeholder: String? = nil
}

struct MSBFormSection {
    var title: String
    var fields: [MSBFormField]
}

struct MSBPluginForm {
    var sections: [MSBFormSection]
    /// Felt som ikke er brukerinnstillinger og ikke vises i det generiske skjemaet.
    var hidden: [String] = []
}

struct MSBBuiltForm {
    var sections: [MSBFormSection]
    var rest: [MSBFormField]
    var custom: Bool
}

enum MSBPluginForms {
    /// Samme regel som serveren: disse feltene maskeres med ••••••••.
    static let secretMask = "••••••••"

    static func isSecretKey(_ key: String) -> Bool {
        key.range(of: "(password|apikey|api_key|token|secret|pin)$", options: [.regularExpression, .caseInsensitive]) != nil
    }

    private static func b(_ key: String, _ label: String, _ help: String? = nil) -> MSBFormField {
        MSBFormField(key: key, kind: .bool, label: label, help: help)
    }

    private static func n(_ key: String, _ label: String, _ help: String? = nil, min: Double? = 0, max: Double? = nil, unit: String? = nil) -> MSBFormField {
        MSBFormField(key: key, kind: .number, label: label, help: help, min: min, max: max, unit: unit)
    }

    private static func t(_ key: String, _ label: String, _ help: String? = nil, unit: String? = nil, placeholder: String? = nil) -> MSBFormField {
        MSBFormField(key: key, kind: .text, label: label, help: help, unit: unit, placeholder: placeholder)
    }

    private static func s(_ key: String, _ label: String, _ help: String? = nil, placeholder: String? = nil) -> MSBFormField {
        MSBFormField(key: key, kind: .secret, label: label, help: help, placeholder: placeholder)
    }

    private static func u(_ key: String, _ label: String, _ help: String? = nil, placeholder: String? = nil) -> MSBFormField {
        MSBFormField(key: key, kind: .url, label: label, help: help, placeholder: placeholder)
    }

    private static func sel(_ key: String, _ label: String, _ options: [(String, String)], _ help: String? = nil) -> MSBFormField {
        MSBFormField(key: key, kind: .select, label: label, help: help, options: options.map { (value: $0.0, label: $0.1) })
    }

    private static func sizes(_ list: [String]) -> [(String, String)] {
        [("", "Standard")] + list.map { ($0, $0 == "original" ? "Original" : $0) }
    }

    private static let titlePref: [(String, String)] = [("Localized", "Lokalt språk"), ("Japanese", "Japansk"), ("JapaneseRomaji", "Japansk med latinske bokstaver")]
    private static let defaultGenre: [(String, String)] = [("None", "Ingen"), ("Anime", "Anime"), ("Animation", "Animasjon")]

    static let forms: [String: MSBPluginForm] = [
        "tmdb": MSBPluginForm(sections: [
            MSBFormSection(title: "Innhold", fields: [
                b("ImportSeasonName", "Hent sesongnavn", "Bruk navnene TMDb har på sesongene i stedet for «Sesong 1», «Sesong 2» …"),
                b("ExcludeTagsMovies", "Ikke hent stikkord for filmer", "Stikkordene fra TMDb legges ikke på filmene."),
                b("ExcludeTagsSeries", "Ikke hent stikkord for serier", "Stikkordene fra TMDb legges ikke på seriene."),
                b("IncludeAdult", "Ta med innhold for voksne i søk", "Lar TMDb svare med titler merket for voksne når Jellyfin leter etter treff."),
            ]),
            MSBFormSection(title: "Rolleliste", fields: [
                n("MaxCastMembers", "Høyst antall skuespillere", "Så mange skuespillere hentes per film eller episode.", max: 1000, unit: "personer"),
                n("MaxCrewMembers", "Høyst antall i staben", "Regissør, manus, foto og resten av staben.", max: 1000, unit: "personer"),
                b("HideMissingCastMembers", "Skjul skuespillere uten bilde"),
                b("HideMissingCrewMembers", "Skjul stab uten bilde"),
            ]),
            MSBFormSection(title: "Bildestørrelser", fields: [
                sel("PosterSize", "Plakater", sizes(["w92", "w154", "w185", "w342", "w500", "w780", "original"]), "Større bilder ser bedre ut på TV, men tar mer plass."),
                sel("BackdropSize", "Bakgrunner", sizes(["w300", "w780", "w1280", "original"])),
                sel("LogoSize", "Logoer", sizes(["w45", "w92", "w154", "w185", "w300", "w500", "original"])),
                sel("ProfileSize", "Portretter", sizes(["w45", "w185", "h632", "original"])),
                sel("StillSize", "Episodebilder", sizes(["w92", "w185", "w300", "original"])),
            ]),
            MSBFormSection(title: "Nøkkel for Jellyfin", fields: [
                s("TmdbApiKey", "Egen API-nøkkel (valgfritt)", "La feltet stå tomt for å bruke nøkkelen som følger med Jellyfin."),
            ]),
        ]),
        "omdb": MSBPluginForm(sections: [
            MSBFormSection(title: "Innhold", fields: [
                b("CastAndCrew", "Hent rolleliste fra OMDb", "Skuespillere og stab fra OMDb, i tillegg til karakterer, priser og beskrivelser."),
            ]),
        ]),
        "musicbrainz": MSBPluginForm(sections: [
            MSBFormSection(title: "Server", fields: [
                u("Server", "Adresse", "Bytt bare hvis du har et eget MusicBrainz-speil.", placeholder: "https://musicbrainz.org"),
                n("RateLimit", "Pause mellom forespørsler", "Minst 1 sekund mot musicbrainz.org. Et eget speil kan gå fortere.", unit: "s"),
            ]),
            MSBFormSection(title: "Innhold", fields: [
                b("ReplaceArtistName", "Bytt ut artistnavn", "Bruk navnet fra MusicBrainz i stedet for navnet i filene."),
            ]),
        ]),
        "audiodb": MSBPluginForm(sections: [
            MSBFormSection(title: "Innhold", fields: [
                b("ReplaceAlbumName", "Bytt ut albumnavn", "Bruk albumnavnet fra AudioDB i stedet for navnet i filene."),
            ]),
        ]),
        "studio": MSBPluginForm(sections: [
            MSBFormSection(title: "Kilde", fields: [
                u("RepositoryUrl", "Bildearkiv", "Mappen med logoer for studioer og TV-kanaler. Tomt felt gir Jellyfins standardarkiv.", placeholder: "https://…/studios"),
            ]),
        ]),
        "tvdb": MSBPluginForm(sections: [
            MSBFormSection(title: "Konto", fields: [
                s("SubscriberPIN", "Abonnent-PIN", "PIN-koden fra TVDB-abonnementet ditt. TheTVDB krever den for å svare."),
            ]),
            MSBFormSection(title: "Innhold", fields: [
                t("FallbackLanguages", "Reservespråk", "Språkkoder skilt med komma, brukt når det ikke finnes tekst på bibliotekets språk.", placeholder: "en, sv"),
                b("FallbackToOriginalLanguage", "Bruk originalspråket som siste reserve"),
                b("OriginalTitle", "Hent originaltittel"),
                b("ImportSeasonName", "Hent sesongnavn"),
                b("IncludeMissingSpecials", "Ta med manglende spesialepisoder", "Gjelder visningen av episoder du mangler."),
                b("RemoveAllMissingEpisodesOnRefresh", "Fjern manglende episoder ved oppdatering"),
                b("IncludeOriginalCountryInTags", "Legg opprinnelsesland til som stikkord"),
            ]),
            MSBFormSection(title: "Mellomlager og oppdatering", fields: [
                n("CacheDurationInHours", "Hold svar i", "For søk og enkeltoppslag.", min: 1, unit: "timer"),
                n("CacheDurationInDays", "Hold serier og episoder i", min: 1, unit: "dager"),
                n("MetadataUpdateInHours", "Se etter endringer hos TVDB hver", "Gjelder den planlagte oppgaven «Se etter oppdateringer».", min: 1, unit: "time"),
                b("UpdateSeriesScheduledTask", "Oppdater serier"),
                b("UpdateSeasonScheduledTask", "Oppdater sesonger"),
                b("UpdateEpisodeScheduledTask", "Oppdater episoder"),
                b("UpdateMovieScheduledTask", "Oppdater filmer"),
                b("UpdatePersonScheduledTask", "Oppdater personer"),
            ]),
        ]),
        "fanart": MSBPluginForm(sections: [
            MSBFormSection(title: "Konto", fields: [
                s("PersonalApiKey", "Personlig API-nøkkel (valgfritt)", "Med en egen nøkkel fra fanart.tv kommer nye bilder fram raskere."),
            ]),
        ]),
        "opensubtitles": MSBPluginForm(sections: [
            MSBFormSection(title: "Konto på OpenSubtitles.com", fields: [
                t("Username", "Brukernavn"),
                s("Password", "Passord"),
            ]),
        ], hidden: ["CredentialsInvalid"]),
        "anidb": MSBPluginForm(sections: [
            MSBFormSection(title: "Titler", fields: [
                sel("TitlePreference", "Tittelspråk", titlePref, "Originaltittelen er alltid japansk med latinske bokstaver."),
                n("TitleSimilarityThreshold", "Krav til likhet ved søk", "Hvor like titlene må være for å regnes som treff.", max: 100, unit: "%"),
                b("IgnoreSeason", "Se bort fra sesongnummer"),
                b("UseAniDbSeasonNames", "Gi sesonger navn fra AniDB"),
                b("AniDbReplaceGraves", "Bytt ut ` med ' i titler"),
            ]),
            MSBFormSection(title: "Sjangre og stikkord", fields: [
                b("ImportGenres", "Hent sjangre"),
                n("MaxGenres", "Høyst antall sjangre", max: 50),
                sel("AnimeDefaultGenre", "Sjanger som alltid legges til", defaultGenre),
                b("TidyGenreList", "Rydd i sjangerlisten"),
                b("TitleCaseGenres", "Stor forbokstav i sjangre"),
                b("ImportTags", "Hent stikkord"),
                n("MinimumTagWeight", "Minste vekt for stikkord", "Høyere tall gir bare stikkordene som beskriver serien best.", max: 600),
                b("InfoboxTagsOnly", "Bare stikkordene i faktaboksen"),
                b("IncludeAdultTags", "Ta med stikkord for voksne"),
                t("TagBlacklist", "Stikkord som aldri hentes", "Ett per linje eller skilt med komma."),
            ]),
            MSBFormSection(title: "Innhold", fields: [
                b("ImportCommunityRating", "Hent karakter fra AniDB"),
                b("CastShowsCharacters", "Vis rollefigurene i rollelisten", "Figurene står med navnet til stemmeskuespilleren."),
                b("EnableSimilarItems", "Foreslå lignende anime"),
                b("PublishMappedIds", "Legg til TVDB- og TMDB-ID-er", "Lar bildekildene (TMDb, TheTVDB, Fanart) finne bilder til serien."),
                b("UseAniBridgeMappings", "Bruk AniBridge-koblingene"),
            ]),
            MSBFormSection(title: "Forespørsler", fields: [
                n("MaxCacheAge", "Bruk lagrede data i", "Minst 7 dager.", min: 7, unit: "dager"),
                n("RequestIntervalMs", "Pause mellom forespørsler", "Minst 2500 ms. AniDB stenger ute klienter som spør for ofte.", min: 2500, unit: "ms"),
            ]),
        ], hidden: ["AniDbBannedUntilUtc", "AniDbBanBackoffMinutes"]),
        "anilist": MSBPluginForm(sections: [
            MSBFormSection(title: "Titler og personer", fields: [
                sel("TitlePreference", "Tittelspråk", titlePref),
                sel("OriginalTitlePreference", "Originaltittel", titlePref),
                sel("PersonLanguageFilterPreference", "Stemmeskuespillere", [("Localized", "Lokalt språk"), ("Japanese", "Japansk"), ("All", "Alle")]),
                sel("PersonRoleFilterPreference", "Roller som tas med", [("Main", "Hovedroller"), ("Supporting", "Hoved- og biroller"), ("Background", "Alle roller")]),
                n("MaxPeople", "Høyst antall personer", "0 = ingen grense."),
                sel("StudioFilterPreference", "Studioer", [("MainOnly", "Bare hovedstudioet"), ("AnimationStudioOnly", "Bare animasjonsstudioer"), ("All", "Alle")]),
            ]),
            MSBFormSection(title: "Innhold", fields: [
                b("AddOverview", "Hent beskrivelse"),
                n("MaxGenres", "Høyst antall sjangre", "0 = ingen grense."),
                sel("AnimeDefaultGenre", "Sjanger som alltid legges til", defaultGenre),
                n("MaxTags", "Høyst antall stikkord", "0 = ingen grense."),
                n("MinTagRank", "Minste rangering for stikkord", max: 100, unit: "%"),
                b("AniListShowSpoilerTags", "Ta med stikkord som avslører handlingen"),
                b("AniDbReplaceGraves", "Bytt ut ` med ' i titler"),
            ]),
            MSBFormSection(title: "Avansert", fields: [
                n("AniDbRateLimit", "Forespørsler per minutt"),
                b("UseAnitomyLibrary", "Tolk filnavn med Anitomy"),
            ]),
        ]),
        "introskipper": MSBPluginForm(sections: [
            MSBFormSection(title: "Hva som letes etter", fields: [
                b("AutoDetectIntros", "Analyser nye episoder automatisk"),
                b("ScanIntroduction", "Intro"),
                b("ScanCredits", "Rulletekst"),
                b("ScanRecap", "«Tidligere i serien»"),
                b("ScanPreview", "Forhåndsvisning av neste episode"),
                b("ScanCommercial", "Reklame"),
                b("AnalyzeSeasonZero", "Analyser spesialepisoder (sesong 0)"),
                b("UpdateMediaSegments", "Lagre som mediesegmenter i Jellyfin", "Skjold leser segmentene og viser «Hopp over intro» i alle appene."),
            ]),
            MSBFormSection(title: "Lengder", fields: [
                n("MinimumIntroDuration", "Korteste intro", unit: "s"),
                n("MaximumIntroDuration", "Lengste intro", unit: "s"),
                n("MinimumCreditsDuration", "Korteste rulletekst", unit: "s"),
                n("MaximumCreditsDuration", "Lengste rulletekst (episoder)", unit: "s"),
                n("MaximumMovieCreditsDuration", "Lengste rulletekst (filmer)", unit: "s"),
            ]),
            MSBFormSection(title: "Lyd", fields: [
                t("PreferredAudioLanguage", "Foretrukket lydspor", "Språkkode, f.eks. jpn eller nor. Tomt felt gir standardsporet.", placeholder: "jpn"),
                b("PreferAudioStreamWithMostChannels", "Velg lydsporet med flest kanaler"),
            ]),
        ]),
        "merge": MSBPluginForm(sections: [
            MSBFormSection(title: "Mapper", fields: [
                MSBFormField(key: "LocationsExcluded", kind: .list, label: "Mapper som ikke slås sammen",
                             help: "Utgaver i disse mappene står alltid hver for seg.", placeholder: "/media/Filmer/Samling"),
            ]),
        ]),
        "kodi": MSBPluginForm(sections: [
            MSBFormSection(title: "Synk", fields: [
                b("IsEnabled", "Følg med på endringer"),
                t("RetDays", "Hold endringer i", "Antall dager. 0 = for alltid.", unit: "dager", placeholder: "0"),
            ]),
            MSBFormSection(title: "Hva som følges", fields: [
                b("TkMovies", "Filmer"), b("TkTvShows", "Serier"), b("TkMusic", "Musikk"), b("TkMusicVideos", "Musikkvideoer"), b("TkBoxSets", "Samlinger"),
            ]),
        ]),
    ]

    /// «MaxCastMembers» → «Max cast members», «TMDbApiKey» → «TMDb api key».
    static func humanize(_ key: String) -> String {
        let spaced = key.replacingOccurrences(of: "_", with: " ")
            .replacingOccurrences(of: "([a-z0-9])([A-Z])", with: "$1 $2", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
        let words = spaced.split(whereSeparator: { $0 == " " || $0 == "\t" }).map(String.init)
        return words.enumerated().map { i, w in
            if i == 0 { return w.prefix(1).uppercased() + w.dropFirst() }
            if w.range(of: "^[A-Z0-9]{2,}$", options: .regularExpression) != nil
                || w.range(of: "^[A-Z][a-z]*[A-Z]", options: .regularExpression) != nil { return w }
            return w.lowercased()
        }.joined(separator: " ")
    }

    /// Felt for verdier ingen skjema kjenner: bryter, tallfelt, tekstfelt, enkel liste eller JSON.
    static func genericField(_ key: String, _ value: MSBJSON) -> MSBFormField {
        let label = humanize(key)
        switch value {
        case .bool: return MSBFormField(key: key, kind: .bool, label: label)
        case .number: return MSBFormField(key: key, kind: .number, label: label)
        case .array(let a) where a.allSatisfy({ if case .string = $0 { return true }; if case .number = $0 { return true }; return false }):
            return MSBFormField(key: key, kind: .list, label: label)
        case .array, .object:
            return MSBFormField(key: key, kind: .json, label: label, help: "Sammensatt verdi – redigeres som JSON.")
        default:
            return MSBFormField(key: key, kind: isSecretKey(key) ? .secret : .text, label: label)
        }
    }

    static func build(glyph: String, config: MSBJSON) -> MSBBuiltForm {
        let form = forms[glyph]
        var used = Set(form?.hidden ?? [])
        let keys = config.keys
        let sections = (form?.sections ?? [])
            .map { MSBFormSection(title: $0.title, fields: $0.fields.filter { keys.contains($0.key) }) }
            .filter { !$0.fields.isEmpty }
        for s in sections { for f in s.fields { used.insert(f.key) } }
        let rest = config.pairs.filter { !used.contains($0.key) }.map { genericField($0.key, $0.value) }
        return MSBBuiltForm(sections: sections, rest: rest, custom: !sections.isEmpty)
    }

    /// Tomme linjer bort; tall forblir tall når listen var tall.
    static func cleanList(_ items: [String], numeric: Bool) -> MSBJSON {
        let out = items.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if numeric { return .array(out.compactMap { Double($0) }.filter(\.isFinite).map { MSBJSON.number($0) }) }
        return .array(out.map { MSBJSON.string($0) })
    }

    /// Feltene som er endret (serveren legger dem oppå det som er lagret).
    static func changedFields(_ original: MSBJSON, _ draft: MSBJSON) -> MSBJSON {
        .object(draft.pairs.filter { original[$0.key] != $0.value })
    }
}

// MARK: - Innstillingsarket for en plugin (PluginSettingsDrawer)

struct MSBPluginSettingsDrawer: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let plugin: MSBInstalledPlugin
    let category: String?
    let onClose: () -> Void
    let onOpenSources: () -> Void
    @State private var original: MSBJSON?
    @State private var draft: MSBJSON?
    @State private var loadError: String?
    @State private var json: String?
    @State private var busy = false
    /// Øker ved «Forkast» og etter lagring, så listefeltene begynner på nytt.
    @State private var gen = 0
    @State private var skjoldKey: Bool?

    private var visual: MSBPluginVisual {
        MSBPluginCatalog.visual(name: plugin.name, id: plugin.pluginId, description: plugin.description, category: category)
    }

    private var form: MSBBuiltForm? {
        original.map { MSBPluginForms.build(glyph: visual.glyph, config: $0) }
    }

    private var jsonResult: (value: MSBJSON?, error: String?) {
        guard let json else { return (nil, nil) }
        do {
            let parsed = try MSBJSON.parse(json)
            return parsed.isObject ? (parsed, nil) : (nil, "Må være et JSON-objekt")
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    private var changes: MSBJSON {
        guard let original, let draft else { return .object([]) }
        return MSBPluginForms.changedFields(original, draft)
    }

    private var dirty: Bool {
        if json != nil {
            guard let v = jsonResult.value else { return false }
            return v != original
        }
        return !changes.pairs.isEmpty
    }

    var body: some View {
        MSBDrawer("\(plugin.name) – innstillinger", systemImage: "puzzlepiece", onClose: onClose) {
            head
            if let loadError, original == nil {
                MSBErrorBox(message: loadError) { Task { await load() } }
            } else if let draft, let form {
                if let json {
                    Text("Alle innstillingene som JSON. Hemmelige felt står som \(MSBPluginForms.secretMask) og beholdes hvis du ikke endrer dem.")
                        .font(.web(WebUI.fsSmall))
                        .foregroundStyle(WebUI.text2)
                        .fixedSize(horizontal: false, vertical: true)
                    MSBCodeEditor(label: "Plugin-innstillinger (JSON)", text: Binding(get: { json }, set: { self.json = $0 }))
                    if let error = jsonResult.error {
                        WebErrorLine(text: "Ugyldig JSON: \(error)")
                    }
                } else {
                    notes(draft)
                    ForEach(Array(form.sections.enumerated()), id: \.offset) { _, s in
                        VStack(alignment: .leading, spacing: 8) {
                            Text(s.title).font(.web(WebUI.fsSmall, .semibold)).foregroundStyle(WebUI.text2).padding(.top, 4)
                            MacSettingsGroup {
                                ForEach(s.fields, id: \.key) { f in configRow(f, draft) }
                            }
                        }
                    }
                    if !form.rest.isEmpty {
                        if form.custom {
                            MSBDisclosure(title: "Flere innstillinger",
                                          description: "\(form.rest.count) \(form.rest.count == 1 ? "innstilling" : "innstillinger") til uten norsk oppsett ennå") {
                                MacSettingsGroup {
                                    ForEach(form.rest, id: \.key) { f in configRow(f, draft) }
                                }
                            }
                        } else {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Innstillinger").font(.web(WebUI.fsSmall, .semibold)).foregroundStyle(WebUI.text2).padding(.top, 4)
                                Text("Skjold har ikke eget oppsett for denne pluginen ennå. Feltene er hentet rett fra pluginens innstillinger.")
                                    .font(.web(WebUI.fsSmall))
                                    .foregroundStyle(WebUI.text2)
                                    .fixedSize(horizontal: false, vertical: true)
                                MacSettingsGroup {
                                    ForEach(form.rest, id: \.key) { f in configRow(f, draft) }
                                }
                            }
                        }
                    }
                    if form.sections.isEmpty && form.rest.isEmpty {
                        MacSettingsGroup {
                            MacSettingsEmpty(title: "Ingen innstillinger", message: "Denne pluginen har ingenting å stille inn.")
                        }
                    }
                }
            } else {
                MSBLoadingCard()
            }
        } footer: {
            Button {
                if json == nil, let draft { json = draft.serialized(pretty: true) } else { json = nil }
            } label: {
                Label(json == nil ? "Rediger som JSON" : "Tilbake til skjemaet", systemImage: "pencil")
            }
            .buttonStyle(.webSmallGhost)
            .disabled(draft == nil)
            Spacer(minLength: 0)
            Button("Forkast") { discard() }
                .buttonStyle(.web)
                .disabled(!dirty || busy)
            Button("Lagre") { save() }
                .buttonStyle(.webPrimary)
                .disabled(!dirty || busy || jsonResult.error != nil)
        }
        .task { await load() }
        .task {
            guard visual.glyph == "tmdb" else { return }
            if let settings = try? await model.api.msbJSON("GET", "/api/settings") {
                let key = settings["tmdbApiKey"] ?? MSBJSON.null
                skjoldKey = key != MSBJSON.null && key != MSBJSON.bool(false) && key != MSBJSON.string("")
            }
        }
    }

    private var head: some View {
        let v = visual
        return HStack(alignment: .top, spacing: 14) {
            MSBPluginIcon(name: plugin.name, id: plugin.pluginId, description: plugin.description, category: category, size: 52)
            VStack(alignment: .leading, spacing: 4) {
                Text(plugin.name).font(.web(WebUI.fsHeadline, .semibold))
                Text("v\(plugin.version) · \(v.category.label)")
                    .font(.web(WebUI.fsCaption))
                    .monospacedDigit()
                    .foregroundStyle(WebUI.text3)
                Text(v.known?.description ?? plugin.description)
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 2)
            }
        }
        .padding(.bottom, 4)
    }

    /// Merknader for enkelte plugins: Skjolds egen TMDB-nøkkel, avvist innlogging, Skjolds egne markører.
    @ViewBuilder
    private func notes(_ draft: MSBJSON) -> some View {
        switch visual.glyph {
        case "tmdb":
            MacSettingsGroup {
                MSBNote(tone: skjoldKey == false ? .amber : .info,
                        text: Text("Skjolds egen TMDB-nøkkel").bold()
                            + Text(" brukes til episodenavn, personsider og trailere, i tillegg til Jellyfin. ")
                            + Text(skjoldKey == true ? "Den er lagt inn. " : skjoldKey == false ? "Den er ikke lagt inn ennå. " : "")
                            + Text("Den legges inn under Kilder.")) {
                    Button("Til Kilder", action: onOpenSources).buttonStyle(.webSmall)
                }
                .msbNoteRow()
            }
        case "opensubtitles" where draft["CredentialsInvalid"] == MSBJSON.bool(true):
            MacSettingsGroup {
                MSBNote(tone: .red, text: Text("OpenSubtitles avviste brukernavnet eller passordet. Skriv dem inn på nytt og lagre."))
                    .msbNoteRow()
            }
        case "introskipper":
            MacSettingsGroup {
                MSBNote(text: Text("Skjold finner også intro og rulletekst selv (Intro og forhåndsbilder). Markørene fra Intro Skipper kommer i tillegg."))
                    .msbNoteRow()
            }
        default:
            EmptyView()
        }
    }

    private func configRow(_ f: MSBFormField, _ draft: MSBJSON) -> some View {
        let stack = f.kind == .list || f.kind == .json || f.kind == .url
        return MSBRow(stack: stack) {
            Text(f.label)
        } help: {
            if let help = f.help { Text(help) }
        } control: {
            MSBConfigControl(field: f, value: draft[f.key], original: original?[f.key]) { set(f.key, $0) }
                .id("\(f.key)-\(gen)")
        }
    }

    private func set(_ key: String, _ value: MSBJSON) {
        draft = (draft ?? .object([])).setting(key, value)
    }

    private func load() async {
        guard original == nil else { return }
        do {
            let config = try await model.api.msbPluginConfiguration(plugin.pluginId)
            original = config.isObject ? config : .object([])
            draft = original
            loadError = nil
        } catch is CancellationError {
        } catch {
            loadError = error.localizedDescription
        }
    }

    private func discard() {
        draft = original
        json = nil
        gen += 1
    }

    private func save() {
        guard original != nil else { return }
        let body: MSBJSON = json != nil ? (jsonResult.value ?? changes) : changes
        busy = true
        let api = model.api
        let id = plugin.pluginId
        let name = plugin.name
        Task {
            defer { busy = false }
            do {
                let saved = try await api.msbSavePluginConfiguration(id, body)
                let next = saved.isObject ? saved : (draft ?? .object([]))
                original = next
                draft = next
                json = nil
                gen += 1
                router.show("\(name) er lagret. Noen endringer gjelder først når Jellyfin har startet på nytt.", tone: .success)
            } catch {
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}

/// Kontrollen for ett felt (`ConfigControl`).
private struct MSBConfigControl: View {
    let field: MSBFormField
    let value: MSBJSON?
    let original: MSBJSON?
    let onChange: (MSBJSON) -> Void

    var body: some View {
        switch field.kind {
        case .bool:
            WebSwitch(isOn: Binding(get: { value == MSBJSON.bool(true) }, set: { onChange(.bool($0)) }), label: field.label)
        case .number:
            MSBNumberField(label: field.label,
                           value: Binding(get: { value?.doubleValue ?? 0 }, set: { onChange(.number($0)) }),
                           min: field.min, max: field.max, unit: field.unit)
        case .secret:
            WebTextField(label: field.label, text: textBinding, prompt: field.placeholder, secure: true, width: 280)
        case .url:
            WebTextField(label: field.label, text: textBinding, prompt: field.placeholder, width: nil, mono: true)
        case .select:
            WebSelect(label: field.label, value: Binding(get: { selectValue }, set: { onChange($0.isEmpty ? MSBJSON.null : MSBJSON.string($0)) }),
                      options: selectOptions)
        case .list:
            MSBListEditor(label: field.label, initial: value?.arrayValue ?? [], placeholder: field.placeholder, onChange: onChange)
        case .json:
            MSBJsonEditor(label: field.label, initial: value ?? .null, onChange: onChange)
        case .text:
            HStack(spacing: 8) {
                WebTextField(label: field.label, text: textBinding, prompt: field.placeholder, width: 280)
                if let unit = field.unit {
                    Text(unit).font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                }
            }
        }
    }

    /// Et felt som var null hos Jellyfin, blir null igjen når det tømmes.
    private var textBinding: Binding<String> {
        Binding(get: { value?.displayText ?? "" }, set: { x in
            onChange(x.isEmpty && original == MSBJSON.null ? MSBJSON.null : MSBJSON.string(x))
        })
    }

    /// Jellyfin sender oppramstyper som tekst; eldre versjoner kan sende tallet.
    private var selectValue: String {
        guard let value, value != MSBJSON.null else { return "" }
        if case .number(let d) = value {
            let real = field.options.filter { !$0.value.isEmpty }
            let i = Int(d)
            return real.indices.contains(i) ? real[i].value : MSBJSON.format(d)
        }
        return value.displayText
    }

    private var selectOptions: [(value: String, label: String)] {
        let current = selectValue
        if field.options.contains(where: { $0.value == current }) { return field.options }
        return field.options + [(value: current, label: current)]
    }
}

/// Enkel liste: én linje per verdi, med «Legg til» og «Fjern» (`ListEditor`).
private struct MSBListEditor: View {
    let label: String
    let numeric: Bool
    var placeholder: String?
    let onChange: (MSBJSON) -> Void
    @State private var items: [String]

    init(label: String, initial: [MSBJSON], placeholder: String?, onChange: @escaping (MSBJSON) -> Void) {
        self.label = label
        self.placeholder = placeholder
        self.onChange = onChange
        numeric = !initial.isEmpty && initial.allSatisfy { if case .number = $0 { return true }; return false }
        _items = State(initialValue: initial.map(\.displayText))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if items.isEmpty {
                Text("Ingen ennå.").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3)
            }
            ForEach(Array(items.enumerated()), id: \.offset) { i, x in
                HStack(spacing: 6) {
                    WebTextField(label: "\(label) \(i + 1)",
                                 text: Binding(get: { items.indices.contains(i) ? items[i] : "" }, set: { v in
                                     var next = items
                                     guard next.indices.contains(i) else { return }
                                     next[i] = v
                                     update(next)
                                 }),
                                 prompt: placeholder, width: nil, mono: true)
                    MSBIconButton(systemImage: "trash", label: "Fjern \(x.isEmpty ? "linjen" : x)") {
                        var next = items
                        next.remove(at: i)
                        update(next)
                    }
                }
            }
            Button { items.append("") } label: { Label("Legg til", systemImage: "plus") }
                .buttonStyle(.webSmall)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func update(_ next: [String]) {
        items = next
        onChange(MSBPluginForms.cleanList(next, numeric: numeric))
    }
}

/// Sammensatt verdi som JSON (`JsonEditor`).
private struct MSBJsonEditor: View {
    let label: String
    let onChange: (MSBJSON) -> Void
    @State private var text: String
    @State private var error: String?

    init(label: String, initial: MSBJSON, onChange: @escaping (MSBJSON) -> Void) {
        self.label = label
        self.onChange = onChange
        _text = State(initialValue: initial.serialized(pretty: true))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            MSBCodeEditor(label: label, text: $text, height: 160)
            if let error { WebErrorLine(text: "Ugyldig JSON: \(error)") }
        }
        .onChange(of: text) { _, t in
            do {
                onChange(try MSBJSON.parse(t))
                error = nil
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

/// Sammenleggbar seksjon (`Disclosure`).
struct MSBDisclosure<Content: View>: View {
    let title: String
    var description: String?
    @ViewBuilder var content: Content
    @State private var open = false

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.easeOut(duration: 0.15)) { open.toggle() }
            } label: {
                HStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(title).font(.web(WebUI.fsBody, .medium)).foregroundStyle(WebUI.text)
                        if let description {
                            Text(description).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                        }
                    }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(WebUI.text3)
                        .rotationEffect(.degrees(open ? 180 : 0))
                }
                .padding(.horizontal, 24)
                .padding(.vertical, 18)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(open ? "Åpen" : "Lukket")
            if open {
                content
                    .padding(.horizontal, 16)
                    .padding(.bottom, 16)
            }
        }
        .background(shape.fill(Color.white.opacity(0.015)))
        .overlay(shape.strokeBorder(WebUI.line, lineWidth: 1))
    }
}
#endif
