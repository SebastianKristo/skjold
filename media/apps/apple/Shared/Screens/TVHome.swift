#if os(tvOS)
import SwiftUI

// Hjem og bibliotekene (Filmer / Serier) på Apple TV: valg «Anbefalt / Bla gjennom / Kategorier» øverst.
// Anbefalt har helskjerms bakgrunn av kortet i fokus med tittelkunst, én metalinje, omtale (3 linjer) og medvirkende
// til venstre; under kommer radene. Omtalen står fast mens radene flyttes under den.

enum TVBrowseMode: String, CaseIterable, Identifiable {
    case recommended, browse, categories, popular, activity

    var id: String { rawValue }

    var title: String {
        switch self {
        case .popular: "Populært nå"
        case .activity: "Aktivitet"
        case .recommended: "Anbefalt"
        case .browse: "Bla gjennom"
        case .categories: "Kategorier"
        }
    }
}

/// Home (`kind == nil`) or one library.
struct TVBrowseView: View {
    let kind: LibraryKind?
    @State private var mode: TVBrowseMode = .recommended
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Group {
            switch mode {
            case .recommended, .popular, .activity: TVRecommendedView(kind: kind, mode: $mode)
            case .browse: TVBrowseGrid(kind: kind, mode: $mode)
            case .categories: TVCategoriesView(kind: kind, mode: $mode)
            }
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.22), value: mode)
    }
}

/// «Anbefalt / Bla gjennom / Kategorier» in a glass capsule; the library name in front of it on Filmer / Serier.
struct TVModeBar: View {
    @FocusState private var tabFocus: TVBrowseMode?
    let kind: LibraryKind?
    @Binding var mode: TVBrowseMode
    @Environment(AppModel.self) private var model

    var body: some View {
        let options: [TVBrowseMode] = kind == nil ? [.recommended, .popular, .activity] : [.recommended, .browse, .categories]
        HStack(spacing: 16) {
            GlassGroup(spacing: 4) {
                HStack(spacing: 2) {
                    ForEach(options) { option in
                        Button { mode = option } label: {
                            Text(kind == nil && option == .recommended ? "For deg" : option.title)
                        }
                        .buttonStyle(TVPillButtonStyle(isSelected: option == mode, fontSize: 23))
                        .focused($tabFocus, equals: option)
                        .accessibilityAddTraits(option == mode ? .isSelected : [])
                    }
                }
                .padding(4)
                .skjoldGlass(in: Capsule())
            }
            if kind == nil {
                Menu {
                    Button("Bla gjennom") { mode = .browse }
                    Button("Kategorier") { mode = .categories }
                } label: { Image(systemName: "ellipsis") }
                .menuStyle(.button)
                .buttonStyle(TVCircleButtonStyle(size: 52))
                .accessibilityLabel("Hele biblioteket")
            }
            Spacer()
            if !model.isDemo {
            TimelineView(.everyMinute) { time in
                Text(time.date, style: .time)
                .font(.system(size: 22, weight: .semibold).monospacedDigit())
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .skjoldGlass(in: Capsule())
            }
            }
        }
        .tvGutter()
        .padding(.top, TVChrome.barHeight)
        .focusSection()
        .task(id: tabFocus) {
            guard let tabFocus, kind == nil, tabFocus != mode else { return }
            do { try await Task.sleep(for: .milliseconds(320)) } catch { return }
            mode = tabFocus
        }
    }
}

// MARK: - Anbefalt

/// Husk posisjonen også mens detaljsiden eller menyen har fokus.
/// Nøkkelen tilhører én rad, selv om samme film finnes i flere rader.
private struct TVShelfPosition {
    let rowID: String
    let itemID: String
    let rowIndex: Int
    let column: Int

    init?(_ key: String?, in rows: [TVRowModel]) {
        guard let key, let split = key.firstIndex(of: "|"),
              let r = rows.firstIndex(where: { $0.id == key[..<split] }),
              let c = rows[r].items.firstIndex(where: { $0.id == key[key.index(after: split)...] })
        else { return nil }
        rowID = rows[r].id
        itemID = rows[r].items[c].id
        rowIndex = r
        column = c
    }

    /// Ved sletting foretrekkes nabokortet i samme rad. Forsvinner raden,
    /// bruker vi den nærmeste gjenværende raden på samme plass.
    func restored(in rows: [TVRowModel]) -> TVShelfPosition? {
        guard !rows.isEmpty else { return nil }
        let r = rows.firstIndex { $0.id == rowID } ?? min(rowIndex, rows.count - 1)
        let row = rows[r]
        guard !row.items.isEmpty else { return nil }
        let c = row.items.firstIndex { $0.id == itemID } ?? min(column, row.items.count - 1)
        return TVShelfPosition(row.key(row.items[c]), in: rows)
    }
}

