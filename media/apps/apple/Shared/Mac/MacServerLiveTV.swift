#if os(macOS)
import SwiftUI

// Innstillinger › Server › Direkte-TV på Mac, som web/src/pages/settings/LiveTvSettingsPage.tsx (docs/DIREKTE-TV.md):
// status, kanallista (søk, filter, grupper per kilde, nummer, test, utgang, av/på), «Utganger: Skjold-noder og VPN»,
// egne M3U/XMLTV-kilder, Free-TV-listene og Pluto per land, «Ikke tilgjengelig gratis», opptak (DVR) og «Avansert».
// Resten ligger i MacServerLiveTVRelays.swift, MacServerLiveTVDialogs.swift og MacServerLiveTVRecordings.swift.

/// Kjører en endring som gir en ny oversikt (`apply` på web): navnet på jobben (for «opptatt»), meldingen ved suksess
/// og kallet.
typealias MSCApply = (_ what: String, _ ok: String?, _ work: @escaping () async throws -> MSCLiveOverview) async -> Void

struct MSCLiveTVPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(MacShellData.self) private var shell
    @State private var data: MSCLiveOverview?
    @State private var error: String?
    @State private var busy: String?
    @State private var picker = false
    @State private var own = false
    @State private var showAdvanced = false
    @State private var removeSource: MSCLiveSource?

    init() {}

    var body: some View {
        MacSettingsPageLayout(page: .direkteTV) {
            Button { picker = true } label: { MSCIconLabel("Legg til kanaler", systemImage: "plus") }
                .buttonStyle(.webPrimary)
                .disabled(data?.usesJellyfin != true)
            HStack(spacing: 10) {
                Text("Vis avanserte innstillinger").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                WebSwitch(isOn: $showAdvanced, label: "Vis avanserte innstillinger")
            }
            .padding(.leading, 8)
        } content: {
            if let data {
                content(data)
            } else if let error {
                WebErrorState(message: error) { Task { await load() } }
            } else {
                WebLoader()
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(15))
            }
        }
        .sheet(isPresented: $picker) {
            MSCPresetPickerSheet { overview in
                data = overview
                picker = false
                Task { await shell.load(model) }
            }
        }
        .sheet(isPresented: $own) {
            MSCOwnSourceSheet { overview in
                data = overview
                own = false
                Task { await shell.load(model) }
            }
        }
        .confirmationDialog(removeSource.map { "Fjerne «\($0.name)» og kanalene fra den?" } ?? "",
                            isPresented: Binding(get: { removeSource != nil }, set: { if !$0 { removeSource = nil } }),
                            titleVisibility: .visible, presenting: removeSource) { s in
            Button("Fjern", role: .destructive) {
                Task { await apply("del-\(s.id)", "Kilden er fjernet") { try await model.api.mscLiveDeleteSource(s.id) } }
            }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private func load() async {
        do {
            data = try await model.api.mscLiveOverview()
            error = nil
        } catch {
            if data == nil { self.error = error.localizedDescription }
        }
    }

    private func apply(_ what: String, _ ok: String?, _ work: @escaping () async throws -> MSCLiveOverview) async {
        busy = what
        defer { busy = nil }
        do {
            data = try await work()
            await shell.load(model)
            if let ok { router.show(ok, tone: .success) }
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    private func refreshGuide() async {
        busy = "refresh"
        defer { busy = nil }
        do {
            let (errors, overview) = try await model.api.mscLiveRefresh()
            data = overview
            if let first = errors.first {
                router.show("Oppdatert med feil: \(first)", tone: .error)
            } else {
                router.show("Jellyfin henter kanaler og programoversikt på nytt", tone: .success)
            }
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    @ViewBuilder
    private func content(_ data: MSCLiveOverview) -> some View {
        let jellyfin = data.usesJellyfin
        let applyFn: MSCApply = { what, ok, work in await apply(what, ok, work) }
        if !jellyfin {
            MSCNote(tone: .amber) {
                Text("Direkte-TV krever Jellyfin som medie-motor.")
            } action: {
                Button("Medie-motor") { router.go(.settings(.metadata)) }.buttonStyle(.webSmall)
            }
            .padding(.horizontal, 4)
        }

        MSCLiveStatusSection(data: data, busy: busy) {
            Task { await refreshGuide() }
        } onLogos: {
            Task { await apply("logos", "Kanallogoene er hentet på nytt") { try await model.api.mscLiveRefreshLogos() } }
        }

        MSCLiveChannelsSection(data: data, busy: busy, apply: applyFn) { picker = true } onRefresh: {
            Task { await apply("refresh", "Jellyfin leser kanalene på nytt – test igjen om et minutt") { try await model.api.mscLiveRefresh().1 } }
        }

        MSCLiveRelaysSection(data: data, apply: applyFn)

        sourcesSection(data, jellyfin: jellyfin)

        MSCLiveFreeTvSections(disabled: !jellyfin, sourcesKey: data.customSources.map(\.id).joined(separator: ","), apply: applyFn)

        MSCLiveNotAvailableSection()

        MSCLiveRecordingsSection()

        MSCLiveAdvancedSection(data: data, showAdvanced: showAdvanced, apply: applyFn)
    }

    private func sourcesSection(_ data: MSCLiveOverview, jellyfin: Bool) -> some View {
        let custom = data.customSources
        return MSCSection(title: "Egne kilder",
                          description: "En M3U-spilleliste og eventuelt en XMLTV-programoversikt du har lov til å bruke (f.eks. fra din egen TV-boks eller IPTV-leverandør).") {
            Button { own = true } label: { MSCIconLabel("Egen kilde", systemImage: "plus") }
                .buttonStyle(.webSmall)
                .disabled(!jellyfin)
        } content: {
            if custom.isEmpty {
                MacSettingsEmpty(title: "Ingen egne kilder")
            } else {
                ForEach(custom) { s in
                    MSCRow {
                        Text(s.name)
                        MacAPill(text: "\(s.enabledCount ?? 0) av \(s.channelCount ?? 0) kanaler på")
                    } help: {
                        if let err = s.lastError {
                            MSCError(err)
                        } else {
                            Text((s.m3uUrl ?? "") + (s.xmltvUrl.map { " · XMLTV: \($0)" } ?? ""))
                                .font(.webMono(WebUI.fsCaption, medium: false))
                        }
                    } control: {
                        WebSwitch(isOn: Binding(get: { s.isOn }, set: { on in
                            Task { await apply("src-\(s.id)", nil) { try await model.api.mscLivePatchSource(s.id, ["enabled": .bool(on)]) } }
                        }), label: "\(s.name) på")
                        Button {
                            Task { await apply("reload-\(s.id)", "Spillelisten er lest inn på nytt") { try await model.api.mscLiveReloadSource(s.id) } }
                        } label: { MSCIconLabel("Les inn", systemImage: "arrow.clockwise") }
                            .buttonStyle(.webSmall)
                            .disabled(busy == "reload-\(s.id)")
                        Button { removeSource = s } label: { MSCIconLabel("Fjern", systemImage: "trash") }
                            .buttonStyle(.webSmallDanger)
                    }
                }
            }
        }
    }
}

// MARK: - Status

private struct MSCLiveStatusSection: View {
    let data: MSCLiveOverview
    let busy: String?
    let onRefresh: () -> Void
    let onLogos: () -> Void

    var body: some View {
        let st = data.status
        let channels = st?.channels ?? 0
        let inJellyfin = st?.jellyfinChannels
        let g = st?.guide
        MacSettingsGroup(title: "Status") {
            MacSettingsRow(title: "Kanaler", detail: channelsHelp(channels, inJellyfin)) {
                MSCState(tone: channels > 0 && inJellyfin == channels ? .green : channels > 0 ? .amber : .none, text: "\(channels) på")
            }
            MSCRow {
                Text("Programoversikt")
            } help: {
                if let errors = g?.errors, !errors.isEmpty {
                    MSCError(errors.joined(separator: " · "))
                } else if let updated = g?.updatedAt {
                    Text("\(MSCFormat.number(Double(g?.programmes ?? 0))) programmer · \(g?.withGuide ?? 0) kanaler med tablå fra kringkasteren · oppdatert \(MSCFormat.ago(updated))")
                } else {
                    Text("Ikke hentet ennå.")
                }
            } control: {
                Button(action: onRefresh) {
                    MSCIconLabel(busy == "refresh" ? "Oppdaterer …" : "Oppdater tablå nå", systemImage: "arrow.clockwise")
                }
                .buttonStyle(.web)
                .disabled(busy == "refresh" || data.engine?.ready != true)
            }
            if let logos = st?.logos, (logos.channels ?? 0) > 0 {
                let missing = logos.missing ?? []
                MacSettingsRow(title: "Kanallogoer",
                               detail: missing.isEmpty
                                   ? "Alle kanalene har logo. Logoene hentes fra kildens spilleliste, Pluto TV og iptv-orgs åpne database, og Jellyfin får de samme."
                                   : "Uten logo (vises med navn): \(missing.prefix(6).map(\.name).joined(separator: ", "))\(missing.count > 6 ? " …" : ""). Logoene hentes fra kildens spilleliste, Pluto TV og iptv-orgs åpne database.") {
                    MSCState(tone: logos.withLogo == logos.channels ? .green : .amber, text: "\(logos.withLogo ?? 0) av \(logos.channels ?? 0)")
                    Button(action: onLogos) { MSCIconLabel(busy == "logos" ? "Henter …" : "Hent på nytt", systemImage: "arrow.clockwise") }
                        .buttonStyle(.webSmall)
                        .disabled(busy == "logos")
                }
            }
            if let task = st?.guideTask {
                MSCRow {
                    Text("Jellyfin: «Refresh Guide»")
                } help: {
                    if let err = task.lastError {
                        MSCError(err)
                    } else if let at = task.lastRunAt {
                        Text("Sist kjørt \(MSCFormat.ago(at)) (\(task.lastStatus ?? "–"))")
                    } else {
                        Text("Ikke kjørt ennå")
                    }
                } control: {
                    if task.state == "running" {
                        MSCState(tone: .amber, text: "Kjører" + (task.progress.map { " \(Int($0.rounded())) %" } ?? ""))
                    } else {
                        MSCState(tone: .green, text: "Klar")
                    }
                }
            }
        }
    }

    private func channelsHelp(_ channels: Int, _ inJellyfin: Int?) -> String {
        guard let inJellyfin else { return "Jellyfin er ikke klar." }
        if inJellyfin < channels {
            return "\(inJellyfin) av \(channels) er hentet inn i Jellyfin – trykk «Oppdater tablå nå» om det ikke retter seg."
        }
        return "Alle påslåtte kanaler er i Jellyfin."
    }
}

// MARK: - Kanaler

/// Kilden en kanal hører til i lista: kanalgruppen for de ferdige kanalene (f.eks. «Norge – NRK»), ellers kilden.
private func mscSourceOf(_ c: MSCLiveChannel) -> String {
    c.presetId != nil ? (c.group ?? "Skjold-kanaler") : (c.sourceName ?? "Egen kilde")
}

/// Søket: alle ordene må finnes i navnet, nummeret, kilden, gruppen, landet, noden eller «pluto».
private func mscChannelMatches(_ c: MSCLiveChannel, _ words: [String]) -> Bool {
    if words.isEmpty { return true }
    let hay = mscFold([c.name, c.number.map(String.init) ?? "", mscSourceOf(c), c.group ?? "", c.sourceName ?? "",
                       c.geoLabel ?? "", c.pluto == true ? "pluto" : "", c.via?.name ?? ""].joined(separator: " "))
    return words.allSatisfy { hay.contains($0) }
}

enum MSCTestState {
    case running
    case done(MSCChannelTest)

    var result: MSCChannelTest? {
        if case .done(let t) = self { return t }
        return nil
    }
}

struct MSCTestDetailsTarget: Identifiable {
    let id = UUID()
    let name: String
    let test: MSCChannelTest
}

private struct MSCLiveChannelsSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let data: MSCLiveOverview
    let busy: String?
    let apply: MSCApply
    let onAdd: () -> Void
    let onRefresh: () -> Void
    @State private var tests: [String: MSCTestState] = [:]
    @State private var details: MSCTestDetailsTarget?
    @State private var query = ""
    @State private var filter = "all"
    /// Sammenfoldet per kilde (husket på Macen); ukjent = standard (store kilder er sammenfoldet).
    @State private var folded: [String: Bool] = (UserDefaults.standard.dictionary(forKey: MSCLiveChannelsSection.foldKey) as? [String: Bool]) ?? [:]

    private static let foldKey = "skjold.livetv.folded"
    /// Kilder med flere kanaler enn dette er sammenfoldet til du åpner dem (Pluto-listene har 150–200).
    private static let foldOver = 20

    private struct ChannelGroup: Identifiable {
        let id: String
        var all = 0
        var on = 0
        var rows: [MSCLiveChannel] = []
    }

    var body: some View {
        let list = data.channels ?? []
        let words = mscFold(query).split(whereSeparator: \.isWhitespace).map(String.init)
        let shown = list.filter { (filter == "all" || $0.isOn == (filter == "on")) && mscChannelMatches($0, words) }
        let groups = Self.group(list, shown)
        let searching = !words.isEmpty || filter != "all"
        let on = list.filter(\.isOn).count
        MSCSection(title: "Kanaler", description: "Nummeret bestemmer rekkefølgen i TV-guiden og kanal opp/ned i spilleren.", plain: true) {
            if list.count > 1 {
                Button("Nummerer på nytt") { renumber(list) }
                    .buttonStyle(.webSmall)
                    .disabled(busy == "order")
            }
        } content: {
            VStack(spacing: 0) {
                if list.isEmpty {
                    VStack(spacing: 10) {
                        MacSettingsEmpty(title: "Ingen kanaler")
                        Button(action: onAdd) { MSCIconLabel("Legg til kanaler", systemImage: "plus") }
                            .buttonStyle(.webSmallPrimary)
                            .padding(.bottom, 24)
                    }
                } else {
                    tools(shown: shown.count, all: list.count, on: on)
                    if groups.isEmpty {
                        HStack(spacing: 6) {
                            Text("Ingen kanaler passer til søket.").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                            MSCLinkButton("Vis alle") {
                                query = ""
                                filter = "all"
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 18)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    ForEach(Array(groups.enumerated()), id: \.element.id) { index, g in
                        let closed = !searching && (folded[g.id] ?? (groups.count > 1 && g.all > Self.foldOver))
                        if index > 0 { Rectangle().fill(Color.white.opacity(0.07)).frame(height: 1) }
                        groupHead(g, closed: closed, searching: searching)
                        if !closed {
                            LazyVStack(spacing: 0) {
                                ForEach(g.rows) { c in
                                    Rectangle().fill(Color.white.opacity(0.04)).frame(height: 1)
                                    channelRow(c)
                                }
                            }
                        }
                    }
                }
            }
            .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous))
        }
        .sheet(item: $details) { d in
            MSCTestDetailsSheet(name: d.name, test: d.test, refreshing: busy == "refresh", onRefresh: onRefresh)
        }
    }

    /// Gruppene i lista sin rekkefølge, med tellerne for hele lista og radene som passer til søket.
    private static func group(_ list: [MSCLiveChannel], _ shown: [MSCLiveChannel]) -> [ChannelGroup] {
        var order: [String] = []
        var map: [String: ChannelGroup] = [:]
        for c in list {
            let k = mscSourceOf(c)
            if map[k] == nil {
                order.append(k)
                map[k] = ChannelGroup(id: k)
            }
            map[k]!.all += 1
            if c.isOn { map[k]!.on += 1 }
        }
        for c in shown { map[mscSourceOf(c)]?.rows.append(c) }
        return order.compactMap { map[$0] }.filter { !$0.rows.isEmpty }
    }

    private func tools(shown: Int, all: Int, on: Int) -> some View {
        HStack(spacing: 12) {
            MSCSearchField(text: $query, prompt: "Søk etter kanal, kilde eller land")
                .frame(minWidth: 260, maxWidth: .infinity)
            WebSeg(value: $filter, options: [("all", "Alle"), ("on", "På"), ("off", "Av")])
            Text(shown == all ? "\(all) kanaler · \(on) på" : "\(shown) av \(all) kanaler")
                .font(.webMono(WebUI.fsCaption, medium: false))
                .foregroundStyle(WebUI.text3)
                .lineLimit(1)
                .fixedSize()
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.white.opacity(0.05)).frame(height: 1) }
    }

    private func groupHead(_ g: ChannelGroup, closed: Bool, searching: Bool) -> some View {
        Button {
            var next = folded
            next[g.id] = !closed
            folded = next
            UserDefaults.standard.set(next, forKey: Self.foldKey)
        } label: {
            HStack(spacing: 8) {
                Image(systemName: "chevron.down")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(WebUI.text3)
                    .rotationEffect(.degrees(closed ? -90 : 0))
                Text(g.id).font(.web(WebUI.fsSmall, .semibold)).foregroundStyle(WebUI.text).lineLimit(1)
                Spacer(minLength: 8)
                Text(searching ? "\(g.rows.count) treff" : "\(g.on) av \(g.all) på")
                    .font(.webMono(WebUI.fsCaption, medium: false))
                    .foregroundStyle(WebUI.text3)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.025))
            .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .disabled(searching)
        .animation(.easeOut(duration: 0.15), value: closed)
        .accessibilityValue(closed ? "Lukket" : "Åpen")
    }

    private func channelRow(_ c: MSCLiveChannel) -> some View {
        let t = tests[c.id]
        let result: MSCChannelTest? = t?.result
        let running: Bool = { if case .some(.running) = t { return true } else { return false } }()
        let relays = data.relays ?? []
        let errorText: String? = (result.map { $0.ok ? nil : $0.error } ?? nil) ?? (result == nil ? c.streamError : nil)
        return HStack(spacing: 10) {
            MSCChannelNumberBox(channel: c) { n in
                await apply("num-\(c.id)", nil) { try await model.api.mscLivePatchChannel(c.id, ["number": .int(n)]) }
            }
            .frame(width: 50, alignment: .leading)
            MSCChannelChip(name: c.name, color: c.color, logoUrl: c.logoUrl, logoBackground: c.logoBackground, size: 20)
                .frame(width: 32)
                .opacity(c.isOn ? 1 : 0.55)
            VStack(alignment: .leading, spacing: 2) {
                MacSettingsFlow(spacing: 4) {
                    Text(c.name)
                        .font(.web(WebUI.fsSmall, .semibold))
                        .lineLimit(1)
                        .opacity(c.isOn ? 1 : 0.55)
                        .help(c.name)
                        .padding(.trailing, 4)
                    if let geo = c.geoLabel { MacAPill(text: geo, tone: .amber) }
                    if c.kids == true { MacAPill(text: "barn", tone: .blue) }
                    if c.pluto == true { MacAPill(text: "reklame", tone: .gold) }
                    if let via = c.via?.name { MacAPill(text: "via \(via)", tone: .blue) }
                    if c.hasGuide == false { MacAPill(text: "uten tablå") }
                    if c.streamError != nil && result == nil {
                        MacAPill(text: "feil", tone: .red).help(c.streamError ?? "")
                    }
                    if let r = result {
                        MacAPill(text: r.ok ? (r.diagnosis?.hasVideo == true ? "bilde og lyd" : "svarer")
                                     : (r.diagnosis?.hasVideo == false ? "mangler bilde" : "feil"),
                                 tone: r.ok ? .green : .red)
                            .help(r.ok ? "" : r.error ?? "")
                        if r.diagnosis != nil {
                            MSCLinkButton("Detaljer") { details = MSCTestDetailsTarget(name: c.name, test: r) }
                        }
                    }
                }
                if let errorText {
                    Text(errorText)
                        .font(.web(WebUI.fsCaption))
                        .foregroundStyle(WebUI.danger)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .help(errorText)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 4) {
                Button(running ? "Tester …" : "Test") { test(c) }
                    .buttonStyle(.webSmallGhost)
                    .disabled(running)
                    .help("Hent strømmen fra serveren og vis variantene, kodekene og om den har bilde")
                if !relays.isEmpty {
                    MSCChannelRoute(channel: c, relays: relays, apply: apply)
                }
                if c.presetId != nil {
                    WebIconButton(systemImage: "trash", label: "Fjern \(c.name)", size: 30, iconSize: 12) {
                        Task { await apply("del-\(c.id)", nil) { try await model.api.mscLiveDeleteChannel(c.id) } }
                    }
                }
                WebSwitch(isOn: Binding(get: { c.isOn }, set: { on in
                    Task { await apply("en-\(c.id)", nil) { try await model.api.mscLivePatchChannel(c.id, ["enabled": .bool(on)]) } }
                }), label: "\(c.name) på")
                .scaleEffect(0.82)
                .frame(width: 38, height: 22)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 3)
        .frame(minHeight: 40)
    }

    private func renumber(_ list: [MSCLiveChannel]) {
        let ids = list.sorted { ($0.number ?? Int.max) < ($1.number ?? Int.max) }.map(\.id)
        Task { await apply("order", "Kanalene er nummerert 1, 2, 3 …") { try await model.api.mscLiveOrder(ids) } }
    }

    private func test(_ c: MSCLiveChannel) {
        tests[c.id] = .running
        Task {
            do {
                tests[c.id] = .done(try await model.api.mscLiveTestChannel(c.id))
            } catch {
                router.show(error.localizedDescription, tone: .error)
                tests[c.id] = .done(MSCChannelTest(ok: false, error: error.localizedDescription))
            }
        }
    }
}

/// Søkefeltet over kanallista (`.ltv-search`): kapsel med forstørrelsesglass og ✕ for å tømme.
struct MSCSearchField: View {
    @Binding var text: String
    let prompt: String
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").font(.system(size: 13)).foregroundStyle(WebUI.text3)
            TextField("Søk i kanalene", text: $text, prompt: Text(prompt).foregroundStyle(WebUI.text3))
                .textFieldStyle(.plain)
                .labelsHidden()
                .font(.web(WebUI.fsSmall))
                .focused($focused)
                .onExitCommand { text = "" }
            if !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(WebUI.text2)
                        .frame(width: 24, height: 24)
                        .background(Circle().fill(WebUI.fillHover))
                }
                .skjoldPlainButton()
                .help("Tøm søket")
                .accessibilityLabel("Tøm søket")
            }
        }
        .padding(.leading, 11)
        .padding(.trailing, 5)
        .frame(height: 34)
        .background(Capsule().fill(WebUI.fill))
        .overlay(Capsule().strokeBorder(focused ? WebUI.accentBase : WebUI.lineStrong, lineWidth: 1))
        .background(Capsule().stroke(focused ? WebUI.accentBase.opacity(0.22) : .clear, lineWidth: 3).padding(-2))
    }
}

