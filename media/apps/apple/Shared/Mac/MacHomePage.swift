#if os(macOS)
import SwiftUI

// Hjem (web/src/pages/HomePage.tsx): sidehodet med hilsenen («God kveld, Sebastian» og «3 PÅ GANG · 5 NYE EPISODER»),
// fanene Hjem | Aktivitet, plakatstørrelse og rutenett, så hyllene i serverens rekkefølge – «Fortsett å se» (med neste
// episode), «Nylig utgitte episoder», «Nylig utgitte filmer», «Nylig lagt til i <bibliotek>» og anbefalingsradene, hver
// med en liten gull teller over tittelen. Bak toppen ligger en svak farge fra det første kortet i «Fortsett å se».
// Aktivitet: «Spilles nå» (administratorer), «Nylig sett» og «Nylig lagt til».

struct MacHomePage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let activity: Bool
    @AppStorage("skjold.homeGrid") private var wrap = false
    /// Tallene i hilsenen og bildet til fargen bak toppen (fra hyllene).
    @State private var summary = MacHomeSummary()
    /// Fargen bak toppen (ArtworkTint, bufret per bilde).
    @State private var tint: Color?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                MacPageHeader(title: "Hjem", tabs: [("home", "Hjem"), ("activity", "Aktivitet")],
                              selected: activity ? "activity" : "home",
                              onTab: { router.replace(.home(activity: $0 == "activity")) },
                              showsSlider: true,
                              hero: AnyView(MacHomeGreeting(name: firstName, line: activity ? nil : summary.line))) {
                    WebIconButton(systemImage: "square.grid.3x3.fill", label: wrap ? "Vis som rader" : "Vis som rutenett",
                                  size: 36, iconSize: 15, isOn: wrap) { wrap.toggle() }
                }
                if activity {
                    MacHomeActivity()
                } else {
                    MacHomeHubs(wrap: wrap, onSummary: { summary = $0 })
                }
            }
            .padding(.top, 8)
            .padding(.bottom, 40)
            .background(alignment: .top) {
                // Ny farge tones over den gamle (hver farge er sin egen visning)
                ZStack(alignment: .top) {
                    if !activity, let tint {
                        MacHomeGlow(color: tint)
                            .id(tint)
                            .transition(.opacity)
                    }
                }
            }
        }
        .scrollIndicators(.automatic)
        .task(id: summary.tintURL) {
            let color = await ArtworkTint.color(for: summary.tintURL)
            guard !Task.isCancelled else { return }
            withAnimation(.easeInOut(duration: 0.6)) { tint = color }
        }
    }

    /// Fornavnet i hilsenen: aktiv profil (når profiler brukes), ellers visningsnavnet, ellers brukernavnet.
    private var firstName: String? {
        let profile = model.profilesEnabled ? model.activeProfile?.name : nil
        let full = (profile?.isEmpty == false ? profile : nil) ?? model.user?.displayName
        return full?.split(separator: " ").first.map(String.init)
    }
}

/// Tallene og bildet Hjem-hyllene melder opp til sidehodet.
struct MacHomeSummary: Equatable {
    /// Antall kort i «Fortsett å se».
    var continuing = 0
    /// Ikke-sette episoder i «Nylig utgitte episoder».
    var newEpisodes = 0
    /// Plakaten til det første kortet i «Fortsett å se» (fargen bak toppen).
    var tintURL: URL?

