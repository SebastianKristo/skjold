import Foundation
#if canImport(CryptoKit)
import CryptoKit
#endif

/// Filer over denne størrelsen lastes opp i biter (`POST /api/uploads`), som i synkprogrammet.
public let storFil: Int64 = 50 * 1024 * 1024

public enum ApiFeil: Error, LocalizedError, Equatable {
    case uautorisert
    /// 412: filen er endret på serveren (eller finnes allerede med `If-None-Match: *`).
    case konflikt
    case ikkeFunnet
    /// 409: navnet er tatt.
    case finnes(String)
    /// 507: ikke mer plass.
    case fullt
    case status(Int, String)
    case nett(String)
    case format(String)

    public var errorDescription: String? {
        switch self {
        case .uautorisert: return "Du er ikke logget inn lenger. Logg inn på nytt."
        case .konflikt: return "Filen er endret på serveren i mellomtiden."
        case .ikkeFunnet: return "Finnes ikke på serveren."
        case .finnes(let m): return m.isEmpty ? "Navnet er tatt." : m
        case .fullt: return "Det er ikke nok lagringsplass igjen i Skjold Drive."
        case .status(let s, let m): return m.isEmpty ? "Serveren svarte \(s)." : m
        case .nett(let m): return "Fikk ikke kontakt med serveren: \(m)"
        case .format(let m): return "Uventet svar fra serveren: \(m)"
        }
    }

    /// Nettfeil og serverfeil (5xx, 429) går over av seg selv; da prøver vi igjen senere.
    public var forbigaende: Bool {
        switch self {
        case .nett: return true
        case .status(let s, _): return s >= 500 || s == 429
        default: return false
        }
    }

    static let feilAdresse = "Sjekk serveradressen. Bruk adressen du åpner Skjold Drive med i nettleseren."

    static func erHTML(_ tekst: String) -> Bool {
        tekst.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: "\u{FEFF}"))).hasPrefix("<")
    }

    /// Feilen for et HTTP-svar som ikke er 2xx. Meldingen hentes fra `{error}` når den finnes.
    public static func fra(status: Int, data: Data) -> ApiFeil {
        if status == 522 || status == 524 {
            return .status(status, "Drive-serveren svarte ikke i tide (HTTP \(status)). \(feilAdresse)")
        }
        let melding: String = {
            if let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                if let e = o["error"] as? String { return e }
                if let e = o["message"] as? String { return e }
            }
            return String(decoding: data.prefix(200), as: UTF8.self)
        }()
        if erHTML(melding) {
            return .status(status, "Adressen svarte med en nettside (HTTP \(status)). \(feilAdresse)")
        }
        switch status {
        case 401: return .uautorisert
        case 404: return .ikkeFunnet
        case 409: return .finnes(melding)
        case 412: return .konflikt
        case 507: return .fullt
        default: return .status(status, melding)
        }
    }
}

/// Hvor en ny fil eller mappe skal ligge: i en mappe (id + navn), eller på en sti (mapper vi bare kjenner stien til).
public enum Mal: Equatable, Sendable {
    case iMappe(id: String, navn: String)
    case sti(String)

    /// Mappe-id fra Finder (`root`, en vanlig id eller `sti:/…`) + navn.
    public static func lag(forelder: String, navn: String) -> Mal {
        if let sti = Stiid.sti(forelder) { return .sti(Stier.sammen(sti, navn)) }
        return .iMappe(id: forelder, navn: navn)
    }

    var felter: [(String, String)] {
        switch self {
        case .iMappe(let id, let navn): return [("parent_id", id), ("name", navn)]
        case .sti(let s): return [("path", s)]
        }
    }
}

/// Klienten for Skjold Drive-API-et (drive/docs/KONTRAKT.md). Samme kall som synkprogrammet (Rust, `synk/src/api.rs`).
public final class DriveApi: @unchecked Sendable {
    public let base: String
    public private(set) var token: String
    public let enhet: String
    let okt: URLSession

    public init(base: String, token: String = "", enhet: String, okt: URLSession? = nil) {
        self.base = normaliserAdresse(base)
        self.token = token
        self.enhet = enhet
        if let okt {
            self.okt = okt
        } else {
            let k = URLSessionConfiguration.default
            k.timeoutIntervalForRequest = 120
            k.timeoutIntervalForResource = 24 * 3600
            k.waitsForConnectivity = false
            k.httpAdditionalHeaders = ["User-Agent": "SkjoldDrive-mac/\(DriveApi.versjon) (macOS)"]
            self.okt = URLSession(configuration: k)
        }
    }

