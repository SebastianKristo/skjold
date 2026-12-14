import Foundation

/* ---------------- Skjold Torden: modellene for værsiden ---------------- */
// GET /api/vaerside og GET /api/sammenligning/uke (se torden/docs/KONTRAKT.md). Nøklene med æ, ø og å er
// oversatt i CodingKeys. Alt er valgfritt, så et felt som mangler aldri stopper hele svaret.

struct VsNa: Codable {
    var tid: Double?
    var temp: Double?
    var folesSom: Double?
    var symbol: String?
    var tekst: String?
    var vind: Double?
    var kast: Double?
    var retning: Double?
    var fukt: Double?
    var trykk: Double?
    var uv: Double?
    var duggpunkt: Double?
    var nedbor: Double?
    var dag: Bool?
    var sikt: Double?
    var trykkTrend: String?

    enum CodingKeys: String, CodingKey {
        case tid, temp, symbol, tekst, vind, kast, retning, fukt, trykk, uv, duggpunkt, dag, sikt, trykkTrend
        case folesSom = "følesSom"
        case nedbor = "nedbør"
    }
}

struct VsIDag: Codable {
    var dato: String?
    var tmaks: Double?
    var tmin: Double?
    var nedbor: Double?
    var sjanse: Double?
    var opp: Double?
    var ned: Double?
    var soltilstand: String?
    var dagslengde: Double?

    enum CodingKeys: String, CodingKey {
        case dato, tmaks, tmin, sjanse, opp, ned, soltilstand, dagslengde
        case nedbor = "nedbør"
    }
}

struct VsTime: Codable, Identifiable {
    var tid: Double
    var time: Int?
    var temp: Double?
    var folesSom: Double?
    var symbol: String?
    var nedbor: Double?
    var sjanse: Double?
    var vind: Double?
    var kast: Double?
    var retning: Double?
    var fukt: Double?
    var trykk: Double?
    var uv: Double?
    var sikt: Double?
    var sol: Double?
    var dag: Bool?
    var kilde: String?

    var id: Double { tid }

    enum CodingKeys: String, CodingKey {
        case tid, time, temp, symbol, sjanse, vind, kast, retning, fukt, trykk, uv, sikt, sol, dag, kilde
        case folesSom = "følesSom"
        case nedbor = "nedbør"
    }
}

struct VsIGaar: Codable {
    var tmaks: Double?
    var tmin: Double?
    var timer: [VsTime]?
}

struct VsNesteNedbor: Codable {
    var tid: Double
    var mm: Double?
}

struct VsMane: Codable {
    var fase: Double?
    var belyst: Double?
    var navn: String?
    var nesteFull: String?
    var nesteNy: String?
}

struct VsDag: Codable, Identifiable {
    var dato: String
    var tmaks: Double?
    var tmin: Double?
    var symbol: String?
    var nedbor: Double?
    var sjanse: Double?
    var vindMaks: Double?
    var kastMaks: Double?
    var uvMaks: Double?
    var opp: Double?
    var ned: Double?
    var soltilstand: String?
    var dagslengde: Double?
    var mane: VsMane?
    var timer: [VsTime]?
    var tekst: String?

    var id: String { dato }

    enum CodingKeys: String, CodingKey {
        case dato, tmaks, tmin, symbol, sjanse, vindMaks, kastMaks, uvMaks, opp, ned, soltilstand, dagslengde, timer, tekst
        case nedbor = "nedbør"
        case mane = "måne"
    }
}

struct VsFigur: Codable, Identifiable, Hashable {
    var id: String
    var navn: String
    var om: String?
}

/// Teksten, tallene og radene for én figur i «Glimt · ukas vær».
struct VsUkeTekst: Codable {
    var tekst: String?
    var tall: [[String]]?
    var rader: [[String]]?
}

struct VsUke: Codable {
    var figurer: [VsFigur]?
    var sky: VsUkeTekst?
    var ugle: VsUkeTekst?
    var spire: VsUkeTekst?

    func tekst(for id: String) -> VsUkeTekst? {
        switch id { case "ugle": return ugle; case "spire": return spire; default: return sky }
    }
}

struct Vaerside: Codable {
    var tz: String?
    var oppdatert: Double?
    var hentet: Double?
    var na: VsNa?
    var iDag: VsIDag?
    var iGaar: VsIGaar?
    var nesteNedbor: VsNesteNedbor?
    var timer: [VsTime]?
    var dager: [VsDag]?
    var mane: VsMane?
    var uke: VsUke?
    var farevarsler: [Farevarsel]?
    var kreditering: [String]?

    enum CodingKeys: String, CodingKey {
        case tz, oppdatert, hentet, iDag, timer, dager, uke, farevarsler, kreditering
        case na = "nå"
        case iGaar = "iGår"
        case nesteNedbor = "nesteNedbør"
        case mane = "måne"
    }
}

// ── MET mot ECMWF ────────────────────────────────────────────────────────────

struct UkeSmlVerdi: Codable {
    var tmaks: Double?
    var tmin: Double?
    var nedbor: Double?
    var vind: Double?
    var symbol: String?

    enum CodingKeys: String, CodingKey {
        case tmaks, tmin, vind, symbol
        case nedbor = "nedbør"
    }
}

struct UkeSmlDag: Codable, Identifiable {
    var dato: String
    var met: UkeSmlVerdi?
    var ecmwf: UkeSmlVerdi?
    var avvik: Double?
    var avvikNoyaktig: Double?
    var enige: Bool?

    var id: String { dato }

    enum CodingKeys: String, CodingKey {
        case dato, met, ecmwf, avvik, enige
        case avvikNoyaktig = "avvikNøyaktig"
    }
}

struct UkeSmlTime: Codable, Identifiable {
    var tid: Double
    var met: Double?
    var ecmwf: Double?
    var id: Double { tid }
}

struct UkeSammenligning: Codable {
    var dager: [UkeSmlDag]?
    var timer: [UkeSmlTime]?
    var enighet: String?
    var enighetTekst: String?
    var snittAvvik: Double?
    var antallEnige: Int?
    var glimt: String?
    var oppdatert: Double?
    var feil: String?
}
