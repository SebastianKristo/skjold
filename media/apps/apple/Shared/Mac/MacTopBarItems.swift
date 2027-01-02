#if os(macOS)
import SwiftUI
import AppKit

// Delene i toppfeltet til høyre for logoen: søkekapselen med «Topp treff» (SearchDropdown.tsx), aktivitet, «Spill av
// på», appvelgeren og kontomenyen (AppShell.tsx).

// MARK: - Søk

struct MacSearchAnchorKey: PreferenceKey {
    static var defaultValue: Anchor<CGRect>? { nil }
    static func reduce(value: inout Anchor<CGRect>?, nextValue: () -> Anchor<CGRect>?) {
        value = value ?? nextValue()
    }
}

/// Et treff i «Topp treff»: en tittel eller en person.
enum MacSearchHit: Identifiable, Hashable {
    case item(ItemSummary)
    case person(Person)

    var id: String {
        switch self {
        case .item(let item): "i" + item.id
        case .person(let person): "p" + person.id
        }
    }

    /// Hvor godt et navn passer søket: likt 4, starter med 3, et ord starter med 2, inneholder 1.
    static func score(_ name: String, _ query: String) -> Double {
        func fold(_ s: String) -> String {
            s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "nb_NO"))
                .replacingOccurrences(of: "'", with: "")
                .trimmingCharacters(in: .whitespaces)
        }
        let n = fold(name), q = fold(query)
        guard !q.isEmpty else { return 0 }
        if n == q { return 4 }
        if n.hasPrefix(q) { return 3 }
        let words = n.split(whereSeparator: { " :–-".contains($0) })
        if words.contains(where: { $0.hasPrefix(q) }) { return 2 }
        return n.contains(q) ? 1 : 0
    }

    /// Filmer og serier før episoder, personer etter hvor godt navnet passer (høyst åtte).
    static func top(_ r: SearchResults, query q: String) -> [MacSearchHit] {
        var scored: [(MacSearchHit, Double)] = []
        scored += r.movies.map { (MacSearchHit.item($0), score($0.title, q) + 0.3) }
        scored += r.shows.map { (MacSearchHit.item($0), score($0.title, q) + 0.35) }
        scored += r.episodes.map { (MacSearchHit.item($0), max(score($0.title, q), score($0.showTitle ?? "", q)) - 0.2) }
        scored += r.people.map { (MacSearchHit.person($0), score($0.name, q)) }
        let ordered = scored.enumerated().sorted { a, b in
            a.element.1 != b.element.1 ? a.element.1 > b.element.1 : a.offset < b.offset
        }
        return Array(ordered.map { $0.element.0 }.prefix(8))
    }
}

/// Tilstanden til søkelisten under feltet (delt mellom feltet og listen).
@MainActor
@Observable
final class MacSearchState {
    var open = false
    var active = -1
    var hits: [MacSearchHit] = []
    var loadedQuery = ""
}

struct MacTopSearch: View {
    @Environment(MacRouter.self) private var router
    @Environment(MacSearchState.self) private var search
    @FocusState private var focused: Bool
    @State private var hovering = false
    /// Brukeren har klikket i feltet eller trykket ⌘K. Ellers skal søket ikke være aktivt: macOS gir det første
    /// tekstfeltet i vinduet fokus av seg selv når vinduet åpnes eller blir aktivt igjen.
    @State private var wantsFocus = false

