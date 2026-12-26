import Foundation

/// Reglene for å sveipe bort en oppgave. De er de samme i begge retninger, og de samme som på nettet.
nonisolated enum Sveip {
    enum Slipp: Equatable, Sendable { case lukk, aapne(Double), slett(Double) }

    static let start = 8.0, aapner = 40.0, bredde = 76.0, andel = 0.62
    // Tidene i sekunder: raden glir ut, og resten av listen lukker seg.
    static let ut = 0.170, vent = 0.110, lukking = 0.255

    /// En loddrett bevegelse er alltid rulling.
    static func begynner(_ dx: Double, _ dy: Double) -> Bool { abs(dx) > abs(dy) }

    static func slipp(_ dx: Double, bredde b: Double, avbrutt: Bool) -> Slipp {
        guard !avbrutt, b > 0 else { return .lukk }
        let retning = dx < 0 ? -1.0 : 1.0
        if abs(dx) >= b * andel { return .slett(retning) }
        return abs(dx) >= aapner ? .aapne(retning * bredde) : .lukk
    }
}
