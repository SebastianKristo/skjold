import CryptoKit
import Foundation
import Security

/// Kall uten informasjonskapsler, mellomlager og omdirigering. Sertifikatene kontrolleres som vanlig.
nonisolated struct Nett: Sendable {
    private final class IngenOmdirigering: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    let okt: URLSession

    /// Testene setter inn sin egen transport.
    init(protokoller: [AnyClass] = []) {
        let o = URLSessionConfiguration.ephemeral
        o.httpShouldSetCookies = false
        o.httpCookieAcceptPolicy = .never
        o.httpCookieStorage = nil
        o.urlCredentialStorage = nil
        o.urlCache = nil
        o.requestCachePolicy = .reloadIgnoringLocalCacheData
        o.timeoutIntervalForRequest = 20
        o.timeoutIntervalForResource = 180
        if !protokoller.isEmpty { o.protocolClasses = protokoller }
        okt = URLSession(configuration: o, delegate: IngenOmdirigering(), delegateQueue: nil)
    }

    func send(_ r: URLRequest) async throws -> (Data, Int) {
        let (data, svar) = try await okt.data(for: r)
        return (data, (svar as? HTTPURLResponse)?.statusCode ?? 0)
    }
}

/// Feil fra Huske-tjenesten.
nonisolated enum Tjenestefeil: Error, Equatable {
    /// Økten er utløpt, også etter ett forsøk på å fornye den.
    case utloept
    case nektet
    /// Serveren er for gammel, eller funksjonen er slått av.
    case mangler
    case nett
    case status(Int, String)
}

