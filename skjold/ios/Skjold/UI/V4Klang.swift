import SwiftUI

// Kildesidene for Skjold Klang: musikk (Navidrome, Jellyfin og Plex samlet) og podkaster, i samme oppsett som
// Klang-appen: hilsen, snarveier, hyller med album og spillelister, «Fortsett å lytte» og nye episoder.
// Avspillingen går til rommet du har valgt (Skjold-enhet eller Lyrion-spiller). Se Klang.swift.

enum KlangMode: String { case music, podcasts }

/// Kilden «Skjold Musikk» (Skjold Klang-serveren) på Hjem (åpner Klang-siden, med innlogging første gang).
enum V4KlangSrc {
    static let name = "Skjold Musikk"
    /// Lydbølge (som Klang-ikonet)
    static let mark = "M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"
}

enum KlangRoute: Hashable {
    case album(String, String), playlist(String, String), artist(String, String), show(String, String)
}

/// Omslag fra Klang (eller en nettadresse), med fargeflate mens det lastes eller når det mangler.
struct KlangImg: View {
    let url: URL?
    let name: String
    var radius: CGFloat = 12
    var circle = false

    var body: some View {
        Color.clear
            .overlay {
                if let url {
                    AsyncImage(url: url, transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
                        if case .success(let img) = phase { img.resizable().scaledToFill() } else { ArtFill(name) }
                    }
                } else {
                    ArtFill(name)
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: circle ? 999 : radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: circle ? 999 : radius, style: .continuous).strokeBorder(Color.white.opacity(0.06), lineWidth: 1))
    }
}

struct V4KlangPage: View {
    @Environment(AppModel.self) private var m
    @Environment(V4State.self) private var ui
    let wide: Bool
    @State var mode: KlangMode

    @AppStorage(KlangAPI.signedInKey) private var token = ""   // bare et flagg; tokenet ligger i Nøkkelringen
    @AppStorage(KlangAPI.userKey) private var user = ""
    @State private var routes: [KlangRoute] = []
    @State private var home: KlangHome? = nil
    @State private var err = ""
    @State private var found: (tracks: [KlangTrack], albums: [KlangAlbum], artists: [KlangArtist])? = nil
    @State private var shows: [KlangShow]? = nil
    @State private var latest: [KlangEpisode] = []
    @State private var inProgress: [KlangEpisode] = []
    @State private var top: [KlangShow] = []
    @State private var podFound: [KlangShow]? = nil
    @State private var podmeErr = ""

    private var q: String { ui.srcQ.trimmingCharacters(in: .whitespaces) }
    private var tile: CGFloat { wide ? 176 : 140 }

    var body: some View {
        ZStack {
            main
            ForEach(Array(routes.enumerated()), id: \.offset) { i, r in
                V4KlangDetail(route: r, wide: wide, open: { routes.append($0) }) { _ = routes.popLast() }
                    .transition(.move(edge: .trailing))
                    .zIndex(Double(i + 1))
            }
        }
        .animation(V4.dock, value: routes)
    }

