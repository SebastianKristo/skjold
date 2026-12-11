import Foundation

/* ---------------- Dato-widgeten: dagens dato i Oslo-tid ---------------- */
// Kalender-ikonet på Hjem-skjermen kan ikke vise dagens dato (bare Apples egen Kalender kan det), så Dato-widgeten gjør det.
// Widgeten må skifte dato ved midnatt uten nett og uten at appen åpnes, så regelen ligger her og ikke på serveren
// (unntaket for widgets i CLAUDE.md). «I dag» er Oslo-datoen (BESLUTNINGER.md Q20), uansett tidssone på enheten.
// Fasit: shared/testvektorer/dato-widget.json, kjørt i Node (test/kalender-dato-widget.test.js) og i HomelabTests
// (DatoWidgetVectorTests.swift). Ren Foundation, så filen kompilerer i appene, widgetene, Mac og testene.

enum KalDato {
    static let oslo: TimeZone = TimeZone(identifier: "Europe/Oslo") ?? TimeZone.current

    static let cal: Calendar = {
        var c: Calendar = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "nb_NO")
        c.timeZone = KalDato.oslo
        return c
    }()

    private static func parts(_ d: Date) -> DateComponents {
        cal.dateComponents([.year, .month, .day, .weekday], from: d)
    }

    /// «2026-11-28» (Oslo-datoen).
    static func key(_ d: Date) -> String {
        let c: DateComponents = parts(d)
        return String(c.year ?? 2026) + "-" + KalD.pad(c.month ?? 1) + "-" + KalD.pad(c.day ?? 1)
    }

    /// 28
    static func dayOfMonth(_ d: Date) -> Int { parts(d).day ?? 1 }

    /// 0 = søndag … 6 = lørdag (som KalD.weekdays).
    private static func wd(_ d: Date) -> Int {
        let w: Int = (parts(d).weekday ?? 1) - 1
        return Swift.min(Swift.max(w, 0), 6)
    }

    private static func monthIndex(_ d: Date) -> Int {
        Swift.min(Swift.max((parts(d).month ?? 1) - 1, 0), 11)
    }

    /// «lørdag»
    static func weekday(_ d: Date) -> String { KalD.weekdays[wd(d)] }

    /// «november»
    static func month(_ d: Date) -> String { KalD.months[monthIndex(d)] }

    /// «LØRDAG» – det røde feltet øverst i den lille widgeten.
    static func band(_ d: Date) -> String { weekday(d).uppercased() }

    /// «LØR» – den runde låseskjermwidgeten.
    static func circular(_ d: Date) -> String { KalD.weekdaysShort[wd(d)].uppercased() }

    /// «Lør 28. nov» – låseskjermen over klokka.
    static func inline(_ d: Date) -> String {
        KalD.cap(KalD.weekdaysShort[wd(d)]) + " " + String(dayOfMonth(d)) + ". " + KalD.monthsShort[monthIndex(d)]
    }

    /// «Lørdag 28. november» – første linje i den rektangulære låseskjermwidgeten.
    static func long(_ d: Date) -> String {
        KalD.cap(weekday(d)) + " " + String(dayOfMonth(d)) + ". " + month(d)
    }

    /// Neste midnatt i Oslo etter `d` (23 eller 25 timer unna når sommertiden starter eller slutter).
    static func nextMidnight(after d: Date) -> Date {
        let start: Date = cal.startOfDay(for: d)
        return cal.date(byAdding: .day, value: 1, to: start) ?? start.addingTimeInterval(24 * 3600)
    }

    /// De neste `count` midnattene i Oslo – oppføringene i tidslinjen, så datoen skifter uten at appen åpnes.
    static func midnights(after d: Date, count: Int) -> [Date] {
        var out: [Date] = []
        var cur: Date = d
        for _ in 0..<Swift.max(count, 0) {
            cur = nextMidnight(after: cur)
            out.append(cur)
        }
        return out
    }
}
