import Foundation

/* ---------------- Skjold Torden: sol og måne regnet ut i appen ----------------
   Serveren sender soloppgang, solnedgang og månefasen for i dag. Månens opp- og nedgang, avstanden, første og siste lys
   og månen for andre dager (tidslinja og kalenderen i månearket) regnes ut her. Formlene er de vanlige forenklede
   astronomiske formlene (nøyaktige til noen minutter), skrevet på nytt i Swift. */

enum TVAstro {
    private static let rad: Double = Double.pi / 180
    private static let skraaning: Double = 23.4397 * Double.pi / 180

    private static func dager(_ d: Date) -> Double {
        d.timeIntervalSince1970 / 86400.0 - 0.5 + 2440588.0 - 2451545.0
    }

    private static func rektascensjon(_ l: Double, _ b: Double) -> Double {
        atan2(sin(l) * cos(skraaning) - tan(b) * sin(skraaning), cos(l))
    }

    private static func deklinasjon(_ l: Double, _ b: Double) -> Double {
        asin(sin(b) * cos(skraaning) + cos(b) * sin(skraaning) * sin(l))
    }

    private static func hoyde(_ h: Double, _ phi: Double, _ dek: Double) -> Double {
        asin(sin(phi) * sin(dek) + cos(phi) * cos(dek) * cos(h))
    }

    private static func stjernetid(_ d: Double, _ lw: Double) -> Double {
        rad * (280.16 + 360.9856235 * d) - lw
    }

    private struct Koord {
        let ra: Double
        let dek: Double
        let avstand: Double
    }

    private static func sol(_ d: Double) -> Koord {
        let m: Double = rad * (357.5291 + 0.98560028 * d)
        let c: Double = rad * (1.9148 * sin(m) + 0.02 * sin(2 * m) + 0.0003 * sin(3 * m))
        let l: Double = m + c + rad * 102.9372 + Double.pi
        return Koord(ra: rektascensjon(l, 0), dek: deklinasjon(l, 0), avstand: 149_598_000)
    }

    private static func maane(_ d: Double) -> Koord {
        let l0: Double = rad * (218.316 + 13.176396 * d)
        let m: Double = rad * (134.963 + 13.064993 * d)
        let f: Double = rad * (93.272 + 13.229350 * d)
        let l: Double = l0 + rad * 6.289 * sin(m)
        let b: Double = rad * 5.128 * sin(f)
        let avstand: Double = 385_001 - 20_905 * cos(m)
        return Koord(ra: rektascensjon(l, b), dek: deklinasjon(l, b), avstand: avstand)
    }

    /// Solhøyden i grader.
    static func solHoyde(_ dato: Date, lat: Double, lon: Double) -> Double {
        let d: Double = dager(dato)
        let c: Koord = sol(d)
        let h: Double = stjernetid(d, rad * -lon) - c.ra
        return hoyde(h, rad * lat, c.dek) / rad
    }

    /// Månehøyden i grader.
    static func maaneHoyde(_ dato: Date, lat: Double, lon: Double) -> Double {
        let d: Double = dager(dato)
        let c: Koord = maane(d)
        let h: Double = stjernetid(d, rad * -lon) - c.ra
        return hoyde(h, rad * lat, c.dek) / rad
    }

    /// Avstanden til månen i km.
    static func maaneAvstand(_ dato: Date) -> Double { maane(dager(dato)).avstand }

    /// Månefasen 0–1 (0 nymåne, 0,25 første kvarter, 0,5 fullmåne) og den belyste delen 0–1.
    static func maaneFase(_ dato: Date) -> (fase: Double, belyst: Double) {
        let d: Double = dager(dato)
        let s: Koord = sol(d)
        let m: Koord = maane(d)
        let phi: Double = acos(sin(s.dek) * sin(m.dek) + cos(s.dek) * cos(m.dek) * cos(s.ra - m.ra))
        let inc: Double = atan2(s.avstand * sin(phi), m.avstand - s.avstand * cos(phi))
        let vinkel: Double = atan2(cos(s.dek) * sin(s.ra - m.ra), sin(s.dek) * cos(m.dek) - cos(s.dek) * sin(m.dek) * cos(s.ra - m.ra))
        let belyst: Double = (1 + cos(inc)) / 2
        let fase: Double = 0.5 + 0.5 * inc * (vinkel < 0 ? -1.0 : 1.0) / Double.pi
        return (fase, belyst)
    }

