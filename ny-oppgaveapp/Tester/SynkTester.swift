import Foundation
import SwiftData
import Testing
@testable import Snart

/// Synken mot en falsk server som følger KONTRAKT6.md. Nettet er simulert, lagrene er ekte.
@MainActor
struct SynkTester {
    /// En telefon med sitt eget lager.
    @MainActor
    final class Telefon {
        let lager: ModelContainer
        let klient = UUID().uuidString.lowercased()
        var synk: Synk
        var beskjeder: [String] = []
        var k: ModelContext { lager.mainContext }
        private let server: Falskserver
        private let bruker: String?

        init(_ s: Falskserver, bruker: String? = "bruker-1", token: String = "a") throws {
            server = s
            self.bruker = bruker
            lager = try Lager.lag(iMinnet: true)
            Lager.innboks(i: lager.mainContext)
            synk = Synk(lager: lager, kall: Self.kall(s, token), klient: klient, bruker: bruker)
            synk.beskjed = { [weak self] in self?.beskjeder.append($0) }
        }

        static func kall(_ s: Falskserver, _ token: String = "a") -> Huskekall {
            Huskekall(tjeneste: "https://" + s.vert, os: "https://" + s.vert, token: token, nett: Falsktransport.nett())
        }

        /// Appen lukkes og åpnes igjen.
        func omstart() {
            synk.stopp()
            synk = Synk(lager: lager, kall: Self.kall(server), klient: klient, bruker: bruker)
        }

        func oppgave(_ tittel: String, _ endre: (inout Utkast) -> Void = { _ in }) throws -> Oppgave {
            var u = Utkast()
            u.tittel = tittel
            endre(&u)
            let o = Oppgave(tittel: tittel)
            k.insert(o)
            u.bruk(paa: o, i: k)
            try k.save()
            return o
        }

        func finn(_ o: Oppgave) throws -> Oppgave? { let id = o.id; return try k.fetch(FetchDescriptor<Oppgave>()).first { $0.id == id } }
        func antall<T: PersistentModel>(_ t: T.Type) throws -> Int { try k.fetchCount(FetchDescriptor<T>()) }
    }

    @Test("Alt innhold kommer likt frem på en annen telefon, og sendes bare én gang")
    func toTelefoner() async throws {
        let s = Falskserver(), a = try Telefon(s), b = try Telefon(s)
        let m = Mappe(navn: "Hytta"), l = Liste(navn: "Garasje", ikon: "car")
        a.k.insert(m); a.k.insert(l)
        l.mappe = m
        let sek = Seksjon(navn: "Uka")
        a.k.insert(sek)
        sek.liste = l
        let bilde = Data((0..<400_000).map { UInt8(truncatingIfNeeded: $0 &* 31) })
        let o = try a.oppgave("Vaske bilen") {
            $0.listeId = l.id; $0.seksjonId = sek.id
            ($0.dag, $0.minutt, $0.gjentakelse, $0.varselFoer) = (Dag(2027, 1, 14), 1080, .ukentlig, 30)
            ($0.prioritet, $0.flagget, $0.notat, $0.lenke, $0.etiketter) = (2, true, "Husk voks", "https://eksempel.no", ["bilen", "ute"])
            $0.deler = [.init(tittel: "Såpe", fullfoert: true), .init(tittel: "Svamp")]
            $0.bilder = [.init(data: bilde, navn: "Bil & hage + 1.jpg")]
        }
        let kommentar = Kommentar(tekst: "Husk nøkkelen")
        a.k.insert(kommentar)
        kommentar.oppgave = o
        a.k.insert(Smartliste(navn: "Bilen", regler: SmartRegler(etikett: "bilen", minstePrioritet: 1, nesteSjuDager: true)))
        try a.k.save()
        await a.synk.naa()
        #expect(a.synk.tilstand == .oppdatert && a.synk.ventende == 0)
        let ops = s.antallOps
        await a.synk.naa()
        #expect(s.antallOps == ops)

        await b.synk.naa()
        let x = try #require(try b.finn(o))
        #expect(Utkast(x).tittel == "Vaske bilen" && x.notat == "Husk voks" && x.lenke == "https://eksempel.no")
        #expect(x.dag == Dag(2027, 1, 14) && x.minutt == 1080 && x.gjentakelse == .ukentlig && x.varselFoer == 30)
        #expect(x.prioritet == 2 && x.flagget && x.etikettNavn == ["bilen", "ute"])
        #expect(x.liste?.fulltNavn == "Hytta › Garasje" && x.liste?.ikon == "car" && x.seksjon?.navn == "Uka")
        #expect(x.sorterteDeloppgaver.map(\.tittel) == ["Såpe", "Svamp"] && x.sorterteDeloppgaver.map(\.fullfoert) == [true, false])
        #expect(x.bilder?.first?.data == bilde && x.bilder?.first?.navn == "Bil & hage + 1.jpg" && x.bilder?.first?.mangler == false)
        #expect(x.kommentarer?.map(\.tekst) == ["Husk nøkkelen"])
        #expect(try b.k.fetch(FetchDescriptor<Smartliste>()).first?.regler == SmartRegler(etikett: "bilen", minstePrioritet: 1, nesteSjuDager: true))
        #expect(s.antallOps == ops, "Det som er hentet, sendes ikke tilbake")
    }