    private var main: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 24) {
                HStack(spacing: 10) {
                    Button { close() } label: {
                        V4Icon(d: V4.back, size: 20, stroke: 2.4, color: V4.ink).frame(width: 46, height: 46).v4GlassButton(Circle())
                    }
                    .plain().accessibilityLabel("Tilbake")
                    Spacer(minLength: 0)
                    if !token.isEmpty { accountMenu }
                }
                head
                if token.isEmpty {
                    V4KlangLogin()
                } else {
                    modeChips
                    searchField
                    if !err.isEmpty { Text(err).sora(13, .regular, V4.red) }
                    if mode == .music {
                        if q.isEmpty { musicHome } else { musicResults }
                    } else {
                        if q.isEmpty { podHome } else { podResults }
                    }
                }
            }
            .padding(.horizontal, wide ? 40 : 20).padding(.top, 6).padding(.bottom, wide ? 130 : 230)
            .frame(maxWidth: wide ? 1080 : .infinity, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.y + $0.contentInsets.top } action: { _, y in
            if !wide { ui.scrolled(y) }
        }
        .refreshable { await load() }
        .background(alignment: .top) { glow }
        .background(V4.bg.ignoresSafeArea())
        .task(id: token + mode.rawValue) { await load() }
        .task(id: q + mode.rawValue) { await search() }
    }

    // MARK: Topp

    private var greeting: String {
        let h = Calendar.current.component(.hour, from: Date())
        return h < 5 ? "God natt" : h < 10 ? "God morgen" : h < 17 ? "God dag" : h < 23 ? "God kveld" : "God natt"
    }

    private var head: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(token.isEmpty ? "Skjold Musikk" : mode == .music ? greeting + (user.isEmpty ? "" : ", " + (user.split(separator: " ").first.map(String.init) ?? user)) : "Podkaster")
                .sora(30, .bold).tracking(-0.6).lineLimit(1).minimumScaleFactor(0.7)
            HStack(spacing: 7) {
                Circle().fill(m.live ? V4.goldDark : V4.muted).frame(width: 7, height: 7)
                Text(token.isEmpty ? "Musikken og podkastene dine fra Skjold Musikk-serveren" : m.live ? "Spilles i " + m.v4GroupName : "Ingen Skjold-enhet valgt")
                    .sora(13, .regular, V4.ink.opacity(0.75)).lineLimit(1)
            }
        }
    }

    private var accountMenu: some View {
        Menu {
            Text("Logget inn på " + KlangAPI.base)
            if !KlangAPI.kilde.isEmpty { Text(KlangAPI.kilde) }
            Button("Logg ut av Skjold Musikk", role: .destructive) { KlangAPI.logout(); token = ""; home = nil; shows = nil }
        } label: {
            HStack(spacing: 8) {
                SkjoldRing(size: 34, background: V4.bg) {
                    Text(String((user.isEmpty ? "K" : user).prefix(1)).uppercased()).sora(14, .bold, V4.bg)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(LinearGradient(colors: [V4.gold, Color(hex: 0xff6b5a), Color(hex: 0x9b5cf6)], startPoint: .topLeading, endPoint: .bottomTrailing))
                }
                Text(user.isEmpty ? "Klang" : user).sora(13, .regular, V4.ink2).lineLimit(1)
            }
            .padding(.leading, 8).padding(.trailing, 14).frame(height: 46)
            .v4GlassButton(Capsule())
        }
        .accessibilityLabel("Konto")
    }

    private var modeChips: some View {
        HStack(spacing: 8) {
            chip("Musikk", on: mode == .music) { mode = .music; ui.srcQ = "" }
            chip("Podkaster", on: mode == .podcasts) { mode = .podcasts; ui.srcQ = "" }
        }
    }

    private func chip(_ t: String, on: Bool, _ act: @escaping () -> Void) -> some View {
        Button { Haptics.tick(); act() } label: {
            Text(t).sora(14, on ? .semibold : .regular, on ? V4.bg : V4.ink)
                .padding(.horizontal, 16).frame(height: 36)
                .background(Capsule().fill(on ? V4.ink : Color.white.opacity(0.08)))
        }
        .plain()
    }

    private var searchField: some View {
        HStack(spacing: 10) {
            V4Icon(d: V4.search, size: 18, stroke: 2, color: V4.body)
            TextField("", text: Binding(get: { ui.srcQ }, set: { ui.srcQ = $0 }),
                      prompt: Text(mode == .music ? "Sanger, album og artister" : "Søk etter podkaster").foregroundStyle(V4.muted))
                .font(.sora(16)).foregroundStyle(V4.ink)
                .autocorrectionDisabled().textInputAutocapitalization(.never)
                .submitLabel(.search)
            if !q.isEmpty {
                Button { ui.srcQ = "" } label: {
                    V4Icon(d: V4.close, size: 12, stroke: 2.6, color: V4.ink).frame(width: 28, height: 28)
                        .background(Circle().fill(Color.white.opacity(0.14)))
                }
                .plain().accessibilityLabel("Tøm")
            }
        }
        .padding(.horizontal, 16).frame(height: 48)
        .frame(maxWidth: wide ? 560 : .infinity)
        .v4GlassButton(Capsule())
    }

    private var glow: some View {
        LinearGradient(colors: [Color(hex: 0x9b5cf6, alpha: 0.22), Color(hex: 0xff6b5a, alpha: 0.10), .clear], startPoint: .top, endPoint: .bottom)
            .frame(height: 360).ignoresSafeArea()
            .allowsHitTesting(false)
    }

    // MARK: Musikk

    @ViewBuilder private var musicHome: some View {
        if let h = home {
            if !h.quick.isEmpty { quickGrid(Array(h.quick.prefix(wide ? 12 : 8))) }
            albumShelf("Hopp inn igjen", "DET DU HAR HØRT PÅ", h.jump)
            if !h.playlists.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    V4ShelfHeader(title: "Dine spillelister", kicker: "\(h.playlists.count) LISTER")
                    V4Shelf(spacing: 14) {
                        ForEach(h.playlists) { p in
                            Button { routes.append(.playlist(p.id, p.name)) } label: {
                                card(KlangAPI.coverURL(p.coverId), p.name, p.trackCount > 0 ? "\(p.trackCount) sanger" : "Spilleliste")
                            }
                            .plain()
                        }
                    }
                }
            }
            artistShelf("Favorittartister", h.artists)
            albumShelf("Nylig lagt til", "NYTT I BIBLIOTEKET", h.recent)
            albumShelf("Mest spilt", "DINE FAVORITTER", h.most)
            albumShelf("Likte album", "", h.liked)
            albumShelf("Tilfeldig", "OPPDAG PÅ NYTT", h.random)
        } else if err.isEmpty {
            Text("Henter biblioteket …").sora(13, .regular, V4.muted)
        }
    }

    /// Snarveiene øverst (som i Klang): sangene du spiller mest, i kompakte rader to og to.
    private func quickGrid(_ list: [KlangTrack]) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: wide ? 3 : 2), spacing: 10) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, t in
                Button { m.klangPlay(list, i) } label: {
                    HStack(spacing: 10) {
                        KlangImg(url: KlangAPI.coverURL(t.coverId, size: 120), name: t.album.isEmpty ? t.title : t.album, radius: 8)
                            .frame(width: 48, height: 48)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(t.title).sora(13, .semibold, isCur(t) ? V4.gold : V4.ink).lineLimit(1)
                            Text(t.artist).sora(11, .regular, V4.muted).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(6)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color.white.opacity(0.06)))
                    .contentShape(Rectangle())
                }
                .plain()
            }
        }
    }

    @ViewBuilder private func albumShelf(_ title: String, _ kicker: String, _ list: [KlangAlbum]) -> some View {
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                V4ShelfHeader(title: title, kicker: kicker)
                V4Shelf(spacing: 14) {
                    ForEach(list) { a in
                        Button { routes.append(.album(a.id, a.title)) } label: {
                            card(KlangAPI.coverURL(a.coverId), a.title, a.artist + (a.year > 0 ? " · \(a.year)" : ""))
                        }
                        .plain()
                    }
                }
            }
        }
    }

    @ViewBuilder private func artistShelf(_ title: String, _ list: [KlangArtist]) -> some View {
        if !list.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                V4ShelfHeader(title: title)
                V4Shelf(spacing: 16) {
                    ForEach(list) { a in
                        Button { routes.append(.artist(a.id, a.name)) } label: {
                            VStack(spacing: 8) {
                                KlangImg(url: KlangAPI.coverURL(a.coverId), name: a.name, circle: true).frame(width: tile * 0.75, height: tile * 0.75)
                                Text(a.name).sora(13, .semibold).lineLimit(1)
                            }
                            .frame(width: tile * 0.75)
                        }
                        .plain()
                    }
                }
            }
        }
    }

    private func card(_ url: URL?, _ title: String, _ sub: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            KlangImg(url: url, name: title, radius: 14).frame(width: tile, height: tile)
            Text(title).sora(14, .semibold).lineLimit(1)
            Text(sub).sora(12, .regular, V4.muted).lineLimit(1)
        }
        .frame(width: tile, alignment: .leading)
    }

    private func isCur(_ t: KlangTrack) -> Bool { m.lib == "klang" && m.libTrack?.id == t.id }

    @ViewBuilder private var musicResults: some View {
        if let f = found {
            if f.tracks.isEmpty && f.albums.isEmpty && f.artists.isEmpty {
                Text("Fant ingenting for «\(q)».").sora(14, .regular, V4.muted)
            }
            artistShelf("Artister", f.artists)
            if !f.tracks.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    V4ShelfHeader(title: "Sanger", kicker: "\(f.tracks.count) TREFF")
                    ForEach(Array(f.tracks.prefix(20).enumerated()), id: \.element.id) { i, t in
                        V4KlangTrackRow(t: t, n: nil) { m.klangPlay(Array(f.tracks.prefix(20)), i) }
                    }
                }
            }
            albumShelf("Album", "", f.albums)
        } else {
            Text("Søker …").sora(13, .regular, V4.muted)
        }
    }

    // MARK: Podkaster

    @ViewBuilder private var podHome: some View {
        if !inProgress.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                V4ShelfHeader(title: "Fortsett å lytte", kicker: "DER DU SLAPP")
                V4Shelf(spacing: 14) {
                    ForEach(inProgress) { e in
                        Button { m.klangPlayEpisode(e) } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                KlangImg(url: KlangAPI.coverURL(e.image), name: e.show.isEmpty ? e.title : e.show, radius: 14).frame(width: tile, height: tile)
                                Text(e.title).sora(13, .semibold).lineLimit(2)
                                Text(e.show).sora(12, .regular, V4.muted).lineLimit(1)
                                V4PodBar(pos: e.positionSec, dur: e.durationSec)
                            }
                            .frame(width: tile, alignment: .leading)
                        }
                        .plain()
                    }
                }
            }
        }
        if !latest.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                V4ShelfHeader(title: "Nye episoder", kicker: "FRA PODKASTENE DU FØLGER")
                ForEach(latest.prefix(wide ? 12 : 8)) { e in V4KlangEpisodeRow(e: e, showName: true) }
            }
        }
        VStack(alignment: .leading, spacing: 12) {
            V4ShelfHeader(title: "Dine podkaster", kicker: "DELES MED SKJOLD MUSIKK")
            if let shows {
                if shows.isEmpty {
                    Text("Du følger ingen podkaster ennå. Søk opp en og trykk Følg.").sora(13, .regular, V4.muted)
                } else {
                    showGrid(shows)
                }
            } else {
                Text("Henter …").sora(13, .regular, V4.muted)
            }
            if !podmeErr.isEmpty { Text(podmeErr).sora(12, .regular, V4.muted) }
        }
        if !top.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                V4ShelfHeader(title: "Populært i Norge", kicker: "APPLE PODCASTS")
                showGrid(Array(top.prefix(wide ? 18 : 12)))
            }
        }
    }

    private func showGrid(_ list: [KlangShow]) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: wide ? 150 : 104, maximum: wide ? 190 : 160), spacing: 14, alignment: .top)], alignment: .leading, spacing: 16) {
            ForEach(list) { s in
                Button { routes.append(.show(s.feedUrl, s.title)) } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        KlangImg(url: KlangAPI.coverURL(s.image), name: s.title, radius: 14)
                            .aspectRatio(1, contentMode: .fit)
                            .overlay(alignment: .topTrailing) {
                                if s.unplayed > 0 {
                                    Text("\(min(s.unplayed, 99))").mono(10, V4.bg, weight: .medium)
                                        .padding(.horizontal, 6).frame(height: 18)
                                        .background(Capsule().fill(V4.gold)).padding(6)
                                }
                            }
                        Text(s.title).sora(13, .semibold).lineLimit(2)
                        if !s.author.isEmpty { Text(s.author).sora(11, .regular, V4.muted).lineLimit(1) }
                    }
                }
                .plain()
            }
        }
    }

    @ViewBuilder private var podResults: some View {
        if let r = podFound {
            if r.isEmpty { Text("Fant ingen podkaster for «\(q)».").sora(14, .regular, V4.muted) } else { showGrid(r) }
        } else {
            Text("Søker …").sora(13, .regular, V4.muted)
        }
    }

    // MARK: Lasting

    private func load() async {
        guard !token.isEmpty else { return }
        err = ""
        if mode == .music {
            switch await KlangAPI.home() {
            case .success(let h): home = h
            case .failure(let e): err = e.msg; if e.status == 401 { token = "" }
            }
        } else {
            switch await KlangAPI.podcasts() {
            case .success(let p): shows = p.shows; latest = p.latest; inProgress = p.inProgress; podmeErr = p.podmeError.isEmpty ? "" : "Podme: " + p.podmeError
            case .failure(let e): err = e.msg; shows = []; if e.status == 401 { token = "" }
            }
            if top.isEmpty, case .success(let t) = await KlangAPI.podcastTop() { top = t }
        }
    }

    private func search() async {
        guard !token.isEmpty, !q.isEmpty else { found = nil; podFound = nil; return }
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled else { return }
        if mode == .music {
            found = nil
            if case .success(let r) = await KlangAPI.search(q), !Task.isCancelled { found = r } else if !Task.isCancelled { found = ([], [], []) }
        } else {
            podFound = nil
            if case .success(let r) = await KlangAPI.podcastSearch(q), !Task.isCancelled { podFound = r } else if !Task.isCancelled { podFound = [] }
        }
    }

    private func close() { ui.src = nil; ui.srcQ = "" }
}

