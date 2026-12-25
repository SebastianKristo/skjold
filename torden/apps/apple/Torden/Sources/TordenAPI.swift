import Foundation
import Security

/* ---------------- Skjold Torden: nettet og kontoen ---------------- */
// Med innlogging snakker appen med eierens egen Torden-server (torden/, docs/KONTRAKT.md). Uten innlogging (ingen
// serveradresse) svarer værlaget i appen på de samme rutene (TordenLokal.swift), og henter rett fra MET og Open-Meteo.
// Innloggingen er økt-informasjonskapselen «torden_okt» som serveren setter. Appen tar vare på den i Nøkkelringen og
// sender den selv på hvert kall (ingen delt informasjonskapsel-lagring). Serveradressen ligger i UserDefaults.

struct TordenFeil: Error, LocalizedError {
    var melding: String
    var status: Int = 0
    var errorDescription: String? { melding }
    var ikkeInnlogget: Bool { status == 401 }
}

enum Nokkelring {
    private static let tjeneste = "no.kristo.skjold.torden"

    static func les(_ konto: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: tjeneste,
                                kSecAttrAccount as String: konto, kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]
        var ut: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &ut) == errSecSuccess, let d = ut as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static func lagre(_ konto: String, _ verdi: String?) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: tjeneste, kSecAttrAccount as String: konto]
        SecItemDelete(q as CFDictionary)
        guard let verdi, let d = verdi.data(using: .utf8) else { return }
        var ny = q
        ny[kSecValueData as String] = d
        ny[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(ny as CFDictionary, nil)
    }
}

enum Konto {
    static let oktNavn = "torden_okt"
    private static let adresseNokkel = "torden.server"

    static var adresse: String {
        get { UserDefaults.standard.string(forKey: adresseNokkel) ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: adresseNokkel) }
    }

    /// Forrige serveradresse, så den står ferdig utfylt når brukeren logger inn igjen.
    static var forrigeAdresse: String {
        get { UserDefaults.standard.string(forKey: adresseNokkel + ".forrige") ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: adresseNokkel + ".forrige") }
    }

    /// Appen på egen hånd: ingen Torden-server, været hentes i appen, stedene lagres på enheten.
    static var lokal: Bool { adresse.isEmpty }

    static var okt: String? {
        get { Nokkelring.les("okt:" + adresse) }
        set { Nokkelring.lagre("okt:" + adresse, newValue) }
    }
}

enum Protokoll: String, CaseIterable, Identifiable {
    case auto = "Auto", https = "HTTPS", http = "HTTP"
    var id: String { rawValue }
}