    var body: some View {
        @Bindable var router = router
        HStack(spacing: 0) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 16, weight: .medium))
                .foregroundStyle(focused || showsDrop ? Color.black : Color.white.opacity(0.6))
            TextField("Søk i filmer, serier og personer", text: $router.searchText,
                      prompt: Text("Søk i filmer, serier og personer").foregroundStyle((focused || showsDrop ? Color.black : Color.white).opacity(0.5)))
                .textFieldStyle(.plain)
                .font(.web(WebUI.fsBody))
                .foregroundStyle(focused || showsDrop ? Color.black : WebUI.text)
                .focused($focused)
                .padding(.horizontal, 12)
                .onSubmit(submit)
                .onKeyPress(.downArrow) {
                    guard showsDrop else { return .ignored }
                    search.active = min(search.hits.count - 1, search.active + 1)
                    return .handled
                }
                .onKeyPress(.upArrow) {
                    guard showsDrop else { return .ignored }
                    search.active = max(-1, search.active - 1)
                    return .handled
                }
                .onExitCommand {
                    if showsDrop {
                        search.open = false
                    } else {
                        router.searchText = ""
                        focused = false
                    }
                }
                .accessibilityLabel("Søk i filmer, serier og personer")
                // Feltet tar ikke imot fokus før du klikker i kapselen eller trykker ⌘K (eller det står noe i det).
                // Da kan ikke macOS gjøre det til første tekstfelt med markør når vinduet åpnes.
                .disabled(!canFocus)
                .allowsHitTesting(canFocus)
            if router.searchText.isEmpty {
                Text("⌘K")
                    .font(.webMono(WebUI.fsLabel))
                    .foregroundStyle(Color.white.opacity(0.55))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .overlay(RoundedRectangle(cornerRadius: WebUI.rSM).strokeBorder(WebUI.lineStrong, lineWidth: 1))
                    .opacity(focused ? 0 : 1)
            } else {
                tool("slider.horizontal.3", "Alle resultater og filtre") {
                    search.open = false
                    router.go(.search(router.searchText))
                }
                tool("xmark", "Tøm søket") {
                    router.searchText = ""
                    focusSearch()
                }
            }
        }
        .padding(.leading, 14)
        .padding(.trailing, 12)
        .frame(height: 40)
        .background(UnevenRoundedRectangle(topLeadingRadius: 20, bottomLeadingRadius: showsDrop ? 0 : 20,
                                           bottomTrailingRadius: showsDrop ? 0 : 20, topTrailingRadius: 20)
            .fill(focused || showsDrop ? Color.white : Color.black.opacity(0.42)))
        .contentShape(Rectangle())
        .onTapGesture { focusSearch() }
        .onHover { hovering = $0 }
        .anchorPreference(key: MacSearchAnchorKey.self, value: .bounds) { $0 }
        .background {
            Button("Søk") {
                focusSearch()
            }
            .keyboardShortcut("k", modifiers: .command)
            .opacity(0)
            .frame(width: 0, height: 0)
            .accessibilityHidden(true)
        }
        .onChange(of: router.searchText) { _, text in
            search.active = -1
            if isOnSearchPage {
                router.replace(.search(text))
            } else {
                search.open = focused
            }
        }
        .onAppear { releaseAutomaticFocus() }
        .onReceive(NotificationCenter.default.publisher(for: NSWindow.didBecomeKeyNotification)) { _ in
            releaseAutomaticFocus()
        }
        .onChange(of: focused) { _, isFocused in
            if isFocused {
                if !isOnSearchPage { search.open = true }
            } else {
                wantsFocus = false
                // La et klikk i listen bli ferdig før den lukkes.
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(180))
                    if !focused { search.open = false }
                }
            }
        }
        .onChange(of: router.current) { _, route in
            search.open = false
            if case .search(let text) = route {
                if router.searchText != text { router.searchText = text }
            } else if !focused {
                router.searchText = ""
            }
        }
    }

    private var canFocus: Bool { wantsFocus || focused || !router.searchText.isEmpty }

    private func focusSearch() {
        wantsFocus = true
        // Feltet slås på i denne oppdateringen; fokuset settes i den neste.
        DispatchQueue.main.async { focused = true }
    }

    /// Reserve: macOS setter markøren i det første tekstfeltet når vinduet åpnes eller blir aktivt. Fikk søket fokus
    /// uten at du ba om det, slipper vi det igjen (flere ganger, fordi AppKit kan gi det på nytt mens vinduet bygges opp).
    private func releaseAutomaticFocus() {
        for delay in [0.0, 0.15, 0.45] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                // Bare søkefeltet vårt – andre tekstfelt i vinduet får beholde fokuset.
                guard focused, !wantsFocus, router.searchText.isEmpty else { return }
                focused = false
            }
        }
    }

    private var isOnSearchPage: Bool {
        if case .search = router.current { return true }
        return false
    }

    private var showsDrop: Bool {
        search.open && !isOnSearchPage && router.searchText.trimmingCharacters(in: .whitespaces).count >= 2
    }

    private func submit() {
        if showsDrop, search.active >= 0, search.active < search.hits.count {
            open(search.hits[search.active])
            return
        }
        search.open = false
        router.go(.search(router.searchText.trimmingCharacters(in: .whitespaces)))
    }

    private func open(_ hit: MacSearchHit) {
        search.open = false
        focused = false
        switch hit {
        case .item(let item): router.go(.item(item.id))
        case .person(let person): router.go(.person(person.id))
        }
    }

    private func tool(_ symbol: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle((focused || showsDrop ? Color.black : Color.white).opacity(0.7))
                .frame(width: 28, height: 28)
                .contentShape(Circle())
        }
        .skjoldPlainButton()
        .help(label)
        .accessibilityLabel(label)
    }
}

