import Foundation

/* ---------------- Skjold Torden: modellene fra API-et ---------------- */
// Speiler svarene i torden/docs/KONTRAKT.md. Nesten alt er valgfritt, så et felt som mangler eller er null aldri stopper
// hele svaret. Tider er millisekunder siden 1970 (UTC). Datoer er «ÅÅÅÅ-MM-DD» i stedets tidssone.

struct Kreditering: Codable, Hashable {
    var tekst: String?
    var lisens: String?
    var lenke: String?
}

struct Valg: Codable, Equatable {
    var tema: String?
    var varselvisning: String?
    var sisteSted: Sted?
}

struct Bruker: Codable, Equatable {
    var id: String
    var brukernavn: String?
    var navn: String?
    var rolle: String?
    var epost: String?
    var bilde: String?
    var skjold: Bool?
    var harPassord: Bool?
    var valg: Valg?
    var via: String?

    var visningsnavn: String { (navn?.isEmpty == false ? navn : brukernavn) ?? "Deg" }
    var erAdmin: Bool { rolle == "admin" }
}

struct BrukerSvar: Codable { var bruker: Bruker? }

struct Oppstart: Codable {
    var oppsett: Bool?
    var skjold: Bool?
    var skjoldApp: Bool?
    /// Ny server uten kobling til Skjold Cloud: «Sett opp med Skjold» kobler den til med kode (/api/oppsett/skjold).
    var skjoldOppsett: Bool?
    var versjon: String?
    var bruker: Bruker?
    var falsk: Bool?
    var kreditering: [String: Kreditering]?
}

struct Sted: Codable, Identifiable, Hashable {
    var id: String
    var navn: String
    var beskrivelse: String?
    var land: String?
    var lat: Double
    var lon: Double
    var tz: String?
    var kilde: String?
    var hoyde: Double?
    var egetNavn: String?
    var stedsnavn: String?

    static let oslo = Sted(id: "59.9133,10.7389", navn: "Oslo", beskrivelse: "By, Norge", land: "NO", lat: 59.9133, lon: 10.7389, tz: "Europe/Oslo")

    var tidssone: String { tz?.isEmpty == false ? tz! : "Europe/Oslo" }
    var koordinater: String { String(format: "%.4f° N, %.4f° Ø", lat, lon).replacingOccurrences(of: ".", with: ",") }

    init(id: String, navn: String, beskrivelse: String? = nil, land: String? = nil, lat: Double, lon: Double, tz: String? = nil,
         kilde: String? = nil, hoyde: Double? = nil, egetNavn: String? = nil, stedsnavn: String? = nil) {
        self.id = id; self.navn = navn; self.beskrivelse = beskrivelse; self.land = land; self.lat = lat; self.lon = lon
        self.tz = tz; self.kilde = kilde; self.hoyde = hoyde; self.egetNavn = egetNavn; self.stedsnavn = stedsnavn
    }
}

struct StederSvar: Codable { var steder: [Sted]?; var kilde: String? }
struct StedSvar: Codable { var sted: Sted? }

struct StedInfo: Codable {
    var id: String?
    var lat: Double?
    var lon: Double?
    var tz: String?
    var hoyde: Double?
    var hoydeKilde: String?
}

// ── været ────────────────────────────────────────────────────────────────────

struct Na: Codable {
    var tid: Double?
    var temp: Double?
    var tempNoyaktig: Double?
    var folesSom: Double?
    var symbol: String?
    var tekst: String?
    var vind: Double?
    var kast: Double?
    var retning: Double?
    var vindNavn: String?
    var fra: String?
    var fukt: Double?
    var trykk: Double?
    var sky: Double?
    var uv: Double?
    var duggpunkt: Double?
    var nedbor: Double?

    enum CodingKeys: String, CodingKey {
        case tid, temp, symbol, tekst, vind, kast, retning, vindNavn, fra, fukt, trykk, sky, uv, duggpunkt
        case tempNoyaktig = "tempNøyaktig"
        case folesSom = "følesSom"
        case nedbor = "nedbør"
    }
}

struct TempSpenn: Codable { var tmin: Double?; var tmaks: Double? }

struct Periode: Codable, Identifiable {
    var navn: String
    var fra: Double?
    var til: Double?
    var symbol: String?
    var tekst: String?
    var temp: Double?
    var tmin: Double?
    var nedbor: Double?
    var nedborMin: Double?
    var nedborMaks: Double?
    var sjanse: Double?
    var vind: Double?
    var kast: Double?
    var retning: Double?

    var id: String { navn + String(fra ?? 0) }

    enum CodingKeys: String, CodingKey {
        case navn, fra, til, symbol, tekst, temp, tmin, sjanse, vind, kast, retning
        case nedbor = "nedbør"
        case nedborMin = "nedbørMin"
        case nedborMaks = "nedbørMaks"
    }
}

struct PeriodeDag: Codable, Identifiable {
    var dato: String
    var perioder: [Periode]
    var id: String { dato }
}

