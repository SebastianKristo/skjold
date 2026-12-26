import Foundation

/// Et varsel slik det legges inn i systemet.
nonisolated struct Varsel: Equatable, Sendable {
    let id: UUID
    let tittel: String
    let tekst: String
    let tidspunkt: Date
}

nonisolated enum Varselplan {
    /// iOS holder høyst 64 ventende varsler per app.
    static let grense = 60

    static func lag(_ oppgaver: [Oppgave], naa: Date, heldag: Int, kalender: Calendar = .current) -> [Varsel] {
        let alle = oppgaver.compactMap { o -> Varsel? in
            guard !o.erFullfoert, o.slettet == nil, let foer = o.varselFoer, let dag = o.dag,
                  let frist = dag.tidspunkt(minutt: o.minutt ?? heldag, kalender: kalender)
            else { return nil }
            let tid: Date
            if foer == 1440 {
                guard let dagenFoer = dag.pluss(-1).tidspunkt(minutt: o.minutt ?? heldag, kalender: kalender) else { return nil }
                tid = dagenFoer
            } else {
                tid = frist.addingTimeInterval(Double(-foer * 60))
            }
            guard tid > naa else { return nil }
            let naar = Norsk.relativ(dag, idag: Dag(tid, kalender: kalender)) + (o.minutt.map { " kl. " + Norsk.klokke($0) } ?? "")
            return Varsel(id: o.id, tittel: o.tittel, tekst: [naar, o.liste?.navn].compactMap(\.self).joined(separator: ", "), tidspunkt: tid)
        }
        return Array(alle.sorted { $0.tidspunkt < $1.tidspunkt }.prefix(grense))
    }
}
