import Foundation
import SwiftData
import Testing
@testable import Snart

private let idag = Dag(2027, 1, 14)
private let naa = 850

private func oslo() -> Calendar {
    var k = Calendar(identifier: .gregorian)
    k.timeZone = TimeZone(identifier: "Europe/Oslo")!
    return k
}

private func dato(_ d: Dag, _ t: Int, _ m: Int) -> Date {
    oslo().date(from: DateComponents(year: d.aar, month: d.maaned, day: d.dag, hour: t, minute: m))!
}

struct NorskTekstTester {
    struct Tilfelle: Sendable, CustomTestStringConvertible {
        var tekst: String, tittel: String
        var dag: Dag?, minutt: Int?, rep: Gjentakelse?, prioritet = 0, etiketter: [String] = []
        var testDescription: String { tekst }
    }

    @Test(arguments: [
        Tilfelle(tekst: "ring mamma i morgen kl. 18", tittel: "Ring mamma", dag: Dag(2027, 1, 15), minutt: 1080),
        Tilfelle(tekst: "levere pant på lørdag", tittel: "Levere pant", dag: Dag(2027, 1, 16)),
        Tilfelle(tekst: "møte 3. mars kl. 9.30", tittel: "Møte", dag: Dag(2027, 3, 3), minutt: 570),
        Tilfelle(tekst: "løpe i kveld", tittel: "Løpe", dag: idag, minutt: 1140),
        Tilfelle(tekst: "handle om 2 timer", tittel: "Handle", dag: idag, minutt: 970),
        Tilfelle(tekst: "hente pakke kl. 13", tittel: "Hente pakke", dag: Dag(2027, 1, 15), minutt: 780),
        Tilfelle(tekst: "ta ut søpla hver torsdag kl. 21", tittel: "Ta ut søpla", dag: idag, minutt: 1260, rep: .ukentlig),
        Tilfelle(tekst: "ta ut søpla hver torsdag kl. 8", tittel: "Ta ut søpla", dag: Dag(2027, 1, 21), minutt: 480, rep: .ukentlig),
        Tilfelle(tekst: "vaske bilen annenhver uke", tittel: "Vaske bilen", dag: idag, rep: .annenhverUke),
        Tilfelle(tekst: "feire 29. februar", tittel: "Feire", dag: Dag(2028, 2, 29)),
        Tilfelle(tekst: "nyttår 1. januar", tittel: "Nyttår", dag: Dag(2028, 1, 1)),
        Tilfelle(tekst: "betale regning #økonomi viktig", tittel: "Betale regning", prioritet: 3, etiketter: ["økonomi"]),
        Tilfelle(tekst: "kjøpe 3 pærer", tittel: "Kjøpe 3 pærer"),
        Tilfelle(tekst: "kl. 25 test", tittel: "Kl. 25 test"),
        Tilfelle(tekst: "31. april tull", tittel: "31. april tull"),
        Tilfelle(tekst: "RING LEGEN I MORGEN", tittel: "RING LEGEN", dag: Dag(2027, 1, 15)),
        Tilfelle(tekst: "møte på torsdag", tittel: "Møte", dag: Dag(2027, 1, 21)),
        Tilfelle(tekst: "søndagsmiddag", tittel: "Søndagsmiddag"),
        Tilfelle(tekst: "kjøpe gave 🎁 i overmorgen", tittel: "Kjøpe gave 🎁", dag: Dag(2027, 1, 16)),
        Tilfelle(tekst: "handle   #mat  #hytta  om to uker", tittel: "Handle", dag: Dag(2027, 1, 28), etiketter: ["mat", "hytta"]),
        Tilfelle(tekst: "", tittel: ""),
        Tilfelle(tekst: "i morgen", tittel: "", dag: Dag(2027, 1, 15)),
    ])
    func tolker(_ t: Tilfelle) {
        let r = NorskTekst.tolk(t.tekst, idag: idag, naa: naa)
        #expect(r.tittel == t.tittel)
        #expect(r.dag == t.dag)
        #expect(r.minutt == t.minutt)
        #expect(r.gjentakelse == t.rep)
        #expect(r.prioritet == t.prioritet)
        #expect(r.etiketter == t.etiketter)
    }