/// Kall til én tjeneste med én tilgang. Tilgangen sendes bare dit, og til Skjold OS når den kom derfra.
nonisolated struct Huskekall: Sendable {
    let tjeneste: String
    /// Skjold OS som ga tilgangen. nil når den kom gjennom Skjold Cloud.
    let os: String?
    let token: String
    let nett: Nett

    private func foresporsel(_ adresse: String, _ metode: String, _ kropp: Data?, _ type: String, _ frist: TimeInterval) throws -> URLRequest {
        guard let u = URL(string: adresse) else { throw Tjenestefeil.nett }
        var r = URLRequest(url: u, timeoutInterval: frist)
        r.httpMethod = metode
        r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        if metode != "GET" { r.setValue(Plassholder.klientversjon, forHTTPHeaderField: Plassholder.klienthode) }
        if let kropp {
            r.httpBody = kropp
            r.setValue(type, forHTTPHeaderField: "Content-Type")
        }
        return r
    }

    /// Fornyer økten hos Skjold OS. Sann når den fortsatt gjelder.
    /// En tilgang gjennom Skjold Cloud forlenges av Huske-serveren ved bruk. Er den avvist, må brukeren logge inn på nytt.
    private func forny() async throws -> Bool {
        guard let os else { return false }
        let (_, status) = try await nett.send(foresporsel(os + Plassholder.okt, "GET", nil, "", 15))
        return (200..<300).contains(status)
    }

    private static func feil(_ status: Int, _ data: Data) -> Tjenestefeil {
        struct Svar: Decodable { var error: String?; var feil: String? }
        let s = try? JSONDecoder().decode(Svar.self, from: data)
        switch status {
        case 401: return .utloept
        case 403: return .nektet
        case 404: return .mangler
        default: return .status(status, s?.error ?? s?.feil ?? "Serveren svarte med feil \(status).")
        }
    }

    private func medFornying<T>(_ kall: () async throws -> (T, Int, Data)) async throws -> T {
        do {
            var (svar, status, data) = try await kall()
            if status == 401, try await forny() {
                try Task.checkCancellation()
                (svar, status, data) = try await kall()
            }
            guard (200..<300).contains(status) else { throw Self.feil(status, data) }
            return svar
        } catch let e as Tjenestefeil { throw e }
        catch {
            if Task.isCancelled || (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw Tjenestefeil.nett
        }
    }

    func send(_ sti: String, metode: String = "GET", kropp: Data? = nil, type: String = "application/json", frist: TimeInterval = 20) async throws -> Data {
        let r = try foresporsel(tjeneste + sti, metode, kropp, type, frist)
        return try await medFornying {
            let (data, status) = try await nett.send(r)
            return (data, status, data)
        }
    }

    /// Leser et svar linje for linje. Stopper leseren, avbrytes også kallet på serveren.
    func linjer(_ sti: String, kropp: Data, frist: TimeInterval) -> AsyncThrowingStream<String, any Error> {
        AsyncThrowingStream { strom in
            let jobb = Task {
                do {
                    let r = try foresporsel(tjeneste + sti, "POST", kropp, "application/json", frist)
                    let bytes = try await medFornying {
                        let (b, svar) = try await nett.okt.bytes(for: r)
                        let status = (svar as? HTTPURLResponse)?.statusCode ?? 0
                        var feil = Data()
                        if !(200..<300).contains(status) {
                            for try await x in b.prefix(4096) { feil.append(x) }
                        }
                        return (b, status, feil)
                    }
                    do { for try await l in bytes.lines { strom.yield(l) } } catch {
                        if Task.isCancelled { throw CancellationError() }
                        throw (error as? URLError)?.code == .timedOut ? Tjenestefeil.status(504, "") : .nett
                    }
                    strom.finish()
                } catch { strom.finish(throwing: error) }
            }
            strom.onTermination = { _ in jobb.cancel() }
        }
    }

    /// Sier fra når noe er endret på serveren. Uten svar henter appen likevel hvert minutt.
    func sanntid(_ endret: @escaping @Sendable () async -> Void) async {
        guard let u = URL(string: tjeneste.replacingOccurrences(of: "https://", with: "wss://") + Plassholder.sanntid) else { return }
        var r = URLRequest(url: u)
        r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        let ws = nett.okt.webSocketTask(with: r)
        ws.resume()
        defer { ws.cancel(with: .goingAway, reason: nil) }
        struct Melding: Decodable { let type: String }
        while !Task.isCancelled {
            guard let m = try? await ws.receive() else { return }
            guard case .string(let t) = m, let d = try? JSONDecoder().decode(Melding.self, from: Data(t.utf8)) else { continue }
            if d.type == "huske6" { await endret() }
        }
    }
}

/// Tilgangen appen får etter godkjenning.
nonisolated struct Tilgang: Codable, Equatable, Sendable {
    /// Hvem som ga tilgangen. Fornyelse, ny innlogging og utlogging går samme vei.
    enum Vei: String, Codable, Sendable { case os, cloud }

    var domene: String
    var tjeneste: String
    var token: String
    var brukerId: String
    var navn: String
    var vei = Vei.os
    /// Der Skjold OS svarte. nil er domenet selv, som i innlogginger fra før «sky.» kom til.
    var vert: String?

    /// Adressen til Skjold OS.
    var osVert: String { vert ?? domene }

    /// Kjenner igjen kontoen uten å røpe hvem den tilhører.
    var konto: String {
        SHA256.hash(data: Data(((vei == .cloud ? "cloud\n" + domene : osVert) + "\n" + brukerId).utf8)).prefix(12).map { String(format: "%02x", $0) }.joined()
    }

    func kall(_ nett: Nett) -> Huskekall { Huskekall(tjeneste: tjeneste, os: vei == .os ? Plassholder.os(osVert) : nil, token: token, nett: nett) }
}

nonisolated extension Tilgang {
    /// Innlogginger lagret før Skjold Cloud kom til, mangler `vei`. De er fra Skjold OS.
    init(from d: any Decoder) throws {
        let c = try d.container(keyedBy: CodingKeys.self)
        self.init(domene: try c.decode(String.self, forKey: .domene), tjeneste: try c.decode(String.self, forKey: .tjeneste),
                  token: try c.decode(String.self, forKey: .token), brukerId: try c.decode(String.self, forKey: .brukerId),
                  navn: try c.decode(String.self, forKey: .navn), vei: try c.decodeIfPresent(Vei.self, forKey: .vei) ?? .os,
                  vert: try c.decodeIfPresent(String.self, forKey: .vert))
    }
}

protocol Tilgangslager: Sendable {
    nonisolated func les() -> Tilgang?
    nonisolated func skriv(_ t: Tilgang) throws
    nonisolated func slett() -> Bool
}

/// Tilgangen ligger bare i nøkkelringen på denne telefonen. Widgeten får den aldri.
nonisolated struct Nokkelring: Tilgangslager {
    private var sok: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Huske6.Skjold",
         kSecAttrAccount as String: "tilgang", kSecAttrSynchronizable as String: false]
    }

    func les() -> Tilgang? {
        var q = sok
        q[kSecReturnData as String] = true
        var svar: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &svar) == errSecSuccess, let d = svar as? Data else { return nil }
        return try? JSONDecoder().decode(Tilgang.self, from: d)
    }

    func skriv(_ t: Tilgang) throws {
        let felt: [String: Any] = [
            kSecValueData as String: try JSONEncoder().encode(t),
            // Varsler planlegges også mens telefonen er låst, og da må appen vite hvilken konto som er i bruk.
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        var kode = SecItemUpdate(sok as CFDictionary, felt as CFDictionary)
        if kode == errSecItemNotFound { kode = SecItemAdd(sok.merging(felt) { _, ny in ny } as CFDictionary, nil) }
        guard kode == errSecSuccess else { throw Innloggingsfeil.lagring }
    }

    func slett() -> Bool {
        // Den gamle, egne koblingen til Glimt brukes ikke lenger.
        SecItemDelete([kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Huske6.GlimtAI"] as CFDictionary)
        let kode = SecItemDelete(sok as CFDictionary)
        return kode == errSecSuccess || kode == errSecItemNotFound
    }
}

/// Domenet brukeren har skrevet i en Skjold-app. Bare domenet deles, aldri tilgangen.
protocol Domenelager: Sendable {
    nonisolated func les() -> Domene.Delt
    nonisolated func skriv(_ domene: String)
}

/// Samme oppføring i nøkkelringen som de andre Skjold-appene bruker. Uten rettigheten til gruppen finnes den ikke,
/// og da bruker appen bare sitt eget domene.
nonisolated struct Deltdomene: Domenelager {
    /// Gruppen har samme prefiks som appens egen, så ingen team-ID trenger å stå i koden.
    private static func gruppe() -> String? {
        guard let app = Bundle.main.bundleIdentifier else { return nil }
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Huske6.Gruppe", kSecAttrAccount as String: "gruppe"]
        var svar: CFTypeRef?
        SecItemDelete(q as CFDictionary)
        let ny: [String: Any] = [kSecValueData as String: Data(), kSecReturnAttributes as String: true,
                                 kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        guard SecItemAdd(q.merging(ny) { a, _ in a } as CFDictionary, &svar) == errSecSuccess,
              let egen = (svar as? [String: Any])?[kSecAttrAccessGroup as String] as? String else { return nil }
        SecItemDelete(q as CFDictionary)
        return egen.hasSuffix(app) ? egen.dropLast(app.count) + Plassholder.deltGruppe : nil
    }

    private var sok: [String: Any]? {
        guard let g = Self.gruppe() else { return nil }
        let id = Data(Plassholder.delt.utf8)
        return [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: Plassholder.deltTjeneste,
                kSecAttrAccount as String: id, kSecAttrGeneric as String: id, kSecAttrAccessGroup as String: g]
    }

    func les() -> Domene.Delt {
        guard var q = sok else { return .ukjent }
        q[kSecReturnData as String] = true
        var svar: CFTypeRef?
        switch SecItemCopyMatching(q as CFDictionary, &svar) {
        case errSecSuccess: return .les((svar as? Data).flatMap { String(data: $0, encoding: .utf8) })
        case errSecItemNotFound: return .tomt
        default: return .ukjent
        }
    }

    func skriv(_ domene: String) {
        guard let q = sok, Domene.kanDeles(domene) else { return }
        let verdi = [kSecValueData as String: Data(domene.utf8)]
        guard SecItemUpdate(q as CFDictionary, verdi as CFDictionary) == errSecItemNotFound else { return }
        var ny = q.merging(verdi) { _, v in v }
        ny[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(ny as CFDictionary, nil)
    }
}

/// Innloggingen gjennom Skjold OS: appen viser en kode, brukeren godkjenner i nettleservinduet, og appen henter tilgangen.
nonisolated struct Innloggingstjeneste: Sendable {
    struct Start: Equatable, Sendable {
        var kode: String
        var side: URL
        /// Der Skjold OS svarte: domenet, eller «sky.» foran det.
        fileprivate(set) var vert: String
        fileprivate(set) var ref: String
        fileprivate(set) var bevis: String
        fileprivate(set) var tid: Date
    }

    let nett: Nett
    /// Tiden mellom hver gang appen spør om innloggingen er godkjent.
    var pause = Duration.seconds(1.8)

    private func post(_ adresse: String, _ felt: [String: String], frist: TimeInterval = 15) async throws -> (Data, Int) {
        guard let u = URL(string: adresse) else { throw Innloggingsfeil.ugyldigAdresse }
        var r = URLRequest(url: u, timeoutInterval: frist)
        r.httpMethod = "POST"
        r.httpBody = try JSONEncoder().encode(felt)
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        do { return try await nett.send(r) }
        catch {
            if Task.isCancelled { throw Innloggingsfeil.avbrutt }
            throw Innloggingsfeil.ingenKontakt
        }
    }

    private static func passer(_ s: String?, _ regel: String) -> String? {
        s.flatMap { $0.range(of: regel, options: .regularExpression) == nil ? nil : $0 }
    }

    private enum Funn { case ja, nei, feil(Innloggingsfeil) }

    /// Er dette Skjold OS? En adresse uten kontakt er ikke en feil her, for mange domener har ikke «sky.».
    private func erSkjoldOS(_ vert: String) async throws -> Funn {
        guard let u = URL(string: Plassholder.os(vert) + Plassholder.kjennemerke) else { return .nei }
        guard let (data, status) = try? await nett.send(URLRequest(url: u, timeoutInterval: 8)) else {
            if Task.isCancelled { throw Innloggingsfeil.avbrutt }
            return .nei
        }
        return switch status {
        case 200: Domene.erKjennemerke(data) ? .ja : .nei
        case 429: .feil(.forMange)
        case 500...: .feil(.serverfeil)
        default: .nei
        }
    }

    /// Starter paringen på domenet slik det er skrevet, og ellers på «sky.» foran det.
    /// Gir nil når domenet svarer, men ingen av dem er Skjold OS. Da brukes Skjold Cloud.
    func start(_ domene: String) async throws -> Start? {
        guard let sky = Domene.sky(domene) else { return try await par(domene, frist: 15) }
        let skrevet: Result<Start?, Innloggingsfeil>
        do {
            if let s = try await par(domene, frist: 8) { return s }
            skrevet = .success(nil)
        } catch let f as Innloggingsfeil {
            if f == .avbrutt { throw f }
            skrevet = .failure(f)
        }
        switch try await erSkjoldOS(sky) {
        case .ja:
            guard let s = try await par(sky, frist: 15) else { throw Innloggingsfeil.ugyldigSvar }
            return s
        case .feil(let f): if case .success = skrevet { throw f }
        case .nei: break
        }
        return try skrevet.get()
    }

    /// Gir nil når adressen svarer, men ikke er Skjold OS.
    private func par(_ vert: String, frist: TimeInterval) async throws -> Start? {
        struct Svar: Decodable { var code: String?; var proof: String?; var ref: String? }
        let (data, status) = try await post(Plassholder.os(vert) + Plassholder.parStart, ["app": Plassholder.app], frist: frist)
        let s = try? JSONDecoder().decode(Svar.self, from: data)
        switch Paring.start(status, gyldig: s?.ref != nil && s?.proof != nil && s?.code != nil) {
        case .feil(let f): throw f
        case .skjoldCloud: return nil
        case .skjoldOS: break
        }
        guard let s, let kode = Self.passer(s.code, "^[0-9]{6}\\z"), let bevis = Self.passer(s.proof, "^[a-f0-9]{64}\\z"),
              let ref = Self.passer(s.ref, "^[a-f0-9]{32}\\z"),
              let side = URL(string: Plassholder.os(vert) + Plassholder.godkjenn + ref) else { throw Innloggingsfeil.ugyldigSvar }
        return Start(kode: kode, side: side, vert: vert, ref: ref, bevis: bevis, tid: .now)
    }

    /// Venter til brukeren har godkjent, og finner tjenesten og brukeren.
    func vent(_ s: Start, domene: String) async throws -> Tilgang {
        struct Adresser: Decodable { var local: String?; var external: String? }
        struct Svar: Decodable { var app: String?; var token: String?; var addresses: Adresser? }
        var brudd = 0
        while true {
            do { try await Task.sleep(for: pause) } catch { throw Innloggingsfeil.avbrutt }
            let brukt = Date.now.timeIntervalSince(s.tid)
            guard brukt < Paring.varighet else { throw Innloggingsfeil.utloept }
            let data: Data, status: Int
            do { (data, status) = try await post(Plassholder.os(s.vert) + Plassholder.parHent, ["ref": s.ref, "proof": s.bevis]) }
            catch Innloggingsfeil.ingenKontakt {
                // Nettet kan falle ut et øyeblikk mens nettleservinduet er åpent.
                brudd += 1
                if brudd >= 5 { throw Innloggingsfeil.ingenKontakt }
                continue
            }
            brudd = 0
            if let feil = Paring.hent(status, brukt: brukt) { throw feil }
            if status == 202 { continue }
            guard let svar = try? JSONDecoder().decode(Svar.self, from: data), svar.app == Plassholder.app,
                  let token = Self.passer(svar.token, "^skm_[a-f0-9]{64}\\z") else { throw Innloggingsfeil.ugyldigSvar }
            var t = Tilgang(domene: domene, tjeneste: "", token: token, brukerId: "", navn: "", vert: s.vert == domene ? nil : s.vert)
            do {
                t.tjeneste = try Self.tjeneste(s.vert, oppgitt: svar.addresses != nil, lokal: svar.addresses?.local, ekstern: svar.addresses?.external)
                return try await hvem(t)
            } catch { await trekkTilbake(t); throw error }
        }
    }

    /// Adressen serveren oppgir. Et domene på hjemmenettet bruker den lokale først, ellers den eksterne.
    static func tjeneste(_ domene: String, oppgitt: Bool, lokal: String?, ekstern: String?) throws -> String {
        guard oppgitt else {
            let vert = String(domene.split(separator: ":").first ?? "")
            return "https://\(vert):\(Plassholder.reserveport)"
        }
        func fylt(_ s: String?) -> String? { s.flatMap { $0.trimmet.isEmpty ? nil : $0 } }
        guard let valgt = Domene.erLokalt(domene) ? fylt(lokal) ?? fylt(ekstern) : fylt(ekstern) ?? fylt(lokal) else { throw Innloggingsfeil.ingenTjeneste }
        guard let ren = Domene.rentOpphav(valgt) else { throw Innloggingsfeil.ugyldigSvar }
        return ren
    }

    func hvem(_ t: Tilgang) async throws -> Tilgang {
        struct Bruker: Decodable { var id: String; var displayName: String?; var name: String?; var username: String? }
        struct Svar: Decodable { var user: Bruker?; var bruker: Bruker? }
        guard let u = URL(string: t.tjeneste + Plassholder.meg) else { throw Innloggingsfeil.ugyldigSvar }
        var r = URLRequest(url: u, timeoutInterval: 15)
        r.setValue("Bearer " + t.token, forHTTPHeaderField: "Authorization")
        let data: Data, status: Int
        do { (data, status) = try await nett.send(r) }
        catch { throw Task.isCancelled ? Innloggingsfeil.avbrutt : Innloggingsfeil.ingenKontakt }
        guard status == 200 else { throw [401, 403].contains(status) ? Innloggingsfeil.ingenTilgang : status == 429 ? .forMange : status >= 500 ? .serverfeil : .ugyldigSvar }
        guard let s = try? JSONDecoder().decode(Svar.self, from: data), let b = s.user ?? s.bruker, !b.id.isEmpty else { throw Innloggingsfeil.ugyldigSvar }
        var ut = t
        ut.brukerId = b.id
        ut.navn = b.displayName ?? b.name ?? b.username ?? "Skjold-konto"
        return ut
    }

    /// Trekker tilgangen tilbake der den kom fra. Sann når serveren bekrefter det.
    @discardableResult
    func trekkTilbake(_ t: Tilgang) async -> Bool {
        guard let u = URL(string: t.vei == .os ? Plassholder.os(t.osVert) + Plassholder.okt : t.tjeneste + Plassholder.loggUt) else { return false }
        var r = URLRequest(url: u, timeoutInterval: 10)
        r.httpMethod = t.vei == .os ? "DELETE" : "POST"
        r.setValue("Bearer " + t.token, forHTTPHeaderField: "Authorization")
        guard let (_, status) = try? await nett.send(r) else { return false }
        return (200..<300).contains(status) || status == 401
    }

    // MARK: Skjold Cloud

    private static func tilfeldig() -> String { base64url(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }) }

    private static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private static func adresse(_ s: String, _ felt: [(String, String)]) throws -> URL {
        var c = URLComponents(string: s)
        c?.queryItems = felt.map { URLQueryItem(name: $0.0, value: $0.1) }
        guard let u = c?.url else { throw Innloggingsfeil.ugyldigAdresse }
        return u
    }

    private func hent(_ u: URL, _ metode: String) async throws -> (Data, Int) {
        var r = URLRequest(url: u, timeoutInterval: 15)
        r.httpMethod = metode
        do { return try await nett.send(r) }
        catch { throw Task.isCancelled ? Innloggingsfeil.avbrutt : Innloggingsfeil.ingenKontakt }
    }

    /// Skjold Cloud finner Huske-serveren til kontoen. Der logger brukeren inn med PKCE, og serveren gir tilgangen.
    /// `vindu` åpner en side og gir adressen den sender tilbake. `funnet` kalles når domenet har Skjold Cloud.
    func cloud(_ domene: String, vindu: @MainActor (URL, String) async throws -> URL, funnet: @MainActor () -> Void) async throws -> Tilgang {
        guard Domene.erVanlig(domene) else { throw Innloggingsfeil.ugyldigSvar }
        let finnState = Self.tilfeldig()
        let finn = try Self.adresse(Plassholder.cloud(domene) + Plassholder.finn, [
            ("tjeneste", Plassholder.app), ("redirect_uri", Plassholder.finnRetur), ("state", finnState), ("login_hint", "valg"),
        ])
        // Uten denne kontrollen ville et feil domene gitt en feilside i vinduet i stedet for en beskjed her.
        switch try await hent(finn, "HEAD").1 {
        case 200..<400, 401, 403: break
        case 429: throw Innloggingsfeil.forMange
        case 500...: throw Innloggingsfeil.serverfeil
        default: throw Innloggingsfeil.ugyldigSvar
        }
        await funnet()
        let server = try Retur.server(Retur.les(try await vindu(finn, Plassholder.finnRetur), retur: Plassholder.finnRetur, state: finnState))

        struct Oppdaget: Decodable { var app: String?; var skjoldInnlogging: Bool? }
        let (info, infostatus) = try await hent(try Self.adresse(server + Plassholder.oppdag, []), "GET")
        if infostatus == 429 { throw Innloggingsfeil.forMange }
        if infostatus >= 500 { throw Innloggingsfeil.serverfeil }
        guard infostatus == 200, let o = try? JSONDecoder().decode(Oppdaget.self, from: info), o.app == Plassholder.app else { throw Innloggingsfeil.ugyldigSvar }
        guard o.skjoldInnlogging == true else { throw Innloggingsfeil.ikkeKoblet }

        let state = Self.tilfeldig(), bevis = Self.tilfeldig()
        let start = try Self.adresse(server + Plassholder.start, [
            ("client", Plassholder.app), ("redirect", Plassholder.startRetur), ("state", state),
            ("cc", Self.base64url(Data(SHA256.hash(data: Data(bevis.utf8))))), ("cc_method", "S256"), ("metode", "valg"),
        ])
        let kode = try Retur.kode(Retur.les(try await vindu(start, Plassholder.startRetur), retur: Plassholder.startRetur, state: state))

        struct Svar: Decodable { var token: String?; var code: String? }
        let (data, status) = try await post(server + Plassholder.bytte, [
            "client": Plassholder.app, "redirect": Plassholder.startRetur, "code": kode, "code_verifier": bevis, "device": "Huske",
        ])
        let svar = try? JSONDecoder().decode(Svar.self, from: data)
        switch status {
        case 200: break
        case 400 where svar?.code == "expired": throw Innloggingsfeil.utloept
        case 400, 401, 403: throw Innloggingsfeil.ikkeGodkjent
        case 429: throw Innloggingsfeil.forMange
        case 500...: throw Innloggingsfeil.serverfeil
        default: throw Innloggingsfeil.ugyldigSvar
        }
        guard let token = Self.passer(svar?.token, "^[A-Za-z0-9._~+/=-]{16,1024}\\z") else { throw Innloggingsfeil.ugyldigSvar }
        let t = Tilgang(domene: domene, tjeneste: server, token: token, brukerId: "", navn: "", vei: .cloud)
        do { return try await hvem(t) } catch { await trekkTilbake(t); throw error }
    }
}
