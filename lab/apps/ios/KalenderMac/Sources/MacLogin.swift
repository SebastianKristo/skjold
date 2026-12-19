import SwiftUI
import AppKit

/* ---------------- Kalender for Mac – innloggingen ---------------- */
// Skjermen er MacLogin41View (uten serverfelt, prompt 41). Tannhjulet øverst til høyre åpner arket «Server» (prompt 89).
// Fase 4: den gamle skjermen med serverfelt (MacLoginView, prompt 34) ble aldri vist og er fjernet. Tannhjulet og
// «Server: …»-linja som bare lå der, er flyttet hit, så de faktisk vises.

struct MacLoginField: View {
    @Environment(\.mk) private var t
    let title: String
    @Binding var text: String
    let secure: Bool
    var onSubmit: (() -> Void)? = nil

    var body: some View {
        Group {
            if secure {
                SecureField(title, text: $text).onSubmit { onSubmit?() }
            } else {
                TextField(title, text: $text).onSubmit { onSubmit?() }
            }
        }
        .textFieldStyle(.plain)
        .disableAutocorrection(true)
        .font(MacFont.ui(14, .medium))
        .foregroundColor(t.ink)
        .padding(.horizontal, 14)
        .frame(height: 42)
        .background(RoundedRectangle(cornerRadius: 12).fill(t.card))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(t.line, lineWidth: 1))
    }
}

/* ---------------- Prompt 41: Kalender for Mac – innlogging uten serveradresse (samme PKCE-flyt som iPhone) ---------------- */
// «Fortsett som …» via delt Nøkkelring på Mac (krever Team ID + keychain-access-groups), «Logg inn med Homelab-appen»
// (homelab://app-auth når Homelab finnes på Mac-en, ellers godkjenning på web-siden <server>/app-auth i nettleseren; svaret
// kommer tilbake som kalender://auth?code=…&state=…) og «Bruk brukernavn og passord». Ingen adresse spørres om.
// @Observable (macOS 14, Fase 4). Ingen tilstand skrives under tegning – bare fra knapper og ferdige nettkall.

@MainActor
@Observable
final class MacLogin41Model {
    static let shared: MacLogin41Model = MacLogin41Model()

    /// start | wait | err | pw
    var phase: String = "start"
    var error: String = ""
    var step: Int = 0
    var busy: Bool = false
    var needsCode: Bool = false
    var offerServer: Bool = false
    var serverOpen: Bool = false
    /// Prompt 51: ny enhet venter på godkjenning (fase «approve51»). pollKey vises aldri.
    var approval51: KalApproval51? = nil
    /// «Logg inn med Skjold»: vises bare når serveren sier at det er mulig (skjoldInnlogging i /api/discovery).
    var skjold: Bool = false
    /// Venter på «Logg inn med Skjold» (ikke Skjoldlab-appen): ventevisningen viser da Skjold-stegene.
    var skjoldFlyt: Bool = false
    @ObservationIgnored private var waitId: Int = 0

    /// Prompt 43: leses fra bufferen (KalShared41 leser aldri Nøkkelringen på hovedtråden på Mac). `quickTick` tegner på nytt
    /// når bakgrunnslesingen er ferdig.
    private(set) var quickTick: Int = 0

    init() {
        Task { @MainActor in
            await KalShared41.preload43()
            self.quickTick += 1
        }
    }

    var quickName: String? {
        guard let d = KalShared41.device() else { return nil }
        return d.display.isEmpty ? "Skjoldlab-kontoen" : d.display
    }

    private func cands() -> [String] {
        let last: String = UserDefaults.standard.string(forKey: "mac.lastServer") ?? ""
        var extra: [String] = MacSession.bases
        if !last.isEmpty { extra.append(last) }
        return KalAuth41.candidates(extra: extra)
    }

