import Foundation

nonisolated enum Gjentakelse: String, CaseIterable, Codable, Sendable, Identifiable {
    case daglig = "hver dag"
    case hverdager
    case ukentlig = "hver uke"
    case annenhverUke = "annenhver uke"
    case maanedlig = "hver måned"
    case aarlig = "hvert år"

    var id: String { rawValue }
    var navn: String { rawValue.medStorForbokstav }

    /// Navnet i kontrakten mellom klientene og serveren.
    var kode: String {
        switch self {
        case .daglig: "daily"
        case .hverdager: "weekdays"
        case .ukentlig: "weekly"
        case .annenhverUke: "biweekly"
        case .maanedlig: "monthly"
        case .aarlig: "yearly"
        }
    }

    init?(kode: String) {
        guard let g = Self.allCases.first(where: { $0.kode == kode }) else { return nil }
        self = g
    }

    /// Neste gang etter `dag`. `anker` er dagen i måneden det regnes fra.
    func neste(etter dag: Dag, anker: Int) -> Dag {
        switch self {
        case .daglig: return dag.pluss(1)
        case .hverdager:
            var d = dag.pluss(1)
            while d.erHelg { d = d.pluss(1) }
            return d
        case .ukentlig: return dag.pluss(7)
        case .annenhverUke: return dag.pluss(14)
        case .maanedlig: return dag.plussMaaneder(1, anker: anker)
        case .aarlig: return dag.plussMaaneder(12, anker: anker)
        }
    }

    /// Første gang etter i dag, regnet fra fristen. Mangler dagen i måneden, brukes månedens siste.
    /// Dagen huskes ikke videre: 31. januar gir 28. februar, og deretter 28. mars. Likt på alle klienter, se KONTRAKT6.md.
    func nesteFrist(fra frist: Dag, idag: Dag) -> Dag {
        var d = neste(etter: frist, anker: frist.dag)
        while d <= idag { d = neste(etter: d, anker: frist.dag) }
        return d
    }
}
