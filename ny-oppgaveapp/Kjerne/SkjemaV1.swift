import Foundation
import SwiftData

/// Skjemaet i versjon 6.0.0. Det er i bruk på telefoner og skal aldri endres.
enum SkjemaV1: VersionedSchema {
    static var versionIdentifier: Schema.Version { Schema.Version(1, 0, 0) }
    static var models: [any PersistentModel.Type] {
        [Oppgave.self, Deloppgave.self, Bilde.self, Etikett.self, Liste.self, Seksjon.self, Smartliste.self]
    }

    @Model
    final class Oppgave {
        var id: UUID = UUID()
        var tittel: String = ""
        var notat: String = ""
        var lenke: String = ""
        var dagTall: Int?
        var minutt: Int?
        var ankerDag: Int?
        var varselFoer: Int?
        var gjentakelseRaa: String?
        var prioritet: Int = 0
        var flagget: Bool = false
        var fullfoert: Date?
        var opprettet: Date = Date.now
        var rekkefoelge: Double = 0
        var antallUtsatt: Int = 0
        var slettet: Date?

        var liste: Liste?
        var seksjon: Seksjon?
        @Relationship(deleteRule: .cascade, inverse: \Deloppgave.oppgave) var deloppgaver: [Deloppgave]?
        @Relationship(deleteRule: .cascade, inverse: \Bilde.oppgave) var bilder: [Bilde]?
        @Relationship(deleteRule: .nullify, inverse: \Etikett.oppgaver) var etiketter: [Etikett]?

        init() {}
    }

    @Model
    final class Deloppgave {
        var id: UUID = UUID()
        var tittel: String = ""
        var fullfoert: Bool = false
        var rekkefoelge: Double = 0
        var oppgave: Oppgave?

        init() {}
    }

    @Model
    final class Bilde {
        var id: UUID = UUID()
        var rekkefoelge: Double = 0
        @Attribute(.externalStorage) var data: Data = Data()
        var oppgave: Oppgave?

        init() {}
    }

    @Model
    final class Etikett {
        var id: UUID = UUID()
        var navn: String = ""
        var oppgaver: [Oppgave]?

        init() {}
    }

    @Model
    final class Liste {
        var id: UUID = UUID()
        var navn: String = ""
        var ikon: String = "list.bullet"
        var rekkefoelge: Double = 0
        var erInnboks: Bool = false
        var sorteringRaa: String = "manuell"
        var kolonner: Bool = false
        var visFullfoerte: Bool = false
        var slettet: Date?
        @Relationship(deleteRule: .cascade, inverse: \Oppgave.liste) var oppgaver: [Oppgave]?
        @Relationship(deleteRule: .cascade, inverse: \Seksjon.liste) var seksjoner: [Seksjon]?

        init() {}
    }

    @Model
    final class Seksjon {
        var id: UUID = UUID()
        var navn: String = ""
        var rekkefoelge: Double = 0
        var lukket: Bool = false
        var liste: Liste?
        @Relationship(deleteRule: .nullify, inverse: \Oppgave.seksjon) var oppgaver: [Oppgave]?

        init() {}
    }

    @Model
    final class Smartliste {
        var id: UUID = UUID()
        var navn: String = ""
        var rekkefoelge: Double = 0
        var reglerData: Data = Data()

        init() {}
    }
}
