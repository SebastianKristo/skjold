import Foundation
import Observation
import SwiftUI

/* ---------------- Skjold Torden: tilstanden ---------------- */

enum Fane: String, CaseIterable, Identifiable {
    case varsel, forhold, kart, steder
    var id: String { rawValue }
    var tittel: String {
        switch self { case .varsel: return "Varsel"; case .forhold: return "Forhold"; case .kart: return "Kart"; case .steder: return "Søk" }
    }
    var symbol: String {
        switch self { case .varsel: return "sun.max"; case .forhold: return "square.grid.2x2"; case .kart: return "map"; case .steder: return "magnifyingglass" }
    }
}

enum Visning: String, CaseIterable, Identifiable {
    case na, tiDager, tjueEn
    var id: String { rawValue }
    var tittel: String { switch self { case .na: return "Nå"; case .tiDager: return "10 dager"; case .tjueEn: return "21 dager" } }
}

/// Undersidene. De legges på NavigationStack i fanen du står i (systemets tilbakeknapp), og fanelinja står.
enum Underside: Hashable {
    case dagsforlop(String)
    case detaljer
    case sammenlign
}

enum Oppstartstilstand: Equatable {
    case starter
    case server
    case innlogging
    case oppsett
    case klar
}

@MainActor
@Observable
final class TordenStore {
    var tilstand: Oppstartstilstand = .starter
    var oppstart: Oppstart?
    var bruker: Bruker?
    var melding: String?

    var fane: Fane = .varsel
    var visning: Visning = .na
    var underside: Underside?

    var sted: Sted = .oslo
    var mine: [Sted] = []
    var nylige: [Sted] = []
    var oversikt: [OversiktSted] = []
    var apps: [SkjoldApp] = []

    var vaer: Vaer?
    var nowcast: Nowcast?
    var langtid: Langtid?
    var forhold: Forhold?
    var sammenligning: Sammenligning?
    var info: StedInfo?
    /// Værsiden (fanen Varsel → Nå): samme oppsett som i Skjoldlab-appen. nil på eldre servere.
    var vaerside: Vaerside?
    /// Hvorfor værsiden ikke kom (gammel server eller et svar appen ikke forstod). Vises over den gamle Nå-siden.
    var vaersideFeil: String?
    /// «MET mot ECMWF» for uka. Hentes når værsiden vises.
    var ukeSml: UkeSammenligning?
    var ukeSmlFeil: String?

    var laster = false
    var feil: String?
    var toast: String?

    /// Min posisjon: stedet telefonen er på (når brukeren har slått det på).
    var minPosisjon: Sted?
    var folgerPosisjon = false

    var kreditering: [String: Kreditering] { oppstart?.kreditering ?? [:] }
    var erFavoritt: Bool { mine.contains { $0.id == sted.id } }
    var tz: String { vaer?.tz ?? sted.tidssone }

    // ── oppstart og innlogging ───────────────────────────────────────────────

    func start() async {
        guard !Konto.adresse.isEmpty else { tilstand = .server; return }
        do {
            let o: Oppstart = try await TordenAPI.hent("/api/oppstart")
            oppstart = o
            if o.oppsett == true { tilstand = .oppsett; return }
            guard let b = o.bruker else { tilstand = .innlogging; return }
            await innlogget(b)
        } catch {
            melding = (error as? TordenFeil)?.melding
            tilstand = Konto.okt == nil ? .server : .innlogging
        }
    }

    /// Kobler til en ny server. Gir feilteksten, eller nil når det gikk.
    func koble(_ skrevet: String, protokoll: Protokoll, port: String) async -> String? {
        let k = TordenAPI.kandidater(skrevet, protokoll: protokoll, port: port)
        guard !k.isEmpty else { return "Skriv inn adressen til Torden-serveren." }
        guard let funnet = await TordenAPI.finnServer(k) else {
            return "Fant ingen Torden-server på \(TordenAPI.rydd(skrevet)). Sjekk adressen og at serveren kjører."
        }
        Konto.adresse = funnet
        do {
            let o: Oppstart = try await TordenAPI.hent("/api/oppstart")
            oppstart = o
            if let b = o.bruker { await innlogget(b); return nil }
            tilstand = o.oppsett == true ? .oppsett : .innlogging
            return nil
        } catch {
            return (error as? TordenFeil)?.melding ?? "Får ikke kontakt med serveren."
        }
    }

    func loggInn(brukernavn: String, passord: String) async throws {
        let s = try await TordenAPI.send("POST", "/api/logg-inn", ["brukernavn": brukernavn, "passord": passord], som: BrukerSvar.self)
        guard let b = s.bruker else { throw TordenFeil(melding: "Innloggingen feilet.") }
        await innlogget(b)
    }

    func settOpp(navn: String, brukernavn: String, passord: String) async throws {
        let s = try await TordenAPI.send("POST", "/api/oppsett", ["navn": navn, "brukernavn": brukernavn, "passord": passord], som: BrukerSvar.self)
        guard let b = s.bruker else { throw TordenFeil(melding: "Oppsettet feilet.") }
        await innlogget(b)
    }

