#if !os(tvOS)
import SwiftUI

struct CatalogHit: Identifiable {
    var id: String { "\(series)-\(externalId)" }
    let monitored: Bool?, upcoming: Bool
    let title: String, poster: String?, art: String?, summary: String?, meta: String, label: String
    let series: Bool, externalId: Int, status: ArrStatus

    init(_ target: ArrRequestTarget) {
        let year: Int?, rating: Double?, runtime: Int?, genres: [String], partial: Bool
        switch target {
        case .movie(let m):
            monitored = m.monitored
            upcoming = m.upcoming && m.status != .available && !m.status.isActive
            (title, poster, art, summary, series, externalId, status) = (m.title, m.posterUrl, m.fanartUrl, m.overview, false, m.tmdbId, m.status)
            (year, rating, runtime, genres, partial) = (m.year, m.rating, m.runtime, m.genres, false)
        case .show(let s):
            monitored = s.monitored
            upcoming = s.upcoming && s.status != .available && !s.status.isActive
            (title, poster, art, summary, series, externalId, status) = (s.title, s.posterUrl, s.fanartUrl, s.overview, true, s.tvdbId, s.status)
            (year, rating, runtime, genres, partial) = (s.year, s.rating, s.runtime, s.genres, (s.episodeFileCount ?? 0) > 0)
        }
        let parts: [String?] = [year.map(String.init), runtime.map { "\($0 / 60) min" },
                                genres.prefix(3).joined(separator: ", "), rating.map { String(format: "★ %.1f", $0) }]
        meta = parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "  ·  ")
        label = upcoming ? "Kommer" : status.isActive ? status.label : status == .available ? "Lastet ned" : partial ? "Delvis lastet ned" : status.canRequest ? "Ikke lastet ned" : status.label
    }
}

private struct DownloadChoice: Identifiable, Encodable {
    let kind: String, externalId: Int, season: Int?, episode: Int?
    var manualOnly = false
    enum CodingKeys: String, CodingKey { case kind, externalId, season, episode }
    var id: String { "\(kind)-\(externalId)-\(season ?? -1)-\(episode ?? -1)" }
    var body: ArrRequestBody {
        guard let season else { return .movie(tmdbId: externalId) }
        if let episode { return .episodes(tvdbId: externalId, [.init(season: season, episode: episode)]) }
        return .show(tvdbId: externalId, seasons: .list([season]))
    }
}

struct SeriesCatalogButton: View {
    @Environment(AppModel.self) private var model
    let tvdbId: Int
    @State private var show: ArrShow?
    @State private var errorText: String?
    @State private var busy = false

    var body: some View {
        Button {
            busy = true
            errorText = nil
            Task {
                defer { busy = false }
                do {
                    show = try await model.api.get("/api/arr/show/\(tvdbId)", query: [.init(name: "season", value: "-1")])
                } catch { errorText = error.localizedDescription }
            }
        } label: {
            Label("Alle sesonger og nedlastinger", systemImage: "icloud.and.arrow.down")
        }
        .disabled(busy)
        .sheet(item: $show) { item in CatalogSheet(hit: CatalogHit(.show(item))).environment(model) }
        if let errorText { Text(errorText).font(.caption) }
    }
}

