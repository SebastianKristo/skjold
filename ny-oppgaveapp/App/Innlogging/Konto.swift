import AuthenticationServices
import Foundation
import Observation
import UIKit

/// Vinduet der brukeren godkjenner. Testene bruker sitt eget.
@MainActor
protocol Nettleservindu: AnyObject {
    /// `lukket` kalles bare når brukeren lukker vinduet selv.
    func vis(_ side: URL, lukket: @escaping @MainActor () -> Void) -> Bool
    /// Åpner en side og gir adressen den sender tilbake til appen. Lukker brukeren vinduet, kastes `avbrutt`.
    func hent(_ side: URL, retur: String) async throws -> URL
    func lukk()
}

/// Systemets eget innloggingsvindu. Passnøkkel, QR-kode, passord og tofaktor skjer her, på siden til Skjold OS eller Skjold Cloud.
@MainActor
final class Systemvindu: NSObject, Nettleservindu, ASWebAuthenticationPresentationContextProviding {
    private var okt: ASWebAuthenticationSession?
    private var svar: CheckedContinuation<URL, any Error>?
    private var nr = 0

    func vis(_ side: URL, lukket: @escaping @MainActor () -> Void) -> Bool {
        // Appen henter tilgangen selv, så vinduet sender aldri noe tilbake.
        let o = ASWebAuthenticationSession(url: side, callback: .customScheme("snart")) { _, _ in
            Task { @MainActor in lukket() }
        }
        o.presentationContextProvider = self
        okt = o
        return o.start()
    }

    func hent(_ side: URL, retur: String) async throws -> URL {
        lukk()
        let skjema = URL(string: retur)?.scheme ?? ""
        return try await withCheckedThrowingContinuation { c in
            svar = c
            nr += 1
            let denne = nr
            // Vinduet deler innloggingen med Safari, så brukeren slipper å logge inn i begge stegene.
            let o = ASWebAuthenticationSession(url: side, callback: .customScheme(skjema)) { @Sendable [weak self] u, feil in
                let lukket = (feil as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                let r: Result<URL, any Error> = u.map { .success($0) } ?? .failure(lukket ? Innloggingsfeil.avbrutt : .ingenKontakt)
                Task { @MainActor in
                    // Et sent svar fra et lukket vindu gjelder ikke det nye.
                    if let self, self.nr == denne { self.ferdig(r) }
                }
            }
            o.presentationContextProvider = self
            okt = o
            if !o.start() { ferdig(.failure(Innloggingsfeil.ingenKontakt)) }
        }
    }

    private func ferdig(_ r: Result<URL, any Error>) {
        let s = svar
        svar = nil
        okt = nil
        s?.resume(with: r)
    }

    func lukk() {
        let o = okt
        ferdig(.failure(Innloggingsfeil.avbrutt))
        o?.cancel()
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scener = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scener.first { $0.activationState == .foregroundActive }?.keyWindow ?? scener.first?.keyWindow ?? ASPresentationAnchor()
    }
}

/// Skjold-kontoen. Skjermene leser tilstanden og kaller funksjonene her. Nettverket ligger i `Tjeneste.swift`.
@MainActor
@Observable
final class Konto {
    enum Tilstand: Equatable { case gjest, starter, venter(kode: String), innlogget }

    static let delt = Konto()

    private(set) var tilstand = Tilstand.gjest
    private(set) var tilgang: Tilgang?
    private(set) var feil: Innloggingsfeil?
    /// Økten er utløpt på serveren. Oppgavene og køen er fortsatt på telefonen.
    var utloept = false
    /// Domenet på telefonen. Det kan være skrevet i en annen Skjold-app.
    private(set) var domene: String