    func quick() {
        guard let d = KalShared41.device() else { return }
        phase = "wait"
        step = 3
        error = ""
        Task { @MainActor in
            do {
                let s: KalSession41 = try await KalAuth41.deviceExchange(d)
                finish(s)
            } catch let e as KalAuth41Error {
                fail(KalAuth41.message(e), server: e.status == 0)
            } catch {
                fail(error.localizedDescription, server: false)
            }
        }
    }

    /// Spør serveren om «Logg inn med Skjold» er mulig, så knappen kan vises.
    func sjekkSkjold() {
        let list: [String] = cands()
        Task { @MainActor in
            guard let base = await KalAuth41.firstReachable(Array(list.prefix(3))) else { self.skjold = false; return }
            self.skjold = await SkjoldInnloggingSjekk.mulig(base: base)
        }
    }

    /// «Logg inn med Skjold»: serverens /api/auth/skjold/start åpnes i nettleseren. Skjold-kontoen må være koblet til en
    /// bruker i Skjoldlab, og fra internett kreves tofaktor i nettleseren. Serveren sender til kalender://auth?code=…&state=…
    /// som «Logg inn med Skjoldlab-appen», og handleRedirect bytter koden (PKCE).
    func viaSkjold(_ metode: String = "") {
        error = ""
        step = 0
        phase = "wait"
        skjoldFlyt = true
        waitId += 1
        let id: Int = waitId
        let list: [String] = cands()
        Task { @MainActor in
            let base: String = await KalAuth41.firstReachable(Array(list.prefix(3))) ?? (list.first ?? KalAuth41.defaultBase)
            if self.waitId != id { return }
            let p: KalPending41 = KalAuth41.begin(base: base)
            if let u = URL(string: KalAuth41.trim(base) + "/api/auth/skjold/start?" + KalAuth41.query(p) + "&metode=" + metode), NSWorkspace.shared.open(u) {
                self.step = 1
            } else {
                self.fail("Fant ikke serveren. Logg inn med brukernavn og passord.", server: true)
            }
        }
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 300_000_000_000)
            if self.phase == "wait" && self.waitId == id && self.step < 2 {
                self.fail("Fikk ikke svar fra innloggingen med Skjold. Prøv igjen.", server: false)
            }
        }
    }

    func viaApp() {
        skjoldFlyt = false
        error = ""
        step = 0
        phase = "wait"
        waitId += 1
        let id: Int = waitId
        let list: [String] = cands()
        Task { @MainActor in
            let base: String = await KalAuth41.firstReachable(Array(list.prefix(3))) ?? (list.first ?? KalAuth41.defaultBase)
            if self.waitId != id { return }
            let p: KalPending41 = KalAuth41.begin(base: base)
            var opened: Bool = false
            if let sch = KalAuth41.schemeURL(p), NSWorkspace.shared.urlForApplication(toOpen: sch) != nil {
                opened = NSWorkspace.shared.open(sch)
            }
            if !opened, let web = KalAuth41.webURL(p, base: base) { opened = NSWorkspace.shared.open(web) }
            if opened {
                self.step = 1
            } else {
                self.fail("Fant ikke Skjoldlab. Logg inn med brukernavn og passord.", server: true)
            }
        }
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 180_000_000_000)
            if self.phase == "wait" && self.waitId == id && self.step < 2 {
                self.fail("Skjoldlab svarte ikke. Sjekk at Skjoldlab er innlogget, og prøv igjen.", server: false)
            }
        }
    }

    func handleRedirect(_ url: URL) {
        let items: [URLQueryItem] = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func q(_ k: String) -> String? {
            let v: String? = items.first(where: { (i: URLQueryItem) -> Bool in i.name == k })?.value
            return (v ?? "").isEmpty ? nil : v
        }
        waitId += 1
        if let err = q("error") {
            KalAuth41.clearPending()
            // «Logg inn med Skjold» sender en forklaring i error_description (f.eks. at kontoen ikke er koblet).
            if let beskrivelse = q("error_description") {
                fail(beskrivelse, server: false)
                return
            }
            fail(err.contains("denied") || err.contains("avvist") ? "Innloggingen ble avvist i Skjoldlab." : "Skjoldlab: " + err, server: false)
            return
        }
        guard let code = q("code"), let state = q("state") else { return }
        phase = "wait"
        step = 2
        Task { @MainActor in
            do {
                let s: KalSession41 = try await KalAuth41.exchange(code: code, state: state, server: q("server") ?? q("base"))
                self.step = 3
                finish(s)
            } catch let e as KalAuth41Error {
                fail(KalAuth41.message(e), server: e.status == 0)
            } catch {
                fail(error.localizedDescription, server: false)
            }
        }
    }

    func cancel() {
        waitId += 1
        KalAuth41.clearPending()
        phase = "start"
    }

    func password(user: String, pass: String, code: String) {
        let u: String = user.trimmingCharacters(in: .whitespaces)
        if u.isEmpty || pass.isEmpty {
            error = "Skriv inn brukernavn og passord."
            return
        }
        busy = true
        error = ""
        offerServer = false
        let list: [String] = cands()
        Task { @MainActor in
            guard let base = await KalAuth41.firstReachable(list) else {
                busy = false
                error = "Får ikke kontakt med Skjoldlab."
                offerServer = true
                return
            }
            do {
                let r: MacAuth.Result = try await MacAuth.login(base: base, username: u, password: pass, code: code)
                UserDefaults.standard.set(base, forKey: "mac.lastServer")
                UserDefaults.standard.set(u, forKey: "mac.lastUser")
                busy = false
                finish(KalSession41(token: r.token, refresh: "", user: r.user, base: base))
            } catch let f as MacAuth.Failure {
                busy = false
                if let ap = f.approval51 {
                    startApproval51(ap)
                    return
                }
                error = f.message
                if f.needsCode { needsCode = true }
            } catch {
                busy = false
                self.error = error.localizedDescription
            }
        }
    }

    /// Prompt 51: poller statusUrl til innloggingen er godkjent fra en kjent enhet, og fullfører med finishUrl.
    func startApproval51(_ ap: KalApproval51) {
        waitId += 1
        let id: Int = waitId
        approval51 = ap
        error = ""
        phase = "approve51"
        Task { @MainActor in
            let r: KalApprove51Outcome = await KalApprove51.run(ap) { () -> Bool in self.waitId != id }
            if self.waitId != id { return }
            self.approval51 = nil
            switch r {
            case .done(let s):
                self.finish(s)
            case .cancelled:
                return
            default:
                self.error = KalApprove51.message(r)
                self.phase = "pw"
            }
        }
    }

    func cancelApproval51() {
        waitId += 1
        approval51 = nil
        error = ""
        phase = "start"
    }

    private func finish(_ s: KalSession41) {
        var bases: [String] = [s.base]
        for b in cands() where b != s.base && !bases.contains(b) && bases.count < 3 { bases.append(b) }
        MacStore.shared.didLogin(bases: bases, token: s.token, user: s.user)
        phase = "start"
        step = 0
        error = ""
        MacStore.shared.showToast("✓ Logget inn som " + (s.user.isEmpty ? "Skjoldlab-kontoen" : s.user), undo: "")
        Task { await MacLogin41Model.syncServers() }
        // Prompt 51: flagg, ventende enheter og «Nytt i denne versjonen» for den nye innloggingen.
        KalSec51Model.shared.didLogin()
    }

    private func fail(_ msg: String, server: Bool) {
        error = msg
        offerServer = server
        phase = "err"
    }

    /// Lokal/ekstern adresse fra serveren (Bytt automatisk: lokal når den svarer < 300 ms).
    static func syncServers() async {
        let ok: Bool = await KalServer41.refresh()
        if !ok { return }
        let ordered: [String] = await KalServer41.choose()
        guard MacSession.token != nil, !ordered.isEmpty else { return }
        var bases: [String] = ordered
        for b in MacSession.bases where !bases.contains(b) { bases.append(b) }
        // Prompt 43: bare adressene. Før ble tokenet skrevet til Nøkkelringen på hovedtråden ved hver aktivering (frysing).
        if bases != MacSession.bases { MacSession.saveBases(bases) }
    }
}