    /// «3 PÅ GANG · 5 NYE EPISODER»; deler som er 0 utelates, nil når begge er 0.
    var line: String? {
        let parts = [continuing > 0 ? "\(continuing) PÅ GANG" : nil,
                     newEpisodes > 0 ? (newEpisodes == 1 ? "1 NY EPISODE" : "\(newEpisodes) NYE EPISODER") : nil]
            .compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

/// Hilsenen i stedet for «Hjem»: «God kveld, » og navnet i gull (Sora, 30 pt), og én linje i IBM Plex Mono under.
private struct MacHomeGreeting: View {
    let name: String?
    let line: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            title
                .font(.custom("Sora-SemiBold", fixedSize: 30))
                .foregroundStyle(WebUI.text)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            if let line {
                Text(line)
                    .font(.webMono(WebUI.fsSmall, medium: false))
                    .tracking(1)
                    .foregroundStyle(WebUI.text2)
                    .lineLimit(1)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
    }

    private var title: Text {
        let greeting = Self.greeting(hour: Calendar.current.component(.hour, from: Date()))
        guard let name, !name.isEmpty else { return Text(greeting) }
        return Text("\(greeting), ") + Text(name).foregroundColor(WebUI.accentLight)
    }

    /// 05–10 «God morgen», 10–17 «God dag», 17–23 «God kveld», ellers «God natt».
    static func greeting(hour: Int) -> String {
        switch hour {
        case 5..<10: return "God morgen"
        case 10..<17: return "God dag"
        case 17..<23: return "God kveld"
        default: return "God natt"
        }
    }
}

/// Svak farge bak sidetoppen: en myk radial gradient fra øverst til venstre (ca. 300 pt høy), som tones inn fra venstre
/// kant (ingen hard kant mot sidepanelet) og ut nedover og mot høyre.
private struct MacHomeGlow: View {
    let color: Color

    var body: some View {
        RadialGradient(colors: [color.opacity(0.5), color.opacity(0.22), color.opacity(0)],
                       center: UnitPoint(x: 0.16, y: 0), startRadius: 0, endRadius: 640)
            .frame(height: 300)
            .frame(maxWidth: .infinity)
            .mask {
                LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.1),
                                       .init(color: .black, location: 1)],
                               startPoint: .leading, endPoint: .trailing)
            }
            .mask {
                LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.4),
                                       .init(color: .clear, location: 1)],
                               startPoint: .top, endPoint: .bottom)
            }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

private struct MacHub: Identifiable {
    var id: String
    var kind: LibraryKind?
    var title: String
    var items: [ItemSummary]
    var seeAll: MacRoute?
    /// Egen linje under kortene («S02·E03» for episodene i «Nylig utgitte episoder»).
    var cardSubtitle: ((ItemSummary) -> String?)? = nil
    /// Ordet i telleren over tittelen («FORTSETT»); "" = bare antallet.
    var counter = ""
}