struct CatalogSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let hit: CatalogHit
    @State private var seasons: [ArrSeason] = []
    @State private var selected: Int?
    @State private var choice: DownloadChoice?
    @State private var info: ArrEpisode?
    @State private var message: String?
    @State private var loading = false
    private var season: ArrSeason? { seasons.first { $0.seasonNumber == selected } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if PhoneMetrics.isPhone {
                    phoneSummary
                } else {
                    ArtworkView(url: model.api.imageURL(hit.art ?? hit.poster, width: 1280), aspectRatio: 1.8, cornerRadius: 0)
                        .overlay(LinearGradient(colors: [.clear, .black.opacity(0.85)], startPoint: .center, endPoint: .bottom))
                        .overlay(alignment: .bottomLeading) { Text(hit.title).font(.largeTitle.bold()).padding() }
                    VStack(alignment: .leading, spacing: 18) {
                        Text(hit.meta).font(.subheadline.bold())
                        HStack {
                            Label(hit.label, systemImage: hit.status == .available ? "checkmark.circle" : "icloud")
                            Spacer()
                            if hit.series && selected == nil {
                                Button("Velg sesong") { selected = seasons.first?.seasonNumber }.disabled(seasons.isEmpty)
                            } else if !hit.series && hit.status.canRequest {
                                Button("Last ned") { choose() }
                            }
                        }.buttonStyle(.borderedProminent).tint(.orange)
                            .padding().background(.black.opacity(0.32), in: RoundedRectangle(cornerRadius: 18))
                        TorrentButton()
                        if let summary = hit.summary { Text(summary).foregroundStyle(.secondary) }
                    }.padding(.horizontal, 20)
                }
                VStack(alignment: .leading, spacing: 18) {
                    if hit.series { seasonList }
                    if loading { ProgressView() }
                    if let message { Text(message).foregroundStyle(.orange) }
                }.padding(.horizontal, 20).padding(.bottom, 30)
            }
        }
        .background(LinearGradient(colors: PhoneMetrics.isPhone ? [Theme.background, Theme.background] : [.black, Color(red: 0.29, green: 0.12, blue: 0.07), .black], startPoint: .topLeading, endPoint: .bottomTrailing))
        .overlay(alignment: PhoneMetrics.isPhone ? .topTrailing : .topLeading) {
            Button { dismiss() } label: { Image(systemName: PhoneMetrics.isPhone ? "xmark" : "chevron.left").frame(width: 44, height: 44).background(.ultraThinMaterial, in: Circle()) }
                .buttonStyle(.plain).accessibilityLabel("Lukk").padding()
        }
        .tint(Theme.accent)
        .preferredColorScheme(.dark)
        .task(id: selected) { if hit.series { await load() } }
        .sheet(item: $choice) { DownloadOptions(choice: $0, title: hit.title, manualOnly: $0.manualOnly).environment(model) }
        .sheet(item: $info) { ep in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(ep.code).foregroundStyle(.secondary)
                    Text(ep.title).font(.title.bold())
                    Text(ep.airDate?.formatted(date: .long, time: .omitted) ?? "")
                    Text(ep.overview ?? "Ingen beskrivelse tilgjengelig.")
                    Button("Ferdig") { info = nil }
                }.padding(24)
            }.presentationDetents([.medium, .large])
        }
        #if os(macOS)
        .frame(width: 720, height: 660)
        #endif
    }

    private var phoneSummary: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 14) {
                    ArtworkView(url: model.api.imageURL(hit.poster, width: ImageWidth.poster),
                                aspectRatio: 2.0 / 3, cornerRadius: 12).frame(width: 100)
                    VStack(alignment: .leading, spacing: 8) {
                        Text(hit.series ? "Sonarr · Serie" : "Radarr · Film")
                            .font(.caption.bold()).foregroundStyle(Theme.accent).padding(.trailing, 36)
                        Text(hit.title).font(.title2.bold())
                        if !hit.meta.isEmpty { Text(hit.meta).font(.subheadline).foregroundStyle(.secondary) }
                    }.fixedSize(horizontal: false, vertical: true)
                }
                HStack {
                    Label(hit.label, systemImage: hit.status == .available ? "checkmark.circle" : "icloud")
                    Spacer()
                    if let monitored = hit.monitored { Text(monitored ? "Overvåket" : "Ikke overvåket").foregroundStyle(.secondary) }
                }.font(.subheadline.weight(.medium))
                if let summary = hit.summary, !summary.isEmpty { Text(summary).foregroundStyle(.white.opacity(0.85)) }
            }
            .padding(16)
            .background {
                GeometryReader { geo in
                    RemoteImage(url: model.api.imageURL(hit.art ?? hit.poster, width: 720), placeholderSymbol: nil)
                        .frame(width: geo.size.width, height: geo.size.height)
                        .blur(radius: 22).overlay(.black.opacity(0.65))
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 22))
            if !hit.series {
                DownloadOptions(choice: DownloadChoice(kind: "radarr", externalId: hit.externalId, season: nil, episode: nil),
                                title: hit.title, embedded: true, manualOnly: !hit.status.canRequest)
            } else { TorrentButton() }
        }.padding(.horizontal, 16).padding(.top, 16)
    }

    @ViewBuilder private var seasonList: some View {
        Text("\(seasons.count) sesonger").font(.title2.bold())
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: 12) {
                ForEach(seasons) { s in
                    Button { selected = s.seasonNumber } label: {
                        ArtworkView(url: model.api.imageURL(hit.poster, width: 240), aspectRatio: 2.0 / 3)
                            .overlay(alignment: .bottom) {
                                Text(s.title).font(.headline).frame(maxWidth: .infinity).padding(.vertical, 8).background(.black.opacity(0.75))
                            }.frame(width: 112).clipShape(RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(selected == s.seasonNumber ? Color.orange : .clear, lineWidth: 3))
                    }.buttonStyle(.plain)
                }
            }.padding(3)
        }
        if let season {
            HStack {
                Text(season.title).font(.title2.bold())
                Spacer()
                if (season.episodes.isEmpty || season.episodes.contains(where: \.isMissing)) {
                    Button("Last ned sesongen") { choose() }.buttonStyle(.bordered)
                } else if PhoneMetrics.isPhone {
                    Button("Finn utgivelser") { choose(manual: true) }.buttonStyle(.bordered)
                }
            }
            if season.episodes.isEmpty && !loading {
                Button("Legg til i Sonarr og hent episoder") { Task { await load(prepare: true) } }
            }
            ForEach(season.episodes) { ep in
                HStack {
                    Button { info = ep } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Text("\(ep.code)  \(ep.title)").font(.headline)
                            Text(ep.status.label).font(.caption)
                            Text(ep.overview ?? "").lineLimit(2).foregroundStyle(.secondary)
                        }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                    if ep.hasAired && PhoneMetrics.isPhone && (!ep.status.canRequest || ep.libraryItemId != nil) {
                        Button { choose(ep.episodeNumber, manual: true) } label: {
                            Image(systemName: "magnifyingglass").frame(width: 44, height: 44)
                        }.buttonStyle(.plain).accessibilityLabel("Finn utgivelser for " + ep.code)
                    } else if ep.hasAired && ep.status.canRequest && ep.libraryItemId == nil {
                        Button { choose(ep.episodeNumber) } label: {
                            Image(systemName: "arrow.down.circle").font(.title2).frame(width: 44, height: 44)
                        }.buttonStyle(.plain).accessibilityLabel("Last ned \(ep.code)")
                    }
                }
                Divider()
            }
        }
    }

    private func choose(_ episode: Int? = nil, manual: Bool = false) {
        choice = DownloadChoice(kind: hit.series ? "sonarr" : "radarr", externalId: hit.externalId, season: selected, episode: episode, manualOnly: manual)
    }
    private func load(prepare: Bool = false) async {
        let number = selected
        loading = true
        message = nil
        defer { if selected == number { loading = false } }
        do {
            let path = "/api/arr/show/\(hit.externalId)"
            if prepare { _ = try await model.api.data("POST", path + "/prepare") }
            let result: ArrShowDetail = try await model.api.get(path, query: [.init(name: "season", value: String(number ?? -1))])
            guard !Task.isCancelled, selected == number else { return }
            seasons = result.seasons.filter { $0.seasonNumber > 0 } + result.seasons.filter { $0.seasonNumber == 0 }
            if prepare && season?.episodes.isEmpty == true { message = "Sonarr henter episodene. Prøv igjen om litt." }
        } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
}

