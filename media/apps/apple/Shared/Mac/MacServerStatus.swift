#if os(macOS)
import SwiftUI
import AppKit
import Charts

// Status i serverinnstillingene på Mac, som web/src/pages/settings/StatusPages.tsx: Dashbord og Aktivitet her,
// Historikk, Forespørsler og Logger i MacServerStatusLogs.swift, Statistikk i MacServerStatusStats.swift og Plex-synk i
// MacServerStatusPlex.swift. Samme API-kall som webklienten (web/src/api/admin.ts, arr.ts, plex.ts; docs/API.md).
// Felles byggeklosser (MSD-prefikset) ligger nederst i denne filen.

// MARK: - API

/// En avspilling som pågår (`GET /api/admin/sessions`, `LiveSession` på web).
struct MSDLiveSession: Decodable, Identifiable, Sendable {
    var id: String
    var userId: String?
    var user: String?
    var device: String?
    var itemId: String?
    var title: String?
    var method: String?
    var quality: String?
    var position: Double?
    var duration: Double?
    var progress: Double?
    var paused: Bool?
    var bitrate: Double?
    var hw: String?
    var throttled: Bool?
    var remote: Bool?
    var reasons: [String]?
}

/// `GET /api/admin/overview` (Dashbord).
struct MSDOverview: Decodable, Sendable {
    struct Attention: Decodable, Identifiable, Sendable {
        var id: String
        var level: String?
        var title: String?
        var text: String?
        var href: String?
        var action: String?
    }
    struct Storage: Decodable, Sendable {
        var totalBytes: Double?
        var freeBytes: Double?
    }
    struct Stats: Decodable, Sendable {
        var activeStreams: Int?
        var transcodes: Int?
        var outMbps: Double?
        var profiles24h: Int?
        var users: Int?
        var movies: Int?
        var movieFiles: Int?
        var shows: Int?
        var episodes: Int?
        var files: Int?
        var storage: Storage?
    }
    struct DB: Decodable, Sendable {
        var ok: Bool?
        var pingMs: Double?
    }
    struct Engine: Decodable, Sendable {
        var mode: String?
        var ready: Bool?
    }
    struct Load: Decodable, Sendable {
        var processCpuPct: Double?
        var loadPct: Double?
        var cores: Int?
    }
    struct System: Decodable, Sendable {
        var version: String?
        var sha: String?
        var uptimeSec: Double?
        var db: DB?
        var engine: Engine?
        var hardware: String?
        var hwEncoding: Bool?
        var errors24h: Int?
        var warnings24h: Int?
        var load: Load?
    }

    var attention: [Attention]?
    var stats: Stats?
    var system: System?
    var sessions: [MSDLiveSession]?
}

/// `GET /api/admin/metrics?range=…`
struct MSDMetrics: Decodable, Sendable {
    struct Point: Decodable, Sendable {
        var t: String
        var sessions: Double?
        var transcodes: Double?
        var hls: Double?
        var direct: Double?
        var download: Double?

        var traffic: Double { (hls ?? 0) + (direct ?? 0) + (download ?? 0) }
    }
    var points: [Point]?
}

/// En bakgrunnsoppgave (`GET /api/tasks`).
struct MSDTask: Decodable, Identifiable, Sendable {
    var id: String
    var title: String?
    var label: String?
    var progress: Double?
    var status: String?
    var startedAt: String?
}

/// `GET /api/admin/system` – bare reserven for maskinvarekoding trengs her.
struct MSDAdminSystem: Decodable, Sendable {
    struct Fallback: Decodable, Sendable {
        var reason: String?
        var since: String?
    }
    var hwFallback: Fallback?
}

private struct MSDHwResetResult: Decodable {
    struct Sync: Decodable { var ok: Bool?; var error: String? }
    var jellyfinSync: Sync?
}

extension APIClient {
    func msdOverview() async throws -> MSDOverview {
        try await get("/api/admin/overview")
    }

    func msdMetrics(range: String) async throws -> MSDMetrics {
        try await get("/api/admin/metrics", query: [URLQueryItem(name: "range", value: range)])
    }

    func msdSessions() async throws -> [MSDLiveSession] {
        let list: LenientList<MSDLiveSession> = try await get("/api/admin/sessions")
        return list.values
    }

    func msdStopSession(_ id: String) async throws {
        try await perform("DELETE", "/api/admin/sessions/\(APIClient.pathComponent(id))")
    }

    func msdTasks() async throws -> [MSDTask] {
        let list: LenientList<MSDTask> = try await get("/api/tasks")
        return list.values
    }

    func msdScanAll() async throws {
        try await perform("POST", "/api/libraries/scan")
    }

    func msdAdminSystem() async throws -> MSDAdminSystem {
        try await get("/api/admin/system")
    }

    /// «Slå på maskinvarekoding igjen». Gir feilmeldingen hvis overføringen til Jellyfin feilet.
    func msdResetHwFallback() async throws -> String? {
        let r: MSDHwResetResult = try await send("POST", "/api/engine/hw-fallback/reset")
        if let sync = r.jellyfinSync, sync.ok == false { return sync.error ?? "ukjent feil" }
        return nil
    }
}

