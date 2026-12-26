import Foundation

/// En kalenderdag uten klokkeslett og tidssone. Lagres som et tall, for eksempel 20270114.
nonisolated struct Dag: Hashable, Comparable, Codable, Sendable {
    let tall: Int

    init(tall: Int) { self.tall = tall }

    init(_ aar: Int, _ maaned: Int, _ dag: Int) {
        tall = aar * 10_000 + maaned * 100 + dag
    }

    init(_ dato: Date, kalender: Calendar = .current) {
        var k = Calendar(identifier: .gregorian)
        k.timeZone = kalender.timeZone
        let d = k.dateComponents([.year, .month, .day], from: dato)
        self.init(d.year ?? 2000, d.month ?? 1, d.day ?? 1)
    }

    /// ÅÅÅÅ-MM-DD, slik datoen sendes. Gir nil når dagen ikke finnes.
    init?(iso: String) {
        let d = iso.split(separator: "-", omittingEmptySubsequences: false)
        guard iso.utf8.count == 10, d.count == 3, let a = Int(d[0]), let m = Int(d[1]), let n = Int(d[2]),
              a >= 1, (1...12).contains(m), (1...Self.dagerI(maaned: m, aar: a)).contains(n) else { return nil }
        self.init(a, m, n)
    }

    var iso: String { String(format: "%04d-%02d-%02d", aar, maaned, dag) }

    static var idag: Dag { Dag(.now) }

    var aar: Int { tall / 10_000 }
    var maaned: Int { tall / 100 % 100 }
    var dag: Int { tall % 100 }

    static func < (a: Dag, b: Dag) -> Bool { a.tall < b.tall }

    // Regning skjer i UTC, så sommertid aldri kan flytte en dag.
    private static let utc: Calendar = {
        var k = Calendar(identifier: .gregorian)
        k.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
        return k
    }()

    private var utcDato: Date {
        Self.utc.date(from: DateComponents(year: aar, month: maaned, day: dag, hour: 12)) ?? .distantPast
    }

    func pluss(_ dager: Int) -> Dag {
        let d = Self.utc.date(byAdding: .day, value: dager, to: utcDato) ?? utcDato
        return Dag(d, kalender: Self.utc)
    }

    func dagerTil(_ annen: Dag) -> Int {
        Self.utc.dateComponents([.day], from: utcDato, to: annen.utcDato).day ?? 0
    }

    /// 0 er mandag og 6 er søndag.
    var ukedag: Int { (Self.utc.component(.weekday, from: utcDato) + 5) % 7 }

    var erHelg: Bool { ukedag >= 5 }

    static func dagerI(maaned: Int, aar: Int) -> Int {
        let d = Dag(aar, maaned, 1).utcDato
        return utc.range(of: .day, in: .month, for: d)?.count ?? 30
    }

    /// Samme dag i en senere måned. `anker` er dagen i måneden det regnes fra. Mangler den, brukes månedens siste.
    func plussMaaneder(_ antall: Int, anker: Int) -> Dag {
        let m = aar * 12 + (maaned - 1) + antall
        let nyttAar = m / 12, nyMaaned = m % 12 + 1
        return Dag(nyttAar, nyMaaned, min(anker, Self.dagerI(maaned: nyMaaned, aar: nyttAar)))
    }

    /// Tidspunktet på denne dagen i gitt kalender. Finnes ikke klokkeslettet, brukes neste gyldige.
    /// Kommer det to ganger, brukes det første.
    func tidspunkt(minutt: Int, kalender: Calendar = .current) -> Date? {
        var k = Calendar(identifier: .gregorian)
        k.timeZone = kalender.timeZone
        guard let start = k.date(from: DateComponents(year: aar, month: maaned, day: dag)) else { return nil }
        if minutt == 0 { return start }
        return k.nextDate(
            after: start,
            matching: DateComponents(hour: minutt / 60, minute: minutt % 60),
            matchingPolicy: .nextTime,
            repeatedTimePolicy: .first
        )
    }
}

/// Norsk visning av datoer og klokkeslett.
nonisolated enum Norsk {
    static let ukedager = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"]
    static let maaneder = [
        "januar", "februar", "mars", "april", "mai", "juni",
        "juli", "august", "september", "oktober", "november", "desember",
    ]

    static func ukedag(_ dag: Dag) -> String { ukedager[dag.ukedag] }
    static func maaned(_ dag: Dag) -> String { maaneder[(dag.maaned - 1) % 12] }

    static func kortMaaned(_ dag: Dag) -> String {
        ["jan.", "feb.", "mars", "april", "mai", "juni", "juli", "aug.", "sept.", "okt.", "nov.", "des."][(dag.maaned - 1) % 12]
    }

    static func dato(_ dag: Dag, idag: Dag) -> String {
        let grunn = "\(dag.dag). \(maaned(dag))"
        return dag.aar == idag.aar ? grunn : "\(grunn) \(dag.aar)"
    }

    static func relativ(_ dag: Dag, idag: Dag) -> String {
        switch idag.dagerTil(dag) {
        case 0: "I dag"
        case 1: "I morgen"
        case -1: "I går"
        case 2...6: ukedag(dag).medStorForbokstav
        default: dato(dag, idag: idag)
        }
    }

    static func klokke(_ minutt: Int) -> String {
        String(format: "%02d.%02d", minutt / 60 % 24, minutt % 60)
    }

    static func antall(_ n: Int, _ en: String, _ flere: String) -> String {
        "\(n) \(n == 1 ? en : flere)"
    }
}

nonisolated extension String {
    var medStorForbokstav: String { self.prefix(1).uppercased() + dropFirst() }
    var trimmet: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

nonisolated enum Klokke {
    static func minutt(_ dato: Date, kalender: Calendar = .current) -> Int {
        let d = kalender.dateComponents([.hour, .minute], from: dato)
        return (d.hour ?? 0) * 60 + (d.minute ?? 0)
    }
}