// MARK: - Album, spilleliste, artist og podkast

struct V4KlangDetail: View {
    @Environment(AppModel.self) private var m
    let route: KlangRoute
    let wide: Bool
    let open: (KlangRoute) -> Void
    let back: () -> Void

    @State private var title = ""
    @State private var sub = ""
    @State private var cover: URL? = nil
    @State private var tracks: [KlangTrack] = []
    @State private var albums: [KlangAlbum] = []
    @State private var episodes: [KlangEpisode] = []
    @State private var subscribed = false
    @State private var loading = true
    @State private var err = ""

    private var isShow: Bool { if case .show = route { return true }; return false }
    private var isArtist: Bool { if case .artist = route { return true }; return false }

    var body: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(alignment: .leading, spacing: 20) {
                Button { back() } label: {
                    V4Icon(d: V4.back, size: 20, stroke: 2.4, color: V4.ink).frame(width: 46, height: 46).v4GlassButton(Circle())
                }
                .plain().accessibilityLabel("Tilbake")
                header
                if !err.isEmpty { Text(err).sora(13, .regular, V4.red) }
                if loading { Text("Henter …").sora(13, .regular, V4.muted) }
                if isShow {
                    VStack(spacing: 2) { ForEach(episodes) { e in V4KlangEpisodeRow(e: e, showName: false) } }
                } else if isArtist {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: wide ? 160 : 140, maximum: 220), spacing: 14, alignment: .top)], alignment: .leading, spacing: 18) {
                        ForEach(albums) { a in
                            Button { open(.album(a.id, a.title)) } label: {
                                VStack(alignment: .leading, spacing: 6) {
                                    KlangImg(url: KlangAPI.coverURL(a.coverId), name: a.title, radius: 14).aspectRatio(1, contentMode: .fit)
                                    Text(a.title).sora(14, .semibold).lineLimit(1)
                                    Text(a.year > 0 ? "\(a.year)" : "Album").sora(12, .regular, V4.muted).lineLimit(1)
                                }
                            }
                            .plain()
                        }
                    }
                } else {
                    VStack(spacing: 2) {
                        ForEach(Array(tracks.enumerated()), id: \.offset) { i, t in
                            V4KlangTrackRow(t: t, n: isAlbum ? i + 1 : nil) { m.klangPlay(tracks, i) }
                        }
                    }
                }
            }
            .padding(.horizontal, wide ? 40 : 20).padding(.top, 6).padding(.bottom, wide ? 130 : 230)
            .frame(maxWidth: wide ? 1080 : .infinity, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .background(alignment: .top) {
            ZStack {
                if let cover { AsyncImage(url: cover) { p in if case .success(let img) = p { img.resizable().scaledToFill() } } }
            }
            .frame(height: 420).blur(radius: 60).opacity(0.45).clipped()
            .mask(LinearGradient(colors: [.black, .clear], startPoint: .top, endPoint: .bottom))
            .ignoresSafeArea().allowsHitTesting(false)
        }
        .background(V4.bg.ignoresSafeArea())
        .task(id: route) { await load() }
    }

    private var isAlbum: Bool { if case .album = route { return true }; return false }

    private var header: some View {
        let big: CGFloat = wide ? 240 : 200
        let info = VStack(alignment: wide ? .leading : .center, spacing: 8) {
            Text(kind).mono(10, V4.muted, em: 0.12)
            Text(title).sora(wide ? 34 : 26, .bold).tracking(-0.5).lineLimit(2).multilineTextAlignment(wide ? .leading : .center)
            if !sub.isEmpty {
                if case .album = route, let a = albumArtist {
                    Button { open(.artist(a.0, a.1)) } label: { Text(sub).sora(14, .regular, V4.ink2).lineLimit(1) }.plain()
                } else {
                    Text(sub).sora(14, .regular, V4.ink2).lineLimit(2).multilineTextAlignment(wide ? .leading : .center)
                }
            }
            buttons.padding(.top, 6)
        }
        let art = KlangImg(url: cover, name: title, radius: isArtist ? 999 : 18, circle: isArtist)
            .frame(width: big, height: big)
            .shadow(color: .black.opacity(0.45), radius: 24, y: 14)
        return Group {
            if wide {
                HStack(alignment: .bottom, spacing: 28) { art; info; Spacer(minLength: 0) }
            } else {
                VStack(spacing: 18) { art; info }.frame(maxWidth: .infinity)
            }
        }
    }

    @State private var albumArtist: (String, String)? = nil

    private var kind: String {
        switch route {
        case .album: return "ALBUM"
        case .playlist: return "SPILLELISTE"
        case .artist: return "ARTIST"
        case .show: return "PODKAST"
        }
    }

    @ViewBuilder private var buttons: some View {
        HStack(spacing: 10) {
            if isShow {
                if let e = episodes.first {
                    pill("Spill nyeste", fill: true, icon: V4.play) { m.klangPlayEpisode(e) }
                }
                pill(subscribed ? "Følger" : "Følg", fill: false, icon: subscribed ? V4.check : V4.plus) { Task { await toggleFollow() } }
            } else if !tracks.isEmpty {
                pill("Spill", fill: true, icon: V4.play) { m.klangPlay(tracks, 0) }
                pill("Tilfeldig", fill: false, icon: V4.shuffle) { m.klangPlay(tracks, 0, shuffled: true) }
            }
        }
    }

    private func pill(_ t: String, fill: Bool, icon: String, _ act: @escaping () -> Void) -> some View {
        Button { Haptics.tap(); act() } label: {
            HStack(spacing: 8) {
                V4Icon(d: icon, size: 16, stroke: 2.2, color: fill ? V4.bg : V4.ink, fill: icon == V4.play)
                Text(t).sora(15, .semibold, fill ? V4.bg : V4.ink)
            }
            .padding(.horizontal, 20).frame(height: 46)
            .background(Capsule().fill(fill ? V4.gold : Color.white.opacity(0.1)))
        }
        .plain()
    }

    private func toggleFollow() async {
        guard case .show(let url, _) = route else { return }
        let want = !subscribed
        subscribed = want
        if !(await KlangAPI.subscribe(url, want)) { subscribed = !want; Haptics.warning() } else { Haptics.success() }
    }

    private func load() async {
        loading = true; err = ""
        defer { loading = false }
        switch route {
        case .album(let id, let t):
            title = t
            switch await KlangAPI.album(id) {
            case .success(let (a, tr)):
                tracks = tr
                if let a { title = a.title; sub = a.artist + (a.year > 0 ? " · \(a.year)" : ""); cover = KlangAPI.coverURL(a.coverId, size: 600)
                    if !a.artistId.isEmpty { albumArtist = (a.artistId, a.artist) } }
            case .failure(let e): err = e.msg
            }
        case .playlist(let id, let t):
            title = t
            switch await KlangAPI.playlist(id) {
            case .success(let (p, tr)):
                tracks = tr
                let mins = tr.reduce(0) { $0 + $1.durationMs } / 60000
                sub = "\(tr.count) sanger" + (mins > 0 ? " · \(mins) min" : "")
                cover = KlangAPI.coverURL(p?.coverId ?? tr.first?.coverId ?? "", size: 600)
            case .failure(let e): err = e.msg
            }
        case .artist(let id, let t):
            title = t
            switch await KlangAPI.artist(id) {
            case .success(let (a, al)):
                albums = al
                sub = "\(al.count) album"
                cover = KlangAPI.coverURL(a?.coverId ?? al.first?.coverId ?? "", size: 600)
            case .failure(let e): err = e.msg
            }
        case .show(let url, let t):
            title = t
            switch await KlangAPI.feed(url) {
            case .success(let f):
                episodes = f.episodes; subscribed = f.subscribed
                if let s = f.show { title = s.title; sub = s.author; cover = KlangAPI.coverURL(s.image, size: 600) }
            case .failure(let e): err = e.msg
            }
        }
    }
}

