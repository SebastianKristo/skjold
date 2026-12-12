@testable import DriveKjerne
import XCTest

final class EndringsplanTests: XCTestCase {
    func fil(_ id: String, _ sti: String, etag: String = "e", forelder: String? = nil) -> Entry {
        Entry(id: id, path: sti, type: "file", size: 1, mtime: 1, etag: etag, parentId: forelder)
    }

    func mappe(_ id: String, _ sti: String, forelder: String? = nil) -> Entry {
        Entry(id: id, path: sti, type: "folder", mtime: 1, etag: "m", parentId: forelder)
    }

    func testHeleTreetFyllerKatalogen() {
        var k = Katalog()
        let plan = Endringsplan.lag([
            Endring(op: "upsert", path: "/A", entry: mappe("a", "/A")),
            Endring(op: "upsert", path: "/A/en.txt", entry: fil("1", "/A/en.txt", forelder: "a")),
            Endring(op: "upsert", path: "/to.txt", entry: fil("2", "/to.txt")),
        ], katalog: &k)
        XCTAssertEqual(plan.oppdatert.map(\.id), ["a", "1", "2"])
        XCTAssertEqual(plan.slettet, [])
        XCTAssertEqual(k.id(for: "/A/en.txt"), "1")
        XCTAssertEqual(k.sti(for: "a"), "/A")
        XCTAssertEqual(k.forelder(for: fil("1", "/A/en.txt", forelder: "a")), "a")
        XCTAssertEqual(k.forelder(for: fil("2", "/to.txt")), rotId)
    }

    func testFlyttetMappeTarMedInnholdet() {
        var k = Katalog()
        _ = Endringsplan.lag([
            Endring(op: "upsert", path: "/A", entry: mappe("a", "/A")),
            Endring(op: "upsert", path: "/A/x/y.txt", entry: fil("y", "/A/x/y.txt")),
        ], katalog: &k)
        let plan = Endringsplan.lag([
            Endring(op: "move", path: "/B", fromPath: "/A", fileId: "a", entry: mappe("a", "/B")),
        ], katalog: &k)
        XCTAssertEqual(plan.oppdatert.map(\.path), ["/B"])
        XCTAssertEqual(k.sti(for: "y"), "/B/x/y.txt")
        XCTAssertNil(k.id(for: "/A/x/y.txt"))
        XCTAssertEqual(k.id(for: "/B"), "a")
    }

    func testSlettingMedFileId() {
        var k = Katalog()
        _ = Endringsplan.lag([
            Endring(op: "upsert", path: "/A", entry: mappe("a", "/A")),
            Endring(op: "upsert", path: "/A/en.txt", entry: fil("1", "/A/en.txt")),
            Endring(op: "upsert", path: "/A/to.txt", entry: fil("2", "/A/to.txt")),
        ], katalog: &k)
        let plan = Endringsplan.lag([Endring(op: "delete", path: "/A", fileId: "a")], katalog: &k)
        XCTAssertEqual(plan.slettet, ["a", "1", "2"], "mappa og alt under den")
        XCTAssertEqual(k.antall, 0)
    }

    func testSlettingUtenFileIdBrukerStien() {
        var k = Katalog()
        k.sett(id: "9", sti: "/gammel.txt")
        let plan = Endringsplan.lag([Endring(op: "delete", path: "/gammel.txt")], katalog: &k)
        XCTAssertEqual(plan.slettet, ["9"])
        XCTAssertEqual(Endringsplan.lag([Endring(op: "delete", path: "/ukjent.txt")], katalog: &k).slettet, [])
    }

    func testUkjentIdMedFileIdSlettesLikevel() {
        var k = Katalog()
        k.sett(id: "ny", sti: "/x.txt")
        // Den gamle filen på /x.txt (id «gammel») er slettet, og en ny har tatt stien: bare den gamle er borte.
        let plan = Endringsplan.lag([Endring(op: "delete", path: "/x.txt", fileId: "gammel")], katalog: &k)
        XCTAssertEqual(plan.slettet, ["gammel"])
        XCTAssertEqual(k.id(for: "/x.txt"), "ny")
    }

