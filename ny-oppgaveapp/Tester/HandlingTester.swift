import Foundation
import SwiftData
import Testing
@testable import Snart

struct SveipTester {
    @Test("Reglene er de samme i begge retninger")
    func slipp() {
        for r in [-1.0, 1.0] {
            #expect(Sveip.slipp(r * 39, bredde: 350, avbrutt: false) == .lukk)
            #expect(Sveip.slipp(r * 40, bredde: 350, avbrutt: false) == .aapne(r * 76))
            #expect(Sveip.slipp(r * 216, bredde: 350, avbrutt: false) == .aapne(r * 76))
            #expect(Sveip.slipp(r * 217, bredde: 350, avbrutt: false) == .slett(r))
            #expect(Sveip.slipp(r * 340, bredde: 350, avbrutt: true) == .lukk, "En avbrutt bevegelse sletter aldri")
        }
        #expect(Sveip.slipp(300, bredde: 0, avbrutt: false) == .lukk)
    }

    @Test("Loddrett rulling er aldri et sveip")
    func retning() {
        #expect(!Sveip.begynner(10, 12) && !Sveip.begynner(10, 10) && Sveip.begynner(-12, 10))
    }
}

#if DEBUG
@MainActor
struct HandlingTester {
    let lager: ModelContainer
    let h: Handlinger
    var k: ModelContext { lager.mainContext }

    init() throws {
        let l = try Lager.lag(iMinnet: true)
        lager = l
        h = Handlinger(testlager: l) { try l.mainContext.save() }
        Lager.innboks(i: l.mainContext)
    }

    private func liste(_ n: String, _ m: Mappe? = nil) -> Liste {
        let l = Liste(navn: n, ikon: "house")
        k.insert(l)
        l.mappe = m
        return l
    }

    private func oppgave(_ t: String, _ l: Liste? = nil, _ endre: (inout Utkast) -> Void = { _ in }) -> Oppgave {
        var u = Utkast()
        (u.tittel, u.listeId) = (t, l?.id)
        endre(&u)
        let o = Oppgave(tittel: t)
        k.insert(o)
        u.bruk(paa: o, i: k)
        return o
    }

    @Test("Sletting etter sveip kan angres med alle felt")
    func slettOgAngre() throws {
        let o = oppgave("Tur", liste("Hjem")) {
            ($0.dag, $0.minutt, $0.varselFoer, $0.gjentakelse) = (Dag(2027, 1, 14), 600, 30, .ukentlig)
            ($0.etiketter, $0.notat, $0.prioritet, $0.flagget) = (["ute"], "Sekk", 2, true)
            $0.deler = [.init(tittel: "Kart")]
            $0.bilder = [.init(data: Data([1, 2, 3]))]
        }
        try k.save()
        let foer = Utkast(o)
        #expect(h.slett([o], etterSveip: true))
        #expect(o.slettet != nil && h.melding?.angre != nil)
        h.angre()
        #expect(o.slettet == nil && Utkast(o) == foer && o.bilder?.first?.data == Data([1, 2, 3]))
    }

    @Test("Feiler lagringen, sier sveipet fra så raden kan gli tilbake")
    func slettFeiler() throws {
        let o = oppgave("Tur")
        try k.save()
        let feil = Handlinger(testlager: lager) { throw CocoaError(.fileWriteOutOfSpace) }
        #expect(!feil.slett([o], etterSveip: true))
        #expect(o.slettet == nil)
        #expect(feil.lagringsfeil && feil.melding?.angre == nil)
    }

