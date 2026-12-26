import CryptoKit
import Foundation
import Testing
@testable import Snart

private final class Minnelager: Tilgangslager, @unchecked Sendable {
    var tilgang: Tilgang?
    var feiler = false
    func les() -> Tilgang? { tilgang }
    func skriv(_ t: Tilgang) throws { if feiler { throw Innloggingsfeil.lagring }; tilgang = t }
    func slett() -> Bool { tilgang = nil; return true }
}

@MainActor
private final class Testvindu: Nettleservindu {
    var side: URL?
    var lukket: (@MainActor () -> Void)?
    func vis(_ s: URL, lukket l: @escaping @MainActor () -> Void) -> Bool { side = s; lukket = l; return true }
    func lukk() { side = nil }
    /// Det vinduet sender tilbake til appen fra Skjold Cloud.
    var svar: (URL) throws -> URL = { _ in throw Innloggingsfeil.avbrutt }
    private(set) var sider: [URL] = []
    func hent(_ s: URL, retur: String) async throws -> URL { sider.append(s); return try svar(s) }
}

private final class Minnedomene: Domenelager, @unchecked Sendable {
    var domene: String?
    func les() -> String? { domene }
    func skriv(_ d: String) { domene = d }
}

/// Skjold Cloud og Huske-serveren den viser til, slik `skjold/sky` og `huske/src/app.js` svarer. Simulert.
private final class Cloudtjener: @unchecked Sendable {
    /// Hva domenet selv svarer på `pair-start`.
    var forside: (Int, String) = (404, "<html>Fant ikke</html>")
    var finnkode = 401
    var koblet = true
    var bytte: (Int, String)?
    private(set) var kall: [String] = []
    /// Vertene som har fått en tilgang tilsendt.
    private(set) var fikkTilgang: Set<String> = []
    let token = "hk_" + String(repeating: "d", count: 43)
    private(set) var domene = ""
    var huske: String { "huske." + domene }
    private var utfordring = ""
    private let las = NSLock()

    init() {
        domene = Falsknavn.nytt()
        for v in [domene, "hjem." + domene, "huske." + domene] {
            Falsktransport.vert(v) { [weak self] r, d in
                guard let self else { throw URLError(.cannotConnectToHost) }
                return try self.svar(v, r, d)
            }
        }
    }

