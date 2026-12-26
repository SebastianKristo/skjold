import Foundation

/// Del kun visningsdata. Widgeten skal aldri åpne eller opprette oppgavelageret.
nonisolated struct Widgetrad: Codable, Sendable {
    let id: UUID
    let tittel: String
    let dag: Dag
    let minutt: Int?
}

nonisolated struct Widgetdata: Codable, Sendable {
    let gyldigTil: Dag
    let rader: [Widgetrad]
    let ferdige: [Int: Int]

    @MainActor static func publiser(_ alle: [Oppgave], i mappe: URL, idag: Dag = .idag) throws {
        let grense = idag.pluss(7)
        let utvalg = alle.filter { $0.slettet == nil && $0.dag != nil }
        let rader = utvalg.filter { !$0.erFullfoert }.sortert(.frist).compactMap { o -> Widgetrad? in
            guard let dag = o.dag, dag <= grense else { return nil }
            return Widgetrad(id: o.id, tittel: o.tittel, dag: dag, minutt: o.minutt)
        }
        var antall: [Int: Int] = [:]
        for o in utvalg {
            guard let ferdig = o.fullfoert, let dag = o.dag else { continue }
            for d in Set([Dag(ferdig), dag]) where d >= idag && d <= grense {
                antall[d.tall, default: 0] += 1
            }
        }
        let data = Widgetdata(gyldigTil: grense, rader: rader, ferdige: antall)
        try JSONEncoder().encode(data).write(to: mappe.appending(path: "oversikt.json"), options: .atomic)
    }

    static func les(i mappe: URL) throws -> Self {
        try JSONDecoder().decode(Self.self, from: Data(contentsOf: mappe.appending(path: "oversikt.json")))
    }
}

/// En uforanderlig fil per trykk hindrer at samtidige trykk overskriver hverandre.
nonisolated struct Widgettrykk: Codable, Sendable {
    let id: UUID
    let tidspunkt: Date

    func leggTil(i mappe: URL) throws {
        let fil = mappe.appending(path: UUID().uuidString + ".husketrykk")
        try JSONEncoder().encode(self).write(to: fil, options: .atomic)
    }

    static func hent(i mappe: URL) throws -> [(fil: URL, trykk: Self)] {
        let filer = try FileManager.default.contentsOfDirectory(at: mappe, includingPropertiesForKeys: nil)
        var resultat: [(fil: URL, trykk: Self)] = []
        for fil in filer where fil.pathExtension == "husketrykk" {
            let trykk = try JSONDecoder().decode(Self.self, from: Data(contentsOf: fil))
            resultat.append((fil, trykk))
        }
        return resultat.sorted { $0.trykk.tidspunkt < $1.trykk.tidspunkt }
    }
}
