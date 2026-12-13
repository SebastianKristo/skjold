#if os(macOS)
import SwiftUI
import Charts

// Status › Statistikk på Mac, som web/src/pages/settings/StatsPage.tsx og statsCharts.tsx: hva folk har sett, hvor lenge
// og hva de ser akkurat nå. Tallene kommer fra GET /api/admin/stats (summert på serveren), «Ser nå» fra
// /api/admin/sessions (hvert 5. sekund). Søylene for sett tid er Swift Charts; varmekartet, topplistene og
// fordelingen er enkle egne stolper, som på web.

// MARK: - API

/// `GET /api/admin/stats` – alle tider i sekunder.
struct MSDStats: Decodable, Sendable {
    struct Range: Decodable, Sendable {
        var fromDay: String?
        var toDay: String?
        var days: Int?
        var bucket: String?
        var timeZone: String?
    }
    struct Totals: Decodable, Sendable {
        var watchSec: Double?
        var plays: Int?
        var completed: Int?
        var remotePlays: Int?
        var users: Int?
        var titles: Int?
        var movies: Int?
        var episodes: Int?
        var avgPerDaySec: Double?
    }
    struct Bucket: Decodable, Identifiable, Sendable {
        var start: String
        var watchSec: Double?
        var plays: Int?
        var users: [String: Double]?
        var id: String { start }
    }
    struct Device: Decodable, Sendable {
        var device: String
        var plays: Int?
        var watchSec: Double?
        var users: Int?
    }
    struct Last: Decodable, Sendable {
        var itemId: String?
        var title: String?
        var at: String?
    }
    struct TopShow: Decodable, Sendable {
        var title: String
        var showId: String?
        var watchSec: Double?
    }
    struct User: Decodable, Identifiable, Sendable {
        var id: String
        var username: String?
        var displayName: String?
        var avatarUrl: String?
        var avatar: ProfileAvatar?
        var deleted: Bool?
        var watchSec: Double?
        var plays: Int?
        var lastAt: String?
        var last: Last?
        var topShow: TopShow?
        var devices: [Device]?

        var name: String { (displayName?.isEmpty == false ? displayName : nil) ?? username ?? "Bruker" }
    }
    struct Movie: Decodable, Sendable {
        var itemId: String
        var title: String?
        var watchSec: Double?
        var plays: Int?
        var users: Int?
    }
    struct Show: Decodable, Sendable {
        var showId: String?
        var title: String
        var watchSec: Double?
        var plays: Int?
        var users: Int?
        var episodes: Int?
    }
    struct Method: Decodable, Sendable {
        var plays: Int?
        var watchSec: Double?
    }
    struct Methods: Decodable, Sendable {
        var direct: Method?
        var remux: Method?
        var transcode: Method?
    }
    struct Recent: Decodable, Identifiable, Sendable {
        var id: String
        var userId: String?
        var username: String?
        var itemId: String?
        var title: String?
        var watchSec: Double?
        var duration: Double?
        var status: String?
        var method: String?
        var device: String?
        var startedAt: String?
        var endedAt: String?
    }

    var range: Range?
    var userId: String?
    var totals: Totals?
    var series: [Bucket]?
    var users: [User]?
    var topMovies: [Movie]?
    var topShows: [Show]?
    var heatmap: [[Double]]?
    var heatPlays: [[Double]]?
    var devices: [Device]?
    var methods: Methods?
    var recent: [Recent]?
    var allUsers: [User]?
}

extension APIClient {
    func msdStats(from: String?, userId: String?) async throws -> MSDStats {
        var q: [URLQueryItem] = []
        if let from { q.append(URLQueryItem(name: "from", value: from)) }
        if let userId, !userId.isEmpty { q.append(URLQueryItem(name: "userId", value: userId)) }
        return try await get("/api/admin/stats", query: q)
    }
}

// MARK: - Hjelpere (statsCharts.tsx)

enum MSDStatsFmt {
    /// Kategorifarger i fast rekkefølge (bruker 1–6 etter total sett tid). Resten samles i «Andre».
    static let series: [Color] = ([0xC9922F, 0x338CED, 0xE76624, 0x00A888, 0x9887EF, 0xE24D8B] as [UInt32]).map { Color(macHex: $0) }
    static let other = Color(macHex: 0x6F6F75)
    static let methodColor: [String: Color] = ["direct": Color(macHex: 0x2FB36A), "remux": Color(macHex: 0x5B8FF0),
                                               "transcode": Color(macHex: 0xC9922F)]
    static let weekdays = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"]
    static let weekdaysShort = ["man", "tir", "ons", "tor", "fre", "lør", "søn"]

    /// 18 040 s → «5 t 1 min»; 2700 → «45 min»; 0 → «0 min».
    static func watch(_ sec: Double?) -> String {
        let s = max(0, Int((sec ?? 0).rounded()))
        let h = s / 3600
        let m = (s % 3600) / 60
        if h > 0 { return m > 0 ? "\(MSDFmt.int(h)) t \(m) min" : "\(MSDFmt.int(h)) t" }
        if m > 0 { return "\(m) min" }
        return s > 0 ? "\(s) s" : "0 min"
    }

    /// Som `watch`, men med tallene store og enhetene små (stat-flisene).
    static func watchValue(_ sec: Double?) -> Text {
        let parts = watch(sec).split(separator: " ").map(String.init)
        var out = Text("")
        var i = 0
        while i < parts.count {
            out = out + Text(i > 0 ? " \(parts[i])" : parts[i]).font(.webMono(WebUI.fsTitle))
            if i + 1 < parts.count {
                out = out + Text(parts[i + 1]).font(.web(WebUI.fsSmall)).foregroundColor(WebUI.text2)
            }
            i += 2
        }
        return out
    }

    private static let dayParser: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static func formatter(_ template: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = MSDFmt.locale
        f.setLocalizedDateFormatFromTemplate(template)
        return f
    }

    private static let dayMonth = formatter("dMMM")
    private static let monthYearShort = formatter("MMMyy")
    private static let monthYearLong = formatter("MMMMyyyy")
    private static let weekdayLong = formatter("EEEEdMMMM")
    private static let dayMonthYear = formatter("dMMMyyyy")

    static func day(_ s: String?) -> Date? { s.flatMap { dayParser.date(from: String($0.prefix(10))) } }

    static func ymd(_ d: Date) -> String { dayParser.string(from: d) }

