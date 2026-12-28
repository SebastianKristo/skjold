#if os(macOS)
import SwiftUI
import AppKit

// Server › Tillegg › Plex-synk på Mac, som web/src/pages/settings/PlexSyncPage.tsx (docs/PLEX-SYNK.md): koble til en
// Plex-server, koble Skjold-profiler til Plex-brukere og synk sett / ikke sett, fremdrift, sist sett og antall visninger
// begge veier. Ingen Plex-logo eller -grafikk: nøytralt synk-ikon i Skjold-stil. Tokenet kommer aldri til appen (bare
// «lagret»). «Logg inn med Plex» åpner Plex i nettleseren, og appen spør serveren til innloggingen er godkjent.

// MARK: - API

struct MSDPlexRun: Decodable, Sendable {
    var kind: String?
    var matched: Int?
    var total: Int?
    var toPlex: Int?
    var toSkjold: Int?
    var errors: Int?
    var done: Int?
    var finishedAt: String?
    var error: String?

    /// «Matchet 1 234 av 1 300 · 12 endret i Plex · 40 endret i Skjold»
    var summary: String {
        var parts = [
            kind == "full"
                ? "Matchet \(MSDFmt.int(matched ?? 0)) av \(MSDFmt.int(total ?? 0))"
                : "\(MSDFmt.int(total ?? 0)) \(total == 1 ? "endring" : "endringer") sjekket",
            "\(MSDFmt.int(toPlex ?? 0)) endret i Plex",
            "\(MSDFmt.int(toSkjold ?? 0)) endret i Skjold",
        ]
        if let errors, errors > 0 { parts.append("\(MSDFmt.int(errors)) feil") }
        return parts.joined(separator: " · ")
    }
}

struct MSDPlexLogEntry: Decodable, Sendable {
    var at: String?
    var user: String?
    var title: String?
    var change: String?
    var direction: String?
}

struct MSDPlexOverview: Decodable, Sendable {
    struct Account: Decodable, Sendable {
        var id: Int?
        var username: String?
        var title: String?
    }
    struct Server: Decodable, Sendable {
        var name: String?
        var version: String?
    }
    struct Link: Decodable, Sendable {
        var id: Int?
        var title: String?
        var isMain: Bool?
        var lastSyncAt: String?
    }
    struct User: Decodable, Identifiable, Sendable {
        var id: String
        var username: String?
        var isAdmin: Bool?
        var isKid: Bool?
        var plex: Link?
    }
    struct Status: Decodable, Sendable {
        var running: Bool?
        var kind: String?
        var phase: String?
        var progress: MSDPlexRun?
        var lastRun: MSDPlexRun?
        var nextRunAt: String?
    }

    var engineReady: Bool?
    var url: String?
    var hasToken: Bool?
    var account: Account?
    var server: Server?
    var direction: String?
    var enabled: Bool?
    var webhookUrl: String?
    var linkedItems: Int?
    var users: [User]?
    var status: Status?
    var log: [MSDPlexLogEntry]?
    var errors: [MSDPlexLogEntry]?
    var serverError: String?
}

struct MSDPlexAccountOption: Decodable, Identifiable, Sendable {
    var id: Int
    var title: String?
    var isMain: Bool?
    var protected: Bool?
}

struct MSDPlexServerOption: Decodable, Sendable {
    struct Connection: Decodable, Sendable {
        var uri: String
        var local: Bool?
    }
    var name: String?
    var machineId: String?
    var connections: [Connection]?
}

struct MSDPlexTest: Decodable, Sendable {
    var ok: Bool?
    var name: String?
    var version: String?
    var error: String?
}

private struct MSDPlexPin: Decodable { var id: Int; var authUrl: String }
private struct MSDPlexPinStatus: Decodable { var done: Bool?; var serverError: String?; var overview: MSDPlexOverview? }

struct MSDPlexCompare: Decodable, Sendable {
    struct PlexState: Decodable, Sendable {
        var played: Bool?
        var posMs: Double?
        var durationMs: Double?
        var count: Int?
        var lastViewedAt: String?
    }
    struct Match: Decodable, Sendable {
        var byLabel: String?
        var saved: Bool?
    }
    struct SkjoldState: Decodable, Sendable {
        var played: Bool?
        var posMs: Double?
        var count: Int?
        var lastPlayedAt: String?
        var inHome: Bool?
    }
    struct Item: Decodable, Identifiable, Sendable {
        var ratingKey: String
        var kind: String?
        var title: String?
        var name: String?
        var showTitle: String?
        var season: Int?
        var episode: Int?
        var posterUrl: String?
        var plex: PlexState?
        var match: Match?
        var reason: String?
        var skjold: SkjoldState?
        var status: String?
        var statusText: String?
        var note: String?
        var id: String { ratingKey }
    }
    var source: String?
    var fetchedAt: String?
    var items: [Item]?
}

struct MSDPlexSyncItemResult: Decodable, Sendable {
    var matched: Bool?
    var toSkjold: Int?
    var toPlex: Int?
    var error: String?
}

private struct MSDPlexSave: Encodable {
    var url: String?
    var token: String?
    var direction: String?
    var enabled: Bool?
}
private struct MSDPlexTestBody: Encodable { var url: String; var token: String? }
private struct MSDPlexSyncBody: Encodable { var full: Bool; var reset: Bool?; var userId: String? }
private struct MSDPlexSyncItemBody: Encodable { var userId: String; var ratingKey: String }
private struct MSDPlexEmpty: Encodable {}

extension APIClient {
    func msdPlex() async throws -> MSDPlexOverview { try await get("/api/admin/plex") }

    func msdPlexSave(url: String? = nil, token: String? = nil, direction: String? = nil, enabled: Bool? = nil) async throws -> MSDPlexOverview {
        try await send("PUT", "/api/admin/plex", body: MSDPlexSave(url: url, token: token, direction: direction, enabled: enabled))
    }