    @Test("Uten nett ligger endringen trygt i køen, også etter omstart")
    func utenNett() async throws {
        let s = Falskserver(), a = try Telefon(s)
        await a.synk.naa()
        s.nede = true
        let o = try a.oppgave("Melk")
        await a.synk.naa()
        #expect(a.synk.tilstand == .frakoblet && a.synk.ventende == 1)
        #expect(try a.finn(o)?.tittel == "Melk")
        a.omstart()
        #expect(a.synk.ventende == 1)
        s.nede = false
        await a.synk.naa()
        #expect(s.post(.task, o.fjern)?.hent("title") == .tekst("Melk") && a.synk.ventende == 0)
    }

    @Test("Går telefonen foran, brukes serverens tid for fullføringen, og den sendes ikke igjen")
    func klokkeForan() async throws {
        let s = Falskserver(), a = try Telefon(s)
        s.klokke = 1_800_000_000_000
        let o = try a.oppgave("Melk")
        await a.synk.naa()
        o.fullfoert = Date(timeIntervalSince1970: 1_800_003_600)
        try a.k.save()
        await a.synk.naa()
        #expect(s.post(.task, o.fjern)?.hent("doneAt").heltall == 1_800_000_000_000)
        #expect(o.fullfoert == Date(timeIntervalSince1970: 1_800_000_000))
        #expect(a.synk.tilstand == .oppdatert && a.synk.ventende == 0)
        let ops = s.antallOps
        await a.synk.naa()
        #expect(s.antallOps == ops)
    }

    @Test("Et tapt svar gir ikke to oppgaver")
    func taptSvar() async throws {
        let s = Falskserver(), a = try Telefon(s)
        await a.synk.naa()
        _ = try a.oppgave("Melk")
        s.mistSvar = true
        await a.synk.naa()
        #expect(a.synk.tilstand == .frakoblet && a.synk.ventende == 1)
        let ops = s.antallOps
        a.omstart()
        await a.synk.naa()
        #expect(s.antallOps == ops && s.alle(.task).count == 1 && a.synk.ventende == 0)
    }

    @Test("Ulike felt flettes, og samme felt gir et valg")
    func konflikt() async throws {
        let s = Falskserver(), a = try Telefon(s)
        let o = try a.oppgave("Melk")
        await a.synk.naa()
        s.annen(.task, o.fjern, ["note": .tekst("Lett"), "title": .tekst("Melk og brød")])
        o.prioritet = 3
        o.tittel = "Havremelk"
        try a.k.save()
        await a.synk.naa()
        #expect(o.notat == "Lett" && o.prioritet == 3)
        #expect(s.post(.task, o.fjern)?.hent("prio") == .tall(3))
        #expect(o.tittel == "Melk og brød", "Serverens verdi vises til brukeren har valgt")
        #expect(a.synk.sak(.task, o.fjern) == .konflikt(["title": .init(mine: .tekst("Havremelk"), theirs: .tekst("Melk og brød"))]))
        a.omstart()
        #expect(a.synk.saker == ["task:" + o.fjern])
        try a.synk.brukMin(.task, o.fjern)
        await a.synk.naa()
        #expect(o.tittel == "Havremelk" && s.post(.task, o.fjern)?.hent("title") == .tekst("Havremelk") && a.synk.saker.isEmpty)
    }