    private static func isoWeek(_ d: Date) -> Int { Calendar(identifier: .iso8601).component(.weekOfYear, from: d) }

    /// Kort etikett til aksen.
    static func tick(_ start: String, _ bucket: String) -> String {
        guard let d = day(start) else { return start }
        switch bucket {
        case "month": return monthYearShort.string(from: d)
        case "week": return "uke \(isoWeek(d))"
        default: return dayMonth.string(from: d)
        }
    }

    /// Full etikett til verktøytips og tabell.
    static func label(_ start: String, _ bucket: String) -> String {
        guard let d = day(start) else { return start }
        switch bucket {
        case "month": return monthYearLong.string(from: d)
        case "week":
            let end = Calendar.current.date(byAdding: .day, value: 6, to: d) ?? d
            return "Uke \(isoWeek(d)) · \(dayMonth.string(from: d))–\(dayMonth.string(from: end))"
        default: return weekdayLong.string(from: d)
        }
    }

    static func rangeText(_ r: MSDStats.Range?) -> String {
        guard let from = day(r?.fromDay), let to = day(r?.toDay) else { return "" }
        return "\(dayMonthYear.string(from: from)) – \(dayMonthYear.string(from: to))"
    }

    /// «Serien – S1E3 Navn» → («Serien», «S1 · E3 · Navn»).
    static func splitTitle(_ title: String?) -> (main: String, sub: String?) {
        guard let title, !title.isEmpty else { return ("Ukjent tittel", nil) }
        guard let re = try? NSRegularExpression(pattern: "^(.+?) – S(\\d+)E(\\d+)(?: (.*))?$"),
              let m = re.firstMatch(in: title, range: NSRange(title.startIndex..., in: title)) else { return (title, nil) }
        func group(_ i: Int) -> String? {
            guard let r = Range(m.range(at: i), in: title) else { return nil }
            return String(title[r])
        }
        let sub = ["S\(group(2) ?? "")", "E\(group(3) ?? "")", group(4)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return (group(1) ?? title, sub)
    }
}

// MARK: - Siden

struct MSDStatsPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var period = "30d"
    @State private var userId = ""
    @State private var data: MSDStats?
    @State private var dataKey = ""
    @State private var error: String?
    @State private var live: [MSDLiveSession]?
    @State private var liveError = false
    @State private var reload = 0

    private static let periods: [(value: String, label: String)] = [
        ("7d", "7 dager"), ("30d", "30 dager"), ("90d", "90 dager"), ("year", "I år"), ("all", "Alt"),
    ]

    private var key: String { "\(period)|\(userId)" }

