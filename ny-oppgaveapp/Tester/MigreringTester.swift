import Foundation
import SwiftData
import Testing
@testable import Snart

/// Oppgradering fra versjon 6.0.0. Lagrene ligger på disk, som på telefonen.
@MainActor
struct MigreringTester {
    private func mappe() throws -> URL {
        let m = FileManager.default.temporaryDirectory.appending(path: "migrering-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: m, withIntermediateDirectories: true)
        return m
    }

    @Test("Et lager med det gamle skjemaet beholder alt, også store bilder")
    func fraV1() throws {
        let fil = try mappe().appending(path: "Snart.store")
        let stort = Data((0..<3_000_000).map { UInt8(truncatingIfNeeded: $0 &* 131 &+ $0 >> 9) }), lite = Data(repeating: 9, count: 900)
        let id = UUID()
        try autoreleasepool {
            let skjema = Schema(versionedSchema: SkjemaV1.self)
            let gammelt = try ModelContainer(for: skjema, configurations: ModelConfiguration(schema: skjema, url: fil, cloudKitDatabase: .none))
            let k = gammelt.mainContext
            let innboks = SkjemaV1.Liste(), hjem = SkjemaV1.Liste(), uka = SkjemaV1.Seksjon(), o = SkjemaV1.Oppgave()
            for m in [innboks, hjem] { k.insert(m) }
            k.insert(uka); k.insert(o)
            (innboks.navn, innboks.erInnboks) = ("Innboks", true)
            (hjem.navn, hjem.ikon, hjem.kolonner) = ("Hjem", "house", true)
            uka.navn = "Uka"
            uka.liste = hjem
            (o.id, o.tittel, o.notat, o.lenke) = (id, "Vaske bilen", "Husk voks", "https://eksempel.no")
            (o.dagTall, o.minutt, o.ankerDag, o.varselFoer, o.gjentakelseRaa) = (Dag(2027, 1, 31).tall, 1080, 31, 30, Gjentakelse.maanedlig.rawValue)
            (o.prioritet, o.flagget, o.antallUtsatt) = (2, true, 4)
            (o.liste, o.seksjon) = (hjem, uka)
            for (i, d) in [stort, lite].enumerated() {
                let b = SkjemaV1.Bilde()
                (b.data, b.rekkefoelge) = (d, Double(i))
                k.insert(b)
                b.oppgave = o
            }
            let del = SkjemaV1.Deloppgave(), e = SkjemaV1.Etikett(), s = SkjemaV1.Smartliste()
            k.insert(del); k.insert(e); k.insert(s)
            (del.tittel, del.fullfoert) = ("Såpe", true)
            del.oppgave = o
            e.navn = "bilen"
            o.etiketter = [e]
            s.navn = "Bilen"
            s.reglerData = try JSONEncoder().encode(SmartRegler(etikett: "bilen"))
            try k.save()
            withExtendedLifetime(gammelt) {}
            print("MIGRERING gammelt skjema skrevet")
        }
        // To åpninger på rad: migrering, og vanlig omstart etterpå.
        for _ in 0..<2 {
            try autoreleasepool {
                // Konteksten holder ikke på lageret, så testen må gjøre det, slik appen gjør.
                let lager = try Lager.lag(filURL: fil), k = lager.mainContext
                defer { withExtendedLifetime(lager) {} }
                print("MIGRERING gammelt skjema åpnet")
                let o = try #require(try k.fetch(FetchDescriptor<Oppgave>()).first)
                #expect(o.id == id && o.tittel == "Vaske bilen" && o.notat == "Husk voks" && o.lenke == "https://eksempel.no")
                #expect(o.dag == Dag(2027, 1, 31) && o.minutt == 1080 && o.ankerDag == 31 && o.varselFoer == 30 && o.gjentakelse == .maanedlig)
                #expect(o.prioritet == 2 && o.flagget && o.antallUtsatt == 4)
                #expect(o.liste?.navn == "Hjem" && o.liste?.kolonner == true && o.liste?.mappe == nil && o.seksjon?.navn == "Uka")
                #expect(o.sorterteBilder.map(\.data) == [stort, lite] && o.sorterteBilder.allSatisfy { !$0.mangler })
                #expect(o.deloppgaver?.first?.tittel == "Såpe" && o.deloppgaver?.first?.fullfoert == true && o.etikettNavn == ["bilen"])
                #expect(try k.fetch(FetchDescriptor<Smartliste>()).first?.regler.etikett == "bilen")
                #expect(try k.fetchCount(FetchDescriptor<Liste>()) == 2 && k.fetchCount(FetchDescriptor<Mappe>()) == 0)
                // Det nye virker i det gamle lageret.
                if let hjem = o.liste {
                    let m = Mappe(navn: "Huset")
                    k.insert(m)
                    hjem.mappe = m
                    #expect(hjem.fulltNavn == "Huset › Hjem")
                    k.rollback()
                }
            }
        }
    }

    /// Lageret er skrevet av koden fra versjon 6.0.0 i simulatoren (commit 5a89042c), med SQLite-loggen og den eksterne bildefilen.
    @Test("Et ekte lager fra versjon 6.0.0 åpnes med alt innhold")
    func ekteLager() throws {
        final class Her {}
        let json = try #require(Bundle(for: Her.self).url(forResource: "lager-6.0.0", withExtension: "json"))
        let m = try mappe()
        for (navn, b) in try JSONDecoder().decode([String: Data].self, from: Data(contentsOf: json)) {
            let fil = m.appending(path: navn)
            try FileManager.default.createDirectory(at: fil.deletingLastPathComponent(), withIntermediateDirectories: true)
            try b.write(to: fil)
        }
        var s: UInt64 = 42
        func stoy(_ n: Int) -> Data {
            Data((0..<n).map { _ in
                s = s &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
                return UInt8(truncatingIfNeeded: s >> 33)
            })
        }
        let store = stoy(400_000), liten = stoy(2_000)
        for _ in 0..<2 {
            try autoreleasepool {
                let lager = try Lager.lag(filURL: m.appending(path: "Snart.store")), k = lager.mainContext
                defer { withExtendedLifetime(lager) {} }
                print("MIGRERING ekte 6.0.0-lager åpnet")
                let alle = try k.fetch(FetchDescriptor<Oppgave>())
                #expect(Set(alle.map(\.tittel)) == ["Vaske bilen", "Ferdig", "I innboksen"])
                let o = try #require(alle.first { $0.tittel == "Vaske bilen" })
                #expect(o.notat == "Husk voks" && o.lenke == "https://eksempel.no" && o.dag == Dag(2027, 1, 14) && o.minutt == 1080)
                #expect(o.gjentakelse == .ukentlig && o.varselFoer == 30 && o.prioritet == 2 && o.flagget && o.liste?.navn == "Hjem" && o.seksjon?.navn == "Uka")
                #expect(o.etikettNavn == ["bilen", "ute"] && o.sorterteDeloppgaver.map(\.tittel) == ["Såpe", "Svamp"] && o.sorterteDeloppgaver.map(\.fullfoert) == [true, false])
                #expect(o.sorterteBilder.map(\.data) == [store, liten])
                #expect(alle.first { $0.tittel == "Ferdig" }?.fullfoert == Date(timeIntervalSince1970: 1_800_000_000))
                #expect(alle.first { $0.tittel == "I innboksen" }?.liste?.erInnboks == true)
                #expect(try k.fetch(FetchDescriptor<Smartliste>()).first?.regler.etikett == "bilen")
            }
        }
    }

    @Test("Et ødelagt lager blir ikke skrevet over")
    func odelagt() throws {
        let fil = try mappe().appending(path: "Snart.store")
        let innhold = Data("dette er ikke en database".utf8)
        try innhold.write(to: fil)
        #expect(throws: (any Error).self) { _ = try Lager.lag(filURL: fil) }
        #expect(try Data(contentsOf: fil) == innhold)
    }
}