/// Legger «Topp treff» rett under søkefeltet, over alt annet i vinduet.
struct MacSearchDropdownHost: View {
    @Environment(MacRouter.self) private var router
    @Environment(MacSearchState.self) private var search
    let anchor: Anchor<CGRect>?

    var body: some View {
        GeometryReader { proxy in
            if let anchor, visible {
                let rect = proxy[anchor]
                MacSearchDropdown(query: query)
                    .frame(width: rect.width)
                    .offset(x: rect.minX, y: rect.maxY)
                    .transition(.opacity.combined(with: .offset(y: -4)))
            }
        }
        .animation(.easeOut(duration: 0.16), value: visible)
    }

    private var query: String { router.searchText.trimmingCharacters(in: .whitespaces) }

    private var visible: Bool {
        if case .search = router.current { return false }
        return search.open && query.count >= 2
    }
}

struct MacSearchDropdown: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacSearchState.self) private var search
    @Environment(MacShellData.self) private var data
    let query: String
    @State private var loading = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Topp treff for «\(query)»")
                .font(.web(WebUI.fsSmall, .semibold))
                .foregroundStyle(WebUI.text2)
                .padding(.horizontal, 16)
                .padding(.top, 14)
                .padding(.bottom, 8)
            if search.hits.isEmpty || search.loadedQuery != query {
                Text(loading || search.loadedQuery != query ? "Søker …" : "Ingen treff.")
                    .font(.web(WebUI.fsControl))
                    .foregroundStyle(WebUI.text2)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
            } else {
                ScrollView {
                    VStack(spacing: 2) {
                        ForEach(Array(search.hits.enumerated()), id: \.element.id) { index, hit in
                            MacSearchHitRow(hit: hit, active: index == search.active, libraryName: libraryName(for: hit)) {
                                pick(hit)
                            } onPlay: {
                                if case .item(let item) = hit { MacPlayback.play(item, model: model) }
                                search.open = false
                            }
                            .onHover { if $0 { search.active = index } }
                        }
                    }
                    .padding(.horizontal, 6)
                }
                .frame(maxHeight: 440)
                .fixedSize(horizontal: false, vertical: true)
            }
            Divider().overlay(WebUI.line)
            Button {
                search.open = false
                router.go(.search(query))
            } label: {
                HStack {
                    Text("Vis flere resultater")
                    Spacer()
                    Image(systemName: "arrow.right")
                }
                .font(.web(WebUI.fsControl, .medium))
                .foregroundStyle(WebUI.text)
                .padding(.horizontal, 16)
                .frame(height: 42)
                .contentShape(Rectangle())
            }
            .skjoldPlainButton()
        }
        .background(WebUI.surfacePop)
        .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: 16, bottomTrailingRadius: 16))
        .shadow(color: .black.opacity(0.25), radius: 18, y: 14)
        .task(id: query) { await load() }
    }

    private func load() async {
        guard query.count >= 2 else { return }
        loading = true
        try? await Task.sleep(for: .milliseconds(180))
        guard !Task.isCancelled else { return }
        if let result = try? await model.api.search(query), !Task.isCancelled {
            search.hits = MacSearchHit.top(result, query: query)
            search.loadedQuery = query
            search.active = -1
        }
        loading = false
    }

    private func pick(_ hit: MacSearchHit) {
        search.open = false
        switch hit {
        case .item(let item): router.go(.item(item.id))
        case .person(let person): router.go(.person(person.id))
        }
    }

    private func libraryName(for hit: MacSearchHit) -> String? {
        guard case .item(let item) = hit else { return nil }
        let list = data.libraries(of: item.type == .movie ? .movies : .shows)
        return list.count == 1 ? list[0].name : nil
    }
}