    @Test("Feiler lagringen, viser appen det som faktisk er lagret")
    func skrivefeilStillerTilbake() throws {
        let m = try #require(h.lagMappe("Hytta")), l = liste("Garasje", m), o = oppgave("Tur")
        o.liste = l
        o.dag = Dag(2027, 1, 14)
        o.gjentakelse = .ukentlig
        try k.save()
        let foer = Utkast(o), antall = try k.fetchCount(FetchDescriptor<Oppgave>())
        let feil = Handlinger(testlager: lager) { throw CocoaError(.fileWriteOutOfSpace) }
        feil.fullfor([o])
        feil.settDato([o], dag: nil, minutt: nil)
        feil.flagg([o], true)
        feil.endreNavn(m, "Nytt")
        feil.flytt(l, til: nil)
        feil.fjernMappe(m)
        feil.slettListe(l)
        #expect(Utkast(o) == foer && !o.erFullfoert && o.slettet == nil && o.liste === l)
        #expect(m.navn == "Hytta" && m.slettet == nil && l.mappe === m && l.slettet == nil)
        #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == antall)
        // En senere lagring tar ikke med det som feilet.
        try k.save()
        let lest = try #require(ModelContext(lager).fetch(FetchDescriptor<Oppgave>()).first { $0.id == o.id })
        #expect(lest.fullfoert == nil && !lest.flagget && lest.dag == Dag(2027, 1, 14) && lest.slettet == nil)
    }

    @Test("Å fjerne en mappe sletter aldri lister eller oppgaver")
    func fjernMappe() throws {
        let m = try #require(h.lagMappe("  Hytta  "))
        #expect(m.navn == "Hytta" && h.lagMappe("   ") == nil)
        let a = liste("Garasje", m), b = liste("Hage", m)
        _ = oppgave("Olje porten", a)
        let ferdig = oppgave("Klippe", b)
        ferdig.fullfoert = .now
        try k.save()
        #expect(m.antallAapne == 1 && Set(m.synligeLister.map(\.navn)) == ["Garasje", "Hage"])
        h.fjernMappe(m)
        #expect(a.mappe == nil && b.mappe == nil && m.slettet != nil)
        #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 2 && k.fetchCount(FetchDescriptor<Liste>()) == 3)
        h.angre()
        #expect(a.mappe?.id == m.id && b.mappe?.id == m.id && m.slettet == nil)
        h.fjernMappe(m)
        Lager.rydd(k)
        #expect(try k.fetchCount(FetchDescriptor<Mappe>()) == 0 && k.fetchCount(FetchDescriptor<Liste>()) == 3)
        #expect(try k.fetchCount(FetchDescriptor<Oppgave>()) == 2)
    }

    @Test("Flytt og nytt navn kan angres, og innboksen flyttes aldri")
    func flyttMappe() throws {
        let m = try #require(h.lagMappe("Hytta")), n = try #require(h.lagMappe("Byen")), l = liste("Garasje", m)
        try k.save()
        h.flytt(l, til: n)
        #expect(l.fulltNavn == "Byen › Garasje")
        h.angre()
        #expect(l.mappe?.id == m.id)
        h.endreNavn(m, "Hytte og hav")
        #expect(m.navn == "Hytte og hav")
        h.angre()
        #expect(m.navn == "Hytta")
        let innboks = Lager.innboks(i: k)
        h.flytt(innboks, til: m)
        #expect(innboks.mappe == nil)
    }

    @Test("Søk finner oppgaver på navnet til mappen")
    func sokMappe() throws {
        let m = try #require(h.lagMappe("Turer")), o = oppgave("Vikingskip", liste("Museer", m)), p = oppgave("Melk")
        #expect([o, p].soek("turer", filter: nil, idag: .idag) == [o])
    }

    @Test("Kommentarer kan skrives, endres, slettes og angres")
    func kommentar() throws {
        let o = oppgave("Tur")
        #expect(!h.kommenter(o, "  ") && h.kommenter(o, " Hei "))
        let x = try #require(o.kommentarer?.first)
        h.endreKommentar(x, "Hei igjen")
        #expect(x.tekst == "Hei igjen" && x.redigert != nil)
        h.slettKommentar(x)
        #expect(o.kommentarer?.isEmpty == true)
        h.angre()
        #expect(o.kommentarer?.first?.tekst == "Hei igjen")
    }