/// Kanalnummeret (`.ltv-chrow__num`): bare sifre, lagres når feltet mister fokus eller ved Enter.
private struct MSCChannelNumberBox: View {
    let channel: MSCLiveChannel
    let onSave: (Int) async -> Void
    @State private var text = ""
    @FocusState private var focused: Bool

    var body: some View {
        TextField("Kanalnummer for \(channel.name)", text: Binding(get: { text }, set: { text = String($0.filter(\.isNumber).prefix(4)) }))
            .textFieldStyle(.plain)
            .labelsHidden()
            .font(.webMono(WebUI.fsCaption))
            .padding(.horizontal, 6)
            .frame(width: 46, height: 26)
            .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(WebUI.fill))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous)
                .strokeBorder(focused ? WebUI.accentBase : WebUI.lineStrong, lineWidth: 1))
            .focused($focused)
            .onSubmit { focused = false }
            .onAppear { text = channel.number.map(String.init) ?? "" }
            .onChange(of: channel.number) { _, n in text = n.map(String.init) ?? "" }
            .onChange(of: focused) { _, f in if !f { commit() } }
            .accessibilityLabel("Kanalnummer for \(channel.name)")
    }

    private func commit() {
        guard let n = Int(text), n != channel.number else {
            text = channel.number.map(String.init) ?? ""
            return
        }
        Task { await onSave(n) }
    }
}

