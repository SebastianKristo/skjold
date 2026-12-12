@testable import DriveKjerne
import XCTest

final class ModellTests: XCTestCase {
    func dekod<T: Decodable>(_ t: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(t, from: Data(json.utf8))
    }

    func testEntryMedUlikeTyper() throws {
        let e = try dekod(Entry.self, #"{"id":12,"name":"a.txt","path":"/a.txt","type":"file","size":"3","mtime":"2026-11-30T10:00:00Z","etag":"x"}"#)
        XCTAssertEqual(e.id, "12")
        XCTAssertEqual(e.size, 3)
        XCTAssertEqual(e.mtime, 1_796_032_800_000)
        XCTAssertFalse(e.erMappe)

        let m = try dekod(Entry.self, #"{"id":"m1","path":"/M","type":"folder","size":null,"mtime":1700000000000,"parent_id":null}"#)
        XCTAssertTrue(m.erMappe)
        XCTAssertEqual(m.name, "M", "navnet hentes fra stien når det mangler")
        XCTAssertEqual(m.mtime, 1_700_000_000_000)
        XCTAssertNil(m.parentId)
    }

    func testEntrySomEierenHarDelt() throws {
        let e = try dekod(Entry.self, #"{"id":"b1","name":"Hytta","path":"/Bolig/Hytta","type":"folder","size":0,"mtime":1,"etag":"e","parent_id":"x9","owner":{"id":"u2","username":"ola","name":"Ola"},"shared":true}"#)
        XCTAssertEqual(e.eier, "Ola")
        XCTAssertTrue(e.shared)
        XCTAssertEqual(e.parentId, "x9")
    }

    func testEndringerMedOgUtenFileId() throws {
        let s = try dekod(Endringer.self, #"""
        {"cursor":42,"more":true,"changes":[
          {"seq":40,"op":"move","path":"/B","from_path":"/A","file_id":"f1","entry":{"id":"f1","name":"B","path":"/B","type":"folder"}},
          {"seq":41,"op":"delete","path":"/B/to.txt","from_path":null,"file_id":"f2","entry":null},
          {"seq":42,"op":"delete","path":"/gammel.txt","entry":null}
        ]}
        """#)
        XCTAssertEqual(s.cursor, 42)
        XCTAssertTrue(s.more)
        XCTAssertFalse(s.reset)
        XCTAssertEqual(s.changes.count, 3)
        XCTAssertEqual(s.changes[0].fromPath, "/A")
        XCTAssertEqual(s.changes[0].entry?.id, "f1")
        XCTAssertEqual(s.changes[1].fileId, "f2")
        XCTAssertNil(s.changes[1].entry)
        XCTAssertNil(s.changes[2].fileId)
    }

    func testRarEntryStopperIkkeResten() throws {
        // `entry` uten path er ugyldig, men linja (og resten) skal fortsatt leses.
        let s = try dekod(Endringer.self, #"{"cursor":"7","reset":true,"changes":[{"seq":7,"op":"upsert","path":"/x","entry":{"id":1}}]}"#)
        XCTAssertEqual(s.cursor, 7)
        XCTAssertTrue(s.reset)
        XCTAssertNil(s.changes.first?.entry)
    }

    func testSkjoldOppsettOgBruker() throws {
        let av = try dekod(SkjoldOppsett.self, #"{"enabled":false}"#)
        XCTAssertFalse(av.enabled)
        let pa = try dekod(SkjoldOppsett.self, #"{"enabled":true,"client_id":"drive-1","authorization_endpoint":"https://id.eksempel.no/authorize","scope":"openid"}"#)
        XCTAssertEqual(pa.clientId, "drive-1")
        let b = try dekod(Bruker.self, #"{"id":"u1","username":"kari","name":"","used_bytes":10,"quota_bytes":null}"#)
        XCTAssertEqual(b.name, "kari")
        XCTAssertEqual(b.usedBytes, 10)
        XCTAssertNil(b.quotaBytes)
    }

    func testStier() {
        XCTAssertEqual(Stier.navn("/a/b.txt"), "b.txt")
        XCTAssertEqual(Stier.navn("/"), "")
        XCTAssertEqual(Stier.forelder("/a"), "/")
        XCTAssertEqual(Stier.forelder("/a/b"), "/a")
        XCTAssertEqual(Stier.sammen("/", "x"), "/x")
        XCTAssertEqual(Stier.sammen("/a", "x"), "/a/x")
        XCTAssertTrue(Stier.erUnder("/a/b", "/a"))
        XCTAssertTrue(Stier.erUnder("/a", "/a"))
        XCTAssertFalse(Stier.erUnder("/ab", "/a"))
        XCTAssertEqual(Stier.flyttet("/A/x/y", fra: "/A", til: "/B"), "/B/x/y")
        XCTAssertEqual(Stier.flyttet("/AB", fra: "/A", til: "/B"), "/AB")
    }

    func testAdresserNormaliseres() {
        XCTAssertEqual(normaliserAdresse("drive.eksempel.no/"), "https://drive.eksempel.no")
        XCTAssertEqual(normaliserAdresse("192.168.1.20:8484"), "http://192.168.1.20:8484")
        XCTAssertEqual(normaliserAdresse(" http://192.168.1.20:8484/ "), "http://192.168.1.20:8484")
    }

    func testIgnorer() {
        for n in [".DS_Store", "~$rapport.docx", ".~lock.a.odt#", "._bilde.jpg", "x.tmp", "notat.txt~", "#a#", "Thumbs.db"] {
            XCTAssertTrue(Ignorer.navn(n), n)
        }
        for n in ["rapport.docx", ".bashrc", "Bilde 1.heic", "#", "a#b"] {
            XCTAssertFalse(Ignorer.navn(n), n)
        }
    }

    func testProsentkoding() {
        XCTAssertEqual(prosentkod("/Mappe/a b+c&d.txt"), "%2FMappe%2Fa%20b%2Bc%26d.txt")
        XCTAssertEqual(prosentkod("ø"), "%C3%B8")
    }

    func testMal() {
        XCTAssertEqual(Mal.lag(forelder: "abc", navn: "x.txt"), .iMappe(id: "abc", navn: "x.txt"))
        XCTAssertEqual(Mal.lag(forelder: "sti:/Bolig", navn: "Hytta"), .sti("/Bolig/Hytta"))
        XCTAssertEqual(Mal.lag(forelder: rotId, navn: "x").felter.map(\.0), ["parent_id", "name"])
    }

    func testApiFeil() {
        XCTAssertEqual(ApiFeil.fra(status: 401, data: Data()), .uautorisert)
        XCTAssertEqual(ApiFeil.fra(status: 412, data: Data()), .konflikt)
        XCTAssertEqual(ApiFeil.fra(status: 409, data: Data(#"{"error":"Navnet er tatt"}"#.utf8)), .finnes("Navnet er tatt"))
        XCTAssertEqual(ApiFeil.fra(status: 500, data: Data("oi".utf8)), .status(500, "oi"))
        XCTAssertTrue(ApiFeil.status(503, "").forbigaende)
        XCTAssertFalse(ApiFeil.konflikt.forbigaende)
    }

    func testPkce() {
        // Eksempelet i RFC 7636, vedlegg B.
        XCTAssertEqual(Pkce.challenge(for: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        let ny = Pkce.ny()
        XCTAssertEqual(ny.challenge, Pkce.challenge(for: ny.verifier))
        XCTAssertGreaterThanOrEqual(ny.verifier.count, 43)

        let p = Pkce(verifier: "v", challenge: "c", state: "s1")
        let o = SkjoldOppsett(enabled: true, clientId: "drive", authorizationEndpoint: "https://id.eksempel.no/authorize", scope: "openid profile")
        XCTAssertEqual(p.adresse(o)?.absoluteString,
                       "https://id.eksempel.no/authorize?response_type=code&client_id=drive&redirect_uri=skjolddrive-desktop%3A%2F%2Fauth&scope=openid%20profile&state=s1&code_challenge=c&code_challenge_method=S256")
        XCTAssertEqual(p.lesTilbake(URL(string: "skjolddrive-desktop://auth?code=ab%2Fc&state=s1")!), .kode("ab/c"))
        if case .feil = p.lesTilbake(URL(string: "skjolddrive-desktop://auth?code=x&state=feil")!) {} else { XCTFail("feil state") }
        XCTAssertEqual(p.lesTilbake(URL(string: "skjolddrive-desktop://auth?error=access_denied&state=s1")!), .feil("access_denied"))
    }
}