struct VaerTime: Codable, Identifiable {
    var tid: Double
    var timer: Int?
    var symbol: String?
    var temp: Double?
    var nedbor: Double?
    var nedborMin: Double?
    var nedborMaks: Double?
    var sjanse: Double?
    var vind: Double?
    var kast: Double?
    var retning: Double?
    var uv: Double?
    var fukt: Double?
    var sky: Double?

    var id: Double { tid }
    var dato: Date { Date(timeIntervalSince1970: tid / 1000) }

    enum CodingKeys: String, CodingKey {
        case tid, timer, symbol, temp, sjanse, vind, kast, retning, uv, fukt, sky
        case nedbor = "nedbør"
        case nedborMin = "nedbørMin"
        case nedborMaks = "nedbørMaks"
    }
}

struct Dag: Codable, Identifiable {
    var dato: String
    var symbol: String?
    var tekst: String?
    var tmin: Double?
    var tmaks: Double?
    var nedbor: Double?
    var sjanse: Double?
    var vind: Double?
    var kilde: String?

    var id: String { dato }

    enum CodingKeys: String, CodingKey {
        case dato, symbol, tekst, tmin, tmaks, sjanse, vind, kilde
        case nedbor = "nedbør"
    }
}

struct Sol: Codable {
    var opp: Double?
    var ned: Double?
    var middag: Double?
    var hoydeMidt: Double?
    var tilstand: String?
    var lengdeMin: Double?

    enum CodingKeys: String, CodingKey {
        case opp, ned, middag, tilstand, lengdeMin
        case hoydeMidt = "høydeMidt"
    }
}

struct Farevarsel: Codable, Identifiable {
    var id: String
    var tittel: String?
    var hendelse: String?
    var nivaa: String?
    var omrade: String?
    var beskrivelse: String?
    var raad: String?
    var konsekvens: String?
    var fra: Double?
    var til: Double?

    enum CodingKeys: String, CodingKey {
        case id, tittel, hendelse, beskrivelse, konsekvens, fra, til
        case nivaa = "nivå"
        case omrade = "område"
        case raad = "råd"
    }
}

struct Vaer: Codable {
    var oppdatert: Double?
    var hoyde: Double?
    var tz: String?
    var na: Na?
    var beskrivelse: String?
    var iDag: TempSpenn?
    var perioder: [PeriodeDag]?
    var timer: [String: [VaerTime]]?
    var dager: [Dag]?
    var sol: Sol?
    var farevarsler: [Farevarsel]?
    var kreditering: [String]?

    enum CodingKeys: String, CodingKey {
        case oppdatert, hoyde, tz, beskrivelse, iDag, perioder, timer, dager, sol, farevarsler, kreditering
        case na = "nå"
    }

    /// Timene sortert etter dato.
    var datoer: [String] { (timer ?? [:]).keys.sorted() }
    var alleTimer: [VaerTime] { datoer.flatMap { timer?[$0] ?? [] } }
}

struct NedborPunkt: Codable, Identifiable {
    var tid: Double
    var mm: Double?
    var id: Double { tid }
}

struct Nowcast: Codable {
    var dekning: Bool?
    var punkter: [NedborPunkt]?
    var tekst: String?
}

struct NedborSvar: Codable { var nedbor: Nowcast? }

/// Svaret fra /api/farevarsler (og /api/vaer, som også har farevarslene).
struct FarevarselSvar: Codable {
    var farevarsler: [Farevarsel]?
    var farestatus: String?
    var fareHentet: Double?
}

struct Langtid: Codable {
    var tz: String?
    var dager: [Dag]?
    var metDager: Int?
    var kreditering: [String]?
}

struct ObsStasjon: Codable {
    var id: String?
    var navn: String?
    var moh: Double?
    var avstandKm: Double?
}

struct ObsPunkt: Codable, Identifiable {
    var tid: Double
    var temp: Double?
    var nedbor: Double?
    var vind: Double?
    var id: Double { tid }
    enum CodingKeys: String, CodingKey { case tid, temp, vind; case nedbor = "nedbør" }
}

struct Observasjoner: Codable {
    var stasjon: ObsStasjon?
    var punkter: [ObsPunkt]?
}

struct UVTime: Codable, Identifiable { var tid: Double; var uv: Double?; var id: Double { tid } }

struct UV: Codable {
    var na: Double?
    var naNivaa: String?
    var maks: Double?
    var maksTid: Double?
    var maksNivaa: String?
    var timer: [UVTime]?
    enum CodingKeys: String, CodingKey {
        case maks, maksTid, timer
        case na = "nå"
        case naNivaa = "nåNivå"
        case maksNivaa = "maksNivå"
    }
}

struct NordlysPeriode: Codable, Identifiable {
    var tid: Double
    var kp: Double?
    var sky: Double?
    var morkt: Bool?
    var sjanse: String?
    var nivaa: Int?
    var id: Double { tid }
    enum CodingKeys: String, CodingKey { case tid, kp, sky, sjanse; case morkt = "mørkt"; case nivaa = "nivå" }
}

