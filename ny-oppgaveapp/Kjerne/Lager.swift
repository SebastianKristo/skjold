import Foundation
import SwiftData

nonisolated enum Fellesomraade {
    static let gruppe = "group.no.kristo.skjold.huske"
    static let widgetFullfoert = "widgetFullfoert"
}

nonisolated extension UserDefaults {
    /// Delt mellom app og widget.
    static var felles: UserDefaults { UserDefaults(suiteName: Fellesomraade.gruppe) ?? .standard }
}

nonisolated enum Nokkel {
    static let tema = "tema"
    static let varsler = "varsler"
    static let vanligVarsel = "vanligVarsel"
    static let heldag = "heldag"
    static let merke = "merke"
    static let haptikk = "haptikk"
    static let mandag = "mandag"
    static let sveip = "sveip"
    static let standardliste = "standardliste"
    static let introVist = "introVist"

    static func registrer() {
        UserDefaults.felles.register(defaults: [
            varsler: true, vanligVarsel: 0, heldag: 540, merke: true,
            haptikk: true, mandag: true, sveip: Sveipvalg.utsett.rawValue, tema: "system",
        ])
    }
}

nonisolated enum Sveipvalg: String, CaseIterable, Sendable {
    case utsett, flagg, slett
    var navn: String { rawValue.medStorForbokstav }
}

@MainActor
enum Lager {
    static func lag(iMinnet: Bool = false) throws -> ModelContainer {
        let skjema = Schema(versionedSchema: SkjemaV1.self)
        let oppsett: ModelConfiguration
        if iMinnet {
            oppsett = ModelConfiguration(schema: skjema, isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        } else if let mappe = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Fellesomraade.gruppe) {
            oppsett = ModelConfiguration(schema: skjema, url: mappe.appending(path: "Snart.store"), cloudKitDatabase: .none)
        } else {
            oppsett = ModelConfiguration(schema: skjema, cloudKitDatabase: .none)
        }
        return try ModelContainer(for: skjema, migrationPlan: Skjemaplan.self, configurations: oppsett)
    }

    @discardableResult
    static func innboks(i kontekst: ModelContext) -> Liste {
        let sok = FetchDescriptor<Liste>(predicate: #Predicate { $0.erInnboks })
        if let l = try? kontekst.fetch(sok).first { return l }
        let l = Liste(navn: "Innboks", ikon: "tray", erInnboks: true)
        kontekst.insert(l)
        return l
    }

    /// Fjerner det som ble slettet og ikke angret.
    static func rydd(_ kontekst: ModelContext) {
        for o in (try? kontekst.fetch(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.slettet != nil }))) ?? [] {
            kontekst.delete(o)
        }
        for l in (try? kontekst.fetch(FetchDescriptor<Liste>(predicate: #Predicate { $0.slettet != nil }))) ?? [] {
            kontekst.delete(l)
        }
        for e in (try? kontekst.fetch(FetchDescriptor<Etikett>())) ?? [] where (e.oppgaver ?? []).isEmpty {
            kontekst.delete(e)
        }
        try? kontekst.save()
    }
}
