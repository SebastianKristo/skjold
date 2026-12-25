import Foundation
import SwiftData

/// Eksempeldata for tester og skjermbilder. Finnes ikke i den ferdige appen.
@MainActor
enum Demo {
    #if DEBUG
    static let aktiv = ProcessInfo.processInfo.arguments.contains("-demo")

    private static func verdi(_ n: String) -> String? {
        let a = ProcessInfo.processInfo.arguments
        guard let i = a.firstIndex(of: n), i + 1 < a.count else { return nil }
        return a[i + 1]
    }

    static var skjerm: String? { aktiv ? verdi("-skjerm") : nil }

    static func start(_ h: Handlinger) {
        guard aktiv else { return }
        UserDefaults.felles.set(skjerm != "intro", forKey: Nokkel.introVist)
        UserDefaults.felles.set(verdi("-tema") ?? "system", forKey: Nokkel.tema)
        let antall = verdi("-antall").flatMap(Int.init)
        if antall != 0 { fyll(h.kontekst) }
        if let antall, antall > 0 { mange(antall, h.kontekst) }
        try? h.kontekst.save()
    }

    private static func fyll(_ k: ModelContext) {
        let i = Dag.idag, naa = Klokke.minutt(.now)
        func kl(_ m: Int) -> Int { min(1435, (naa + m) / 15 * 15) }
        var lister: [String: Liste] = ["Innboks": Lager.innboks(i: k)]
        for (n, ikon) in [("Hjem", "house"), ("Familie", "person.2"), ("Ærend", "bag"), ("Hytta", "mountain.2"), ("Jobb", "briefcase")] {
            let l = Liste(navn: n, ikon: ikon)
            l.rekkefoelge = Double(lister.count)
            k.insert(l)
            lister[n] = l
        }
        let uka = Seksjon(navn: "Denne uka", rekkefoelge: 1), vedlikehold = Seksjon(navn: "Vedlikehold", rekkefoelge: 2)
        for s in [uka, vedlikehold] { k.insert(s); s.liste = lister["Hjem"] }
        var plass = 0.0
        func ny(_ t: String, _ l: String, _ dag: Dag?, _ minutt: Int? = nil, _ endre: (inout Utkast) -> Void = { _ in }) {
            var u = Utkast()
            (u.tittel, u.listeId, u.dag, u.minutt) = (t, lister[l]?.id, dag, minutt)
            endre(&u)
            let o = Oppgave(tittel: t)
            k.insert(o)
            u.bruk(paa: o, i: k)
            plass += 1
            o.rekkefoelge = plass
            if t == "Svare rørleggeren" || t == "Ta med gymtøy til Ella" { o.fullfoert = .now }
        }
        ny("Levere pant", "Ærend", i.pluss(-2))
        ny("Ta med gymtøy til Ella", "Familie", i)
        ny("Svare rørleggeren", "Hjem", i) { $0.seksjonId = vedlikehold.id }
        ny("Betale strømregningen", "Hjem", i) { $0.flagget = true; $0.prioritet = 3; $0.notat = "Forfaller i morgen."; $0.etiketter = ["økonomi"]; $0.seksjonId = uka.id }
        ny("Bestille EU-kontroll", "Ærend", i) { $0.prioritet = 2; $0.lenke = "https://www.vegvesen.no"; $0.etiketter = ["bilen"] }
        ny("Hente pakke på Coop", "Ærend", i, kl(90)) { $0.varselFoer = 30; $0.etiketter = ["byen"]; $0.notat = "Hentekoden ligger i meldingen. Ta med legitimasjon." }
        ny("Kjøre Ella til håndball", "Familie", i, kl(135)) {
            $0.gjentakelse = .ukentlig
            $0.varselFoer = 30
            $0.deler = [.init(tittel: "Vannflaske", fullfoert: true), .init(tittel: "Innesko"), .init(tittel: "Fylle bensin")]
        }
        ny("Ringe mamma", "Familie", i, kl(230)) { $0.varselFoer = 0 }
        ny("Handle til taco", "Hjem", i.pluss(1), 960) { $0.seksjonId = uka.id; $0.deler = [.init(tittel: "Lefser"), .init(tittel: "Rømme")] }
        ny("Sende timeliste", "Jobb", i.pluss(1), 900) { $0.gjentakelse = .ukentlig; $0.flagget = true }
        ny("Måke taket på hytta", "Hytta", i.pluss(2), 660)
        ny("Sjekke vannpumpa", "Hytta", i.pluss(2))
        ny("Bursdagsgave til Jonas", "Familie", i.pluss(3)) { $0.etiketter = ["byen"] }
        ny("Forberede møtet", "Jobb", i.pluss(4), 540) { $0.prioritet = 2 }
        ny("Bytte lyspære i boden", "Hjem", nil) { $0.seksjonId = vedlikehold.id }
        ny("Vanne plantene", "Hjem", i.pluss(4)) { $0.gjentakelse = .ukentlig }
        ny("Rydde i bildene fra sommeren", "Innboks", nil)
        let s = Smartliste(navn: "Ærend i byen", regler: SmartRegler(etikett: "byen"))
        k.insert(s)
    }

    private static func mange(_ antall: Int, _ k: ModelContext) {
        let l = Lager.innboks(i: k)
        for n in 0..<antall {
            let o = Oppgave(tittel: n % 25 == 0
                ? "En veldig lang tittel som fortsetter lenge etter at den burde stoppet, med Donaudampfschifffahrtsgesellschaft 👨‍👩‍👧‍👦 nummer \(n)"
                : "Oppgave \(n)", liste: l)
            o.dag = Dag.idag.pluss(n % 40 - 10)
            o.rekkefoelge = Double(100 + n)
            k.insert(o)
        }
    }
    #else
    static let aktiv = false
    #endif
}
