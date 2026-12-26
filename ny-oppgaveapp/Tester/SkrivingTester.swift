import Foundation
import Testing
@testable import Snart

private let idag = Dag(2027, 1, 14)
private let hytte = "6E2B1C52-0000-4000-8000-000000000001", garasje = "6E2B1C52-0000-4000-8000-000000000002", jobb = "6E2B1C52-0000-4000-8000-000000000003"
private let steder = Steder(mapper: [.init(id: hytte, navn: "Hytta")],
                            lister: [.init(id: garasje, navn: "Garasje", mappe: hytte), .init(id: jobb, navn: "Jobb", mappe: nil)])
private let o = Skriving.Omgivelser(idag: idag, naa: 850, steder: steder, vanligVarsel: 10)

@Suite("Ny oppgave mens den skrives")
struct SkrivingTester {
    private func ny(_ t: String, start: Utkast = Utkast()) -> Skriving {
        var s = Skriving(start: start)
        s.skriv(t, o)
        return s
    }

    @Test("Teksten fyller ut feltene") func fyller() {
        let s = ny("ring mamma i morgen kl. 18 #familie")
        #expect(s.utkast.tittel == "Ring mamma")
        #expect(s.utkast.dag == Dag(2027, 1, 15) && s.utkast.minutt == 1080)
        #expect(s.utkast.varselFoer == 10 && s.utkast.etiketter == ["familie"])
    }

    @Test("Egen dato vinner, og ordene blir i tittelen") func egenDato() {
        var s = ny("ring mamma i morgen kl. 18")
        var u = s.utkast
        u.dag = Dag(2027, 2, 1)
        s.endre(u, o)
        #expect(s.utkast.dag == Dag(2027, 2, 1) && s.utkast.minutt == 1080)
        #expect(s.utkast.tittel == "Ring mamma i morgen")
        s.skriv("ring mamma i dag kl. 19", o)
        #expect(s.utkast.dag == Dag(2027, 2, 1) && s.utkast.minutt == 1140)
        #expect(s.utkast.tittel == "Ring mamma i dag")
        s.skriv("ring mamma", o)
        #expect(s.utkast.minutt == nil && s.utkast.varselFoer == nil)
    }

    @Test("Fjernet dato kommer ikke tilbake fra teksten") func fjernetDato() {
        var s = ny("ring mamma i morgen kl. 18")
        var u = s.utkast
        u.fjernDato()
        s.endre(u, o)
        #expect(s.utkast.dag == nil && s.utkast.minutt == nil)
        s.skriv("ring mamma i morgen kl. 18 og pappa", o)
        #expect(s.utkast.dag == nil && s.utkast.minutt == nil)
        #expect(s.utkast.tittel == "Ring mamma i morgen kl. 18 og pappa")
    }

    @Test("Trykk på en markering beholder teksten") func avviser() throws {
        var s = ny("les boka I morgen")
        s.avvis(try #require(s.tolket.spenn.first), o)
        #expect(s.utkast.dag == nil && s.utkast.tittel == "Les boka I morgen")
        #expect(s.tolket.spenn.isEmpty)
        // Slettes ordene og skrives på nytt, tolkes de igjen.
        s.skriv("les boka", o)
        s.skriv("les boka i morgen", o)
        #expect(s.utkast.dag == Dag(2027, 1, 15))
    }

    @Test("Datoer som ikke stemmer, må velges") func konflikt() throws {
        var s = ny("møte fredag 20. januar")
        #expect(s.tolket.valg.count == 2)
        #expect(s.utkast.dag == nil)
        let v = try #require(s.tolket.valg.last)
        s.velg(v, o)
        #expect(s.utkast.dag == v.dag && s.tolket.valg.isEmpty)
    }

    @Test("Egen liste vinner over teksten") func egenListe() {
        var s = ny("male porten i garasjen på hytta")
        #expect(s.utkast.listeId?.uuidString == garasje)
        var u = s.utkast
        u.listeId = UUID(uuidString: jobb)
        s.endre(u, o)
        #expect(s.utkast.listeId?.uuidString == jobb)
        s.skriv("male porten i garasjen på hytta i morgen", o)
        #expect(s.utkast.listeId?.uuidString == jobb && s.utkast.dag == Dag(2027, 1, 15))
    }

    @Test("Siden oppgaven lages fra, gir utgangspunktet") func start() {
        var u = Utkast()
        u.dag = idag
        u.etiketter = ["byen"]
        var s = Skriving(start: u)
        #expect(s.urort)
        s.skriv("levere pant #glass", o)
        #expect(s.utkast.dag == idag && s.utkast.etiketter == ["byen", "glass"])
        s.skriv("", o)
        #expect(s.urort)
    }

    @Test("Egne etiketter beholdes når teksten endres") func etiketter() {
        var s = ny("handle #mat")
        var u = s.utkast
        u.etiketter.append("helg")
        s.endre(u, o)
        s.skriv("handle", o)
        #expect(s.utkast.etiketter == ["helg"])
    }

    @Test("Minuttskifte flytter «om 20 minutter»") func minutt() {
        var s = ny("sjekk ovnen om 20 minutter")
        #expect(s.utkast.minutt == 870)
        var senere = o
        senere.naa = 851
        s.beregn(senere)
        #expect(s.utkast.minutt == 871)
    }
}
