#if os(macOS)
import SwiftUI

// Server › Fjerntilgang (`RemoteAccessPage` i web/src/pages/settings/ServerPages.tsx): Skjold Cloud (koble til med
// kode og QR, synkroniser, koble fra), fjerntilgang med Skjold-adressen, den lokale adressen, egen adresse og nettverk.

// MARK: - API (docs/API.md «Skjold Cloud»)

struct MSACloudAccount: Decodable, Sendable {
    var sub: String?
    var email: String?
    var name: String?
    var picture: String?
}

struct MSACloudRemote: Decodable, Sendable {
    var available: Bool?
    var enabled: Bool?
    var url: String?
    var hostname: String?
    /// disabled, connecting, connected eller error
    var status: String?
    var lastError: String?
}

struct MSACloudStatus: Decodable, Sendable {
    var paired: Bool?
    var account: MSACloudAccount?
    var lastSyncAt: String?
    var lastError: String?
    var remote: MSACloudRemote?
}

struct MSAPairStart: Decodable, Sendable {
    var pairingId: String
    var userCode: String?
    var verificationUri: String?
    var verificationUriComplete: String?
    var expiresAt: String?
}

struct MSAPairStatus: Decodable, Sendable {
    var status: String?
    var message: String?
    var account: MSACloudAccount?
}

struct MSAUnpairResult: Decodable, Sendable {
    var ok: Bool?
    var warning: String?
}

/// `GET/PUT /api/admin/local-address`
struct MSALocalAddress: Decodable, Sendable {
    var url: String?
    /// env, manual, learned eller interfaces
    var source: String?
    var learned: Learned?
    var manual: String?
    var env: Bool?

    struct Learned: Decodable, Sendable { var at: String? }
}

private struct MSARemoteBody: Encodable {
    var enabled: Bool
    var name: String?
}

extension APIClient {
    func msaCloudStatus() async throws -> MSACloudStatus {
        try await get("/api/cloud/status")
    }

    func msaCloudSync() async throws -> MSACloudStatus {
        try await send("POST", "/api/cloud/sync")
    }

    func msaCloudUnpair() async throws -> MSAUnpairResult {
        try await send("DELETE", "/api/cloud")
    }

    func msaCloudSetRemote(enabled: Bool, name: String? = nil) async throws -> MSACloudStatus {
        try await send("PUT", "/api/cloud/remote", body: MSARemoteBody(enabled: enabled, name: name))
    }

    func msaPairStart() async throws -> MSAPairStart {
        try await send("POST", "/api/cloud/pair/start")
    }

    func msaPairStatus(_ id: String) async throws -> MSAPairStatus {
        try await get("/api/cloud/pair/\(APIClient.pathComponent(id))")
    }

    func msaPairCancel(_ id: String) async throws {
        try await perform("DELETE", "/api/cloud/pair/\(APIClient.pathComponent(id))")
    }

    func msaLocalAddress() async throws -> MSALocalAddress {
        try await get("/api/admin/local-address")
    }

    /// nil = la Skjold finne adressen selv (`{ url: null }`).
    func msaSetLocalAddress(_ url: String?) async throws -> MSALocalAddress {
        let body: [String: MacJSON] = ["url": url.map { MacJSON.string($0) } ?? MacJSON.null]
        return try await send("PUT", "/api/admin/local-address", body: body)
    }
}

// MARK: - Siden