    var body: some View {
        MacSettingsPageLayout(page: .statistikk) {
            Button { reload += 1 } label: { Label("Oppdater", systemImage: "arrow.clockwise") }
                .buttonStyle(.web)
            Button { openHistory() } label: { Label("Historikk", systemImage: "calendar") }
                .buttonStyle(.web)
        } content: {
            filters
            if let data {
                VStack(alignment: .leading, spacing: 32) {
                    kpis(data)
                    nowPlaying(data)
                    MSDSection(title: "Sett tid",
                               description: data.range?.bucket == "day" ? "Timer per dag" : data.range?.bucket == "week" ? "Timer per uke" : "Timer per måned",
                               plain: true) {
                        MSDCard { MSDWatchChart(stats: data) }
                    }
                    MSDStatsUsers(stats: data) { id in userId = id }
                    topSection(data)
                    whenSection(data)
                    devicesSection(data)
                    recentSection(data)
                }
                .opacity(dataKey != key ? 0.5 : 1)
                .animation(.easeOut(duration: 0.15), value: dataKey == key)
                .allowsHitTesting(dataKey == key)
            } else if let error {
                WebErrorState(message: error) { reload += 1 }
            } else {
                WebLoader()
            }
        }
        .task(id: "\(key)|\(reload)") {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(60))
            }
        }
        .task {
            while !Task.isCancelled {
                do {
                    live = try await model.api.msdSessions()
                    liveError = false
                } catch is CancellationError {
                } catch {
                    if live == nil { liveError = true }
                }
                try? await Task.sleep(for: .seconds(5))
            }
        }
    }

    private func periodFrom(_ p: String) -> String? {
        let now = Date()
        let cal = Calendar.current
        switch p {
        case "all": return nil
        case "year": return "\(cal.component(.year, from: now))-01-01"
        default:
            let back = p == "7d" ? 6 : p == "30d" ? 29 : 89
            return MSDStatsFmt.ymd(cal.date(byAdding: .day, value: -back, to: now) ?? now)
        }
    }

    private func load() async {
        let k = key
        do {
            let d = try await model.api.msdStats(from: periodFrom(period), userId: userId)
            guard k == key else { return }
            data = d
            dataKey = k
            error = nil
        } catch is CancellationError {
        } catch {
            if data == nil { self.error = error.localizedDescription }
        }
    }

    private func openHistory() {
        router.openSettings(.historikk, query: userId.isEmpty ? [] : [URLQueryItem(name: "bruker", value: userId)])
    }

    private var filters: some View {
        let users = [(value: "", label: "Alle brukere")] + (data?.allUsers ?? []).map { (value: $0.id, label: $0.name) }
        return HStack(spacing: 8) {
            WebSeg(value: $period, options: Self.periods)
            WebSelect(label: "Bruker", value: $userId, options: users, minWidth: 170)
            Spacer(minLength: 0)
            if let data {
                Text(MSDStatsFmt.rangeText(data.range)).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            }
        }
    }

    // MARK: Nøkkeltall

    private func kpis(_ s: MSDStats) -> some View {
        let t = s.totals
        let days = s.range?.days ?? 0
        return HStack(spacing: 12) {
            tile("Sett tid", MSDStatsFmt.watchValue(t?.watchSec),
                 sub: days == 1 ? "i dag" : "over \(MSDFmt.plural(days, "dag", "dager"))", hero: true)
            tile("Avspillinger", Text(MSDFmt.int(t?.plays ?? 0)).font(.webMono(WebUI.fsTitle)),
                 sub: "\(MSDFmt.int(t?.completed ?? 0)) sett ferdig")
            tile("Unike titler", Text(MSDFmt.int(t?.titles ?? 0)).font(.webMono(WebUI.fsTitle)),
                 sub: "\(MSDFmt.plural(t?.movies ?? 0, "film", "filmer")) · \(MSDFmt.plural(t?.episodes ?? 0, "episode", "episoder"))")
            tile("Aktive brukere",
                 Text(MSDFmt.int(t?.users ?? 0)).font(.webMono(WebUI.fsTitle))
                    + Text(s.userId == nil ? " / \((s.allUsers ?? []).count)" : "").font(.web(WebUI.fsSmall)).foregroundColor(WebUI.text2),
                 sub: "har sett noe")
            tile("Snitt per dag", MSDStatsFmt.watchValue(t?.avgPerDaySec), sub: "sett tid")
        }
    }

    private func tile(_ label: String, _ value: Text, sub: String, hero: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label)
                .font(.webMono(WebUI.fsLabel))
                .tracking(1.3)
                .textCase(.uppercase)
                .foregroundStyle(hero ? WebUI.accent : WebUI.text3)
                .lineLimit(1)
            value.tracking(-0.5).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 10)
            Text(sub).font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text2).lineLimit(1).padding(.top, 4)
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous)
            .strokeBorder(hero ? WebUI.accentBase.opacity(0.35) : WebUI.line, lineWidth: 1))
    }

    // MARK: Ser nå

    private func nowPlaying(_ s: MSDStats) -> some View {
        let sessions = (live ?? []).filter { userId.isEmpty || $0.userId == userId }
        let people = Dictionary((s.allUsers ?? []).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        return MSDSection(title: "Ser nå") {
            HStack(spacing: 6) {
                Circle().fill(sessions.isEmpty ? WebUI.text3 : WebUI.success).frame(width: 8, height: 8)
                Text(sessions.isEmpty ? "ingen" : MSDFmt.plural(sessions.count, "strøm", "strømmer"))
                    .font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            }
        } content: {
            if liveError {
                MacSettingsEmpty(title: "Kunne ikke hente øktene")
            } else if live == nil {
                MSDSmallLoader()
            } else if sessions.isEmpty {
                MacSettingsEmpty(title: "Ingen ser noe akkurat nå")
            } else {
                ForEach(sessions) { x in nowRow(x, user: x.userId.flatMap { people[$0] }) }
            }
        }
    }

    private func nowRow(_ x: MSDLiveSession, user: MSDStats.User?) -> some View {
        let t = MSDStatsFmt.splitTitle(x.title)
        return HStack(alignment: .center, spacing: 14) {
            MacArtwork(url: x.itemId.flatMap { model.api.imageURL("/api/images/items/\($0)/poster", width: 120) }, showsTitle: false)
                .frame(width: 52, height: 74)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 8) {
                    ProfileAvatarView(name: user?.name ?? x.user ?? "?", avatarUrl: user?.avatarUrl, avatar: user?.avatar, size: 22)
                    Text(user?.name ?? x.user ?? "–").font(.web(WebUI.fsSmall, .semibold))
                    Text("· \(x.device ?? "–")").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                }
                .lineLimit(1)
                (Text(t.main) + Text(t.sub.map { " · \($0)" } ?? "").foregroundColor(WebUI.text2))
                    .font(.web(WebUI.fsBody, .medium))
                    .lineLimit(1)
                    .padding(.top, 6)
                MSDProgressBar(fraction: x.progress ?? 0).padding(.top, 10)
                HStack(spacing: 6) {
                    Text("\(MSDFmt.clock(x.position)) / \(MSDFmt.clock(x.duration))").font(.webMono(WebUI.fsCaption)).foregroundStyle(WebUI.text2)
                    MacAPill(text: x.method == "transcode" ? "Transkoderer" : MSDMethod.label(x.method), tone: MSDMethod.tone(x.method))
                    if let q = x.quality, q != "original" { MacAPill(text: q, mono: true) }
                    if x.remote == true { MacAPill(text: "Utenfra", tone: .blue) }
                    if x.paused == true { MacAPill(text: "Pause") }
                }
                .padding(.top, 6)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
    }

    // MARK: Mest sett

    private func posterURL(_ id: String?) -> URL? {
        id.flatMap { model.api.imageURL("/api/images/items/\($0)/poster", width: 80) }
    }

    private func topSection(_ s: MSDStats) -> some View {
        let movies = (s.topMovies ?? []).map { m in
            MSDRankRow(key: m.itemId, label: m.title ?? "Ukjent film",
                       sub: "\(MSDFmt.plural(m.plays ?? 0, "avspilling", "avspillinger")) · \(MSDFmt.plural(m.users ?? 0, "bruker", "brukere"))",
                       value: m.watchSec ?? 0, thumb: posterURL(m.itemId), hasThumb: true,
                       open: { router.open(item: m.itemId) })
        }
        let shows = (s.topShows ?? []).map { x in
            MSDRankRow(key: x.title, label: x.title,
                       sub: "\(MSDFmt.plural(x.episodes ?? 0, "episode", "episoder")) · \(MSDFmt.plural(x.users ?? 0, "bruker", "brukere"))",
                       value: x.watchSec ?? 0, thumb: posterURL(x.showId), hasThumb: true,
                       open: x.showId.map { id in { router.open(item: id) } })
        }
        return MSDSection(title: "Mest sett", plain: true) {
            HStack(alignment: .top, spacing: 16) {
                MSDCard {
                    MSDCardHead(title: "Filmer", value: MSDFmt.plural(s.totals?.movies ?? 0, "film", "filmer"))
                    MSDRankList(rows: movies, empty: "Ingen filmer sett i perioden")
                }
                MSDCard {
                    MSDCardHead(title: "Serier", value: MSDFmt.plural(s.totals?.episodes ?? 0, "episode", "episoder"))
                    MSDRankList(rows: shows, empty: "Ingen serier sett i perioden")
                }
            }
        }
    }

    // MARK: Når det ses

    private func whenSection(_ s: MSDStats) -> some View {
        let cells = MSDHeatmap.normalized(s.heatmap)
        let summary = MSDHeatSummary(cells)
        let hh: (Int) -> String = { String(format: "%02d–%02d", $0, ($0 + 1) % 24) }
        return MSDSection(title: "Når det ses",
                          description: "Ukedag og klokkeslett (\((s.range?.timeZone ?? "").replacingOccurrences(of: "_", with: " ")))",
                          plain: true) {
            MSDCard {
                if let sum = summary {
                    HStack(alignment: .top, spacing: 12) {
                        whenItem("Travleste dag", MSDStatsFmt.weekdays[sum.bestDay].capitalized, MSDStatsFmt.watch(sum.days[sum.bestDay]))
                        whenItem("Travleste time", "Kl. \(hh(sum.bestHour))", MSDStatsFmt.watch(sum.hours[sum.bestHour]))
                        whenItem("Toppen", "\(MSDStatsFmt.weekdays[sum.bestCell.d].capitalized) \(hh(sum.bestCell.h))",
                                 MSDStatsFmt.watch(sum.bestCell.v))
                    }
                    .padding(.bottom, 4)
                    MSDHeatmap(cells: cells, plays: MSDHeatmap.normalized(s.heatPlays))
                } else {
                    MacSettingsEmpty(title: "Ingenting sett i perioden")
                }
            }
        }
    }

    private func whenItem(_ label: String, _ value: String, _ sub: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.webMono(WebUI.fsMicro)).tracking(1.2).textCase(.uppercase).foregroundStyle(WebUI.text3)
            Text(value).font(.web(WebUI.fsBody, .semibold)).lineLimit(1)
            Text(sub).font(.webMono(WebUI.fsCaption)).foregroundStyle(WebUI.text2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Enheter og avspilling

    private func devicesSection(_ s: MSDStats) -> some View {
        let devices = (s.devices ?? []).map { d in
            MSDRankRow(key: d.device, label: d.device,
                       sub: "\(MSDFmt.plural(d.plays ?? 0, "avspilling", "avspillinger")) · \(MSDFmt.plural(d.users ?? 0, "bruker", "brukere"))",
                       value: d.watchSec ?? 0)
        }
        let methods: [(String, String, MSDStats.Method?)] = [
            ("direct", "Direkte", s.methods?.direct), ("remux", "Remuks", s.methods?.remux), ("transcode", "Transkodet", s.methods?.transcode),
        ]
        let parts = methods.map { key, label, m in
            MSDSegmentPart(key: key, label: label, value: m?.watchSec ?? 0, color: MSDStatsFmt.methodColor[key] ?? MSDStatsFmt.other,
                           detail: "\(MSDStatsFmt.watch(m?.watchSec)) · \(MSDFmt.plural(m?.plays ?? 0, "avspilling", "avspillinger"))")
        }
        let remote = s.totals?.remotePlays ?? 0
        return MSDSection(title: "Enheter og avspilling", plain: true) {
            HStack(alignment: .top, spacing: 16) {
                MSDCard {
                    MSDCardHead(title: "Enheter", value: "etter sett tid")
                    MSDRankList(rows: devices, empty: "Ingen avspillinger i perioden")
                }
                MSDCard {
                    MSDCardHead(title: "Direkte eller transkodet", value: "andel av sett tid")
                    MSDSegmentBar(parts: parts, label: "Andel av sett tid")
                    if remote > 0 {
                        Text("\(MSDFmt.plural(remote, "avspilling", "avspillinger")) utenfra hjemmenettet.")
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text2)
                    }
                }
            }
        }
    }

    // MARK: Siste avspillinger

    private func recentSection(_ s: MSDStats) -> some View {
        let people = Dictionary((s.allUsers ?? []).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let recent = s.recent ?? []
        return MSDSection(title: "Siste avspillinger") {
            MSDLinkButton(title: "Hele historikken →") { openHistory() }
        } content: {
            if recent.isEmpty {
                MacSettingsEmpty(title: "Ingen avspillinger i perioden")
            } else {
                ForEach(recent) { r in recentRow(r, user: r.userId.flatMap { people[$0] }) }
            }
        }
    }

    private func recentRow(_ r: MSDStats.Recent, user: MSDStats.User?) -> some View {
        let t = MSDStatsFmt.splitTitle(r.title)
        let duration = r.duration ?? 0
        let frac = duration > 0 ? min(1, (r.watchSec ?? 0) / duration) : 0
        return HStack(alignment: .center, spacing: 14) {
            ProfileAvatarView(name: user?.name ?? r.username ?? "?", avatarUrl: user?.avatarUrl, avatar: user?.avatar, size: 28)
            VStack(alignment: .leading, spacing: 4) {
                Button {
                    router.openSettings(.historikk, query: [URLQueryItem(name: "item", value: r.itemId ?? ""),
                                                            URLQueryItem(name: "title", value: r.title ?? "")])
                } label: {
                    (Text(t.main) + Text(t.sub.map { " · \($0)" } ?? "").foregroundColor(WebUI.text2))
                        .font(.web(WebUI.fsControl, .medium))
                        .lineLimit(1)
                        .contentShape(Rectangle())
                }
                .skjoldPlainButton()
                HStack(spacing: 6) {
                    Text(user?.name ?? r.username ?? "–")
                    Text("·")
                    Text(r.device ?? "ukjent")
                    Text("·")
                    Text(MacAgo.text(r.endedAt)).help(MSDFmt.dateTime(r.startedAt))
                }
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
                .lineLimit(1)
            }
            Spacer(minLength: 12)
            VStack(alignment: .trailing, spacing: 6) {
                (Text(MSDStatsFmt.watch(r.watchSec))
                    + Text(duration > 0 ? " av \(MSDStatsFmt.watch(duration))" : "").foregroundColor(WebUI.text3))
                    .font(.webMono(WebUI.fsCaption))
                MSDProgressBar(fraction: frac).frame(width: 140)
                HStack(spacing: 6) {
                    if r.status == "completed" { MacAPill(text: "Ferdig", tone: .green) }
                    MacAPill(text: MSDMethod.label(r.method), tone: MSDMethod.tone(r.method))
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
    }
}

// MARK: - Per bruker

private struct MSDStatsUsers: View {
    let stats: MSDStats
    let pick: (String) -> Void
    @State private var sort = "watch"
    @State private var ascending = false

    private var rows: [MSDStats.User] {
        let users = stats.users ?? []
        let sorted: [MSDStats.User]
        switch sort {
        case "name": sorted = users.sorted { $0.name.lowercased() < $1.name.lowercased() }
        case "plays": sorted = users.sorted { ($0.plays ?? 0) < ($1.plays ?? 0) }
        case "last": sorted = users.sorted { ($0.lastAt ?? "") < ($1.lastAt ?? "") }
        default: sorted = users.sorted { ($0.watchSec ?? 0) < ($1.watchSec ?? 0) }
        }
        return ascending ? sorted : sorted.reversed()
    }

    var body: some View {
        MSDSection(title: "Per bruker", description: stats.userId == nil ? "Trykk på en bruker for å se bare den." : nil, plain: true) {
            if (stats.users ?? []).isEmpty {
                MacSettingsGroup { MacSettingsEmpty(title: "Ingen har sett noe i perioden") }
            } else {
                table
            }
        }
    }

    private func header(_ key: String, _ label: String) -> some View {
        Button {
            if sort == key {
                ascending.toggle()
            } else {
                sort = key
                ascending = key == "name"
            }
        } label: {
            HStack(spacing: 4) {
                Text(label)
                Image(systemName: "chevron.down")
                    .font(.system(size: 9, weight: .bold))
                    .rotationEffect(.degrees(sort == key && ascending ? 180 : 0))
                    .opacity(sort == key ? 1 : 0.4)
            }
            .font(.webMono(WebUI.fsLabel))
            .tracking(1.3)
            .textCase(.uppercase)
            .foregroundStyle(sort == key ? WebUI.text : WebUI.text3)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .skjoldPlainButton()
    }

    /// En celle i raden: hele flaten velger brukeren (som `.st-click` på web).
    private func cell<V: View>(_ u: MSDStats.User, @ViewBuilder _ v: () -> V) -> some View {
        v()
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .contentShape(Rectangle())
            .onTapGesture { if stats.userId != u.id { pick(u.id) } }
            .help(stats.userId == u.id ? "" : "Vis bare \(u.name)")
    }

    private var table: some View {
        let list = rows
        return Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
            GridRow {
                header("name", "Bruker")
                header("watch", "Sett tid")
                header("plays", "Avspillinger")
                header("last", "Sist sett")
                MSDTableHead("Mest sett serie")
                MSDTableHead("Enheter")
            }
            Rectangle().fill(WebUI.line).frame(height: 1)
            ForEach(list) { u in
                userRow(u)
                if u.id != list.last?.id { Rectangle().fill(WebUI.line).frame(height: 1) }
            }
        }
        .font(.web(WebUI.fsControl))
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }

    private func userRow(_ u: MSDStats.User) -> some View {
        let last = u.last.map { MSDStatsFmt.splitTitle($0.title) }
        let devices = u.devices ?? []
        return GridRow {
            cell(u) {
                HStack(spacing: 8) {
                    ProfileAvatarView(name: u.name, avatarUrl: u.avatarUrl, avatar: u.avatar, size: 24)
                    Text(u.name).lineLimit(1)
                    if u.deleted == true { MacAPill(text: "Slettet") }
                }
            }
            cell(u) { Text(MSDStatsFmt.watch(u.watchSec)).font(.webMono(WebUI.fsSmall)) }
            cell(u) { Text(MSDFmt.int(u.plays ?? 0)).font(.webMono(WebUI.fsSmall)) }
            cell(u) {
                VStack(alignment: .leading, spacing: 2) {
                    if let last {
                        (Text(last.main) + Text(last.sub.map { " · " + $0.components(separatedBy: " · ").prefix(2).joined(separator: " · ") } ?? "")
                            .foregroundColor(WebUI.text2))
                            .lineLimit(1)
                        Text(MacAgo.text(u.last?.at)).font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3)
                    } else {
                        Text("–")
                    }
                }
                .frame(maxWidth: 240, alignment: .leading)
            }
            cell(u) {
                VStack(alignment: .leading, spacing: 2) {
                    if let show = u.topShow {
                        Text(show.title).lineLimit(1)
                        Text(MSDStatsFmt.watch(show.watchSec)).font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3)
                    } else {
                        Text("–").foregroundStyle(WebUI.text3)
                    }
                }
                .frame(maxWidth: 200, alignment: .leading)
            }
            cell(u) {
                HStack(spacing: 4) {
                    ForEach(Array(devices.prefix(3).enumerated()), id: \.offset) { _, d in MacAPill(text: d.device) }
                    if devices.count > 3 { Text("+\(devices.count - 3)").font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3) }
                }
            }
        }
    }
}

// MARK: - Sett tid over tid (WatchChart)

private struct MSDWatchSeries: Identifiable {
    let key: String
    let label: String
    let color: Color
    var id: String { key }
}

private struct MSDWatchMark: Identifiable {
    let id: String
    let index: Int
    let start: String
    let key: String
    let value: Double
}

/// Stablede søyler per bruker (fast farge per bruker, «Andre» for resten), verktøytips ved pekeren og «Vis som tabell».
private struct MSDWatchChart: View {
    let stats: MSDStats
    @State private var active: Int?
    @State private var table = false

    private var buckets: [MSDStats.Bucket] { stats.series ?? [] }
    private var bucket: String { stats.range?.bucket ?? "day" }
    private var allUsers: [MSDStats.User] { stats.allUsers ?? [] }

    /// Farge per bruker følger rekkefølgen i allUsers (mest sett totalt) – endres ikke når filteret endres.
    private var colorOf: [String: Color] {
        var m: [String: Color] = [:]
        for (i, u) in allUsers.enumerated() where i < MSDStatsFmt.series.count { m[u.id] = MSDStatsFmt.series[i] }
        return m
    }

    private var series: [MSDWatchSeries] {
        let colors = colorOf
        if let uid = stats.userId {
            let u = allUsers.first { $0.id == uid }
            return [MSDWatchSeries(key: uid, label: u?.name ?? "Bruker", color: colors[uid] ?? MSDStatsFmt.series[0])]
        }
        let present = Set(buckets.flatMap { ($0.users ?? [:]).keys })
        var out: [MSDWatchSeries] = []
        for u in allUsers where colors[u.id] != nil && present.contains(u.id) {
            out.append(MSDWatchSeries(key: u.id, label: u.name, color: colors[u.id]!))
        }
        if present.contains(where: { colors[$0] == nil }) {
            out.append(MSDWatchSeries(key: "__andre", label: "Andre", color: MSDStatsFmt.other))
        }
        return out
    }

    private func value(_ i: Int, _ key: String) -> Double {
        let b = buckets[i]
        if stats.userId != nil { return b.watchSec ?? 0 }
        let users = b.users ?? [:]
        if key == "__andre" {
            let colors = colorOf
            return users.filter { colors[$0.key] == nil }.reduce(0) { $0 + $1.value }
        }
        return users[key] ?? 0
    }

    /// Pene akseverdier for sekunder: hele timer (eller minutter under en time).
    private var axis: (max: Double, step: Double, hours: Bool) {
        let maxSec = buckets.map { $0.watchSec ?? 0 }.max() ?? 0
        if maxSec <= 0 { return (3600, 1800, false) }
        if maxSec < 3600 {
            let step = [300.0, 600, 900, 1200, 1800].first { maxSec / $0 <= 4 } ?? 1800
            return ((maxSec / step).rounded(.up) * step, step, false)
        }
        let h = maxSec / 3600
        let step = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].first { h / $0 <= 4 } ?? 1000
        return ((h / step).rounded(.up) * step * 3600, step * 3600, true)
    }

    private func axisLabel(_ sec: Double, hours: Bool) -> String {
        hours ? "\(MSDFmt.num((sec / 3600 * 10).rounded() / 10, digits: 1)) t" : "\(Int((sec / 60).rounded())) min"
    }

    private var unitWord: String { bucket == "day" ? "dag" : bucket == "week" ? "uke" : "måned" }

    var body: some View {
        if !buckets.contains(where: { ($0.watchSec ?? 0) > 0 }) {
            MacSettingsEmpty(title: "Ingenting sett i perioden")
        } else {
            let s = series
            VStack(alignment: .leading, spacing: 12) {
                if s.count > 1 {
                    MacSettingsFlow(spacing: 14) {
                        ForEach(s) { x in
                            HStack(spacing: 6) {
                                RoundedRectangle(cornerRadius: 3).fill(x.color).frame(width: 10, height: 10)
                                Text(x.label).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                            }
                        }
                    }
                }
                if table {
                    tableView(s)
                } else {
                    chart(s)
                }
                MSDLinkButton(title: table ? "Vis som graf" : "Vis som tabell", size: WebUI.fsCaption) { table.toggle() }
            }
        }
    }

    private func marks(_ s: [MSDWatchSeries]) -> [MSDWatchMark] {
        var out: [MSDWatchMark] = []
        for (i, b) in buckets.enumerated() {
            var any = false
            for x in s {
                let v = value(i, x.key)
                if v > 0 {
                    out.append(MSDWatchMark(id: "\(b.start)|\(x.key)", index: i, start: b.start, key: x.key, value: v))
                    any = true
                }
            }
            // Tomme perioder får en usynlig søyle, så aksen tar med alle.
            if !any, let first = s.first {
                out.append(MSDWatchMark(id: "\(b.start)|tom", index: i, start: b.start, key: first.key, value: 0))
            }
        }
        return out
    }

    private func xTicks(width: CGFloat) -> [String] {
        let n = buckets.count
        guard n > 0 else { return [] }
        let every = max(1, Int(ceil(Double(n) / Double(max(2, Int((width - 50) / 84))))))
        var idx = Array(stride(from: 0, to: n, by: every)).filter { n - 1 - $0 >= every }
        if n > 1 { idx.append(n - 1) } else { idx = [0] }
        return idx.map { buckets[$0].start }
    }

    private func chart(_ s: [MSDWatchSeries]) -> some View {
        let a = axis
        let ticks = Array(stride(from: 0, through: a.max + 1, by: a.step))
        let data = marks(s)
        return GeometryReader { geo in
            Chart {
                ForEach(data) { m in
                    BarMark(x: .value("Periode", m.start), y: .value("Sett tid", m.value), width: .ratio(0.72))
                        .foregroundStyle(by: .value("Bruker", m.key))
                        .opacity(active == nil || active == m.index ? 1 : 0.5)
                }
                if let active, buckets.indices.contains(active) {
                    RectangleMark(x: .value("Periode", buckets[active].start), width: .ratio(1))
                        .foregroundStyle(Color.white.opacity(0.04))
                        .annotation(position: .top, spacing: 0,
                                    overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                            tooltip(active, s)
                        }
                }
            }
            .chartForegroundStyleScale(domain: s.map(\.key), range: s.map(\.color))
            .chartLegend(.hidden)
            .chartYScale(domain: 0...a.max)
            .chartYAxis {
                AxisMarks(position: .leading, values: ticks) { value in
                    AxisGridLine().foregroundStyle(WebUI.line)
                    AxisValueLabel {
                        if let v = value.as(Double.self) {
                            Text(axisLabel(v, hours: a.hours)).font(.webMono(WebUI.fsMicro)).foregroundStyle(WebUI.text3)
                        }
                    }
                }
            }
            .chartXAxis {
                AxisMarks(values: xTicks(width: geo.size.width)) { value in
                    AxisValueLabel {
                        if let start = value.as(String.self) {
                            Text(MSDStatsFmt.tick(start, bucket)).font(.webMono(WebUI.fsMicro)).foregroundStyle(WebUI.text3)
                        }
                    }
                }
            }
            .chartOverlay { proxy in
                GeometryReader { inner in
                    Rectangle()
                        .fill(Color.clear)
                        .contentShape(Rectangle())
                        .onContinuousHover { phase in
                            switch phase {
                            case .active(let location):
                                guard let frame = proxy.plotFrame else { return }
                                let x = location.x - inner[frame].origin.x
                                guard let start: String = proxy.value(atX: x) else { return }
                                active = buckets.firstIndex { $0.start == start }
                            case .ended:
                                active = nil
                            }
                        }
                }
            }
        }
        .frame(height: 220)
        .accessibilityLabel("Sett tid per \(unitWord)")
    }

    private func tooltip(_ i: Int, _ s: [MSDWatchSeries]) -> some View {
        let b = buckets[i]
        let plays = b.plays ?? 0
        let parts = Array(s.filter { value(i, $0.key) > 0 }.reversed())
        return MSDTooltip {
            Text(MSDStatsFmt.label(b.start, bucket)).foregroundStyle(WebUI.text2)
            (Text(MSDStatsFmt.watch(b.watchSec)).bold()
                + Text(" · \(MSDFmt.int(plays)) \(plays == 1 ? "avspilling" : "avspillinger")").foregroundColor(WebUI.text2))
            if s.count > 1 {
                ForEach(parts) { x in
                    HStack(spacing: 6) {
                        RoundedRectangle(cornerRadius: 2).fill(x.color).frame(width: 8, height: 8)
                        Text(MSDStatsFmt.watch(value(i, x.key))).bold()
                        Text(x.label).foregroundStyle(WebUI.text2)
                    }
                }
            }
        }
    }

    private func tableView(_ s: [MSDWatchSeries]) -> some View {
        let multi = s.count > 1
        let indices = buckets.indices.filter { (buckets[$0].watchSec ?? 0) > 0 }
        return ScrollView([.vertical, .horizontal]) {
            Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
                GridRow {
                    MSDTableHead(unitWord.prefix(1).uppercased() + unitWord.dropFirst())
                    MSDTableHead("Totalt", trailing: true)
                    if multi {
                        ForEach(s) { x in MSDTableHead(x.label, trailing: true) }
                    }
                }
                Rectangle().fill(WebUI.line).frame(height: 1)
                ForEach(indices, id: \.self) { i in
                    GridRow {
                        Text(MSDStatsFmt.label(buckets[i].start, bucket)).padding(.horizontal, 16).padding(.vertical, 8)
                        Text(MSDStatsFmt.watch(buckets[i].watchSec)).font(.webMono(WebUI.fsSmall))
                            .padding(.horizontal, 16).padding(.vertical, 8).gridColumnAlignment(.trailing)
                        if multi {
                            ForEach(s) { x in
                                Text(MSDStatsFmt.watch(value(i, x.key))).font(.webMono(WebUI.fsSmall))
                                    .padding(.horizontal, 16).padding(.vertical, 8)
                            }
                        }
                    }
                    if i != indices.last { Rectangle().fill(WebUI.line).frame(height: 1) }
                }
            }
            .font(.web(WebUI.fsSmall))
        }
        .frame(maxHeight: 320)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface1))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

