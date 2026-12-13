import Foundation

/* ---------------- Skjold Torden: tall, tider og datoer på norsk ---------------- */

enum F {
    static let norsk = Locale(identifier: "nb_NO")

    /// «-8°». Aldri «-0°».
    static func grad(_ v: Double?) -> String {
        guard let v else { return "–" }
        let r = Int(v.rounded())
        return "\(r == 0 ? 0 : r)°"
    }

    /// «0,7». d desimaler, uten unødvendige nuller.
    static func komma(_ v: Double?, _ d: Int = 1) -> String {
        guard let v else { return "–" }
        let p = pow(10, Double(d))
        var s = String((v * p).rounded() / p)
        if s.hasSuffix(".0") { s.removeLast(2) }
        return s.replacingOccurrences(of: ".", with: ",")
    }

    static func heltall(_ v: Double?) -> String {
        guard let v else { return "–" }
        return String(Int(v.rounded()))
    }

    /// Nedbør som intervall: «0,5–2,8», «0,7» eller «–» når det er tørt.
    static func nedbor(_ min: Double?, _ maks: Double?, _ verdi: Double?) -> String {
        let lav = min ?? verdi ?? 0, hoy = maks ?? verdi ?? 0
        if hoy < 0.05 { return "–" }
        if abs(hoy - lav) < 0.05 { return komma(hoy) }
        return komma(lav) + "–" + komma(hoy)
    }

    static func dato(ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }

    private static var formatere: [String: DateFormatter] = [:]
    static func formater(_ monster: String, tz: String) -> DateFormatter {
        let k = monster + "|" + tz
        if let f = formatere[k] { return f }
        let f = DateFormatter()
        f.locale = norsk
        f.timeZone = TimeZone(identifier: tz) ?? TimeZone(identifier: "Europe/Oslo")
        f.dateFormat = monster
        formatere[k] = f
        return f
    }

    /// «23:32» i stedets tidssone.
    static func klokke(_ ms: Double?, tz: String) -> String {
        guard let ms else { return "–" }
        return formater("HH:mm", tz: tz).string(from: dato(ms: ms))
    }

    /// «23» (timen).
    static func time(_ ms: Double, tz: String) -> String { formater("HH", tz: tz).string(from: dato(ms: ms)) }

    /// Datoen «ÅÅÅÅ-MM-DD» for et tidspunkt i stedets tidssone.
    static func isoDato(_ ms: Double, tz: String) -> String { formater("yyyy-MM-dd", tz: tz).string(from: dato(ms: ms)) }

    /// Midt på dagen (UTC) for en «ÅÅÅÅ-MM-DD».
    static func fraIso(_ d: String) -> Date {
        let f = formater("yyyy-MM-dd'T'HH", tz: "UTC")
        return f.date(from: d + "T12") ?? Date()
    }

    static func ukedag(_ d: String) -> String { formater("EEEE", tz: "UTC").string(from: fraIso(d)) }
    static func kortUkedag(_ d: String) -> String { stor(formater("EEE", tz: "UTC").string(from: fraIso(d)).replacingOccurrences(of: ".", with: "")) }
    static func dagMnd(_ d: String) -> String { formater("d. MMMM", tz: "UTC").string(from: fraIso(d)) }
    static func dagNr(_ d: String) -> String { formater("d", tz: "UTC").string(from: fraIso(d)) }
    static func forbokstav(_ d: String) -> String { String(kortUkedag(d).prefix(1)).uppercased() }

    static func ukenr(_ d: String) -> Int {
        var k = Calendar(identifier: .iso8601)
        k.timeZone = TimeZone(identifier: "UTC")!
        return k.component(.weekOfYear, from: fraIso(d))
    }

    static func stor(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }

    static func iDag(tz: String) -> String { isoDato(Date().timeIntervalSince1970 * 1000, tz: tz) }

    /// «I dag», «I morgen» eller «Mandag».
    static func dagNavn(_ d: String, tz: String) -> String {
        let i = iDag(tz: tz)
        if d == i { return "I dag" }
        let morgen = formater("yyyy-MM-dd", tz: "UTC").string(from: fraIso(i).addingTimeInterval(86400))
        if d == morgen { return "I morgen" }
        return stor(ukedag(d))
    }

    /// «Mandag 14. desember».
    static func langDato(_ d: String) -> String { stor(ukedag(d)) + " " + dagMnd(d) }

    /// Vindretning i ord fra grader (der vinden kommer fra).
    static func retningOrd(_ g: Double?) -> String {
        guard let g else { return "" }
        let navn = ["nord", "nordøst", "øst", "sørøst", "sør", "sørvest", "vest", "nordvest"]
        return navn[Int(((g.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) / 45).rounded()) % 8]
    }

    static func retningBokstav(_ g: Double?) -> String {
        guard let g else { return "" }
        let navn = ["N", "NØ", "Ø", "SØ", "S", "SV", "V", "NV"]
        return navn[Int(((g.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) / 45).rounded()) % 8]
    }

    /// «Føles som» som på serveren: vindavkjøling under 10 °C og over 1,3 m/s, ellers lufttemperaturen.
    static func folesSom(temp: Double?, vind: Double?) -> Double? {
        guard let t = temp else { return nil }
        guard let v = vind, t <= 10, v > 1.3 else { return t }
        let k = v * 3.6
        return 13.12 + 0.6215 * t - 11.37 * pow(k, 0.16) + 0.3965 * t * pow(k, 0.16)
    }

    static func varighet(minutter: Double?) -> String {
        guard let m = minutter else { return "–" }
        let t = Int(m) / 60, r = Int(m) % 60
        return "\(t) t \(r) min"
    }
}
