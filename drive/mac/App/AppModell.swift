import AppKit
import DriveKjerne
import FileProvider
import Foundation
import ServiceManagement

/// Domenet i Finder («Skjold Drive» under Steder).
enum Domene {
    static let domene = NSFileProviderDomain(identifier: NSFileProviderDomainIdentifier(rawValue: Felles.domeneId),
                                             displayName: Felles.domeneNavn)

    static var manager: NSFileProviderManager? { NSFileProviderManager(for: domene) }

    static func sjekkAktiv() async throws {
        let liste = try await NSFileProviderManager.domains()
        guard let d = liste.first(where: { $0.identifier == domene.identifier }) else {
            throw NSFileProviderError(.providerNotFound)
        }
        if !d.userEnabled { throw NSFileProviderError(.domainDisabled) }
        if d.isDisconnected { throw NSFileProviderError(.providerNotFound) }
    }

    static func leggTil() async throws {
        let aktive = try await NSFileProviderManager.domains()
        if !aktive.contains(where: { $0.identifier == domene.identifier }) {
            try await NSFileProviderManager.add(domene)
        }
        try await sjekkAktiv()
    }

    /// Fjerner Skjold Drive fra Finder, med de lokale kopiene. Filene på serveren røres ikke.
    static func fjern() async throws {
        try await NSFileProviderManager.remove(domene)
    }

    /// Ber utvidelsen hente endringene fra serveren nå.
    static func vekk() {
        manager?.signalEnumerator(for: .workingSet) { _ in }
    }

    static func mappe() async throws -> URL {
        guard let m = manager else { throw NSFileProviderError(.providerNotFound) }
        return try await m.getUserVisibleURL(for: .rootContainer)
    }
}

/// Tilstanden i appen: kontoen, innloggingen, Finder-domenet og ventingen på endringer fra serveren.
@MainActor
final class AppModell: ObservableObject {
    enum Status: Equatable {
        case utlogget
        case kobler
        case oppdatert
        case frakoblet(String)
        case loggInnIgjen
        case feil(String)

        var tekst: String {
            switch self {
            case .utlogget: return "Ikke logget inn"
            case .kobler: return "Kobler til …"
            case .oppdatert: return "Oppdatert"
            case .frakoblet: return "Får ikke kontakt med serveren"
            case .loggInnIgjen: return "Logg inn på nytt"
            case .feil(let m): return m
            }
        }

        var ok: Bool { self == .oppdatert }
    }

    @Published var konto: Konto?
    @Published var bruker: Bruker?
    @Published var status: Status = .utlogget
    @Published var feil: String?
    @Published var arbeider = false
    @Published var startVedInnlogging = SMAppService.mainApp.status == .enabled

    private var lytter: Task<Void, Never>?

    /// «Nytt i Skjold Drive»: nyhetene arket viser nå (tom = ingen ark). Se Nyheter.swift.
    @Published var nyheter: [Nyhet] = []

    init() {
        konto = Kontolager.les()
        // Logget inn fra før da appen startet = en oppdatering. Ellers regnes alle nyhetene som sett.
        Nyheter.start(varInnlogget: konto != nil)
        if konto != nil, Kontolager.token() != nil {
            status = .kobler
            Task { await startet() }
        }
    }

    var innlogget: Bool { konto != nil }

    /// Viser nyhetene som ikke er sett (etter en oppdatering), eller hele lista («Hva er nytt»).
    func visNyheter(alle: Bool = false) {
        guard innlogget else { return }
        let liste = alle ? Nyheter.alle : Nyheter.usette
        if !liste.isEmpty { nyheter = liste }
    }

    func nyheterFerdig() {
        Nyheter.merkSett(nyheter.map(\.id))
        nyheter = []
    }

    // MARK: Innlogging