    @Test func `felter endret for hånd overstyres ikke av teksten`() {
        var u = Utkast(), forrige = Tolket()
        func skriv(_ s: String) {
            let ny = NorskTekst.tolk(s, idag: idag, naa: naa)
            u.fyll(fra: ny, forrige: forrige, start: Utkast(), vanligVarsel: 0)
            forrige = ny
        }
        skriv("ring mamma i morgen kl. 18")
        #expect(u.dag == Dag(2027, 1, 15))
        #expect(u.varselFoer == 0)
        u.dag = Dag(2027, 2, 1)
        skriv("ring mamma i dag kl. 19")
        #expect(u.dag == Dag(2027, 2, 1))
        #expect(u.minutt == 1140)
        skriv("ring mamma")
        #expect(u.minutt == nil)
        #expect(u.varselFoer == nil)
    }
}

struct DagTester {
    @Test func `regner over måneder, år og skuddår`() {
        #expect(Dag(2027, 12, 31).pluss(1) == Dag(2028, 1, 1))
        #expect(Dag(2028, 2, 28).pluss(1) == Dag(2028, 2, 29))
        #expect(Dag(2027, 3, 1).pluss(-1) == Dag(2027, 2, 28))
        #expect(Dag(2027, 3, 27).dagerTil(Dag(2027, 3, 29)) == 2)
        #expect(idag.ukedag == 3)
    }

    @Test func `klokkeslett som ikke finnes ved sommertid flyttes til neste gyldige`() {
        let t = Dag(2027, 3, 28).tidspunkt(minutt: 150, kalender: oslo())
        #expect(t == dato(Dag(2027, 3, 28), 3, 0))
    }

    @Test func `klokkeslett som kommer to ganger bruker det første`() throws {
        let t = try #require(Dag(2027, 10, 31).tidspunkt(minutt: 150, kalender: oslo()))
        #expect(oslo().timeZone.isDaylightSavingTime(for: t))
        #expect(Klokke.minutt(t, kalender: oslo()) == 150)
    }

    @Test(arguments: [Dag(2027, 3, 27), Dag(2027, 3, 28), Dag(2027, 10, 30), Dag(2027, 10, 31)])
    func `kl 18 er kl 18 rundt sommertid`(_ d: Dag) throws {
        let t = try #require(d.tidspunkt(minutt: 1080, kalender: oslo()))
        #expect(Klokke.minutt(t, kalender: oslo()) == 1080)
        #expect(Dag(t, kalender: oslo()) == d)
    }
}

struct GjentakelseTester {
    @Test func `den 31 glir ikke`() {
        var d = Dag(2027, 1, 31), rekke: [Dag] = []
        for _ in 0..<4 { d = Gjentakelse.maanedlig.neste(etter: d, anker: 31); rekke.append(d) }
        #expect(rekke == [Dag(2027, 2, 28), Dag(2027, 3, 31), Dag(2027, 4, 30), Dag(2027, 5, 31)])
    }

    @Test func `29 februar kommer tilbake i skuddår`() {
        var d = Dag(2028, 2, 29), rekke: [Dag] = []
        for _ in 0..<4 { d = Gjentakelse.aarlig.neste(etter: d, anker: 29); rekke.append(d) }
        #expect(rekke == [Dag(2029, 2, 28), Dag(2030, 2, 28), Dag(2031, 2, 28), Dag(2032, 2, 29)])
    }

    @Test func `hverdager hopper over helgen`() {
        #expect(Gjentakelse.hverdager.neste(etter: Dag(2027, 1, 15), anker: 15) == Dag(2027, 1, 18))
    }

    @Test func `forfalt ukesoppgave beholder ukedagen`() {
        let n = Gjentakelse.ukentlig.nesteFrist(fra: Dag(2026, 12, 31), anker: 31, idag: Dag(2027, 1, 15))
        #expect(n == Dag(2027, 1, 21))
    }