private func bytes(_ n: Int64) -> String { ByteCountFormatter.string(fromByteCount: n, countStyle: .file) }

private struct ReleaseOption: Decodable, Identifiable {
    let `protocol`: String?
    let id: String, title: String, indexer: String?, quality: String?, size: Int64, seeders: Int?, leechers: Int?, rejected: Bool
}

private struct ReleaseResults: View {
    let results: [ReleaseOption]
    let select: (ReleaseOption) -> Void
    private enum Order: String, CaseIterable {
        case original = "Anbefalt", seeds = "Flest seedere", small = "Minst først", large = "Størst først"
    }
    @State private var order = Order.original
    @State private var query = ""
    @State private var quality = ""
    @State private var indexer = ""
    @State private var hideRejected = false

    private var visible: [ReleaseOption] {
        let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let rows = results.filter { r in
            (!hideRejected || !r.rejected) && (quality.isEmpty || quality == r.quality)
                && (indexer.isEmpty || indexer == r.indexer)
                && (term.isEmpty || r.title.localizedStandardContains(term))
        }
        switch order {
        case .original: return rows
        case .seeds: return rows.sorted { ($0.seeders ?? -1) > ($1.seeders ?? -1) }
        case .small: return rows.sorted { $0.size < $1.size }
        case .large: return rows.sorted { $0.size > $1.size }
        }
    }