// MARK: - Dashbord

struct MSDDashboardPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.openURL) private var openURL
    @AppStorage("skjold.admin.range") private var range = "24h"
    @AppStorage("skjold.admin.dismissed") private var dismissedRaw = ""
    @State private var overview: MSDOverview?
    @State private var error: String?
    @State private var metrics: MSDMetrics?

    private static let ranges: [(value: String, label: String)] = [("1h", "1 t"), ("24h", "24 t"), ("7d", "7 d"), ("30d", "30 d")]

    var body: some View {
        MacSettingsPageLayout(page: .dashbord) {
            Button { Task { await load() } } label: { Label("Oppdater", systemImage: "arrow.clockwise") }
                .buttonStyle(.web)
            Button { router.go(.settings(.statistikk)) } label: { Label("Statistikk", systemImage: "chart.bar") }
                .buttonStyle(.web)
            Button { Task { await scanAll() } } label: { Label("Skann biblioteker", systemImage: "arrow.triangle.2.circlepath") }
                .buttonStyle(.webPrimary)
        } content: {
            if let d = overview {
                content(d)
            } else if let error {
                WebErrorState(message: error) { Task { await load() } }
            } else {
                WebLoader()
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(10))
            }
        }
        .task(id: range) {
            metrics = nil
            while !Task.isCancelled {
                if let m = try? await model.api.msdMetrics(range: range) { metrics = m }
                try? await Task.sleep(for: .seconds(60))
            }
        }
    }

    private var dismissed: Set<String> { Set(dismissedRaw.split(separator: "\n").map(String.init)) }

    private func load() async {
        do {
            overview = try await model.api.msdOverview()
            error = nil
        } catch is CancellationError {
        } catch {
            if overview == nil { self.error = error.localizedDescription }
        }
    }

    private func scanAll() async {
        do {
            try await model.api.msdScanAll()
            router.activityPoke += 1
            router.show("Skanner alle biblioteker", tone: .success)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    private func dismiss(_ id: String) {
        var list = dismissedRaw.split(separator: "\n").map(String.init)
        list.append(id)
        dismissedRaw = list.joined(separator: "\n")
    }

    @ViewBuilder
    private func content(_ d: MSDOverview) -> some View {
        let attention = (d.attention ?? []).filter { !dismissed.contains($0.id) }
        if !attention.isEmpty {
            MSDSection(title: "Trenger oppmerksomhet") {
                Text("\(attention.count)").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            } content: {
                ForEach(attention) { a in attentionRow(a) }
            }
        }
        stats(d)
        strip(d)
        MSDSection(title: "Spilles nå") {
            MSDLinkButton(title: "Aktivitet →") { router.go(.settings(.aktivitet)) }
        } content: {
            let sessions = d.sessions ?? []
            if sessions.isEmpty {
                MacSettingsEmpty(title: "Ingenting spilles akkurat nå")
            } else {
                ForEach(sessions) { s in
                    MSDSessionRow(session: s) { Task { await load() } }
                }
            }
        }
        MSDSection(title: "Aktivitet over tid", plain: true) {
            WebSeg(value: $range, options: Self.ranges)
        } content: {
            HStack(alignment: .top, spacing: 16) {
                MSDCard {
                    MSDCardHead(title: "Avspillinger",
                                value: "maks \(Int((metrics?.points ?? []).map { $0.sessions ?? 0 }.max() ?? 0)) samtidige")
                    if let points = metrics?.points {
                        MSDLineChart(label: "Strømmer",
                                     points: points.map { ($0.t, $0.sessions ?? 0) },
                                     format: { String(Int($0.rounded())) },
                                     timeFormat: timeFormat)
                    } else {
                        MSDSmallLoader()
                    }
                }
                MSDCard {
                    MSDCardHead(title: "Utgående trafikk",
                                value: metrics.map { "\(MSDFmt.bytes(($0.points ?? []).reduce(0) { $0 + $1.traffic })) totalt" } ?? " totalt")
                    if let points = metrics?.points {
                        MSDLineChart(label: "Trafikk",
                                     points: points.map { ($0.t, $0.traffic) },
                                     format: { MSDFmt.bytes($0, digits: 0) },
                                     timeFormat: timeFormat)
                    } else {
                        MSDSmallLoader()
                    }
                }
            }
        }
    }

    private func timeFormat(_ date: Date) -> String {
        range == "1h" || range == "24h" ? MSDFmt.timeOfDay(date) : MSDFmt.dayMonth(date)
    }

    private func attentionRow(_ a: MSDOverview.Attention) -> some View {
        HStack(alignment: .center, spacing: 16) {
            MacDot(tone: a.level == "error" ? .red : .amber)
            VStack(alignment: .leading, spacing: 4) {
                Text(a.title ?? "").font(.web(WebUI.fsBody, .medium))
                if let text = a.text, !text.isEmpty {
                    Text(text).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            if let href = a.href {
                Button(a.action ?? "Åpne") { MSDNav.open(href, router: router, model: model, openURL: openURL) }
                    .buttonStyle(.webSmall)
            }
            WebIconButton(systemImage: "xmark", label: "Skjul «\(a.title ?? "")»", size: 32, iconSize: 12) { dismiss(a.id) }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
        .frame(minHeight: 64)
    }

    // `.a-stats`: seks fliser i tre kolonner.
    private func stats(_ d: MSDOverview) -> some View {
        let s = d.stats
        let total = s?.storage?.totalBytes ?? 0
        let used = total > 0 ? MSDFmt.bytes(total - (s?.storage?.freeBytes ?? 0)).split(separator: " ").map(String.init) : []
        let storageSub = [total > 0 ? "av \(MSDFmt.bytes(total))" : nil, "\(MSDFmt.int(s?.files ?? 0)) filer"]
            .compactMap { $0 }.joined(separator: " · ")
        return Grid(horizontalSpacing: 12, verticalSpacing: 12) {
            GridRow {
                MSDStat(label: "Aktive strømmer", value: "\(s?.activeStreams ?? 0)",
                        sub: (s?.transcodes ?? 0) > 0 ? "\(s?.transcodes ?? 0) transkoder" : "ingen transkoding")
                MSDStat(label: "Utgående nå", value: MSDFmt.num(s?.outMbps ?? 0, digits: 2), unit: "Mbps", sub: "video, direkte og nedlasting")
                MSDStat(label: "Profiler · 24 t", value: "\(s?.profiles24h ?? 0)", unit: "/ \(s?.users ?? 0)", sub: "har spilt noe")
            }
            GridRow {
                MSDStat(label: "Filmer", value: MSDFmt.int(s?.movies ?? 0), sub: "\(MSDFmt.int(s?.movieFiles ?? 0)) filer")
                MSDStat(label: "Serier", value: MSDFmt.int(s?.shows ?? 0), sub: "\(MSDFmt.int(s?.episodes ?? 0)) episoder")
                MSDStat(label: "Lagring", value: used.first ?? "–", unit: used.count > 1 ? used[1] : nil, sub: storageSub)
            }
        }
    }

    // `.a-strip`: versjon, oppetid, database, motor, maskinvare og feil.
    private func strip(_ d: MSDOverview) -> some View {
        let sys = d.system
        let engineOK = sys?.engine?.mode == "builtin" || sys?.engine?.ready == true
        let hardware = sys?.hardware ?? "none"
        let load = sys?.load
        let errors = sys?.errors24h ?? 0
        return VStack(spacing: 0) {
            HStack(spacing: 0) {
                MSDStripItem(label: "Versjon") {
                    Text([sys?.version ?? "–", sys?.sha].compactMap { $0 }.joined(separator: " · ")).font(.webMono(WebUI.fsSmall))
                }
                MSDStripItem(label: "Oppetid", leadingLine: true) {
                    Text(MSDFmt.duration(sys?.uptimeSec)).font(.webMono(WebUI.fsSmall))
                }
                MSDStripItem(label: "Database", leadingLine: true) {
                    MacDot(tone: sys?.db?.ok == true ? .green : .red)
                    Text(sys?.db?.ok == true ? "OK" : "Feil")
                    if let ping = sys?.db?.pingMs {
                        Text("\(MSDFmt.num(ping, digits: 2, minDigits: 2)) ms").font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                    }
                }
            }
            Rectangle().fill(WebUI.line).frame(height: 1)
            HStack(spacing: 0) {
                MSDStripItem(label: "Motor") {
                    MacDot(tone: engineOK ? .green : .red)
                    Text(sys?.engine?.mode == "jellyfin" ? "Jellyfin \(sys?.engine?.ready == true ? "OK" : "feil")" : "Innebygd")
                }
                MSDStripItem(label: "Maskinvare", leadingLine: true) {
                    Image(systemName: "cpu").font(.system(size: 13)).foregroundStyle(WebUI.text2)
                    Text(hardware == "none" ? "Prosessor" : "\(hardware.uppercased())\(sys?.hwEncoding == true ? "" : " · dekoding")")
                }
                .help("Skjold bruker \(MSDFmt.num(load?.processCpuPct ?? 0, digits: 1)) % CPU · last \(MSDFmt.num(load?.loadPct ?? 0, digits: 1)) % av \(load?.cores ?? 0) kjerner")
                MSDStripItem(label: "Feil · 24 t", leadingLine: true) {
                    Button { router.go(.settings(.logger)) } label: {
                        HStack(spacing: 6) {
                            Text("\(errors)").font(.webMono(WebUI.fsSmall)).foregroundStyle(errors > 0 ? WebUI.danger : WebUI.text)
                            Text("+ \(sys?.warnings24h ?? 0) advarsler").foregroundStyle(WebUI.text2)
                        }
                        .contentShape(Rectangle())
                    }
                    .skjoldPlainButton()
                }
            }
        }
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `StripItem`: liten mono-etikett over verdien.
private struct MSDStripItem<Value: View>: View {
    let label: String
    var leadingLine = false
    @ViewBuilder var value: Value

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label)
                .font(.webMono(WebUI.fsMicro))
                .tracking(1.2)
                .textCase(.uppercase)
                .foregroundStyle(WebUI.text3)
            HStack(spacing: 7) { value }
                .font(.web(WebUI.fsControl))
                .lineLimit(1)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .leading) {
            if leadingLine { Rectangle().fill(WebUI.line).frame(width: 1) }
        }
    }
}

// MARK: - Aktivitet

struct MSDActivityPage: View {
    @Environment(AppModel.self) private var model
    @State private var sessions: [MSDLiveSession]?
    @State private var sessionsError: String?
    @State private var tasks: [MSDTask]?
    @State private var tasksError: String?

    var body: some View {
        MacSettingsPageLayout(page: .aktivitet) {
            Button { Task { await load() } } label: { Label("Oppdater", systemImage: "arrow.clockwise") }
                .buttonStyle(.web)
        } content: {
            MSDSection(title: "Spilles nå") {
                Text("\(sessions?.count ?? 0)").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            } content: {
                if let sessions {
                    if sessions.isEmpty {
                        MacSettingsEmpty(title: "Ingenting spilles akkurat nå")
                    } else {
                        ForEach(sessions) { s in
                            MSDSessionRow(session: s) { Task { await load() } }
                        }
                    }
                } else if let sessionsError {
                    MacSettingsEmpty(title: "Kunne ikke hente øktene", message: sessionsError)
                } else {
                    MSDSmallLoader()
                }
            }
            MacSettingsGroup(title: "Bakgrunnsoppgaver", description: "Skanninger, analyser, vedlikehold og konvertering for nedlasting.") {
                if let tasks {
                    if tasks.isEmpty {
                        MacSettingsEmpty(title: "Ingen oppgaver")
                    } else {
                        ForEach(tasks) { t in taskRow(t) }
                    }
                } else if let tasksError {
                    MacSettingsEmpty(title: "Kunne ikke hente oppgavene", message: tasksError)
                } else {
                    MSDSmallLoader()
                }
            }
        }
        .task {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private func load() async {
        do {
            sessions = try await model.api.msdSessions()
            sessionsError = nil
        } catch is CancellationError {
        } catch {
            if sessions == nil { sessionsError = error.localizedDescription }
        }
        do {
            tasks = try await model.api.msdTasks()
            tasksError = nil
        } catch is CancellationError {
        } catch {
            if tasks == nil { tasksError = error.localizedDescription }
        }
    }

    private static func status(_ s: String?) -> (String, MacAPill.Tone) {
        switch s {
        case "queued": ("I kø", .plain)
        case "pending": ("Venter", .plain)
        case "running": ("Kjører", .gold)
        case "completed", "done": ("Fullført", .green)
        case "failed": ("Feilet", .red)
        case "cancelled": ("Avbrutt", .plain)
        default: (s ?? "", .plain)
        }
    }

    private func taskRow(_ t: MSDTask) -> some View {
        let running = t.status == "running"
        let pct = Int(((t.progress ?? 0) * 100).rounded())
        let st = Self.status(t.status)
        return HStack(alignment: .center, spacing: 24) {
            VStack(alignment: .leading, spacing: 4) {
                Text(t.title ?? t.label ?? "Oppgave").font(.web(WebUI.fsBody, .medium))
                Text(t.startedAt.flatMap { MSDFmt.relative($0) }.map { "startet \($0)" } ?? "ikke startet")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                if running { MSDProgressBar(fraction: t.progress ?? 0).padding(.top, 6) }
            }
            Spacer(minLength: 0)
            if running {
                Text("\(pct) %").font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            }
            MacAPill(text: st.0, tone: st.1)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(minHeight: 64)
    }
}

// MARK: - Felles: en avspilling (SessionRow)

/// `.a-session`: plakat, tittel, hvem og hvor, metodepillene, framdrift og «Stopp».
struct MSDSessionRow: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let session: MSDLiveSession
    let onStopped: () -> Void
    @State private var confirm = false
    @State private var busy = false

    var body: some View {
        let s = session
        HStack(alignment: .center, spacing: 14) {
            MacArtwork(url: s.itemId.flatMap { model.api.imageURL("/api/images/items/\($0)/poster", width: 120) },
                       showsTitle: false)
                .frame(width: 52, height: 74)
            VStack(alignment: .leading, spacing: 0) {
                Text(s.title ?? "Ukjent tittel").font(.web(WebUI.fsBody, .medium)).lineLimit(1)
                MacSettingsFlow(spacing: 6) {
                    HStack(spacing: 4) {
                        Image(systemName: "person").font(.system(size: 11))
                        Text(s.user ?? "–")
                    }
                    Text("·")
                    Text(s.device ?? "–")
                    if s.remote == true { MacAPill(text: "Utenfra", tone: .blue) }
                    MacAPill(text: MSDMethod.label(s.method), tone: MSDMethod.tone(s.method))
                    if let hw = s.hw { MacAPill(text: hw == "hw" ? "HW" : hw == "hw-decode" ? "HW-dekoding" : "SW", mono: true) }
                    if let bitrate = s.bitrate, bitrate > 0 { MacAPill(text: "\(MSDFmt.num(bitrate / 1e6, digits: 1)) Mbps", mono: true) }
                    if let q = s.quality, q != "original" { MacAPill(text: q, mono: true) }
                    if s.throttled == true { MacAPill(text: "Strupet", tone: .amber) }
                    if s.paused == true { MacAPill(text: "Pause") }
                }
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
                .padding(.top, 6)
                MSDProgressBar(fraction: s.progress ?? 0)
                    .padding(.top, 10)
                    .accessibilityLabel("Framdrift \(Int(((s.progress ?? 0) * 100).rounded())) %")
                HStack(spacing: 6) {
                    Text("\(MSDFmt.clock(s.position)) / \(MSDFmt.clock(s.duration))").font(.webMono(WebUI.fsCaption))
                    if let reasons = s.reasons, !reasons.isEmpty {
                        Text("· \(reasons.joined(separator: ", "))").foregroundStyle(WebUI.text3).lineLimit(1)
                    }
                }
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text2)
                .padding(.top, 6)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button { confirm = true } label: { Label("Stopp", systemImage: "stop.fill") }
                .buttonStyle(.webSmallDanger)
                .disabled(busy)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .confirmationDialog("Stoppe «\(s.title ?? "avspillingen")» for \(s.user ?? "brukeren")?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Stopp", role: .destructive) { Task { await stop() } }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private func stop() async {
        busy = true
        defer { busy = false }
        do {
            try await model.api.msdStopSession(session.id)
            router.show("Avspillingen er stoppet", tone: .success)
            onStopped()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Felles byggeklosser

/// Formatering som `fmtBytes`, `fmtDuration`, `fmtClock`, `formatDateTime` og `formatRelative` på web.
enum MSDFmt {
    static let locale = Locale(identifier: "nb_NO")

    static func num(_ n: Double, digits: Int = 0, minDigits: Int = 0) -> String {
        n.formatted(.number.locale(locale).precision(.fractionLength(minDigits...max(minDigits, digits))))
    }

    static func int(_ n: Int) -> String {
        n.formatted(.number.locale(locale))
    }

    /// 1 234 567 890 → «1,2 GB» (tusen som grunntall, som på web).
    static func bytes(_ n: Double?, digits: Int = 1) -> String {
        guard let n else { return "–" }
        let units = ["B", "KB", "MB", "GB", "TB", "PB"]
        var v = n
        var i = 0
        while v >= 1000 && i < units.count - 1 {
            v /= 1000
            i += 1
        }
        return "\(num(v, digits: i == 0 ? 0 : digits)) \(units[i])"
    }

    /// 3725 → «1 t 2 min», 90 000 → «1 d 1 t».
    static func duration(_ sec: Double?) -> String {
        guard let sec, sec.isFinite else { return "–" }
        let s = max(0, Int(sec.rounded()))
        let h = s / 3600
        let m = (s % 3600) / 60
        if h >= 24 { return "\(h / 24) d \(h % 24) t" }
        if h > 0 { return "\(h) t \(m) min" }
        if m > 0 { return "\(m) min" }
        return "\(s) s"
    }

    /// 3725 → «1:02:05», 125 → «2:05».
    static func clock(_ sec: Double?) -> String {
        let s = max(0, Int((sec ?? 0).isFinite ? (sec ?? 0) : 0))
        let h = s / 3600
        let m = (s % 3600) / 60
        let r = s % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, r) : String(format: "%d:%02d", m, r)
    }

    static func date(_ iso: String?) -> Date? {
        iso.flatMap { MacRelative.parse($0) }
    }

    private static let time: DateFormatter = {
        let f = DateFormatter()
        f.locale = locale
        f.dateFormat = "HH:mm"
        return f
    }()

    private static let dayMonthFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = locale
        f.setLocalizedDateFormatFromTemplate("dMMM")
        return f
    }()

    static func timeOfDay(_ d: Date) -> String { time.string(from: d) }
    static func dayMonth(_ d: Date) -> String { dayMonthFormatter.string(from: d) }

    /// «12. des. 14:03» (`formatDateTime`).
    static func dateTime(_ iso: String?) -> String {
        guard let d = date(iso) else { return "–" }
        return "\(dayMonth(d)) \(timeOfDay(d))"
    }

    /// «for 5 minutter siden» (`formatRelative`).
    static func relative(_ iso: String) -> String? {
        guard let d = date(iso) else { return nil }
        let diff = Date().timeIntervalSince(d)
        if abs(diff) < 60 { return "akkurat nå" }
        let f = RelativeDateTimeFormatter()
        f.locale = locale
        f.dateTimeStyle = .named
        f.unitsStyle = .full
        var c = DateComponents()
        if abs(diff) < 3600 {
            c.minute = -Int((diff / 60).rounded())
        } else if abs(diff) < 86400 {
            c.hour = -Int((diff / 3600).rounded())
        } else {
            c.day = -Int((diff / 86400).rounded())
        }
        return f.localizedString(from: c)
    }

    /// «1 film» / «3 filmer».
    static func plural(_ n: Int, _ one: String, _ many: String) -> String {
        "\(int(n)) \(n == 1 ? one : many)"
    }
}

/// `METHOD_LABEL` og `METHOD_TONE`.
enum MSDMethod {
    static func label(_ m: String?) -> String {
        switch m {
        case "direct": "Direkte"
        case "remux": "Remuks"
        case "transcode": "Transkoding"
        default: m ?? "–"
        }
    }

    static func tone(_ m: String?) -> MacAPill.Tone {
        switch m {
        case "direct": .green
        case "remux": .blue
        case "transcode": .gold
        default: .plain
        }
    }
}

/// Lenker fra serveren (`href` i «Trenger oppmerksomhet»): innstillingssider og titler åpnes i appen, resten i nettleseren.
enum MSDNav {
    @MainActor
    static func open(_ href: String, router: MacRouter, model: AppModel, openURL: OpenURLAction) {
        let parts = href.split(separator: "?", maxSplits: 1).map(String.init)
        let path = parts.first ?? href
        let query = parts.count > 1
            ? (URLComponents(string: "?" + parts[1])?.queryItems ?? [])
            : []
        if path.hasPrefix("/settings/") {
            let sub = String(path.dropFirst("/settings/".count))
            if let page = MacSettingsPage.allCases.first(where: { $0.webPath == sub }) {
                router.openSettings(page, query: query)
                return
            }
        }
        if path.hasPrefix("/item/") {
            router.open(item: String(path.dropFirst("/item/".count)))
            return
        }
        if let url = URL(string:href), url.scheme=="https", url.host != model.api.baseURL.host { openURL(url) }
        else {router.show("Ukjent snarvei på serveren",tone:.error)}
    }
}

/// `Section` med en vilkårlig visning til høyre (lenke, segmenter, knapp). Uten `plain` ligger innholdet i et kort
/// med rader skilt av tynne linjer, som `MacSettingsGroup`.
struct MSDSection<Aside: View, Content: View>: View {
    var title: String? = nil
    var description: String? = nil
    var plain = false
    @ViewBuilder var aside: Aside
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .lastTextBaseline, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    if let title {
                        Text(title).font(.web(WebUI.fsSmall, .semibold)).tracking(0.3).foregroundStyle(WebUI.text2)
                    }
                    if let description {
                        Text(description)
                            .font(.web(WebUI.fsSmall))
                            .foregroundStyle(WebUI.text3)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                Spacer(minLength: 8)
                aside
            }
            .padding(.horizontal, 4)
            if plain {
                content
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    _VariadicView.Tree(MSDDividedLayout()) { content }
                }
                .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
                .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
            }
        }
    }
}

extension MSDSection where Aside == EmptyView {
    init(title: String? = nil, description: String? = nil, plain: Bool = false, @ViewBuilder content: () -> Content) {
        self.init(title: title, description: description, plain: plain, aside: { EmptyView() }, content: content)
    }
}

private struct MSDDividedLayout: _VariadicView_MultiViewRoot {
    func body(children: _VariadicView.Children) -> some View {
        let last = children.last?.id
        ForEach(children) { child in
            child
            if child.id != last {
                Rectangle().fill(WebUI.line).frame(height: 1)
            }
        }
    }
}

/// `.a-card`: flate med tynn kant.
struct MSDCard<Content: View>: View {
    var padding: CGFloat = 20
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) { content }
            .padding(.horizontal, padding)
            .padding(.vertical, 18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `.a-card__head`: tittel til venstre, liten mono-verdi til høyre.
struct MSDCardHead: View {
    let title: String
    var value: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            Text(title).font(.web(WebUI.fsBody, .semibold))
            Spacer(minLength: 8)
            if let value {
                Text(value).font(.webMono(WebUI.fsCaption)).foregroundStyle(WebUI.text2).lineLimit(1)
            }
        }
    }
}

/// `.a-stat`: mono-etikett, stort tall med liten enhet og en linje under.
struct MSDStat: View {
    let label: String
    let value: String
    var unit: String? = nil
    var sub: String? = nil
    var hero = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(label)
                .font(.webMono(WebUI.fsLabel))
                .tracking(1.3)
                .textCase(.uppercase)
                .foregroundStyle(hero ? WebUI.accent : WebUI.text3)
                .lineLimit(1)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(value).font(.webMono(WebUI.fsTitle)).tracking(-0.5)
                if let unit {
                    Text(unit).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                }
            }
            .lineLimit(1)
            .padding(.top, 10)
            if let sub {
                Text(sub).font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text2).lineLimit(1).padding(.top, 4)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous)
            .strokeBorder(hero ? WebUI.accentBase.opacity(0.35) : WebUI.line, lineWidth: 1))
    }
}