    func testSlettetOgLagetIgjenISammeRunde() {
        var k = Katalog()
        k.sett(id: "1", sti: "/a.txt")
        let plan = Endringsplan.lag([
            Endring(op: "upsert", path: "/a.txt", fileId: "1", entry: fil("1", "/a.txt", etag: "v2")),
            Endring(op: "delete", path: "/a.txt", fileId: "1"),
            Endring(op: "upsert", path: "/a.txt", fileId: "3", entry: fil("3", "/a.txt", etag: "v3")),
        ], katalog: &k)
        XCTAssertEqual(plan.oppdatert.map(\.id), ["3"])
        XCTAssertEqual(plan.slettet, ["1"])
        XCTAssertEqual(k.id(for: "/a.txt"), "3")
    }

    func testSisteVersjonVinner() {
        var k = Katalog()
        let plan = Endringsplan.lag([
            Endring(op: "upsert", path: "/a.txt", entry: fil("1", "/a.txt", etag: "v1")),
            Endring(op: "upsert", path: "/a.txt", entry: fil("1", "/a.txt", etag: "v2")),
            Endring(op: "upsert", path: "/borte.txt", entry: nil),
        ], katalog: &k)
        XCTAssertEqual(plan.oppdatert.map(\.etag), ["v2"])
    }

    func testRotenRapporteresAldri() {
        var k = Katalog()
        let plan = Endringsplan.lag([Endring(op: "upsert", path: "/", entry: mappe(rotId, "/"))], katalog: &k)
        XCTAssertEqual(plan.oppdatert, [])
    }

    func testBoligMappeFarForelderFraStien() {
        var k = Katalog()
        // /Bolig er ikke vår egen mappe: Hytta har eierens parent_id, som Finder ikke kjenner.
        let hytta = Entry(id: "h", path: "/Bolig/Hytta", type: "folder", parentId: "eierens", eier: "Ola")
        XCTAssertEqual(k.forelder(for: hytta), "sti:/Bolig")
        k.sett(id: "bolig", sti: "/Bolig")
        XCTAssertEqual(k.forelder(for: hytta), "bolig")
        let fil = Entry(id: "f", path: "/Bolig/Hytta/liste.txt", parentId: "h", eier: "Ola")
        k.husk(hytta)
        XCTAssertEqual(k.forelder(for: fil), "h")
        XCTAssertEqual(Stiid.sti("sti:/Bolig"), "/Bolig")
        XCTAssertNil(Stiid.sti("abc"))
    }

    func testKatalogGlemmerGammelSti() {
        var k = Katalog()
        k.sett(id: "1", sti: "/a.txt")
        k.sett(id: "1", sti: "/b.txt")
        XCTAssertNil(k.id(for: "/a.txt"))
        XCTAssertEqual(k.id(for: "/b.txt"), "1")
        k.sett(id: "2", sti: "/b.txt")
        XCTAssertNil(k.sti(for: "1"))
        XCTAssertEqual(k.antall, 1)
    }

    func testSynktilstandLagresOgLesesIgjen() throws {
        let fil = FileManager.default.temporaryDirectory.appendingPathComponent("synk-\(UUID().uuidString).json")
        defer { try? FileManager.default.removeItem(at: fil) }
        let t = Synktilstand(fil: fil)
        XCTAssertNil(t.cursor)
        t.endre { (k: inout Katalog, c: inout Int64?) -> Void in
            k.sett(id: "1", sti: "/a.txt")
            c = 17
        }
        t.lagreNa()
        let igjen = Synktilstand(fil: fil)
        XCTAssertEqual(igjen.cursor, 17)
        XCTAssertEqual(igjen.katalog.id(for: "/a.txt"), "1")
        igjen.nullstill(server: "https://drive.eksempel.no")
        XCTAssertNil(Synktilstand(fil: fil).cursor)
        XCTAssertEqual(Synktilstand(fil: fil).server, "https://drive.eksempel.no")
    }
}