    var body: some View {
        let rows = visible
        if results.isEmpty {
            Text("Ingen utgivelser funnet")
        } else {
            HStack {
                TextField("Søk i utgivelser", text: $query).textFieldStyle(.roundedBorder)
                Menu {
                    Picker("Sorter", selection: $order) {
                        ForEach(Order.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    Picker("Kvalitet", selection: $quality) {
                        Text("Alle kvaliteter").tag("")
                        ForEach(Set(results.compactMap(\.quality)).sorted(), id: \.self) { Text($0).tag($0) }
                    }
                    Picker("Indekser", selection: $indexer) {
                        Text("Alle indeksere").tag("")
                        ForEach(Set(results.compactMap(\.indexer)).sorted(), id: \.self) { Text($0).tag($0) }
                    }
                    Toggle("Skjul avviste", isOn: $hideRejected)
                    Button("Nullstill") {
                        query = ""; order = .original; quality = ""; indexer = ""; hideRejected = false
                    }
                } label: {
                    Image(systemName: "slider.horizontal.3").frame(width: 44, height: 44)
                }.accessibilityLabel("Filtrer og sorter utgivelsene")
            }
            Text([String(rows.count) + " av " + String(results.count), order.rawValue, quality, indexer,
                  hideRejected ? "Kun godkjente" : ""].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.caption).foregroundStyle(.secondary)
            ForEach(rows) { r in
                Button { select(r) } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(r.title).font(.subheadline.bold()).multilineTextAlignment(.leading)
                        Text([r.quality, bytes(r.size), r.indexer, r.protocol?.uppercased()].compactMap { $0 }.joined(separator: " · "))
                            .foregroundStyle(.secondary)
                        HStack {
                            if let n = r.seeders { Text("\(n) seedere") }
                            if let n = r.leechers { Text("\(n) leechere") }
                            Spacer()
                            Text(r.rejected ? "Avvist" : "Last ned")
                                .foregroundStyle(r.rejected ? Color.secondary : Theme.accent).bold()
                        }
                    }.font(.caption).padding(.vertical, 6).contentShape(Rectangle())
                }.buttonStyle(.plain).disabled(r.rejected)
                Divider()
            }
        }
    }
}

private struct DownloadOptions: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let choice: DownloadChoice, title: String
    var embedded = false
    var manualOnly = false
    @State private var results: [ReleaseOption]?
    @State private var selection: ReleaseOption?
    @State private var busy = false
    @State private var done = false
    @State private var message: String?

    var body: some View {
        Group {
            if embedded {
                VStack(alignment: .leading, spacing: 14) { actions }.buttonStyle(.plain)
            } else {
                List {
                HStack { Text(title).font(.title2.bold()); Spacer(); Button("Ferdig") { dismiss() } }
                if let n = choice.season { Text("Sesong \(n)" + (choice.episode.map { " · Episode \($0)" } ?? "")) }
                    actions
                }
            }
        }.disabled(busy)
        .alert("Last ned utgivelsen?", isPresented: Binding(get: { selection != nil }, set: { if !$0 { selection = nil } }), presenting: selection) { r in
            Button("Last ned") { Task { await run(grab: r.id) } }
            Button("Avbryt", role: .cancel) {}
        } message: { Text($0.title) }
        .presentationDetents(embedded ? [.large] : [.medium, .large])
        #if os(macOS)
        .frame(width: 580, height: 500)
        #endif
    }

    @ViewBuilder private var actions: some View {
        if let message { Text(message) }
        if busy { ProgressView() }
        if !done {
            if PhoneMetrics.isPhone {
                HStack {
                    ForEach(manualOnly ? [false] : [true, false], id: \.self) { auto in
                        Button { Task { await run(auto: auto) } } label: {
                            Text(auto ? "Automatisk søk" : "Interaktivt søk")
                                .font(.subheadline.bold()).multilineTextAlignment(.center)
                                .frame(maxWidth: .infinity, minHeight: 46)
                                .foregroundStyle(auto ? Color.black : Color.white)
                                .background(auto ? Theme.accent : Color.white.opacity(0.12), in: Capsule())
                        }.buttonStyle(.plain)
                    }
                }
            } else {
                Button("Automatisk søk") { Task { await run(auto: true) } }
                Button("Interaktivt søk") { Task { await run() } }
            }
            Text("Interaktivt søk legger til tittelen i nedlasteren ved behov. Velg en utgivelse før nedlastingen starter.").font(.caption).foregroundStyle(.secondary)
            if let results {
                ReleaseResults(results: results) { selection = $0 }.id(results.first?.id)
            }
        }
        TorrentButton()
    }

    private func run(auto: Bool = false, grab: String? = nil) async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do {
            if auto {
                message = try await model.api.arrRequest(choice.body).confirmation
            } else if let grab {
                _ = try await model.api.data("POST", "/api/arr/releases/" + grab)
                message = "Utgivelsen er sendt til nedlasteren"
            } else {
                results = nil
                let data = try await model.api.data("POST", "/api/arr/releases", body: choice)
                results = try JSONDecoder().decode([ReleaseOption].self, from: data)
                return
            }
            done = true
        } catch { message = error.localizedDescription }
    }
}

