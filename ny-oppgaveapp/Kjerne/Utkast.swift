import Foundation
import SwiftData

/// Verdiene i skjemaet for en oppgave, uavhengig av databasen.
nonisolated struct Utkast: Equatable, Sendable {
    struct Del: Equatable, Identifiable, Sendable {
        var id = UUID()
        var tittel: String
        var fullfoert = false
    }

    struct Foto: Equatable, Identifiable, Sendable {
        var id = UUID()
        var data: Data
        static func == (a: Foto, b: Foto) -> Bool { a.id == b.id }
    }

    var tittel = ""
    var notat = ""
    var lenke = ""
    var dag: Dag?
    var minutt: Int?
    var gjentakelse: Gjentakelse?
    var varselFoer: Int?
    var prioritet = 0
    var flagget = false
    var listeId: UUID?
    var seksjonId: UUID?
    var etiketter: [String] = []
    var deler: [Del] = []
    var bilder: [Foto] = []

    init() {}

    init(_ o: Oppgave) {
        tittel = o.tittel
        notat = o.notat
        lenke = o.lenke
        dag = o.dag
        minutt = o.minutt
        gjentakelse = o.gjentakelse
        varselFoer = o.varselFoer
        prioritet = o.prioritet
        flagget = o.flagget
        listeId = o.liste?.id
        seksjonId = o.seksjon?.id
        etiketter = o.etikettNavn
        deler = o.sorterteDeloppgaver.map { Del(id: $0.id, tittel: $0.tittel, fullfoert: $0.fullfoert) }
        bilder = o.sorterteBilder.map { Foto(id: $0.id, data: $0.data) }
    }

    /// Holder feltene i samsvar når dato, klokkeslett eller gjentakelse endres.
    mutating func rett(idag: Dag) {
        if minutt != nil || gjentakelse != nil || varselFoer != nil, dag == nil { dag = idag }
    }

    mutating func fjernDato() {
        dag = nil
        minutt = nil
        gjentakelse = nil
        varselFoer = nil
    }

    /// Fyller inn det teksten sier, men lar felter som er endret for hånd være i fred.
    mutating func fyll(fra ny: Tolket, forrige: Tolket, start: Utkast, vanligVarsel: Int?) {
        func bytt<T: Equatable>(_ felt: inout T, _ foer: T, _ naa: T) {
            if felt == foer { felt = naa }
        }
        let gammeltVarsel = forrige.minutt == nil ? start.varselFoer : vanligVarsel
        let nyttVarsel = ny.minutt == nil ? start.varselFoer : vanligVarsel
        bytt(&varselFoer, gammeltVarsel, nyttVarsel)
        bytt(&dag, forrige.dag ?? start.dag, ny.dag ?? start.dag)
        bytt(&minutt, forrige.minutt ?? start.minutt, ny.minutt ?? start.minutt)
        bytt(&gjentakelse, forrige.gjentakelse ?? start.gjentakelse, ny.gjentakelse ?? start.gjentakelse)
        bytt(&prioritet, forrige.prioritet, ny.prioritet)
        let egne = etiketter.filter { !forrige.etiketter.contains($0) || start.etiketter.contains($0) }
        etiketter = Array(Set(egne + ny.etiketter)).sorted()
        tittel = ny.tittel
    }
}

@MainActor
extension Utkast {
    /// Skriver utkastet til oppgaven. En tom tittel beholder den gamle.
    func bruk(paa o: Oppgave, i kontekst: ModelContext) {
        if !tittel.trimmet.isEmpty { o.tittel = tittel }
        if o.notat != notat { o.notat = notat }
        if o.lenke != lenke { o.lenke = lenke }
        if o.dag != dag {
            o.dag = dag
            o.ankerDag = dag?.dag
        }
        if o.minutt != minutt { o.minutt = minutt }
        if o.gjentakelse != gjentakelse { o.gjentakelse = gjentakelse }
        if o.varselFoer != varselFoer { o.varselFoer = varselFoer }
        if o.prioritet != prioritet { o.prioritet = prioritet }
        if o.flagget != flagget { o.flagget = flagget }
        brukListe(paa: o, i: kontekst)
        if o.etikettNavn != etiketter.sorted() {
            o.etiketter = etiketter.map { Self.etikett($0, i: kontekst) }
        }
        brukDeler(paa: o, i: kontekst)
        brukBilder(paa: o, i: kontekst)
    }

    private func brukListe(paa o: Oppgave, i kontekst: ModelContext) {
        if o.liste == nil || o.liste?.id != listeId {
            let id = listeId
            let funnet = id.flatMap { id in
                try? kontekst.fetch(FetchDescriptor<Liste>(predicate: #Predicate { $0.id == id })).first
            }
            o.liste = funnet ?? Lager.innboks(i: kontekst)
        }
        if o.seksjon?.id != seksjonId || o.seksjon?.liste?.id != o.liste?.id {
            o.seksjon = o.liste?.seksjoner?.first { $0.id == seksjonId }
        }
    }

    private func brukDeler(paa o: Oppgave, i kontekst: ModelContext) {
        let gamle = Dictionary((o.deloppgaver ?? []).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let onsket = deler.filter { !$0.tittel.trimmet.isEmpty }
        for (id, d) in gamle where !onsket.contains(where: { $0.id == id }) {
            // Tas ut av relasjonen først, ellers vises den til neste lagring.
            o.deloppgaver?.removeAll { $0.id == id }
            kontekst.delete(d)
        }
        for (i, d) in onsket.enumerated() {
            if let g = gamle[d.id] {
                if g.tittel != d.tittel { g.tittel = d.tittel }
                if g.fullfoert != d.fullfoert { g.fullfoert = d.fullfoert }
                if g.rekkefoelge != Double(i) { g.rekkefoelge = Double(i) }
            } else {
                let n = Deloppgave(id: d.id, tittel: d.tittel, fullfoert: d.fullfoert, rekkefoelge: Double(i))
                kontekst.insert(n)
                n.oppgave = o
            }
        }
    }

    private func brukBilder(paa o: Oppgave, i kontekst: ModelContext) {
        let gamle = o.bilder ?? []
        for g in gamle where !bilder.contains(where: { $0.id == g.id }) {
            o.bilder?.removeAll { $0.id == g.id }
            kontekst.delete(g)
        }
        for (i, b) in bilder.enumerated() where !gamle.contains(where: { $0.id == b.id }) {
            let n = Bilde(id: b.id, data: b.data, rekkefoelge: Double(i))
            kontekst.insert(n)
            n.oppgave = o
        }
    }

    static func etikett(_ navn: String, i kontekst: ModelContext) -> Etikett {
        if let e = try? kontekst.fetch(FetchDescriptor<Etikett>(predicate: #Predicate { $0.navn == navn })).first { return e }
        let e = Etikett(navn: navn)
        kontekst.insert(e)
        return e
    }
}
