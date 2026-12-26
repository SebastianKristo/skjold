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
    /// Tekst som skrives i en ny oppgave når arket åpnes.
    static var nytekst: String? { aktiv ? verdi("-tekst") : nil }
    /// Domenet slik en annen Skjold-app ville ha lagret det.
    static var domene: String? { aktiv ? verdi("-domene") : nil }
    static let innlogget = aktiv && ProcessInfo.processInfo.arguments.contains("-konto")
    static let glimtAv = !ProcessInfo.processInfo.arguments.contains("-glimt-test") || ProcessInfo.processInfo.arguments.contains("-glimt-av")
    static let tilgang = Tilgang(domene: "eksempel.no", tjeneste: "https://huske.eksempel.no", token: "", brukerId: "demo", navn: "Demokonto")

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
        for (n, ikon) in [("Hjem", "house"), ("Familie", "person.2"), ("Ærend", "bag"), ("Jobb", "briefcase"),
                          ("Museer", "building.columns"), ("Ut på tur", "figure.hiking"), ("Vedlikehold", "wrench.and.screwdriver"), ("Hage", "leaf"), ("Garasje", "car")] {
            let l = Liste(navn: n, ikon: ikon)
            l.rekkefoelge = Double(lister.count)
            k.insert(l)
            lister[n] = l
        }
        for (navn, inne) in [("Turer med mormor", ["Museer", "Ut på tur"]), ("Hytta", ["Vedlikehold", "Hage", "Garasje"])] {
            let m = Mappe(navn: navn)
            m.rekkefoelge = navn == "Hytta" ? 2 : 1
            k.insert(m)
            for n in inne { lister[n]?.mappe = m }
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
        ny("Måke taket på hytta", "Vedlikehold", i.pluss(2), 660)
        ny("Sjekke vannpumpa", "Vedlikehold", i.pluss(2))
        ny("Olje garasjeporten", "Garasje", nil)
        ny("Beskjære hekken", "Hage", nil)
        ny("Besøke Vikingskipshuset", "Museer", nil)
        ny("Gå til fossen", "Ut på tur", i.pluss(8))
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

#if DEBUG
extension Demo {
    static func glimtAIKlient() -> GlimtAISimulert {
        return GlimtAISimulert { k in
            try await Task.sleep(for: .milliseconds(300))
            let refs = k.oppgaver.compactMap(\.ref)
            switch k.handling {
            case .tolk: return GlimtAISvar(nye: [.init(tittel: "Kjøp melk"), .init(tittel: "Hent pakke")])
            case .del_opp: return GlimtAISvar(nye: [.init(tittel: "Test", deler: ["Finn frem", "Pakk", "Sjekk"])])
            case .planlegg:
                guard let ref = refs.first else { throw GlimtAIFeil.svar }
                return GlimtAISvar(endringer: [.init(ref: ref, dag: GlimtAIKall.iso(Dag.idag.pluss(1)), minutt: nil, grunn: "Kan vente")], rekkefolge: Array(refs.reversed()), svar: "Start med det viktigste.")
            case .spor: return GlimtAISvar(svar: "Se oppgaven under.", kilder: Array(refs.prefix(1)))
            }
        }
    }
}
#endif
