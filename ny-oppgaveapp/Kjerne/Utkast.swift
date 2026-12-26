import Foundation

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
        var navn = ""
        var mime = "image/jpeg"
        var mangler = false
        static func == (a: Foto, b: Foto) -> Bool { a.id == b.id && a.mangler == b.mangler }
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
}