    @ObservationIgnored let nett: Nett
    @ObservationIgnored private let lager: any Tilgangslager
    @ObservationIgnored private let delt: any Domenelager
    @ObservationIgnored private let aktiv: Bool
    @ObservationIgnored private let vindu: any Nettleservindu
    @ObservationIgnored private let valg: UserDefaults
    @ObservationIgnored private let pause: Duration
    /// Godkjenningssiden for koden som vises nå.
    @ObservationIgnored private var side: URL?
    @ObservationIgnored private var vinduAapent = false
    @ObservationIgnored private var jobb: Task<Void, Never>?
    @ObservationIgnored private var forsok = 0
    /// Kalles når brukeren har logget inn eller ut.
    @ObservationIgnored var byttet: (Tilgang?) -> Void = { _ in }

    private static let domenenokkel = Plassholder.delt, klientnokkel = "huske.klient"

    /// En fast ID for denne installasjonen. Den sier ingenting om brukeren.
    let klient: String

    init(lager: any Tilgangslager = Nokkelring(), delt: any Domenelager = Deltdomene(), nett: Nett = Nett(), vindu: any Nettleservindu = Systemvindu(),
         valg: UserDefaults = .standard, pause: Duration = .seconds(1.8), aktiv: Bool = !Demo.aktiv) {
        self.lager = lager
        self.delt = delt
        self.aktiv = aktiv
        self.nett = nett
        self.vindu = vindu
        self.valg = valg
        self.pause = pause
        domene = ""
        if let id = valg.string(forKey: Self.klientnokkel) {
            klient = id
        } else {
            klient = UUID().uuidString.lowercased()
            if aktiv {
                valg.set(klient, forKey: Self.klientnokkel)
                // Nøkkelringen overlever at appen slettes. En ny installasjon starter uten konto.
                _ = lager.slett()
            }
        }
        if aktiv, let t = lager.les() {
            tilgang = t
            tilstand = .innlogget
        }
        // Domenet er kjent før første side tegnes, så feltet aldri blinker.
        lesDomene()
        #if DEBUG
        if Demo.aktiv { domene = Demo.domene ?? "" }
        if Demo.innlogget { tilgang = Demo.tilgang; tilstand = .innlogget; domene = "eksempel.no" }
        #endif
    }

    var innlogget: Bool { tilgang != nil }

    /// Leser domenet ved oppstart, når appen kommer tilbake på skjermen, og etter utlogging, men aldri mens en innlogging pågår.
    /// Det felles domenet kan være byttet i en annen Skjold-app. Det gjelder neste innlogging og logger aldri noen ut.
    func lesDomene() {
        guard aktiv, jobb == nil else { return }
        let eget = tilgang?.domene ?? valg.string(forKey: Self.domenenokkel).flatMap(Domene.tolk)
        let v = Domene.velg(eget: eget, delt: delt.les())
        if let d = v.del { delt.skriv(d) }
        // En utløpt innlogging hører til domenet den kom fra.
        let ny = tilgang?.domene ?? v.domene
        if domene != ny { domene = ny }
    }

    /// Lagrer domenet når det har vist seg å tilhøre Skjold. En skrivefeil havner aldri i de andre appene.
    private func huskDomene(_ d: String) {
        valg.set(d, forKey: Self.domenenokkel)
        delt.skriv(d)
    }

    func tomFeil() { feil = nil }

    /// Starter innloggingen. Flere trykk starter ikke flere.
    func loggInn(_ tekst: String) {
        guard jobb == nil else { return }
        guard let d = Domene.tolk(tekst) else { feil = .ugyldigAdresse; return }
        feil = nil
        domene = d
        #if DEBUG
        if Demo.aktiv { demoinnlogging(); return }
        #endif
        tilstand = .starter
        forsok += 1
        let nr = forsok
        jobb = Task { [weak self] in await self?.kjor(d, nr) }
    }

    #if DEBUG
    private func demoinnlogging() {
        tilstand = .venter(kode: "123456")
    }

    private func demogodkjenning() {
        guard jobb == nil else { return }
        jobb = Task {
            try? await Task.sleep(for: .seconds(1.2))
            guard !Task.isCancelled else { return }
            jobb = nil
            tilgang = Demo.tilgang
            tilstand = .innlogget
        }
    }
    #endif

