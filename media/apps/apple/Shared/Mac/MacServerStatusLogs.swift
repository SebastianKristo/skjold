#if os(macOS)
import SwiftUI
import AppKit

// Status › Historikk, Forespørsler og Logger og varsler på Mac, som HistoryPage, RequestsPage og LogsPage i
// web/src/pages/settings/StatusPages.tsx. Felles byggeklosser (MSDSection, MSDStat, MSDFmt …) i MacServerStatus.swift.

// MARK: - API

/// En avsluttet avspilling (`HistoryRow`; `ffmpegLog` bare fra `GET /api/admin/history/:id`).
struct MSDHistoryRow: Decodable, Identifiable, Sendable {
    var id: String
    var userId: String?
    var username: String?
    var device: String?
    var itemId: String?
    var title: String?
    var method: String?
    var quality: String?
    var watchSec: Double?
    var duration: Double?
    var position: Double?
    var status: String?
    var startedAt: String?
    var endedAt: String?
    var hasLog: Bool?
    var engine: String?
    var remote: Bool?
    var ip: String?
    var endReason: String?
    var ffmpegLog: String?
}

/// `GET /api/admin/history`
struct MSDHistoryResponse: Decodable, Sendable {
    struct User: Decodable, Sendable { var id: String; var username: String? }
    var total: Int?
    var completed: Int?
    var partial: Int?
    var rows: [MSDHistoryRow]?
    var devices: [String]?
    var users: [User]?
}

/// En forespørsel (`ArrRequest` i web/src/api/arr.ts).
struct MSDRequest: Decodable, Identifiable, Sendable {
    var id: String
    var kind: String?
    var username: String?
    var title: String?
    var year: Int?
    var posterUrl: String?
    var status: String?
    var createdAt: String?
    var decidedBy: String?
    var message: String?
    var summary: String?
    var error: String?
}

/// Et varsel (`GET /api/admin/alerts`).
struct MSDAlert: Decodable, Identifiable, Sendable {
    var id: String
    var level: String
    var source: String
    var message: String
    var lastAt: String?
    var count: Int
    var action: String?

    private struct Extra: Decodable { var action: String? }
    enum CodingKeys: String, CodingKey { case id, level, source, message, lastAt, at, count, data }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        if let n: Int = c.optional(.id) { id = String(n) } else { id = c.value(.id, UUID().uuidString) }
        level = c.value(.level, "warning")
        source = c.value(.source, "")
        message = c.value(.message, "")
        lastAt = c.optional(.lastAt) ?? c.optional(.at)
        count = c.value(.count, 1)
        action = (c.optional(.data) as Extra?)?.action
    }
}

struct MSDAlertsResponse: Decodable, Sendable {
    var alerts: [MSDAlert]
    var errors: Int
    var warnings: Int

    enum CodingKeys: String, CodingKey { case alerts, errors, warnings }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        alerts = (c.value(.alerts, [Lenient<MSDAlert>]())).compactMap(\.value)
        errors = c.value(.errors, 0)
        warnings = c.value(.warnings, 0)
    }
}

/// En linje i serverloggen (`GET /api/admin/logs`).
struct MSDLogLine: Decodable, Identifiable, Sendable {
    var seq: Int
    var time: String?
    var level: String?
    var source: String?
    var msg: String?
    var id: Int { seq }
}

struct MSDLogsResponse: Decodable, Sendable {
    var lines: [MSDLogLine]?
    var lastSeq: Int?
}

/// Bare `arr` fra `GET /api/system/info` (er Sonarr eller Radarr satt opp?).
private struct MSDSystemArr: Decodable {
    struct Arr: Decodable { var sonarr: Bool?; var radarr: Bool? }
    var arr: Arr?
}

private struct MSDDeclineBody: Encodable { var message: String? }
private struct MSDEmptyBody: Encodable {}