    // ── «Sett opp med Skjold» på en ny server uten nøkkel ─────────────────────
    // Serveren ber Skjold Cloud om en kode, eieren godkjenner den i nettleseren, og så logger eieren inn med Skjold.
    // Rutene er åpne bare før første bruker finnes og før serveren er koblet.

    func startSkjoldOppsett() async throws -> OppsettKode {
        try await TordenAPI.send("POST", "/api/oppsett/skjold", [:], som: OppsettKode.self)
    }

    func sjekkSkjoldOppsett() async throws -> OppsettKode {
        try await TordenAPI.hent("/api/oppsett/skjold")
    }

    func avbrytSkjoldOppsett() async {
        _ = try? await TordenAPI.send("DELETE", "/api/oppsett/skjold", [:], som: OppsettKode.self)
    }

    /// Henter /api/oppstart på nytt (etter at serveren er koblet til Skjold Cloud).
    func oppdaterOppstart() async {
        if let o: Oppstart = try? await TordenAPI.hent("/api/oppstart") { oppstart = o }
    }

    /// Etter «Logg inn med Skjold»: økten er lagt i Nøkkelringen, så nå hentes brukeren.
    func skjoldFullfort(okt: String) async {
        Konto.okt = okt
        do {
            let s: BrukerSvar = try await TordenAPI.hent("/api/meg")
            if let b = s.bruker { await innlogget(b) }
        } catch {
            melding = (error as? TordenFeil)?.melding
        }
    }

    private func innlogget(_ b: Bruker) async {
        bruker = b
        melding = nil
        if let s: StederSvar = try? await TordenAPI.hent("/api/steder/mine") { mine = s.steder ?? [] }
        sted = b.valg?.sisteSted ?? mine.first ?? .oslo
        tilstand = .klar
        await lastVaer()
        Task { await hentApps() }
    }

    func loggUt() async {
        _ = try? await TordenAPI.send("POST", "/api/logg-ut")
        Konto.okt = nil
        bruker = nil
        vaer = nil; nowcast = nil; langtid = nil; forhold = nil; sammenligning = nil; vaerside = nil; vaersideFeil = nil; ukeSml = nil
        mine = []; nylige = []; oversikt = []
        tilstand = .innlogging
    }

    func byttServer() async {
        if bruker != nil { _ = try? await TordenAPI.send("POST", "/api/logg-ut") }
        Konto.okt = nil
        bruker = nil
        tilstand = .server
    }

    // ── været ───────────────────────────────────────────────────────────────

    func lastVaer() async {
        let s = sted
        laster = true
        feil = nil
        defer { laster = false }
        let q = TordenAPI.koordinater(s)
        async let v: Vaer = TordenAPI.hent("/api/vaer", q)
        async let n: NedborSvar? = try? TordenAPI.hent("/api/nedbor", ["lat": q["lat"]!, "lon": q["lon"]!])
        async let l: Langtid? = try? TordenAPI.hent("/api/langtid", q)
        async let vs: Result<Vaerside, Error> = TordenAPI.prov("/api/vaerside", q)
        do {
            let ny = try await v
            guard s.id == sted.id else { return }
            vaer = ny
            nowcast = (await n)?.nedbor
            langtid = await l
            switch await vs {
            case .success(let side): vaerside = side; vaersideFeil = nil
            case .failure(let f):
                vaerside = nil
                if let t = f as? TordenFeil, t.status == 404 {
                    vaersideFeil = "Torden-serveren er for gammel til den nye værsiden. Oppdater skjold-torden til 0.5.0 eller nyere."
                } else if !(f is CancellationError) {
                    vaersideFeil = "Den nye værsiden kunne ikke vises. " + ((f as? TordenFeil)?.melding ?? f.localizedDescription)
                }
            }
            forhold = nil
            sammenligning = nil
            info = nil
        } catch let f as TordenFeil {
            if f.ikkeInnlogget { tilstand = .innlogging; return }
            feil = f.melding
        } catch is CancellationError {
        } catch {
            feil = "Klarte ikke å hente været."
        }
    }

    /// «MET mot ECMWF» for uka (ECMWF via Open-Meteo). Feilen vises i kortet, ikke som melding.
    func hentUkeSml(tving: Bool = false) async {
        guard tving || ukeSml == nil else { return }
        let s = sted
        do {
            let r: UkeSammenligning = try await TordenAPI.hent("/api/sammenligning/uke", TordenAPI.koordinater(s))
            guard s.id == sted.id else { return }
            if let f = r.feil { ukeSmlFeil = f; ukeSml = nil } else { ukeSml = r; ukeSmlFeil = nil }
        } catch {
            if s.id == sted.id { ukeSmlFeil = (error as? TordenFeil)?.melding ?? "ECMWF svarte ikke." }
        }
    }

    func hentForhold() async {
        guard forhold == nil else { return }
        let s = sted
        if let f: Forhold = try? await TordenAPI.hent("/api/forhold", TordenAPI.koordinater(s)), s.id == sted.id { forhold = f }
    }