    func msdPlexTest(url: String, token: String?) async throws -> MSDPlexTest {
        try await send("POST", "/api/admin/plex/test", body: MSDPlexTestBody(url: url, token: token))
    }

    fileprivate func msdPlexPin() async throws -> MSDPlexPin {
        try await send("POST", "/api/admin/plex/pin", body: MSDPlexEmpty())
    }

    fileprivate func msdPlexPinStatus(_ id: Int) async throws -> MSDPlexPinStatus {
        try await get("/api/admin/plex/pin/\(id)")
    }

    func msdPlexServers() async throws -> [MSDPlexServerOption] {
        let list: LenientList<MSDPlexServerOption> = try await get("/api/admin/plex/servers")
        return list.values
    }

    func msdPlexAccounts() async throws -> [MSDPlexAccountOption] {
        let list: LenientList<MSDPlexAccountOption> = try await get("/api/admin/plex/accounts")
        return list.values
    }

    /// `plexUserId` nil = ikke koblet (sendes som null).
    func msdPlexLinkUser(_ userId: String, plexUserId: Int?, pin: String? = nil) async throws -> MSDPlexOverview {
        var body: [String: MacJSON] = ["plexUserId": plexUserId.map(MacJSON.int) ?? .null]
        if let pin { body["pin"] = .string(pin) }
        return try await send("PUT", "/api/admin/plex/users/\(APIClient.pathComponent(userId))", body: body)
    }

    func msdPlexSync() async throws -> MSDPlexOverview {
        try await send("POST", "/api/admin/plex/sync", body: MSDPlexSyncBody(full: false, reset: nil, userId: nil))
    }

    /// «Synk alt på nytt (full)» for én profil.
    func msdPlexResync(_ userId: String) async throws -> MSDPlexOverview {
        try await send("POST", "/api/admin/plex/sync", body: MSDPlexSyncBody(full: true, reset: true, userId: userId))
    }

    func msdPlexCompare(_ userId: String) async throws -> MSDPlexCompare {
        try await get("/api/admin/plex/compare", query: [URLQueryItem(name: "userId", value: userId)])
    }

    func msdPlexSyncItem(_ userId: String, ratingKey: String) async throws -> MSDPlexSyncItemResult {
        try await send("POST", "/api/admin/plex/compare/sync", body: MSDPlexSyncItemBody(userId: userId, ratingKey: ratingKey))
    }

    func msdPlexDisconnect() async throws -> MSDPlexOverview {
        try await send("DELETE", "/api/admin/plex")
    }
}

// MARK: - Siden

struct MSDPlexSyncPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var data: MSDPlexOverview?
    @State private var error: String?

    var body: some View {
        MacSettingsPageLayout(page: .plexSynk) {
            if let data {
                if data.engineReady == false {
                    MSDNote(tone: .amber, text: "Plex-synk krever Jellyfin-motoren. Den startes under Metadata og plugins › Motor.")
                }
                MSDPlexConnection(data: data, setData: { self.data = $0 }, act: act)
                if data.hasToken == true && data.account != nil {
                    MSDPlexSyncSection(data: data, act: act)
                    MSDPlexUsers(data: data, act: act)
                    if (data.users ?? []).contains(where: { $0.plex != nil }) {
                        MSDPlexCompareSection(data: data, act: act)
                    }
                    MSDPlexLogSection(data: data)
                }
            } else if let error {
                WebErrorState(message: error) { Task { await load() } }
            } else {
                WebLoader()
            }
        }
        // Oftere mens en synk går (fremdriftslinjen).
        .task(id: data?.status?.running == true) {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(data?.status?.running == true ? 1.5 : 15))
            }
        }
    }

    private func load() async {
        do {
            data = try await model.api.msdPlex()
            error = nil
        } catch is CancellationError {
        } catch {
            if data == nil { self.error = error.localizedDescription }
        }
    }

    /// Kjører en handling som gir oversikten tilbake, viser serverfeilen eller `ok`.
    private func act(_ fn: @escaping () async throws -> MSDPlexOverview, _ ok: String?) async {
        do {
            let r = try await fn()
            data = r
            if let e = r.serverError, !e.isEmpty {
                router.show(e, tone: .error)
            } else if let ok {
                router.show(ok, tone: .success)
            }
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

typealias MSDPlexAct = (_ fn: @escaping () async throws -> MSDPlexOverview, _ ok: String?) async -> Void

// MARK: - Byggeklosser

/// `Row` med fri hjelpetekst (lenker, piller, framdrift). `stack` = kontrollene under teksten.
private struct MSDPlexRow<Help: View, Control: View>: View {
    let title: String
    var stack = false
    @ViewBuilder var help: Help
    @ViewBuilder var control: Control

    var body: some View {
        if stack {
            VStack(alignment: .leading, spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    if !title.isEmpty { Text(title).font(.web(WebUI.fsBody, .medium)) }
                    help.font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).fixedSize(horizontal: false, vertical: true)
                }
                HStack(spacing: 8) { control }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(alignment: .center, spacing: 24) {
                VStack(alignment: .leading, spacing: 4) {
                    if !title.isEmpty { Text(title).font(.web(WebUI.fsBody, .medium)) }
                    help.font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2).fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                HStack(spacing: 8) { control }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 16)
            .frame(minHeight: 64)
        }
    }
}

/// Nedtrekk med et hint under hvert valg (`Select` med `hint` på web).
private struct MSDHintSelect<Value: Hashable>: View {
    let label: String
    let value: Value
    let options: [(value: Value, label: String, hint: String?)]
    let onChange: (Value) -> Void
    var minWidth: CGFloat = 220
    @State private var hovering = false

    var body: some View {
        MacWebMenu {
            for option in options {
                MacMenuItem(option.label, hint: option.hint, checked: option.value == value) { onChange(option.value) }
            }
        } label: {
            HStack(spacing: 12) {
                Text(options.first { $0.value == value }?.label ?? "")
                    .font(.web(WebUI.fsControl))
                    .foregroundStyle(WebUI.text)
                    .lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: "chevron.down")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(WebUI.accentBase)
            }
            .padding(.leading, 14)
            .padding(.trailing, 12)
            .frame(minWidth: minWidth)
            .frame(height: 38)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(WebUI.surface3))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous)
                .strokeBorder(hovering ? Color.white.opacity(0.22) : WebUI.lineStrong, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .fixedSize()
        .onHover { hovering = $0 }
        .accessibilityLabel(label)
        .help(label)
    }
}