extension APIClient {
    func msdHistory(_ query: [URLQueryItem]) async throws -> MSDHistoryResponse {
        try await get("/api/admin/history", query: query)
    }

    func msdHistoryEntry(_ id: String) async throws -> MSDHistoryRow {
        try await get("/api/admin/history/\(APIClient.pathComponent(id))")
    }

    func msdRequests(status: String?) async throws -> [MSDRequest] {
        let list: LenientList<MSDRequest> = try await get("/api/arr/requests",
                                                          query: status.map { [URLQueryItem(name: "status", value: $0)] } ?? [])
        return list.values
    }

    func msdApproveRequest(_ id: String) async throws -> MSDRequest {
        try await send("POST", "/api/arr/requests/\(APIClient.pathComponent(id))/approve", body: MSDEmptyBody())
    }

    func msdDeclineRequest(_ id: String, message: String?) async throws {
        try await perform("POST", "/api/arr/requests/\(APIClient.pathComponent(id))/decline", body: MSDDeclineBody(message: message))
    }

    func msdDeleteRequest(_ id: String) async throws {
        try await perform("DELETE", "/api/arr/requests/\(APIClient.pathComponent(id))")
    }

    /// Er Sonarr eller Radarr satt opp?
    func msdArrConfigured() async -> Bool {
        guard let info: MSDSystemArr = try? await get("/api/system/info") else { return true }
        return info.arr?.sonarr == true || info.arr?.radarr == true
    }

    func msdAlerts(level: String?) async throws -> MSDAlertsResponse {
        try await get("/api/admin/alerts", query: level.map { [URLQueryItem(name: "level", value: $0)] } ?? [])
    }

    func msdClearAlerts() async throws {
        try await perform("DELETE", "/api/admin/alerts")
    }

    func msdLogs(level: String, q: String, after: Int) async throws -> MSDLogsResponse {
        var query = [URLQueryItem(name: "level", value: level)]
        if !q.isEmpty { query.append(URLQueryItem(name: "q", value: q)) }
        if after > 0 { query.append(URLQueryItem(name: "after", value: String(after))) }
        return try await get("/api/admin/logs", query: query)
    }
}

// MARK: - Historikk