    private func kjor(_ d: String, _ nr: Int) async {
        let tjeneste = Innloggingstjeneste(nett: nett, pause: pause)
        do {
            // En ny innlogging på samme konto går samme vei som sist.
            let sist = tilgang.flatMap { $0.domene == d ? $0.vei : nil }
            let t: Tilgang
            if sist != .cloud, let s = try await tjeneste.start(d) {
                t = try await paring(s, d, nr, tjeneste)
            } else {
                if sist == .os { throw Innloggingsfeil.ugyldigSvar }
                guard nr == forsok else { return }
                t = try await tjeneste.cloud(d, vindu: { [vindu] side, retur in
                    guard nr == self.forsok, !Task.isCancelled else { throw Innloggingsfeil.avbrutt }
                    return try await vindu.hent(side, retur: retur)
                }, funnet: { if nr == self.forsok { self.huskDomene(d) } })
            }
            guard nr == forsok, !Task.isCancelled else {
                await tjeneste.trekkTilbake(t)
                return
            }
            do { try lager.skriv(t) } catch {
                await tjeneste.trekkTilbake(t)
                throw Innloggingsfeil.lagring
            }
            ferdig()
            tilgang = t
            tilstand = .innlogget
            utloept = false
            byttet(t)
        } catch {
            guard nr == forsok else { return }
            ferdig()
            tilstand = tilgang == nil ? .gjest : .innlogget
            let f = error as? Innloggingsfeil ?? .ingenKontakt
            feil = f == .avbrutt ? nil : f
        }
    }

    /// Paringen hos Skjold OS: vis koden og hent tilgangen når brukeren har skrevet den inn hos Skjold.
    /// Brukeren åpner vinduet selv, for siden der viser ikke koden.
    private func paring(_ s: Innloggingstjeneste.Start, _ d: String, _ nr: Int, _ tjeneste: Innloggingstjeneste) async throws -> Tilgang {
        guard nr == forsok else { throw Innloggingsfeil.avbrutt }
        huskDomene(d)
        side = s.side
        tilstand = .venter(kode: s.kode)
        return try await tjeneste.vent(s, domene: d)
    }

    /// Åpner godkjenningssiden. Lukker brukeren den, vises koden igjen, og siden kan åpnes på nytt.
    func aapneSkjold() {
        #if DEBUG
        if Demo.aktiv { demogodkjenning(); return }
        #endif
        guard case .venter = tilstand, let side, !vinduAapent else { return }
        let nr = forsok
        vinduAapent = vindu.vis(side) { [weak self] in
            if let self, nr == self.forsok { self.vinduAapent = false }
        }
        if !vinduAapent { feil = .ingenKontakt }
    }

    private func ferdig() {
        jobb = nil
        side = nil
        vinduAapent = false
        forsok += 1
        vindu.lukk()
    }

    func avbryt() {
        guard tilstand != .gjest, tilstand != .innlogget else { return }
        jobb?.cancel()
        ferdig()
        tilstand = tilgang == nil ? .gjest : .innlogget
        feil = nil
    }

    /// Sletter alltid tilgangen på telefonen, også uten nett, og prøver å trekke den tilbake der den kom fra.
    @discardableResult
    func loggUt() async -> Bool {
        guard let t = tilgang else { return true }
        jobb?.cancel()
        if jobb != nil { ferdig() }
        let slettet = lager.slett()
        tilgang = nil
        tilstand = .gjest
        utloept = false
        lesDomene()
        byttet(nil)
        if !slettet { feil = .lagring }
        #if DEBUG
        if Demo.aktiv { return true }
        #endif
        return await Innloggingstjeneste(nett: nett).trekkTilbake(t)
    }

    /// Kall til Huske-tjenesten, når brukeren er logget inn.
    var kall: Huskekall? { tilgang?.kall(nett) }
}