    private func svar(_ vert: String, _ r: URLRequest, _ kropp: Data) throws -> (Int, Data) {
        las.lock()
        defer { las.unlock() }
        let sti = r.url?.path() ?? "", metode = r.httpMethod ?? "", tilgang = r.value(forHTTPHeaderField: "Authorization")
        kall.append("\(vert == domene ? "domene" : vert == huske ? "huske" : "cloud") \(metode) \(sti)")
        if tilgang != nil { fikkTilgang.insert(vert) }
        if vert == domene { return (forside.0, Data(forside.1.utf8)) }
        if vert != huske { return sti == Plassholder.finn ? (finnkode, Data()) : (404, Data()) }
        switch sti {
        case Plassholder.oppdag: return (200, Data(#"{"app":"huske","skjoldInnlogging":\#(koblet)}"#.utf8))
        case Plassholder.bytte:
            if let bytte { return (bytte.0, Data(bytte.1.utf8)) }
            let b = (try? JSONDecoder().decode([String: String].self, from: kropp)) ?? [:]
            let cc = Data(SHA256.hash(data: Data((b["code_verifier"] ?? "").utf8))).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
            guard b["code"] == "kode-1", b["client"] == "huske", b["redirect"] == "huske://auth", cc == utfordring else {
                return (400, Data(#"{"error":"Ugyldig kode","code":"invalid_grant"}"#.utf8))
            }
            return (200, Data(#"{"token":"\#(token)","user":{"id":"c1","name":"Kari"}}"#.utf8))
        case Plassholder.meg:
            return tilgang == "Bearer " + token ? (200, Data(#"{"user":{"id":"c1","name":"Kari"}}"#.utf8)) : (401, Data())
        case Plassholder.loggUt: return (200, Data(#"{"ok":true}"#.utf8))
        default: return (404, Data())
        }
    }

    /// Brukeren logger inn i vinduet. `endre` kan ødelegge svaret.
    func vindu(_ s: URL, endre: (String) -> String = { $0 }) throws -> URL {
        let q = Dictionary((URLComponents(url: s, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        let tilbake: String
        if s.path() == Plassholder.finn {
            #expect(q["tjeneste"] == "huske" && q["redirect_uri"] == "skjoldhuskemobil://finn")
            tilbake = "skjoldhuskemobil://finn?server=https%3A%2F%2F\(huske)&navn=Huske&state=\(q["state"] ?? "")"
        } else {
            #expect(s.host() == huske && q["client"] == "huske" && q["redirect"] == "huske://auth" && q["cc_method"] == "S256")
            las.withLock { utfordring = q["cc"] ?? "" }
            tilbake = "huske://auth?code=kode-1&state=\(q["state"] ?? "")"
        }
        return try #require(URL(string: endre(tilbake)))
    }
}

private enum Falsknavn { static func nytt() -> String { "c\(UUID().uuidString.prefix(8).lowercased()).eksempel.no" } }

/// Paringen hos Skjold OS. Simulert.
private final class Paringstjener: @unchecked Sendable {
    var hent: [Int] = [202, 200]
    var startkode = 200
    var adresser: String?
    var kall: [String] = []
    let token = "skm_" + String(repeating: "a", count: 64)
    private(set) var vert = ""
    private let las = NSLock()

    init() {
        vert = Falsktransport.vert { [weak self] r, d in
            guard let self else { throw URLError(.cannotConnectToHost) }
            return try self.svar(r, d)
        }
    }

    private func svar(_ r: URLRequest, _ kropp: Data) throws -> (Int, Data) {
        las.lock()
        defer { las.unlock() }
        let sti = r.url?.path() ?? "", metode = r.httpMethod ?? ""
        kall.append("\(metode) \(sti)")
        let inn = (try? JSONDecoder().decode([String: String].self, from: kropp)) ?? [:]
        switch sti {
        case Plassholder.parStart:
            guard inn["app"] == "huske" else { return (400, Data()) }
            return (startkode, Data(#"{"code":"482913","proof":"\#(String(repeating: "b", count: 64))","ref":"\#(String(repeating: "c", count: 32))"}"#.utf8))
        case Plassholder.parHent:
            guard inn["proof"] == String(repeating: "b", count: 64) else { return (401, Data()) }
            let kode = hent.count > 1 ? hent.removeFirst() : hent[0]
            let adr = adresser ?? #"{"external":"https://\#(vert)"}"#
            return (kode, Data(#"{"app":"huske","token":"\#(token)","addresses":\#(adr)}"#.utf8))
        case Plassholder.meg:
            guard r.value(forHTTPHeaderField: "Authorization") == "Bearer " + token else { return (401, Data()) }
            return (200, Data(#"{"user":{"id":"b1","displayName":"Ola"}}"#.utf8))
        case Plassholder.okt: return (200, Data("{}".utf8))
        default: return (404, Data())
        }
    }
}

@MainActor
struct KontoTester {
    private let lager = Minnelager()
    private let vindu = Testvindu()
    private let tjener = Paringstjener()
    private let delt = Minnedomene()

    private func konto() throws -> Konto {
        let valg = try #require(UserDefaults(suiteName: "test-" + UUID().uuidString))
        return Konto(lager: lager, delt: delt, nett: Falsktransport.nett(), vindu: vindu, valg: valg, pause: .milliseconds(20), aktiv: true)
    }

    private func vent(_ hva: () -> Bool) async throws {
        for _ in 0..<300 where !hva() { try await Task.sleep(for: .milliseconds(20)) }
        #expect(hva())
    }

    @Test("Godkjenning gir tilgang i nøkkelringen, og utlogging trekker den tilbake")
    func helevegen() async throws {
        tjener.hent = [202]
        let k = try konto()
        var byttet: [String?] = []
        k.byttet = { byttet.append($0?.konto) }
        k.loggInn(" HTTPS://\(tjener.vert.uppercased())/ ")
        try await vent { k.tilstand == .venter(kode: "482913") }
        // Siden hos Skjold viser ikke koden. Vinduet åpnes derfor først når brukeren ber om det.
        try await Task.sleep(for: .milliseconds(100))
        #expect(vindu.side == nil && k.tilstand == .venter(kode: "482913"))
        k.aapneSkjold()
        #expect(vindu.side?.absoluteString == "https://\(tjener.vert)/mobil/Huske#pair-" + String(repeating: "c", count: 32))
        // Lukkes vinduet, er koden der fortsatt, og siden kan åpnes igjen.
        vindu.side = nil
        vindu.lukket?()
        #expect(k.tilstand == .venter(kode: "482913") && k.feil == nil)
        k.aapneSkjold()
        #expect(vindu.side != nil)
        tjener.hent = [200]
        try await vent { k.innlogget }
        #expect(k.tilgang?.navn == "Ola" && lager.tilgang == k.tilgang && k.domene == tjener.vert)
        #expect(k.tilgang?.tjeneste == "https://" + tjener.vert && vindu.side == nil && k.feil == nil)
        #expect(await k.loggUt())
        #expect(lager.tilgang == nil && k.tilstand == .gjest && byttet.count == 2 && byttet[1] == nil)
        #expect(tjener.kall.last == "DELETE " + Plassholder.okt)
    }

    @Test("Avslag, utløp og sperre gir riktig beskjed", arguments: [(404, Innloggingsfeil.avslaatt), (401, .utloept), (429, .forMange), (500, .serverfeil), (418, .ugyldigSvar)])
    func avslag(_ kode: Int, _ feil: Innloggingsfeil) async throws {
        tjener.hent = [kode]
        let k = try konto()
        k.loggInn(tjener.vert)
        try await vent { k.feil != nil }
        #expect(k.feil == feil && k.tilstand == .gjest && lager.tilgang == nil && vindu.side == nil)
    }

    @Test("Avbryt er ingen feil, og et sent svar logger ikke inn")
    func avbryt() async throws {
        tjener.hent = [202]
        let k = try konto()
        k.loggInn(tjener.vert)
        try await vent { k.tilstand == .venter(kode: "482913") }
        k.aapneSkjold()
        #expect(vindu.side != nil)
        k.avbryt()
        tjener.hent = [200]
        try await Task.sleep(for: .milliseconds(200))
        #expect(k.tilstand == .gjest && k.feil == nil && lager.tilgang == nil && vindu.side == nil)
    }

    @Test("Uten kontakt og med ugyldig domene")
    func ingenKontakt() async throws {
        let k = try konto()
        k.loggInn("http://eksempel.no")
        #expect(k.feil == .ugyldigAdresse && tjener.kall.isEmpty)
        k.loggInn("finnes-ikke.eksempel.no")
        try await vent { k.feil == .ingenKontakt }
    }

    // MARK: Skjold Cloud

    @Test("Et domene uten Skjold OS går til Skjold Cloud fra samme knapp", arguments: [
        (404, "<html></html>"), (404, #"{"error":"x"}"#), (200, "<html></html>"), (200, #"{"ok":true}"#), (301, ""), (405, "")])
    func cloud(_ kode: Int, _ kropp: String) async throws {
        let c = Cloudtjener()
        c.forside = (kode, kropp)
        vindu.svar = { try c.vindu($0) }
        let k = try konto()
        var byttet = 0
        k.byttet = { _ in byttet += 1 }
        k.loggInn(c.domene)
        try await vent { k.innlogget || k.feil != nil }
        #expect(k.feil == nil && k.tilgang?.vei == .cloud && k.tilgang?.navn == "Kari" && k.tilgang?.token == c.token)
        #expect(k.tilgang?.tjeneste == "https://" + c.huske && lager.tilgang == k.tilgang && delt.domene == c.domene && k.domene == c.domene)
        #expect(vindu.sider.map(\.path) == [Plassholder.finn, Plassholder.start])
        // Utloggingen går til Huske-serveren, og ingen andre får tilgangen.
        #expect(await k.loggUt())
        #expect(c.kall.last == "huske POST " + Plassholder.loggUt && lager.tilgang == nil && k.tilstand == .gjest && byttet == 2)
        #expect(c.fikkTilgang == [c.huske])
    }

    @Test("Feil hos Skjold OS sender aldri brukeren videre til Skjold Cloud", arguments: [
        (400, Innloggingsfeil.ingenTilgang), (403, .ingenTilgang), (429, .forMange), (500, .serverfeil), (503, .serverfeil)])
    func ikkeCloud(_ kode: Int, _ feil: Innloggingsfeil) async throws {
        let c = Cloudtjener()
        c.forside = (kode, "<html></html>")
        let k = try konto()
        k.loggInn(c.domene)
        try await vent { k.feil != nil }
        #expect(k.feil == feil && c.kall == ["domene POST " + Plassholder.parStart] && vindu.sider.isEmpty && delt.domene == nil)
    }

    @Test("Manglende kontakt og sertifikatfeil går heller ikke videre", arguments: [URLError.Code.serverCertificateUntrusted, .timedOut, .cannotConnectToHost])
    func ikkeCloudUtenKontakt(_ kode: URLError.Code) async throws {
        let c = Cloudtjener()
        Falsktransport.vert(c.domene) { _, _ in throw URLError(kode) }
        let k = try konto()
        k.loggInn(c.domene)
        try await vent { k.feil != nil }
        #expect(k.feil == .ingenKontakt && c.kall.isEmpty && vindu.sider.isEmpty)
    }

    @Test("Svaret fra vinduet må ha riktig state og en ren HTTPS-adresse")
    func cloudSvar() async throws {
        func prov(_ ventet: Innloggingsfeil?, _ endre: @escaping (String) -> String) async throws {
            let c = Cloudtjener(), k = try konto()
            vindu.svar = { try c.vindu($0, endre: endre) }
            k.loggInn(c.domene)
            try await vent { k.tilstand != .starter }
            #expect(k.feil == ventet && !k.innlogget && lager.tilgang == nil && c.fikkTilgang.isEmpty)
        }
        try await prov(.ugyldigSvar) { $0.hasPrefix("skjold") ? $0 + "x" : $0 }
        try await prov(.ugyldigSvar) { $0.hasPrefix("huske:") ? $0 + "x" : $0 }
        try await prov(.ugyldigSvar) { $0.replacingOccurrences(of: "https%3A", with: "http%3A") }
        try await prov(.ugyldigSvar) { $0.replacingOccurrences(of: "&navn", with: "%2Fsti&navn") }
        try await prov(.ingenTjeneste) { $0.replacingOccurrences(of: "server=", with: "error=ingen&x=") }
        try await prov(nil) { $0.replacingOccurrences(of: "server=", with: "error=avbrutt&x=") }
        try await prov(.avslaatt) { $0.replacingOccurrences(of: "code=", with: "error=access_denied&x=") }
        try await prov(.ikkeGodkjent) { $0.replacingOccurrences(of: "code=", with: "error=skjold_login_failed&x=") }
    }

    @Test("Lukker brukeren vinduet, er det ingen feil")
    func cloudAvbrutt() async throws {
        let c = Cloudtjener(), k = try konto()
        k.loggInn(c.domene)
        try await vent { k.tilstand == .gjest }
        #expect(k.feil == nil && vindu.sider.count == 1)
    }

    @Test("Skjold Cloud og Huske-serveren gir hver sin beskjed")
    func cloudfeil() async throws {
        func prov(_ ventet: Innloggingsfeil, _ still: (Cloudtjener) -> Void) async throws {
            let c = Cloudtjener(), k = try konto()
            still(c)
            vindu.svar = { try c.vindu($0) }
            k.loggInn(c.domene)
            try await vent { k.feil != nil }
            #expect(k.feil == ventet && lager.tilgang == nil)
        }
        try await prov(.ugyldigSvar) { $0.finnkode = 404 }
        try await prov(.serverfeil) { $0.finnkode = 502 }
        try await prov(.forMange) { $0.finnkode = 429 }
        try await prov(.ikkeKoblet) { $0.koblet = false }
        try await prov(.utloept) { $0.bytte = (400, #"{"error":"Koden er utløpt","code":"expired"}"#) }
        try await prov(.ikkeGodkjent) { $0.bytte = (400, #"{"error":"x","code":"invalid_grant"}"#) }
        try await prov(.ugyldigSvar) { $0.bytte = (200, #"{"token":"kort"}"#) }
    }

    @Test("Ny innlogging på samme konto går samme vei, og en ødelagt vei bytter ikke")
    func sammeVei() async throws {
        let c = Cloudtjener()
        vindu.svar = { try c.vindu($0) }
        let k = try konto()
        k.loggInn(c.domene)
        try await vent { k.innlogget }
        k.utloept = true
        k.loggInn(c.domene)
        try await vent { !k.utloept }
        #expect(c.kall.filter { $0.hasPrefix("domene") }.count == 1, "Skjold OS spørres ikke igjen")

        let valg = try #require(UserDefaults(suiteName: "test-" + UUID().uuidString))
        valg.set("x", forKey: "huske.klient")
        lager.tilgang = Tilgang(domene: c.domene, tjeneste: "https://" + c.huske, token: "skm_x", brukerId: "1", navn: "Ola")
        let os = Konto(lager: lager, delt: delt, nett: Falsktransport.nett(), vindu: vindu, valg: valg, aktiv: true)
        os.utloept = true
        let foer = c.kall.count
        os.loggInn(c.domene)
        try await vent { os.feil != nil }
        #expect(os.feil == .ugyldigSvar && os.innlogget && c.kall.count == foer + 1)
    }

    @Test("Eldre lagrede innlogginger er fra Skjold OS og beholder lageret sitt")
    func eldreInnlogging() async throws {
        let json = #"{"domene":"\#(tjener.vert)","tjeneste":"https://\#(tjener.vert)","token":"\#(tjener.token)","brukerId":"b1","navn":"Ola"}"#
        let t = try JSONDecoder().decode(Tilgang.self, from: Data(json.utf8))
        #expect(t.vei == .os && t.kall(Falsktransport.nett()).os == "https://" + tjener.vert)
        var c = t
        c.vei = .cloud
        #expect(c.konto != t.konto && c.kall(Falsktransport.nett()).os == nil)
        #expect(try JSONDecoder().decode(Tilgang.self, from: JSONEncoder().encode(c)) == c)
        let fast = Tilgang(domene: "eksempel.no", tjeneste: "", token: "", brukerId: "1", navn: "")
        #expect(fast.konto == SHA256.hash(data: Data("eksempel.no\n1".utf8)).prefix(12).map { String(format: "%02x", $0) }.joined())

        let valg = try #require(UserDefaults(suiteName: "test-" + UUID().uuidString))
        valg.set("x", forKey: "huske.klient")
        lager.tilgang = t
        let k = Konto(lager: lager, delt: delt, nett: Falsktransport.nett(), vindu: vindu, valg: valg, aktiv: true)
        #expect(k.innlogget && k.tilgang?.konto == t.konto)
        #expect(await k.loggUt())
        #expect(tjener.kall == ["DELETE " + Plassholder.okt])
    }

    @Test("En avvist tilgang fra Skjold Cloud sendes aldri til Skjold OS")
    func cloudFornyes() async throws {
        let c = Cloudtjener()
        let t = Tilgang(domene: c.domene, tjeneste: "https://" + c.huske, token: "hk_gammel-tilgang", brukerId: "c1", navn: "Kari", vei: .cloud)
        await #expect(throws: Tjenestefeil.utloept) { _ = try await t.kall(Falsktransport.nett()).send(Plassholder.meg) }
        #expect(c.kall == ["huske GET " + Plassholder.meg])
    }

    @Test("Domenet deles med de andre appene først når det tilhører Skjold")
    func deltDomene() async throws {
        delt.domene = "annen.eksempel.no"
        let k = try konto()
        k.lesDomene()
        #expect(k.domene == "annen.eksempel.no")
        k.loggInn("finnes-ikke.eksempel.no")
        try await vent { k.feil != nil }
        #expect(delt.domene == "annen.eksempel.no", "En skrivefeil deles ikke")
        k.loggInn(tjener.vert)
        try await vent { k.innlogget }
        #expect(delt.domene == tjener.vert)
        #expect(!Domene.erVanlig("192.168.1.20:8443") && !Domene.erVanlig("eksempel.no:8443") && !Domene.erVanlig("server.local") && Domene.erVanlig("eksempel.no"))
    }

    @Test("Nøkkelringen virker, og uten felles gruppe er det felles domenet tomt i stedet for en feil")
    func nokkelring() {
        let d = Deltdomene()
        d.skriv("192.168.1.20")
        let foer = d.les()
        #expect(foer.map(Domene.erVanlig) ?? true)
        print("DELT DOMENE", foer == nil ? "tomt" : "lest")
    }

    @Test("Kan tilgangen ikke lagres, trekkes den tilbake")
    func lagringsfeil() async throws {
        lager.feiler = true
        let k = try konto()
        k.loggInn(tjener.vert)
        try await vent { k.feil == .lagring }
        #expect(!k.innlogget && tjener.kall.last == "DELETE " + Plassholder.okt)
    }

    @Test("Tilgangen huskes, og hver konto har sitt eget lager")
    func omstart() throws {
        let valg = try #require(UserDefaults(suiteName: "test-" + UUID().uuidString))
        func ny() -> Konto { Konto(lager: lager, delt: delt, nett: Falsktransport.nett(), vindu: vindu, valg: valg, aktiv: true) }
        let a = Tilgang(domene: "eksempel.no", tjeneste: "https://eksempel.no", token: "x", brukerId: "1", navn: "Ola")
        lager.tilgang = a
        // En ny installasjon starter uten konto, selv om nøkkelringen har noe fra før.
        let forste = ny()
        #expect(!forste.innlogget)
        lager.tilgang = a
        let igjen = ny()
        #expect(igjen.tilgang == a && igjen.klient == forste.klient)
        var b = a
        b.brukerId = "2"
        #expect(a.konto != b.konto && Lager.kontofil(a.konto) != Lager.kontofil(b.konto) && !a.konto.contains("eksempel"))
    }

    @Test("Adressen kommer fra serveren, og må være ren HTTPS")
    func adresser() throws {
        func t(_ d: String, _ l: String?, _ e: String?) throws -> String { try Innloggingstjeneste.tjeneste(d, oppgitt: true, lokal: l, ekstern: e) }
        #expect(try t("eksempel.no", "https://192.168.1.20:18383", "https://huske.eksempel.no") == "https://huske.eksempel.no")
        #expect(try t("192.168.1.20:8443", "https://192.168.1.20:18383", "https://huske.eksempel.no") == "https://192.168.1.20:18383")
        #expect(try t("eksempel.no", "https://192.168.1.20:18383", "") == "https://192.168.1.20:18383")
        #expect(throws: Innloggingsfeil.ingenTjeneste) { try t("eksempel.no", nil, nil) }
        #expect(throws: Innloggingsfeil.ugyldigSvar) { try t("eksempel.no", nil, "http://huske.eksempel.no") }
        #expect(throws: Innloggingsfeil.ugyldigSvar) { try t("eksempel.no", nil, "https://u:p@eksempel.no") }
        #expect(try Innloggingstjeneste.tjeneste("eksempel.no:443", oppgitt: false, lokal: nil, ekstern: nil) == "https://eksempel.no:18383")
    }

    @Test("Domenet skrives uten sti", arguments: [(" HTTPS://EKSEMPEL.NO/ ", "eksempel.no"), ("192.168.1.20:8443", "192.168.1.20:8443"),
                                                   ("eksempel.no/sti", nil), ("http://eksempel.no", nil), ("bruker@eksempel.no", nil), ("", nil)] as [(String, String?)])
    func domene(_ inn: String, _ ut: String?) { #expect(Domene.tolk(inn) == ut) }
}

/// De rene reglene, uten nett. Kan også kjøres på Linux.
struct InnloggingsreglerTester {
    @Test("Statuskoden avgjør om domenet er Skjold OS, Skjold Cloud eller en feil")
    func start() {
        #expect(Paring.start(200, gyldig: true) == .skjoldOS)
        for k in [200, 204, 301, 302, 401, 404, 405, 410] { #expect(Paring.start(k, gyldig: false) == .skjoldCloud, "\(k)") }
        for k in [500, 502, 503, 530] { #expect(Paring.start(k, gyldig: false) == .feil(.serverfeil)) }
        #expect(Paring.start(400, gyldig: false) == .feil(.ingenTilgang) && Paring.start(403, gyldig: true) == .feil(.ingenTilgang))
        #expect(Paring.start(429, gyldig: false) == .feil(.forMange) && Paring.start(0, gyldig: false) == .feil(.ugyldigSvar))
    }

    @Test("Svar fra feil skjema, vert, sti eller state avvises", arguments: [
        ("huske://auth?code=k&state=s1", true), ("huske://auth/?code=k&state=s1", true), ("huske://auth?code=k&state=s2", false),
        ("huske://auth?code=k", false), ("huske://auth?code=k&state=s1&state=s1", false), ("huske://annet?code=k&state=s1", false),
        ("annen://auth?code=k&state=s1", false), ("huske://auth/sti?code=k&state=s1", false), ("huske://b@auth?code=k&state=s1", false),
        ("huske://auth?code=k&state=s1#x", false)])
    func retur(_ u: String, _ ok: Bool) throws {
        let svar = try? Retur.les(#require(URL(string: u)), retur: "huske://auth", state: "s1")
        #expect((svar != nil) == ok)
        if let svar { #expect(try Retur.kode(svar) == "k") }
    }

    @Test("Hver feil har sin egen beskjed, og avbrutt har ingen")
    func beskjeder() {
        let alle: [Innloggingsfeil] = [.avslaatt, .utloept, .ingenKontakt, .ingenTilgang, .forMange, .ugyldigAdresse, .ugyldigSvar, .serverfeil, .ingenTjeneste, .ikkeKoblet, .ikkeGodkjent, .lagring]
        #expect(Set(alle.compactMap(\.errorDescription)).count == alle.count && Innloggingsfeil.avbrutt.errorDescription == nil)
    }
}