struct MSDHistoryPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var userId = ""
    @State private var device = ""
    @State private var status = ""
    @State private var itemId = ""
    @State private var itemTitle = ""
    @State private var offset = 0
    @State private var reload = 0
    @State private var data: MSDHistoryResponse?
    @State private var error: String?
    @State private var open: MSDHistoryRow?
    @State private var started = false

    private let limit = 25

    var body: some View {
        MacSettingsPageLayout(page: .historikk,
                              summary: itemId.isEmpty ? nil : "Avspillinger av «\(itemTitle.isEmpty ? "dette" : itemTitle)».") {
            if !userId.isEmpty || !device.isEmpty || !status.isEmpty || !itemId.isEmpty {
                Button("Nullstill filtre") {
                    userId = ""
                    device = ""
                    status = ""
                    itemId = ""
                    itemTitle = ""
                    router.settingsQuery = nil
                }
                .buttonStyle(.webGhost)
            }
            Button { reload += 1 } label: { Label("Oppdater", systemImage: "arrow.clockwise") }
                .buttonStyle(.web)
        } content: {
            filters
            HStack(spacing: 12) {
                MSDStat(label: "Avspillinger", value: data?.total.map(MSDFmt.int) ?? "–")
                MSDStat(label: "Fullført", value: data?.completed.map(MSDFmt.int) ?? "–")
                MSDStat(label: "Delvis", value: data?.partial.map(MSDFmt.int) ?? "–")
            }
            if let data {
                let rows = data.rows ?? []
                if rows.isEmpty {
                    MacSettingsGroup {
                        MacSettingsEmpty(title: "Ingen avspillinger ennå", message: "Avsluttede avspillinger vises her.")
                    }
                } else {
                    table(rows, total: data.total ?? rows.count)
                }
            } else if let error {
                WebErrorState(message: error) { reload += 1 }
            } else {
                WebLoader()
            }
        }
        .onAppear(perform: readQuery)
        .onDisappear {
            if router.settingsQuery?.page == .historikk { router.settingsQuery = nil }
        }
        .onChange(of: filterKey) { _, _ in offset = 0 }
        .task(id: "\(filterKey)|\(offset)|\(reload)") {
            guard started else { return }
            await load()
        }
        .sheet(item: $open) { row in
            MSDHistoryDialog(row: row) { open = nil }
                .environment(model)
                .environment(router)
        }
    }

    private var filterKey: String { "\(userId)|\(device)|\(status)|\(itemId)" }

    /// «Vis avspillingshistorikk» (`?item=&title=`) og Statistikk (`?bruker=`), som på web.
    private func readQuery() {
        if let query = router.settingsQuery, query.page == .historikk {
            for item in query.items {
                switch item.name {
                case "bruker": userId = item.value ?? ""
                case "item": itemId = item.value ?? ""
                case "title": itemTitle = item.value ?? ""
                default: break
                }
            }
        }
        started = true
    }

    private func load() async {
        var q: [URLQueryItem] = [URLQueryItem(name: "limit", value: String(limit)), URLQueryItem(name: "offset", value: String(offset))]
        if !userId.isEmpty { q.append(URLQueryItem(name: "userId", value: userId)) }
        if !device.isEmpty { q.append(URLQueryItem(name: "device", value: device)) }
        if !status.isEmpty { q.append(URLQueryItem(name: "status", value: status)) }
        if !itemId.isEmpty { q.append(URLQueryItem(name: "itemId", value: itemId)) }
        do {
            data = try await model.api.msdHistory(q)
            error = nil
        } catch is CancellationError {
        } catch {
            if data == nil { self.error = error.localizedDescription }
        }
    }

    private var filters: some View {
        let users = [(value: "", label: "Alle brukere")] + (data?.users ?? []).map { (value: $0.id, label: $0.username ?? $0.id) }
        let devices = [(value: "", label: "Alle enheter")] + (data?.devices ?? []).map { (value: $0, label: $0) }
        return HStack(spacing: 8) {
            WebSelect(label: "Bruker", value: $userId, options: users, minWidth: 170)
            WebSelect(label: "Enhet", value: $device, options: devices, minWidth: 170)
            WebSelect(label: "Status", value: $status, options: [("", "Alle"), ("completed", "Fullført"), ("partial", "Delvis")], minWidth: 170)
            Spacer(minLength: 0)
        }
    }

    private func cell<V: View>(_ content: V) -> some View {
        content
            .padding(.horizontal, 16)
            .padding(.vertical, 13)
    }

    private func table(_ rows: [MSDHistoryRow], total: Int) -> some View {
        VStack(spacing: 0) {
            Grid(alignment: .leading, horizontalSpacing: 0, verticalSpacing: 0) {
                GridRow {
                    MSDTableHead("Tittel")
                    MSDTableHead("Bruker")
                    MSDTableHead("Enhet")
                    MSDTableHead("Metode")
                    MSDTableHead("Sett")
                    MSDTableHead("Status")
                    MSDTableHead("Startet")
                    MSDTableHead("")
                }
                Rectangle().fill(WebUI.line).frame(height: 1)
                ForEach(rows) { r in
                    GridRow {
                        cell(Text(r.title ?? r.itemId ?? "–").lineLimit(1).frame(maxWidth: 280, alignment: .leading))
                        cell(Text(r.username ?? "–").lineLimit(1))
                        cell(HStack(spacing: 6) {
                            Text(r.device ?? "–").foregroundStyle(WebUI.text2).lineLimit(1)
                            if r.remote == true { MacAPill(text: "Utenfra", tone: .blue) }
                        })
                        cell(MacAPill(text: MSDMethod.label(r.method), tone: MSDMethod.tone(r.method)))
                        cell(HStack(spacing: 4) {
                            Text(MSDFmt.duration(r.watchSec)).font(.webMono(WebUI.fsSmall))
                            Text("/ \(MSDFmt.duration(r.duration))").font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text3)
                        }.lineLimit(1))
                        cell(MacAPill(text: r.status == "completed" ? "Fullført" : "Delvis", tone: r.status == "completed" ? .green : .plain))
                        cell(Text(MSDFmt.dateTime(r.startedAt)).foregroundStyle(WebUI.text2).lineLimit(1))
                        cell(MSDLinkButton(title: "Detaljer", size: WebUI.fsControl) { open = r })
                            .gridColumnAlignment(.trailing)
                    }
                    if r.id != rows.last?.id { Rectangle().fill(WebUI.line).frame(height: 1) }
                }
            }
            .font(.web(WebUI.fsControl))
            Rectangle().fill(WebUI.line).frame(height: 1)
            HStack {
                Text("\(offset + 1)–\(min(offset + limit, total)) av \(total)").font(.webMono(WebUI.fsSmall))
                Spacer()
                Button("Forrige") { offset = max(0, offset - limit) }.buttonStyle(.webSmall).disabled(offset == 0)
                Button("Neste") { offset += limit }.buttonStyle(.webSmall).disabled(offset + limit >= total)
            }
            .font(.web(WebUI.fsSmall))
            .foregroundStyle(WebUI.text2)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
        }
        .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(WebUI.surface2))
        .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
    }
}

