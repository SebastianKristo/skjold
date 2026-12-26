import Security
import SwiftUI

@MainActor @Observable
final class GlimtAIKonto {
    static let delt = GlimtAIKonto()
    private struct Tilgang: Codable {
        var base: String
        var token: String
        var modell: GlimtAIModell?
        var utloeper: Date
    }
    private let sok: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "Huske6.GlimtAI",
        kSecAttrAccount as String: "lokal",
        kSecAttrSynchronizable as String: false
    ]
    private var tilgang: Tilgang?
    private(set) var modeller: [GlimtAIModell] = []
    private(set) var status = "Ikke tilkoblet"
    private(set) var base = ""
    var modell: GlimtAIModell? { tilgang?.modell }
    var aapneArk = 0
    var visHandlinger: Bool { modell != nil || aapneArk > 0 }
    var koblet: Bool { tilgang != nil }
    var simulert: Bool {
        #if DEBUG
        Demo.aktiv && ProcessInfo.processInfo.arguments.contains("-glimt-test")
        #else
        false
        #endif
    }

    private init() {
        #if DEBUG
        if simulert {
            if !ProcessInfo.processInfo.arguments.contains("-glimt-av") { testkonto() }
            return
        }
        #endif
        var q = sok
        q[kSecReturnData as String] = true
        var svar: CFTypeRef?
        if SecItemCopyMatching(q as CFDictionary, &svar) == errSecSuccess,
           let data = svar as? Data, let t = try? JSONDecoder().decode(Tilgang.self, from: data) {
            base = t.base
            tilgang = t
            if t.utloeper <= .now { utloep() }
            else { status = "Tilkoblet · sjekkes før sending" }
        }
    }

    #if DEBUG
    private func testkonto() {
        let m = Demo.glimtAIModell
        base = Demo.glimtAIAdresse
        modeller = [m]
        status = "Simulert"
        tilgang = Tilgang(base: base, token: "", modell: m, utloeper: .distantFuture)
    }
    #endif

    private func skriv(_ t: Tilgang) throws {
        if !simulert {
            let felt: [String: Any] = [
                kSecValueData as String: try JSONEncoder().encode(t),
                kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            ]
            var kode = SecItemUpdate(sok as CFDictionary, felt as CFDictionary)
            if kode == errSecItemNotFound { kode = SecItemAdd(sok.merging(felt) { _, ny in ny } as CFDictionary, nil) }
            guard kode == errSecSuccess else { throw GlimtAIFeil.lagring }
        }
        tilgang = t
        base = t.base
    }

    func utloep() {
        tilgang = nil
        modeller = []
        status = "Koble til på nytt."
        if !simulert {
            UserDefaults.standard.removeObject(forKey: "GlimtAI.notat")
            let kode = SecItemDelete(sok as CFDictionary)
            if kode != errSecSuccess && kode != errSecItemNotFound { status = "Kunne ikke slette nøkkelen. Lås opp og prøv igjen." }
        }
    }

    private func nett() throws -> GlimtAINett {
        guard let t = tilgang, t.utloeper > .now else { utloep(); throw GlimtAIFeil.tilgang }
        return GlimtAINett(adresse: try GlimtAIAdresse(t.base), tilgang: t.token)
    }

    func koble(_ a: GlimtAIAdresse, kode: String) async throws {
        #if DEBUG
        if simulert {
            guard Demo.glimtAIKode(kode) else { throw GlimtAIFeil.kode }
            testkonto()
            return
        }
        #endif
        let token = try await GlimtAINett(adresse: a).bytt(kode)
        try Task.checkCancellation()
        try skriv(Tilgang(base: a.base, token: token, modell: nil, utloeper: Date.now.addingTimeInterval(8 * 3600)))
        status = "Tilkoblet"
        try await sjekk()
    }

    func velg(_ m: GlimtAIModell) throws {
        guard var t = tilgang, m.lokal, modeller.contains(m) else { throw GlimtAIFeil.modell }
        t.modell = m
        try skriv(t)
        status = "Modell valgt"
    }

    func sjekk() async throws {
        if simulert { return }
        status = "Sjekker status"
        let n = try nett()
        modeller = try await n.modeller()
        guard let m = modell else {
            status = modeller.isEmpty ? "Ingen lokale modeller" : "Velg lokal modell"
            return
        }
        guard modeller.contains(m) else { status = "Modellen er endret eller mangler. Velg på nytt."; return }
        switch try await n.status(m) {
        case "klar": status = "Klar"
        case "mangler_modell": status = "Modellen er ikke installert"
        default: status = "Modellen er utilgjengelig"
        }
    }

    func mislyktes() { if koblet { status = "Kunne ikke sjekke status" } }

    func kobleFra() async {
        let n = try? nett()
        utloep()
        if status.contains("slette") { return }
        status = "Frakoblet"
        if let n, !simulert {
            do { _ = try await n.send(.ut, Data("{}".utf8)) }
            catch { status = "Frakoblet her. Glimt kunne ikke bekrefte utlogging." }
        }
    }

    func klient() throws -> any GlimtAI {
        guard let modell else { throw GlimtAIFeil.modell }
        #if DEBUG
        if simulert {
            return Demo.glimtAIKlient()
        }
        #endif
        return GlimtAIChat(nett: try nett(), modell: modell)
    }
}