struct MSARemoteAccessPage: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var form: MSASettingsForm?

    var body: some View {
        MacSettingsPageLayout(page: .fjerntilgang) {
            MSACloudSection {
                // Ekstern adresse kan ha endret seg (Skjold Cloud fyller den ut), og serverinfoen med den.
                if let form { await form.load() }
                await model.refreshSession(routeMaxAge: 3600)
            }
            MSALocalAddressSection()
            MSAFormBody(form: form) { form in
                MacSettingsGroup(title: "Egen adresse",
                                 description: "Bruk dette hvis du har ditt eget domene, f.eks. via Cloudflare Tunnel eller en omvendt proxy.") {
                    MSARow("Ekstern adresse",
                           help: "Offentlig adresse appene bruker utenfor hjemmenettet. Fylles ut av Skjold Cloud når fjerntilgang er på.",
                           stack: true) {
                        MSAField(label: "Ekstern adresse", text: form.text("remoteUrl"), prompt: "https://media.eksempel.no", mono: true, width: nil)
                    }
                }
                MacSettingsGroup(title: "Nettverk") {
                    MSARow("Lokale nettverk",
                           help: "Adresser (CIDR) som alltid regnes som hjemme, i tillegg til private adresser – f.eks. et VPN.",
                           stack: true) {
                        MSAField(label: "Lokale nettverk", text: form.text("localNetworks"), prompt: "192.168.1.0/24, 10.8.0.0/16", mono: true, width: nil)
                    }
                    MacSettingsRow(title: "Begrens strømming utenfra",
                                   detail: "Høyeste bitrate per strøm for enheter utenfor hjemmenettet. Høyere kvalitet senkes til grensen.") {
                        WebSelect(label: "Begrens strømming utenfra", value: form.number("remoteStreamLimitMbps"),
                                  options: MSAFormat.values([1, 2, 4, 8, 10, 12, 20, 40], suffix: " Mbps", zero: "Ubegrenset"))
                    }
                }
            }
        }
        .task {
            let f = MSASettingsForm(model: model, router: router)
            form = f
            await f.load()
        }
    }
}

// MARK: - Skjold Cloud