/// `.a-progress`: 4 pt høy, gull fyll.
struct MSDProgressBar: View {
    let fraction: Double
    var color: Color = WebUI.accentBase

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(WebUI.surface3)
                Capsule().fill(color).frame(width: geo.size.width * min(1, max(0, fraction)))
            }
        }
        .frame(height: 4)
    }
}

/// `.a-link`: aksentfarget tekst som knapp.
struct MSDLinkButton: View {
    let title: String
    var size: CGFloat = WebUI.fsSmall
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.web(size, .medium))
                .foregroundStyle(WebUI.accent)
                .underline(hovering)
                .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .onHover { hovering = $0 }
    }
}

/// Liten lasteindikator inne i et kort.
struct MSDSmallLoader: View {
    var body: some View {
        ProgressView()
            .controlSize(.small)
            .tint(WebUI.text2)
            .frame(maxWidth: .infinity, minHeight: 80)
    }
}

/// `Note`: farget boks med tekst og en valgfri knapp til høyre.
struct MSDNote<Action: View>: View {
    enum Tone { case amber, red, blue }
    var tone: Tone = .amber
    let text: String
    @ViewBuilder var action: Action

    private var color: Color {
        switch tone {
        case .amber: WebUI.warning
        case .red: WebUI.danger
        case .blue: WebUI.info
        }
    }

    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            Image(systemName: tone == .blue ? "info.circle" : "exclamationmark.triangle")
                .font(.system(size: 14))
                .foregroundStyle(color)
            Text(text)
                .font(.web(WebUI.fsSmall))
                .foregroundStyle(WebUI.text)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
            Spacer(minLength: 0)
            action
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(color.opacity(0.1)))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(color.opacity(0.3), lineWidth: 1))
    }
}