private struct MacHomeHubs: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var data
    let wrap: Bool
    /// Meldes hver gang Hjem er hentet: tallene til hilsenen og bildet til fargen bak toppen.
    var onSummary: (MacHomeSummary) -> Void = { _ in }
    var size = MacPosterSize()

    @State private var home: MacHomeResponse?
    @State private var libraryRows: [MacHub]?
    @State private var error: String?
    @State private var tmdbMissing = false
    @AppStorage("skjold.banner.tmdb") private var tmdbDismissed = false

    var body: some View {
        Group {
            if let home {
                content(home)
            } else if let error {
                WebErrorState(message: error) { Task { await load() } }
            } else {
                WebLoader()
            }
        }
        .task(id: "\(model.libraryVersion)-\(data.libraries?.count ?? -1)") { await load() }
    }

    @ViewBuilder
    private func content(_ home: MacHomeResponse) -> some View {
        let blocks = ordered(home)
        if blocks.isEmpty, libraryRows != nil {
            WebEmptyState(systemImage: "books.vertical", title: "Biblioteket er tomt",
                          message: model.isAdmin ? "Legg til en mappe med filmer eller serier for å komme i gang."
                                                 : "Ingen filmer eller serier er lagt til ennå.") {
                if model.isAdmin {
                    Button("Legg til bibliotek") { router.go(.settings(.biblioteker)) }
                        .buttonStyle(.webPrimary)
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if tmdbMissing && !tmdbDismissed {
                    MacBanner(systemImage: "sparkles", title: "Få plakater, beskrivelser og skuespillere",
                              text: "Legg inn en gratis TMDB-nøkkel, så henter Skjold metadata automatisk.",
                              action: "Legg inn nøkkel", onAction: { router.go(.settings(.metadata)) },
                              onClose: { tmdbDismissed = true })
                        .padding(.horizontal, WebUI.gutter)
                        .padding(.top, 4)
                }
                ForEach(Array(blocks.enumerated()), id: \.element.id) { index, hub in
                    MacShelf(title: hub.title, items: hub.items, cardWidth: size.width,
                             onTitle: hub.seeAll.map { route -> () -> Void in { router.go(route) } }, wrap: wrap,
                             counter: hub.counter) { item in
                        MacPosterCard(item: item, subtitle: hub.cardSubtitle?(item)).frame(width: size.width)
                    }
                    .padding(.top, index == 0 ? -30 : 0)
                }
            }
        }
    }

    /// Hjem-seksjonene i serverens rekkefølge (`sectionOrder`); «Neste episode» slås sammen med «Fortsett å se».
    private func ordered(_ home: MacHomeResponse) -> [MacHub] {
        let cont = continuing(home)
        let rows = home.rows.filter { !$0.items.isEmpty }
        let libs = (libraryRows ?? []).filter { !$0.items.isEmpty }
        let order = home.sectionOrder ?? (["continueWatching", "recentMovies", "recentShows"] + rows.map(\.reason))
        var out: [MacHub] = []
        var usedRows = Set<Int>()
        var addedContinue = false
        for id in order {
            switch id {
            case "continueWatching", "nextUp":
                if !addedContinue {
                    if !cont.isEmpty { out.append(MacHub(id: "cw", title: "Fortsett å se", items: cont, counter: "FORTSETT")) }
                    out += released(home)
                }
                addedContinue = true
            case "recentMovies":
                out += libs.filter { $0.kind == .movies }
            case "recentShows":
                out += libs.filter { $0.kind == .shows }
            default:
                for (i, row) in rows.enumerated() where row.reason == id && !usedRows.contains(i) {
                    usedRows.insert(i)
                    out.append(hub(row, index: i))
                }
            }
        }
        for (i, row) in rows.enumerated() where !usedRows.contains(i) && !order.contains(row.reason) {
            out.append(hub(row, index: i))
        }
        // «Fortsett å se» slått av: de nylig utgitte står likevel først
        if !addedContinue { out.insert(contentsOf: released(home), at: 0) }
        return out
    }

    /// «Fortsett å se» og «Neste episode» slått sammen (én per serie).
    private func continuing(_ home: MacHomeResponse) -> [ItemSummary] {
        var seen = Set<String>()
        var cont: [ItemSummary] = []
        for item in home.continueWatching + home.nextUp {
            let key = item.type == .episode ? (item.showId ?? item.id) : item.id
            if seen.insert(key).inserted { cont.append(item) }
        }
        return cont
    }

    /// Tallene til hilsenen og plakaten til fargen bak toppen. «Fortsett å se» teller bare når raden vises.
    private func summary(_ home: MacHomeResponse) -> MacHomeSummary {
        let order = home.sectionOrder ?? ["continueWatching"]
        let cont = order.contains("continueWatching") || order.contains("nextUp") ? continuing(home) : []
        return MacHomeSummary(continuing: cont.count,
                              newEpisodes: home.recentlyReleasedEpisodes.filter { !$0.userData.played }.count,
                              tintURL: cont.first.flatMap { MacPosterCard.posterURL($0, api: model.api) })
    }

    /// «Nylig utgitte episoder ›» (til Kalender) og «Nylig utgitte filmer ›» (Filmer sortert på utgivelse), tomme rader
    /// vises ikke. Episodene har serieplakaten, serienavnet og «S1:E3», og ✓ når de er sett.
    private func released(_ home: MacHomeResponse) -> [MacHub] {
        var out: [MacHub] = []
        if !home.recentlyReleasedEpisodes.isEmpty {
            out.append(MacHub(id: "released-eps", title: "Nylig utgitte episoder", items: home.recentlyReleasedEpisodes, seeAll: .calendar,
                              cardSubtitle: { MacCaption.code(season: $0.seasonNumber, episode: $0.episodeNumber) ?? "" },
                              counter: "NYE EPISODER"))
        }
        if !home.recentlyReleasedMovies.isEmpty {
            var filters = MacLibraryFilters.none
            filters.sort = "premiere"
            filters.order = "desc"
            out.append(MacHub(id: "released-movies", title: "Nylig utgitte filmer", items: home.recentlyReleasedMovies,
                              seeAll: .library(MacLibraryRef(kind: .movies), tab: .library, filters: filters), counter: "NYE FILMER"))
        }
        return out
    }

    private func hub(_ row: HomeRow, index: Int) -> MacHub {
        MacHub(id: "row-\(index)-\(row.reason)", title: row.title, items: row.items,
               seeAll: row.reason == "favorites" ? .favorites : nil, counter: Self.counterWord(row.reason))
    }

    /// Ordet i telleren for anbefalingsradene (etter `reason` fra serveren); ukjente får bare antallet.
    private static func counterWord(_ reason: String) -> String {
        switch reason {
        case "because": return "FORDI DU SÅ"
        case "genre": return "SJANGER"
        case "favorites": return "FAVORITTER"
        case "toprated": return "BEST VURDERT"
        case "unwatched": return "IKKE SETT"
        default: return ""
        }
    }

    private func load() async {
        let api = model.api
        do {
            let fetched = try await api.macHome()
            home = fetched
            error = nil
            onSummary(summary(fetched))
        } catch is CancellationError {
            return
        } catch {
            if home == nil { self.error = error.localizedDescription }
        }
        guard let libraries = data.libraries else { return }
        // «Nylig lagt til» for alle bibliotekene hentes samtidig (før: ett og ett); rekkefølgen beholdes
        let queries: [MacItemQuery] = libraries.map { lib in
            var q = MacItemQuery()
            q.libraryId = lib.id
            q.types = [MacLibraryRef(lib).kind.itemType]
            q.sort = "added"
            q.order = "desc"
            q.limit = 30
            return q
        }
        let pages = await withTaskGroup(of: (Int, [ItemSummary]?).self, returning: [[ItemSummary]?].self) { group in
            for (index, q) in queries.enumerated() {
                group.addTask { (index, try? await api.macItems(q).items) }
            }
            var list = [[ItemSummary]?](repeating: nil, count: queries.count)
            for await (index, items) in group { list[index] = items }
            return list
        }
        var hubs: [MacHub] = []
        for (index, lib) in libraries.enumerated() {
            let ref = MacLibraryRef(lib)
            var filters = MacLibraryFilters.none
            filters.sort = "added"
            hubs.append(MacHub(id: "lib-\(lib.id)", kind: ref.kind, title: "Nylig lagt til i \(lib.name)",
                               items: pages[index] ?? [], seeAll: .library(ref, tab: .library, filters: filters),
                               counter: "NYTT I \(lib.name.uppercased())"))
        }
        libraryRows = hubs
        if model.isAdmin, data.extras?.usesJellyfin == false {
            tmdbMissing = await api.macMissingTMDBKey()
        }
    }
}