/// `.a-error`: rød linje med ⓘ.
private struct MSDPlexError: View {
    let text: String

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Image(systemName: "info.circle").font(.system(size: 12))
            Text(text).fixedSize(horizontal: false, vertical: true)
        }
        .font(.web(WebUI.fsSmall))
        .foregroundStyle(WebUI.danger)
    }
}

// MARK: - Tilkobling

private struct MSDPlexConnection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @Environment(\.openURL) private var openURL
    let data: MSDPlexOverview
    let setData: (MSDPlexOverview) -> Void
    let act: MSDPlexAct
    @State private var url = ""
    @State private var token = ""
    @State private var test: MSDPlexTest?
    @State private var testing = false
    @State private var pin: (id: Int, authUrl: String)?
    @State private var pinTask: Task<Void, Never>?
    @State private var servers: [MSDPlexServerOption]?
    @State private var confirmOff = false
    @State private var tokenOpen = false

    private var hasToken: Bool { data.hasToken == true }

    var body: some View {
        MSDSection(title: "Tilkobling") {
            state
        } content: {
            HStack(alignment: .top, spacing: 16) {
                Image(systemName: "arrow.triangle.2.circlepath")
                    .font(.system(size: 18, weight: .medium))
                    .foregroundStyle(Color(macHex: 0x22B8CF))
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(Color(macHex: 0x22B8CF).opacity(0.12)))
                Text("Skjold leser og skriver visningsstatus i Plex med kontoen din. Filmer og episoder kobles sammen på IMDb-, TMDB- og TVDB-ID-ene, med filnavnet som reserve.")
                    .font(.web(WebUI.fsSmall))
                    .foregroundStyle(WebUI.text2)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 14)
            accountRow
            MSDPlexRow(title: "Plex-adresse", stack: true) {
                Text("Adressen til Plex-serveren på hjemmenettet, f.eks. http://192.168.1.20:32400.")
            } control: {
                WebTextField(label: "Plex-adresse", text: $url, prompt: "http://192.168.1.20:32400", width: nil, mono: true) {
                    Task { await act({ try await model.api.msdPlexSave(url: url) }, "Adressen er lagret") }
                }
                Button("Lagre") {
                    Task { await act({ try await model.api.msdPlexSave(url: url) }, "Adressen er lagret") }
                }
                .buttonStyle(.web)
                .disabled(url.trimmingCharacters(in: .whitespaces) == (data.url ?? ""))
                if hasToken {
                    Button { Task { await findServers() } } label: { Label("Finn servere", systemImage: "magnifyingglass") }
                        .buttonStyle(.web)
                }
            }
            if let servers { serversRow(servers) }
            MSDPlexRow(title: "Test tilkobling") {
                if let test, test.ok != true {
                    MSDPlexError(text: test.error ?? "Feil")
                } else if let test {
                    HStack(spacing: 6) {
                        MacDot(tone: .green)
                        Text("\(test.name ?? "Plex") svarer · Plex \(test.version.map { String($0.split(separator: "-").first ?? "") } ?? "")")
                    }
                } else {
                    Text("Sjekker at adressen svarer og at tokenet blir godtatt.")
                }
            } control: {
                Button { Task { await runTest() } } label: { Label(testing ? "Tester …" : "Test tilkobling", systemImage: "arrow.clockwise") }
                    .buttonStyle(.web)
                    .disabled(url.trimmingCharacters(in: .whitespaces).isEmpty || testing)
            }
            tokenDisclosure
            if hasToken {
                MSDPlexRow(title: "Koble fra Plex") {
                    Text("Glemmer tokenet, brukerkoblingene og det som er synket. Ingenting slettes i Plex eller Skjold.")
                } control: {
                    Button("Koble fra") { confirmOff = true }.buttonStyle(.webSmallDanger)
                }
            }
        }
        .onAppear { url = data.url ?? "" }
        .onChange(of: data.url) { _, new in url = new ?? "" }
        .onDisappear { pinTask?.cancel() }
        .sheet(isPresented: $confirmOff) {
            WebDialog("Koble fra Plex?", systemImage: "arrow.triangle.2.circlepath", width: 440, onClose: { confirmOff = false }) {
                Text("Visningsstatusen blir liggende som den er begge steder. Du kan koble til igjen når som helst.")
                    .font(.web(WebUI.fsBody))
                    .foregroundStyle(WebUI.text2)
                    .fixedSize(horizontal: false, vertical: true)
            } footer: {
                Button("Avbryt") { confirmOff = false }.buttonStyle(.web)
                Button("Koble fra") {
                    confirmOff = false
                    Task { await act({ try await model.api.msdPlexDisconnect() }, "Plex er koblet fra") }
                }
                .buttonStyle(WebButtonStyle(kind: .danger))
            }
        }
    }

    @ViewBuilder
    private var state: some View {
        if let server = data.server, hasToken {
            HStack(spacing: 6) {
                MacDot(tone: .green)
                Text("Tilkoblet · \(server.name ?? "Plex")")
                if let v = server.version, !v.isEmpty {
                    Text("v\(String(v.split(separator: "-").first ?? ""))").foregroundStyle(WebUI.text3)
                }
            }
            .font(.web(WebUI.fsSmall))
            .foregroundStyle(WebUI.text2)
        } else if hasToken {
            HStack(spacing: 6) {
                MacDot(tone: .amber)
                Text("Logget inn – mangler server")
            }
            .font(.web(WebUI.fsSmall))
            .foregroundStyle(WebUI.text2)
        } else {
            Text("Ikke koblet til").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3)
        }
    }

    private var accountRow: some View {
        MSDPlexRow(title: "Plex-konto") {
            if let pin {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Venter på at du godkjenner i Plex … Fikk du ikke opp et vindu?")
                    MSDLinkButton(title: "Åpne Plex-innloggingen") {
                        if let u = URL(string: pin.authUrl) { openURL(u) }
                    }
                }
            } else if let account = data.account {
                let name = account.title?.isEmpty == false ? account.title! : (account.username ?? "")
                let extra = (account.username?.isEmpty == false && account.title != account.username) ? " (\(account.username!))" : ""
                Text("Logget inn som \(name)\(extra). Tokenet er lagret på serveren.")
            } else {
                Text("Åpner Plex i nettleseren. Logg inn der, så henter Skjold tokenet selv.")
            }
        } control: {
            if pin != nil {
                Button("Avbryt") {
                    pinTask?.cancel()
                    pin = nil
                }
                .buttonStyle(.web)
            } else {
                Button { login() } label: {
                    Label(data.account != nil ? "Logg inn på nytt" : "Logg inn med Plex", systemImage: "arrow.up.right.square")
                }
                .buttonStyle(data.account != nil ? WebButtonStyle() : WebButtonStyle(kind: .primary))
            }
        }
    }

    private func serversRow(_ servers: [MSDPlexServerOption]) -> some View {
        let all = servers.flatMap { s in (s.connections ?? []).map { (server: s, connection: $0) } }
        return MSDPlexRow(title: "Servere på kontoen", stack: true) {
            Text(all.isEmpty ? "Fant ingen Plex-servere på kontoen." : "Velg adressen Skjold skal bruke. Lokale adresser er raskest.")
        } control: {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(Array(all.enumerated()), id: \.offset) { _, pair in
                    MSDPlexServerButton(name: pair.server.name ?? "Plex", uri: pair.connection.uri, local: pair.connection.local == true) {
                        url = pair.connection.uri
                        self.servers = nil
                        let uri = pair.connection.uri
                        Task { await act({ try await model.api.msdPlexSave(url: uri) }, "Bruker \(pair.server.name ?? "Plex")") }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var tokenDisclosure: some View {
        Button {
            withAnimation(.easeOut(duration: 0.18)) { tokenOpen.toggle() }
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Lim inn token manuelt").font(.web(WebUI.fsBody, .medium))
                    Text("Reserve hvis «Logg inn med Plex» ikke virker.").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text2)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.down")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(WebUI.text3)
                    .rotationEffect(.degrees(tokenOpen ? 180 : 0))
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 16)
            .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .accessibilityValue(tokenOpen ? "Åpen" : "Lukket")
        if tokenOpen {
            MSDPlexRow(title: "Plex-token") {
                Text(hasToken ? "Et token er lagret. Lim inn et nytt for å bytte." : "Står i adressen når du åpner «Vis XML» på et element i Plex Web (X-Plex-Token).")
            } control: {
                WebTextField(label: "Plex-token", text: $token, prompt: hasToken ? "Lagret" : "20 tegn", secure: true, width: 280)
                Button("Lagre token") {
                    let t = token.trimmingCharacters(in: .whitespaces)
                    let u = url.trimmingCharacters(in: .whitespaces)
                    Task {
                        await act({
                            let r = try await model.api.msdPlexSave(url: u.isEmpty ? nil : u, token: t)
                            token = ""
                            return r
                        }, "Tokenet er lagret")
                    }
                }
                .buttonStyle(.web)
                .disabled(token.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
    }

    private func runTest() async {
        testing = true
        defer { testing = false }
        do {
            test = try await model.api.msdPlexTest(url: url, token: token.isEmpty ? nil : token)
        } catch {
            test = MSDPlexTest(ok: false, name: nil, version: nil, error: error.localizedDescription)
        }
    }

    private func findServers() async {
        do {
            servers = try await model.api.msdPlexServers()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    /// Henter en PIN, åpner Plex i nettleseren og spør serveren hvert 2. sekund (høyst 10 minutter).
    private func login() {
        pinTask?.cancel()
        pinTask = Task {
            do {
                let p = try await model.api.msdPlexPin()
                pin = (p.id, p.authUrl)
                if let u = URL(string: p.authUrl) { openURL(u) }
                let started = Date()
                while !Task.isCancelled {
                    try await Task.sleep(for: .seconds(2))
                    if Date().timeIntervalSince(started) > 600 {
                        pin = nil
                        router.show("Innloggingen tok for lang tid – prøv igjen", tone: .error)
                        return
                    }
                    let s = try await model.api.msdPlexPinStatus(p.id)
                    guard s.done == true else { continue }
                    pin = nil
                    if let o = s.overview { setData(o) }
                    if let e = s.serverError, !e.isEmpty {
                        router.show(e, tone: .error)
                    } else {
                        router.show("Logget inn med Plex", tone: .success)
                    }
                    return
                }
            } catch is CancellationError {
            } catch {
                pin = nil
                router.show(error.localizedDescription, tone: .error)
            }
        }
    }
}

/// `.plexsync__server`: navn, adresse og Lokal/Ekstern.
private struct MSDPlexServerButton: View {
    let name: String
    let uri: String
    let local: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Text(name).font(.web(WebUI.fsControl, .semibold))
                Text(uri).font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text2).lineLimit(1)
                Spacer(minLength: 0)
                MacAPill(text: local ? "Lokal" : "Ekstern", tone: local ? .green : .plain)
            }
            .padding(.horizontal, 14)
            .frame(height: 40)
            .frame(maxWidth: 620)
            .background(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).fill(hovering ? WebUI.fillHover : WebUI.fill))
            .overlay(RoundedRectangle(cornerRadius: WebUI.rMD, style: .continuous).strokeBorder(WebUI.line, lineWidth: 1))
            .contentShape(Rectangle())
        }
        .skjoldPlainButton()
        .onHover { hovering = $0 }
    }
}

// MARK: - Synk

private struct MSDPlexSyncSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let data: MSDPlexOverview
    let act: MSDPlexAct

    private static let help: [String: String] = [
        "both": "Endringer går begge veier. Er noe endret begge steder, vinner det som skjedde sist.",
        "from-plex": "Plex bestemmer: det du ser i Plex kommer til Skjold, men ingenting sendes til Plex.",
        "to-plex": "Skjold bestemmer: det du ser i Skjold sendes til Plex, men ingenting hentes fra Plex.",
    ]

    var body: some View {
        let st = data.status
        let running = st?.running == true
        let direction = data.direction ?? "both"
        MSDSection(title: "Synk") {
            Button { Task { await act({ try await model.api.msdPlexSync() }, "Synker med Plex …") } } label: {
                Label(running ? "Synker …" : "Synk nå", systemImage: "arrow.triangle.2.circlepath")
            }
            .buttonStyle(.webSmall)
            .disabled(running || data.server == nil || data.engineReady == false)
        } content: {
            MSDPlexRow(title: running ? (st?.kind == "full" ? "Full synk pågår" : "Synker") : "Siste synk", stack: true) {
                statusHelp(st)
            } control: {
                EmptyView()
            }
            MSDPlexRow(title: "Synk automatisk") {
                Text("Hjem sjekker nylige stoppunkter i Plex. Skjold sender endringer ved pause, stopp og endret settstatus. Resten sjekkes hvert 10. minutt.")
            } control: {
                WebSwitch(isOn: Binding(get: { data.enabled == true },
                                        set: { v in Task { await act({ try await model.api.msdPlexSave(enabled: v) }, nil) } }),
                          label: "Synk automatisk")
            }
            MSDPlexRow(title: "Retning") {
                Text(Self.help[direction] ?? Self.help["both"]!)
            } control: {
                WebSeg(value: Binding(get: { direction },
                                      set: { v in Task { await act({ try await model.api.msdPlexSave(direction: v) }, nil) } }),
                       options: [("both", "Begge veier"), ("from-plex", "Bare fra Plex"), ("to-plex", "Bare til Plex")])
            }
            MSDPlexRow(title: "Matchet") {
                Text("Filmer og episoder som finnes begge steder. Det som bare finnes i Plex, hoppes over.")
            } control: {
                Text(MSDFmt.int(data.linkedItems ?? 0)).font(.webMono(WebUI.fsSmall))
            }
            if let webhook = data.webhookUrl, !webhook.isEmpty {
                MSDPlexRow(title: "Webhook fra Plex (valgfritt)", stack: true) {
                    Text("Med Plex Pass: legg adressen inn under Webhooks i Plex-innstillingene. Da kommer det du ser i Plex hit med en gang, ikke først ved neste synk.")
                } control: {
                    Text(webhook)
                        .font(.webMono(WebUI.fsSmall))
                        .textSelection(.enabled)
                        .lineLimit(1)
                        .truncationMode(.middle)
                        .padding(.horizontal, 10)
                        .frame(height: 32)
                        .background(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous).fill(WebUI.fill))
                    Button {
                        NSPasteboard.general.clearContents()
                        NSPasteboard.general.setString(webhook, forType: .string)
                        router.show("Adressen er kopiert", tone: .success)
                    } label: {
                        Label("Kopier", systemImage: "doc.on.doc")
                    }
                    .buttonStyle(.webSmall)
                }
            }
        }
    }

    @ViewBuilder
    private func statusHelp(_ st: MSDPlexOverview.Status?) -> some View {
        if st?.running == true {
            let p = st?.progress
            let total = p?.total ?? 0
            let done = p?.done ?? 0
            VStack(alignment: .leading, spacing: 6) {
                Text(st?.phase ?? "Starter …")
                if let p { Text(p.summary).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3) }
                if total > 0 && done > 0 {
                    MSDProgressBar(fraction: min(1, Double(done) / Double(total))).frame(maxWidth: 420)
                } else {
                    ProgressView().progressViewStyle(.linear).tint(WebUI.accentBase).frame(maxWidth: 420)
                }
            }
        } else if let last = st?.lastRun {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 0) {
                    Text("\(MacAgo.text(last.finishedAt)) · \(last.kind == "full" ? "full synk" : "endringer siden sist")")
                    if let next = MSDFmt.date(st?.nextRunAt) {
                        Text(" · neste om \(max(1, Int((next.timeIntervalSinceNow / 60).rounded()))) min").foregroundStyle(WebUI.text3)
                    }
                }
                Text(last.summary).foregroundStyle(WebUI.text3)
                if let e = last.error, !e.isEmpty { MSDPlexError(text: e) }
            }
        } else {
            Text("Første synk matcher hele biblioteket. Etterpå tas bare det som er endret.")
        }
    }
}