struct Nordlys: Codable {
    var krav: Double?
    var perioder: [NordlysPeriode]?
    var beste: NordlysPeriode?
}

struct LuftNa: Codable {
    var aqi: Double?
    var pm25: Double?
    var pm10: Double?
    var no2: Double?
    var o3: Double?
    var nivaa: String?
    enum CodingKeys: String, CodingKey { case aqi, pm25, pm10, no2, o3; case nivaa = "nivå" }
}

struct LuftTid: Codable {
    var tid: Double?
    var aqi: Double?
}

struct Luft: Codable {
    var stasjon: String?
    var na: LuftNa?
    /// De neste timene (AQI per time).
    var neste: [LuftTid]?
    enum CodingKeys: String, CodingKey { case stasjon, neste; case na = "nå" }
}

struct Forhold: Codable {
    var observasjoner: Observasjoner?
    var observasjonerAv: Bool?
    var uv: UV?
    var nordlys: Nordlys?
    var luft: Luft?
    var sol: Sol?
    var kreditering: [String]?
}

// ── sammenligningen ──────────────────────────────────────────────────────────

struct Kilde: Codable, Identifiable {
    var id: String
    var navn: String?
    var referanse: Bool?
    var om: String?
    var temp: Double?
    var vind: Double?
}

struct Avvik: Codable { var temp: Double?; var nedbor: Double?; var vind: Double?
    enum CodingKeys: String, CodingKey { case temp, vind; case nedbor = "nedbør" } }

struct KildeVerdi: Codable {
    var temp: Double?
    var nedbor: Double?
    var vind: Double?
    var kast: Double?
    var timer: Int?
    var avvik: Avvik?
    enum CodingKeys: String, CodingKey { case temp, vind, kast, timer, avvik; case nedbor = "nedbør" }
}

struct SPeriode: Codable, Identifiable {
    var dato: String
    var navn: String?
    var fra: Double?
    var til: Double?
    var verdier: [KildeVerdi?]?
    var enighet: Double?
    var id: String { dato + (navn ?? "") }
}

struct STime: Codable, Identifiable {
    var tid: Double
    var verdier: [KildeVerdi?]?
    var enighet: Double?
    var id: Double { tid }
}

struct Utilgjengelig: Codable, Identifiable { var id: String; var navn: String?; var tekst: String? }

struct Sammenligning: Codable {
    var referanse: String?
    var kilder: [Kilde]?
    var timer: [STime]?
    var perioder: [SPeriode]?
    var enighet: Double?
    var enighetTekst: String?
    var tz: String?
    var utilgjengelige: [Utilgjengelig]?
}

// ── Mine steder, kartet og appvelgeren ───────────────────────────────────────

struct OversiktDag: Codable, Identifiable {
    var dato: String
    var symbol: String?
    var tmaks: Double?
    var tmin: Double?
    var iDag: Bool?
    var id: String { dato }
}

struct OversiktNa: Codable { var temp: Double?; var symbol: String? }

struct OversiktSted: Codable, Identifiable {
    var sted: Sted
    var na: OversiktNa?
    var dager: [OversiktDag]?
    var feil: String?
    var id: String { sted.id }
    enum CodingKeys: String, CodingKey { case sted, dager, feil; case na = "nå" }
}

struct OversiktSvar: Codable { var steder: [OversiktSted]? }

struct KartPunkt: Codable, Identifiable, Hashable {
    var lat: Double
    var lon: Double
    var temp: Double?
    /// Nedbør siste time (mm), vind (m/s) og retning (grader, der den kommer fra), skydekke (%).
    var nedbor: Double?
    var vind: Double?
    var retning: Double?
    var sky: Double?
    var id: String { "\(lat),\(lon)" }

    enum CodingKeys: String, CodingKey {
        case lat, lon, temp, vind, retning, sky
        case nedbor = "nedbør"
    }
}

struct KartSvar: Codable { var punkter: [KartPunkt]? }

struct SkjoldApp: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var description: String?
    var color: String?
    var url: String?
    var her: Bool?
}

struct AppsSvar: Codable {
    var cloud_url: String?
    var apps: [SkjoldApp]?
}

struct OkSvar: Codable { var ok: Bool? }

/// «Sett opp med Skjold»: koden eieren godkjenner i Skjold Cloud (GET/POST /api/oppsett/skjold).
/// tilstand: ingen, pending, koblet, expired, denied eller error. klar: «Logg inn med Skjold» virker.
struct OppsettKode: Codable, Equatable {
    var tilstand: String
    var kode: String?
    var lenke: String?
    var lenkeMedKode: String?
    var utloper: Double?
    var feil: String?
    var klar: Bool?

    var godkjenningsside: URL? {
        if let l = lenkeMedKode, !l.isEmpty, let u = URL(string: l) { return u }
        if let l = lenke, !l.isEmpty { return URL(string: l) }
        return nil
    }
}
