import XCTest

/// shared/testvektorer/dato-widget.json mot KalDato (SharedKal/Core/KalDatoCore.swift), regelen Dato-widgeten bruker.
/// Widgeten regner selv (må virke uten nett), så her er testen streng: alle vektorene skal stemme.
final class DatoWidgetVectorTests: XCTestCase {
    private static func utc(_ s: String) -> Date? {
        let f: ISO8601DateFormatter = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }

    func testKalDatoMotVektorene() throws {
        let list: [[String: Any]] = try Repo.vectors("dato-widget")
        XCTAssertGreaterThan(list.count, 15)
        for v in list {
            let id: String = (v["id"] as? String) ?? "?"
            guard let s = v["utc"] as? String, let d = DatoWidgetVectorTests.utc(s) else {
                XCTFail(id + ": mangler utc")
                continue
            }
            XCTAssertEqual(KalDato.key(d), v["dag"] as? String, id + " dag")
            XCTAssertEqual(KalDato.weekday(d), v["ukedag"] as? String, id + " ukedag")
            XCTAssertEqual(KalDato.month(d), v["maaned"] as? String, id + " maaned")
            XCTAssertEqual(KalDato.band(d), v["band"] as? String, id + " band")
            XCTAssertEqual(KalDato.circular(d), v["sirkel"] as? String, id + " sirkel")
            XCTAssertEqual(KalDato.inline(d), v["inline"] as? String, id + " inline")
            XCTAssertEqual(KalDato.long(d), v["lang"] as? String, id + " lang")
            let next: Date? = DatoWidgetVectorTests.utc((v["nesteMidnatt"] as? String) ?? "")
            XCTAssertEqual(KalDato.nextMidnight(after: d), next, id + " nesteMidnatt")
        }
    }

    func testMidnatteneErStigendeOgSkifterDato() {
        guard let start = DatoWidgetVectorTests.utc("2026-03-27T12:00:00Z") else {
            XCTFail("start")
            return
        }
        let m: [Date] = KalDato.midnights(after: start, count: 7)
        XCTAssertEqual(m.count, 7)
        var prev: String = KalDato.key(start)
        for d in m {
            let k: String = KalDato.key(d)
            XCTAssertNotEqual(k, prev)
            XCTAssertEqual(KalDato.key(d.addingTimeInterval(-1)), prev)
            prev = k
        }
    }
}