private final class UtenViderekobling: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum TordenAPI {
    private static let appInnlogging: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.timeoutIntervalForRequest = 25
        return URLSession(configuration: c, delegate: UtenViderekobling(), delegateQueue: nil)
    }()
    static let okt: URLSession = {
        let c = URLSessionConfiguration.default
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.httpCookieAcceptPolicy = .never
        c.timeoutIntervalForRequest = 25
        c.waitsForConnectivity = false
        return URLSession(configuration: c)
    }()

    static let dekoder = JSONDecoder()

    /// Rydder adressen: uten skråstrek til slutt.
    static func rydd(_ s: String) -> String {
        var t = s.trimmingCharacters(in: .whitespacesAndNewlines)
        while t.hasSuffix("/") { t.removeLast() }
        return t
    }

    /// Kandidatene for en adresse brukeren har skrevet. Auto: HTTPS, så HTTP, så HTTP på port 8282.
    static func kandidater(_ skrevet: String, protokoll: Protokoll, port: String) -> [String] {
        var t = rydd(skrevet)
        if t.isEmpty { return [] }
        if t.lowercased().hasPrefix("http://") || t.lowercased().hasPrefix("https://") {
            return [t]
        }
        let p = port.trimmingCharacters(in: .whitespaces)
        if !p.isEmpty, !t.contains(":") { t += ":" + p }
        switch protokoll {
        case .https: return ["https://" + t]
        case .http: return ["http://" + t]
        case .auto:
            var ut = ["https://" + t, "http://" + t]
            if !t.contains(":") { ut.append("http://" + t + ":8282") }
            return ut
        }
    }

    /// Prøver kandidatene og gir den første som svarer som en Torden-server.
    static func finnServer(_ kandidater: [String]) async -> String? {
        for k in kandidater {
            guard let u = URL(string: k + "/api/health") else { continue }
            var r = URLRequest(url: u)
            r.timeoutInterval = 6
            guard let svar = try? await okt.data(for: r) else { continue }
            if (svar.1 as? HTTPURLResponse)?.statusCode == 200,
               let j = try? JSONSerialization.jsonObject(with: svar.0) as? [String: Any], (j["app"] as? String) == "torden" {
                return k
            }
        }
        return nil
    }

    static func url(_ sti: String, _ q: [String: String] = [:]) throws -> URL {
        guard var c = URLComponents(string: Konto.adresse + sti) else { throw TordenFeil(melding: "Ugyldig serveradresse.") }
        if !q.isEmpty { c.queryItems = q.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        guard let u = c.url else { throw TordenFeil(melding: "Ugyldig serveradresse.") }
        return u
    }

    private static func utfor(_ r: URLRequest) async throws -> (Data, HTTPURLResponse) {
        if Konto.lokal { return try await lokalt(r) }
        var r = r
        let studio = Konto.okt?.hasPrefix("skm_") == true
        if let o = Konto.okt, r.url?.absoluteString.hasPrefix(Konto.adresse + "/") == true {
            if studio { r.setValue("Bearer " + o, forHTTPHeaderField: "Authorization") }
            else { r.setValue("\(Konto.oktNavn)=\(o)", forHTTPHeaderField: "Cookie") }
        }
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        let d: Data, svar: URLResponse
        do { (d, svar) = try await (studio || r.url?.path == "/api/auth/skjold/app-token" ? appInnlogging : okt).data(for: r) } catch {
            if (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw TordenFeil(melding: "Får ikke kontakt med Torden-serveren. Sjekk nettet og adressen.")
        }
        guard let h = svar as? HTTPURLResponse else { throw TordenFeil(melding: "Uventet svar fra serveren.") }
        // Ny økt (innlogging): ta vare på informasjonskapselen.
        if let felt = h.allHeaderFields as? [String: String], let u = h.url {
            for c in HTTPCookie.cookies(withResponseHeaderFields: felt, for: u) where c.name == Konto.oktNavn {
                Konto.okt = c.value.isEmpty ? nil : c.value
            }
        }
        if !(200..<300).contains(h.statusCode) {
            let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any]
            let tekst = (j?["feil"] as? String) ?? (j?["error"] as? String) ?? "Noe gikk galt (\(h.statusCode))."
            throw TordenFeil(melding: tekst, status: h.statusCode)
        }
        return (d, h)
    }

    /// Kallet besvares av værlaget i appen (TordenLokal), med samme JSON og feil som fra serveren.
    private static func lokalt(_ r: URLRequest) async throws -> (Data, HTTPURLResponse) {
        guard let u = r.url, let c = URLComponents(url: u, resolvingAgainstBaseURL: false) else {
            throw TordenFeil(melding: "Ugyldig adresse.")
        }
        var q: [String: String] = [:]
        for i in c.queryItems ?? [] { q[i.name] = i.value ?? "" }
        let (status, d) = try await TordenLokal.delt.kall(r.httpMethod ?? "GET", c.path, query: q, kropp: r.httpBody)
        if !(200..<300).contains(status) {
            let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any]
            throw TordenFeil(melding: (j?["feil"] as? String) ?? "Noe gikk galt (\(status)).", status: status)
        }
        guard let h = HTTPURLResponse(url: u, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": "application/json"]) else {
            throw TordenFeil(melding: "Uventet svar.")
        }
        return (d, h)
    }

    /// Rått svar (værsiden fra Skjoldlab leser JSON selv, Vaer/Tilpasning/LabStore.swift).
    static func raa(_ r: URLRequest) async throws -> Data {
        try await utfor(r).0
    }

    static func hent<T: Decodable>(_ sti: String, _ q: [String: String] = [:]) async throws -> T {
        let (d, _) = try await utfor(URLRequest(url: url(sti, q)))
        do { return try dekoder.decode(T.self, from: d) } catch {
            throw TordenFeil(melding: "Forstod ikke svaret fra serveren (\(sti))." + dekodeDetalj(error))
        }
    }

    @discardableResult
    static func send(_ metode: String, _ sti: String, _ kropp: [String: Any] = [:]) async throws -> OkSvar {
        try await send(metode, sti, kropp, som: OkSvar.self)
    }

    @discardableResult
    static func send<T: Decodable>(_ metode: String, _ sti: String, _ kropp: [String: Any] = [:], som: T.Type) async throws -> T {
        var r = URLRequest(url: try url(sti))
        r.httpMethod = metode
        // Serveren krever JSON på alle kall som endrer noe, også DELETE.
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.httpBody = try JSONSerialization.data(withJSONObject: kropp)
        let (d, _) = try await utfor(r)
        do { return try dekoder.decode(T.self, from: d) } catch {
            throw TordenFeil(melding: "Forstod ikke svaret fra serveren (\(sti)).")
        }
    }

    /// Som hent, men gir feilen tilbake i stedet for å kaste den.
    static func prov<T: Decodable>(_ sti: String, _ q: [String: String] = [:]) async -> Result<T, Error> {
        do { return .success(try await hent(sti, q)) } catch { return .failure(error) }
    }

    /// Hvilket felt som ikke kunne leses, så feilen kan meldes videre.
    static func dekodeDetalj(_ e: Error) -> String {
        guard let d = e as? DecodingError else { return "" }
        let sti: [CodingKey], hva: String
        switch d {
        case .typeMismatch(_, let c): sti = c.codingPath; hva = "feil type"
        case .valueNotFound(_, let c): sti = c.codingPath; hva = "mangler verdi"
        case .keyNotFound(let k, let c): sti = c.codingPath + [k]; hva = "mangler felt"
        case .dataCorrupted(let c): sti = c.codingPath; hva = "ugyldig JSON"
        @unknown default: return ""
        }
        let navn = sti.map { $0.intValue.map(String.init) ?? $0.stringValue }.joined(separator: ".")
        return " Felt: \(navn.isEmpty ? "–" : navn) (\(hva))."
    }

    static func stedKropp(_ s: Sted) -> [String: Any] {
        var k: [String: Any] = ["id": s.id, "navn": s.navn, "lat": s.lat, "lon": s.lon]
        if let b = s.beskrivelse { k["beskrivelse"] = b }
        if let l = s.land { k["land"] = l }
        if let t = s.tz { k["tz"] = t }
        if let h = s.hoyde { k["hoyde"] = h }
        return k
    }

    static func koordinater(_ s: Sted) -> [String: String] {
        ["lat": String(s.lat), "lon": String(s.lon), "tz": s.tidssone]
    }

    /// Full adresse for et bilde fra serveren (avatar) eller en absolutt adresse.
    static func bildeURL(_ s: String?) -> URL? {
        guard let s, !s.isEmpty else { return nil }
        if s.hasPrefix("http://") || s.hasPrefix("https://") { return URL(string: s) }
        return URL(string: Konto.adresse + (s.hasPrefix("/") ? s : "/" + s))
    }
}