struct MSACloudSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    /// Etter tilkobling, synk og frakobling (laster skjemaet og serverinfoen på nytt).
    let onChanged: () async -> Void
    @State private var status: MSACloudStatus?
    @State private var statusError: String?
    @State private var pairing = false
    @State private var busy: String?
    @State private var confirmUnpair = false

    var body: some View {
        Group {
            MSASection(title: "Skjold Cloud",
                       description: Text("Koble serveren til Skjold-kontoen din. «Logg inn med Skjold», fjerntilgang og brukere settes da opp automatisk.")) {
                if let status {
                    let paired = status.paired == true
                    MacAPill(text: paired ? (status.lastError != nil ? "Må kobles til på nytt" : "Tilkoblet") : "Ikke tilkoblet",
                             tone: paired ? (status.lastError != nil ? .amber : .green) : .plain)
                }
            } content: {
                if let statusError, status == nil {
                    MacSettingsEmpty(title: "Kunne ikke hente status", message: statusError)
                } else if status == nil {
                    MacSettingsEmpty(title: "Laster …")
                } else if pairing {
                    VStack(alignment: .leading, spacing: 12) {
                        MSACloudPairPanel { result in
                            pairing = false
                            let mail = result.account?.email.map { " som \($0)" } ?? ""
                            router.show(result.message ?? "Koblet til Skjold Cloud\(mail)", tone: result.message != nil ? .error : .success)
                            Task { await changed(nil) }
                        }
                        Button("Avbryt") { pairing = false }.buttonStyle(.web)
                    }
                    .padding(.horizontal, 24)
                    .padding(.vertical, 16)
                } else if status?.paired != true {
                    MacSettingsRow(title: "Ikke koblet til", detail: "Du trenger ikke kopiere klient-ID, hemmeligheter eller adresser.") {
                        Button("Koble til Skjold Cloud") { pairing = true }.buttonStyle(.webPrimary)
                    }
                } else if let status {
                    accountRow(status)
                    if let error = status.lastError {
                        MSANote(tone: .red, text: Text(error)) {
                            Button("Koble til på nytt") { pairing = true }.buttonStyle(.webSmallPrimary)
                        }
                    }
                }
            }
            if let status, status.paired == true, !pairing {
                MSATunnelSection(status: status) { next in await changed(next) }
            }
        }
        .task { await load() }
        .confirmationDialog("Koble serveren fra Skjold Cloud?", isPresented: $confirmUnpair, titleVisibility: .visible) {
            Button("Koble fra", role: .destructive) { Task { await unpair() } }
            Button("Avbryt", role: .cancel) {}
        } message: {
            Text("«Logg inn med Skjold» og fjerntilgang via Skjold-adressen slås av. Brukerne beholdes.")
        }
    }

    private func accountRow(_ status: MSACloudStatus) -> some View {
        let account = status.account
        let name = [account?.name, account?.email].compactMap { $0 }.first { !$0.isEmpty }
        let synced = MacRelative.text(status.lastSyncAt) ?? "aldri"
        let detail = "\(account?.email.map { "\($0) · " } ?? "")sist synkronisert \(synced)"
        return MacSettingsMediaRow(leading: {
            ProfileAvatarView(name: name ?? "S", avatarUrl: account?.picture, avatar: nil, size: 40)
        }, title: {
            Text(name ?? "Skjold-konto")
        }, detail: detail, control: {
            Button { Task { await sync() } } label: {
                Label(busy == "sync" ? "Synkroniserer …" : "Synkroniser", systemImage: "arrow.clockwise")
            }
            .buttonStyle(.webSmall)
            .disabled(busy != nil)
            Button("Koble fra") { confirmUnpair = true }
                .buttonStyle(.webSmallGhost)
                .disabled(busy != nil)
        })
    }

    private func load() async {
        do {
            status = try await model.api.msaCloudStatus()
            statusError = nil
        } catch is CancellationError {
        } catch {
            statusError = error.localizedDescription
        }
    }

    private func changed(_ next: MSACloudStatus?) async {
        if let next { status = next } else { await load() }
        await onChanged()
    }

    private func sync() async {
        busy = "sync"
        defer { busy = nil }
        do {
            let next = try await model.api.msaCloudSync()
            status = next
            router.show(next.lastError ?? "Synkronisert med Skjold Cloud", tone: next.lastError != nil ? .error : .success)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }

    private func unpair() async {
        busy = "unpair"
        defer { busy = nil }
        do {
            let r = try await model.api.msaCloudUnpair()
            if let warning = r.warning {
                router.show("Koblet fra lokalt. \(warning)", tone: .error)
            } else {
                router.show("Serveren er koblet fra Skjold Cloud", tone: .success)
            }
            await changed(nil)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}

// MARK: - Koble til med kode og QR (CloudPairPanel, variant «settings»)

struct MSACloudPairPanel: View {
    @Environment(AppModel.self) private var model
    let onApproved: (MSAPairStatus) -> Void
    @State private var stage: Stage = .starting
    @State private var pair: MSAPairStart?
    @State private var qr: CGImage?
    @State private var message: String?
    @State private var attempt = 0

    enum Stage { case starting, waiting, approved, expired, denied, failed }

    var body: some View {
        let dim = stage == .expired || stage == .denied || stage == .failed
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center, spacing: 24) {
                ZStack {
                    if pair != nil {
                        QRCodeCard(image: qr, size: 150)
                    } else {
                        RoundedRectangle(cornerRadius: 18, style: .continuous)
                            .fill(Color.white)
                            .frame(width: 150, height: 150)
                            .overlay { if stage == .starting { ProgressView().tint(.black) } }
                    }
                }
                .opacity(dim ? 0.35 : 1)
                .accessibilityLabel("QR-kode for å koble til Skjold Cloud")
                VStack(alignment: .leading, spacing: 8) {
                    Text("Koden din")
                        .font(.webMono(WebUI.fsLabel))
                        .tracking(1.5)
                        .textCase(.uppercase)
                        .foregroundStyle(WebUI.text3)
                    Text(pair?.userCode ?? "––––-––––")
                        .font(.webMono(30))
                        .foregroundStyle(dim ? WebUI.text3 : WebUI.text)
                        .textSelection(.enabled)
                    if stage == .waiting, let expires = pair?.expiresAt.flatMap(MacRelative.parse) {
                        TimelineView(.periodic(from: .now, by: 1)) { context in
                            Text("Utløper om \(Self.countdown(expires.timeIntervalSince(context.date)))")
                                .font(.web(WebUI.fsSmall))
                                .foregroundStyle(WebUI.text2)
                        }
                    }
                    Text(hint)
                        .font(.web(WebUI.fsSmall))
                        .foregroundStyle(WebUI.text2)
                        .tint(WebUI.accent)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: 360, alignment: .leading)
                }
            }
            HStack(spacing: 10) {
                switch stage {
                case .starting:
                    ProgressView().controlSize(.small)
                    Text("Henter kode fra Skjold …")
                case .waiting:
                    ProgressView().controlSize(.small)
                    Text("Venter på godkjenning i Skjold …")
                case .approved:
                    Text(message ?? "Godkjent")
                default:
                    EmptyView()
                }
            }
            .font(.web(WebUI.fsSmall))
            .foregroundStyle(WebUI.text2)
            if let error = errorText {
                WebErrorLine(text: error)
            }
            if dim {
                Button("Lag ny kode") { attempt += 1 }.buttonStyle(.webSmallPrimary)
            }
        }
        .task(id: attempt) { await run() }
    }

    private var hint: AttributedString {
        let whereText = pair?.verificationUri.map { $0.replacingOccurrences(of: "https://", with: "").replacingOccurrences(of: "http://", with: "") }
            ?? "hjem.skjold-lab.com/koble"
        var link = AttributedString(whereText)
        if let target = (pair?.verificationUriComplete ?? pair?.verificationUri).flatMap(URL.init(string:)) {
            link.link = target
        }
        return AttributedString("Skann med Skjold-appen, eller gå til ") + link + AttributedString(" og skriv inn koden.")
    }

    private var errorText: String? {
        switch stage {
        case .expired: "Koden er utløpt. Lag en ny kode."
        case .denied: "Koblingen ble avvist i Skjold."
        case .failed: message
        default: nil
        }
    }

    private static func countdown(_ seconds: TimeInterval) -> String {
        let s = max(0, Int(seconds))
        return "\(s / 60):\(String(format: "%02d", s % 60))"
    }

    private func run() async {
        stage = .starting
        pair = nil
        qr = nil
        message = nil
        let api = model.api
        let started: MSAPairStart
        do {
            started = try await api.msaPairStart()
        } catch is CancellationError {
            return
        } catch {
            message = error.localizedDescription
            stage = .failed
            return
        }
        let id = started.pairingId
        if Task.isCancelled {
            Task { try? await api.msaPairCancel(id) }
            return
        }
        pair = started
        qr = (started.verificationUriComplete ?? started.verificationUri).flatMap { QRCodeRenderer.image(for: $0) }
        stage = .waiting
        try? await Task.sleep(for: .milliseconds(1500))
        while !Task.isCancelled {
            do {
                let s = try await api.msaPairStatus(id)
                if Task.isCancelled { break }
                if s.status == "approved" {
                    stage = .approved
                    message = s.message
                    onApproved(s)
                    return
                }
                if s.status != "pending" {
                    message = s.status == "error" ? (s.message ?? "Koblingen feilet") : nil
                    stage = s.status == "error" ? .failed : (s.status == "denied" ? .denied : .expired)
                    return
                }
            } catch APIError.notFound {
                stage = .expired
                return
            } catch {
                // nettverksblipp – fortsett å spørre
            }
            try? await Task.sleep(for: .seconds(2))
        }
        // Avbrutt (Avbryt, ny kode eller siden lukket) før koblingen var ferdig.
        Task { try? await api.msaPairCancel(id) }
    }
}