struct TVRecommendedView: View {
    @Environment(AppModel.self) private var model
    let kind: LibraryKind?
    @Binding var mode: TVBrowseMode

    @State private var rows: [TVRowModel] = []
    @State private var loaded = false
    @State private var errorMessage: String?
    @AppStorage("tvPosterRest") private var rest = false
    @Environment(\.scenePhase) private var scene
    @State private var idle = false
    @State private var posters: [ItemSummary] = []
    @State private var hero: ItemSummary?
    /// Details for the hero (logo, cast, media badges), keyed by item id (episodes use their show).
    @State private var details: [String: ItemDetail] = [:]
    @State private var position: TVShelfPosition?
    @State private var displayedPath: String?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @FocusState private var focusedKey: String?
    @Namespace private var focusNamespace

    private static let heroHeight: CGFloat = 376



    var body: some View {
        ZStack(alignment: .topLeading) {
            TVBackdrop(url: model.api.imageURL(displayedPath, width: ImageWidth.backdrop), dim: 0.06)
            if let hero, focusedKey != nil {
                TVPreview(model: model, item: hero, background: true)
                    .frame(maxWidth: .infinity, maxHeight: .infinity).ignoresSafeArea()
            }
            VStack(alignment: .leading, spacing: 0) {
                TVModeBar(kind: kind, mode: $mode)
                content
            }
        }
        .focusScope(focusNamespace)
        .fullScreenCover(isPresented: $idle) { TVPosterRest(movies: posters).environment(model) }
        .task(id: "\(focusedKey ?? "")-\(scene)-\(rest)-\(idle)") {
            guard rest, !idle, scene == .active, focusedKey != nil else { return }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(120)) } catch { return }
                if PlayerController.active == nil && !model.showProfilePicker && !posters.isEmpty { idle = true; return }
            }
        }
        .task(id: backdropPath) {
            let path = backdropPath
            // Bare bildet venter på at sveipet skal stoppe. Teksten følger kortet direkte.
            if displayedPath != nil, path != nil, !reduceMotion {
                do { try await Task.sleep(for: .milliseconds(120)) }
                catch { return }
            }
            guard !Task.isCancelled else { return }
            displayedPath = path
        }
        .task(id: "\(model.libraryVersion)-\(mode.rawValue)") { await load() }
        .task(id: hero?.id) { await loadHeroDetail() }
        .onChange(of: focusedKey) { _, key in
            guard let next = TVShelfPosition(key, in: rows) else { return }
            let row = rows[next.rowIndex]
            position = next
            hero = row.items[next.column]
            TVArtworkLookahead.warm(around: next.column, in: row, api: model.api)
        }
    }

    @ViewBuilder
    private var content: some View {
        if let first = rows.first {
            TVHeroInfo(item: hero, detail: heroDetail)
                .tvGutter()
                .frame(maxWidth: .infinity, alignment: .leading)
                .frame(height: Self.heroHeight, alignment: .bottomLeading)
                .animation(reduceMotion ? nil : .easeOut(duration: 0.19), value: hero?.id)
            ScrollViewReader { reader in
                ScrollView(.vertical, showsIndicators: false) {
                    LazyVStack(alignment: .leading, spacing: 20) {
                        ForEach(rows) { row in
                            TVShelfRow(row: row, focus: $focusedKey,
                                       prefersDefault: row.id == (position?.rowID ?? first.id),
                                       preferredItemID: position?.itemID, namespace: focusNamespace)
                                .id(row.id)
                        }
                    }
                    .padding(.top, 4)
                    .padding(.bottom, 200)
                }
                .padding(.top, 28)
                .ignoresSafeArea(edges: .bottom)
                .onChange(of: position?.rowID) { _, id in
                    guard let id, focusedKey != nil else { return }
                    withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.26)) {
                        reader.scrollTo(id, anchor: .top)
                    }
                }
            }
        } else if let errorMessage {
            ErrorStateView(message: errorMessage) { Task { await load() } }
        } else if loaded {
            ContentUnavailableView(mode == .activity ? "Ingen aktivitet ennå" : (kind == nil ? "Biblioteket er tomt" : "Ingenting her ennå"), systemImage: "film.stack",
                                   description: Text(mode == .activity ? "Når du ser noe, vises det her." : "Legg til et bibliotek i serverens administrasjon, så dukker filmer og serier opp her."))
        } else {
            LoadingView()
        }
    }

    // MARK: Hero

    private func detailKey(_ item: ItemSummary) -> String {
        item.type == .episode ? (item.showId ?? item.id) : item.id
    }

    private var heroDetail: ItemDetail? {
        hero.flatMap { details[detailKey($0)] }
    }

    private var backdropPath: String? {
        guard let hero else { return nil }
        return heroDetail?.backdropUrl ?? hero.backdropUrl ?? hero.thumbUrl
    }

    private func loadHeroDetail() async {
        guard let hero else { return }
        let key = detailKey(hero)
        guard details[key] == nil else { return }
        // Wait until focus settles before fetching cast / logo.
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled else { return }
        if let detail = try? await model.api.item(key), !Task.isCancelled {
            details[key] = detail
        }
    }

    // MARK: Loading

    private func load() async {
        do {
            let home = try await model.api.home()
            posters = TVFormat.dedupe(home.recentMovies + home.recentShows + home.continueWatching).filter { $0.posterUrl != nil }.shuffled()
            for featured in home.featured { details[featured.id] = featured }
            let updated: [TVRowModel]
            if let kind {
                updated = await libraryRows(home, kind: kind)
            } else if mode == .popular {
                let all = await homeRows(home)
                updated = all.filter { $0.id == "popular" } + all.filter { $0.id != "popular" && $0.id != "resume" }
            } else if mode == .activity {
                let recent = TVFormat.dedupe(home.continueWatching + home.nextUp + home.recentMovies + home.recentShows)
                let activity = recent.filter { $0.userData.lastPlayedAt != nil || $0.userData.isResumable || $0.userData.played }
                    .sorted { ($0.userData.lastPlayedAt ?? "") > ($1.userData.lastPlayedAt ?? "") }
                let favorites = recent.filter { $0.userData.favorite }
                updated = [TVRowModel(id: "activity", title: "Nylig sett", style: .thumb, items: activity),
                           TVRowModel(id: "saved", title: "Favoritter", items: favorites)]
            } else {
                updated = await homeRows(home)
            }
            try Task.checkCancellation()
            let wasEmpty = rows.isEmpty
            rows = updated.filter { !$0.items.isEmpty }
            if wasEmpty, let first = rows.first, let item = first.items.first {
                await Task.yield()
                focusedKey = first.key(item)
            }
            position = position?.restored(in: rows)
            if let position {
                hero = rows[position.rowIndex].items[position.column]
            } else {
                hero = rows.first?.items.first
            }
            TVArtworkLookahead.warm(rows: rows, api: model.api)
            errorMessage = nil
        } catch is CancellationError {
            return
        } catch {
            if rows.isEmpty { errorMessage = error.localizedDescription }
        }
        loaded = true
    }

    /// «Nylig utgitte episoder» og «Nylig utgitte filmer» fra `/api/home` (utgitt de siste 60 dagene, nyeste først,
    /// sette med ✓). Som Plex: serieplakaten med serienavnet og «S1:E3» under; trykk åpner episoden.
    private func releasedRows(_ home: HomeResponse, kind: LibraryKind? = nil) -> [TVRowModel] {
        var rows: [TVRowModel] = []
        if kind != .movies, !home.recentlyReleasedEpisodes.isEmpty {
            rows.append(TVRowModel(id: "released", title: "Nylig utgitte episoder", items: home.recentlyReleasedEpisodes))
        }
        if kind != .shows, !home.recentlyReleasedMovies.isEmpty {
            rows.append(TVRowModel(id: "releasedMovies", title: "Nylig utgitte filmer", items: home.recentlyReleasedMovies))
        }
        return rows
    }

    private func homeRows(_ home: HomeResponse) async -> [TVRowModel] {
        var popular = home.popular
        if popular.isEmpty, let row = home.rows.first(where: { $0.reason == "popular" }) { popular = row.items }
        if popular.isEmpty {
            var query = ItemQuery()
            query.types = ["movie", "show"]
            query.sort = .rating
            query.ascending = false
            query.limit = 20
            popular = (try? await model.api.items(query))?.items ?? []
        }

        var rows: [TVRowModel] = []
        let resume = TVFormat.dedupe(home.continueWatching + home.nextUp)
        if !resume.isEmpty {
            rows.append(TVRowModel(id: "resume", title: "Fortsett å se", style: .poster, playsOnTap: true, items: resume))
        }
        if !popular.isEmpty {
            rows.append(TVRowModel(id: "popular", title: "Populært på serveren", items: popular))
        }
        if !home.recentMovies.isEmpty {
            rows.append(TVRowModel(id: "recentMovies", title: "Nylig lagt til i Filmer", items: home.recentMovies))
        }
        if !home.recentShows.isEmpty {
            rows.append(TVRowModel(id: "recentShows", title: "Nylig lagt til i Serier", items: home.recentShows))
        }
        rows += releasedRows(home)
        for (index, row) in home.rows.enumerated() where !row.items.isEmpty && row.reason != "popular" {
            rows.append(TVRowModel(id: "row\(index)", title: row.title, items: row.items))
        }
        if rows.isEmpty, !home.featured.isEmpty {
            rows.append(TVRowModel(id: "featured", title: "Utvalgt", items: home.featured.map(\.summary)))
        }
        return rows
    }

    private func libraryRows(_ home: HomeResponse, kind: LibraryKind) async -> [TVRowModel] {
        let api = model.api
        var base = ItemQuery()
        base.types = [kind.itemType]
        base.limit = 24
        var rated = base
        rated.sort = .rating
        rated.ascending = false
        var unwatched = base
        unwatched.sort = .random
        unwatched.unplayedOnly = true
        var favorites = base
        favorites.favoritesOnly = true
        async let ratedPage = try? api.items(rated)
        async let unwatchedPage = try? api.items(unwatched)
        async let favoritePage = try? api.items(favorites)

        let resumeType: ItemType = kind == .movies ? .movie : .episode
        var rows: [TVRowModel] = []
        let resume = TVFormat.dedupe(home.continueWatching + home.nextUp).filter { $0.type == resumeType }
        if !resume.isEmpty {
            rows.append(TVRowModel(id: "resume", title: "Fortsett å se", style: .poster, playsOnTap: true, items: resume))
        }
        rows += releasedRows(home, kind: kind)
        let recent = kind == .movies ? home.recentMovies : home.recentShows
        if !recent.isEmpty {
            rows.append(TVRowModel(id: "recent", title: "Nylig lagt til", items: recent))
        }
        if let items = await ratedPage?.items, !items.isEmpty {
            rows.append(TVRowModel(id: "rated", title: "Høyest vurdert", items: items))
        }
        if let items = await unwatchedPage?.items, !items.isEmpty {
            rows.append(TVRowModel(id: "unwatched", title: "Ikke sett ennå", items: items))
        }
        let ownType: ItemType = kind == .movies ? .movie : .show
        for (index, row) in home.rows.enumerated() {
            let items = row.items.filter { $0.type == ownType }
            if items.count >= 3 { rows.append(TVRowModel(id: "row\(index)", title: row.title, items: items)) }
        }
        if let items = await favoritePage?.items, !items.isEmpty {
            rows.append(TVRowModel(id: "favorites", title: "Favoritter", items: items))
        }
        return rows
    }
}