    func loggInn(server: String, bruker navn: String, passord: String) async {
        feil = nil
        guard !server.trimmingCharacters(in: .whitespaces).isEmpty else { feil = "Skriv inn adressen til serveren."; return }
        guard !navn.isEmpty, !passord.isEmpty else { feil = "Skriv inn brukernavn og passord."; return }
        arbeider = true
        defer { arbeider = false }
        let api = DriveApi(base: server, enhet: Felles.enhetsnavn)
        do {
            let svar = try await api.loggInn(bruker: navn, passord: passord)
            await ferdig(api, svar)
        } catch {
            feil = melding(error)
        }
    }

    /// Henter oppsettet for «Logg inn med Skjold» og gir adressen nettleservinduet skal åpne.
    func skjoldStart(server: String) async -> (DriveApi, Pkce, URL)? {
        feil = nil
        guard !server.trimmingCharacters(in: .whitespaces).isEmpty else { feil = "Skriv inn adressen til serveren."; return nil }
        let api = DriveApi(base: server, enhet: Felles.enhetsnavn)
        do {
            let o = try await api.skjoldOppsett()
            guard o.enabled else {
                feil = "«Logg inn med Skjold» er ikke slått på for denne serveren. Bruk brukernavn og passord."
                return nil
            }
            let p = Pkce.ny()
            guard let url = p.adresse(o) else { feil = "Fikk ikke laget innloggingsadressen."; return nil }
            return (api, p, url)
        } catch {
            feil = melding(error)
            return nil
        }
    }

    func skjoldFerdig(_ api: DriveApi, _ p: Pkce, svar url: URL) async {
        switch p.lesTilbake(url) {
        case .feil(let m):
            feil = m
        case .kode(let kode):
            arbeider = true
            defer { arbeider = false }
            do {
                let svar = try await api.skjoldApp(kode: kode, verifier: p.verifier, redirectUri: Pkce.redirectUri)
                await ferdig(api, svar)
            } catch {
                feil = melding(error)
            }
        }
    }

    private func ferdig(_ api: DriveApi, _ svar: Innlogging) async {
        var b = svar.user
        if b == nil { b = try? await api.meg() }
        let k = Konto(server: api.base, brukernavn: b?.username ?? "", navn: b?.name ?? "")
        do {
            try Kontolager.lagre(k, token: svar.token)
        } catch {
            feil = melding(error)
            return
        }
        konto = k
        bruker = b
        await startet()
        guard status == .oppdatert else { return }
        visIFinder()
    }

    /// Etter start eller innlogging: sjekk kontoen, vekk utvidelsen og vent på endringer.
    private func finderAv() {
        lytter?.cancel()
        status = .feil("Finder er slått av")
        feil = "Slå på Skjold Drive under Systeminnstillinger → Generelt → Påloggingsobjekter og utvidelser. Trykk så «Synk nå»."
    }

    func startet() async {
        guard let api = Kontolager.api() else { status = .utlogget; return }
        do {
            bruker = try await api.meg()
            // Domenet kan ha blitt fjernet (f.eks. i Systeminnstillinger). Legg det til igjen.
            do {
                try await Domene.leggTil()
            } catch let e as NSFileProviderError where e.code == .domainDisabled {
                finderAv()
                return
            } catch {
                lytter?.cancel()
                status = .feil("Finder er ikke tilkoblet")
                feil = "Fikk ikke lagt til Skjold Drive i Finder. Sjekk filtilbydere i Systeminnstillinger og trykk «Synk nå». " + error.localizedDescription
                return
            }
            feil = nil
            status = .oppdatert
            Domene.vekk()
        } catch ApiFeil.uautorisert {
            status = .loggInnIgjen
            return
        } catch {
            status = .frakoblet(melding(error))
        }
        lytt()
    }

    func loggUt() async {
        lytter?.cancel()
        lytter = nil
        if let api = Kontolager.api() { await api.loggUt() }
        do {
            try await Domene.fjern()
        } catch {
            // Fantes ikke: greit.
        }
        Kontolager.glem()
        konto = nil
        bruker = nil
        status = .utlogget
    }

    // MARK: Endringer fra serveren

