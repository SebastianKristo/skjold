import CryptoKit
import Foundation

/// ID-er som er like på alle enhetene til brukeren.
nonisolated enum FjernID {
    /// ID-en til neste forekomst av en gjentakelse. To enheter som fullfører samme oppgave, lager derfor samme neste.
    static func neste(_ id: String) -> String {
        SHA256.hash(data: Data(("huske6:" + id).utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
    }

    /// Den lokale ID-en til en post fra serveren. ID-er som ikke er en UUID, får en ny.
    static func lokal(_ s: String) -> UUID {
        if let u = UUID(uuidString: s) { return u }
        let h = Array(s)
        guard h.count == 32, h.allSatisfy({ $0.isHexDigit && $0.isASCII }) else { return UUID() }
        let deler = [0..<8, 8..<12, 12..<16, 16..<20, 20..<32].map { String(h[$0]) }
        return UUID(uuidString: deler.joined(separator: "-")) ?? UUID()
    }

    static func ut(_ fjern: String?, _ id: UUID) -> String { fjern ?? id.uuidString.lowercased() }
}

extension Oppgave { var fjern: String { FjernID.ut(fjernId, id) } }
extension Deloppgave { var fjern: String { FjernID.ut(fjernId, id) } }
extension Bilde { var fjern: String { FjernID.ut(fjernId, id) } }
extension Liste { var fjern: String { FjernID.ut(fjernId, id) } }
extension Seksjon { var fjern: String { FjernID.ut(fjernId, id) } }
extension Smartliste { var fjern: String { FjernID.ut(fjernId, id) } }
extension Mappe { var fjern: String { FjernID.ut(fjernId, id) } }
extension Kommentar { var fjern: String { FjernID.ut(fjernId, id) } }