/// Logo, episode title, one meta line, overview (3 lines), «Medvirkende: …» and quality pills for the focused item.
struct TVHeroInfo: View {
    let item: ItemSummary?
    let detail: ItemDetail?

    var body: some View {
        if let item {
            VStack(alignment: .leading, spacing: 12) {
                TVTitleArt(logo: detail?.logoUrl ?? item.logoUrl, title: item.cardTitle, maxWidth: 630, maxHeight: 110)
                if item.type == .episode, let name = item.episodeName {
                    Text(name)
                        .font(.system(size: 33, weight: .bold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                }
                if item.type == .episode {
                    TVEpisodeMetaLine(item: item)
                } else {
                    TVMetaLine(item: item, genres: item.genres.isEmpty ? detail?.genres : nil)
                }
                if let overview = overview, !overview.isEmpty {
                    Text(overview)
                        .font(.system(size: TVChrome.body))
                        .foregroundStyle(.white.opacity(0.82))
                        .lineLimit(2)
                        .frame(maxWidth: 920, alignment: .leading)
                }
                if item.type != .episode && !castNames.isEmpty {
                    HStack(spacing: 0) {
                        Text("Medvirkende ").foregroundStyle(.white.opacity(0.5))
                        Text(castNames).foregroundStyle(.white.opacity(0.82))
                    }
                    .font(.system(size: 24, weight: .medium))
                    .lineLimit(1)
                    .frame(maxWidth: 920, alignment: .leading)
                }
                let pills = TVFormat.qualityPills(item: item, detail: detail?.id == item.id ? detail : nil)
                if !pills.isEmpty { TVQualityPills(pills: pills) }
            }
            .id(item.id)
            .transition(.opacity)
            .accessibilityElement(children: .combine)
        }
    }

    private var overview: String? {
        if let own = item?.overview, !own.isEmpty { return own }
        return detail?.overview
    }

    private var castNames: String {
        (detail?.cast ?? []).prefix(4).map(\.name).joined(separator: ", ")
    }
}

/// «S1 · E10   16. juni 2026   48 min   [15]» for an episode.
struct TVEpisodeMetaLine: View {
    let item: ItemSummary

    var body: some View {
        HStack(spacing: 22) {
            if let code = TVFormat.dotCode(item) {
                Text(code).foregroundStyle(Brand.goldLight)
            }
            if let date = Format.date(item.premiereDate) { Text(date) }
            if let runtime = Format.runtime(item.runtime) { Text(runtime) }
            if let age = item.officialRating, !age.isEmpty { TVAgeBadge(text: age) }
            if item.userData.isResumable, let left = Format.remaining(position: item.userData.position, runtime: item.runtime) {
                Text(left).foregroundStyle(Brand.goldLight)
            }
        }
        .font(.system(size: 26, weight: .semibold))
        .foregroundStyle(.white.opacity(0.86))
        .lineLimit(1)
    }
}

// MARK: - Bla gjennom

/// Poster grid for the whole library (Hjem: movies and shows together) with sorting chips.
struct TVBrowseGrid: View {
    @Environment(AppModel.self) private var model
    let kind: LibraryKind?
    @Binding var mode: TVBrowseMode

    @State private var items: [ItemSummary] = []
    @State private var total = 0
    @State private var sort: ItemSort = .title
    @State private var missingText = false
    @State private var unplayedOnly = false
    @State private var isLoading = false
    @State private var loaded = false
    @FocusState private var focusedKey: String?

    private static let sorts: [ItemSort] = [.title, .added, .rating, .year]

    private var columns: [GridItem] {
        Array(repeating: GridItem(.fixed(TVChrome.posterWidth), spacing: 44, alignment: .top), count: 6)
    }

    private struct LoadKey: Hashable {
        var sort: ItemSort
        var missing: Bool
        var unplayed: Bool
        var version: Int
    }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 26) {
                TVModeBar(kind: kind, mode: $mode)
                filterBar
                if items.isEmpty && loaded && !isLoading {
                    ContentUnavailableView("Ingen titler", systemImage: kind == .shows ? "tv" : "film",
                                           description: Text(unplayedOnly ? "Du har sett alt her." : "Biblioteket er tomt."))
                        .frame(maxWidth: .infinity)
                        .padding(.top, 60)
                } else {
                    LazyVGrid(columns: columns, alignment: .leading, spacing: 50) {
                        ForEach(items) { item in
                            TVPosterCard(item: item, focusKey: item.id, focus: $focusedKey)
                                .onAppear {
                                    if item.id == items.last?.id { Task { await loadMore() } }
                                }
                        }
                    }
                    .tvGutter()
                    .focusSection()
                    if isLoading {
                        ProgressView().frame(maxWidth: .infinity).padding()
                    } else if total > 0 {
                        Text(total == 1 ? "1 tittel" : "\(total) titler")
                            .font(.plexMono(20))
                            .foregroundStyle(.white.opacity(0.5))
                            .frame(maxWidth: .infinity)
                    }
                }
            }
            .padding(.bottom, 80)
        }
        .scrollClipDisabled()
        .background(Brand.background.ignoresSafeArea())
        .task(id: LoadKey(sort: sort, missing: missingText, unplayed: unplayedOnly, version: model.libraryVersion)) { await reload() }
    }

    private var filterBar: some View {
        HStack(spacing: 10) {
            ForEach(Self.sorts) { option in
                Button { sort = option } label: { Text(option.label) }
                    .buttonStyle(TVPillButtonStyle(isSelected: sort == option, fontSize: 22))
            }
            Rectangle().fill(Color.white.opacity(0.2)).frame(width: 1, height: 34).padding(.horizontal, 10)
            Button { missingText.toggle() } label: { Text("Mangler norsk tekst") }
                .buttonStyle(TVPillButtonStyle(isSelected: missingText, fontSize: 22))
            Button { unplayedOnly.toggle() } label: { Label("Usett", systemImage: "eye.slash") }
                .buttonStyle(TVPillButtonStyle(isSelected: unplayedOnly, fontSize: 22))
            Spacer(minLength: 0)
        }
        .tvGutter()
        .focusSection()
    }

    private func query(offset: Int) -> ItemQuery {
        var q = ItemQuery()
        q.types = kind.map { [$0.itemType] } ?? ["movie", "show"]
        q.sort = sort
        q.ascending = sort.defaultAscending
        q.missingText = missingText
        q.unplayedOnly = unplayedOnly
        q.limit = 70
        q.offset = offset
        return q
    }

    private func reload() async {
        isLoading = true
        defer { isLoading = false; loaded = true }
        guard let page = try? await model.api.items(query(offset: 0)) else { return }
        items = page.items
        total = page.total
    }

    private func loadMore() async {
        guard !isLoading, items.count < total else { return }
        isLoading = true
        defer { isLoading = false }
        guard let page = try? await model.api.items(query(offset: items.count)) else { return }
        let known = Set(items.map(\.id))
        items += page.items.filter { !known.contains($0.id) }
        total = page.total
    }
}