    @Test("Slettet av andre: behold den eller slett her også")
    func slettetAvAndre() async throws {
        let s = Falskserver(), a = try Telefon(s)
        let o = try a.oppgave("Melk"), p = try a.oppgave("Brød"), q = try a.oppgave("Ost")
        await a.synk.naa()
        for x in [o, p, q] { s.annen(.task, x.fjern, nil) }
        o.notat = "Viktig"
        p.notat = "Grovt"
        try a.k.save()
        await a.synk.naa()
        #expect(a.synk.sak(.task, o.fjern) == .slettetAvAndre && a.synk.sak(.task, p.fjern) == .slettetAvAndre)
        #expect(try a.antall(Oppgave.self) == 2, "Den uten endringer her er borte")
        try a.synk.behold(.task, o.fjern)
        try a.synk.slettOgsaaHer(.task, p.fjern)
        await a.synk.naa()
        #expect(s.post(.task, o.fjern)?.hent("note") == .tekst("Viktig"))
        #expect(s.alle(.task).count == 1 && a.synk.saker.isEmpty)
        #expect(try a.antall(Oppgave.self) == 1)
    }

    @Test("En sletting avvises når oppgaven er endret av andre")
    func endretForSletting() async throws {
        let s = Falskserver(), a = try Telefon(s)
        let o = try a.oppgave("Melk"), id = o.id
        await a.synk.naa()
        s.annen(.task, o.fjern, ["note": .tekst("Ny")])
        o.slettet = .now
        try a.k.save()
        await a.synk.naa()
        let igjen = try a.k.fetch(FetchDescriptor<Oppgave>()).first { $0.id == id }
        #expect(igjen?.slettet == nil && igjen?.notat == "Ny" && a.beskjeder.count == 1)
    }

    @Test("Slett og angre gir oppgaven tilbake med alle felt")
    func angreSletting() async throws {
        let s = Falskserver(), a = try Telefon(s)
        let o = try a.oppgave("Melk") { $0.notat = "Lett"; $0.etiketter = ["mat"] }
        await a.synk.naa()
        o.slettet = .now
        try a.k.save()
        await a.synk.naa()
        #expect(s.alle(.task).isEmpty)
        o.slettet = nil
        try a.k.save()
        await a.synk.naa()
        #expect(s.post(.task, o.fjern)?.hent("note") == .tekst("Lett") && s.post(.task, o.fjern)?.hent("tags") == .liste([.tekst("mat")]))
        #expect(a.synk.ventende == 0 && a.synk.saker.isEmpty)
    }

    @Test("En fjernet mappe frigjør listene på begge telefonene, og angre legger dem tilbake")
    func mappe() async throws {
        let s = Falskserver(), a = try Telefon(s), b = try Telefon(s)
        let h = Handlinger(testlager: a.lager) { try a.k.save() }
        let m = try #require(h.lagMappe("Hytta")), l = Liste(navn: "Garasje", ikon: "car")
        a.k.insert(l)
        l.mappe = m
        _ = try a.oppgave("Olje porten") { $0.listeId = l.id }
        await a.synk.naa()
        await b.synk.naa()
        #expect(try b.k.fetch(FetchDescriptor<Mappe>()).first?.antallAapne == 1)
        h.fjernMappe(m)
        await a.synk.naa()
        await b.synk.naa()
        #expect(try b.antall(Mappe.self) == 0 && b.antall(Oppgave.self) == 1)
        #expect(try b.k.fetch(FetchDescriptor<Liste>()).first { !$0.erInnboks }?.mappe == nil)
        h.angre()
        await a.synk.naa()
        await b.synk.naa()
        #expect(try b.k.fetch(FetchDescriptor<Mappe>()).first?.synligeLister.map(\.navn) == ["Garasje"])
    }