struct TorrentButton: View {
    @Environment(AppModel.self) private var model
    @State private var showing = false
    var body: some View {
        if model.user?.isKid == false {
            Button { showing = true } label: { Label("Nedlastinger · qBittorrent", systemImage: "arrow.down.circle") }
                .sheet(isPresented: $showing) { TorrentList().environment(model) }
        }
    }
}

private struct Transfer: Decodable, Identifiable {
    let hash: String, name: String, state: String, size: Int64, down: Int64, up: Int64, progress: Double
    let downloaded: Int64?, uploaded: Int64?, category: String?
    let eta: Int?, seeds: Int, peers: Int, ratio: Double
    var id: String { hash }
    var remaining: String {
        guard let eta, eta >= 0, progress < 1, !stopped else { return "" }
        if eta < 60 { return "Under 1 min igjen" }
        if eta < 3600 { return "\(eta / 60) min igjen" }
        return "\(eta / 3600) t \(eta % 3600 / 60) min igjen"
    }
    var stateLabel: String {
        if stopped { return "Pauset" }
        switch state {
        case "downloading", "forcedDL": return "Laster ned"
        case "uploading", "forcedUP": return "Deler"
        case "stalledDL": return "Venter på data"
        case "stalledUP": return "Venter på peers"
        case "metaDL", "forcedMetaDL": return "Henter metadata"
        case "queuedDL", "queuedUP": return "I kø"
        case "checkingDL", "checkingUP", "checkingResumeData": return "Kontrollerer filer"
        case "missingFiles": return "Filer mangler"
        case "error": return "Feil"
        default: return state
        }
    }
    var stopped: Bool { state.hasPrefix("paused") || state.hasPrefix("stopped") }
}
private struct TransferDetails: Decodable {
    struct Peer: Decodable { let client: String, country: String, down: Int64, up: Int64, progress: Double }
    struct File: Decodable { let name: String, size: Int64, progress: Double }
    let peers: [Peer], files: [File]
}
struct TorrentList: View {
    var embedded = false
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var transfers: [Transfer]?
    @State private var selected: String?
    @State private var detail: TransferDetails?
    @State private var errorText: String?
    private enum Scope: String, CaseIterable {
        case all = "Alle", active = "Aktive", incomplete = "Uferdige", finished = "Ferdige", paused = "Pauset"
        func matches(_ t: Transfer) -> Bool {
            switch self {
            case .all: true
            case .active: t.down > 0 || t.up > 0
            case .incomplete: t.progress < 1
            case .finished: t.progress >= 1
            case .paused: t.stopped
            }
        }
    }
    @State private var scope = Scope.all
    @State private var query = ""
    @State private var fastest = false

    private func visible(_ rows: [Transfer]) -> [Transfer] {
        let found = rows.filter { t in
            scope.matches(t) && (query.isEmpty || t.name.localizedStandardContains(query)
                || (t.category ?? "").localizedStandardContains(query))
        }
        return fastest ? found.sorted { $0.down > $1.down } : found
    }