// MARK: - Kategorier

/// Genre tiles (16:9 artwork, name in Sora). Opens the library filtered on the genre.
struct TVCategoriesView: View {
    @Environment(AppModel.self) private var model
    let kind: LibraryKind?
    @Binding var mode: TVBrowseMode

    private struct GenreSection: Identifiable {
        let kind: LibraryKind
        let genres: [Genre]
        var id: String { kind.rawValue }
    }

    @State private var sections: [GenreSection] = []
    @State private var loaded = false

    private var columns: [GridItem] {
        Array(repeating: GridItem(.fixed(360), spacing: 40, alignment: .top), count: 4)
    }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 30) {
                TVModeBar(kind: kind, mode: $mode)
                if !loaded {
                    LoadingView().frame(height: 400)
                } else if sections.allSatisfy({ $0.genres.isEmpty }) {
                    ContentUnavailableView("Ingen kategorier", systemImage: "square.grid.2x2",
                                           description: Text("Sjangrene dukker opp når biblioteket er skannet."))
                        .frame(maxWidth: .infinity)
                }
                ForEach(sections) { section in
                    if !section.genres.isEmpty {
                        VStack(alignment: .leading, spacing: 18) {
                            if kind == nil {
                                Text(section.kind.title)
                                    .font(.sora(31, .semibold))
                                    .foregroundStyle(.white)
                                    .tvGutter()
                                    .accessibilityAddTraits(.isHeader)
                            }
                            LazyVGrid(columns: columns, alignment: .leading, spacing: 40) {
                                ForEach(section.genres) { genre in
                                    tile(genre, kind: section.kind)
                                }
                            }
                            .tvGutter()
                        }
                        .focusSection()
                    }
                }
            }
            .padding(.bottom, 80)
        }
        .scrollClipDisabled()
        .background(Brand.background.ignoresSafeArea())
        .task { await load() }
    }

    private func tile(_ genre: Genre, kind: LibraryKind) -> some View {
        NavigationLink(value: Route.library(kind, genre: genre.name)) {
            ZStack(alignment: .bottomLeading) {
                ArtworkView(url: model.api.imageURL(genre.backdropUrl, width: ImageWidth.thumb), aspectRatio: 16.0 / 9.0,
                            cornerRadius: 16, placeholderSymbol: "film.stack")
                LinearGradient(colors: [.clear, .black.opacity(0.8)], startPoint: .center, endPoint: .bottom)
                VStack(alignment: .leading, spacing: 4) {
                    Text(genre.name)
                        .font(.sora(30, .semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    if let count = genre.count, count > 0 {
                        Text(count == 1 ? "1 tittel" : "\(count) titler")
                            .font(.plexMono(17, medium: true))
                            .foregroundStyle(Brand.goldLight)
                    }
                }
                .padding(20)
            }
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(.card)
        .accessibilityLabel(genre.name)
    }

    private func load() async {
        let kinds: [LibraryKind] = kind.map { [$0] } ?? [.movies, .shows]
        var result: [GenreSection] = []
        for k in kinds {
            let genres = (try? await model.api.genres(type: k.itemType)) ?? []
            result.append(GenreSection(kind: k, genres: genres.sorted { ($0.count ?? 0) > ($1.count ?? 0) }))
        }
        sections = result
        loaded = true
    }
}
#endif