/// `HistoryDrawer`: detaljene om én avspilling, og ffmpeg-loggen når den finnes.
private struct MSDHistoryDialog: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let row: MSDHistoryRow
    let close: () -> Void
    @State private var tab = "logg"
    @State private var entry: MSDHistoryRow?
    @State private var error: String?

    private static let ends: [String: String] = [
        "stop": "Spilleren ble lukket", "closed": "Spilleren ble lukket", "idle": "Ingen kontakt på 5 min",
        "restart": "Byttet kvalitet eller lydspor", "admin": "Stoppet av administrator",
    ]

    var body: some View {
        WebDialog(row.title ?? "Avspilling", systemImage: "calendar", width: tab == "ffmpeg" ? 820 : 520, onClose: close) {
            if row.hasLog == true {
                WebSeg(value: $tab, options: [("logg", "Detaljer"), ("ffmpeg", "FFmpeg-logg")])
            }
            if let error {
                WebErrorLine(text: error)
            } else if let entry {
                if tab == "logg" {
                    details(entry)
                } else if let log = entry.ffmpegLog, !log.isEmpty {
                    ScrollView {
                        Text(log)
                            .font(.webMono(WebUI.fsCaption, medium: false))
                            .foregroundStyle(WebUI.text)
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(12)
                    }
                    .frame(height: 460)
                    .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(Color(macHex: 0x09090A)))
                    .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
                } else {
                    MacSettingsEmpty(title: "Ingen ffmpeg-logg", message: "Direkte avspilling og Jellyfin-økter har ingen logg i Skjold.")
                }
            } else {
                MSDSmallLoader()
            }
        }
        .task {
            do {
                entry = try await model.api.msdHistoryEntry(row.id)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func details(_ e: MSDHistoryRow) -> some View {
        Grid(alignment: .leading, horizontalSpacing: 20, verticalSpacing: 10) {
            kv("Bruker") { Text(e.username ?? "–") }
            kv("Enhet") {
                Text(e.device ?? "–")
                if let ip = e.ip { Text("· \(ip)").font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text2) }
            }
            kv("Metode") {
                Text(MSDMethod.label(e.method))
                if let q = e.quality { MacAPill(text: q, mono: true) }
            }
            kv("Motor") { Text(e.engine == "jellyfin" ? "Jellyfin" : "Innebygd") }
            kv("Startet") { Text(MSDFmt.dateTime(e.startedAt)) }
            kv("Avsluttet") {
                Text(MSDFmt.dateTime(e.endedAt))
                Text("(\(MacAgo.text(e.endedAt)))").foregroundStyle(WebUI.text2)
            }
            kv("Sett") { Text("\(MSDFmt.duration(e.watchSec)) av \(MSDFmt.duration(e.duration))").font(.webMono(WebUI.fsSmall)) }
            kv("Siste posisjon") { Text(MSDFmt.duration(e.position)).font(.webMono(WebUI.fsSmall)) }
            kv("Status") { Text(e.status == "completed" ? "Fullført (merket som sett)" : "Delvis") }
            kv("Avslutning") { Text(Self.ends[e.endReason ?? ""] ?? e.endReason ?? "–") }
            kv("Element") {
                MSDLinkButton(title: "Åpne", size: WebUI.fsControl) {
                    if let id = e.itemId {
                        close()
                        router.open(item: id)
                    }
                }
            }
        }
        .font(.web(WebUI.fsControl))
    }

    private func kv<V: View>(_ label: String, @ViewBuilder _ value: () -> V) -> some View {
        GridRow(alignment: .firstTextBaseline) {
            Text(label).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
            HStack(spacing: 6) { value() }.textSelection(.enabled)
        }
    }
}