// MARK: - Free-TV og Pluto

/// Gratis kanaler fra Free-TV-listen (github.com/Free-TV/IPTV): ett land om gangen, med TV-guide der den finnes,
/// og alle Pluto TV-kanalene i et land.
private struct MSCLiveFreeTvSections: View {
    @Environment(AppModel.self) private var model
    let disabled: Bool
    let sourcesKey: String
    let apply: MSCApply
    @State private var all: [MSCFreeTvCountry]?
    @State private var busy: String?

    var body: some View {
        Group {
            if let all, !all.isEmpty {
                let pluto = all.filter { $0.pluto == true }
                let list = all.filter { $0.pluto != true }
                if !pluto.isEmpty {
                    MacSettingsGroup(title: "Alle Pluto TV-kanalene i et land",
                                     description: "Plutos egne kanaler fra iptv-org-listen, gratis med reklame. Skjold spiller dem med sin egen Pluto-økt og henter programoversikten fra Pluto. Kanal-id-ene er ulike fra land til land: velg landet serveren står i, eller landet til noden kilden går via.") {
                        buttons(pluto) { "Pluto TV – \($0.name): kanalene er lagt til under «Egne kilder» (slå på dem du vil ha)" }
                    }
                }
                MacSettingsGroup(title: "Gratis kanaler fra hele verden",
                                 description: "Ferdige lister fra Free-TV-prosjektet på GitHub. Listene har bare kanaler som sendes gratis i hjemlandet – ingen betalingskanaler. Mange er sperret utenfor landet sitt, og noen kan slutte å virke uten varsel.") {
                    buttons(list) { "\($0.name): kanalene er lagt til under «Egne kilder»" }
                }
            }
        }
        .task(id: sourcesKey) {
            all = (try? await model.api.mscLiveFreeTv()) ?? []
        }
    }

