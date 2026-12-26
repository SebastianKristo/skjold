import Foundation
import Observation

/// Glimt følger Skjold-kontoen. Huske-serveren kontrollerer tilgangen og velger modellen, så her er det bare en status.
@MainActor @Observable
final class GlimtAIKonto {
    static let delt = GlimtAIKonto()

    enum Status: String, Decodable, Equatable {
        case paa, ikke_tilgang, ikke_innlogget, frakoblet, mangler_modell, ikke_satt_opp, sjekker

        var tekst: String {
            switch self {
            case .paa: "På"
            case .ikke_tilgang: "Ingen tilgang"
            case .ikke_innlogget: "Krever innlogging"
            case .frakoblet: "Ikke tilgjengelig nå"
            case .mangler_modell: "Mangler modell"
            case .ikke_satt_opp: "Ikke satt opp"
            case .sjekker: "Sjekker"
            }
        }

        var forklaring: String {
            switch self {
            case .paa: "Aktiv via Skjold OS"
            case .ikke_tilgang: "Kontoen din har ikke tilgang til Glimt. Den som eier serveren, kan gi deg det i Skjold OS."
            case .ikke_innlogget: "Logg inn med Skjold for å bruke Glimt."
            case .frakoblet: "Får ikke kontakt med Glimt akkurat nå. Huske prøver igjen av seg selv."
            case .mangler_modell: "Glimt mangler en modell på serveren. Huske prøver igjen av seg selv."
            case .ikke_satt_opp: "Glimt er ikke satt opp på serveren din."
            case .sjekker: "Sjekker om Glimt er klar."
            }
        }

        var proverIgjen: Bool { self == .frakoblet || self == .mangler_modell }
    }

    private(set) var status = Status.ikke_innlogget
    /// Åpne forslag blir stående selv om statusen endres mens brukeren leser.
    var aapneArk = 0
    /// Øker når kontoen byttes. Svar fra den forrige kontoen forkastes.
    private(set) var runde = 0
    @ObservationIgnored private var jobb: Task<Void, Never>?
    @ObservationIgnored private let kall: @MainActor () -> Huskekall?
    @ObservationIgnored private let vent: (Int) -> Duration

    /// Testene setter inn sitt eget kall og kortere pauser.
    init(kall: @escaping @MainActor () -> Huskekall? = { Konto.delt.kall }, vent: @escaping (Int) -> Duration = GlimtAIKonto.pause) {
        self.kall = kall
        self.vent = vent
        #if DEBUG
        if simulert { status = Demo.glimtAv ? .ikke_innlogget : .paa }
        #endif
    }

    /// 30 sekunder, og så dobbelt så lenge for hvert forsøk, høyst fem minutter.
    nonisolated static func pause(_ forsok: Int) -> Duration { .seconds(min(300, 30 * (1 << min(forsok, 4)))) }

    var visHandlinger: Bool { status == .paa || aapneArk > 0 }

    var simulert: Bool {
        #if DEBUG
        Demo.aktiv
        #else
        false
        #endif
    }

    /// Ved åpning, etter innlogging og når nettet kommer tilbake.
    func oppdater() {
        guard !simulert else { return }
        jobb?.cancel()
        guard let k = kall() else { status = .ikke_innlogget; return }
        if status != .paa { status = .sjekker }
        let nr = runde
        jobb = Task { [weak self, vent] in
            var forsok = 0
            while !Task.isCancelled {
                let ny = await Self.hent(k)
                guard let self, !Task.isCancelled, nr == self.runde else { return }
                self.status = ny
                guard ny.proverIgjen else { return }
                try? await Task.sleep(for: vent(forsok))
                forsok += 1
            }
        }
    }

    /// Kontoen er byttet eller logget ut.
    func nullstill() {
        guard !simulert else { return }
        runde += 1
        jobb?.cancel()
        status = .ikke_innlogget
        oppdater()
    }

    private static func hent(_ k: Huskekall) async -> Status {
        struct Svar: Decodable { let status: String }
        do {
            let data = try await k.send(Plassholder.glimt, frist: 15)
            guard let s = try? JSONDecoder().decode(Svar.self, from: data) else { return .frakoblet }
            return Status(rawValue: s.status) ?? .frakoblet
        } catch {
            return switch error as? Tjenestefeil {
            case .utloept: .ikke_innlogget
            case .nektet: .ikke_tilgang
            case .mangler: .ikke_satt_opp
            default: .frakoblet
            }
        }
    }

    /// Ber om et forslag. Et svar som kommer etter utlogging eller kontobytte, forkastes.
    func forslag(_ k: GlimtAIKall) async throws -> GlimtAISvar {
        #if DEBUG
        if simulert { return try await Demo.glimtAIKlient().forslag(k) }
        #endif
        guard let tjeneste = kall() else { throw GlimtAIFeil.tilgang }
        let nr = runde
        do {
            let svar = try await GlimtAITjeneste(kall: tjeneste).forslag(k)
            try Task.checkCancellation()
            guard nr == runde else { throw CancellationError() }
            return svar
        } catch {
            guard nr == runde else { throw CancellationError() }
            if let f = error as? GlimtAIFeil, [.tilgang, .modell, .nett].contains(f) { oppdater() }
            throw error
        }
    }
}

/// Sender forespørselen til Huske-serveren og leser svaret mens det kommer.
struct GlimtAITjeneste: GlimtAI {
    let kall: Huskekall

    func forslag(_ k: GlimtAIKall) async throws -> GlimtAISvar {
        let kropp = try k.data()
        do {
            var svar: GlimtAISvar?
            for try await l in kall.linjer(Plassholder.glimt, kropp: kropp, frist: 90) {
                if let s = try Self.les(l) { svar = s; break }
            }
            guard let svar else { throw GlimtAIFeil.nett }
            return try svar.sjekk(k)
        } catch let e as Tjenestefeil {
            throw switch e {
            case .utloept, .nektet: GlimtAIFeil.tilgang
            case .mangler, .status(503, _): GlimtAIFeil.modell
            case .status(429, _): GlimtAIFeil.opptatt
            case .status(413, _): GlimtAIFeil.stor
            case .status(400, _), .status(422, _): GlimtAIFeil.svar
            case .status(504, _): GlimtAIFeil.tid
            case .nett, .status: GlimtAIFeil.nett
            }
        }
    }

    /// Én linje i strømmen. nil betyr at Glimt fortsatt arbeider.
    static func les(_ linje: String) throws -> GlimtAISvar? {
        struct Linje: Decodable { let type: String; var svar: GlimtAISvar?; var kode: String? }
        if linje.trimmet.isEmpty { return nil }
        guard linje.utf8.count <= 131_072, let l = try? JSONDecoder().decode(Linje.self, from: Data(linje.utf8)) else { throw GlimtAIFeil.svar }
        switch l.type {
        case "svar":
            guard let s = l.svar else { throw GlimtAIFeil.svar }
            return s
        case "feil": throw l.kode.flatMap(GlimtAIFeil.init(rawValue:)) ?? .svar
        default: return nil
        }
    }
}