// MARK: - Brukere

private struct MSDPlexUsers: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let data: MSDPlexOverview
    let act: MSDPlexAct
    @State private var accounts: [MSDPlexAccountOption]?
    @State private var pinFor: (userId: String, username: String, account: MSDPlexAccountOption)?
    @State private var pin = ""

    private var options: [(value: Int, label: String, hint: String?)] {
        var list: [(value: Int, label: String, hint: String?)] = [(value: 0, label: "Ikke koblet", hint: nil)]
        for a in accounts ?? [] {
            let hint: String
            if a.isMain == true {
                hint = "Hovedkontoen"
            } else if a.protected == true {
                hint = "Plex Home · PIN"
            } else {
                hint = "Plex Home"
            }
            list.append((value: a.id, label: a.title ?? "Plex", hint: hint))
        }
        return list
    }

    var body: some View {
        MacSettingsGroup(title: "Brukere",
                         description: "Hver Skjold-profil kan følge én Plex-bruker: hovedkontoen eller en bruker i Plex Home. Profiler som ikke er koblet, synkes ikke.") {
            ForEach(data.users ?? []) { u in
                MSDPlexRow(title: "") {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 8) {
                            MSDInitials(name: u.username ?? "?", size: 28, round: true)
                            Text(u.username ?? "–").font(.web(WebUI.fsBody, .medium)).foregroundStyle(WebUI.text)
                            if u.isAdmin == true { MacAPill(text: "Admin") }
                            if u.isKid == true { MacAPill(text: "Barn", tone: .blue) }
                        }
                        if let link = u.plex {
                            Text(link.lastSyncAt.map { "Synket \(MacAgo.text($0))" } ?? "Ikke synket ennå")
                        }
                    }
                } control: {
                    MSDHintSelect(label: "Plex-bruker for \(u.username ?? "")", value: u.plex?.id ?? 0, options: options) { id in
                        link(u, id)
                    }
                }
            }
        }
        .task(id: data.account?.id) { await loadAccounts() }
        .sheet(isPresented: Binding(get: { pinFor != nil }, set: { if !$0 { pinFor = nil } })) {
            if let p = pinFor { pinDialog(p) }
        }
    }

    private func loadAccounts() async {
        do {
            accounts = try await model.api.msdPlexAccounts()
        } catch {
            if let a = data.account, let id = a.id {
                accounts = [MSDPlexAccountOption(id: id, title: a.title?.isEmpty == false ? a.title : a.username, isMain: true, protected: false)]
            } else {
                accounts = []
            }
        }
    }

    private func link(_ u: MSDPlexOverview.User, _ id: Int) {
        let name = u.username ?? ""
        if id == 0 {
            Task { await act({ try await model.api.msdPlexLinkUser(u.id, plexUserId: nil) }, "\(name) er ikke koblet lenger") }
            return
        }
        let a = accounts?.first { $0.id == id }
        if let a, a.protected == true {
            pin = ""
            pinFor = (u.id, name, a)
            return
        }
        Task { await act({ try await model.api.msdPlexLinkUser(u.id, plexUserId: id) }, "\(name) ↔ \(a?.title ?? "Plex")") }
    }

    private func pinDialog(_ p: (userId: String, username: String, account: MSDPlexAccountOption)) -> some View {
        WebDialog("PIN for \(p.account.title ?? "Plex")", systemImage: "lock", width: 420, onClose: { pinFor = nil }) {
            WebFieldGroup(label: "PIN-kode i Plex", hint: "Brukes bare én gang for å hente tokenet til brukeren. Den lagres ikke.") {
                WebTextField(label: "PIN-kode",
                             text: Binding(get: { pin }, set: { pin = String($0.filter(\.isNumber).prefix(4)) }),
                             prompt: "••••", secure: true, width: nil, mono: true) {
                    if pin.count >= 4 { Task { await connect(p) } }
                }
            }
        } footer: {
            Button("Avbryt") { pinFor = nil }.buttonStyle(.web)
            Button("Koble til") { Task { await connect(p) } }
                .buttonStyle(.webPrimary)
                .disabled(pin.count < 4)
                .keyboardShortcut(.defaultAction)
        }
    }

    private func connect(_ p: (userId: String, username: String, account: MSDPlexAccountOption)) async {
        do {
            let r = try await model.api.msdPlexLinkUser(p.userId, plexUserId: p.account.id, pin: pin)
            pinFor = nil
            router.show("\(p.username) ↔ \(p.account.title ?? "Plex")", tone: .success)
            await act({ r }, nil)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Sammenlign med Plex (feilsøking)

private enum MSDPlexCmp {
    /// 1:05:09 / 12:30
    static func pos(_ ms: Double?) -> String {
        let s = max(0, Int((ms ?? 0) / 1000))
        let h = s / 3600
        let m = (s % 3600) / 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s % 60) : String(format: "%d:%02d", m, s % 60)
    }

    static func stateText(played: Bool, posMs: Double, count: Int, durationMs: Double?) -> String {
        let position = posMs > 10_000 ? "\(pos(posMs))\(durationMs.map { " av \(pos($0))" } ?? "")" : nil
        if played { return "Sett\(count > 1 ? " \(count) ganger" : "")\(position.map { " · ser igjen, \($0)" } ?? "")" }
        return position.map { "Fremdrift \($0)" } ?? "Ikke sett"
    }

    static func tone(_ s: String?) -> MacAPill.Tone {
        switch s {
        case "same": .green
        case "pending": .gold
        case "unmatched": .red
        default: .amber
        }
    }

    static func short(_ s: String) -> String {
        switch s {
        case "same": "Likt"
        case "pending": "Venter på synk"
        case "unmatched": "Ikke matchet"
        default: "Plex vinner ikke"
        }
    }
}

private struct MSDPlexCompareSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    let data: MSDPlexOverview
    let act: MSDPlexAct
    @State private var userId = ""
    @State private var cmp: MSDPlexCompare?
    @State private var loading = false
    @State private var error: String?
    @State private var busy: String?
    @State private var confirm = false

    private var linked: [MSDPlexOverview.User] { (data.users ?? []).filter { $0.plex != nil } }
    private var who: MSDPlexOverview.User? { linked.first { $0.id == userId } }

    var body: some View {
        MSDSection(title: "Sammenlign med Plex",
                   description: "Det Plex viser i «Fortsett å se» for Plex-brukeren, element for element: er det matchet, hva står i Skjold, og hva gjør synken?") {
            Button { Task { await load() } } label: { Label(loading ? "Henter …" : "Oppdater", systemImage: "arrow.clockwise") }
                .buttonStyle(.webSmall)
                .disabled(loading || userId.isEmpty)
        } content: {
            MSDPlexRow(title: "Profil") {
                if let link = who?.plex {
                    Text("Følger \(link.title ?? "Plex")\(link.isMain == true ? " (hovedkontoen)" : " (Plex Home)") i Plex.")
                }
            } control: {
                MSDHintSelect(label: "Profil å sammenligne", value: userId,
                              options: linked.map { (value: $0.id, label: $0.username ?? $0.id, hint: $0.plex?.title) }) { userId = $0 }
            }
            MSDPlexRow(title: "Synk alt på nytt (full)") {
                Text("Glemmer det synken husker for profilen og sammenligner hele biblioteket som første gang. Nyeste «sist sett» vinner.")
            } control: {
                Button { confirm = true } label: { Label("Synk alt på nytt", systemImage: "arrow.triangle.2.circlepath") }
                    .buttonStyle(.web)
                    .disabled(data.status?.running == true || userId.isEmpty)
            }
            if let cmp {
                summary(cmp)
                let items = cmp.items ?? []
                if items.isEmpty {
                    MacSettingsEmpty(title: "Ingenting i «Fortsett å se» i Plex",
                                     message: "Plex-brukeren har ikke noe påbegynt eller neste episode akkurat nå.")
                } else {
                    ForEach(items) { it in
                        MSDPlexCompareRow(item: it, busy: busy == it.ratingKey) { Task { await syncOne(it) } }
                    }
                }
            } else if let error {
                WebErrorState(message: error) { Task { await load() } }
            } else {
                MSDSmallLoader()
            }
        }
        .onAppear {
            if !linked.contains(where: { $0.id == userId }) { userId = linked.first?.id ?? "" }
        }
        .onChange(of: linked.map(\.id)) { _, ids in
            if !ids.contains(userId) { userId = ids.first ?? "" }
        }
        .task(id: userId) { await load() }
        // Laster på nytt når en synk er ferdig.
        .onChange(of: data.status?.lastRun?.finishedAt) { _, _ in
            if cmp != nil { Task { await load() } }
        }
        .sheet(isPresented: $confirm) {
            WebDialog("Synk alt på nytt?", systemImage: "arrow.triangle.2.circlepath", width: 460, onClose: { confirm = false }) {
                Text("Skjold glemmer hva som er synket for \(who?.username ?? "profilen") og går gjennom hele biblioteket. Der Plex og Skjold er ulike, vinner det som ble sett sist. Ingenting slettes.")
                    .font(.web(WebUI.fsBody))
                    .foregroundStyle(WebUI.text2)
                    .fixedSize(horizontal: false, vertical: true)
            } footer: {
                Button("Avbryt") { confirm = false }.buttonStyle(.web)
                Button("Synk alt på nytt") {
                    confirm = false
                    let id = userId
                    let name = who?.username ?? "profilen"
                    Task { await act({ try await model.api.msdPlexResync(id) }, "Synker \(name) på nytt …") }
                }
                .buttonStyle(.webPrimary)
                .keyboardShortcut(.defaultAction)
            }
        }
    }

    private func summary(_ c: MSDPlexCompare) -> some View {
        let items = c.items ?? []
        let counts = Dictionary(grouping: items, by: { $0.status ?? "same" }).mapValues(\.count)
        return MacSettingsFlow(spacing: 8) {
            Text("\(MSDFmt.int(items.count)) i Plex' \(c.source == "onDeck" ? "«On Deck»" : "«Fortsett å se»")")
                .font(.web(WebUI.fsSmall))
            ForEach(["same", "pending", "unmatched", "blocked"].filter { (counts[$0] ?? 0) > 0 }, id: \.self) { k in
                MacAPill(text: "\(MSDFmt.int(counts[k] ?? 0)) \(MSDPlexCmp.short(k).lowercased())", tone: MSDPlexCmp.tone(k))
            }
            Text("hentet \(MacAgo.text(c.fetchedAt))").font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 12)
    }

    private func load() async {
        let id = userId
        guard !id.isEmpty else { return }
        loading = true
        defer { loading = false }
        do {
            let r = try await model.api.msdPlexCompare(id)
            guard id == userId else { return }
            cmp = r
            error = nil
        } catch is CancellationError {
        } catch {
            if cmp == nil { self.error = error.localizedDescription }
        }
    }

    private func syncOne(_ it: MSDPlexCompare.Item) async {
        busy = it.ratingKey
        defer { busy = nil }
        let title = it.title ?? "Elementet"
        do {
            let r = try await model.api.msdPlexSyncItem(userId, ratingKey: it.ratingKey)
            if let e = r.error, !e.isEmpty {
                router.show(e, tone: .error)
            } else if r.matched != true {
                router.show("\(title) finnes ikke i Skjold-biblioteket", tone: .error)
            } else {
                let text = (r.toSkjold ?? 0) > 0 ? "\(title) er synket til Skjold"
                    : (r.toPlex ?? 0) > 0 ? "\(title) er synket til Plex" : "\(title) er likt begge steder"
                router.show(text, tone: .success)
            }
            await load()
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

private struct MSDPlexCompareRow: View {
    @Environment(AppModel.self) private var model
    let item: MSDPlexCompare.Item
    let busy: Bool
    let onSync: () -> Void

    var body: some View {
        let it = item
        let ep = it.kind == "episode"
        let head = ep ? (it.showTitle ?? it.title ?? "") : (it.title ?? "")
        let code = ep ? String(format: "S%02dE%02d", it.season ?? 0, it.episode ?? 0) : nil
        let status = it.status ?? "same"
        HStack(alignment: .top, spacing: 16) {
            Group {
                if let url = model.api.imageURL(it.posterUrl, width: 160) {
                    MacArtwork(url: url, showsTitle: false)
                } else {
                    MSDInitials(name: head, size: ep ? 44 : 40)
                }
            }
            .frame(width: ep ? 78 : 40, height: ep ? 44 : 60)
            .clipShape(RoundedRectangle(cornerRadius: WebUI.rSM, style: .continuous))
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Text(head).font(.web(WebUI.fsBody, .semibold)).lineLimit(1)
                    if let code { Text(code).font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text2) }
                    if let name = it.name, !name.isEmpty { Text(name).foregroundStyle(WebUI.text2).lineLimit(1) }
                }
                facts(it)
                if let note = it.note, !note.isEmpty {
                    Text(note).font(.web(WebUI.fsSmall)).foregroundStyle(WebUI.text3).fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: 6) {
                MacAPill(text: status == "blocked" ? MSDPlexCmp.short("blocked") : (it.statusText ?? MSDPlexCmp.short(status)),
                         tone: MSDPlexCmp.tone(status))
                if status == "blocked", let why = it.statusText {
                    Text(why.replacingOccurrences(of: "Plex vinner ikke ", with: ""))
                        .font(.web(WebUI.fsCaption))
                        .foregroundStyle(WebUI.text3)
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 200, alignment: .trailing)
                }
                Button(action: onSync) { Label(busy ? "Synker …" : "Synk dette", systemImage: "arrow.triangle.2.circlepath") }
                    .buttonStyle(.webSmall)
                    .disabled(busy || status == "same")
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 14)
        .overlay(alignment: .leading) {
            Rectangle().fill(color(status)).frame(width: 3)
        }
    }

    private func color(_ s: String) -> Color {
        switch s {
        case "same": WebUI.success
        case "pending": WebUI.accentBase
        case "unmatched": WebUI.danger
        default: WebUI.warning
        }
    }

    private func facts(_ it: MSDPlexCompare.Item) -> some View {
        let plex = it.plex
        let duration = plex?.durationMs
        let pct: (Double, Bool) -> Double = { posMs, played in
            if played && posMs <= 10_000 { return 1 }
            guard let d = duration, d > 0 else { return 0 }
            return min(1, posMs / d)
        }
        return Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 6) {
            GridRow(alignment: .firstTextBaseline) {
                Text("Plex").foregroundStyle(WebUI.text3)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 0) {
                        Text(MSDPlexCmp.stateText(played: plex?.played == true, posMs: plex?.posMs ?? 0,
                                                  count: plex?.count ?? 0, durationMs: duration))
                        if let at = plex?.lastViewedAt { Text(" · sist sett \(MacAgo.text(at))").foregroundStyle(WebUI.text3) }
                    }
                    if (plex?.posMs ?? 0) > 10_000 || plex?.played == true {
                        MSDProgressBar(fraction: pct(plex?.posMs ?? 0, plex?.played == true)).frame(maxWidth: 260)
                    }
                }
            }
            GridRow(alignment: .firstTextBaseline) {
                Text("Match").foregroundStyle(WebUI.text3)
                if let m = it.match {
                    HStack(spacing: 4) {
                        Image(systemName: "checkmark").font(.system(size: 10, weight: .bold))
                        Text("\(m.saved == true ? "Matchet" : "Funnet") på \(m.byLabel ?? "")")
                        if m.saved != true { Text("· ikke koblet ennå").foregroundStyle(WebUI.text3) }
                    }
                } else {
                    MSDPlexError(text: it.reason ?? "Ikke matchet")
                }
            }
            if it.match != nil {
                GridRow(alignment: .firstTextBaseline) {
                    Text("Skjold").foregroundStyle(WebUI.text3)
                    if let s = it.skjold {
                        MacSettingsFlow(spacing: 6) {
                            Text(MSDPlexCmp.stateText(played: s.played == true, posMs: s.posMs ?? 0, count: s.count ?? 0, durationMs: duration))
                            Text(s.lastPlayedAt.map { "· sist sett \(MacAgo.text($0))" } ?? "· ingen «sist sett»").foregroundStyle(WebUI.text3)
                            MacAPill(text: s.inHome == true ? "I «Fortsett å se»" : "Ikke i «Fortsett å se»", tone: s.inHome == true ? .green : .plain)
                        }
                    } else {
                        MSDPlexError(text: it.reason ?? "")
                    }
                }
            }
        }
        .font(.web(WebUI.fsSmall))
    }
}