    @Test("To telefoner fullfører samme gjentakelse og får én neste")
    func gjentakelse() async throws {
        let s = Falskserver(), a = try Telefon(s), b = try Telefon(s)
        let o = try a.oppgave("Søppel") { $0.dag = Dag(2027, 1, 14); $0.gjentakelse = .ukentlig; $0.deler = [.init(tittel: "Papir")] }
        await a.synk.naa()
        await b.synk.naa()
        let tid = Date(timeIntervalSince1970: 1_799_920_000)
        for t in [a, b] {
            let x = try #require(try t.finn(o))
            #expect(x.fullfoer(naa: tid, i: t.k)?.fjern == FjernID.neste(o.fjern))
            try t.k.save()
        }
        for t in [a, b, a] { await t.synk.naa() }
        #expect(s.alle(.task).count == 2)
        #expect(try a.antall(Oppgave.self) == 2 && b.antall(Oppgave.self) == 2)
        #expect(a.synk.saker.isEmpty && b.synk.saker.isEmpty)
    }

    @Test("Utløpt økt fornyes én gang")
    func fornyelse() async throws {
        let s = Falskserver(), a = try Telefon(s)
        _ = try a.oppgave("Melk")
        s.gyldigToken = "ny"
        await a.synk.naa()
        #expect(a.synk.tilstand == .oppdatert && s.kall.count { $0 == "GET " + Plassholder.okt } == 1)
    }

    @Test("Når økten ikke kan fornyes, blir oppgaver og kø stående")
    func utloept() async throws {
        let s = Falskserver(), a = try Telefon(s)
        await a.synk.naa()
        var varslet = false
        a.synk.utloept = { varslet = true }
        let o = try a.oppgave("Melk")
        (s.gyldigToken, s.okt) = ("ny", false)
        await a.synk.naa()
        #expect(a.synk.tilstand == .utloept && varslet && a.synk.ventende == 1)
        #expect(try a.finn(o) != nil)
        (s.gyldigToken, s.okt) = ("a", true)
        a.synk.provIgjen()
        await a.synk.naa()
        #expect(s.alle(.task).count == 1)
    }

    @Test("Opptatt, sperret og gammel server mister ingenting", arguments: [(429, Synk.Tilstand.opptatt), (403, .nektet), (404, .mangler), (500, .frakoblet)])
    func serverfeil(_ kode: Int, _ ventet: Synk.Tilstand) async throws {
        let s = Falskserver(), a = try Telefon(s)
        await a.synk.naa()
        _ = try a.oppgave("Melk")
        s.feilkode = kode
        await a.synk.naa()
        #expect(a.synk.tilstand == ventet && a.synk.ventende == 1)
        s.feilkode = nil
        a.synk.provIgjen()
        await a.synk.naa()
        #expect(s.alle(.task).count == 1 && a.synk.ventende == 0)
    }

    @Test("Det serveren avviser, blir stående på telefonen og stopper ikke resten")
    func avvist() async throws {
        let s = Falskserver(), a = try Telefon(s)
        let o = try a.oppgave("FORBUDT"), p = try a.oppgave("Brød")
        await a.synk.naa()
        #expect(a.synk.sak(.task, o.fjern) == .avvist("Tittelen er ikke gyldig.") && s.post(.task, p.fjern) != nil)
        #expect(try a.finn(o)?.tittel == "FORBUDT")
        s.forbudt = "NOE ANNET"
        try a.synk.provAvvistIgjen(.task, o.fjern)
        await a.synk.naa()
        #expect(s.post(.task, o.fjern) != nil && a.synk.saker.isEmpty)
    }

