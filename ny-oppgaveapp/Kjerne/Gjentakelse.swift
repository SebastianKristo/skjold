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

    /// Neste gang etter `dag`. `anker` er dagen i måneden oppgaven opprinnelig hadde.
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

    /// Neste gang som kommer etter i dag, uten å miste rytmen når fristen er passert.
    func nesteFrist(fra frist: Dag, anker: Int, idag: Dag) -> Dag {
        var d = neste(etter: frist, anker: anker)
        while d <= idag { d = neste(etter: d, anker: anker) }
        return d
    }
}