// MARK: - Fjerntilgang med Skjold

struct MSATunnelSection: View {
    @Environment(MacRouter.self) private var router
    @Environment(AppModel.self) private var model
    let status: MSACloudStatus
    let onChanged: (MSACloudStatus?) async -> Void
    @State private var busy = false
    @State private var renaming = false
    @State private var name = ""
    @State private var nameError: String?

    private var remote: MSACloudRemote { status.remote ?? MSACloudRemote() }

    /// «media-<navn>.<sone>» → sonen og navnet.
    private var zone: String {
        guard let host = remote.hostname, host.hasPrefix("media-"), let dot = host.firstIndex(of: ".") else { return "skjold-lab.com" }
        return String(host[host.index(after: dot)...])
    }

    private var currentName: String {
        guard let host = remote.hostname, host.hasPrefix("media-"), let dot = host.firstIndex(of: ".") else { return "" }
        return String(host[host.index(host.startIndex, offsetBy: 6)..<dot])
    }

    private var tunnel: (label: String, tone: MacDot.Tone) {
        switch remote.status ?? "" {
        case "connected": ("Tilkoblet", .green)
        case "connecting": ("Kobler til", .amber)
        case "error": ("Feil", .red)
        default: ("Av", .none)
        }
    }

    var body: some View {
        let enabled = remote.enabled == true
        let available = remote.available == true
        MacSettingsGroup(title: "Fjerntilgang med Skjold",
                         description: "En sikker Skjold-adresse (Cloudflare-tunnel). Ingen portåpning eller ruteroppsett.") {
            MacSettingsRow(title: "Fjerntilgang",
                           detail: available ? "Nå serveren fra hvor som helst." : "Ikke tilgjengelig ennå i Skjold Cloud.",
                           disabledReason: !enabled ? remote.lastError : nil) {
                WebSwitch(isOn: Binding(get: { enabled }, set: { on in Task { await put(on) } }), label: "Fjerntilgang")
                    .disabled(busy || (!available && !enabled))
            }
            if enabled {
                MSARow(stack: true, label: {
                    MacDot(tone: tunnel.tone)
                    Text(tunnel.label)
                }, help: {
                    MSAHelpText(text: remote.status == "error" || remote.status == "connecting" ? remote.lastError : "Adressen appene bruker utenfra.")
                }, control: {
                    MSACopyText(text: remote.url ?? "")
                    Button { msaCopy(remote.url ?? "", router: router) } label: {
                        Label("Kopier", systemImage: "doc.on.doc")
                    }
                    .buttonStyle(.webSmall)
                    if !renaming {
                        Button("Bytt adresse") {
                            name = currentName
                            nameError = nil
                            renaming = true
                        }
                        .buttonStyle(.webSmall)
                    }
                })
            }
            if enabled && renaming {
                MSARow("Ny adresse",
                       help: nameError == nil ? "3–30 tegn: a–z, 0–9 og bindestrek. Den gamle adressen slutter å virke." : nil,
                       error: nameError, stack: true) {
                    MSAField(label: "Navn i adressen",
                             text: Binding(get: { name }, set: { name = $0.lowercased(); nameError = nil }),
                             mono: true, invalid: nameError != nil, width: 460,
                             prefix: "https://media-", suffix: ".\(zone)", maxLength: 30,
                             onSubmit: { Task { await rename() } })
                    Button("Avbryt") { renaming = false }.buttonStyle(.web).disabled(busy)
                    Button("Lagre") { Task { await rename() } }.buttonStyle(.webPrimary).disabled(busy)
                }
            }
        }
    }