    private func summary(_ rows: [Transfer]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 18) {
                Label(bytes(rows.reduce(0) { $0 + $1.down }) + "/s", systemImage: "arrow.down")
                    .foregroundStyle(Theme.accent)
                Label(bytes(rows.reduce(0) { $0 + $1.up }) + "/s", systemImage: "arrow.up")
            }.font(.headline.monospacedDigit())
            HStack {
                TextField("Navn eller kategori", text: $query).textFieldStyle(.roundedBorder)
                Menu {
                    Picker("Vis", selection: $scope) {
                        ForEach(Scope.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    Toggle("Høyest nedlastingsfart først", isOn: $fastest)
                } label: { Label(scope.rawValue, systemImage: "line.3.horizontal.decrease.circle") }
            }
        }
    }

    @Environment(\.scenePhase) private var phase
    private let path = "/api/arr/torrents"

    var body: some View {
        List {
            if !embedded { HStack { Text("Nedlastinger").font(.title.bold()); Spacer(); Button("Ferdig") { dismiss() } } }
            if let errorText { Text(errorText) }
            else if transfers == nil { ProgressView() }
            if let rows = transfers {
                summary(rows)
                let shown = visible(rows)
                if shown.isEmpty { Text(rows.isEmpty ? "Ingen torrenter" : "Ingen treff") }
                ForEach(shown) { t in
                    VStack(alignment: .leading, spacing: 7) {
                        Button { detail = nil; selected = selected == t.hash ? nil : t.hash } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(t.name).font(.headline)
                                ProgressView(value: t.progress).tint(Theme.accent)
                                Text("\(Int(t.progress * 100)) % · \(bytes(t.size)) · \(t.stateLabel)")
                                Text("↓ \(bytes(t.down))/s   ↑ \(bytes(t.up))/s   " + t.remaining)
                                Text("\(t.seeds) seedere · \(t.peers) peers · Ratio \(t.ratio, specifier: "%.2f")")
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        if selected == t.hash {
                            if let category = t.category, !category.isEmpty { Text(category).foregroundStyle(.secondary) }
                            if let down = t.downloaded, let up = t.uploaded {
                                Text("Lastet ned " + bytes(down) + " · Lastet opp " + bytes(up)).font(.caption)
                            }
                            if model.isAdmin {
                                Button(t.stopped ? "Fortsett" : "Pause") {
                                    Task {
                                        do {
                                            _ = try await model.api.data("POST", path + "/" + t.hash + (t.stopped ? "/start" : "/stop"))
                                            transfers = try await model.api.get(path)
                                        } catch { errorText = error.localizedDescription }
                                    }
                                }.buttonStyle(.bordered)
                            }
                            if let detail {
                                Text("Tilkoblede peers (\(detail.peers.count))").bold()
                                ForEach(detail.peers.indices, id: \.self) { i in
                                    let p = detail.peers[i]
                                    Text("\(p.country) · \(p.client) · \(Int(p.progress * 100)) % · ↓ \(bytes(p.down))/s ↑ \(bytes(p.up))/s")
                                }
                                Text("Filer").bold()
                                ForEach(detail.files.indices, id: \.self) { i in
                                    let f = detail.files[i]
                                    Text("\(f.name) · \(bytes(f.size)) · \(Int(f.progress * 100)) %")
                                }
                            } else if errorText == nil { ProgressView() }
                        }
                    }.font(.subheadline)
                }
            }
        }
        .task(id: phase == .active ? (selected ?? "alle") : "inaktiv") {
            guard phase == .active else { return }
            let hash = selected
            while !Task.isCancelled {
                do {
                    let rows: [Transfer] = try await model.api.get(path)
                    try Task.checkCancellation()
                    transfers = rows
                    if let hash, rows.contains(where: { $0.hash == hash }) {
                        let value: TransferDetails = try await model.api.get(path + "/" + hash)
                        try Task.checkCancellation()
                        detail = TransferDetails(peers: value.peers.sorted { $0.down > $1.down }, files: value.files)
                    } else if hash != nil {
                        selected = nil
                        detail = nil
                    }
                    errorText = nil
                } catch { if !Task.isCancelled { errorText = error.localizedDescription } }
                try? await Task.sleep(for: .seconds(3))
            }
        }
        #if os(macOS)
        .frame(width: 620, height: 540)
        #endif
    }
}
#endif