private struct MacSearchHitRow: View {
    @Environment(AppModel.self) private var model
    let hit: MacSearchHit
    let active: Bool
    let libraryName: String?
    let onPick: () -> Void
    let onPlay: () -> Void

    var body: some View {
        HStack(spacing: 12) {
            Button(action: onPick) {
                HStack(spacing: 12) {
                    art
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title)
                            .font(.web(WebUI.fsControl, .semibold))
                            .foregroundStyle(WebUI.text)
                            .lineLimit(1)
                        Text(subtitle)
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text2)
                            .lineLimit(1)
                        if let libraryName {
                            Text(libraryName)
                                .font(.web(WebUI.fsCaption).italic())
                                .foregroundStyle(WebUI.text3)
                        }
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(Rectangle())
            }
            .skjoldPlainButton()
            if case .item = hit, active {
                Button(action: onPlay) {
                    Image(systemName: "play.fill")
                        .font(.system(size: 13))
                        .foregroundStyle(WebUI.accentContrast)
                        .frame(width: 34, height: 34)
                        .background(Circle().fill(WebUI.accent))
                }
                .buttonStyle(PressScaleStyle())
                .help("Spill av")
                .accessibilityLabel("Spill av \(title)")
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(active ? WebUI.fillHover : .clear))
    }

    @ViewBuilder
    private var art: some View {
        switch hit {
        case .person(let person):
            MacPortrait(name: person.name, url: model.api.imageURL(person.profileUrl, width: 120))
                .frame(width: 44, height: 44)
        case .item(let item):
            let wide = item.type == .episode
            MacArtwork(url: model.api.imageURL(wide ? (item.thumbUrl ?? item.posterUrl) : item.posterUrl, width: 160),
                       title: item.title, cornerRadius: 6)
                .frame(width: wide ? 78 : 40, height: wide ? 44 : 60)
        }
    }

    private var title: String {
        switch hit {
        case .item(let item): item.title
        case .person(let person): person.name
        }
    }

    private var subtitle: String {
        switch hit {
        case .person(let person): return person.knownFor ?? "Person"
        case .item(let item):
            if item.type == .episode {
                return [item.showTitle, Format.episodeCode(season: item.seasonNumber, episode: item.episodeNumber)]
                    .compactMap { $0 }.joined(separator: " · ")
            }
            let kind: String = switch item.type {
            case .movie: "Film"
            case .show: "Serie"
            case .season: "Sesong"
            default: ""
            }
            return [kind, item.year.map(String.init)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        }
    }
}

// MARK: - Aktivitet

struct MacActivityButton: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    /// 36 i verktøykapselen i toppfeltet.
    var size: CGFloat = 40
    @State private var open = false
    @State private var busy = 0