/// `Banner`: forslag øverst på Hjem (kan lukkes).
struct MacBanner: View {
    let systemImage: String
    let title: String
    let text: String
    let action: String
    let onAction: () -> Void
    let onClose: () -> Void

    var body: some View {
        HStack(spacing: 16) {
            Image(systemName: systemImage)
                .font(.system(size: 18))
                .foregroundStyle(WebUI.accent)
                .frame(width: 40, height: 40)
                .background(Circle().fill(WebUI.accentSoft))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.web(WebUI.fsBody, .semibold))
                Text(text).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            }
            Spacer()
            Button(action, action: onAction).buttonStyle(.webPrimary)
            WebIconButton(systemImage: "xmark", label: "Lukk", size: 32, iconSize: 13, action: onClose)
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
        .padding(.bottom, 24)
    }
}

// MARK: - Aktivitet

private struct MacHomeActivity: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var watched: [ItemSummary]?
    @State private var added: [ItemSummary]?
    @State private var sessions: [MacPlaybackSession]?

    var body: some View {
        Group {
            if watched == nil && added == nil {
                WebLoader()
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    if model.isAdmin {
                        let playing = (sessions ?? []).filter { $0.active != false }
                        section("Spilles nå", empty: "Ingen spiller noe akkurat nå.", count: playing.count) {
                            ForEach(playing) { s in
                                MacActivityRow(icon: true, url: nil, title: s.title ?? "Ukjent",
                                               sub: [s.user, s.device].compactMap { $0 }.joined(separator: " · "),
                                               time: s.methodLabel) { router.go(.item(s.itemId)) }
                            }
                        }
                    }
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 380), spacing: 48, alignment: .top)], alignment: .leading, spacing: 8) {
                        let plays = (watched ?? []).filter { $0.userData.lastPlayedAt != nil }
                            .sorted { ($0.userData.lastPlayedAt ?? "") > ($1.userData.lastPlayedAt ?? "") }
                        section("Nylig sett", empty: "Du har ikke sett noe ennå.", count: plays.count) {
                            ForEach(plays) { item in
                                row(item, verb: item.userData.played ? "Sett" : "Påbegynt", when: item.userData.lastPlayedAt)
                            }
                        }
                        section("Nylig lagt til", empty: "Ingenting er lagt til ennå.", count: added?.count ?? 0) {
                            ForEach(added ?? []) { item in row(item, verb: "Lagt til", when: item.addedAt) }
                        }
                    }
                }
                .padding(.horizontal, WebUI.gutter)
            }
        }
        .task(id: model.libraryVersion) {
            let api = model.api
            var w = MacItemQuery()
            w.types = ["movie", "episode"]
            w.sort = "played"
            w.order = "desc"
            w.limit = 40
            var a = MacItemQuery()
            a.types = ["movie", "episode"]
            a.sort = "added"
            a.order = "desc"
            a.limit = 30
            async let wp = try? api.macItems(w)
            async let ap = try? api.macItems(a)
            let (wr, ar) = await (wp, ap)
            watched = wr?.items ?? []
            added = ar?.items ?? []
            if model.isAdmin { sessions = (try? await api.macSessions()) ?? [] }
        }
    }

    private func section<Content: View>(_ title: String, empty: String, count: Int, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.web(WebUI.fsHeading, .bold))
            if count == 0 {
                Text(empty).font(.web(WebUI.fsBody)).foregroundStyle(WebUI.text2)
            } else {
                VStack(alignment: .leading, spacing: 0) { content() }
            }
        }
        .padding(.top, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func row(_ item: ItemSummary, verb: String, when: String?) -> some View {
        let title = item.type == .episode ? (item.showTitle ?? item.title) : item.title
        let sub = item.type == .episode
            ? [item.episodeName, Format.episodeCode(season: item.seasonNumber, episode: item.episodeNumber)].compactMap { $0 }.joined(separator: " · ")
            : (item.year.map(String.init) ?? "")
        return MacActivityRow(icon: false, url: model.api.imageURL(item.posterUrl ?? item.thumbUrl, width: 92), title: title, sub: sub,
                              time: [verb, MacRelative.text(when)].compactMap { $0 }.joined(separator: " ")) {
            router.go(.item(item.id))
        }
    }
}