// MARK: - Ukedag × time (Heatmap)

/// Summer per ukedag og time ut av varmekartet (`useHeatSummary`).
private struct MSDHeatSummary {
    let days: [Double]
    let hours: [Double]
    let bestDay: Int
    let bestHour: Int
    let bestCell: (d: Int, h: Int, v: Double)

    init?(_ cells: [[Double]]) {
        let days = cells.map { $0.reduce(0, +) }
        let hours = (0..<24).map { h in cells.reduce(0) { $0 + ($1.indices.contains(h) ? $1[h] : 0) } }
        guard days.reduce(0, +) > 0 else { return nil }
        self.days = days
        self.hours = hours
        bestDay = days.firstIndex(of: days.max() ?? 0) ?? 0
        bestHour = hours.firstIndex(of: hours.max() ?? 0) ?? 0
        var best = (d: 0, h: 0, v: -1.0)
        for (d, row) in cells.enumerated() {
            for (h, v) in row.enumerated() where v > best.v { best = (d, h, v) }
        }
        bestCell = best
    }
}

private struct MSDHeatmap: View {
    let cells: [[Double]]
    let plays: [[Double]]
    @State private var hover: (d: Int, h: Int)?
    @State private var table = false

    private let labelW: CGFloat = 34
    private let ch: CGFloat = 26

