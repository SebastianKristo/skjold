import Foundation
import SwiftData

nonisolated enum Prioritet {
    static let navn = ["Ingen", "Lav", "Middels", "Høy"]
    static func tekst(_ p: Int) -> String { navn[max(0, min(3, p))] }
}

nonisolated enum Varseltid {
    static let valg = [0, 10, 30, 60, 1440]
    static func tekst(_ v: Int?) -> String {
        switch v {
        case nil: "Av"
        case 0: "Når det skjer"
        case 60: "1 time før"
        case 1440: "1 dag før"
        case let v?: "\(v) min før"
        }
    }
}

nonisolated enum Sortering: String, CaseIterable, Codable, Sendable {
    case manuell, frist, prioritet, navn, nyeste

    var navnet: String {
        switch self {
        case .manuell: "Egen rekkefølge"
        case .frist: "Frist"
        case .prioritet: "Prioritet"
        case .navn: "Navn"
        case .nyeste: "Sist lagt til"
        }
    }
}

nonisolated struct SmartRegler: Codable, Equatable, Sendable {
    var etikett: String?
    var minstePrioritet = 0
    var flagget = false
    var nesteSjuDager = false

    var beskrivelse: String {
        var d: [String] = []
        if let etikett { d.append("#\(etikett)") }
        if minstePrioritet > 0 { d.append("\(Prioritet.tekst(minstePrioritet).lowercased()) prioritet eller mer") }
        if flagget { d.append("flagget") }
        if nesteSjuDager { d.append("neste sju dager") }
        return d.isEmpty ? "Alle åpne oppgaver" : d.joined(separator: " og ").medStorForbokstav
    }

    func passer(_ o: Oppgave, idag: Dag) -> Bool {
        guard !o.erFullfoert else { return false }
        if let etikett, !o.etikettNavn.contains(etikett) { return false }
        if o.prioritet < minstePrioritet { return false }
        if flagget && !o.flagget { return false }
        if nesteSjuDager {
            guard let d = o.dag, (0..<7).contains(idag.dagerTil(d)) else { return false }
        }
        return true
    }
}

nonisolated enum FastVisning: String, CaseIterable, Hashable, Sendable {
    case idag, planlagt, alle, flagget, fullfoert

    var navn: String {
        switch self {
        case .idag: "I dag"
        case .planlagt: "Planlagt"
        case .alle: "Alle"
        case .flagget: "Flagget"
        case .fullfoert: "Fullført"
        }
    }

    var ikon: String {
        switch self {
        case .idag: "sun.max"
        case .planlagt: "calendar"
        case .alle: "tray"
        case .flagget: "flag"
        case .fullfoert: "checkmark"
        }
    }

    func passer(_ o: Oppgave, idag: Dag) -> Bool {
        switch self {
        case .idag: !o.erFullfoert && (o.dag.map { $0 <= idag } ?? false)
        case .planlagt: !o.erFullfoert && o.dag != nil
        case .alle: !o.erFullfoert
        case .flagget: !o.erFullfoert && o.flagget
        case .fullfoert: o.erFullfoert
        }
    }
}

nonisolated enum Sokefilter: String, CaseIterable, Sendable {
    case forfalt, prioritert, flagget, utenDato, notat, fullfoert

    var navn: String {
        switch self {
        case .forfalt: "Over fristen"
        case .prioritert: "Prioritert"
        case .flagget: "Flagget"
        case .utenDato: "Uten dato"
        case .notat: "Med notat"
        case .fullfoert: "Fullført"
        }
    }

    var ikon: String {
        switch self {
        case .forfalt: "clock"
        case .prioritert: "exclamationmark"
        case .flagget: "flag"
        case .utenDato: "calendar"
        case .notat: "note.text"
        case .fullfoert: "checkmark"
        }
    }

    func passer(_ o: Oppgave, idag: Dag) -> Bool {
        if self == .fullfoert { return o.erFullfoert }
        guard !o.erFullfoert else { return false }
        return switch self {
        case .forfalt: o.erForfalt(idag: idag)
        case .prioritert: o.prioritet > 0
        case .flagget: o.flagget
        case .utenDato: o.dag == nil
        case .notat: !o.notat.isEmpty
        case .fullfoert: true
        }
    }
}