extension MSDNote where Action == EmptyView {
    init(tone: Tone = .amber, text: String) {
        self.init(tone: tone, text: text) { EmptyView() }
    }
}

/// `HwFallbackNote`: maskinvarekoding feilet – med «Slå på maskinvarekoding igjen».
struct MSDHwFallbackNote: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let reason: String?
    let since: String?
    var onDone: () -> Void = {}
    @State private var busy = false
    @State private var done = false

    var body: some View {
        if !done {
            MSDNote(tone: .amber, text: text) {
                Button(busy ? "Slår på …" : "Slå på maskinvarekoding igjen") { Task { await reset() } }
                    .buttonStyle(.webSmallPrimary)
                    .disabled(busy)
            }
        }
    }

    private var text: String {
        var t = "Maskinvarekoding feilet, så serveren koder nå med prosessoren\(since.map { " (siden \(MacAgo.text($0)))" } ?? "")."
        if let reason, !reason.isEmpty { t += " Årsak: \(reason)" }
        return t
    }

    private func reset() async {
        busy = true
        defer { busy = false }
        do {
            if let failure = try await model.api.msdResetHwFallback() {
                router.show("Slått på, men overføringen til Jellyfin feilet: \(failure)", tone: .error)
            } else {
                router.show("Maskinvarekoding er slått på igjen", tone: .success)
            }
            done = true
            onDone()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

/// Initialer på en farget flate (`Initials` på web: hsl(hue 32 % 28 %)).
struct MSDInitials: View {
    let name: String
    var size: CGFloat = 40
    var round = false

    var body: some View {
        let initials = name
            .split(whereSeparator: { " ._-".contains($0) })
            .prefix(2)
            .compactMap { $0.first.map { String($0).uppercased() } }
            .joined()
        let shape = RoundedRectangle(cornerRadius: round ? size / 2 : WebUI.rSM, style: .continuous)
        Text(initials.isEmpty ? "?" : initials)
            .font(.system(size: size * 0.36, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(shape.fill(Color(hue: Self.hue(name) / 360, saturation: 0.485, brightness: 0.37)))
            .accessibilityHidden(true)
    }

    private static func hue(_ text: String) -> Double {
        var h = 0
        for c in text.unicodeScalars { h = (h * 31 + Int(c.value)) % 360 }
        return Double(h)
    }
}

// MARK: - Linjediagram (LineChart)

/// `LineChart` på web: én serie i gull med fyll under, tre verdier på y-aksen, siktelinje med verdi ved pekeren og
/// «Vis som tabell».
struct MSDLineChart: View {
    struct Point: Identifiable {
        let id: Int
        let date: Date
        let value: Double
    }

    let label: String
    let points: [Point]
    let format: (Double) -> String
    let timeFormat: (Date) -> String
    @State private var hover: Int?
    @State private var table = false

    init(label: String, points: [(String, Double)], format: @escaping (Double) -> String, timeFormat: @escaping (Date) -> String) {
        self.label = label
        self.points = points.enumerated().compactMap { i, p in
            MSDFmt.date(p.0).map { Point(id: i, date: $0, value: p.1) }
        }
        self.format = format
        self.timeFormat = timeFormat
    }

    private var maxValue: Double { max(1, points.map(\.value).max() ?? 0) }

    private var niceMax: Double {
        let p = pow(10, floor(log10(maxValue)))
        let n = ceil(maxValue / p)
        return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
    }

    /// Like etiketter (0,5 og 1 strøm blir begge «1») – behold bare den øverste.
    private var ticks: [Double] {
        let all = [0, niceMax / 2, niceMax]
        return all.enumerated().filter { i, t in !all[(i + 1)...].contains { format($0) == format(t) } }.map(\.element)
    }

    private var xTicks: [Date] {
        guard points.count > 1 else { return points.map(\.date) }
        return [points[0].date, points[(points.count - 1) / 2].date, points[points.count - 1].date]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if table {
                tableView
            } else {
                chart
            }
            MSDLinkButton(title: table ? "Vis som graf" : "Vis som tabell", size: WebUI.fsCaption) { table.toggle() }
        }
    }

    private var chart: some View {
        Chart {
            ForEach(points) { p in
                AreaMark(x: .value("Tid", p.date), y: .value(label, p.value))
                    .foregroundStyle(LinearGradient(colors: [WebUI.accentBase.opacity(0.28), WebUI.accentBase.opacity(0)],
                                                    startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Tid", p.date), y: .value(label, p.value))
                    .foregroundStyle(WebUI.accentBase)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineJoin: .round))
            }
            if let hover, points.indices.contains(hover) {
                let p = points[hover]
                RuleMark(x: .value("Tid", p.date))
                    .foregroundStyle(Color.white.opacity(0.25))
                    .lineStyle(StrokeStyle(lineWidth: 1))
                PointMark(x: .value("Tid", p.date), y: .value(label, p.value))
                    .foregroundStyle(WebUI.accentBase)
                    .symbolSize(70)
                    .annotation(position: .top, spacing: 8, overflowResolution: .init(x: .fit(to: .chart), y: .disabled)) {
                        MSDTooltip {
                            HStack(spacing: 4) {
                                Text(timeFormat(p.date)).foregroundStyle(WebUI.text2)
                                Text("·").foregroundStyle(WebUI.text2)
                                Text(format(p.value)).font(.webMono(WebUI.fsCaption))
                            }
                        }
                    }
            }
        }
        .chartYScale(domain: 0...niceMax)
        .chartYAxis {
            AxisMarks(position: .leading, values: ticks) { value in
                AxisGridLine().foregroundStyle(WebUI.line)
                AxisValueLabel {
                    if let v = value.as(Double.self) {
                        Text(format(v)).font(.webMono(WebUI.fsMicro)).foregroundStyle(WebUI.text3)
                    }
                }
            }
        }
        .chartXAxis {
            AxisMarks(values: xTicks) { value in
                AxisValueLabel {
                    if let d = value.as(Date.self) {
                        Text(timeFormat(d)).font(.webMono(WebUI.fsMicro)).foregroundStyle(WebUI.text3)
                    }
                }
            }
        }
        .chartOverlay { proxy in
            GeometryReader { geo in
                Rectangle()
                    .fill(Color.clear)
                    .contentShape(Rectangle())
                    .onContinuousHover { phase in
                        switch phase {
                        case .active(let location):
                            guard let frame = proxy.plotFrame else { return }
                            let x = location.x - geo[frame].origin.x
                            guard let date: Date = proxy.value(atX: x) else { return }
                            hover = nearest(date)
                        case .ended:
                            hover = nil
                        }
                    }
            }
        }
        .frame(height: 180)
        .accessibilityLabel("\(label), høyeste verdi \(format(points.map(\.value).max() ?? 0))")
    }

    private func nearest(_ date: Date) -> Int? {
        points.min { abs($0.date.timeIntervalSince(date)) < abs($1.date.timeIntervalSince(date)) }?.id
    }

    private var tableView: some View {
        let rows = points.filter { $0.value > 0 }
        return ScrollView {
            Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
                GridRow {
                    MSDTableHead("Tid")
                    MSDTableHead(label)
                }
                Rectangle().fill(WebUI.line).frame(height: 1)
                ForEach(rows) { p in
                    GridRow {
                        Text(timeFormat(p.date)).font(.webMono(WebUI.fsSmall)).padding(.horizontal, 16).padding(.vertical, 8)
                        Text(format(p.value)).font(.webMono(WebUI.fsSmall)).padding(.horizontal, 16).padding(.vertical, 8)
                    }
                    if p.id != rows.last?.id { Rectangle().fill(WebUI.line).frame(height: 1) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(height: 200)
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `.a-chart__tip` / `.st-tip`: liten mørk boble.
struct MSDTooltip<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 4) { content }
            .font(.web(WebUI.fsCaption))
            .foregroundStyle(WebUI.text)
            .padding(.horizontal, 9)
            .padding(.vertical, 6)
            .fixedSize()
            .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(Color(macHex: 0x1F1F23)))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).strokeBorder(WebUI.lineStrong, lineWidth: 1))
            .shadow(color: .black.opacity(0.45), radius: 11, y: 8)
    }
}

/// `.atable th`: mono-versaler.
struct MSDTableHead: View {
    let text: String
    var trailing = false

    init(_ text: String, trailing: Bool = false) {
        self.text = text
        self.trailing = trailing
    }

    var body: some View {
        Text(text)
            .font(.webMono(WebUI.fsLabel))
            .tracking(1.3)
            .textCase(.uppercase)
            .foregroundStyle(WebUI.text3)
            .lineLimit(1)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: trailing ? .trailing : .leading)
    }
}
#endif