// MARK: - Rader

struct V4KlangTrackRow: View {
    @Environment(AppModel.self) private var m
    let t: KlangTrack
    let n: Int?
    let play: () -> Void

    private var cur: Bool { m.lib == "klang" && m.libTrack?.id == t.id }

    var body: some View {
        Button(action: play) {
            HStack(spacing: 12) {
                if let n {
                    Group {
                        if cur { V4NowBars() } else { Text("\(n)").mono(12, V4.muted) }
                    }
                    .frame(width: 26)
                } else {
                    KlangImg(url: KlangAPI.coverURL(t.coverId, size: 120), name: t.album.isEmpty ? t.title : t.album, radius: 8)
                        .frame(width: 46, height: 46)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(t.title).sora(15, .semibold, cur ? V4.gold : V4.ink).lineLimit(1)
                    Text(t.artist + (n == nil && !t.album.isEmpty ? " · " + t.album : "")).sora(12, .regular, V4.muted).lineLimit(1)
                }
                Spacer(minLength: 8)
                if t.durationMs > 0 {
                    Text(String(format: "%d:%02d", t.durationMs / 60000, (t.durationMs / 1000) % 60)).mono(11, V4.muted)
                }
            }
            .padding(.vertical, 8).padding(.horizontal, 4)
            .contentShape(Rectangle())
        }
        .plain()
        .accessibilityLabel("Spill " + t.title + " av " + t.artist)
    }
}

