import Foundation
import SwiftData

nonisolated enum Fellesomraade {
    static let gruppe = "group.no.kristo.skjold.huske"
    static let widgetFullfoert = "widgetFullfoert"
    /// Mangler når appen er signert uten deling. Da lagres alt i appens eget område, og widgetene er ikke med.
    static let mappe = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: gruppe)

    /// Flytter oppgaver og valg fra appens eget område første gang delingen finnes.
    static func flytt(fra gammel: URL, til ny: URL, valgFra: UserDefaults, valgTil: UserDefaults) throws {
        let fil = FileManager.default
        guard fil.fileExists(atPath: gammel.path), !fil.fileExists(atPath: ny.path) else { return }
        // Hovedfilen kopieres sist, så et avbrudd gir et nytt forsøk neste gang.
        for hale in ["-wal", "-shm", ""] {
            let a = URL(filePath: gammel.path + hale), b = URL(filePath: ny.path + hale)
            guard fil.fileExists(atPath: a.path) else { continue }
            try? fil.removeItem(at: b)
            try fil.copyItem(at: a, to: b)
        }
        for n in Nokkel.alle { if let v = valgFra.object(forKey: n) { valgTil.set(v, forKey: n) } }
        for hale in ["", "-wal", "-shm"] { try? fil.removeItem(at: URL(filePath: gammel.path + hale)) }
    }
}

nonisolated extension UserDefaults {
    /// Delt mellom app og widget.
    static var felles: UserDefaults { Fellesomraade.mappe == nil ? .standard : UserDefaults(suiteName: Fellesomraade.gruppe) ?? .standard }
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
    static let alle = [tema, varsler, vanligVarsel, heldag, merke, haptikk, mandag, sveip, standardliste, introVist]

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
        } else {
            let fil = FileManager.default, navn = "Snart.store"
            try fil.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
            let egen = URL.applicationSupportDirectory.appending(path: navn)
            let delt = Fellesomraade.mappe?.appending(path: navn)
            if let delt { try Fellesomraade.flytt(fra: egen, til: delt, valgFra: .standard, valgTil: .felles) }
            oppsett = ModelConfiguration(schema: skjema, url: delt ?? egen, cloudKitDatabase: .none)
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