    /// Samme regler som Skjold-hjem: 3–30 av a–z 0–9 -, ikke bindestrek først eller sist, og ikke «--».
    static func validName(_ n: String) -> Bool {
        guard (3...30).contains(n.count), !n.hasPrefix("-"), !n.hasSuffix("-"), !n.contains("--") else { return false }
        return n.allSatisfy { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" }
    }

    private func rename() async {
        let n = name.trimmingCharacters(in: .whitespaces).lowercased()
        guard Self.validName(n) else {
            nameError = "3–30 tegn: a–z, 0–9 og bindestrek (ikke først, sist eller to på rad)."
            return
        }
        nameError = nil
        await put(true, name: n)
    }

    private func put(_ enabled: Bool, name newName: String? = nil) async {
        busy = true
        defer { busy = false }
        do {
            let next = try await model.api.msaCloudSetRemote(enabled: enabled, name: newName)
            await onChanged(next)
            renaming = false
            let text = enabled ? (newName != nil ? "Ny adresse: \(next.remote?.url ?? "")" : "Fjerntilgang er slått på") : "Fjerntilgang er slått av"
            router.show(text, tone: .success)
        } catch {
            if newName != nil { nameError = error.localizedDescription } else { router.show(error.localizedDescription, tone: .error) }
        }
    }
}

// MARK: - Lokal adresse (casting og Skjold Cloud)

struct MSALocalAddressSection: View {
    @Environment(AppModel.self) private var model
    @Environment(MacRouter.self) private var router
    @State private var info: MSALocalAddress?
    @State private var error: String?
    @State private var draft: String?
    @State private var busy = false