// MARK: - Forespørsler

struct MSDRequestsPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var filter = "pending"
    @State private var requests: [MSDRequest]?
    @State private var error: String?
    @State private var pending = 0
    @State private var arrOn = true
    @State private var busy: String?
    @State private var declining: MSDRequest?
    @State private var declineMessage = ""
    @State private var deleting: MSDRequest?
    @State private var reload = 0

    private var status: String? {
        switch filter {
        case "all": nil
        case "approved": "approved,done,failed"
        default: filter
        }
    }

    var body: some View {
        MacSettingsPageLayout(page: .foresporsler) {
            Button { router.go(.settings(.nedlastere)) } label: { Label("Nedlastere", systemImage: "gearshape") }
                .buttonStyle(.web)
        } content: {
            if !arrOn {
                MacSettingsGroup {
                    MacSettingsRow(title: "Sonarr og Radarr er ikke satt opp",
                                   detail: "Koble dem til for at brukerne skal kunne be om filmer og serier.") {
                        Button("Sett opp") { router.go(.settings(.nedlastere)) }.buttonStyle(.webPrimary)
                    }
                }
            }
            HStack {
                WebSeg(value: $filter, options: [
                    ("pending", pending > 0 ? "Ventende \(pending)" : "Ventende"),
                    ("approved", "Godkjent"), ("declined", "Avslått"), ("all", "Alle"),
                ])
                Spacer(minLength: 0)
            }
            if let requests {
                if requests.isEmpty {
                    MacSettingsGroup {
                        MacSettingsEmpty(title: filter == "pending" ? "Ingen ventende forespørsler" : "Ingen forespørsler",
                                         message: "Brukere ber om innhold fra «Søk og last ned».")
                    }
                } else {
                    MacSettingsGroup {
                        ForEach(requests) { r in row(r) }
                    }
                }
            } else if let error {
                WebErrorState(message: error) { reload += 1 }
            } else {
                WebLoader()
            }
        }
        .task { arrOn = await model.api.msdArrConfigured() }
        .task(id: "\(filter)|\(reload)") {
            requests = nil
            error = nil
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(15))
            }
        }
        .sheet(item: $declining) { r in
            declineDialog(r)
        }
        .confirmationDialog("Slette forespørselen om «\(deleting?.title ?? "")»?",
                            isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { r in
            Button("Slett", role: .destructive) { Task { await act(r, "delete") } }
            Button("Avbryt", role: .cancel) {}
        }
    }

    private func load() async {
        do {
            let api = model.api
            requests = try await api.msdRequests(status: status)
            pending = (try? await api.msdRequests(status: "pending"))?.count ?? pending
            error = nil
        } catch is CancellationError {
        } catch {
            if requests == nil { self.error = error.localizedDescription }
        }
    }

    private static func tone(_ s: String?) -> (String, MacAPill.Tone) {
        switch s {
        case "pending": ("Venter", .amber)
        case "approved": ("Godkjent", .blue)
        case "declined": ("Avslått", .red)
        case "done": ("Ferdig", .green)
        case "failed": ("Feilet", .red)
        default: (s ?? "", .plain)
        }
    }

    private func row(_ x: MSDRequest) -> some View {
        let st = Self.tone(x.status)
        let meta = "\(x.kind == "movie" ? "Film" : "Serie") · \(x.summary ?? "") · \(x.username ?? ""), \(MacAgo.text(x.createdAt))"
        return HStack(alignment: .center, spacing: 16) {
            MacArtwork(url: model.api.imageURL(x.posterUrl, width: 120), showsTitle: false)
                .frame(width: 40, height: 60)
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) {
                    Text(x.title ?? "").font(.web(WebUI.fsBody, .medium)).lineLimit(1)
                    if let year = x.year { Text("(\(String(year)))").foregroundStyle(WebUI.text3) }
                    MacAPill(text: st.0, tone: st.1)
                }
                Text(meta).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).lineLimit(2)
                if let note = x.message ?? x.decidedBy.map({ "av \($0)" }) {
                    Text(note).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            if ["pending", "failed", "declined"].contains(x.status ?? "") {
                Button { Task { await act(x, "approve") } } label: {
                    Label(x.status == "failed" ? "Prøv igjen" : "Godkjenn", systemImage: "checkmark")
                }
                .buttonStyle(.webSmallPrimary)
                .disabled(busy == x.id || !arrOn)
            }
            if x.status == "pending" {
                Button("Avslå") {
                    declineMessage = ""
                    declining = x
                }
                .buttonStyle(.webSmall)
                .disabled(busy == x.id)
            }
            WebIconButton(systemImage: "trash", label: "Slett forespørselen om \(x.title ?? "")", size: 32, iconSize: 13) { deleting = x }
                .disabled(busy == x.id)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
        .frame(minHeight: 64)
    }

    /// `window.prompt` på web: avslå med en valgfri melding til brukeren.
    private func declineDialog(_ r: MSDRequest) -> some View {
        WebDialog("Avslå «\(r.title ?? "")»?", systemImage: "xmark.circle", width: 460, onClose: { declining = nil }) {
            WebFieldGroup(label: "Melding til \(r.username ?? "brukeren") (valgfritt)") {
                WebTextField(label: "Melding", text: $declineMessage, width: nil) {
                    let req = r
                    declining = nil
                    Task { await act(req, "decline") }
                }
            }
        } footer: {
            Button("Avbryt") { declining = nil }.buttonStyle(.web)
            Button("Avslå") {
                let req = r
                declining = nil
                Task { await act(req, "decline") }
            }
            .buttonStyle(.webPrimary)
            .keyboardShortcut(.defaultAction)
        }
    }

    private func act(_ r: MSDRequest, _ what: String) async {
        deleting = nil
        busy = r.id
        defer { busy = nil }
        do {
            switch what {
            case "approve":
                let out = try await model.api.msdApproveRequest(r.id)
                if out.status == "failed" {
                    router.show(out.message ?? out.error ?? "Kunne ikke starte nedlastingen", tone: .error)
                } else {
                    router.show("«\(r.title ?? "")» er godkjent og lastes ned", tone: .success)
                }
            case "decline":
                let text = declineMessage.trimmingCharacters(in: .whitespacesAndNewlines)
                try await model.api.msdDeclineRequest(r.id, message: text.isEmpty ? nil : text)
                router.show("Forespørselen er avslått", tone: .success)
            default:
                try await model.api.msdDeleteRequest(r.id)
            }
            await load()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Logger og varsler

struct MSDLogsPage: View {
    @Environment(MacRouter.self) private var router
    @State private var view = "varsler"

    var body: some View {
        MacSettingsPageLayout(page: .logger) {
            WebSeg(value: $view, options: [("varsler", "Varsler"), ("serverlogg", "Serverlogg")])
        } content: {
            if view == "varsler" {
                MSDAlertsView()
            } else {
                MSDServerLogView()
            }
        }
        .onAppear {
            if let q = router.settingsQuery, q.page == .logger,
               q.items.contains(where: { $0.name == "vis" && $0.value == "serverlogg" }) {
                view = "serverlogg"
            }
        }
        .onDisappear {
            if router.settingsQuery?.page == .logger { router.settingsQuery = nil }
        }
    }
}

private struct MSDAlertsView: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var level = "all"
    @State private var data: MSDAlertsResponse?
    @State private var error: String?
    @State private var reload = 0
    @State private var system: MSDAdminSystem?

    private static let sources: [String: String] = [
        "scan": "Skanning", "task": "Oppgave", "ffmpeg": "ffmpeg", "cloud": "Skjold Cloud", "jellyfin": "Jellyfin",
        "maintenance": "Vedlikehold", "metadata": "Metadata", "server": "Server", "dvr": "Opptak",
    ]

    var body: some View {
        let items = data?.alerts ?? []
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                WebSeg(value: $level, options: [
                    ("all", "Alle"), ("error", "Feil \(data?.errors ?? 0)"), ("warning", "Advarsler \(data?.warnings ?? 0)"),
                ])
                Text("Tallene gjelder siste 24 timer").font(.web(WebUI.fsCaption)).foregroundStyle(WebUI.text3)
                Spacer(minLength: 0)
                Button("Fjern alle") { Task { await clear() } }
                    .buttonStyle(.webSmallGhost)
                    .disabled(items.isEmpty)
            }
            if data != nil {
                if items.isEmpty {
                    MacSettingsGroup {
                        MacSettingsEmpty(title: "Ingen varsler", message: "Alt ser bra ut.")
                    }
                } else {
                    let hwId = items.first(where: isHwAlert)?.id
                    MacSettingsGroup {
                        ForEach(items) { x in row(x, showHw: x.id == hwId) }
                    }
                }
            } else if let error {
                WebErrorState(message: error) { reload += 1 }
            } else {
                WebLoader()
            }
        }
        .task { system = try? await model.api.msdAdminSystem() }
        .task(id: "\(level)|\(reload)") {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(15))
            }
        }
    }

    /// Varselet om at maskinvarekodingen falt tilbake til prosessoren.
    private func isHwAlert(_ x: MSDAlert) -> Bool {
        x.action == "hw-fallback" || x.message.range(of: #"^Maskinvarekoding \(\w+\) feilet"#, options: .regularExpression) != nil
    }

    private func load() async {
        do {
            data = try await model.api.msdAlerts(level: level == "all" ? nil : level)
            error = nil
        } catch is CancellationError {
        } catch {
            if data == nil { self.error = error.localizedDescription }
        }
    }

    private func clear() async {
        do {
            try await model.api.msdClearAlerts()
            router.show("Varslene er fjernet", tone: .success)
            await load()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    private func row(_ x: MSDAlert, showHw: Bool) -> some View {
        HStack(alignment: .top, spacing: 16) {
            MacDot(tone: x.level == "error" ? .red : .amber).padding(.top, 6)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(x.message).font(.web(WebUI.fsBody)).fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                    if x.count > 1 { Text("×\(x.count)").font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text3) }
                }
                Text("\(x.level == "error" ? "Feil" : "Advarsel") · \(Self.sources[x.source] ?? x.source) · \(MSDFmt.dateTime(x.lastAt))")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                if showHw, let fallback = system?.hwFallback {
                    MSDHwFallbackNote(reason: fallback.reason, since: fallback.since).padding(.top, 8)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
        .frame(minHeight: 64)
    }
}

private struct MSDServerLogView: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var level = "info"
    @State private var q = ""
    @State private var lines: [MSDLogLine] = []
    @State private var follow = true
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                WebSelect(label: "Nivå", value: $level, options: [
                    ("debug", "Alt"), ("info", "Info og over"), ("warn", "Advarsler og feil"), ("error", "Bare feil"),
                ], minWidth: 170)
                WebTextField(label: "Filtrer loggen", text: $q, prompt: "Filtrer …", width: 240)
                HStack(spacing: 8) {
                    WebSwitch(isOn: $follow, label: "Følg med")
                    Text("Følg med").font(.web(WebUI.fsSmall))
                }
                .padding(.leading, 6)
                Spacer(minLength: 0)
                // Mac-appen har ikke tilgang til å lagre filer der du velger, så loggen kopieres i stedet for å lastes ned.
                Button { copy() } label: { Label("Kopier", systemImage: "doc.on.doc") }
                    .buttonStyle(.webSmall)
                    .disabled(lines.isEmpty)
            }
            if let error, lines.isEmpty {
                WebErrorState(message: error) { self.error = nil }
            } else {
                logBox
            }
        }
        .task(id: "\(level)|\(q)") {
            lines = []
            var last = 0
            while !Task.isCancelled {
                do {
                    let r = try await model.api.msdLogs(level: level, q: q, after: last)
                    if Task.isCancelled { return }
                    last = r.lastSeq ?? last
                    if let new = r.lines, !new.isEmpty { lines = Array((lines + new).suffix(1500)) }
                    error = nil
                } catch is CancellationError {
                    return
                } catch {
                    self.error = error.localizedDescription
                }
                try? await Task.sleep(for: .milliseconds(2500))
            }
        }
    }

    private var logBox: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    if lines.isEmpty {
                        Text("Ingen linjer ennå")
                            .font(.web(WebUI.fsControl))
                            .foregroundStyle(WebUI.text2)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 28)
                    }
                    ForEach(lines) { l in line(l).id(l.seq) }
                }
                .padding(.vertical, 12)
            }
            .frame(height: 560)
            .background(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).fill(Color(macHex: 0x09090A)))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: WebUI.rLG, style: .continuous))
            .onChange(of: lines.last?.seq) { _, last in
                if follow, let last { proxy.scrollTo(last, anchor: .bottom) }
            }
            .onChange(of: follow) { _, on in
                if on, let last = lines.last?.seq { proxy.scrollTo(last, anchor: .bottom) }
            }
        }
    }

    private func line(_ l: MSDLogLine) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(MSDFmt.date(l.time).map(MSDFmt.timeOfDay) ?? "").foregroundStyle(WebUI.text3).frame(width: 74, alignment: .leading)
            Text((l.level ?? "").uppercased()).foregroundStyle(color(l.level)).frame(width: 52, alignment: .leading)
            Text(l.source ?? "").foregroundStyle(WebUI.text2).lineLimit(1).frame(width: 92, alignment: .leading)
            Text(l.msg ?? "").foregroundStyle(WebUI.text).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled)
        }
        .font(.webMono(WebUI.fsCaption, medium: false))
        .padding(.horizontal, 16)
        .padding(.vertical, 1)
    }

    private func color(_ level: String?) -> Color {
        switch level {
        case "error": WebUI.danger
        case "warn": WebUI.warning
        case "info": WebUI.info
        default: WebUI.text3
        }
    }

    private func copy() {
        let text = lines.map { "\($0.time ?? "") \(($0.level ?? "").uppercased()) [\($0.source ?? "")] \($0.msg ?? "")" }.joined(separator: "\n")
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        router.show("Loggen er kopiert", tone: .success)
    }
}
#endif