private struct MacActivityRow: View {
    let icon: Bool
    let url: URL?
    let title: String
    let sub: String
    let time: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 14) {
                if icon {
                    Image(systemName: "play.fill")
                        .font(.system(size: 14))
                        .foregroundStyle(WebUI.accent)
                        .frame(width: 40, height: 40)
                        .background(Circle().fill(WebUI.accentSoft))
                } else {
                    MacArtwork(url: url, title: title, cornerRadius: 3, showsTitle: false)
                        .frame(width: 40, height: 60)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.web(WebUI.fsBody, .medium)).lineLimit(1)
                    if !sub.isEmpty { Text(sub).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).lineLimit(1) }
                }
                Spacer(minLength: 8)
                Text(time).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).lineLimit(1)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: WebUI.rSM).fill(hovering ? WebUI.fill : .clear))
            .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .padding(.horizontal, -10)
        .onHover { hovering = $0 }
    }
}

/// «for 2 dager siden» (formatRelative på web).
enum MacRelative {
    // Formaterne lages én gang og gjenbrukes (kalles for hvert kort).
    private static let relative: RelativeDateTimeFormatter = {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "nb_NO")
        formatter.unitsStyle = .full
        return formatter
    }()
    private static let full: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    private static let plain = ISO8601DateFormatter()
    private static let day: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        return f
    }()

    static func text(_ iso: String?) -> String? {
        guard let iso, let date = parse(iso) else { return nil }
        return relative.localizedString(for: date, relativeTo: Date())
    }

    static func parse(_ iso: String) -> Date? {
        if let d = full.date(from: iso) { return d }
        if let d = plain.date(from: iso) { return d }
        return day.date(from: String(iso.prefix(10)))
    }
}
#endif
