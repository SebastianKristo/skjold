import Foundation

/// Et varsel slik det legges inn i systemet.
nonisolated struct Varsel: Equatable, Sendable {
    let id: UUID
    let tittel: String
    let tekst: String
    let tidspunkt: Date
}

/// Et varsel slik det ligger i systemet.
nonisolated struct Planlagt: Equatable, Sendable {
    let id: String
    let tittel: String
    let tekst: String
    /// Uten tidssone følger varselet klokka der telefonen er.
    let deler: DateComponents

    init(id: String, tittel: String, tekst: String, deler: DateComponents) {
        (self.id, self.tittel, self.tekst, self.deler) = (id, tittel, tekst, deler)
    }

    init(_ v: Varsel, kalender: Calendar = .current) {
        self.init(id: v.id.uuidString, tittel: v.tittel, tekst: v.tekst,
                  deler: kalender.dateComponents([.year, .month, .day, .hour, .minute], from: v.tidspunkt))
    }
}

nonisolated enum Varselplan {
    /// Bare det som er endret, skrives. Uendrede varsler røres ikke, så et avbrudd aldri tømmer planen.
    static func endringer(fra gamle: [Planlagt], til ny: [Planlagt]) -> (skriv: [Planlagt], fjern: [String]) {
        let har = Dictionary(gamle.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), oensket = Set(ny.map(\.id))
        return (ny.filter { har[$0.id] != $0 }, gamle.map(\.id).filter { !oensket.contains($0) })
    }

    /// iOS holder høyst 64 ventende varsler per app.
    static let grense = 60

    static func lag(_ oppgaver: [Oppgave], naa: Date, heldag: Int, kalender: Calendar = .current) -> [Varsel] {
        let alle = oppgaver.compactMap { o -> Varsel? in
            guard !o.erFullfoert, o.slettet == nil, let foer = o.varselFoer, let dag = o.dag,
                  let frist = dag.tidspunkt(minutt: o.minutt ?? heldag, kalender: kalender)
            else { return nil }
            var tid: Date
            if foer == 1440 {
                guard let dagenFoer = dag.pluss(-1).tidspunkt(minutt: o.minutt ?? heldag, kalender: kalender) else { return nil }
                tid = dagenFoer
            } else {
                tid = frist.addingTimeInterval(Double(-foer * 60))
            }
            // Utsatt på en annen enhet.
            if let utsatt = o.utsattTil, utsatt > tid { tid = utsatt }
            guard tid > naa else { return nil }
            let naar = Norsk.relativ(dag, idag: Dag(tid, kalender: kalender)) + (o.minutt.map { " kl. " + Norsk.klokke($0) } ?? "")
            return Varsel(id: o.id, tittel: o.tittel, tekst: [naar, o.liste?.navn].compactMap(\.self).joined(separator: ", "), tidspunkt: tid)
        }
        return Array(alle.sorted { $0.tidspunkt < $1.tidspunkt }.prefix(grense))
    }
}