    func hentSammenligning() async {
        guard sammenligning == nil else { return }
        let s = sted
        do {
            let r: Sammenligning = try await TordenAPI.hent("/api/sammenligning", TordenAPI.koordinater(s))
            if s.id == sted.id { sammenligning = r }
        } catch {
            vis((error as? TordenFeil)?.melding ?? "Fikk ikke sammenligningen.")
        }
    }

    func hentInfo() async {
        let s = sted
        if let i: StedInfo = try? await TordenAPI.hent("/api/steder/info", TordenAPI.koordinater(s)), s.id == sted.id { info = i }
    }

    // ── steder ──────────────────────────────────────────────────────────────

    func velg(_ s: Sted) {
        var ny = s
        if ny.tz == nil { ny.tz = "Europe/Oslo" }
        sted = ny
        underside = nil
        fane = .varsel
        vaer = nil; nowcast = nil; langtid = nil; forhold = nil; sammenligning = nil; info = nil
        vaerside = nil; ukeSml = nil; ukeSmlFeil = nil
        Task {
            await lastVaer()
            _ = try? await TordenAPI.send("POST", "/api/steder/nylige", TordenAPI.stedKropp(ny))
        }
    }

    func byttFavoritt(_ s: Sted? = nil) async {
        let s = s ?? sted
        do {
            if mine.contains(where: { $0.id == s.id }) {
                try await TordenAPI.send("DELETE", "/api/steder/mine/" + s.id)
                mine.removeAll { $0.id == s.id }
                oversikt.removeAll { $0.sted.id == s.id }
                vis("Fjernet fra Mine steder")
            } else {
                let r = try await TordenAPI.send("POST", "/api/steder/mine", TordenAPI.stedKropp(s), som: StedSvar.self)
                if let ny = r.sted { mine.append(ny) }
                vis("Lagt til i Mine steder")
                Task { await hentOversikt() }
            }
        } catch {
            vis((error as? TordenFeil)?.melding ?? "Det gikk ikke.")
        }
    }

    func giNyttNavn(_ s: Sted, _ navn: String) async {
        do {
            let r = try await TordenAPI.send("PATCH", "/api/steder/mine/" + s.id, ["egetNavn": navn], som: StedSvar.self)
            if let ny = r.sted, let i = mine.firstIndex(where: { $0.id == s.id }) {
                mine[i] = ny
                if sted.id == ny.id { sted.navn = ny.navn; sted.egetNavn = ny.egetNavn }
            }
            await hentOversikt()
        } catch { vis((error as? TordenFeil)?.melding ?? "Det gikk ikke.") }
    }

    func flytt(_ s: Sted, opp: Bool) async {
        guard let i = mine.firstIndex(where: { $0.id == s.id }) else { return }
        let j = opp ? i - 1 : i + 1
        guard mine.indices.contains(j) else { return }
        mine.swapAt(i, j)
        if let r = try? await TordenAPI.send("PUT", "/api/steder/mine/rekkefolge", ["ider": mine.map(\.id)], som: StederSvar.self), let ny = r.steder { mine = ny }
        await hentOversikt()
    }

    func hentOversikt() async {
        if let s: OversiktSvar = try? await TordenAPI.hent("/api/steder/mine/oversikt") { oversikt = s.steder ?? [] }
    }

    func hentNylige() async {
        if let s: StederSvar = try? await TordenAPI.hent("/api/steder/nylige") { nylige = s.steder ?? [] }
    }

    func tomNylige() async {
        _ = try? await TordenAPI.send("DELETE", "/api/steder/nylige")
        nylige = []
    }

    func sok(_ q: String, verden: Bool) async throws -> [Sted] {
        var p = ["q": q]
        if verden { p["verden"] = "1" }
        let s: StederSvar = try await TordenAPI.hent("/api/steder/sok", p)
        return s.steder ?? []
    }

    func stedFor(lat: Double, lon: Double) async -> Sted? {
        let s: StedSvar? = try? await TordenAPI.hent("/api/steder/punkt", ["lat": String(lat), "lon": String(lon)])
        return s?.sted
    }

    func hentApps() async {
        if let a: AppsSvar = try? await TordenAPI.hent("/api/apps") { apps = a.apps ?? [] }
    }

    // ── profil ──────────────────────────────────────────────────────────────

    func endreNavn(_ navn: String) async {
        if let r = try? await TordenAPI.send("PATCH", "/api/meg", ["navn": navn], som: BrukerSvar.self), let b = r.bruker { bruker = b; vis("Lagret") }
    }

    func byttPassord(gammelt: String, nytt: String) async throws {
        try await TordenAPI.send("POST", "/api/meg/passord", ["gammelt": gammelt, "nytt": nytt])
        vis("Passordet er byttet")
    }

    func vis(_ tekst: String) {
        toast = tekst
        let t = tekst
        Task {
            try? await Task.sleep(nanoseconds: 2_800_000_000)
            if toast == t { toast = nil }
        }
    }
}