    @Test("Mange sider hentes helt, og full henting rydder uten å røre køen")
    func siderOgFull() async throws {
        let s = Falskserver(), a = try Telefon(s), b = try Telefon(s)
        let alle = try (0..<7).map { try a.oppgave("O\($0)") }
        await a.synk.naa()
        s.side = 2
        await b.synk.naa()
        #expect(try b.antall(Oppgave.self) == 7)
        s.glem(.task, alle[0].fjern)
        let ny = try b.oppgave("Bare her")
        s.nede = true
        await b.synk.naa()
        (s.nede, s.tvingFull, s.side) = (false, true, 500)
        await b.synk.naa()
        #expect(try b.antall(Oppgave.self) == 7)
        #expect(try b.finn(alle[0]) == nil && b.finn(ny) != nil && s.post(.task, ny.fjern) != nil)
    }

    @Test("Svar fra en annen bruker blandes aldri inn")
    func annenBruker() async throws {
        let s = Falskserver(), a = try Telefon(s)
        s.annen(.task, "fremmed-oppgave-1", ["title": .tekst("Ikke min"), "list": .tekst("innboks-0001")])
        s.bruker = "bruker-2"
        await a.synk.naa()
        #expect(a.synk.tilstand == .utloept)
        #expect(try a.antall(Oppgave.self) == 0)
    }

    @Test("Etter stopp skrives ingenting")
    func stopp() async throws {
        let s = Falskserver(), a = try Telefon(s)
        s.annen(.task, "oppgave-0001", ["title": .tekst("Sen"), "list": .tekst("innboks-0001")])
        let runde = Task { await a.synk.naa() }
        await Task.yield()
        a.synk.stopp()
        await runde.value
        #expect(try a.antall(Oppgave.self) == 0)
    }

    @Test("Gjesteoppgaver fjernes først når serveren har dem, og kopieres bare én gang")
    func gjest() async throws {
        let s = Falskserver(), konto = try Telefon(s), gjest = try Lager.lag(iMinnet: true), g = gjest.mainContext
        Lager.innboks(i: g)
        let l = Liste(navn: "Hjem", ikon: "house")
        g.insert(l)
        let o = Oppgave(tittel: "Vaske", liste: l)
        g.insert(o)
        let bilde = Bilde(data: Data(repeating: 7, count: 2_000), rekkefoelge: 0)
        g.insert(bilde)
        bilde.oppgave = o
        try g.save()
        #expect(Gjestflytt.antall(g) == 1)
        s.nede = true
        try Gjestflytt.kopier(fra: g, til: konto.k)
        try Gjestflytt.kopier(fra: g, til: konto.k)
        await konto.synk.naa()
        #expect(try !Gjestflytt.rydd(g, konto: konto.k, bekreftet: konto.synk.erBekreftet))
        #expect(Gjestflytt.antall(g) == 1, "Beholdes til serveren har bekreftet")
        s.nede = false
        await konto.synk.naa()
        #expect(try Gjestflytt.rydd(g, konto: konto.k, bekreftet: konto.synk.erBekreftet))
        #expect(Gjestflytt.antall(g) == 0 && s.alle(.task).count == 1)
        #expect(s.fil(bilde.fjern)?.count == 2_000)
        #expect(try konto.k.fetch(FetchDescriptor<Oppgave>()).first?.liste?.navn == "Hjem")
    }

    @Test("Verdier beholder typen gjennom JSON")
    func verdier() throws {
        let f: Felter = ["a": .tom, "b": .bryter(true), "c": .tall(3), "d": .tall(1.5), "e": .tekst("æ"), "f": .liste([.tall(0), .bryter(false)])]
        #expect(Felter(data: f.data) == f)
        #expect(String(decoding: f.data, as: UTF8.self) == #"{"a":null,"b":true,"c":3,"d":1.5,"e":"æ","f":[0,false]}"#)
    }

    @Test("Neste forekomst har samme ID som på nettet")
    func nesteId() {
        let id = FjernID.neste("abc")
        // Regnet ut med nesteId i serverkoden.
        #expect(id == "12a4ed6baf1417f07a04bd2826d4329a")
        #expect(FjernID.lokal(id) == FjernID.lokal(id))
    }
}
