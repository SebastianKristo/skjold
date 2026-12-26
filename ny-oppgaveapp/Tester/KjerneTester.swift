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

    @Test("Widgeten kan åpnes først uten å opprette en database")
    func widgetForst() throws {
        let m = try mappe(), egen = m.appending(path: "egen.store"), delt = m.appending(path: "Snart.store")
        try Data("gammel".utf8).write(to: egen)
        #expect(throws: (any Error).self) { _ = try Widgetdata.les(i: m) }
        #expect(!FileManager.default.fileExists(atPath: delt.path))
        #expect(Fellesomraade.velg(egen: egen, delt: delt) == egen)
        #expect(try String(contentsOf: egen, encoding: .utf8) == "gammel")
    }

    @Test("Ingen lagre overskrives når begge finnes")
    func skriverIkkeOver() throws {
        let m = try mappe(), a = m.appending(path: "a.store"), b = m.appending(path: "b.store")
        try Data("ny".utf8).write(to: b)
        #expect(Fellesomraade.velg(egen: a, delt: b) == b)
        try Data("gammel".utf8).write(to: a)
        #expect(Fellesomraade.velg(egen: a, delt: b) == a)
        #expect(try String(contentsOf: b, encoding: .utf8) == "ny")
        #expect(try String(contentsOf: a, encoding: .utf8) == "gammel")
    }

    @MainActor @Test("Store bilder, lister og deloppgaver overlever omstart med widget")
    func medBilde() throws {
        let m = try mappe(), fil = m.appending(path: "Snart.store")
        let bilde = Data(repeating: 42, count: 3_000_000)
        do {
            let lager = try Lager.lag(filURL: fil)
            let k = lager.mainContext
            let o = Oppgave(tittel: "Bilde")
            k.insert(o)
            var u = Utkast()
            u.tittel = "Bilde"
            u.dag = idag
            u.bilder = [.init(data: bilde)]
            u.deler = [.init(tittel: "Del")]
            u.bruk(paa: o, i: k)
            try k.save()
            try Widgetdata.publiser([o], i: m, idag: idag)
        }
        let nytt = try Lager.lag(filURL: fil)
        let oppgaver = try nytt.mainContext.fetch(FetchDescriptor<Oppgave>())
        let o = try #require(oppgaver.first)
        #expect(o.bilder?.first?.data == bilde)
        #expect(o.liste?.erInnboks == true)
        #expect(o.deloppgaver?.first?.tittel == "Del")
        #expect(try Widgetdata.les(i: m).rader.first?.id == o.id)
    }

    @Test("Nye trykk overlever kvittering for eldre trykk")
    func widgetko() throws {
        let m = try mappe(), a = UUID(), b = UUID()
        try Widgettrykk(id: a, tidspunkt: .now).leggTil(i: m)
        let lest = try Widgettrykk.hent(i: m)
        try Widgettrykk(id: b, tidspunkt: .now).leggTil(i: m)
        #expect(try Widgettrykk.hent(i: m).count == 2)
        for post in lest { try FileManager.default.removeItem(at: post.fil) }
        #expect(try Widgettrykk.hent(i: m).first?.trykk.id == b)
    }
}

extension LagerTester {
    @Test("Neste sju dager utelater i går") func forfaltSmartliste() {
        let o = ny("Frist") { $0.dag = idag.pluss(-1) }
        let r = SmartRegler(nesteSjuDager: true)
        #expect(!r.passer(o, idag: idag))
        o.dag = idag
        #expect(r.passer(o, idag: idag))
    }

    @Test("Varsel dagen før følger lokal klokke") func heldagsvarsel() throws {
        for d in [Dag(2027, 3, 28), Dag(2027, 10, 31)] {
            let o = ny("Tur") { $0.dag = d; $0.minutt = 540; $0.varselFoer = 1440 }
            let v = Varselplan.lag([o], naa: dato(d.pluss(-2), 12, 0), heldag: 540, kalender: oslo())
            #expect(v.first?.tidspunkt == dato(d.pluss(-1), 9, 0))
        }
    }

    @Test("Widgettrykk før midnatt og gjenåpning gir én neste forekomst") func gjenapning() throws {
        let mandag = Dag(2027, 1, 18)
        let tid = try #require(mandag.tidspunkt(minutt: 23 * 60))
        let o = ny("Daglig") { $0.dag = mandag; $0.gjentakelse = .daglig }
        let neste = try #require(o.fullfoer(naa: tid, i: k))
        #expect(neste.dag == mandag.pluss(1))
        o.aapneIgjen()
        #expect(o.fullfoer(naa: tid, i: k) == nil)
        #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 2)
        neste.slettet = tid
        #expect(neste.fullfoer(naa: tid, i: k) == nil)
        #expect(!neste.erFullfoert)
    }

    #if DEBUG
    @Test("Angre gjenoppretter gjentakelse og varsel") func angreDato() throws {
        let o = ny("Trening") { $0.dag = idag; $0.minutt = 700; $0.varselFoer = 30; $0.gjentakelse = .ukentlig }
        let h = Handlinger(testlager: lager) { try self.k.save() }
        h.settDato([o], dag: nil, minutt: nil)
        #expect(o.gjentakelse == nil)
        h.angre()
        #expect(o.dag == idag && o.minutt == 700)
        #expect(o.gjentakelse == .ukentlig && o.varselFoer == 30)
    }

    @Test("Skrivefeil gir ingen suksess og ingen duplikat") func skrivefeil() throws {
        let h = Handlinger(testlager: lager) { throw CocoaError(.fileWriteOutOfSpace) }
        var u = Utkast()
        u.tittel = "Ny"
        #expect(!h.leggTil(u))
        #expect(h.lagringsfeil)
        #expect(h.melding?.angre == nil)
        #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 0)
    }

    @Test("Demodomene krever bare vertsnavn") func demodomene() {
        #expect(Demo.domene(" HTTPS://EKSEMPEL.NO/ ") == "eksempel.no")
        #expect(Demo.domene("eksempel.no/sti") == nil)
        #expect(Demo.domene("http://eksempel.no") == nil)
        #expect(Demo.domene("") == nil)
    }
    #endif

    @Test("Lenke venter mens arket er åpent") func utkastVedLenke() throws {
        let nav = Navigasjon()
        nav.nyOppgave()
        let url = try #require(URL(string: "snart://oppgave/" + UUID().uuidString))
        nav.aapne(url)
        #expect(nav.ark != nil)
        #expect(nav.ventendeLenke == url)
    }
}
