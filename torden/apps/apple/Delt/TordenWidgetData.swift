import Foundation

/* ---------------- Skjold Torden: været appen deler med widgetene ----------------
   Appen skriver stedene og varselet (timene og dagene) til App Group-mappa hver gang været hentes. Widgeten leser
   fila og viser været time for time fra varselet, også når appen ikke er åpen. Ingen nett eller innlogging i
   widgeten. Samme fil brukes i appen og i widgeten (Delt/). */

enum TordenDelt {
    /// App Group-en appen og widgeten deler.
    static let gruppe: String = "group.no.kristo.skjold.torden"
    static let filnavn: String = "torden-widget.json"
    /// Widget-typen (WidgetKit «kind»).
    static let widgetType: String = "TordenVaer"
    static let farevarselType: String = "TordenFarevarsel"

    static var fil: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: gruppe)?.appendingPathComponent(filnavn)
    }

    static func les() -> TordenWidgetData? {
        guard let u = fil, let d = try? Data(contentsOf: u) else { return nil }
        let dek: JSONDecoder = JSONDecoder()
        dek.dateDecodingStrategy = .secondsSince1970
        return try? dek.decode(TordenWidgetData.self, from: d)
    }

    static func skriv(_ data: TordenWidgetData) {
        guard let u = fil else { return }
        let enk: JSONEncoder = JSONEncoder()
        enk.dateEncodingStrategy = .secondsSince1970
        if let d = try? enk.encode(data) { try? d.write(to: u, options: .atomic) }
    }
}

struct TordenWidgetData: Codable {
    var steder: [TordenWidgetSted]
    var skrevet: Date
}

struct TordenWidgetSted: Codable, Identifiable, Hashable {
    var id: String
    var navn: String
    /// «Min posisjon» (følger telefonen).
    var gps: Bool
    var oppdatert: Date
    var timer: [Time]
    var dager: [Dag]
    /// Farevarslene fra MET (farligst først). nil fra eldre utgaver av appen.
    var varsler: [Varsel]?
    /// Tidspunkt for en bekreftet liste. Mangler ved feil og på eldre servere.
    var fareSjekket: Date? = nil

    struct Varsel: Codable, Hashable {
        var id: String
        var tittel: String
        /// «gult», «oransje» eller «rødt».
        var nivaa: String
        var omrade: String
        var fra: Date?
        var til: Date?
    }

    /// Varslene som gjelder ved `naa` eller kommer senere.
    func aktiveVarsler(_ naa: Date) -> [Varsel] {
        (varsler ?? []).filter { ($0.til ?? .distantFuture) > naa }
    }

    struct Time: Codable, Hashable {
        var tid: Date
        var temp: Double
        var kode: Int
        var dag: Bool
        var mm: Double
        var sjanse: Double
    }

    struct Dag: Codable, Hashable {
        /// «yyyy-MM-dd»
        var dato: String
        var kode: Int
        var hoy: Double
        var lav: Double
        var sjanse: Double
    }

    /// Timen som gjelder ved `naa` (den siste som har begynt).
    func time(_ naa: Date) -> Time? {
        timer.last(where: { $0.tid <= naa }) ?? timer.first
    }

    /// Timene fra og med neste hele time etter `naa`.
    func timerEtter(_ naa: Date, antall: Int) -> [Time] {
        Array(timer.filter { $0.tid > naa }.prefix(antall))
    }
}

/// Felles tekster og symboler for værkodene (WMO), som i appen.
enum TordenKode {
    static func tekst(_ c: Int) -> String {
        if c == 0 { return "Klart" }
        if c <= 2 { return "Delvis skyet" }
        if c == 3 { return "Overskyet" }
        if c <= 48 { return "Tåke" }
        if c <= 57 { return "Duskregn" }
        if c <= 67 { return "Regn" }
        if c <= 77 { return "Snø" }
        if c <= 82 { return "Regnbyger" }
        if c <= 86 { return "Snøbyger" }
        return "Torden"
    }

    static func symbol(_ c: Int, dag: Bool) -> String {
        switch c {
        case 0: return dag ? "sun.max.fill" : "moon.stars.fill"
        case 1, 2: return dag ? "cloud.sun.fill" : "cloud.moon.fill"
        case 3: return "cloud.fill"
        case 45, 48: return "cloud.fog.fill"
        case 51, 53, 55, 56, 57: return "cloud.drizzle.fill"
        case 65, 67, 82: return "cloud.heavyrain.fill"
        case 61, 63, 66, 80, 81: return "cloud.rain.fill"
        case 71, 73, 75, 77, 85, 86: return "cloud.snow.fill"
        case 95, 96, 99: return "cloud.bolt.rain.fill"
        default: return "cloud.fill"
        }
    }

    static func erNedbor(_ c: Int) -> Bool { c >= 51 }
}