    /// Venter på endringer (`/api/changes/wait`, long-poll) og vekker utvidelsen når noe er endret. Utvidelsen selv
    /// kjører bare når systemet trenger den, så det er appen som følger med.
    func lytt() {
        lytter?.cancel()
        lytter = Task { [weak self] in
            var cursor: Int64 = -1
            var pause: UInt64 = 2
            while !Task.isCancelled {
                guard let api = Kontolager.api() else { return }
                do {
                    if cursor < 0 {
                        cursor = try await api.gjeldendeCursor()
                        // Hent også endringer gjort mens Macen var uten nett.
                        Domene.vekk()
                    }
                    let (endret, ny) = try await api.ventPaEndringer(cursor: cursor, timeout: 50)
                    try Task.checkCancellation()
                    if endret || ny != cursor { Domene.vekk() }
                    cursor = ny
                    pause = 2
                    if self?.status != .oppdatert { self?.status = .oppdatert }
                } catch ApiFeil.uautorisert {
                    guard !Task.isCancelled else { return }
                    self?.status = .loggInnIgjen
                    return
                } catch is CancellationError {
                    return
                } catch {
                    guard !Task.isCancelled else { return }
                    self?.status = .frakoblet((error as? LocalizedError)?.errorDescription ?? error.localizedDescription)
                    try? await Task.sleep(nanoseconds: pause * 1_000_000_000)
                    pause = min(pause * 2, 60)
                    cursor = -1
                }
            }
        }
    }

    func synkNa() {
        Domene.vekk()
        Task { await startet() }
    }

    // MARK: Finder og innstillinger

    func visIFinder() {
        Task {
            do {
                try await Domene.sjekkAktiv()
                let url = try await Domene.mappe()
                // getUserVisibleURL gir en sikkerhetsavgrenset URL. Hold tilgangen gjennom åpningen.
                let tilgang = url.startAccessingSecurityScopedResource()
                defer { if tilgang { url.stopAccessingSecurityScopedResource() } }
                let workspace = NSWorkspace.shared
                guard workspace.open(url) || workspace.selectFile(nil, inFileViewerRootedAtPath: url.path) else {
                    feil = "Velg Skjold Drive under Steder i Finder. Hvis mappen mangler, trykk «Synk nå»."
                    return
                }
                feil = nil
            } catch let e as NSFileProviderError where e.code == .domainDisabled {
                finderAv()
            } catch {
                feil = "Fant ikke Skjold Drive i Finder ennå. Prøv igjen om litt."
            }
        }
    }

    var versjon: String {
        let info = Bundle.main.infoDictionary
        let versjon = info?["CFBundleShortVersionString"] as? String ?? "–"
        let bygg = info?["CFBundleVersion"] as? String ?? "–"
        return "Skjold Drive \(versjon) (\(bygg))"
    }

    /// Betaen og Finder-utvidelsen må oppdateres som én signert pakke av TestFlight.
    func oppdater() {
        let workspace = NSWorkspace.shared
        guard let url = workspace.urlForApplication(withBundleIdentifier: "com.apple.TestFlight") else {
            if let butikk = URL(string: "macappstore://apps.apple.com/app/id899247664") {
                workspace.open(butikk)
            }
            return
        }
        Task {
            do {
                _ = try await workspace.openApplication(at: url, configuration: .init())
            } catch {
                feil = "Kunne ikke åpne TestFlight. Åpne TestFlight fra Programmer og velg Skjold Drive."
            }
        }
    }

    func apnePaNett() {
        if let s = konto?.server, let u = URL(string: s) { NSWorkspace.shared.open(u) }
    }

    func settStartVedInnlogging(_ pa: Bool) {
        do {
            if pa { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
        } catch {
            feil = "Fikk ikke endret oppstarten: \(error.localizedDescription)"
        }
        startVedInnlogging = SMAppService.mainApp.status == .enabled
    }

    var lagring: (brukt: Int64, grense: Int64?)? {
        guard let b = bruker, let brukt = b.usedBytes else { return nil }
        return (brukt, b.quotaBytes)
    }

    private func melding(_ e: Error) -> String {
        (e as? LocalizedError)?.errorDescription ?? e.localizedDescription
    }
}
