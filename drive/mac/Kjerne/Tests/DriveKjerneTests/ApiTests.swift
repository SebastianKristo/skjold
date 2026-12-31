@testable import DriveKjerne
import XCTest

/// En falsk server i minnet: svarer på forespørslene fra `DriveApi` og husker hva som ble spurt om.
final class FalskServer: URLProtocol {
    struct Svar {
        var status: Int
        var json: String
    }

    static var svar: [String: Svar] = [:]
    static var foresporsler: [URLRequest] = []
    static let laas = NSLock()

    static func nullstill() {
        laas.lock(); defer { laas.unlock() }
        svar = [:]
        foresporsler = []
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        FalskServer.laas.lock()
        FalskServer.foresporsler.append(request)
        let nokkel = "\(request.httpMethod ?? "GET") \(request.url?.path ?? "")"
        let s = FalskServer.svar[nokkel] ?? Svar(status: 404, json: #"{"error":"Finnes ikke"}"#)
        FalskServer.laas.unlock()
        let h = HTTPURLResponse(url: request.url!, statusCode: s.status, httpVersion: "HTTP/1.1",
                                headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: h, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(s.json.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}

final class ApiTests: XCTestCase {
    var api: DriveApi!

    override func setUp() {
        FalskServer.nullstill()
        let k = URLSessionConfiguration.ephemeral
        k.protocolClasses = [FalskServer.self]
        api = DriveApi(base: "drive.eksempel.no", token: "hemmelig", enhet: "Testmac", okt: URLSession(configuration: k))
    }

    func sett(_ n: String, _ status: Int, _ json: String) {
        FalskServer.svar[n] = .init(status: status, json: json)
    }

    func query(_ r: URLRequest) -> [String: String] {
        let k = URLComponents(url: r.url!, resolvingAgainstBaseURL: false)
        return Dictionary((k?.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { a, _ in a })
    }

    func testEndringerSenderCursorOgToken() async throws {
        sett("GET /api/changes", 200, #"{"cursor":5,"more":false,"changes":[{"seq":5,"op":"upsert","path":"/a.txt","file_id":"1","entry":{"id":"1","path":"/a.txt","type":"file","size":2,"etag":"x"}}]}"#)
        let e = try await api.endringer(cursor: 3)
        XCTAssertEqual(e.cursor, 5)
        XCTAssertEqual(e.changes.first?.entry?.size, 2)
        let r = try XCTUnwrap(FalskServer.foresporsler.last)
        XCTAssertEqual(r.url?.host, "drive.eksempel.no")
        XCTAssertEqual(r.url?.scheme, "https")
        XCTAssertEqual(query(r)["cursor"], "3")
        XCTAssertEqual(r.value(forHTTPHeaderField: "Authorization"), "Bearer hemmelig")
        XCTAssertEqual(r.value(forHTTPHeaderField: "X-Device-Name"), "Testmac")
    }

    func testNyMappeBrukerNavnetFraServeren() async throws {
        sett("POST /api/files/folder", 200, #"{"id":"m2","path":"/Ny mappe (1)","name":"Ny mappe (1)","type":"folder"}"#)
        let e = try await api.lagMappe(.iMappe(id: rotId, navn: "Ny mappe"))
        XCTAssertEqual(e.path, "/Ny mappe (1)")
        XCTAssertEqual(e.id, "m2")
    }

    func testOpplastingMedIfMatchOgKonfliktkopi() async throws {
        sett("PUT /api/files/upload", 200, #"{"id":"k2","name":"a (konflikt fra Testmac 2026-12-12).txt","path":"/a (konflikt fra Testmac 2026-12-12).txt","type":"file","etag":"ny"}"#)
        let fil = FileManager.default.temporaryDirectory.appendingPathComponent("opp-\(UUID().uuidString).txt")
        try Data("hei".utf8).write(to: fil)
        defer { try? FileManager.default.removeItem(at: fil) }
        let e = try await api.lastOpp(fil: fil, til: .iMappe(id: rotId, navn: "a b+c.txt"), mtime: 1000, ifMatch: "gammel", konfliktkopi: true)
        XCTAssertEqual(e.id, "k2")
        let r = try XCTUnwrap(FalskServer.foresporsler.last)
        XCTAssertEqual(r.value(forHTTPHeaderField: "If-Match"), "gammel")
        let q = query(r)
        XCTAssertEqual(q["parent_id"], rotId)
        XCTAssertEqual(q["name"], "a b+c.txt", "pluss og mellomrom kommer fram som de er")
        XCTAssertEqual(q["conflict"], "rename")
        XCTAssertEqual(q["mtime"], "1000")
    }

    func testFeilBlirApiFeil() async {
        sett("POST /api/files/move", 409, #"{"error":"Navnet er tatt"}"#)
        do {
            _ = try await api.flytt(id: "1", til: .iMappe(id: "2", navn: "x"))
            XCTFail("skulle feile")
        } catch {
            XCTAssertEqual(error as? ApiFeil, .finnes("Navnet er tatt"))
        }
        sett("GET /api/me", 401, #"{"error":"Ikke logget inn"}"#)
        do {
            _ = try await api.meg()
            XCTFail("skulle feile")
        } catch {
            XCTAssertEqual(error as? ApiFeil, .uautorisert)
        }
    }

    func testSlettingAvNoeSomErBorteGarBra() async throws {
        try await api.slett(id: "borte")
        XCTAssertEqual(query(try XCTUnwrap(FalskServer.foresporsler.last))["id"], "borte")
    }

    func testFeilAdresseSenderIkkePassord() async {
        for status in [200, 403, 522] {
            FalskServer.nullstill()
            sett("GET /api/system/info", status, "  <!DOCTYPE html><html>Feil</html>")
            do {
                _ = try await api.loggInn(bruker: "kari", passord: "pw")
                XCTFail("Forventet feil")
            } catch {
                XCTAssertTrue(error.localizedDescription.contains("serveradressen"))
                XCTAssertFalse(error.localizedDescription.contains("<"))
                XCTAssertEqual(FalskServer.foresporsler.map(\.httpMethod), ["GET"])
                XCTAssertNil(FalskServer.foresporsler.first?.value(forHTTPHeaderField: "X-Device-Name"))
            }
        }
    }

    func testSkjoldOppsettSkjulerFeilside() async {
        sett("GET /api/system/info", 200, #"{"name":"Skjold Drive"}"#)
        sett("GET /api/auth/skjold/config", 522, "<!DOCTYPE html>")
        do {
            _ = try await api.skjoldOppsett()
            XCTFail("Forventet feil")
        } catch {
            XCTAssertTrue(error.localizedDescription.contains("522"))
            XCTAssertFalse(error.localizedDescription.contains("<"))
        }
    }

    func testInnloggingSetterToken() async throws {
        sett("GET /api/system/info", 200, #"{"name":"Skjold Drive"}"#)
        sett("POST /api/auth/login", 200, #"{"token":"ny-token","user":{"id":"u1","username":"kari","name":"Kari"}}"#)
        let api = DriveApi(base: "http://192.168.1.20:8484", enhet: "Testmac", okt: self.api.okt)
        let svar = try await api.loggInn(bruker: "kari", passord: "pw")
        XCTAssertEqual(svar.user?.name, "Kari")
        XCTAssertEqual(api.token, "ny-token")
        let r = try XCTUnwrap(FalskServer.foresporsler.last)
        let body = try XCTUnwrap(r.httpBody ?? r.httpBodyStream.map { s -> Data in
            s.open(); defer { s.close() }
            var d = Data(); var buf = [UInt8](repeating: 0, count: 4096)
            while s.hasBytesAvailable { let n = s.read(&buf, maxLength: buf.count); if n <= 0 { break }; d.append(buf, count: n) }
            return d
        })
        let o = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
        XCTAssertEqual(o["username"] as? String, "kari")
        XCTAssertEqual(o["device_name"] as? String, "Testmac")
    }
}