    public static var versjon: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
    }

    // MARK: Forespørsler

    public func adresse(_ sti: String, _ query: [(String, String)] = []) -> URL {
        var s = base + sti
        if !query.isEmpty { s += "?" + query.map { "\(prosentkod($0.0))=\(prosentkod($0.1))" }.joined(separator: "&") }
        return URL(string: s) ?? URL(string: "http://ugyldig.invalid")!
    }

    public func foresporsel(_ metode: String, _ sti: String, _ query: [(String, String)] = [],
                            json: [String: Any]? = nil) -> URLRequest {
        var r = URLRequest(url: adresse(sti, query))
        r.httpMethod = metode
        if !token.isEmpty { r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        // Enhetsnavnet i konfliktkopier («navn (konflikt fra <enhet> <dato>)»).
        r.setValue(enhet, forHTTPHeaderField: "X-Device-Name")
        if let json {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try? JSONSerialization.data(withJSONObject: json)
        }
        return r
    }

    @discardableResult
    func send(_ r: URLRequest) async throws -> Data {
        let (data, svar): (Data, URLResponse)
        do {
            (data, svar) = try await okt.data(for: r)
        } catch {
            throw ApiFeil.nett(error.localizedDescription)
        }
        try sjekk(svar, data)
        return data
    }

    func sjekk(_ svar: URLResponse, _ data: Data) throws {
        guard let h = svar as? HTTPURLResponse else { throw ApiFeil.format("ikke HTTP") }
        guard (200..<300).contains(h.statusCode) else { throw ApiFeil.fra(status: h.statusCode, data: data) }
    }

    func dekod<T: Decodable>(_ t: T.Type, _ data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(t, from: data)
        } catch {
            throw ApiFeil.format(String(describing: error).prefix(200).description)
        }
    }

    /// Noen svar pakker inn: `{entry: {...}}`.
    func entry(_ data: Data) throws -> Entry {
        struct Pakket: Decodable { var entry: Entry }
        if let p = try? JSONDecoder().decode(Pakket.self, from: data) { return p.entry }
        return try dekod(Entry.self, data)
    }

    // MARK: Innlogging og konto

    // Kontroller det offentlige Drive-endepunktet før vi sender brukernavn, passord eller enhetsnavn.
    private func sjekkServer() async throws {
        guard let url = URL(string: base), let scheme = url.scheme?.lowercased(),
              ["https", "http"].contains(scheme), url.host?.isEmpty == false,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              let info = URL(string: base + "/api/system/info") else {
            throw ApiFeil.format(ApiFeil.feilAdresse)
        }
        var request = URLRequest(url: info, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let data: Data
        do {
            data = try await send(request)
        } catch ApiFeil.ikkeFunnet {
            throw ApiFeil.format(ApiFeil.feilAdresse)
        } catch ApiFeil.uautorisert {
            throw ApiFeil.status(401, "Tilgang til serveren er sperret (HTTP 401). " + ApiFeil.feilAdresse)
        } catch ApiFeil.nett {
            throw ApiFeil.nett(ApiFeil.feilAdresse)
        }
        guard let svar = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              svar["name"] as? String == "Skjold Drive" else {
            throw ApiFeil.format(ApiFeil.feilAdresse)
        }
    }

    /// `POST /api/auth/login` → `{token, user}`. Tokenet settes på klienten.
    public func loggInn(bruker: String, passord: String) async throws -> Innlogging {
        try await sjekkServer()
        var body: [String: Any] = ["password": passord, "device_name": enhet]
        body[bruker.contains("@") ? "email" : "username"] = bruker
        let data = try await send(foresporsel("POST", "/api/auth/login", json: body))
        guard let svar = try? JSONDecoder().decode(Innlogging.self, from: data) else {
            throw ApiFeil.format(ApiFeil.feilAdresse)
        }
        token = svar.token
        return svar
    }

    /// Oppsettet for «Logg inn med Skjold».
    public func skjoldOppsett() async throws -> SkjoldOppsett {
        try await sjekkServer()
        let data = try await send(foresporsel("GET", "/api/auth/skjold/config"))
        guard let oppsett = try? JSONDecoder().decode(SkjoldOppsett.self, from: data) else {
            throw ApiFeil.format(ApiFeil.feilAdresse)
        }
        return oppsett
    }

    /// `POST /api/auth/skjold/app {code, code_verifier, redirect_uri}` → `{token, user}`.
    public func skjoldApp(kode: String, verifier: String, redirectUri: String) async throws -> Innlogging {
        let body: [String: Any] = ["code": kode, "code_verifier": verifier, "redirect_uri": redirectUri,
                                   "device": enhet, "device_name": enhet]
        let svar = try dekod(Innlogging.self, try await send(foresporsel("POST", "/api/auth/skjold/app", json: body)))
        token = svar.token
        return svar
    }

    public func loggUt() async {
        _ = try? await send(foresporsel("POST", "/api/auth/logout", json: [:]))
    }

    public func meg() async throws -> Bruker {
        try dekod(Bruker.self, try await send(foresporsel("GET", "/api/me")))
    }

    // MARK: Filer

    /// Innholdet i en mappe. Med `sti` for mapper vi bare kjenner stien til.
    public func liste(id: String? = nil, sti: String? = nil) async throws -> Liste {
        let q: [(String, String)] = sti.map { [("path", $0)] } ?? [("id", id ?? rotId)]
        return try dekod(Liste.self, try await send(foresporsel("GET", "/api/files", q)))
    }

    public func info(id: String? = nil, sti: String? = nil) async throws -> Entry {
        let q: [(String, String)] = sti.map { [("path", $0)] } ?? [("id", id ?? rotId)]
        return try entry(try await send(foresporsel("GET", "/api/files/info", q)))
    }

    public func endringer(cursor: Int64, grense: Int = 1000) async throws -> Endringer {
        try dekod(Endringer.self, try await send(foresporsel("GET", "/api/changes", [("cursor", String(cursor)), ("limit", String(grense))])))
    }

    /// Long-poll: kommer tilbake når noe er endret etter `cursor`, eller etter `timeout` sekunder (høyst 55 s).
    /// `cursor = -1` gir bare gjeldende cursor med en gang.
    public func ventPaEndringer(cursor: Int64, timeout: Int = 50) async throws -> (endret: Bool, cursor: Int64) {
        var r = foresporsel("GET", "/api/changes/wait", [("cursor", String(cursor)), ("timeout", String(timeout))])
        r.timeoutInterval = TimeInterval(timeout + 25)
        let data = try await send(r)
        let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        let c = (o["cursor"] as? NSNumber)?.int64Value ?? cursor
        return ((o["changed"] as? Bool) ?? true, c)
    }

    public func gjeldendeCursor() async throws -> Int64 {
        try await ventPaEndringer(cursor: -1, timeout: 1).cursor
    }

    /// Laster ned filen til `til` (erstatter det som ligger der).
    public func lastNed(id: String, til: URL) async throws {
        let r = foresporsel("GET", "/api/files/download", [("id", id), ("peek", "1")])
        let (tmp, svar): (URL, URLResponse)
        do {
            (tmp, svar) = try await okt.download(for: r)
        } catch {
            throw ApiFeil.nett(error.localizedDescription)
        }
        if let h = svar as? HTTPURLResponse, !(200..<300).contains(h.statusCode) {
            let data = (try? Data(contentsOf: tmp)) ?? Data()
            try? FileManager.default.removeItem(at: tmp)
            throw ApiFeil.fra(status: h.statusCode, data: data)
        }
        try? FileManager.default.removeItem(at: til)
        try FileManager.default.moveItem(at: tmp, to: til)
    }

    /// Miniatyr (webp) for en fil, eller nil når serveren ikke har en.
    public func miniatyr(id: String, storrelse: Int) async throws -> Data? {
        do {
            return try await send(foresporsel("GET", "/api/thumb", [("id", id), ("size", storrelse > 300 ? "1024" : "256")]))
        } catch ApiFeil.ikkeFunnet {
            return nil
        }
    }

    /// Laster opp en fil. Store filer går i biter.
    /// - `ifMatch`: etagen vi bygde på. Er filen endret på serveren, gir det 412 (`konflikt`), eller en konfliktkopi
    ///   med `konfliktkopi: true` (serveren gir den navnet «navn (konflikt fra <enhet> <dato>)»).
    /// - `nyFil`: `If-None-Match: *`, gir 412 hvis filen finnes.
    public func lastOpp(fil: URL, til mal: Mal, mtime: Int64, ifMatch: String? = nil, nyFil: Bool = false,
                        konfliktkopi: Bool = false) async throws -> Entry {
        let storrelse = (try? FileManager.default.attributesOfItem(atPath: fil.path)[.size] as? NSNumber)?.int64Value ?? 0
        if storrelse > storFil {
            return try await lastOppIBiter(fil: fil, storrelse: storrelse, til: mal, mtime: mtime, ifMatch: ifMatch,
                                           konfliktkopi: konfliktkopi)
        }
        var q = mal.felter + [("mtime", String(mtime))]
        if konfliktkopi { q.append(("conflict", "rename")) }
        var r = foresporsel("PUT", "/api/files/upload", q)
        r.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        if let e = ifMatch, !e.isEmpty { r.setValue(e, forHTTPHeaderField: "If-Match") }
        if nyFil { r.setValue("*", forHTTPHeaderField: "If-None-Match") }
        let (data, svar): (Data, URLResponse)
        do {
            (data, svar) = try await okt.upload(for: r, fromFile: fil)
        } catch {
            throw ApiFeil.nett(error.localizedDescription)
        }
        try sjekk(svar, data)
        return try entry(data)
    }

    func lastOppIBiter(fil: URL, storrelse: Int64, til mal: Mal, mtime: Int64, ifMatch: String?,
                       konfliktkopi: Bool) async throws -> Entry {
        var body: [String: Any] = ["size": storrelse, "mtime": mtime]
        for (k, v) in mal.felter { body[k] = v }
        if let e = ifMatch, !e.isEmpty { body["if_match"] = e }
        if konfliktkopi { body["conflict"] = "rename" }
        let start = try await send(foresporsel("POST", "/api/uploads", json: body))
        let o = (try? JSONSerialization.jsonObject(with: start)) as? [String: Any] ?? [:]
        guard let id = (o["id"] as? String) ?? (o["id"] as? NSNumber)?.stringValue else {
            throw ApiFeil.format("mangler id for opplastingen")
        }
        let bit = max(1, (o["chunk_size"] as? NSNumber)?.int64Value ?? 8 * 1024 * 1024)

        let h = try FileHandle(forReadingFrom: fil)
        defer { try? h.close() }
        var offset: Int64 = 0
        var forsok = 0
        while offset < storrelse {
            try Task.checkCancellation()
            try h.seek(toOffset: UInt64(offset))
            let n = Int(min(bit, storrelse - offset))
            let data = try h.read(upToCount: n) ?? Data()
            var r = foresporsel("PUT", "/api/uploads/\(prosentkod(id))", [("offset", String(offset))])
            r.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
            do {
                let (svar, hode) = try await okt.upload(for: r, from: data)
                try sjekk(hode, svar)
                offset += Int64(data.count)
                forsok = 0
            } catch {
                let feil = (error as? ApiFeil) ?? .nett(error.localizedDescription)
                // 409 = feil offset: fortsett der serveren er.
                if case .finnes = feil, let o = try? await opplastingOffset(id) {
                    offset = o
                    continue
                }
                guard feil.forbigaende, forsok < 3 else { throw feil }
                forsok += 1
                try await Task.sleep(nanoseconds: UInt64(2 * forsok) * 1_000_000_000)
                if let o = try? await opplastingOffset(id) { offset = o }
            }
        }
        // Serveren regner sha256 selv og sammenligner; vi sender den når vi kan regne den.
        var ferdig: [String: Any] = [:]
        if let sum = try? Sjekksum.sha256(fil: fil) { ferdig["sha256"] = sum }
        return try entry(try await send(foresporsel("POST", "/api/uploads/\(prosentkod(id))/finish", json: ferdig)))
    }

    func opplastingOffset(_ id: String) async throws -> Int64 {
        let data = try await send(foresporsel("GET", "/api/uploads/\(prosentkod(id))"))
        let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard let n = (o["offset"] as? NSNumber)?.int64Value else { throw ApiFeil.format("mangler offset") }
        return n
    }

    public func lagMappe(_ mal: Mal) async throws -> Entry {
        var body: [String: Any] = ["conflict": "rename"]
        for (k, v) in mal.felter { body[k] = v }
        return try entry(try await send(foresporsel("POST", "/api/files/folder", json: body)))
    }

    /// Flytt og/eller gi nytt navn. 409 (`finnes`) når navnet er tatt.
    public func flytt(id: String, til mal: Mal) async throws -> Entry {
        var body: [String: Any] = ["id": id]
        switch mal {
        case .iMappe(let p, let navn):
            body["parent_id"] = p
            body["name"] = navn
        case .sti(let s):
            body["to"] = s
        }
        return try entry(try await send(foresporsel("POST", "/api/files/move", json: body)))
    }

    /// Til serverens papirkurv. Finnes den ikke, er den allerede borte.
    public func slett(id: String) async throws {
        do {
            try await send(foresporsel("DELETE", "/api/files", [("id", id)]))
        } catch ApiFeil.ikkeFunnet {
        }
    }
}

public enum Sjekksum {
    /// sha256 av en fil i hex (samme som serverens etag for filer).
    public static func sha256(fil: URL) throws -> String {
        #if canImport(CryptoKit)
        let h = try FileHandle(forReadingFrom: fil)
        defer { try? h.close() }
        var sum = SHA256()
        while let data = try h.read(upToCount: 1 << 20), !data.isEmpty {
            sum.update(data: data)
        }
        return sum.finalize().map { String(format: "%02x", $0) }.joined()
        #else
        throw ApiFeil.format("sha256 mangler")
        #endif
    }
}