struct MacLogin41View: View {
    @Environment(\.mk) private var t
    @Bindable var m: MacLogin41Model = MacLogin41Model.shared
    @State private var user: String = UserDefaults.standard.string(forKey: "mac.lastUser") ?? ""
    @State private var pass: String = ""
    @State private var code: String = ""
    @State private var server: String = UserDefaults.standard.string(forKey: "kal41.manual") ?? ""
    /// Prompt 89: arket «Server» fra tannhjulet øverst til høyre.
    @State private var serverSheet: Bool = false
    /// Verten som vises under knappene («Server: os.smarthjemeksperten.no»).
    @State private var serverHost: String = KalSrv89.displayHost

    var body: some View {
        VStack(spacing: 18) {
            MacAppIcon(size: 84).shadow(color: Color.black.opacity(0.18), radius: 8, y: 4)
            VStack(spacing: 6) {
                Text(title).font(MacFont.serif(30)).foregroundColor(t.ink)
                if !subtitle.isEmpty {
                    Text(subtitle).font(MacFont.ui(14)).foregroundColor(t.mut).multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: 340)
            content.frame(width: 340)
        }
        .padding(40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background { Image("FjordInnlogging").resizable().scaledToFill().overlay(t.bg.opacity(0.82)).ignoresSafeArea().allowsHitTesting(false) }
        // Prompt 89: tannhjulet øverst til høyre åpner arket «Server» (samme lagring som Innstillinger → Kontoer → Server).
        .overlay(alignment: .topTrailing) {
            if m.phase == "start" || m.phase == "pw" || m.phase == "err" {
                MacLogin89Gear { serverSheet = true }.padding(10)
            }
        }
        .sheet(isPresented: $serverSheet) {
            MacLogin89Sheet(onSave: { (_: String) in
                server = UserDefaults.standard.string(forKey: "kal41.manual") ?? ""
                serverHost = KalSrv89.displayHost
                m.offerServer = false
                m.error = ""
            }, onClose: { serverSheet = false }).environment(\.mk, t)
        }
    }

    /// Prompt 89: valgt server i liten grå tekst under knappene. Trykk åpner arket «Server».
    private var serverLine: some View {
        Button(action: { serverSheet = true }) {
            Text("Server: " + serverHost)
                .font(MacFont.ui(11.5)).foregroundColor(t.mut2).lineLimit(1).truncationMode(.middle)
                .frame(maxWidth: .infinity, minHeight: 28)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help("Endre serveradresse")
    }

    private var title: String {
        if m.phase == "wait" { return m.skjoldFlyt ? "Logg inn med Skjold" : "Godkjenn i Skjoldlab" }
        if m.phase == "err" { return "Fikk ikke logget inn" }
        if m.phase == "qr" { return "Logg inn med QR-kode" }
        if m.phase == "approve51" { return "Venter på godkjenning" }
        return "Velkommen til Kalender"
    }

    private var subtitle: String {
        if m.phase == "wait" {
            return m.skjoldFlyt ? "Logg inn med Skjold-kontoen i nettleseren. Du kommer tilbake hit av deg selv."
                : "Godkjenn innloggingen i Skjoldlab eller i nettleseren. Du kommer tilbake hit av deg selv."
        }
        if m.phase == "err" || m.phase == "qr" { return "" }
        if m.phase == "approve51" { return "Denne Mac-en er ny for kontoen din." }
        return "Bruk samme konto som i Skjoldlab. Kalendere, bursdager og frister synkes med en gang."
    }

    @ViewBuilder private var content: some View {
        switch m.phase {
        case "wait": waitView
        case "err": errView
        case "pw": pwView
        // Prompt 46: QR-koden (skannes med Papir Finans eller en innlogget Kalender på mobilen).
        case "qr": MacLoginQR46(back: { m.phase = "start" })
        // Prompt 51: ny enhet må godkjennes fra en kjent enhet (MacSecurity.swift).
        case "approve51": MacApprove51Wait(m: m)
        default: startView
        }
    }

    private func big(_ title: String, filled: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(MacFont.ui(14, .bold)).foregroundColor(filled ? t.bg : t.ink)
                .frame(maxWidth: .infinity).frame(height: 44)
                .background(Capsule().fill(filled ? t.ink : t.card))
                .overlay(Capsule().strokeBorder(filled ? Color.clear : t.line, lineWidth: 1))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func quiet(_ title: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(MacFont.ui(13, .bold)).foregroundColor(t.mut).frame(height: 32)
        }
        .buttonStyle(.plain)
    }

    private var startView: some View {
        VStack(spacing: 10) {
            if let n = m.quickName {
                Button(action: { m.quick() }) {
                    HStack(spacing: 12) {
                        Text(String(n.prefix(1)).uppercased()).font(MacFont.ui(15, .bold)).foregroundColor(Color.white)
                            .frame(width: 38, height: 38).background(Circle().fill(MacTheme.brandRed))
                        VStack(alignment: .leading, spacing: 1) {
                            Text("Fortsett som " + n).font(MacFont.ui(14.5, .bold))
                            Text("Innlogget i Skjoldlab på denne Mac-en").font(MacFont.ui(12)).opacity(0.75)
                        }
                        Spacer()
                        Image(systemName: "chevron.right").font(MacFont.ui(13, .semibold)).accessibilityHidden(true)
                    }
                    .foregroundColor(t.bg)
                    .padding(.horizontal, 12).frame(height: 56)
                    .background(RoundedRectangle(cornerRadius: 18).fill(t.ink))
                    .contentShape(RoundedRectangle(cornerRadius: 18))
                }
                .buttonStyle(.plain)
            }
            // «Logg inn med Skjold» bare når serveren sier at det er mulig (Skjold-kontoen må være koblet i Skjoldlab).
            if m.skjold {
                SkjoldKontoKnapp(action: { m.viaSkjold() })
                Menu {
                    Button("Passkey") { m.viaSkjold("passkey") }
                    Button("QR-kode") { m.viaSkjold("qr") }
                    Button("Passord") { m.viaSkjold("passord") }
                    Button("Glemt Skjold-passordet?") { m.viaSkjold("reset") }
                } label: {
                    Label("Flere måter å logge inn med Skjold", systemImage: "ellipsis.circle")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            }
            big("Logg inn med Skjoldlab-appen", filled: false) { m.viaApp() }
            big("Logg inn med QR-kode", filled: false) { m.phase = "qr" }
            quiet("Bruk brukernavn og passord") { m.phase = "pw" }
            serverLine
        }
        .task { m.sjekkSkjold() }
    }

    private var waitView: some View {
        VStack(spacing: 14) {
            ProgressView().controlSize(.regular)
            VStack(alignment: .leading, spacing: 6) {
                stepRow(0, m.skjoldFlyt ? "Åpner Skjold-kontoen i nettleseren" : "Åpner Skjoldlab")
                stepRow(1, m.skjoldFlyt ? "Logg inn (og skriv koden fra internett)" : "Godkjenn i Skjoldlab")
                stepRow(2, "Sender deg tilbake til Kalender")
                stepRow(3, "Henter kalenderne dine")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 14).fill(t.card))
            HStack(spacing: 8) {
                big(m.skjoldFlyt ? "Åpne Skjold igjen" : "Åpne Skjoldlab igjen", filled: false) { if m.skjoldFlyt { m.viaSkjold() } else { m.viaApp() } }
                quiet("Avbryt") { m.cancel() }
            }
        }
    }

    private func stepRow(_ i: Int, _ text: String) -> some View {
        HStack(spacing: 10) {
            Text(i < m.step ? "✓" : (i == m.step ? "•" : "·")).font(MacFont.ui(13, .bold)).frame(width: 16)
            Text(text).font(MacFont.ui(13, i == m.step ? .bold : .medium))
        }
        .foregroundColor(i <= m.step ? t.ink : t.mut)
    }

    private var errView: some View {
        VStack(spacing: 10) {
            Text(m.error).font(MacFont.ui(13)).foregroundColor(t.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(12)
                .background(RoundedRectangle(cornerRadius: 14).fill(t.card))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(MacTheme.brandRed, lineWidth: 1.5))
            big("Prøv igjen", filled: true) { if m.skjoldFlyt { m.viaSkjold() } else { m.viaApp() } }
            quiet("Bruk brukernavn og passord") { m.phase = "pw" }
            if m.offerServer { serverLink }
        }
    }

    private var pwView: some View {
        VStack(spacing: 10) {
            MacLoginField(title: "Brukernavn", text: $user, secure: false)
            MacLoginField(title: "Passord", text: $pass, secure: true, onSubmit: submit)
            if m.needsCode { MacLoginField(title: "Kode (6 sifre)", text: $code, secure: false, onSubmit: submit) }
            if !m.error.isEmpty {
                Text(m.error).font(MacFont.ui(12.5)).foregroundColor(t.acc)
                    .frame(maxWidth: .infinity, alignment: .leading).fixedSize(horizontal: false, vertical: true)
            }
            big(m.busy ? "Logger inn …" : "Logg inn", filled: true) { submit() }
                .keyboardShortcut(.defaultAction)
                .disabled(m.busy)
            if m.offerServer { serverLink }
            serverLine
            quiet("‹ Tilbake") {
                m.error = ""
                m.phase = "start"
            }
        }
    }

    @ViewBuilder private var serverLink: some View {
        if m.serverOpen {
            VStack(alignment: .leading, spacing: 6) {
                MacLoginField(title: KalAuth41.defaultBase, text: $server, secure: false, onSubmit: saveServer)
                HStack {
                    Button("Lagre") { saveServer() }
                    Button("Avbryt") { m.serverOpen = false }
                }
            }
        } else {
            Button(action: { m.serverOpen = true }) {
                Text("Endre serveradresse").font(MacFont.ui(12.5, .semibold)).foregroundColor(t.acc)
            }
            .buttonStyle(.plain)
        }
    }

    private func saveServer() {
        let s: String = MacAuth.normalize(server)
        if !(s.hasPrefix("http://") || s.hasPrefix("https://")) { return }
        UserDefaults.standard.set(s, forKey: "kal41.manual")
        m.serverOpen = false
        m.offerServer = false
        m.error = ""
    }

    private func submit() {
        m.password(user: user, pass: pass, code: code)
    }
}

/* ---------------- Prompt 89 (IOS89): Kalender for Mac – tannhjul for serveradresse på innloggingen ----------------
 Tannhjulet (gearshape) øverst til høyre åpner arket «Server»: Ekstern og Lokal adresse, «Test tilkobling» (GET /api/health),
 «Tilbakestill til standard», Lagre / Avbryt. Samme lagring som Innstillinger → Kontoer → Server (KalSrv89 → KalSrv47 / KalServer41).
 Lagre fyller også serverfeltet på innloggingen med den eksterne adressen. */

enum MacLogin89 {
    /// mac.lastServer: nøyaktig den gamle feilstavede standarden → ny standard (KalSrv89.fixed).
    static func migrate() {
        let u: UserDefaults = UserDefaults.standard
        if let v = u.string(forKey: "mac.lastServer"), let n = KalSrv89.fixed(v) { u.set(n, forKey: "mac.lastServer") }
    }
}

struct MacLogin89Gear: View {
    @Environment(\.mk) private var t
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "gearshape")
                .font(.system(size: 17, weight: .semibold))
                .foregroundColor(t.mut)
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .help("Server")
        .accessibilityLabel("Server")
    }
}

struct MacLogin89Sheet: View {
    @Environment(\.mk) private var t
    let onSave: (String) -> Void
    let onClose: () -> Void
    @State private var external: String = ""
    @State private var local: String = ""
    @State private var extText: String = ""
    @State private var extOk: Bool = false
    @State private var locText: String = ""
    @State private var locOk: Bool = false
    @State private var testing: Bool = false
    @State private var error: String = ""
    @State private var busy: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Server").font(MacFont.serif(28)).foregroundColor(t.ink)
            Text("Adressene til Skjoldlab-serveren. De samme verdiene finnes i Innstillinger → Kontoer → Server.")
                .font(MacFont.ui(12.5)).foregroundColor(t.mut).fixedSize(horizontal: false, vertical: true)
            field("Ekstern adresse", KalSrv47.standardExternal, $external, extText, extOk)
            field("Lokal adresse", KalSrv47.localPlaceholder, $local, locText, locOk)
            if !error.isEmpty {
                Text(error).font(MacFont.ui(12.5, .semibold)).foregroundColor(t.red).fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: 8) {
                MacPill(title: testing ? "Tester …" : "Test tilkobling", filled: false, enabled: !testing) { test() }
                MacPill(title: "Tilbakestill til standard", filled: false) { reset() }
            }
            HStack(spacing: 8) {
                Spacer()
                MacPill(title: "Avbryt", filled: false) { onClose() }
                MacPill(title: busy ? "Lagrer …" : "Lagre", enabled: !busy) { save() }
            }
        }
        .padding(24)
        .frame(width: 440)
        .background(t.bg)
        .onAppear {
            external = KalSrv89.external
            local = KalSrv89.local
        }
    }

    private func field(_ title: String, _ placeholder: String, _ text: Binding<String>, _ result: String, _ ok: Bool) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(title).font(MacFont.ui(12.5, .bold)).foregroundColor(t.ink)
            MacLoginField(title: placeholder, text: text, secure: false)
            if !result.isEmpty {
                Text(result).font(MacFont.ui(12, .semibold)).foregroundColor(ok ? t.green : t.red)
            }
        }
    }

    private func reset() {
        external = KalSrv47.standardExternal
        local = KalSrv47.resetLocal(local)
        extText = ""
        locText = ""
        error = ""
    }

    private func test() {
        testing = true
        extText = ""
        locText = ""
        let e: String = external
        let l: String = local
        Task { @MainActor in
            let r1: (ok: Bool, text: String) = await KalSrv89.health(e)
            extOk = r1.ok
            extText = r1.text
            if !KalSrv89.clean(l).isEmpty {
                let r2: (ok: Bool, text: String) = await KalSrv89.health(l)
                locOk = r2.ok
                locText = r2.text
            }
            testing = false
        }
    }

    private func save() {
        let e: String = KalSrv89.clean(external)
        let l: String = KalSrv89.clean(local)
        if !KalSrv89.valid(e) {
            error = "Ekstern adresse må starte med http:// eller https://"
            return
        }
        if !l.isEmpty && !KalSrv89.valid(l) {
            error = "Lokal adresse må starte med http:// eller https://"
            return
        }
        busy = true
        let logged: Bool = MacStore.shared.loggedIn
        Task { @MainActor in
            _ = await KalSrv89.save(external: e, local: l, loggedIn: logged, device: KalDev44.name)
            busy = false
            onSave(e)
            onClose()
        }
    }
}
