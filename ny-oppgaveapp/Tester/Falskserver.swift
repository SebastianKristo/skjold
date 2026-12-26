import Foundation
import os
@testable import Snart

/// En falsk transport. Hver test har sin egen vert, så de kan kjøre samtidig.
final class Falsktransport: URLProtocol, @unchecked Sendable {
    typealias Svarer = @Sendable (URLRequest, Data) throws -> (Int, Data)
    private static let verter = OSAllocatedUnfairLock<[String: Svarer]>(initialState: [:])

    /// Gir et vertsnavn som svarer med `svarer`.
    static func vert(_ svarer: @escaping Svarer) -> String {
        let v = "t\(UUID().uuidString.prefix(8).lowercased()).eksempel.no"
        vert(v, svarer)
        return v
    }

    static func vert(_ navn: String, _ svarer: @escaping Svarer) { verter.withLock { $0[navn] = svarer } }

    static func nett() -> Nett { Nett(protokoller: [Falsktransport.self]) }

    override class func canInit(with request: URLRequest) -> Bool { request.url?.scheme == "https" }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        guard let u = request.url, let svarer = Self.verter.withLock({ $0[u.host() ?? ""] }) else {
            client?.urlProtocol(self, didFailWithError: URLError(.cannotFindHost))
            return
        }
        do {
            let (kode, data) = try svarer(request, Self.kropp(request))
            guard let svar = HTTPURLResponse(url: u, statusCode: kode, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "application/json"]) else { return }
            client?.urlProtocol(self, didReceive: svar, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    private static func kropp(_ r: URLRequest) -> Data {
        if let d = r.httpBody { return d }
        guard let s = r.httpBodyStream else { return Data() }
        s.open()
        defer { s.close() }
        var ut = Data(), buffer = [UInt8](repeating: 0, count: 65_536)
        while true {
            let n = s.read(&buffer, maxLength: buffer.count)
            if n <= 0 { return ut }
            ut.append(contentsOf: buffer[0..<n])
        }
    }
}

/// Huske-serveren etter KONTRAKT6.md, forenklet til én bruker med flere enheter.
final class Falskserver: @unchecked Sendable {
    private struct Merke { var rev: Int; var klient: String }
    private let las = NSLock()
    private var poster: [String: Felter] = [:]
    private var sist: [String: Merke] = [:]
    private var borte: [String: Int] = [:]
    private var svart: [String: Verdi] = [:]
    private var filer: [String: Data] = [:]
    private var rev = 1
    private(set) var vert = ""

    // Det testene kan styre.
    var bruker = "bruker-1"
    var side = 500
    var nede = false
    /// Utfører neste kall, men svaret kommer aldri frem.
    var mistSvar = false
    var gyldigToken = "a"
    var okt = true
    var feilkode: Int?
    var tvingFull = false
    /// Serverens klokke i ms. En `doneAt` etter den settes til den.
    var klokke: Double?
    /// Et ord i tittelen som serveren ikke godtar.
    var forbudt = "FORBUDT"
    private(set) var antallOps = 0
    private(set) var kall: [String] = []

    init() {
        poster["list:innboks-0001"] = ["kind": .tekst("list"), "id": .tekst("innboks-0001"), "rev": .tall(1), "name": .tekst("Mine"),
                                       "inbox": .bryter(true), "sections": .liste([]), "icon": .tom, "folder": .tom, "pos": .tall(0)]
        vert = Falsktransport.vert { [weak self] r, d in
            guard let self else { throw URLError(.cannotConnectToHost) }
            return try self.svar(r, d)
        }
    }

    func med<T>(_ gjor: (Falskserver) throws -> T) rethrows -> T {
        las.lock()
        defer { las.unlock() }
        return try gjor(self)
    }

    func post(_ slag: Slag, _ id: String) -> Felter? { med { $0.poster[slag.nokkel(id)] } }
    func alle(_ slag: Slag) -> [Felter] { med { $0.poster.filter { $0.key.hasPrefix(slag.rawValue + ":") }.map(\.value) } }
    func fil(_ id: String) -> Data? { med { $0.filer[id] } }