enum Rekkefoelge {
    static func frist(_ a: Oppgave, _ b: Oppgave) -> Bool {
        let x = (a.dagTall ?? .max, a.minutt ?? .max), y = (b.dagTall ?? .max, b.minutt ?? .max)
        return x == y ? a.rekkefoelge < b.rekkefoelge : x < y
    }
}

extension Array where Element == Oppgave {
    func sortert(_ s: Sortering) -> [Oppgave] {
        switch s {
        case .manuell: sorted { $0.rekkefoelge < $1.rekkefoelge }
        case .frist: sorted(by: Rekkefoelge.frist)
        case .prioritet: sorted { $0.prioritet == $1.prioritet ? Rekkefoelge.frist($0, $1) : $0.prioritet > $1.prioritet }
        case .navn: sorted { $0.tittel.localizedStandardCompare($1.tittel) == .orderedAscending }
        case .nyeste: sorted { $0.opprettet > $1.opprettet }
        }
    }

    func soek(_ tekst: String, filter: Sokefilter?, idag: Dag) -> [Oppgave] {
        let q = tekst.trimmet
        guard !q.isEmpty || filter != nil else { return [] }
        return self.filter { o in
            if let filter, !filter.passer(o, idag: idag) { return false }
            guard !q.isEmpty else { return true }
            let felt = [o.tittel, o.notat, o.lenke, o.liste?.navn ?? "", o.liste?.mappe?.navn ?? ""]
                + o.etikettNavn.map { "#" + $0 }
                + (o.deloppgaver ?? []).map(\.tittel)
            return felt.contains { $0.localizedCaseInsensitiveContains(q) }
        }
        .sorted { $0.erFullfoert == $1.erFullfoert ? Rekkefoelge.frist($0, $1) : !$0.erFullfoert }
    }
}

extension Oppgave {
    /// Neste forekomst eksisterer allerede. Den gjenåpnede blir en enkeltoppgave.
    func aapneIgjen() {
        guard erFullfoert else { return }
        fullfoert = nil
        gjentakelse = nil
    }

    /// Fullfører oppgaven og lager neste hvis den gjentas.
    @discardableResult
    func fullfoer(naa: Date = .now, i kontekst: ModelContext) -> Oppgave? {
        guard slettet == nil, fullfoert == nil else { return nil }
        fullfoert = naa
        guard let gjentakelse else { return nil }
        let idag = Dag(naa), frist = dag ?? idag
        let nesteId = FjernID.neste(fjern), lokal = FjernID.lokal(nesteId)
        // Den kan alt være laget på en annen enhet.
        if let finnes = try? kontekst.fetchCount(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.id == lokal })), finnes > 0 { return nil }
        let ny = kopi(i: kontekst)
        ny.id = lokal
        ny.fjernId = nesteId
        for (gammel, d) in zip(sorterteDeloppgaver, ny.sorterteDeloppgaver) { d.fjernId = gammel.fjern }
        for (gammel, b) in zip(sorterteBilder, ny.sorterteBilder) { b.fjernId = FjernID.neste(gammel.fjern) }
        ny.dag = gjentakelse.nesteFrist(fra: frist, idag: idag)
        ny.ankerDag = ny.dag?.dag
        ny.rekkefoelge = rekkefoelge
        ny.deloppgaver?.forEach { $0.fullfoert = false }
        return ny
    }

    func kopi(i kontekst: ModelContext) -> Oppgave {
        let n = Oppgave(tittel: tittel)
        kontekst.insert(n)
        n.notat = notat
        n.lenke = lenke
        n.dagTall = dagTall
        n.minutt = minutt
        n.ankerDag = ankerDag
        n.varselFoer = varselFoer
        n.gjentakelseRaa = gjentakelseRaa
        n.prioritet = prioritet
        n.flagget = flagget
        n.rekkefoelge = rekkefoelge + 0.001
        n.liste = liste
        n.seksjon = seksjon
        n.etiketter = etiketter
        n.deloppgaver = sorterteDeloppgaver.map {
            Deloppgave(tittel: $0.tittel, fullfoert: $0.fullfoert, rekkefoelge: $0.rekkefoelge)
        }
        // Et vedlegg som ikke er lastet ned, kan ikke kopieres.
        n.bilder = sorterteBilder.filter { !$0.mangler }.map {
            let b = Bilde(data: $0.data, rekkefoelge: $0.rekkefoelge)
            (b.navn, b.mime, b.stoerrelse) = ($0.navn, $0.mime, $0.stoerrelse)
            return b
        }
        return n
    }
}