struct V4KlangEpisodeRow: View {
    @Environment(AppModel.self) private var m
    let e: KlangEpisode
    let showName: Bool

    private var cur: Bool { m.dev?.title == e.title }

    private var date: String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let d = f.date(from: e.publishedAt) ?? ISO8601DateFormatter().date(from: e.publishedAt)
        guard let d else { return "" }
        let days = Int(Date().timeIntervalSince(d) / 86400)
        if days < 1 { return "I dag" }
        if days < 2 { return "I går" }
        if days < 7 { return "\(days) dager siden" }
        let o = DateFormatter(); o.locale = Locale(identifier: "nb_NO"); o.dateFormat = Calendar.current.isDate(d, equalTo: Date(), toGranularity: .year) ? "d. MMM" : "d. MMM yyyy"
        return o.string(from: d)
    }

    private var left: String {
        guard e.durationSec > 0 else { return "" }
        let rest = e.positionSec > 0 && !e.completed ? max(0, e.durationSec - e.positionSec) : e.durationSec
        return PodAPI.mins(rest) + (e.positionSec > 0 && !e.completed ? " igjen" : "")
    }

    var body: some View {
        HStack(spacing: 12) {
            Button { m.klangPlayEpisode(e) } label: {
                HStack(spacing: 14) {
                    KlangImg(url: KlangAPI.coverURL(e.image, size: 160), name: e.show.isEmpty ? e.title : e.show, radius: 10)
                        .frame(width: 56, height: 56)
                    VStack(alignment: .leading, spacing: 4) {
                        if showName && !e.show.isEmpty { Text(e.show.uppercased()).mono(9, V4.muted, em: 0.08).lineLimit(1) }
                        Text(e.title).sora(15, .semibold, cur ? V4.gold : e.completed ? V4.muted : V4.ink).lineLimit(2)
                        Text([date, left, e.completed ? "Hørt" : ""].filter { !$0.isEmpty }.joined(separator: " · ")).sora(12, .regular, V4.muted).lineLimit(1)
                        if !e.completed { V4PodBar(pos: e.positionSec, dur: e.durationSec) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .plain()
            .accessibilityLabel("Spill " + e.title)
            if e.positionSec > 0 && !e.completed {
                Button { m.klangPlayEpisode(e, restart: true) } label: {
                    Text("Fra start").sora(12, .regular, V4.ink2)
                        .padding(.horizontal, 10).frame(height: 32)
                        .overlay(Capsule().strokeBorder(V4.line2, lineWidth: 1))
                }
                .plain()
                .accessibilityLabel("Spill fra start")
            }
        }
        .padding(.vertical, 6)
    }
}

// MARK: - Innlogging

struct V4KlangLogin: View {
    @AppStorage(KlangAPI.urlKey) private var savedUrl = ""
    @AppStorage(KlangAPI.signedInKey) private var token = ""   // bare et flagg; tokenet ligger i Nøkkelringen
    @AppStorage(KlangAPI.userKey) private var savedUser = ""
    @State private var url = ""
    @State private var user = ""
    @State private var pass = ""
    @State private var code = ""
    @State private var needCode = false
    @State private var busy = false
    @State private var err = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Logg inn på Skjold Musikk").sora(18, .semibold)
            Text("Samme bibliotek, spillelister og podkaster som i Skjold Musikk-appen. Musikken spilles på Skjold-enhetene og Lyrion-spillerne dine. Bruk samme adresse, brukernavn og passord som i Skjold Musikk.")
                .sora(13, .regular, V4.body)
            Text("Er Skjold-enheten din i et hjem i Skjold Cloud, settes dette opp av seg selv når appen finner enheten på hjemmenettet. Logger du inn her, får Skjold-enhetene innloggingen også.")
                .sora(12, .regular, V4.muted)
            field("Serveradresse (f.eks. 192.168.1.20 eller klang.eksempel.no)", text: $url, keyboard: .URL)
            field("Brukernavn (tomt = admin)", text: $user)
            SecureField("", text: $pass, prompt: Text("Passord").foregroundStyle(V4.muted))
                .font(.sora(16)).foregroundStyle(V4.ink).textContentType(.password)
                .padding(.horizontal, 16).frame(height: 48)
                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.white.opacity(0.06)))
            if needCode { field("Kode fra tofaktor-appen", text: $code, keyboard: .numberPad) }
            if !err.isEmpty { Text(err).sora(13, .regular, V4.red) }
            Button { Task { await login() } } label: {
                Text(busy ? "Logger inn …" : "Logg inn").sora(15, .semibold, V4.bg)
                    .frame(maxWidth: .infinity).frame(height: 48)
                    .background(Capsule().fill(V4.gold))
            }
            .plain()
            .disabled(busy || url.trimmingCharacters(in: .whitespaces).isEmpty || pass.isEmpty)
            .opacity(busy || url.trimmingCharacters(in: .whitespaces).isEmpty || pass.isEmpty ? 0.5 : 1)
        }
        .padding(18)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(V4.card))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(V4.line, lineWidth: 1))
        .frame(maxWidth: 560)
        .onAppear { if url.isEmpty { url = savedUrl } }
    }

    private func field(_ p: String, text: Binding<String>, keyboard: UIKeyboardType = .default) -> some View {
        TextField("", text: text, prompt: Text(p).foregroundStyle(V4.muted))
            .font(.sora(16)).foregroundStyle(V4.ink)
            .keyboardType(keyboard)
            .autocorrectionDisabled().textInputAutocapitalization(.never)
            .padding(.horizontal, 16).frame(height: 48)
            .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.white.opacity(0.06)))
    }

    private func login() async {
        busy = true; err = ""
        defer { busy = false }
        switch await KlangAPI.login(url, user: user, password: pass, code: code) {
        case .success(.twoFactor):
            needCode = true; err = needCode && !code.isEmpty ? "Feil kode" : ""
        case .success(.ok(let name)):
            Haptics.success()
            pass = ""; code = ""
            savedUrl = KlangAPI.base; savedUser = name
            token = KlangAPI.ready ? "1" : ""
        case .failure(let e):
            Haptics.warning(); err = e.msg
        }
    }
}