    var body: some View {
        WebIconButton(systemImage: "waveform.path.ecg", label: "Aktivitet", size: size, iconSize: 18, isOn: false) { open.toggle() }
            .overlay(alignment: .topTrailing) {
                if busy > 0 {
                    Circle()
                        .fill(WebUI.accent)
                        .frame(width: 8, height: 8)
                        .overlay(Circle().stroke(WebUI.topbar, lineWidth: 2))
                        .offset(x: -size / 5, y: size / 5)
                        .accessibilityLabel("\(busy) aktive")
                }
            }
            .popover(isPresented: $open, arrowEdge: .bottom) {
                MacActivityPanel { open = false }
                    .environment(model)
                    .presentationBackground(WebUI.surfacePop)
            }
            // «Skann bibliotekfiler» i bibliotekmenyen øker `activityPoke`: da spør den med en gang (pokeActivity på web).
            .task(id: router.activityPoke) {
                while !Task.isCancelled {
                    let api = model.api
                    async let tasks = try? api.macTasks()
                    async let sessions = try? api.macSessions()
                    let (t, s) = await (tasks, sessions)
                    busy = (t ?? []).filter(\.isRunning).count + (s ?? []).filter { $0.active != false }.count
                    try? await Task.sleep(for: .seconds(20))
                }
            }
    }
}

private struct MacActivityPanel: View {
    @Environment(MacRouter.self) private var router
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    let close: () -> Void
    @State private var tasks: [MacTask]?
    @State private var sessions: [MacPlaybackSession]?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            head("Spilles nå")
            if let sessions {
                let playing = sessions.filter { $0.active != false }
                if playing.isEmpty { empty("Ingen avspillinger akkurat nå.") }
                ForEach(playing) { s in
                    row("play.fill", s.title ?? "Ukjent", [s.user, s.device, s.methodLabel].compactMap { $0 }.joined(separator: " · "))
                }
            } else {
                ProgressView().controlSize(.small).padding(12)
            }
            head("Oppgaver")
            if let tasks {
                if tasks.isEmpty { empty("Ingen oppgaver.") }
                ForEach(tasks.prefix(6)) { t in
                    VStack(alignment: .leading, spacing: 4) {
                        row(t.status == "running" ? "arrow.clockwise" : t.status == "failed" ? "info.circle" : "checkmark",
                            t.title, t.statusLabel + (t.status == "running" ? " · \(Int(t.progress * 100)) %" : ""))
                        if t.status == "running" {
                            ProgressView(value: min(max(t.progress, 0), 1))
                                .tint(WebUI.accent)
                                .padding(.leading, 38)
                                .padding(.trailing, 12)
                        }
                    }
                }
            } else {
                ProgressView().controlSize(.small).padding(12)
            }
            Divider().padding(.top, 6)
            Button {
                router.openSettings(.aktivitet)
                close()
            } label: {
                Text("Vis alle oppgaver")
                    .font(.web(WebUI.fsControl, .medium))
                    .foregroundStyle(WebUI.accent)
                    .frame(maxWidth: .infinity, minHeight: 36)
                    .contentShape(Rectangle())
            }
            .skjoldPlainButton()
        }
        .padding(8)
        .frame(width: 340)
        .task {
            while !Task.isCancelled {
                let api = model.api
                async let t = try? api.macTasks()
                async let s = try? api.macSessions()
                let (tt, ss) = await (t, s)
                tasks = tt ?? tasks ?? []
                sessions = ss ?? sessions ?? []
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private func head(_ text: String) -> some View {
        Text(text)
            .font(.webMono(WebUI.fsLabel))
            .tracking(1.4)
            .textCase(.uppercase)
            .foregroundStyle(WebUI.text3)
            .padding(.horizontal, 12)
            .padding(.top, 10)
            .padding(.bottom, 2)
    }

    private func empty(_ text: String) -> some View {
        Text(text)
            .font(.web(WebUI.fsSmall))
            .foregroundStyle(WebUI.text2)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
    }

    private func row(_ symbol: String, _ title: String, _ sub: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(WebUI.text2)
                .frame(width: 14)
                .padding(.top, 3)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.web(WebUI.fsControl, .medium)).lineLimit(1)
                Text(sub).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
    }
}

// MARK: - Spill av på

struct MacCastButton: View {
    /// 36 i verktøykapselen i toppfeltet.
    var size: CGFloat = 40
    @State private var open = false

