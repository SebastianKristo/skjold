import Foundation
import SwiftData

// Alle felter har standardverdi og alle relasjoner er valgfrie, slik iCloud krever ved senere synk.

@Model
final class Oppgave {
    var id: UUID = UUID()
    var tittel: String = ""
    var notat: String = ""
    var lenke: String = ""
    var dagTall: Int?
    var minutt: Int?
    /// Dagen i måneden oppgaven opprinnelig hadde. Hindrer at 31. glir til 28.
    var ankerDag: Int?
    /// Minutter før fristen. Uten verdi er varselet av.
    var varselFoer: Int?
    var gjentakelseRaa: String?
    var prioritet: Int = 0
    var flagget: Bool = false
    var fullfoert: Date?
    var opprettet: Date = Date.now
    var rekkefoelge: Double = 0
    var antallUtsatt: Int = 0
    /// Settes ved sletting, så det kan angres. Fjernes for godt neste gang appen starter.
    var slettet: Date?

    var liste: Liste?
    var seksjon: Seksjon?
    @Relationship(deleteRule: .cascade, inverse: \Deloppgave.oppgave) var deloppgaver: [Deloppgave]?
    @Relationship(deleteRule: .cascade, inverse: \Bilde.oppgave) var bilder: [Bilde]?
    @Relationship(deleteRule: .nullify, inverse: \Etikett.oppgaver) var etiketter: [Etikett]?

    init(tittel: String, liste: Liste? = nil) {
        self.tittel = tittel
        self.liste = liste
        rekkefoelge = Date.now.timeIntervalSinceReferenceDate
    }

    var dag: Dag? {
        get { dagTall.map(Dag.init(tall:)) }
        set { dagTall = newValue?.tall }
    }

    var gjentakelse: Gjentakelse? {
        get { gjentakelseRaa.flatMap(Gjentakelse.init(rawValue:)) }
        set { gjentakelseRaa = newValue?.rawValue }
    }

    var erFullfoert: Bool { fullfoert != nil }
    var sorterteDeloppgaver: [Deloppgave] { (deloppgaver ?? []).sorted { $0.rekkefoelge < $1.rekkefoelge } }
    var sorterteBilder: [Bilde] { (bilder ?? []).sorted { $0.rekkefoelge < $1.rekkefoelge } }
    var etikettNavn: [String] { (etiketter ?? []).map(\.navn).sorted() }

    func erForfalt(idag: Dag) -> Bool {
        guard let dag, !erFullfoert else { return false }
        return dag < idag
    }
}

@Model
final class Deloppgave {
    var id: UUID = UUID()
    var tittel: String = ""
    var fullfoert: Bool = false
    var rekkefoelge: Double = 0
    var oppgave: Oppgave?

    init(id: UUID = UUID(), tittel: String, fullfoert: Bool = false, rekkefoelge: Double) {
        self.id = id
        self.tittel = tittel
        self.fullfoert = fullfoert
        self.rekkefoelge = rekkefoelge
    }
}

@Model
final class Bilde {
    var id: UUID = UUID()
    var rekkefoelge: Double = 0
    @Attribute(.externalStorage) var data: Data = Data()
    var oppgave: Oppgave?

    init(id: UUID = UUID(), data: Data, rekkefoelge: Double) {
        self.id = id
        self.data = data
        self.rekkefoelge = rekkefoelge
    }
}

@Model
final class Etikett {
    var id: UUID = UUID()
    var navn: String = ""
    var oppgaver: [Oppgave]?

    init(navn: String) { self.navn = navn }
}

@Model
final class Liste {
    var id: UUID = UUID()
    var navn: String = ""
    var ikon: String = "list.bullet"
    var rekkefoelge: Double = 0
    var erInnboks: Bool = false
    var sorteringRaa: String = Sortering.manuell.rawValue
    var kolonner: Bool = false
    var visFullfoerte: Bool = false
    var slettet: Date?
    @Relationship(deleteRule: .cascade, inverse: \Oppgave.liste) var oppgaver: [Oppgave]?
    @Relationship(deleteRule: .cascade, inverse: \Seksjon.liste) var seksjoner: [Seksjon]?

    init(navn: String, ikon: String, erInnboks: Bool = false) {
        self.navn = navn
        self.ikon = ikon
        self.erInnboks = erInnboks
        rekkefoelge = erInnboks ? 0 : Date.now.timeIntervalSinceReferenceDate
    }

    var sortering: Sortering {
        get { Sortering(rawValue: sorteringRaa) ?? .manuell }
        set { sorteringRaa = newValue.rawValue }
    }

    var sorterteSeksjoner: [Seksjon] { (seksjoner ?? []).sorted { $0.rekkefoelge < $1.rekkefoelge } }
    var synligeOppgaver: [Oppgave] { (oppgaver ?? []).filter { $0.slettet == nil } }
}

@Model
final class Seksjon {
    var id: UUID = UUID()
    var navn: String = ""
    var rekkefoelge: Double = 0
    var lukket: Bool = false
    var liste: Liste?
    @Relationship(deleteRule: .nullify, inverse: \Oppgave.seksjon) var oppgaver: [Oppgave]?

    init(navn: String, rekkefoelge: Double = Date.now.timeIntervalSinceReferenceDate) {
        self.navn = navn
        self.rekkefoelge = rekkefoelge
    }
}

@Model
final class Smartliste {
    var id: UUID = UUID()
    var navn: String = ""
    var rekkefoelge: Double = 0
    var reglerData: Data = Data()

    init(navn: String, regler: SmartRegler) {
        self.navn = navn
        self.regler = regler
        rekkefoelge = Date.now.timeIntervalSinceReferenceDate
    }

    var regler: SmartRegler {
        get { (try? JSONDecoder().decode(SmartRegler.self, from: reglerData)) ?? SmartRegler() }
        set { reglerData = (try? JSONEncoder().encode(newValue)) ?? Data() }
    }
}

enum SkjemaV1: VersionedSchema {
    static var versionIdentifier: Schema.Version { Schema.Version(1, 0, 0) }
    static var models: [any PersistentModel.Type] {
        [Oppgave.self, Deloppgave.self, Bilde.self, Etikett.self, Liste.self, Seksjon.self, Smartliste.self]
    }
}

enum Skjemaplan: SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { [SkjemaV1.self] }
    static var stages: [MigrationStage] { [] }
}
