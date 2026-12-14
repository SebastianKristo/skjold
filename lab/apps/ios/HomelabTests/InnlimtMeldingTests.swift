import XCTest

/* ---------------- Innlimte meldinger i Kalender (shared/testvektorer/innlimte-meldinger.json) ---------------- */
// Den lokale regelen (KalMeldingCore.swift) mot den samme fasiten som serveren (test/kalender-innlimt-melding.test.js).
// Datoen sjekkes ikke her: appen bruker sin egen dato-tolker (KalQuick) og datoer.json.

final class InnlimtMeldingTests: XCTestCase {
    func testVektorene() throws {
        let vektorer: [[String: Any]] = try Repo.vectors("innlimte-meldinger")
        XCTAssertGreaterThanOrEqual(vektorer.count, 5)
        for v in vektorer {
            let id: String = (v["id"] as? String) ?? "?"
            let tekst: String = (v["tekst"] as? String) ?? ""
            let f: [String: Any] = (v["forventet"] as? [String: Any]) ?? [:]
            let melding: Bool = (f["melding"] as? Bool) ?? false
            XCTAssertEqual(KalMeldingCore.erMelding(tekst), melding, id + ": melding")
            if !melding { continue }
            let m: KalMelding = KalMeldingCore.tolk(tekst)
            XCTAssertEqual(m.title, f["title"] as? String, id + ": tittel")
            XCTAssertEqual(m.address, f["address"] as? String, id + ": adresse")
            XCTAssertEqual(m.start.map { KalMeldingCore.hm($0) }, f["start"] as? String, id + ": klokkeslett")
            XCTAssertEqual(m.phone, f["phone"] as? String, id + ": telefon")
            for s in (f["noteHas"] as? [String]) ?? [] { XCTAssertTrue(m.note.contains(s), id + ": notatet har «" + s + "»") }
            XCTAssertTrue(m.note.contains(tekst), id + ": hele meldingen i notatet")
        }
    }
}