    var body: some View {
        WebIconButton(systemImage: "airplayvideo", label: "Spill av på", size: size, iconSize: 18) { open.toggle() }
            .popover(isPresented: $open, arrowEdge: .bottom) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("SPILL AV PÅ")
                        .font(.webMono(WebUI.fsLabel))
                        .tracking(1.4)
                        .foregroundStyle(WebUI.text3)
                        .padding(.horizontal, 12)
                        .padding(.top, 10)
                    castRow("desktopcomputer", "Denne Macen", nil, current: true)
                    castRow("airplayvideo", "AirPlay", "Start avspilling og velg AirPlay i spilleren", current: false)
                }
                .padding(8)
                .frame(width: 320)
                .presentationBackground(WebUI.surfacePop)
            }
    }

    private func castRow(_ symbol: String, _ title: String, _ sub: String?, current: Bool) -> some View {
        HStack(spacing: 12) {
            Image(systemName: symbol).frame(width: 18).foregroundStyle(WebUI.text2)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.web(WebUI.fsControl, .medium))
                if let sub { Text(sub).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2) }
            }
            Spacer()
            if current { Image(systemName: "checkmark").foregroundStyle(WebUI.accent) }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .background(RoundedRectangle(cornerRadius: WebUI.rSM).fill(current ? WebUI.fill : .clear))
    }
}

// MARK: - Appvelgeren («Skjold-tjenestene»)

struct MacAppSwitcherButton: View {
    @Environment(AppModel.self) private var model
    /// 36 i verktøykapselen i toppfeltet.
    var size: CGFloat = 40
    @State private var open = false

    var body: some View {
        WebIconButton(systemImage: "circle.grid.3x3", label: "Skjold-tjenestene", size: size, iconSize: 17) { open.toggle() }
            .popover(isPresented: $open, arrowEdge: .bottom) {
                MacAppSwitcherPanel { open = false }
                    .environment(model)
                    .presentationBackground(WebUI.surfacePop)
            }
    }
}

private struct MacAppSwitcherPanel: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    let close: () -> Void
    @State private var response: MacAppsResponse?
    @State private var failed = false

    private static let standard: [(String, String)] = [
        ("media", "Media"), ("musikk", "Musikk"), ("bilder", "Bilder"), ("drive", "Drive"), ("kontor", "Kontor"),
        ("notat", "Notat"), ("skriv", "Skriv"), ("glimt", "Glimt"), ("stack", "Stack"), ("backup", "Backup"), ("lab", "Lab"), ("kalender", "Kalender"),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Skjold-tjenestene").font(.web(WebUI.fsBody, .semibold))
                Text(response?.cloud_url != nil ? "Åpnes gjennom Skjold Cloud" : (response == nil && !failed ? "Henter …" : "Standardlisten"))
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
            }
            if let lab = apps.first(where: { $0.id == "lab" })?.url,
               let base = URL(string: lab), base.scheme == "https",
               let side = URL(string: "/oppdater/media", relativeTo: base)?.absoluteURL {
                Link("Oppdater Media-serveren i Skjoldlab", destination: side)
            }
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(84), spacing: 8), count: 3), spacing: 12) {
                ForEach(apps, id: \.id) { app in
                    Button {
                        if app.her == true { close(); return }
                        // Skjold-appen hvis den er installert på Macen, ellers nettsiden.
                        if let url = installedApp(app.id) ?? app.url.flatMap({ URL(string: $0) }) {
                            openURL(url)
                            close()
                        }
                    } label: {
                        VStack(spacing: 6) {
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(color(app.color))
                                .frame(width: 48, height: 48)
                                .overlay {
                                    Text(String((app.name ?? app.id).prefix(1)).uppercased())
                                        .font(.custom("Sora-SemiBold", fixedSize: 20))
                                        .foregroundStyle(.white)
                                }
                                .overlay {
                                    if app.her == true {
                                        RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(WebUI.accent, lineWidth: 2)
                                    }
                                }
                            Text(app.name ?? app.id)
                                .font(.web(WebUI.fsSmall))
                                .lineLimit(1)
                        }
                        .frame(width: 84)
                        .opacity(app.url == nil && app.her != true && installedApp(app.id) == nil ? 0.45 : 1)
                    }
                    .skjoldPlainButton()
                    .disabled(app.url == nil && installedApp(app.id) == nil)
                    .help(app.description ?? (app.name ?? app.id))
                }
            }
            if response?.cloud_url == nil {
                Text("Koble serveren til Skjold Cloud for å åpne de andre tjenestene herfra.")
                    .font(.web(WebUI.fsCaption))
                    .foregroundStyle(WebUI.text3)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(16)
        .frame(width: 300)
        .task {
            do { response = try await model.api.macApps() } catch { failed = true }
        }
    }

    private var apps: [MacAppsResponse.App] {
        if let list = response?.apps, !list.isEmpty { return list }
        return Self.standard.map { MacAppsResponse.App(id: $0.0, name: $0.1, color: nil, url: nil, description: nil, her: $0.0 == "media") }
    }

    /// `<skjema>://` for Skjold-appen til tjenesten hvis en app på Macen kan åpne den (SkjoldAppLenker.swift), ellers nil.
    private func installedApp(_ id: String) -> URL? {
        guard id != "media" else { return nil }
        for scheme in SkjoldAppLenker.skjemaer[id] ?? [] {
            if let url = URL(string: "\(scheme)://"), NSWorkspace.shared.urlForApplication(toOpen: url) != nil { return url }
        }
        return nil
    }

    private func color(_ hex: String?) -> Color {
        guard let hex, let value = UInt32(hex.replacingOccurrences(of: "#", with: ""), radix: 16) else { return WebUI.surface3 }
        return Color(macHex: value)
    }
}