    private static func source(_ s: String?) -> (label: String, tone: MacAPill.Tone)? {
        switch s ?? "" {
        case "learned", "interfaces": ("Funnet automatisk", .green)
        case "env": ("Fra miljøvariabel", .blue)
        case "manual": ("Satt manuelt", .gold)
        default: nil
        }
    }

    var body: some View {
        MacSettingsGroup(title: "Lokal adresse (casting og Skjold Cloud)",
                         description: "Adressen TV-er og andre enheter på hjemmenettet bruker for å nå serveren.") {
            if let error {
                MacSettingsEmpty(title: "Kunne ikke laste", message: error)
            }
            if let d = info {
                let value = draft ?? d.manual ?? ""
                let env = d.env == true
                let manual = d.manual ?? ""
                if let url = d.url, !url.isEmpty {
                    MacSettingsRow(title: "Lokal adresse", detail: help(d)) {
                        Text(url).font(.webMono(WebUI.fsSmall)).foregroundStyle(WebUI.text).textSelection(.enabled)
                        if let source = Self.source(d.source) {
                            MacAPill(text: source.label, tone: source.tone)
                        }
                    }
                } else {
                    MSARow("Lokal adresse", stack: true) {
                        MSANote(tone: .amber, inRow: false,
                                text: Text("Åpne Skjold én gang på den lokale adressen (for eksempel http://192.168.1.20:7979), så finner serveren den selv."))
                    }
                }
                MSARow("Overstyr", help: "La stå tom for å la Skjold finne adressen selv. Flere adresser skilles med komma.",
                       stack: true,
                       disabledReason: env ? "SKJOLD_LOCAL_URLS er satt og går foran. Fjern den i Docker-malen for å endre adressen her." : nil) {
                    MSAField(label: "Overstyr lokal adresse",
                             text: Binding(get: { value }, set: { draft = $0 }),
                             prompt: "http://192.168.1.20:7979", mono: true, width: nil,
                             onSubmit: { Task { await save(trimmed(value)) } })
                        .disabled(busy || env)
                    Button("Lagre") { Task { await save(trimmed(value)) } }
                        .buttonStyle(.webSmallPrimary)
                        .disabled(busy || env || value.trimmingCharacters(in: .whitespaces) == manual)
                    Button("Bruk automatisk") { Task { await save(nil) } }
                        .buttonStyle(.webSmall)
                        .disabled(busy || env || (manual.isEmpty && draft == nil))
                }
            } else if error == nil {
                MacSettingsEmpty(title: "Laster …")
            }
        }
        .task { await load() }
    }

    private func trimmed(_ value: String) -> String? {
        let t = value.trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? nil : t
    }

    private func help(_ d: MSALocalAddress) -> String {
        switch d.source ?? "" {
        case "env": return "Satt med SKJOLD_LOCAL_URLS i Docker-malen. Den går foran alt annet."
        case "learned" where d.learned?.at != nil:
            return "Sist sett \(MacAgo.text(d.learned?.at)). Chromecast og AirPlay henter strømmen herfra."
        case "interfaces": return "Fra serverens nettverkskort. Chromecast og AirPlay henter strømmen herfra."
        default: return "Chromecast og AirPlay henter strømmen herfra."
        }
    }

    private func load() async {
        do {
            info = try await model.api.msaLocalAddress()
            error = nil
        } catch is CancellationError {
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func save(_ url: String?) async {
        busy = true
        defer { busy = false }
        do {
            info = try await model.api.msaSetLocalAddress(url)
            draft = nil
            router.show(url != nil ? "Den lokale adressen er lagret" : "Skjold finner den lokale adressen selv", tone: .success)
        } catch {
            router.show(error.localizedDescription, tone: .error)
        }
    }
}
#endif