    /// Alltid 7 × 24, også når serveren sender noe annet.
    static func normalized(_ raw: [[Double]]?) -> [[Double]] {
        (0..<7).map { d in
            let row = (raw ?? []).indices.contains(d) ? raw![d] : []
            return (0..<24).map { row.indices.contains($0) ? row[$0] : 0 }
        }
    }

    private var maxValue: Double { cells.flatMap { $0 }.max() ?? 0 }

    private func fill(_ v: Double) -> Color {
        guard v > 0, maxValue > 0 else { return Color.white.opacity(0.045) }
        return WebUI.accentBase.opacity(0.16 + 0.84 * pow(v / maxValue, 0.75))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if table {
                tableView
            } else {
                heat
                scale
            }
            MSDLinkButton(title: table ? "Vis som graf" : "Vis som tabell", size: WebUI.fsCaption) { table.toggle() }
        }
    }

    private var heat: some View {
        GeometryReader { geo in
            let cw = (geo.size.width - labelW) / 24
            ZStack(alignment: .topLeading) {
                Canvas { context, _ in
                    for d in 0..<7 {
                        for h in 0..<24 {
                            let rect = CGRect(x: labelW + CGFloat(h) * cw + 1, y: CGFloat(d) * ch + 1, width: max(1, cw - 2), height: ch - 2)
                            let path = Path(roundedRect: rect, cornerRadius: 3)
                            context.fill(path, with: .color(fill(cells[d][h])))
                            if let hover, hover.d == d, hover.h == h {
                                context.stroke(path, with: .color(.white.opacity(0.8)), lineWidth: 1.5)
                            }
                        }
                    }
                }
                ForEach(0..<7, id: \.self) { d in
                    Text(MSDStatsFmt.weekdaysShort[d])
                        .font(.webMono(WebUI.fsMicro))
                        .foregroundStyle(WebUI.text3)
                        .offset(x: 0, y: CGFloat(d) * ch + ch / 2 - 6)
                }
                ForEach([0, 6, 12, 18], id: \.self) { h in
                    Text(String(format: "%02d", h))
                        .font(.webMono(WebUI.fsMicro))
                        .foregroundStyle(WebUI.text3)
                        .offset(x: labelW + CGFloat(h) * cw, y: ch * 7 + 4)
                }
                if let hover {
                    tip(hover)
                        .offset(x: min(max(0, labelW + CGFloat(hover.h) * cw + cw / 2 - 90), geo.size.width - 180),
                                y: CGFloat(hover.d) * ch - 52)
                        .allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
            .onContinuousHover { phase in
                switch phase {
                case .active(let p):
                    let h = Int((p.x - labelW) / cw)
                    let d = Int(p.y / ch)
                    if p.x >= labelW, (0..<24).contains(h), (0..<7).contains(d) { hover = (d, h) } else { hover = nil }
                case .ended:
                    hover = nil
                }
            }
        }
        .frame(height: ch * 7 + 20)
        .accessibilityLabel("Sett tid per ukedag og time. Se tabellen for tallene.")
    }

    private func tip(_ at: (d: Int, h: Int)) -> some View {
        let n = Int(plays[at.d][at.h])
        return MSDTooltip {
            Text("\(MSDStatsFmt.weekdays[at.d]) \(String(format: "%02d–%02d", at.h, (at.h + 1) % 24))").foregroundStyle(WebUI.text2)
            (Text(MSDStatsFmt.watch(cells[at.d][at.h])).bold()
                + Text(" · \(MSDFmt.int(n)) \(n == 1 ? "avspilling" : "avspillinger")").foregroundColor(WebUI.text2))
        }
        .frame(width: 180, alignment: .center)
    }

    private var scale: some View {
        HStack(spacing: 4) {
            Text("Mindre")
            ForEach([0.0, 0.25, 0.5, 0.75, 1], id: \.self) { t in
                RoundedRectangle(cornerRadius: 3)
                    .fill(t == 0 ? fill(0) : fill(t * max(maxValue, 1)))
                    .frame(width: 14, height: 14)
            }
            Text("Mer")
        }
        .font(.web(WebUI.fsCaption))
        .foregroundStyle(WebUI.text3)
        .frame(maxWidth: .infinity, alignment: .trailing)
    }

    private var tableView: some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal) {
                Grid(alignment: .trailing, horizontalSpacing: 0, verticalSpacing: 0) {
                    GridRow {
                        MSDTableHead("Dag")
                        ForEach(0..<24, id: \.self) { h in MSDTableHead(String(format: "%02d", h), trailing: true) }
                        MSDTableHead("Sum", trailing: true)
                    }
                    Rectangle().fill(WebUI.line).frame(height: 1)
                    ForEach(0..<7, id: \.self) { d in
                        GridRow {
                            Text(MSDStatsFmt.weekdays[d]).padding(.horizontal, 12).padding(.vertical, 8).gridColumnAlignment(.leading)
                            ForEach(0..<24, id: \.self) { h in
                                Text(cells[d][h] > 0 ? "\(Int((cells[d][h] / 60).rounded()))" : "")
                                    .font(.webMono(WebUI.fsCaption))
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 8)
                            }
                            Text(MSDStatsFmt.watch(cells[d].reduce(0, +))).font(.webMono(WebUI.fsCaption)).padding(.horizontal, 12)
                        }
                        if d < 6 { Rectangle().fill(WebUI.line).frame(height: 1) }
                    }
                }
                .font(.web(WebUI.fsSmall))
            }
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface1))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
            Text("Minutter sett per time (lokal tid på serveren).").font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3)
        }
    }
}