    /// En endring fra en annen enhet eller nettsiden.
    @discardableResult
    func annen(_ slag: Slag, _ id: String, _ sett: Felter?) -> Verdi {
        med { s in
            let naa = s.poster[slag.nokkel(id)]
            var o: Felter = ["op": .tekst(UUID().uuidString), "kind": .tekst(slag.rawValue), "id": .tekst(id), "base": .tall(Double(s.rev))]
            if let sett {
                o["set"] = .objekt(sett)
                if let naa { o["was"] = .objekt(naa) }
            } else { o["delete"] = .bryter(true) }
            return s.utfor(.objekt(o), "nettsiden")
        }
    }

    /// Fjerner en post uten slettemerke, som når serveren er gjenopprettet fra en kopi.
    func glem(_ slag: Slag, _ id: String) { med { $0.poster[slag.nokkel(id)] = nil } }

    private func svar(_ r: URLRequest, _ kropp: Data) throws -> (Int, Data) {
        las.lock()
        defer { las.unlock() }
        guard let u = r.url else { throw URLError(.badURL) }
        let metode = r.httpMethod ?? "GET"
        kall.append(metode + " " + u.path())
        if nede { throw URLError(.notConnectedToInternet) }
        if u.path() == Plassholder.okt {
            if okt { gyldigToken = "a" }
            return (okt ? 200 : 401, Data("{}".utf8))
        }
        guard r.value(forHTTPHeaderField: "Authorization") == "Bearer " + gyldigToken else { return (401, Data("Ikke innlogget".utf8)) }
        if let f = feilkode { return (f, Data(#"{"error":"Feil"}"#.utf8)) }
        if metode != "GET", r.value(forHTTPHeaderField: "Huske-Klient") != "6" { return (403, Data()) }
        let q = Dictionary((URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
        let ut: (Int, Data)
        if u.path().hasPrefix(Plassholder.filer) {
            ut = filkall(metode, u.lastPathComponent, q, kropp)
        } else if u.path() == Plassholder.synk, metode == "POST" {
            let b = try JSONDecoder().decode(Verdi.self, from: kropp)
            guard let klient = b["client"].streng else { return (400, Data(#"{"error":"client mangler"}"#.utf8)) }
            let resultater = b["ops"].rekke.map { utfor($0, klient) }
            ut = (200, try JSONEncoder().encode(Verdi.objekt(["rev": .tall(Double(rev)), "results": .liste(resultater)])))
        } else if u.path() == Plassholder.synk {
            ut = (200, try JSONEncoder().encode(hent(Int(q["since"] ?? "") ?? 0)))
        } else { return (404, Data()) }
        if mistSvar, metode != "GET" {
            mistSvar = false
            throw URLError(.networkConnectionLost)
        }
        return ut
    }

    private func hent(_ siden: Int) -> Verdi {
        let full = siden == 0 || tvingFull
        let fra = full && tvingFull ? 0 : siden
        if tvingFull { tvingFull = false }
        var alt = poster.values.filter { ($0.hent("rev").heltall ?? 0) > fra }.map { ($0.hent("rev").heltall ?? 0, $0, true) }
        if !full {
            for (n, r) in borte where r > fra && poster[n] == nil {
                guard let d = Slag.del(n) else { continue }
                alt.append((r, ["kind": .tekst(d.slag.rawValue), "id": .tekst(d.id), "rev": .tall(Double(r))], false))
            }
        }
        alt.sort { $0.0 < $1.0 }
        let mer = alt.count > side, utvalg = alt.prefix(side)
        let lister = poster.keys.compactMap(Slag.del).filter { $0.slag == .list }.map { Verdi.tekst($0.id) }
        return .objekt([
            "rev": .tall(Double(mer ? utvalg.last?.0 ?? rev : rev)), "more": .bryter(mer), "full": .bryter(full),
            "user": .objekt(["id": .tekst(bruker), "name": .tekst("Ola")]), "inbox": .tekst("innboks-0001"), "lists": .liste(lister),
            "items": .liste(utvalg.filter(\.2).map { .objekt($0.1) }), "gone": .liste(utvalg.filter { !$0.2 }.map { .objekt($0.1) }),
        ])
    }

    private func lagre(_ n: String, _ f: Felter, _ klient: String) -> Felter {
        rev += 1
        var f = f
        f["rev"] = .tall(Double(rev))
        poster[n] = f
        borte[n] = nil
        sist[n] = Merke(rev: rev, klient: klient)
        return f
    }

    private func utfor(_ o: Verdi, _ klient: String) -> Verdi {
        let op = o["op"].streng ?? ""
        if let s = svart[op] { return s }
        antallOps += 1
        var r = resultat(o, klient)
        r["op"] = .tekst(op)
        svart[op] = .objekt(r)
        return .objekt(r)
    }

    private func resultat(_ o: Verdi, _ klient: String) -> Felter {
        guard let slag = o["kind"].streng.flatMap(Slag.init(rawValue:)), let id = o["id"].streng else { return ["status": .tekst("invalid")] }
        let n = slag.nokkel(id), naa = poster[n]
        if o["delete"].sann {
            guard naa != nil else { return ["status": .tekst("ok")] }
            if let base = o["base"].heltall, let s = sist[n], s.rev > base, s.klient != klient { return ["status": .tekst("changed"), "item": .objekt(naa ?? [:])] }
            rev += 1
            poster[n] = nil
            borte[n] = rev
            if slag == .folder {
                for (k, v) in poster where v.hent("folder").streng == id { _ = lagre(k, v.merging(["folder": .tom]) { _, ny in ny }, klient) }
            }
            return ["status": .tekst("ok")]
        }
        guard case .objekt(var sett) = o["set"] else { return ["status": .tekst("invalid"), "error": .tekst("Endringen mangler innhold.")] }
        if let klokke, let t = sett.hent("doneAt").heltall, Double(t) > klokke { sett["doneAt"] = .tall(klokke) }
        if sett.keys.contains(where: { !slag.felt.contains($0) }) { return ["status": .tekst("invalid"), "error": .tekst("Ukjent felt.")] }
        if sett.hent("title").streng?.contains(forbudt) == true { return ["status": .tekst("invalid"), "error": .tekst("Tittelen er ikke gyldig.")] }
        guard let naa else {
            if borte[n] != nil, !o["revive"].sann { return ["status": .tekst("gone")] }
            var f = sett
            (f["kind"], f["id"]) = (.tekst(slag.rawValue), .tekst(id))
            if slag == .comment { (f["mine"], f["byName"], f["created"]) = (.bryter(true), .tekst("Ola"), .tall(1_800_000_000_000)) }
            if f.hent("list").streng == "inbox" { f["list"] = .tekst("innboks-0001") }
            return ["status": .tekst("ok"), "item": .objekt(lagre(n, f, klient))]
        }
        var ny = naa, konflikt: Felter = [:]
        for (k, v) in sett where naa.hent(k) != v {
            if o["was"][k] == naa.hent(k) { ny[k] = v } else { konflikt[k] = .objekt(["mine": v, "theirs": naa.hent(k)]) }
        }
        let item = ny == naa ? naa : lagre(n, ny, klient)
        return konflikt.isEmpty ? ["status": .tekst("ok"), "item": .objekt(item)]
            : ["status": .tekst("conflict"), "item": .objekt(item), "fields": .objekt(konflikt)]
    }

    private func filkall(_ metode: String, _ id: String, _ q: [String: String], _ kropp: Data) -> (Int, Data) {
        if metode == "GET" { return filer[id].map { (200, $0) } ?? (404, Data()) }
        guard let oppgave = q["task"], poster[Slag.task.nokkel(oppgave)] != nil else { return (404, Data()) }
        filer[id] = kropp
        let n = Slag.file.nokkel(id)
        let f = poster[n] ?? lagre(n, ["kind": .tekst("file"), "id": .tekst(id), "task": .tekst(oppgave), "name": .tekst(q["name"] ?? ""),
                                      "mime": .tekst("image/jpeg"), "size": .tall(Double(kropp.count))], "fil")
        return (200, (try? JSONEncoder().encode(Verdi.objekt(["item": .objekt(f)]))) ?? Data())
    }
}