    @Test func `tidlig fullføring gir neste gang etter fristen`() {
        let n = Gjentakelse.ukentlig.nesteFrist(fra: Dag(2027, 1, 16), anker: 16, idag: idag)
        #expect(n == Dag(2027, 1, 23))
    }
}

@MainActor
struct LagerTester {
    let lager: ModelContainer
    var k: ModelContext { lager.mainContext }

    init() throws { lager = try Lager.lag(iMinnet: true) }

    private func ny(_ tittel: String, _ endre: (inout Utkast) -> Void = { _ in }) -> Oppgave {
        var u = Utkast()
        u.tittel = tittel
        endre(&u)
        let o = Oppgave(tittel: tittel)
        k.insert(o)
        u.bruk(paa: o, i: k)
        return o
    }

    @Test func `ny oppgave havner i innboksen`() {
        #expect(ny("Melk").liste?.erInnboks == true)
    }

    @Test func `fullføring av gjentatt oppgave lager neste med åpne deloppgaver`() throws {
        let o = ny("Bad") {
            $0.dag = Dag(2027, 1, 14)
            $0.gjentakelse = .ukentlig
            $0.etiketter = ["hjem"]
            $0.deler = [.init(tittel: "Dusj", fullfoert: true)]
        }
        let n = try #require(o.fullfoer(naa: dato(idag, 12, 0), i: k))
        #expect(n.dag == Dag(2027, 1, 21))
        #expect(n.deloppgaver?.first?.fullfoert == false)
        #expect(n.etikettNavn == ["hjem"])
        #expect(o.erFullfoert && !n.erFullfoert)
        #expect(o.fullfoer(i: k) == nil)
    }

    @Test func `utkast og oppgave er like etter lagring`() {
        var u = Utkast()
        u.tittel = "Handle"
        u.etiketter = ["mat"]
        u.deler = [.init(tittel: "Melk"), .init(tittel: "Brød")]
        u.bilder = [.init(data: Data([1, 2, 3]))]
        let o = Oppgave(tittel: "")
        k.insert(o)
        u.bruk(paa: o, i: k)
        u.listeId = o.liste?.id
        #expect(Utkast(o) == u)
        u.deler.removeFirst()
        u.bruk(paa: o, i: k)
        try? k.save()
        #expect(o.sorterteDeloppgaver.map(\.tittel) == ["Brød"])
    }

    @Test func `tom tittel beholder den gamle`() {
        let o = ny("Melk")
        var u = Utkast(o)
        u.tittel = "  "
        u.bruk(paa: o, i: k)
        #expect(o.tittel == "Melk")
    }

    @Test func `søk finner tittel, etikett, liste og deloppgave`() {
        let a = ny("Hente pakke") { $0.etiketter = ["byen"]; $0.deler = [.init(tittel: "Legitimasjon")] }
        let b = ny("Vaske")
        let alle = [a, b]
        #expect(alle.soek("PAKKE", filter: nil, idag: idag) == [a])
        #expect(alle.soek("#byen", filter: nil, idag: idag) == [a])
        #expect(alle.soek("legit", filter: nil, idag: idag) == [a])
        #expect(alle.soek("innboks", filter: nil, idag: idag).count == 2)
        #expect(alle.soek("", filter: nil, idag: idag).isEmpty)
        #expect(alle.soek("", filter: .utenDato, idag: idag).count == 2)
    }

    @Test func `smartliste følger alle reglene`() {
        let a = ny("A") { $0.etiketter = ["byen"]; $0.prioritet = 3; $0.dag = idag.pluss(6) }
        let b = ny("B") { $0.etiketter = ["byen"]; $0.prioritet = 3; $0.dag = idag.pluss(7) }
        let r = SmartRegler(etikett: "byen", minstePrioritet: 2, nesteSjuDager: true)
        #expect(r.passer(a, idag: idag))
        #expect(!r.passer(b, idag: idag))
        let s = Smartliste(navn: "Byen", regler: r)
        #expect(s.regler == r)
    }