    @Test("Flervalg: fjernet dato gjenopprettes med gjentakelse for alle")
    func flervalg() throws {
        let alle = [Gjentakelse.daglig, .maanedlig].map { g in oppgave("O") { $0.dag = Dag(2027, 1, 31); $0.minutt = 600; $0.varselFoer = 10; $0.gjentakelse = g } }
        try k.save()
        h.settDato(alle, dag: nil, minutt: nil)
        #expect(alle.allSatisfy { $0.dag == nil && $0.gjentakelse == nil && $0.varselFoer == nil })
        h.angre()
        #expect(alle.map(\.gjentakelse) == [.daglig, .maanedlig] && alle.allSatisfy { $0.dag == Dag(2027, 1, 31) && $0.ankerDag == 31 && $0.minutt == 600 })
    }

    @Test("Et ødelagt lager gir ingen falske kvitteringer")
    func skrivefeilUtkast() throws {
        let feil = Handlinger(testlager: lager) { throw CocoaError(.fileWriteOutOfSpace) }
        var u = Utkast()
        u.tittel = "Ny"
        #expect(!feil.leggTil(u) && feil.lagMappe("Ny") == nil)
        #expect(feil.melding?.tekst == "Endringen kunne ikke lagres. Prøv igjen.")
        #expect(try k.fetchCount(FetchDescriptor<Mappe>()) == 0)
    }

    @Test("Ny liste fra en mappe, og navigasjonen nullstilles ved kontobytte")
    func navigasjon() {
        let nav = Navigasjon()
        nav.gaa(.mappe(UUID()))
        nav.aapenSveip = UUID()
        nav.nyOppgave()
        nav.nullstill()
        #expect(nav.sti.isEmpty && nav.ark == nil && nav.aapenSveip == nil && nav.fane == .idag)
    }
}
#endif

@MainActor
struct VarselplanTester {
    private func p(_ id: String, _ t: String = "A", time: Int = 9) -> Planlagt {
        Planlagt(id: id, tittel: t, tekst: "I dag", deler: DateComponents(year: 2027, month: 1, day: 14, hour: time, minute: 0))
    }

    @Test("Uendrede varsler røres ikke, og bare utgåtte fjernes")
    func endringer() {
        let gamle = [p("1"), p("2"), p("3")]
        let e = Varselplan.endringer(fra: gamle, til: [p("1"), p("2", time: 10), p("4")])
        #expect(e.skriv.map(\.id) == ["2", "4"] && e.fjern == ["3"])
        let lik = Varselplan.endringer(fra: gamle, til: gamle)
        #expect(lik.skriv.isEmpty && lik.fjern.isEmpty)
    }

    @Test("Slettede og fullførte oppgaver får aldri varsel, og en utsettelse flytter det")
    func slettet() throws {
        let lager = try Lager.lag(iMinnet: true), k = lager.mainContext, dag = Dag(2027, 1, 14)
        let naa = try #require(dag.tidspunkt(minutt: 480))
        func ny() -> Oppgave {
            let o = Oppgave(tittel: "O")
            k.insert(o)
            (o.dag, o.minutt, o.varselFoer) = (dag, 600, 0)
            return o
        }
        let a = ny(), b = ny(), c = ny()
        a.slettet = naa
        b.fullfoert = naa
        c.utsattTil = dag.tidspunkt(minutt: 660)
        let v = Varselplan.lag([a, b, c], naa: naa, heldag: 540)
        #expect(v.map(\.id) == [c.id] && v.first?.tidspunkt == c.utsattTil)
    }

    @Test("Gamle sveipvalg fjernes fra lagrede innstillinger")
    func gamleValg() {
        UserDefaults.felles.set("utsett", forKey: "sveip")
        Nokkel.registrer()
        #expect(UserDefaults.felles.object(forKey: "sveip") == nil && !Nokkel.alle.contains("sveip"))
    }
}
