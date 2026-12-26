import Foundation
import SwiftData

nonisolated enum Fellesomraade {
    static let gruppe = "group.no.kristo.skjold.huske"
    /// Mangler når appen er signert uten deling. Da lagres alt i appens eget område, og widgetene er ikke med.
    static let mappe = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: gruppe)

    // TestFlight uten widget har allerede hele databasen, inkludert eksterne bilder.
    // Et eksisterende delt lager fra eldre utviklerbygg brukes bare hvis det er eneste lager.
    static let egen = URL.applicationSupportDirectory.appending(path: "Snart.store")
    static let delt = mappe?.appending(path: "Snart.store")
    static func velg(egen: URL, delt: URL?) -> URL {
        let fil = FileManager.default
        if !fil.fileExists(atPath: egen.path), let delt, fil.fileExists(atPath: delt.path) { return delt }
        return egen
    }
    static let valgt = velg(egen: egen, delt: delt)
    static let harToLagre = FileManager.default.fileExists(atPath: egen.path)
        && (delt.map { FileManager.default.fileExists(atPath: $0.path) } ?? false)
}

nonisolated extension UserDefaults {
    #if DEBUG
    private static let demonavn = "HuskeDemo-" + UUID().uuidString
    #endif

    static var felles: UserDefaults {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-demo"), let demovalg = UserDefaults(suiteName: demonavn) { return demovalg }
        #endif
        if Fellesomraade.valgt == Fellesomraade.egen { return .standard }
        return UserDefaults(suiteName: Fellesomraade.gruppe) ?? .standard
    }
}

nonisolated enum Nokkel {
    static let tema = "tema"
    static let varsler = "varsler"
    static let vanligVarsel = "vanligVarsel"
    static let heldag = "heldag"
    static let merke = "merke"
    static let haptikk = "haptikk"
    static let mandag = "mandag"
    static let standardliste = "standardliste"
    static let introVist = "introVist"
    static let alle = [tema, varsler, vanligVarsel, heldag, merke, haptikk, mandag, standardliste, introVist]

    static func registrer() {
        UserDefaults.felles.register(defaults: [
            varsler: true, vanligVarsel: 0, heldag: 540, merke: true,
            haptikk: true, mandag: true, tema: "system",
        ])
        // Sveip er alltid Slett. Valget fra tidligere versjoner fjernes.
        UserDefaults.felles.removeObject(forKey: "sveip")
    }
}

@MainActor
enum Lager {
    static func lag(iMinnet: Bool = false, filURL: URL? = nil) throws -> ModelContainer {
        let skjema = Schema(versionedSchema: SkjemaV2.self)
        let oppsett: ModelConfiguration
        if iMinnet {
            oppsett = ModelConfiguration(schema: skjema, isStoredInMemoryOnly: true, cloudKitDatabase: .none)
        } else {
            let url = filURL ?? Fellesomraade.valgt
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            oppsett = ModelConfiguration(schema: skjema, url: url, cloudKitDatabase: .none)
        }
        return try ModelContainer(for: skjema, migrationPlan: Skjemaplan.self, configurations: oppsett)
    }

    /// Hver konto har sitt eget lager ved siden av gjestelageret.
    static func kontofil(_ konto: String) -> URL {
        URL.applicationSupportDirectory.appending(path: "Konto/\(konto).store")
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
        for m in (try? kontekst.fetch(FetchDescriptor<Mappe>(predicate: #Predicate { $0.slettet != nil }))) ?? [] {
            kontekst.delete(m)
        }
        for e in (try? kontekst.fetch(FetchDescriptor<Etikett>())) ?? [] where (e.oppgaver ?? []).isEmpty {
            kontekst.delete(e)
        }
        try? kontekst.save()
    }
}