    private func buttons(_ countries: [MSCFreeTvCountry], ok: @escaping (MSCFreeTvCountry) -> String) -> some View {
        MacSettingsFlow(spacing: 8) {
            ForEach(countries) { c in
                Button {
                    busy = c.id
                    Task {
                        await apply("freetv-\(c.id)", ok(c)) { try await model.api.mscLiveAddFreeTv(c.id) }
                        busy = nil
                        all = (try? await model.api.mscLiveFreeTv()) ?? all
                    }
                } label: {
                    MSCIconLabel((busy == c.id ? "Legger til …" : c.name) + (c.guide == true ? "" : " (uten guide)"),
                                 systemImage: c.added == true ? "checkmark" : "plus")
                }
                .buttonStyle(WebButtonStyle(kind: c.added == true ? .standard : .primary, height: 32))
                .disabled(disabled || c.added == true || busy != nil)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Ikke tilgjengelig gratis

private struct MSCLiveNotAvailableSection: View {
    @Environment(AppModel.self) private var model
    @State private var list: [MSCPresetList.NotAvailable]?

    var body: some View {
        Group {
            if let list, !list.isEmpty {
                MacSettingsGroup(title: "Ikke tilgjengelig gratis", description: "Kanaler som ikke kan tilbys lovlig gratis her, og hva du kan bruke i stedet.") {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(list.enumerated()), id: \.offset) { index, n in
                            if index > 0 { Rectangle().fill(Color.white.opacity(0.05)).frame(height: 1) }
                            line(n)
                                .padding(.vertical, 8)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 4)
                    .padding(.bottom, 12)
                }
            }
        }
        .task { list = (try? await model.api.mscLivePresets())?.notAvailable ?? [] }
    }

    private func line(_ n: MSCPresetList.NotAvailable) -> some View {
        var name = AttributedString(n.name)
        name.font = .web(WebUI.fsSmall, .semibold)
        name.foregroundColor = WebUI.text
        var reason = AttributedString(" – \(n.reason ?? "") ")
        reason.foregroundColor = WebUI.text2
        var alt = AttributedString("I stedet: \(n.alternative ?? "–")")
        alt.foregroundColor = WebUI.text3
        return Text(name + reason + alt)
            .font(.web(WebUI.fsSmall))
            .lineSpacing(3)
            .fixedSize(horizontal: false, vertical: true)
            .textSelection(.enabled)
    }
}

// MARK: - Avansert

private struct MSCLiveAdvancedSection: View {
    @Environment(AppModel.self) private var model
    let data: MSCLiveOverview
    let showAdvanced: Bool
    let apply: MSCApply
    @State private var url: String?
    @State private var svt = ""

    var body: some View {
        let saved = data.settings?.internalUrl ?? ""
        let def = data.settings?.internalUrlDefault ?? ""
        let current = url ?? saved
        MacSettingsGroup(title: "Avansert") {
            if showAdvanced {
                MacSettingsRow(title: "Adressen Jellyfin bruker for å nå Skjold",
                               detail: "Tom = \(def) (riktig for den innebygde Jellyfin). Med ekstern Jellyfin: Skjold-adressen sett fra Jellyfin, f.eks. http://192.168.1.20:7979.") {
                    WebTextField(label: "Intern adresse", text: Binding(get: { current }, set: { url = $0 }), prompt: def, mono: true)
                    Button("Lagre") {
                        let value = current.trimmingCharacters(in: .whitespaces)
                        Task {
                            await apply("url", "Lagret") { try await model.api.mscLiveSettings(["internalUrl": .string(value)]) }
                            url = nil
                        }
                    }
                    .buttonStyle(.webSmall)
                    .disabled(current == saved)
                }
                MSCRow {
                    Text("SVT-nøkkel (Tablåtjänsten)")
                } help: {
                    Text(svtHelp)
                } control: {
                    WebTextField(label: "SVT-nøkkel", text: $svt,
                                 prompt: data.settings?.svtApiKeySet == true && svt.isEmpty ? "•••••••• lagret" : nil,
                                 secure: true, mono: true)
                    Button("Lagre") {
                        let value = svt.trimmingCharacters(in: .whitespaces)
                        Task {
                            await apply("svt", "Nøkkelen er lagret") { try await model.api.mscLiveSettings(["svtApiKey": .string(value)]) }
                            svt = ""
                        }
                    }
                    .buttonStyle(.webSmall)
                    .disabled(svt.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            MacSettingsRow(title: "Lovlige kilder",
                           detail: "Skjold leverer bare kanaler som rettighetshaverne selv tilbyr gratis. Se docs/DIREKTE-TV.md for kilder og vilkår.")
        }
    }

    /// Hjelpeteksten med lenken til SVTs dokumentasjon.
    private var svtHelp: AttributedString {
        var a = AttributedString("Valgfri. Uten nøkkel henter Skjold SVT-tablået fra en åpen XMLTV-kilde. Med SVTs egen tablå får du rikere beskrivelser. Gratis nøkkel fra SVT – se ")
        var link = AttributedString("api.svt.se/tablatjansten/docs")
        link.link = URL(string: "https://api.svt.se/tablatjansten/docs")
        link.foregroundColor = WebUI.accent
        a += link
        a += AttributedString(".")
        return a
    }
}
#endif
