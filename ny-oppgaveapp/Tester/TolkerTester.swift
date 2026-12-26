import Foundation
import Testing
@testable import Snart

/// Filer som følger med testene.
enum Testfil {
    private final class Merke {}
    static func les(_ navn: String) throws -> Data {
        if let u = Bundle(for: Merke.self).url(forResource: navn, withExtension: nil) { return try Data(contentsOf: u) }
        return try Data(contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent(navn))
    }
}

/// Fasiten som er felles for nett, Android og iPhone.
private struct Vektor: Decodable {
    struct Sted: Decodable { var id: String; var navn: String; var mappe: String?; var innboks: Bool? }
    struct Bort: Decodable { var tekst: String; var nr: Int? }
    struct Ventet: Decodable {
        var tittel: String
        var dag: String?, minutt: Int?, gjentakelse: String?, liste: String?
        var prioritet: Int, etiketter: [String]
        var merket: [String]?, valg: [String]?
    }
    var gruppe: String, tekst: String, idag: String, minutt: Int
    var avvist: [Bort]?, mapper: [Sted]?, lister: [Sted]?, valgtListe: String?
    var ventet: Ventet
}

private func dag(_ s: String) throws -> Dag { try #require(Dag(iso: s)) }

@Suite("Felles vektorer for tolkeren")
struct TolkerTester {
    @Test("Alle vektorene gir samme svar som tolk.js") func vektorer() throws {
        let alle = try JSONDecoder().decode([Vektor].self, from: Testfil.les("vektorer.json"))
        #expect(alle.count >= 149)
        for v in alle {
            let steder = Steder(
                mapper: (v.mapper ?? []).map { .init(id: $0.id, navn: $0.navn) },
                lister: (v.lister ?? []).map { .init(id: $0.id, navn: $0.navn, mappe: $0.mappe, innboks: $0.innboks ?? false) },
                valgt: v.valgtListe
            )
            let r = NorskTekst.tolk(v.tekst, idag: try dag(v.idag), naa: v.minutt,
                                    avvist: (v.avvist ?? []).map { Avvist(tekst: $0.tekst, nr: $0.nr ?? 0) }, steder: steder)
            let hva = Comment(rawValue: "\(v.gruppe): \(v.tekst)")
            #expect(r.tittel == v.ventet.tittel, hva)
            #expect(r.dag?.iso == v.ventet.dag, hva)
            #expect(r.minutt == v.ventet.minutt, hva)
            #expect(r.gjentakelse?.kode == v.ventet.gjentakelse, hva)
            #expect(r.prioritet == v.ventet.prioritet, hva)
            #expect(r.etiketter == v.ventet.etiketter, hva)
            #expect(r.liste == v.ventet.liste, hva)
            #expect(r.valg.map(\.dag.iso) == v.ventet.valg ?? [], hva)
            if let merket = v.ventet.merket {
                let ns = v.tekst as NSString
                #expect(r.spenn.map { ns.substring(with: NSRange(location: $0.fra, length: $0.til - $0.fra)) } == merket, hva)
            }
        }
    }

    @Test("Spenn teller UTF-16, også etter emoji") func emoji() {
        let t = "Gave 👨‍👩‍👧 til Åse i morgen kl. 18"
        let r = NorskTekst.tolk(t, idag: Dag(2027, 1, 14), naa: 600)
        #expect(r.spenn.map { (t as NSString).substring(with: NSRange(location: $0.fra, length: $0.til - $0.fra)) } == ["i morgen", "kl. 18"])
        #expect(r.tittel == "Gave 👨‍👩‍👧 til Åse")
    }

    @Test("Minuttet avgjør om klokkeslettet er i dag eller i morgen") func minuttskifte() {
        let foer = NorskTekst.tolk("ring kl. 13", idag: Dag(2027, 1, 14), naa: 779)
        let etter = NorskTekst.tolk("ring kl. 13", idag: Dag(2027, 1, 14), naa: 780)
        #expect(foer.dag == Dag(2027, 1, 14))
        #expect(etter.dag == Dag(2027, 1, 15))
    }

    @Test("Tolkeren er rask nok for hvert tastetrykk") func fart() {
        let t = String(repeating: "male garasjen på hytta og ", count: 8) + "til helgen kl. 12"
        let start = Date.now
        for _ in 0..<50 { _ = NorskTekst.tolk(t, idag: Dag(2027, 1, 6), naa: 600) }
        #expect(Date.now.timeIntervalSince(start) < 5)
    }
}