    @Test func `varsler tar de 60 nærmeste og hopper over passerte`() {
        let alle = (0..<100).map { i in ny("O\(i)") { $0.dag = idag.pluss(i); $0.minutt = 600; $0.varselFoer = 30 } }
        let v = Varselplan.lag(alle, naa: dato(idag, 14, 10), heldag: 540, kalender: oslo())
        #expect(v.count == 60)
        #expect(v.first?.tittel == "O1")
        #expect(v.first?.tidspunkt == dato(idag.pluss(1), 9, 30))
        #expect(v.first?.tekst == "I dag kl. 10.00, Innboks")
    }

    @Test func `oppgave uten klokkeslett varsles på valgt tid`() {
        let o = ny("Passet") { $0.dag = idag.pluss(3); $0.varselFoer = 1440 }
        let v = Varselplan.lag([o], naa: dato(idag, 14, 10), heldag: 480, kalender: oslo())
        #expect(v.first?.tidspunkt == dato(idag.pluss(2), 8, 0))
        #expect(v.first?.tekst.hasPrefix("I morgen") == true)
    }

    @Test func `slettede oppgaver ryddes, og innboksen lages bare én gang`() throws {
        let o = ny("Bort")
        o.slettet = .now
        _ = ny("Bli")
        try k.save()
        Lager.rydd(k)
        #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 1)
        #expect(Lager.innboks(i: k) === Lager.innboks(i: k))
        #expect(try k.fetchCount(FetchDescriptor<Liste>()) == 1)
    }

    @Test func `flytting til annen liste fjerner seksjonen`() {
        let hjem = Liste(navn: "Hjem", ikon: "house"), jobb = Liste(navn: "Jobb", ikon: "briefcase")
        k.insert(hjem); k.insert(jobb)
        let s = Seksjon(navn: "Uka")
        k.insert(s)
        s.liste = hjem
        let o = ny("Vaske") { $0.listeId = hjem.id; $0.seksjonId = s.id }
        #expect(o.seksjon?.id == s.id)
        var u = Utkast(o)
        u.listeId = jobb.id
        u.bruk(paa: o, i: k)
        #expect(o.liste?.id == jobb.id)
        #expect(o.seksjon == nil)
    }
}

@Suite("Fellesområdet")
struct Fellestester {
    private func mappe() throws -> URL {
        let m = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: m, withIntermediateDirectories: true)
        return m
    }

    @Test("Oppgaver og valg blir med når delingen med widgeten kommer på plass")
    func flytter() throws {
        let m = try mappe(), a = m.appending(path: "a.store"), b = m.appending(path: "b.store")
        try Data("gammel".utf8).write(to: a)
        try Data("logg".utf8).write(to: URL(filePath: a.path + "-wal"))
        let navn = UUID().uuidString
        let fra = try #require(UserDefaults(suiteName: navn + "a")), til = try #require(UserDefaults(suiteName: navn + "b"))
        fra.set("mork", forKey: Nokkel.tema)
        try Fellesomraade.flytt(fra: a, til: b, valgFra: fra, valgTil: til)
        #expect(try String(contentsOf: b, encoding: .utf8) == "gammel")
        #expect(try String(contentsOf: URL(filePath: b.path + "-wal"), encoding: .utf8) == "logg")
        #expect(til.string(forKey: Nokkel.tema) == "mork")
        #expect(!FileManager.default.fileExists(atPath: a.path))
    }

    @Test("Oppgaver som alt ligger i fellesområdet, skrives aldri over")
    func skriverIkkeOver() throws {
        let m = try mappe(), a = m.appending(path: "a.store"), b = m.appending(path: "b.store")
        try Data("gammel".utf8).write(to: a)
        try Data("ny".utf8).write(to: b)
        try Fellesomraade.flytt(fra: a, til: b, valgFra: .standard, valgTil: .standard)
        #expect(try String(contentsOf: b, encoding: .utf8) == "ny")
        #expect(FileManager.default.fileExists(atPath: a.path))
    }
}
