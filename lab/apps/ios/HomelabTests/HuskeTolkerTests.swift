import XCTest

/// Skjold Huske: «Skriv som du snakker» uten nett (Huske/Sources/HuskeTolker.swift) mot fasiten shared/testvektorer/huske-tolker.json.
/// Appen kjører serverens tolker i JavaScriptCore (apps/ios/Huske/Resources/huske-tolker.js), så alle vektorene skal stemme
/// (strengt, ingen kjente avvik). test/huske-tolker-bundle.test.js kjører den samme pakken mot fasiten i Node.
final class HuskeTolkerTests: XCTestCase {
    override class func setUp() {
        super.setUp()
        TestClock.useOslo()
    }

    func testFasiten() throws {
        let kilde = try String(contentsOf: Repo.url("apps/ios/Huske/Resources/huske-tolker.js"), encoding: .utf8)
        let tolker = HuskeTolker(kilde: kilde)
        let d: Data = try Repo.data("shared/testvektorer/huske-tolker.json")
        let fasit = (try JSONSerialization.jsonObject(with: d) as? [String: Any]) ?? [:]
        let oppsett = (fasit["oppsett"] as? [String: Any]) ?? [:]
        var o = HuskeTolkerOppsett()
        o.lister = ((oppsett["lister"] as? [[String: Any]]) ?? []).map { (id: ($0["id"] as? String) ?? "", name: ($0["name"] as? String) ?? "") }
        o.personer = ((oppsett["personer"] as? [[String: Any]]) ?? []).map { (id: ($0["id"] as? String) ?? "", name: ($0["name"] as? String) ?? "", username: nil) }
        let stederData = try JSONSerialization.data(withJSONObject: oppsett["steder"] ?? [])
        o.steder = try JSONDecoder().decode([HuskeSted].self, from: stederData)
        o.standardListe = oppsett["standardListe"] as? String
        o.standardVarsel = (oppsett["standardVarsel"] as? String) ?? "1h"

        let vektorer = (fasit["vektorer"] as? [[String: Any]]) ?? []
        XCTAssertGreaterThan(vektorer.count, 30)
        for v in vektorer {
            let id = (v["id"] as? String) ?? "?"
            guard let tekst = v["tekst"] as? String, let naaS = v["naa"] as? String, let naa = TestClock.date(naaS) else {
                XCTFail(id + ": mangler tekst/naa")
                continue
            }
            var ov = o
            ov.aktivListe = v["aktivListe"] as? String
            guard let svar = tolker.tolkJSON(tekst, oppsett: ov, naa: naa),
                  let r = (try? JSONSerialization.jsonObject(with: svar)) as? [String: Any] else {
                XCTFail(id + ": tolkeren svarte ikke")
                continue
            }
            XCTAssertNotNil(try? JSONDecoder().decode(HuskeTolking.self, from: svar), id + ": svaret dekodes ikke")
            let forventet = (v["forventet"] as? [String: Any]) ?? [:]
            for (felt, vil) in forventet {
                let fikk: Any?
                switch felt {
                case "list": fikk = (r["list"] as? [String: Any])?["id"]
                case "assignee": fikk = (r["assignee"] as? [String: Any])?["id"]
                case "geoPa": fikk = (r["geo"] as? [String: Any])?["on"]
                case "items": fikk = ((r["items"] as? [[String: Any]]) ?? []).map { ($0["title"] as? String) ?? "" }
                case "edit": fikk = (r["edit"] as? [String: Any])?["patch"]
                default: fikk = r[felt]
                }
                XCTAssertTrue(HuskeTolkerTests.likt(fikk, vil), id + " «" + tekst + "» " + felt + ": fikk " + String(describing: fikk) + ", ventet " + String(describing: vil))
            }
        }
    }

    /// Sammenligner JSON-verdier (NSNull og manglende er det samme).
    static func likt(_ a: Any?, _ b: Any?) -> Bool {
        let a2: Any? = (a is NSNull) ? nil : a
        let b2: Any? = (b is NSNull) ? nil : b
        if a2 == nil && b2 == nil { return true }
        guard let x = a2, let y = b2 else { return false }
        return (x as AnyObject).isEqual(y)
    }
}