struct GlimtAIInnstillinger: View {
    private let konto = GlimtAIKonto.delt
    @Environment(\.openURL) private var aapne
    @AppStorage("GlimtAI.notat") private var notat = false
    @State private var adresse = ""
    @State private var kode = ""
    @State private var feil = ""
    @State private var jobb: Task<Void, Never>?
    @State private var startet: GlimtAIAdresse?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Glimt").font(.snart(29, .fet, .title)).accessibilityAddTraits(.isHeader)
                Text(konto.status).font(.rad)
                Group {
                    if konto.koblet {
                        Text(verbatim: konto.base)
                        if let m = konto.modell { Text(verbatim: "Valgt · " + m.beskrivelse) }
                        ForEach(konto.modeller) { m in
                            Button { start { try konto.velg(m); try await konto.sjekk() } } label: {
                                Label(m.beskrivelse, systemImage: m == konto.modell ? "checkmark.circle.fill" : "circle")
                            }.buttonStyle(Hovedknapp(slag: .rolig))
                        }
                        Button("Sjekk status") { start { try await konto.sjekk() } }.buttonStyle(Hovedknapp())
                        Button("Koble fra") { notat = false; start { await konto.kobleFra() } }.buttonStyle(Hovedknapp(slag: .rolig))
                    } else {
                        TextField("https://glimt.eksempel.no", text: $adresse)
                            .accessibilityLabel("Glimt-adresse").keyboardType(.URL).textInputAutocapitalization(.never)
                            .autocorrectionDisabled().textFieldStyle(.roundedBorder)
                            .onChange(of: adresse) { startet = nil; kode = "" }
                        Button("Hent engangskode") {
                            do {
                                let a = try GlimtAIAdresse(adresse)
                                if !konto.simulert { aapne(try a.url(.start)) }
                                startet = a
                                feil = ""
                            } catch { feil = GlimtAIFeil.adresse.localizedDescription }
                        }.buttonStyle(Hovedknapp())
                        if let startet {
                            Text("Lim inn koden innen to minutter. Tilgangen varer inntil åtte timer og opphører når Glimt starter på nytt.")
                            SecureField("Engangskode", text: $kode).textContentType(.oneTimeCode)
                                .textInputAutocapitalization(.never).textFieldStyle(.roundedBorder)
                            Button("Koble til") {
                                let verdi = kode
                                kode = ""
                                start { try await konto.koble(startet, kode: verdi) }
                            }.buttonStyle(Hovedknapp()).disabled(kode.trimmet.isEmpty)
                        }
                    }
                }.disabled(jobb != nil)
                if jobb != nil {
                    ProgressView("Kontakter Glimt")
                    Button("Stopp") { jobb?.cancel() }.buttonStyle(Hovedknapp(slag: .rolig))
                }
                if !feil.isEmpty { Text(feil).foregroundStyle(Farge.fare) }
                Text("Hva deles?").font(.rad)
                Text("Du ser teksten før hver sending. Glimt får bare valgte oppgaver med tittel, dato, tid, liste, prioritet og deloppgaver. Bilder og lenkefelt sendes aldri. Bare lokale modeller kan velges.")
                if konto.koblet {
                    Toggle("Ta med notater", isOn: $notat)
                    if konto.simulert { Text("Testmodus. Ingen tilkobling til en server.").font(.under) }
                }
            }.padding(20)
        }.tint(Farge.tone).arkstil().onAppear {
            adresse = konto.base
            #if DEBUG
            if konto.simulert { adresse = Demo.glimtAIAdresse }
            #endif
            if konto.koblet { start { try await konto.sjekk() } }
        }.onDisappear { jobb?.cancel(); kode = "" }
    }

    private func start(_ f: @escaping @MainActor () async throws -> Void) {
        guard jobb == nil else { return }
        feil = ""
        jobb = Task {
            defer { jobb = nil }
            do { try await f() }
            catch is CancellationError { }
            catch {
                if error as? GlimtAIFeil == .tilgang { konto.utloep() }
                konto.mislyktes()
                feil = ((error as? GlimtAIFeil) ?? .nett).localizedDescription
            }
        }
    }
}