// MARK: - Nedlastinger

/// Nedlastingsbrikken (`DownloadChip` på web): «2 · 64 %» og en tynn stolpe mens noe lastes ned for bruk uten nett,
/// ellers skjult. Trykk går til Nedlastinger.
struct MacDownloadChip: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var hovering = false

    var body: some View {
        let active = activeEntries
        if !active.isEmpty {
            let percent = Self.percent(active)
            Button { router.go(.downloads) } label: {
                HStack(spacing: 8) {
                    Image(systemName: "arrow.down.to.line")
                        .font(.system(size: 14, weight: .medium))
                    Group {
                        if let percent {
                            (Text(verbatim: "\(active.count)") + Text(verbatim: " · ").foregroundColor(WebUI.text3)
                                + Text(verbatim: "\(percent) %"))
                        } else {
                            Text(verbatim: "\(active.count)")
                        }
                    }
                    .font(.webMono(12))
                    .lineLimit(1)
                    .fixedSize()
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.15))
                        Capsule().fill(WebUI.accent)
                            .frame(width: 46 * CGFloat(percent ?? 0) / 100)
                    }
                    .frame(width: 46, height: 4)
                    .animation(.easeOut(duration: 0.4), value: percent)
                }
                .foregroundStyle(Color.white.opacity(0.88))
                .padding(.leading, 10)
                .padding(.trailing, 12)
                .frame(height: 34)
                .background(Capsule().fill(Color.white.opacity(hovering ? 0.09 : 0.05)))
                .overlay(Capsule().strokeBorder(hovering ? Color.white.opacity(0.16) : WebUI.line, lineWidth: 1))
                .contentShape(Capsule())
            }
            .skjoldPlainButton()
            .onHover { hovering = $0 }
            .animation(.easeOut(duration: 0.14), value: hovering)
            .help(label(active.count, percent))
            .accessibilityLabel(label(active.count, percent))
        }
    }

    /// Samme telling som Nedlastinger i sidepanelet: de som klargjøres eller lastes ned.
    private var activeEntries: [OfflineEntry] {
        model.downloads.entries.filter { $0.state == .downloading || $0.state == .preparing }
    }

    /// Snittet av fremdriften (klargjøring teller som de første 10 %), nil når ingen har startet ennå.
    private static func percent(_ entries: [OfflineEntry]) -> Int? {
        let sum = entries.reduce(0) { $0 + $1.overallProgress }
        guard !entries.isEmpty, sum > 0 else { return nil }
        return Int((min(1, sum / Double(entries.count)) * 100).rounded())
    }

    private func label(_ count: Int, _ percent: Int?) -> String {
        let noun = count == 1 ? "nedlasting" : "nedlastinger"
        return "\(count) \(noun)" + (percent.map { ", \($0) % ferdig" } ?? ", i kø")
    }
}