// MARK: - Rangerte stolper (RankList)

struct MSDRankRow: Identifiable {
    let key: String
    let label: String
    var sub: String? = nil
    let value: Double
    var thumb: URL? = nil
    var hasThumb = false
    var open: (() -> Void)? = nil
    var id: String { key }
}

struct MSDRankList: View {
    let rows: [MSDRankRow]
    let empty: String
    var format: (Double) -> String = { MSDStatsFmt.watch($0) }

    var body: some View {
        if rows.isEmpty {
            Text(empty).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3).padding(.vertical, 18)
        } else {
            let maxValue = max(1, rows.map(\.value).max() ?? 0)
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(rows.enumerated()), id: \.element.id) { i, r in
                    MSDRankItem(n: i + 1, row: r, fraction: r.value / maxValue, format: format)
                }
            }
        }
    }
}

private struct MSDRankItem: View {
    let n: Int
    let row: MSDRankRow
    let fraction: Double
    let format: (Double) -> String
    @State private var hovering = false

    var body: some View {
        Group {
            if let open = row.open {
                Button(action: open) { content }.skjoldPlainButton()
            } else {
                content
            }
        }
        .onHover { hovering = $0 && row.open != nil }
    }

    private var content: some View {
        HStack(alignment: .center, spacing: 12) {
            Text("\(n)").font(.webMono(WebUI.fsLabel)).foregroundStyle(WebUI.text3).frame(width: 18, alignment: .trailing)
            if row.hasThumb {
                MacArtwork(url: row.thumb, cornerRadius: WebUI.rSM, showsTitle: false)
                    .frame(width: 30, height: 45)
            }
            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(row.label).font(.web(WebUI.fsControl, .medium)).lineLimit(1)
                    Spacer(minLength: 0)
                    Text(format(row.value)).font(.webMono(WebUI.fsCaption)).foregroundStyle(WebUI.text2).lineLimit(1)
                }
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        RoundedRectangle(cornerRadius: WebUI.rSM).fill(WebUI.accentBase.opacity(0.1))
                        RoundedRectangle(cornerRadius: WebUI.rSM).fill(Color(macHex: 0xC9922F))
                            .frame(width: geo.size.width * max(0.015, min(1, fraction)))
                    }
                }
                .frame(height: 6)
                if let sub = row.sub {
                    Text(sub).font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3).lineLimit(1)
                }
            }
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 6)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(hovering ? Color.white.opacity(0.04) : .clear))
        .padding(.horizontal, -6)
        .contentShape(Rectangle())
    }
}