    /// Navnet på fasen.
    static func faseNavn(_ fase: Double) -> String {
        if fase < 0.03 || fase > 0.97 { return "Nymåne" }
        if fase < 0.22 { return "Voksende månesigd" }
        if fase < 0.28 { return "Første kvarter" }
        if fase < 0.47 { return "Voksende måne" }
        if fase < 0.53 { return "Fullmåne" }
        if fase < 0.72 { return "Minkende måne" }
        if fase < 0.78 { return "Siste kvarter" }
        return "Minkende månesigd"
    }

    /// Når høyden krysser `grense` oppover og nedover i løpet av døgnet (søk hvert 10. minutt).
    static func krysninger(start: Date, grense: Double, hoyde: (Date) -> Double) -> (opp: Date?, ned: Date?) {
        var opp: Date? = nil
        var ned: Date? = nil
        let steg: Double = 600
        var forrigeTid: Date = start
        var forrige: Double = hoyde(start) - grense
        var t: Double = steg
        while t <= 86400 {
            let tid: Date = start.addingTimeInterval(t)
            let v: Double = hoyde(tid) - grense
            if (forrige < 0) != (v < 0) {
                let andel: Double = forrige / (forrige - v)
                let krysning: Date = forrigeTid.addingTimeInterval(steg * andel)
                if v >= 0, opp == nil { opp = krysning }
                if v < 0, ned == nil { ned = krysning }
            }
            forrige = v
            forrigeTid = tid
            t += steg
        }
        return (opp, ned)
    }

    /// Soloppgang og solnedgang (−0,833°) for dagen.
    static func sol(dag: Date, lat: Double, lon: Double) -> (opp: Date?, ned: Date?) {
        krysninger(start: dag, grense: -0.833) { solHoyde($0, lat: lat, lon: lon) }
    }

    /// Første og siste lys (borgerlig skumring, −6°).
    static func lys(dag: Date, lat: Double, lon: Double) -> (forste: Date?, siste: Date?) {
        let k = krysninger(start: dag, grense: -6) { solHoyde($0, lat: lat, lon: lon) }
        return (k.opp, k.ned)
    }

    /// Måneoppgang og månenedgang for dagen.
    static func maane(dag: Date, lat: Double, lon: Double) -> (opp: Date?, ned: Date?) {
        krysninger(start: dag, grense: 0.133) { maaneHoyde($0, lat: lat, lon: lon) }
    }

    /// Dager til neste fullmåne (søker framover time for time).
    static func dagerTilFullmaane(fra dato: Date) -> Int {
        var forrige: Double = maaneFase(dato).fase
        var t: Double = 3600
        while t < 31 * 86400 {
            let f: Double = maaneFase(dato.addingTimeInterval(t)).fase
            if forrige < 0.5 && f >= 0.5 { return Int((t / 86400).rounded()) }
            forrige = f
            t += 3600
        }
        return 0
    }

    /// Lengste dag i året (rundt 21. juni) i minutter, for «Snitt for sol».
    static func lengsteDag(aar: Int, lat: Double, lon: Double) -> Int? {
        var komp: DateComponents = DateComponents()
        komp.year = aar
        komp.month = 6
        komp.day = 21
        guard let d = TVTid.kalender.date(from: komp) else { return nil }
        let s = sol(dag: d, lat: lat, lon: lon)
        guard let a = s.opp, let b = s.ned else { return solHoyde(d.addingTimeInterval(12 * 3600), lat: lat, lon: lon) > 0 ? 24 * 60 : 0 }
        return Int(b.timeIntervalSince(a) / 60)
    }
}