// MARK: - Kontomenyen

struct MacAccountButton: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var open = false
    @State private var hovering = false
    @State private var newCount = 0
    private static let seenKey = "skjold.newItemsSeenAt"

    var body: some View {
        MacWebMenu(alignment: .trailing, onOpenChange: { isOpen in
            open = isOpen
            if isOpen { markSeen() }
        }) {
            if !heading.isEmpty { MacMenuHeading(heading) }
            items
        } label: {
            HStack(spacing: 4) {
                avatar
                    .overlay(alignment: .topTrailing) {
                        if newCount > 0 {
                            // Kapsel i viftens rosa med hvit tekst og mørk luft rundt (`.topbar__avatar--ring .topbar__badge`)
                            Text(newCount > 99 ? "99+" : "\(newCount)")
                                .font(.webMono(WebUI.fsLabel))
                                .foregroundStyle(.white)
                                .padding(.horizontal, 5)
                                .frame(minWidth: 18, minHeight: 18)
                                .background(Capsule().fill(MacVifte.pink))
                                .background(Capsule().fill(WebUI.topbar).padding(-2))
                                .offset(x: 9, y: -5)
                        }
                    }
            }
            .padding(.leading, 4)
            .padding(.trailing, 6)
            .frame(height: 44)
            .background(Capsule().fill(hovering || open ? WebUI.fill : .clear))
            .contentShape(Capsule())
        }
        .onHover { hovering = $0 }
        .help("Konto")
        .accessibilityLabel("Konto: \(model.user?.displayName ?? "")")
        .task { await countNew() }
    }

    /// Profilbildet med en ring i viftefargene og 2 pt mørk luft mellom (`.topbar__avatar--ring`: 3 pt rundt bildet,
    /// de innerste 2 er toppfeltets farge). Har brukeren Skjold-ringen («Logg inn med Skjold»), vises bare den.
    @ViewBuilder
    private var avatar: some View {
        if model.user?.showsSkjoldRing == true {
            CurrentProfileAvatar(size: 32)
        } else {
            CurrentProfileAvatar(size: 32)
                .padding(2)
                .background(Circle().fill(WebUI.topbar))
                .padding(2)
                .background(Circle().fill(MacVifte.ring))
        }
    }

    private var heading: String {
        let name = model.user?.displayName ?? ""
        return newCount > 0 ? "\(name) · \(newCount) nye titler" : name
    }

    @MacMenuBuilder
    private var items: [MacMenuNode] {
        if model.profilesEnabled {
            MacMenuItem("Bytt profil", systemImage: "person.2") { model.showProfilePicker = true }
        }
        MacMenuItem("Innstillinger", systemImage: "gearshape") { router.go(.settings(.oversikt)) }
        if model.isAdmin {
            MacMenuItem("Administrer server", systemImage: "shield") { router.go(.settings(.server)) }
        }
        MacMenuItem("Koble til en enhet", systemImage: "link") { model.linkRequest = LinkRequest(code: nil) }
        MacMenuDivider()
        MacMenuItem("Logg ut", systemImage: "rectangle.portrait.and.arrow.right", danger: true) { Task { await model.logout() } }
    }

    private func markSeen() {
        UserDefaults.standard.set(ISO8601DateFormatter().string(from: Date()), forKey: Self.seenKey)
        newCount = 0
    }

    /// Titler lagt til siden kontomenyen sist ble åpnet (merket på avataren, som på web).
    private func countNew() async {
        guard let since = UserDefaults.standard.string(forKey: Self.seenKey) else {
            markSeen()
            return
        }
        var query = MacItemQuery()
        query.types = ["movie", "show"]
        query.sort = "added"
        query.order = "desc"
        query.limit = 100
        if let page = try? await model.api.macItems(query) {
            newCount = page.items.filter { ($0.addedAt ?? "") > since }.count
        }
    }
}

#endif