// MARK: - Segmentert stolpe (SegmentBar)

struct MSDSegmentPart: Identifiable {
    let key: String
    let label: String
    let value: Double
    let color: Color
    let detail: String
    var id: String { key }
}

struct MSDSegmentBar: View {
    let parts: [MSDSegmentPart]
    let label: String

    private var total: Double { parts.reduce(0) { $0 + $1.value } }
    private func pct(_ v: Double) -> Int { total > 0 ? Int((v / total * 100).rounded()) : 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            GeometryReader { geo in
                HStack(spacing: 2) {
                    if total == 0 {
                        RoundedRectangle(cornerRadius: WebUI.rSM).fill(Color.white.opacity(0.06))
                    } else {
                        ForEach(parts.filter { $0.value > 0 }) { p in
                            let w = max(0, (geo.size.width - 2 * CGFloat(parts.filter { $0.value > 0 }.count - 1)) * p.value / total)
                            Rectangle()
                                .fill(p.color)
                                .frame(width: w)
                                .overlay {
                                    if w > 44 {
                                        Text("\(pct(p.value)) %").font(.webMono(WebUI.fsCaption)).foregroundStyle(Color(macHex: 0x111111))
                                    }
                                }
                                .help("\(p.label): \(pct(p.value)) % · \(p.detail)")
                        }
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous))
            }
            .frame(height: 28)
            .accessibilityElement()
            .accessibilityLabel("\(label): \(parts.map { "\($0.label) \(pct($0.value)) %" }.joined(separator: ", "))")
            VStack(alignment: .leading, spacing: 6) {
                ForEach(parts) { p in
                    HStack(spacing: 8) {
                        RoundedRectangle(cornerRadius: 3).fill(p.color).frame(width: 10, height: 10)
                        Text(p.label).font(.web(WebUI.fsSmall))
                        Text("\(pct(p.value)) % · \(p.detail)").font(.webMono(WebUI.fsCaption)).foregroundStyle(WebUI.text2)
                    }
                }
            }
        }
    }
}
#endif