// MARK: - Logg

private struct MSDPlexLogSection: View {
    let data: MSDPlexOverview

    var body: some View {
        let log = data.log ?? []
        MacSettingsGroup(title: "Logg", description: "De siste endringene Skjold har sendt eller hentet.") {
            if let e = data.errors?.first {
                MSDNote(tone: .red, text: "Siste feil: \(e.change ?? "") (\(MacAgo.text(e.at)))")
                    .padding(16)
            }
            if log.isEmpty {
                MacSettingsEmpty(title: "Ingen endringer ennå", message: "Når noe blir sett i Plex eller Skjold, står det her.")
            } else {
                ForEach(Array(log.enumerated()), id: \.offset) { _, l in row(l) }
            }
        }
    }

    private func row(_ l: MSDPlexLogEntry) -> some View {
        let dir = l.direction ?? ""
        let color: Color = dir == "to-plex" ? WebUI.info : dir == "error" ? WebUI.danger : WebUI.success
        let label = dir == "to-plex" ? "til Plex" : dir == "error" ? "feil" : "fra Plex"
        return HStack(alignment: .firstTextBaseline, spacing: 12) {
            Image(systemName: dir == "to-plex" ? "arrow.up.right" : "arrow.down.left")
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(color)
                .frame(width: 22, height: 22)
                .background(Circle().fill(color.opacity(0.12)))
                .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 4 }
            (Text(l.title ?? "").bold() + Text(" – \(l.change ?? "") ") + Text("(\(label))").foregroundColor(WebUI.text2))
                .font(.web(WebUI.fsSmall))
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 8)
            Text("\(l.user.map { "\($0) · " } ?? "")\(MacAgo.text(l.at))")
                .font(.web(WebUI.fsCaption))
                .foregroundStyle(WebUI.text3)
                .lineLimit(1)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 10)
    }
}
#endif
