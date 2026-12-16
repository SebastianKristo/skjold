import SwiftUI
import CoreGraphics

/* ---------------- Skjold Torden: Tordens egen himmel ----------------
   Tegnet i kode, ingen bilder. Samme himmel som web-appen (torden/public/himmel.js), med de samme tallene.

   Himmelen har en tilstand (klart, lettskyet, delvis skyet, skyet, overskyet, tåke, yr, regn, kraftig regn, sludd,
   snø og torden) og en tid (dag, natt eller skumring). Hver tilstand har sin egen gradient og sitt eget skydekke.

   Skyene er myke teksturer laget av støy (fbm) én gang per værtype, på en bakgrunnstråd. De lyses ovenfra, så toppene
   er lyse og bunnene mørkere. Tre til fem lag driver med vinden i ulik fart (parallakse). Over dem: regn med vinkel fra
   vinden, snø med dybde, sludd, tåkebanker, lyn, sol, måne (riktig fase), stjerner og stjerneskudd.

   Hver frame tegner bare ferdige bilder og noen hundre streker. 30 bilder i sekundet (20 i Strømsparing), og den står
   stille under ark og fullskjerm (tordenAnimasjonPause), når appen ikke er aktiv og med «Reduser bevegelse». */

// MARK: - Valget

enum TVSkyTid: String, Sendable {
    case dag, natt, skumring
}

enum TVSkyNedfall: String, Sendable {
    case ingen, regn, sludd, sno
}

enum TVSkyTilstand: String, Sendable, CaseIterable {
    case klart, lettskyet, delvis, skyet, overskyet, taake, yr, regn, kraftigRegn, sludd, sno, torden

    /// Hvor mye av himmelen skyene dekker (0–1).
    var dekke: Double {
        switch self {
        case .klart: return 0
        case .lettskyet: return 0.22
        case .delvis: return 0.45
        case .skyet: return 0.72
        case .overskyet: return 0.97
        case .taake: return 0.8
        case .yr: return 0.95
        case .regn: return 0.97
        case .kraftigRegn: return 1
        case .sludd: return 0.97
        case .sno: return 0.93
        case .torden: return 1
        }
    }

    /// Hvor tunge og mørke skyene er (0–1).
    var morke: Double {
        switch self {
        case .klart, .lettskyet: return 0
        case .delvis: return 0.05
        case .skyet: return 0.15
        case .overskyet: return 0.25
        case .taake: return 0.1
        case .yr: return 0.35
        case .regn: return 0.5
        case .kraftigRegn: return 0.7
        case .sludd: return 0.42
        case .sno: return 0.2
        case .torden: return 0.85
        }
    }

    var nedfall: TVSkyNedfall {
        switch self {
        case .yr, .regn, .kraftigRegn, .torden: return .regn
        case .sludd: return .sludd
        case .sno: return .sno
        default: return .ingen
        }
    }
}

/// Alt himmelen trenger å vite.
struct TVSkyValg: Equatable, Sendable {
    var tilstand: TVSkyTilstand = .delvis
    var tid: TVSkyTid = .dag
    var dekke: Double = 0.45
    var morke: Double = 0.05
    var nedfall: TVSkyNedfall = .ingen
    /// Hvor mye som faller (0–1).
    var styrke: Double = 0
    var torden: Bool = false
    var byger: Bool = false
    var taake: Bool = false
    /// Vinden langs skjermen: positiv mot høyre.
    var vindX: Double = 0.15
    /// Hvor langt sola har kommet gjennom dagen (0 ved soloppgang, 1 ved solnedgang).
    var solF: Double = 0.4

    /// Teksturene avhenger bare av dette.
    var teksturNokkel: String { "\(tilstand.rawValue)-\(tid.rawValue)-\(byger)-\(Int((dekke * 100).rounded()))" }

    /// Fra værkoden (WMO), dag/natt, vinden og sola.
    static func fra(code: Int, isDay: Bool, vind: Double, vindRetning: Double?, oppgang: Date?, nedgang: Date?, naa: Date) -> TVSkyValg {
        var v: TVSkyValg = TVSkyValg()
        var styrke: Double = 0.7
        var tilstand: TVSkyTilstand = .delvis
        var byger: Bool = false
        switch code {
        case 0: tilstand = .klart
        case 1: tilstand = .lettskyet
        case 2: tilstand = .delvis
        case 3: tilstand = .overskyet
        case 45, 48: tilstand = .taake
        case 51, 53, 55: tilstand = .yr; styrke = code == 55 ? 0.45 : 0.3
        case 56, 57: tilstand = .sludd; styrke = code == 57 ? 0.7 : 0.45
        case 61: tilstand = .yr; styrke = 0.45
        case 63: tilstand = .regn; styrke = 0.7
        case 65: tilstand = .kraftigRegn; styrke = 1
        case 66, 67: tilstand = .sludd; styrke = code == 67 ? 1 : 0.45
        case 71, 77: tilstand = .sno; styrke = 0.45
        case 73: tilstand = .sno; styrke = 0.7
        case 75: tilstand = .sno; styrke = 1
        case 80: tilstand = .yr; styrke = 0.45; byger = true
        case 81: tilstand = .regn; styrke = 0.7; byger = true
        case 82: tilstand = .kraftigRegn; styrke = 1; byger = true
        case 85: tilstand = .sno; styrke = 0.45; byger = true
        case 86: tilstand = .sno; styrke = 1; byger = true
        case 95: tilstand = .torden; styrke = 0.7
        case 96: tilstand = .torden; styrke = 0.85
        case 99: tilstand = .torden; styrke = 1
        default: tilstand = code > 3 ? .overskyet : .delvis
        }
        v.tilstand = tilstand
        v.dekke = tilstand.dekke
        v.morke = tilstand.morke
        v.nedfall = tilstand.nedfall
        v.styrke = v.nedfall == .ingen ? 0 : styrke
        v.torden = tilstand == .torden
        v.taake = tilstand == .taake
        v.byger = byger
        // Byger: skyene sprekker opp, så himmelen synes mellom dem.
        if byger {
            v.dekke = Swift.min(v.dekke, 0.74)
            v.morke *= 0.8
        }
        if tilstand == .sno && styrke >= 1 { v.morke = 0.4 }
        // Tiden på døgnet: skumring 45 minutter rundt soloppgang og solnedgang.
        var tid: TVSkyTid = isDay ? .dag : .natt
        if let opp = oppgang, abs(naa.timeIntervalSince(opp)) < 45 * 60 { tid = .skumring }
        if let ned = nedgang, abs(naa.timeIntervalSince(ned)) < 45 * 60 { tid = .skumring }
        v.tid = tid
        if let opp = oppgang, let ned = nedgang, ned > opp {
            let f: Double = naa.timeIntervalSince(opp) / ned.timeIntervalSince(opp)
            v.solF = Swift.min(1, Swift.max(0, f))
        }
        // MET og Open-Meteo oppgir retningen vinden kommer fra.
        if let r = vindRetning {
            let x: Double = sin((r + 180) * Double.pi / 180) * vind / 9
            v.vindX = Swift.max(-1.5, Swift.min(1.5, x))
        }
        return v
    }

    /// Valget for en værside.
    /// husk: himmelen på hele skjermen (ikke kortene i lista) lagrer været, så oppstarten viser det samme.
    static func fra(_ w: WeatherFull?, naa: Date = Date(), husk: Bool = false) -> TVSkyValg {
        guard let w else { return TVSisteHimmel.valg(naa: naa) }
        if husk { TVSisteHimmel.husk(w) }
        // Dag eller natt etter sola på stedet i dag når den er kjent (også i regn og tåke), ellers fra kilden.
        var dag: Bool = w.isDay
        if let opp = w.oppgang, let ned = w.nedgang, Calendar.current.isDate(opp, inSameDayAs: naa) { dag = naa >= opp && naa < ned }
        return TVSkyValg.fra(code: w.code, isDay: dag, vind: w.wind, vindRetning: w.windDir,
                             oppgang: w.oppgang, nedgang: w.nedgang, naa: naa)
    }
}

/// Det siste været som ble vist, lagret i UserDefaults. Ved oppstart (før været er hentet) viser himmelen dette i
/// stedet for en standardhimmel, så den ikke blinker med feil vær.
enum TVSisteHimmel {
    private static let nokkel: String = "torden.sisteHimmel"
    nonisolated(unsafe) private static var sist: String = ""

    static func husk(_ w: WeatherFull) {
        var d: [String: Double] = ["code": Double(w.code), "dag": w.isDay ? 1 : 0, "vind": w.wind, "tid": Date().timeIntervalSince1970]
        if let r = w.windDir { d["retning"] = r }
        if let o = w.oppgang { d["opp"] = o.timeIntervalSince1970 }
        if let n = w.nedgang { d["ned"] = n.timeIntervalSince1970 }
        // Skriver bare når været har endret seg (body tegnes ofte).
        let merke: String = "\(w.code)-\(w.isDay)-\(Int(w.wind))-\(Int(w.windDir ?? -1))"
        guard merke != sist else { return }
        sist = merke
        UserDefaults.standard.set(d, forKey: nokkel)
    }

    static func valg(naa: Date) -> TVSkyValg {
        guard let d = UserDefaults.standard.dictionary(forKey: nokkel) as? [String: Double], let code = d["code"],
              naa.timeIntervalSince1970 - (d["tid"] ?? 0) < 12 * 3600 else {
            return TVSkyValg.fra(code: 2, isDay: WxFmt22.dayByClock(), vind: 3, vindRetning: nil, oppgang: nil, nedgang: nil, naa: naa)
        }
        let opp: Date? = d["opp"].map { Date(timeIntervalSince1970: $0) }
        let ned: Date? = d["ned"].map { Date(timeIntervalSince1970: $0) }
        // Dag eller natt etter sola i dag når den er kjent, ellers som sist.
        var dag: Bool = (d["dag"] ?? 1) > 0
        if let opp, let ned, Calendar.current.isDate(opp, inSameDayAs: naa) { dag = naa >= opp && naa < ned }
        return TVSkyValg.fra(code: Int(code), isDay: dag, vind: d["vind"] ?? 3, vindRetning: d["retning"], oppgang: opp, nedgang: ned, naa: naa)
    }
}

// MARK: - Tall og farger

/// Tallgeneratoren fra web-appen (Park–Miller), så skyene får samme form begge steder.
struct TVSkyFro {
    private var s: Int64

    init(_ n: Int) {
        var v: Int64 = Int64(n) % 2147483647
        if v <= 0 { v = 1 }
        s = v
    }

    mutating func neste() -> Double {
        s = (s * 16807) % 2147483647
        return Double(s) / 2147483647
    }
}

/// En farge som tall (0–255).
struct TVRGB: Equatable, Sendable {
    var r: Double
    var g: Double
    var b: Double

    init(_ r: Double, _ g: Double, _ b: Double) {
        self.r = r
        self.g = g
        self.b = b
    }

    init(hex: String) {
        let s: String = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
        let v: UInt64 = UInt64(s, radix: 16) ?? 0
        r = Double((v >> 16) & 0xFF)
        g = Double((v >> 8) & 0xFF)
        b = Double(v & 0xFF)
    }

    func bland(_ o: TVRGB, _ k: Double) -> TVRGB {
        TVRGB(r + (o.r - r) * k, g + (o.g - g) * k, b + (o.b - b) * k)
    }

    func ganget(_ k: Double) -> TVRGB { TVRGB(r * k, g * k, b * k) }

    var avrundet: TVRGB { TVRGB(r.rounded(), g.rounded(), b.rounded()) }

    func farge(_ a: Double = 1) -> Color {
        Color(red: r / 255, green: g / 255, blue: b / 255, opacity: a)
    }
}

enum TVSkyMat {
    static func klem(_ x: Double, _ a: Double = 0, _ b: Double = 1) -> Double { x < a ? a : (x > b ? b : x) }

    static func glatt(_ a: Double, _ b: Double, _ x: Double) -> Double {
        let k: Double = klem((x - a) / (b - a))
        return k * k * (3 - 2 * k)
    }

    static func frac(_ x: Double) -> Double { x - floor(x) }

    static func hash(_ n: Int) -> Double {
        let m: Int64 = Int64(n) &* 2654435761 &+ 97
        let pos: Int64 = m < 0 ? (m == Int64.min ? 1 : -m) : m
        var r: TVSkyFro = TVSkyFro(Int(pos % 2147483647))
        _ = r.neste()
        return r.neste()
    }
}

/// Gradientene: topp, midt og horisont, for klar, grå og tung himmel. Samme tall som HIMMEL i himmel.js.
enum TVSkyFarger {
    private static func sett(_ tid: TVSkyTid) -> [[String]] {
        switch tid {
        case .dag: return [["#1a56b8", "#3b82d4", "#9dc8f0"], ["#55667a", "#788796", "#a9b4c0"], ["#232a35", "#363f4c", "#56606c"]]
        case .natt: return [["#030816", "#0b1834", "#1f3360"], ["#0e121a", "#19202b", "#2b333f"], ["#06080c", "#0f1319", "#1c2128"]]
        case .skumring: return [["#141d4a", "#5b4a8c", "#f2a274"], ["#272a3b", "#4a495b", "#8e7f80"], ["#131419", "#25252e", "#423c40"]]
        }
    }

    /// Topp, midt og horisont.
    static func himmel(_ v: TVSkyValg) -> [TVRGB] {
        let s: [[String]] = sett(v.tid)
        let graa: Double = TVSkyMat.glatt(0.45, 0.95, v.dekke)
        var ut: [TVRGB] = []
        for i in 0..<3 {
            let klar: TVRGB = TVRGB(hex: s[0][i])
            let gr: TVRGB = TVRGB(hex: s[1][i])
            let tung: TVRGB = TVRGB(hex: s[2][i])
            ut.append(klar.bland(gr, graa).bland(tung, v.morke))
        }
        return ut
    }

    /// Skyene: lys topp og skyggeside. Samme tall som SKY i himmel.js.
    static func sky(_ v: TVSkyValg) -> (lys: TVRGB, skygge: TVRGB) {
        let lys: [String]
        let skygge: [String]
        switch v.tid {
        case .dag:
            lys = ["#ffffff", "#dfe4ea", "#8a929c"]
            skygge = ["#aab7c8", "#8b96a4", "#363d47"]
        case .natt:
            lys = ["#56627c", "#3a4252", "#262b34"]
            skygge = ["#1a2132", "#161b24", "#0b0e13"]
        case .skumring:
            lys = ["#ffd0ae", "#b7a2a0", "#6e6468"]
            skygge = ["#5e5175", "#4b4757", "#26252c"]
        }
        let graa: Double = TVSkyMat.glatt(0.5, 1, v.dekke) * 0.6
        let l: TVRGB = TVRGB(hex: lys[0]).bland(TVRGB(hex: lys[1]), graa).bland(TVRGB(hex: lys[2]), v.morke)
        let s: TVRGB = TVRGB(hex: skygge[0]).bland(TVRGB(hex: skygge[1]), graa).bland(TVRGB(hex: skygge[2]), v.morke)
        return (l, s)
    }
}

// MARK: - Støy og teksturer (regnes ut på en bakgrunnstråd)

/// Permutasjonstabellen fra web-appen (samme frø), dobbel lengde.
let tvSkyPerm: [Int] = {
    var r: TVSkyFro = TVSkyFro(1234)
    var p: [Int] = Array(0..<256)
    var i: Int = 255
    while i > 0 {
        let j: Int = Int(floor(r.neste() * Double(i + 1)))
        p.swapAt(i, j)
        i -= 1
    }
    return p + p
}()

enum TVSkyStoy {
    static func verdi(_ x: Double, _ y: Double, _ periode: Int, _ s: Int) -> Double {
        let xf: Double = floor(x)
        let yf: Double = floor(y)
        let xi: Int = Int(xf)
        let yi: Int = Int(yf)
        let fx: Double = x - xf
        let fy: Double = y - yf
        let x0: Int = ((xi % periode) + periode) % periode
        let x1: Int = (x0 + 1) % periode
        let y0: Int = (yi + s) & 255
        let y1: Int = (y0 + 1) & 255
        let p: [Int] = tvSkyPerm
        let a: Double = Double(p[p[x0] + y0])
        let b: Double = Double(p[p[x1] + y0])
        let c: Double = Double(p[p[x0] + y1])
        let d: Double = Double(p[p[x1] + y1])
        let u: Double = fx * fx * (3 - 2 * fx)
        let w: Double = fy * fy * (3 - 2 * fy)
        let topp: Double = a + (b - a) * u
        let bunn: Double = c + (d - c) * u
        return (topp * (1 - w) + bunn * w) / 255
    }

    /// fbm: u i 0–1 (går rundt), v i tekstur-enheter. periode: antall celler på tvers i første oktav.
    static func fbm(_ u: Double, _ v: Double, _ periode: Int, _ oktaver: Int, _ s: Int) -> Double {
        var sum: Double = 0
        var amp: Double = 0.5
        var norm: Double = 0
        var p: Int = periode
        for o in 0..<oktaver {
            sum += amp * verdi(u * Double(p), v * Double(p), p, s + o * 31)
            norm += amp
            amp *= 0.5
            p *= 2
        }
        return sum / norm
    }
}

/// Et bilde som tall (RGBA, ferdig ganget med alfa).
struct TVSkyPiksler: Sendable, Codable {
    let bredde: Int
    let hoyde: Int
    let data: [UInt8]

    init(bredde: Int, hoyde: Int, data: [UInt8]) {
        self.bredde = bredde
        self.hoyde = hoyde
        self.data = data
    }

    // Pikslene lagres som Data (raskt i binær plist), ikke som en liste med tall.
    private enum Nokler: String, CodingKey { case bredde, hoyde, data }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Nokler.self)
        bredde = try c.decode(Int.self, forKey: .bredde)
        hoyde = try c.decode(Int.self, forKey: .hoyde)
        data = [UInt8](try c.decode(Data.self, forKey: .data))
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Nokler.self)
        try c.encode(bredde, forKey: .bredde)
        try c.encode(hoyde, forKey: .hoyde)
        try c.encode(Data(data), forKey: .data)
    }

    func cgBilde() -> CGImage? {
        let d: Data = Data(data)
        guard let kilde: CGDataProvider = CGDataProvider(data: d as CFData) else { return nil }
        let info: CGBitmapInfo = CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue)
        return CGImage(width: bredde, height: hoyde, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: bredde * 4,
                       space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: info, provider: kilde, decode: nil,
                       shouldInterpolate: true, intent: .defaultIntent)
    }
}

enum TVSkyForm: String, Sendable, Codable {
    /// Et dekke.
    case lag
    /// Tynne, strakte skyer og tåke.
    case slor
    /// Enkeltskyer (bygeskyer).
    case byge
}

/// Ett lag. Samme tall som skyLagFor i himmel.js. y0: toppen (del av høyden). bredde: hvor langt laget er før det går
/// rundt, i «enheter» (0,75 × √(bredde × høyde) av skjermen). hf: høyden som del av bredden. fart: enheter i sekundet.
struct TVSkyLag: Sendable, Codable {
    var form: TVSkyForm
    var y0: Double
    var y1: Double = 0
    var hf: Double = 0.2
    var bredde: Double
    var fart: Double
    var alfa: Double
    var dekning: Double = 0.5
    var periode: Int = 4
    var strekk: Double = 1
    var fro: Int
    var morkere: Double = 0
    var antall: Int = 0
    var str: Double = 0.5
}

/// Der en bygesky står i laget.
struct TVSkyPlass: Sendable, Codable {
    let x: Double
    let y: Double
    let str: Double
    let variant: Int
}

/// Et lag med ferdige tall.
struct TVSkyLagData: Sendable, Codable {
    let lag: TVSkyLag
    let tekstur: TVSkyPiksler?
    let skyer: [TVSkyPlass]
}

/// Alt som regnes ut på forhånd for én himmel.
struct TVSkyData: Sendable, Codable {
    let lag: [TVSkyLagData]
    let taake: [TVSkyLagData]
    let bygeBilder: [Int: TVSkyPiksler]
}

enum TVSkyBygger {
    static func lagFor(_ v: TVSkyValg) -> [TVSkyLag] {
        let d: Double = v.dekke
        let m: Double = v.morke
        let tett: Bool = d > 0.8
        var lag: [TVSkyLag] = []
        // Høyt slør (fjernest).
        if d > 0.05 && d < 0.99 {
            lag.append(TVSkyLag(form: .slor, y0: -0.03, hf: 0.22, bredde: 2.4, fart: 0.01, alfa: 0.3 + d * 0.3,
                                dekning: 0.3 + d * 0.3, periode: 4, strekk: 3, fro: 11))
        }
        // Dekket bak alt når himmelen er tett, og et lavere, mer oppbrutt dekke foran det.
        if d > 0.6 {
            lag.append(TVSkyLag(form: .lag, y0: -0.12, hf: 0.66, bredde: 2.2, fart: 0.016, alfa: TVSkyMat.glatt(0.6, 0.95, d),
                                dekning: 0.5 + d * 0.42, periode: 4, strekk: 1.4, fro: 23))
        }
        if tett {
            lag.append(TVSkyLag(form: .lag, y0: 0.02, hf: 0.45, bredde: 2.6, fart: 0.03, alfa: 0.85,
                                dekning: 0.62, periode: 6, strekk: 1.3, fro: 31))
        }
        // Bygeskyer bak (mindre og høyere), i midten og foran (større og lavere). Ikke når himmelen er tett.
        if !v.taake && !tett {
            if d > 0.1 {
                lag.append(TVSkyLag(form: .byge, y0: 0.02, y1: 0.2, bredde: 2.4, fart: 0.008, alfa: 0.9, fro: 37,
                                    antall: Int((2 + d * 9).rounded()), str: 0.42))
            }
            if d > 0.15 {
                lag.append(TVSkyLag(form: .byge, y0: 0.08, y1: 0.32, bredde: 2.6, fart: 0.012, alfa: 0.96, fro: 53,
                                    antall: Int((1 + d * 6).rounded()), str: 0.62))
            }
            if d > 0.35 {
                lag.append(TVSkyLag(form: .byge, y0: 0.18, y1: 0.42, bredde: 3, fart: 0.018, alfa: 1, fro: 61,
                                    antall: Int((d * 4).rounded()), str: 0.9))
            }
        }
        // Lave, mørke skyfiller under regnskyene.
        if m > 0.3 && v.nedfall != .ingen {
            lag.append(TVSkyLag(form: .slor, y0: 0.26, hf: 0.22, bredde: 2.6, fart: 0.026, alfa: 0.45 + m * 0.4,
                                dekning: 0.3 + m * 0.25, periode: 6, strekk: 1.8, fro: 71, morkere: 0.3))
        }
        return lag
    }

    /// Regner ut alt for én himmel. Tungt (noen titalls millisekunder): kjøres på en bakgrunnstråd.
    static func bygg(_ v: TVSkyValg) -> TVSkyData {
        let farger: (lys: TVRGB, skygge: TVRGB) = TVSkyFarger.sky(v)
        let lys: TVRGB = farger.lys.avrundet
        let skygge: TVRGB = farger.skygge.avrundet
        let tyngde: Double = (v.morke * 100).rounded() / 100
        var ut: [TVSkyLagData] = []
        var bilder: [Int: TVSkyPiksler] = [:]
        for l in lagFor(v) {
            if l.form == .byge {
                // Skyene i laget: fast plass langs laget, litt ulik høyde og størrelse.
                var r: TVSkyFro = TVSkyFro(l.fro)
                var skyer: [TVSkyPlass] = []
                for i in 0..<Swift.max(0, l.antall) {
                    let variant: Int = Int(floor(r.neste() * 6)) + 1
                    let x: Double = (Double(i) + r.neste() * 0.7) / Double(l.antall)
                    let y: Double = l.y0 + (l.y1 - l.y0) * r.neste()
                    let s: Double = l.str * (0.7 + r.neste() * 0.6)
                    skyer.append(TVSkyPlass(x: x, y: y, str: s, variant: variant))
                    if bilder[variant] == nil { bilder[variant] = bygeSky(variant, lys: lys, skygge: skygge) }
                }
                ut.append(TVSkyLagData(lag: l, tekstur: nil, skyer: skyer))
            } else {
                let k: Double = 1 - l.morkere
                let b: Int = Int((l.bredde * 220).rounded())
                let h: Int = Int((Double(b) * l.hf).rounded())
                let dekning: Double = (l.dekning * 100).rounded() / 100
                let t: TVSkyPiksler = tekstur(bredde: b, hoyde: h, periode: l.periode, form: l.form, dekning: dekning,
                                              fro: l.fro, lys: lys.ganget(k).avrundet, skygge: skygge.ganget(k).avrundet,
                                              strekk: l.strekk, tyngde: tyngde)
                ut.append(TVSkyLagData(lag: l, tekstur: t, skyer: []))
            }
        }
        var taake: [TVSkyLagData] = []
        if v.taake {
            let f: TVRGB = v.tid == .natt ? TVRGB(70, 78, 92) : (v.tid == .skumring ? TVRGB(190, 170, 170) : TVRGB(214, 220, 228))
            for i in 0..<3 {
                let l: TVSkyLag = TVSkyLag(form: .slor, y0: 0.34 + Double(i) * 0.17, hf: 0.2, bredde: 2.6,
                                           fart: 0.006 + Double(i) * 0.006, alfa: 0.6 + Double(i) * 0.15, fro: 90 + i)
                let t: TVSkyPiksler = tekstur(bredde: 572, hoyde: 114, periode: 4, form: .slor, dekning: 0.62, fro: 90 + i,
                                              lys: f, skygge: f.ganget(0.86).avrundet, strekk: 2.5, tyngde: 0)
                taake.append(TVSkyLagData(lag: l, tekstur: t, skyer: []))
            }
        }
        return TVSkyData(lag: ut, taake: taake, bygeBilder: bilder)
    }

    /// Et lag (dekke eller slør) som går rundt i x og tones ut øverst og nederst. Lyset kommer ovenfra.
    static func tekstur(bredde b: Int, hoyde h: Int, periode: Int, form: TVSkyForm, dekning: Double, fro s: Int,
                        lys: TVRGB, skygge: TVRGB, strekk: Double, tyngde: Double) -> TVSkyPiksler {
        let antall: Int = b * h
        var tett: [Double] = [Double](repeating: 0, count: antall)
        var raa: [Double] = [Double](repeating: 0, count: antall)
        var kant: [Double] = [Double](repeating: 0, count: h)
        let aspekt: Double = Double(h) / Double(b) * strekk
        let erLag: Bool = form == .lag
        let halv: Int = Swift.max(2, periode >> 1)
        for y in 0..<h {
            let v: Double = Double(y) / Double(h)
            // Myke kanter øverst og nederst (ganges med tettheten, så kanten blir en gradient, ikke en strek).
            let inn: Double = TVSkyMat.glatt(0, erLag ? 0.08 : 0.22, v)
            let ut: Double = 1 - TVSkyMat.glatt(erLag ? 0.5 : 0.7, 1, v)
            kant[y] = inn * ut
            let vu: Double = v * aspekt
            let profil: Double = erLag ? 0 : -abs(v - 0.5) * 0.4
            for x in 0..<b {
                let u: Double = Double(x) / Double(b)
                // Litt «domain warp» gjør kantene mer levende enn ren fbm.
                let vr: Double = TVSkyStoy.fbm(u, vu + 3.1, halv, 2, s + 7) - 0.5
                let n: Double = TVSkyStoy.fbm(u + vr * (0.5 / Double(periode)), vu + vr * 0.4 / Double(periode), periode, 5, s)
                let d: Double = n + profil + dekning - 0.5
                raa[y * b + x] = n
                tett[y * b + x] = erLag ? TVSkyMat.glatt(0.16, 0.42, d) : TVSkyMat.glatt(0.12, 0.6, d)
            }
        }
        var px: [UInt8] = [UInt8](repeating: 0, count: antall * 4)
        let faktorer: [Double] = [0.02, 0.05, 0.1, 0.17]
        var steg: [Int] = []
        for k in faktorer { steg.append(Swift.max(1, Int((Double(b) * k / Double(periode)).rounded()))) }
        for y in 0..<h {
            for x in 0..<b {
                let i: Int = y * b + x
                let d: Double = tett[i] * kant[y]
                if d <= 0.002 { continue }
                // Over toppen av laget regnes skya som om den fortsetter, så toppen ikke får en lys strek.
                var over: Double = 0
                for k in 0..<4 {
                    let yy: Int = Swift.max(0, y - steg[k])
                    over += tett[yy * b + x] * (k < 2 ? 0.36 : 0.24)
                }
                let l: Double = TVSkyMat.klem(1 - over * 0.9 - tett[i] * 0.1)
                // Et dekke sett nedenfra: tynne partier er lyse, tykke mørke. Relieff gir lyse kanter mot lyset.
                let opp: Double = tett[Swift.max(0, y - 3) * b + x]
                let ned: Double = tett[Swift.min(h - 1, y + 3) * b + x]
                var lk: Double = 0.6 + l * 0.4
                if erLag {
                    lk = TVSkyMat.klem(1.25 - TVSkyMat.glatt(0.3, 0.75, raa[i]) * 1.15 + (ned - opp) * 0.5) * (1 - tyngde * 0.45)
                }
                let f: TVRGB = skygge.bland(lys, lk)
                let a: Double = pow(d, 0.8)
                skriv(&px, i, f, a)
            }
        }
        return TVSkyPiksler(bredde: b, hoyde: h, data: px)
    }

    /// Én bygesky: en sum av mange myke dotter (gaussiske) med flat bunn og rund topp. Støy river opp kantene, og
    /// lyset gjør toppene lyse og buken mørk.
    static func bygeSky(_ froTall: Int, lys: TVRGB, skygge: TVRGB) -> TVSkyPiksler {
        let bb: Int = 256
        let hh: Int = 160
        let bd: Double = Double(bb)
        let hd: Double = Double(hh)
        let bunnY: Double = hd * 0.8
        var r: TVSkyFro = TVSkyFro(froTall * 977 + 13)
        var tett: [Double] = [Double](repeating: 0, count: bb * hh)
        let hoyde: Double = 0.45 + r.neste() * 0.35
        let skjev: Double = (r.neste() - 0.5) * 0.3
        for _ in 0..<110 {
            let x01: Double = 0.12 + 0.76 * r.neste()
            let e: Double = pow(Swift.max(0, sin(Double.pi * TVSkyMat.klem(x01 + skjev * (x01 - 0.5)))), 0.9)
            let topp: Double = bunnY - e * hd * hoyde * (0.75 + 0.25 * r.neste())
            let cy: Double = bunnY - (bunnY - topp) * pow(r.neste(), 0.7)
            let cx: Double = x01 * bd
            let rad: Double = hd * (0.04 + 0.08 * r.neste()) * (0.6 + 0.4 * e)
            let rr: Double = rad * rad
            let x0: Int = Swift.max(0, Int(floor(cx - rad * 2.2)))
            let x1: Int = Swift.min(bb - 1, Int(ceil(cx + rad * 2.2)))
            let y0: Int = Swift.max(0, Int(floor(cy - rad * 2.2)))
            let y1: Int = Swift.min(hh - 1, Int(ceil(cy + rad * 2.2)))
            if x0 > x1 || y0 > y1 { continue }
            for y in y0...y1 {
                let dy: Double = Double(y) - cy
                for x in x0...x1 {
                    let dx: Double = Double(x) - cx
                    tett[y * bb + x] += exp(-(dx * dx + dy * dy) / rr) * 0.5
                }
            }
        }
        // Støy på kantene og flat bunn.
        for y in 0..<hh {
            let kutt: Double = 1 - TVSkyMat.glatt(bunnY - hd * 0.05, bunnY + hd * 0.06, Double(y))
            for x in 0..<bb {
                let i: Int = y * bb + x
                let n: Double = TVSkyStoy.fbm(Double(x) / bd, Double(y) / bd + Double(froTall) * 0.37, 10, 4, froTall)
                tett[i] = TVSkyMat.glatt(0.2, 1.2, tett[i] + (n - 0.5) * 1.1) * kutt
            }
        }
        uskarp(&tett, bb, hh, 3)
        var px: [UInt8] = [UInt8](repeating: 0, count: bb * hh * 4)
        let steg: [Int] = [4, 9, 16, 26]
        for y in 0..<hh {
            for x in 0..<bb {
                let i: Int = y * bb + x
                let d: Double = tett[i]
                if d <= 0.002 { continue }
                var over: Double = 0
                for k in 0..<4 {
                    let yy: Int = y - steg[k]
                    if yy >= 0 { over += tett[yy * bb + x] * 0.25 }
                }
                // Relieff: flatene som vender opp mot lyset er lysere, de som vender ned er mørkere.
                let opp: Double = tett[Swift.max(0, y - 4) * bb + x]
                let ned: Double = tett[Swift.min(hh - 1, y + 4) * bb + x]
                let relieff: Double = (ned - opp) * 1.4 * d
                // Mørkere mot bunnen.
                let dyp: Double = TVSkyMat.glatt(bunnY - hd * hoyde, bunnY, Double(y))
                let l: Double = TVSkyMat.klem(0.97 - over * 0.4 - dyp * 0.55 + relieff)
                let f: TVRGB = skygge.bland(lys, l)
                skriv(&px, i, f, pow(d, 1.5))
            }
        }
        return TVSkyPiksler(bredde: bb, hoyde: hh, data: px)
    }

    /// Myk boksuskarphet (to ganger vannrett og loddrett).
    static func uskarp(_ a: inout [Double], _ b: Int, _ h: Int, _ r: Int) {
        var tmp: [Double] = [Double](repeating: 0, count: a.count)
        let n: Double = Double(2 * r + 1)
        for _ in 0..<2 {
            for y in 0..<h {
                for x in 0..<b {
                    var sum: Double = 0
                    for k in -r...r { sum += a[y * b + Swift.min(b - 1, Swift.max(0, x + k))] }
                    tmp[y * b + x] = sum / n
                }
            }
            for y in 0..<h {
                for x in 0..<b {
                    var sum: Double = 0
                    for k in -r...r { sum += tmp[Swift.min(h - 1, Swift.max(0, y + k)) * b + x] }
                    a[y * b + x] = sum / n
                }
            }
        }
    }

    /// Skriver én piksel, ferdig ganget med alfa.
    private static func skriv(_ px: inout [UInt8], _ i: Int, _ f: TVRGB, _ a: Double) {
        let al: Double = TVSkyMat.klem(a)
        let o: Int = i * 4
        px[o] = UInt8(TVSkyMat.klem(f.r * al, 0, 255).rounded())
        px[o + 1] = UInt8(TVSkyMat.klem(f.g * al, 0, 255).rounded())
        px[o + 2] = UInt8(TVSkyMat.klem(f.b * al, 0, 255).rounded())
        px[o + 3] = UInt8(TVSkyMat.klem(255 * al, 0, 255).rounded())
    }
}

// MARK: - Ferdige bilder (hovedtråden)

/// Et lag med ferdige bilder.
struct TVSkyFerdigLag {
    let lag: TVSkyLag
    let bilde: Image?
    let skyer: [(plass: TVSkyPlass, bilde: Image)]
}

/// Bildene for én himmel, klare til å tegnes.
struct TVSkyFerdig {
    let lag: [TVSkyFerdigLag]
    let taake: [TVSkyFerdigLag]

    init(_ data: TVSkyData) {
        var bygeBilder: [Int: Image] = [:]
        for (k, p) in data.bygeBilder {
            if let cg = p.cgBilde() { bygeBilder[k] = Image(decorative: cg, scale: 1).interpolation(.high) }
        }
        func lagBilder(_ liste: [TVSkyLagData]) -> [TVSkyFerdigLag] {
            var ut: [TVSkyFerdigLag] = []
            for d in liste {
                var bilde: Image? = nil
                if let t = d.tekstur, let cg = t.cgBilde() { bilde = Image(decorative: cg, scale: 1).interpolation(.high) }
                var skyer: [(plass: TVSkyPlass, bilde: Image)] = []
                for p in d.skyer {
                    if let b = bygeBilder[p.variant] { skyer.append((plass: p, bilde: b)) }
                }
                ut.append(TVSkyFerdigLag(lag: d.lag, bilde: bilde, skyer: skyer))
            }
            return ut
        }
        lag = lagBilder(data.lag)
        taake = lagBilder(data.taake)
    }
}

extension TVSkyFerdig: @unchecked Sendable {}

/// Himlene lagret under Caches, så skyene er klare med en gang når appen starter igjen. Versjonen i filnavnet økes
/// når utregningen endres (TVSkyBygger), så gamle himler ikke brukes.
enum TVSkyDisk {
    private static let versjon: Int = 1

    private static func fil(_ nokkel: String) -> URL? {
        guard let d = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        let mappe: URL = d.appendingPathComponent("torden-himmel", isDirectory: true)
        try? FileManager.default.createDirectory(at: mappe, withIntermediateDirectories: true)
        let navn: String = nokkel.replacingOccurrences(of: "/", with: "_")
        return mappe.appendingPathComponent("v\(versjon)-\(navn).plist")
    }

    static func les(_ nokkel: String) -> TVSkyData? {
        guard let f = fil(nokkel), let d = try? Data(contentsOf: f) else { return nil }
        return try? PropertyListDecoder().decode(TVSkyData.self, from: d)
    }

    static func skriv(_ nokkel: String, _ data: TVSkyData) {
        guard let f = fil(nokkel) else { return }
        let e = PropertyListEncoder()
        e.outputFormat = .binary
        guard let d = try? e.encode(data) else { return }
        try? d.write(to: f, options: .atomic)
    }
}

/// De ferdige himlene, så de ikke regnes ut på nytt når du blar tilbake til et sted.
@MainActor
enum TVSkyLager {
    private static var lager: [String: TVSkyFerdig] = [:]
    private static var rekkefolge: [String] = []

    static func hent(_ nokkel: String) -> TVSkyFerdig? { lager[nokkel] }

    /// Lager himmelen på en bakgrunnstråd: fra disken (regnet ut ved en tidligere oppstart), ellers regnes den ut og
    /// lagres til neste gang. Bildene gjøres også klare der, så hovedtråden ikke hakker når et nytt sted vises.
    static func lag(_ v: TVSkyValg, _ nokkel: String, prioritet: TaskPriority) async -> (TVSkyFerdig, Bool) {
        await Task.detached(priority: prioritet) { () -> (TVSkyFerdig, Bool) in
            if let d = TVSkyDisk.les(nokkel) { return (TVSkyFerdig(d), true) }
            let d: TVSkyData = TVSkyBygger.bygg(v)
            TVSkyDisk.skriv(nokkel, d)
            return (TVSkyFerdig(d), false)
        }.value
    }

    /// Gjør himlene klare på forhånd (f.eks. for stedene ved siden av), så de er klare før du sveiper dit.
    @MainActor static func forvarm(_ valg: [TVSkyValg]) {
        var sett: Set<String> = []
        let mangler: [TVSkyValg] = valg.filter { lager[$0.teksturNokkel] == nil && sett.insert($0.teksturNokkel).inserted }
        guard !mangler.isEmpty else { return }
        Task { @MainActor in
            for v in mangler {
                let nokkel: String = v.teksturNokkel
                guard lager[nokkel] == nil else { continue }
                let (f, _) = await lag(v, nokkel, prioritet: .utility)
                lagre(nokkel, f)
            }
        }
    }

    static func lagre(_ nokkel: String, _ f: TVSkyFerdig) {
        if lager[nokkel] == nil { rekkefolge.append(nokkel) }
        lager[nokkel] = f
        // Høyst åtte himler i minnet.
        while rekkefolge.count > 8 {
            let gammel: String = rekkefolge.removeFirst()
            lager[gammel] = nil
        }
    }
}

// MARK: - Partiklene

struct TVSkyPartikkel {
    let x: Double
    let y: Double
    let z: Double
    let f: Double
    let fase: Double
}

enum TVSkyPartikler {
    /// Stjernene (samme frø som web-appen).
    static let stjerner: [TVSkyPartikkel] = {
        var r: TVSkyFro = TVSkyFro(7)
        var ut: [TVSkyPartikkel] = []
        for _ in 0..<130 {
            let x: Double = r.neste()
            let y: Double = r.neste() * 0.75
            let z: Double = 0.4 + r.neste() * 1.3
            let f: Double = 0.5 + r.neste() * 1.5
            let fase: Double = r.neste() * 6.28
            ut.append(TVSkyPartikkel(x: x, y: y, z: z, f: f, fase: fase))
        }
        return ut
    }()

    /// Regn og snø: plassen regnes ut fra tiden, ingen tilstand per partikkel.
    static let fall: [TVSkyPartikkel] = {
        var r: TVSkyFro = TVSkyFro(21)
        var ut: [TVSkyPartikkel] = []
        for _ in 0..<220 {
            let x: Double = r.neste()
            let y: Double = r.neste()
            let z: Double = r.neste()
            let f: Double = 0.8 + r.neste() * 0.4
            let fase: Double = r.neste() * 6.28
            ut.append(TVSkyPartikkel(x: x, y: y, z: z, f: f, fase: fase))
        }
        return ut
    }()
}

// MARK: - Tegningen

/// Tegner én frame. `kort`: himmelen i et kort i stedslista (uten sol, måne og lyn, og med færre partikler).
struct TVSkyTegner {
    let valg: TVSkyValg
    let ferdig: TVSkyFerdig?
    /// Skyene tones inn når de er ferdige (0–1).
    let inn: Double
    let t: Double
    let rolig: Bool
    let kort: Bool
    let maaneFase: Double

    func tegn(_ ctx: inout GraphicsContext, _ size: CGSize) {
        let b: Double = Double(size.width)
        let h: Double = Double(size.height)
        if b < 1 || h < 1 { return }
        let lyn: Double = kort ? 0 : lynStyrke()
        bakgrunn(&ctx, b, h)
        stjerner(&ctx, b, h)
        if !kort {
            if valg.tid == .natt { maane(&ctx, b, h) } else { sol(&ctx, b, h) }
        }
        skyer(&ctx, b, h, lyn)
        if !kort, valg.torden { lynGlimt(&ctx, b, h, lyn) }
        if valg.taake { taake(&ctx, b, h) }
        nedbor(&ctx, b, h)
        if !kort { bunn(&ctx, b, h) }
    }

    private func rekt(_ b: Double, _ h: Double) -> CGRect { CGRect(x: 0, y: 0, width: b, height: h) }

    /// Hvor sola står: følger dagen fra venstre til høyre. Lav ved skumring.
    private func solPlass(_ b: Double, _ h: Double) -> CGPoint {
        switch valg.tid {
        case .skumring: return CGPoint(x: b * 0.7, y: h * 0.5)
        case .natt: return CGPoint(x: b * 0.76, y: h * 0.14)
        case .dag:
            let f: Double = TVSkyMat.klem(valg.solF)
            return CGPoint(x: b * (0.18 + 0.64 * f), y: h * (0.3 - 0.2 * sin(Double.pi * f)))
        }
    }

    private func bakgrunn(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        let f: [TVRGB] = TVSkyFarger.himmel(valg)
        let g: Gradient = Gradient(stops: [
            Gradient.Stop(color: f[0].farge(), location: 0),
            Gradient.Stop(color: f[1].farge(), location: 0.55),
            Gradient.Stop(color: f[2].farge(), location: 1),
        ])
        let r: CGRect = rekt(b, h)
        ctx.fill(Path(r), with: .linearGradient(g, startPoint: CGPoint(x: 0, y: 0), endPoint: CGPoint(x: 0, y: h)))
        // Lys der sola står (eller sto), svakere jo tettere skyer.
        let aapen: Double = 1 - TVSkyMat.glatt(0.4, 1, valg.dekke) * 0.8
        let sp: CGPoint = solPlass(b, h)
        let varm: TVRGB = valg.tid == .skumring ? TVRGB(255, 170, 120) : (valg.tid == .dag ? TVRGB(255, 236, 200) : TVRGB(120, 140, 200))
        let styrke: Double = (valg.tid == .natt ? 0.12 : 0.32) * aapen
        let radius: Double = Swift.max(b, h) * (valg.tid == .skumring ? 0.9 : 0.7)
        let gl: Gradient = Gradient(colors: [varm.farge(styrke), varm.farge(0)])
        ctx.fill(Path(r), with: .radialGradient(gl, center: sp, startRadius: 0, endRadius: radius))
        // Dis ved horisonten.
        let lysere: TVRGB = f[2].bland(TVRGB(255, 255, 255), valg.tid == .dag ? 0.12 : 0.04)
        let dis: Gradient = Gradient(colors: [f[2].farge(0), lysere.farge(0.5)])
        let disRekt: CGRect = CGRect(x: 0, y: h * 0.6, width: b, height: h * 0.4)
        ctx.fill(Path(disRekt), with: .linearGradient(dis, startPoint: CGPoint(x: 0, y: h * 0.6), endPoint: CGPoint(x: 0, y: h)))
    }

    private func stjerner(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        let synlig: Double = valg.tid == .natt ? 1 : (valg.tid == .skumring ? 0.35 : 0)
        let klar: Double = synlig * (1 - TVSkyMat.glatt(0.2, 0.9, valg.dekke)) * (valg.nedfall != .ingen ? 0.4 : 1)
        if klar < 0.03 { return }
        for s in TVSkyPartikler.stjerner {
            let blink: Double = 0.35 + 0.65 * (0.5 + 0.5 * sin(t * s.f + s.fase))
            let a: Double = blink * klar * 0.85 * (1 - s.y * 0.6)
            let r: Double = s.z / 2
            let p: Path = Path(ellipseIn: CGRect(x: s.x * b - r, y: s.y * h - r, width: r * 2, height: r * 2))
            ctx.fill(p, with: .color(Color.white.opacity(a)))
        }
        // Stjerneskudd: ett hvert 23. sekund når det er klart om natta.
        if valg.dekke < 0.3 && valg.tid == .natt && !rolig {
            let n: Int = Int(floor(t / 23))
            let u: Double = t - Double(n) * 23
            if u < 0.9 {
                let k: Double = u / 0.9
                let x0: Double = (0.15 + TVSkyMat.hash(n) * 0.6) * b
                let y0: Double = (0.05 + TVSkyMat.hash(n + 7) * 0.25) * h
                let dx: Double = b * 0.22
                let dy: Double = h * 0.08
                let hode: CGPoint = CGPoint(x: x0 + dx * k, y: y0 + dy * k)
                let hale: CGPoint = CGPoint(x: x0 + dx * Swift.max(0, k - 0.25), y: y0 + dy * Swift.max(0, k - 0.25))
                var p: Path = Path()
                p.move(to: hale)
                p.addLine(to: hode)
                let g: Gradient = Gradient(colors: [Color.white.opacity(0), Color.white.opacity(0.9 * (1 - k))])
                ctx.stroke(p, with: .linearGradient(g, startPoint: hale, endPoint: hode), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
            }
        }
    }

    private func maane(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        let synlig: Double = 1 - TVSkyMat.glatt(0.3, 0.95, valg.dekke) * 0.85
        if synlig < 0.1 { return }
        let r: Double = Swift.min(b, h) * 0.045
        let c: CGPoint = solPlass(b, h)
        let glod: Gradient = Gradient(colors: [Color(red: 0.79, green: 0.84, blue: 1).opacity(0.2 * synlig), Color(red: 0.79, green: 0.84, blue: 1).opacity(0)])
        let glodRekt: CGRect = CGRect(x: c.x - r * 9, y: c.y - r * 9, width: r * 18, height: r * 18)
        ctx.fill(Path(glodRekt), with: .radialGradient(glod, center: c, startRadius: r, endRadius: r * 9))
        let disk: Path = Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
        ctx.fill(disk, with: .color(Color(red: 0.16, green: 0.19, blue: 0.34).opacity(0.5 * synlig)))
        let lys: Path = TVMaane.lysDel(fase: maaneFase, c: c, r: r)
        ctx.fill(lys, with: .color(Color(red: 0.91, green: 0.925, blue: 0.965).opacity(0.95 * synlig)))
    }

    /// Sola: en myk skive med glød, ingen streker. Skjules bak skyene etter hvert.
    private func sol(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        let synlig: Double = (1 - TVSkyMat.glatt(0.35, 0.95, valg.dekke)) * (valg.taake ? 0.4 : 1)
        if synlig < 0.05 { return }
        let lav: Bool = valg.tid == .skumring
        let r: Double = Swift.min(b, h) * (lav ? 0.07 : 0.05)
        let c: CGPoint = solPlass(b, h)
        let farge: TVRGB = lav ? TVRGB(255, 178, 120) : TVRGB(255, 244, 214)
        let puls: Double = 1 + 0.03 * sin(t * 0.7)
        let ytre: Gradient = Gradient(stops: [
            Gradient.Stop(color: farge.farge(0.5 * synlig), location: 0),
            Gradient.Stop(color: farge.farge(0.14 * synlig), location: 0.25),
            Gradient.Stop(color: farge.farge(0), location: 1),
        ])
        let ytreRekt: CGRect = CGRect(x: c.x - r * 8, y: c.y - r * 8, width: r * 16, height: r * 16)
        ctx.fill(Path(ytreRekt), with: .radialGradient(ytre, center: c, startRadius: r * 0.5, endRadius: r * 7 * puls))
        let kjerne: Gradient = Gradient(stops: [
            Gradient.Stop(color: TVRGB(255, 255, 250).farge(0.98 * synlig), location: 0),
            Gradient.Stop(color: farge.farge(0.9 * synlig), location: 0.7),
            Gradient.Stop(color: farge.farge(0), location: 1),
        ])
        let kr: Double = r * 1.25
        let kjerneRekt: CGRect = CGRect(x: c.x - kr, y: c.y - kr, width: kr * 2, height: kr * 2)
        ctx.fill(Path(ellipseIn: kjerneRekt), with: .radialGradient(kjerne, center: c, startRadius: 0, endRadius: kr))
    }

    /// Ett lag som driver. Tegnes flere ganger ved siden av hverandre, så det går rundt uten skjøt.
    private func tegnLag(_ ctx: inout GraphicsContext, _ fl: TVSkyFerdigLag, _ b: Double, _ h: Double, retning: Double, fart: Double) {
        let l: TVSkyLag = fl.lag
        let enhet: Double = 0.75 * sqrt(b * h)
        let bredde: Double = l.bredde * enhet
        let flytt: Double = TVSkyMat.frac(t * l.fart * fart * retning / l.bredde)
        var lagCtx: GraphicsContext = ctx
        lagCtx.opacity = l.alfa * inn
        if !fl.skyer.isEmpty {
            for s in fl.skyer {
                let sb: Double = s.plass.str * enhet
                let sh: Double = sb * 0.625
                let bilde: GraphicsContext.ResolvedImage = lagCtx.resolve(s.bilde)
                var x: Double = TVSkyMat.frac(s.plass.x + flytt) * bredde - sb
                while x < b {
                    if x + sb > 0 { lagCtx.draw(bilde, in: CGRect(x: x, y: s.plass.y * h, width: sb, height: sh)) }
                    x += bredde
                }
            }
        } else if let bilde = fl.bilde {
            let losst: GraphicsContext.ResolvedImage = lagCtx.resolve(bilde)
            let hoyde: Double = bredde * l.hf
            let y: Double = l.y0 * h
            var x: Double = -flytt * bredde
            while x < b {
                lagCtx.draw(losst, in: CGRect(x: x, y: y, width: bredde, height: hoyde))
                x += bredde
            }
        }
    }

    private func skyer(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double, _ lyn: Double) {
        guard let ferdig else { return }
        // Skyene skal synes å bevege seg, også på tett skydekke (før gikk de bakerste lagene 1–2 pt i sekundet).
        let fart: Double = 0.9 + abs(valg.vindX) * 1.5
        let retning: Double = valg.vindX < -0.05 ? -1 : 1
        for l in ferdig.lag { tegnLag(&ctx, l, b, h, retning: retning, fart: fart) }
        if lyn > 0 {
            // Lynet lyser opp skyene innenfra.
            let n: Int = Int(floor(t / 8))
            let lx: Double = b * (0.2 + TVSkyMat.hash(n + 5) * 0.6)
            let c: CGPoint = CGPoint(x: lx, y: h * 0.2)
            let g: Gradient = Gradient(colors: [Color(red: 0.886, green: 0.9, blue: 1).opacity(0.55 * lyn), Color(red: 0.886, green: 0.9, blue: 1).opacity(0)])
            var lysCtx: GraphicsContext = ctx
            lysCtx.blendMode = .screen
            lysCtx.fill(Path(rekt(b, h)), with: .radialGradient(g, center: c, startRadius: 0, endRadius: Swift.max(b, h) * 0.6))
        }
    }

    /// 0–1: hvor sterkt lynet lyser nå. Et glimt hvert 5.–11. sekund, gjerne dobbelt.
    private func lynStyrke() -> Double {
        if !valg.torden || rolig { return 0 }
        let n: Int = Int(floor(t / 8))
        let u: Double = t - Double(n) * 8 - TVSkyMat.hash(n) * 3
        if u < 0 || u >= 0.5 { return 0 }
        if u < 0.08 { return 1 }
        if u < 0.16 { return 0.25 }
        if u < 0.24 && TVSkyMat.hash(n + 3) > 0.4 { return 0.8 }
        return Swift.max(0, 0.3 * (1 - (u - 0.24) / 0.26))
    }

    private func lynGlimt(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double, _ lyn: Double) {
        if lyn <= 0 { return }
        ctx.fill(Path(rekt(b, h)), with: .color(Color(red: 0.867, green: 0.89, blue: 1).opacity(0.1 * lyn)))
        let n: Int = Int(floor(t / 8))
        // Ikke alle glimt har en synlig stråle.
        if lyn <= 0.5 || TVSkyMat.hash(n + 11) < 0.35 { return }
        var r: TVSkyFro = TVSkyFro(n % 1000000 + 1000)
        var x: Double = b * (0.2 + TVSkyMat.hash(n + 5) * 0.6)
        var y: Double = h * 0.22
        let slutt: Double = h * (0.6 + r.neste() * 0.2)
        var grener: [CGPoint] = []
        var p: Path = Path()
        p.move(to: CGPoint(x: x, y: y))
        while y < slutt {
            x += (r.neste() - 0.5) * b * 0.06
            y += h * (0.02 + r.neste() * 0.035)
            p.addLine(to: CGPoint(x: x, y: y))
            if r.neste() > 0.8 { grener.append(CGPoint(x: x, y: y)) }
        }
        for g in grener.prefix(3) {
            var gx: Double = Double(g.x)
            var gy: Double = Double(g.y)
            p.move(to: g)
            for _ in 0..<3 {
                gx += (r.neste() - 0.3) * b * 0.045
                gy += h * 0.025
                p.addLine(to: CGPoint(x: gx, y: gy))
            }
        }
        let stil: (Double) -> StrokeStyle = { w in StrokeStyle(lineWidth: CGFloat(w), lineCap: .round, lineJoin: .round) }
        ctx.stroke(p, with: .color(Color(red: 0.667, green: 0.725, blue: 1).opacity(0.25 * lyn)), style: stil(10))
        ctx.stroke(p, with: .color(Color(red: 0.82, green: 0.86, blue: 1).opacity(0.5 * lyn)), style: stil(4))
        ctx.stroke(p, with: .color(Color.white.opacity(0.95 * lyn)), style: stil(1.5))
    }

    private func taake(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        let f: TVRGB = valg.tid == .natt ? TVRGB(70, 78, 92) : (valg.tid == .skumring ? TVRGB(190, 170, 170) : TVRGB(210, 216, 224))
        let g: Gradient = Gradient(colors: [f.farge(0), f.farge(valg.tid == .natt ? 0.35 : 0.5)])
        let r: CGRect = CGRect(x: 0, y: h * 0.2, width: b, height: h * 0.8)
        ctx.fill(Path(r), with: .linearGradient(g, startPoint: CGPoint(x: 0, y: h * 0.2), endPoint: CGPoint(x: 0, y: h)))
        guard let ferdig else { return }
        let retning: Double = valg.vindX < 0 ? -1 : 1
        for l in ferdig.taake { tegnLag(&ctx, l, b, h, retning: retning, fart: 1) }
    }

    private func nedbor(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        if valg.nedfall == .ingen { return }
        var byge: Double = 1
        if valg.byger && !rolig {
            let s: Double = 0.5 + 0.5 * sin(t * 2 * Double.pi / 40)
            byge = 0.15 + 0.85 * s * s
        }
        let alle: [TVSkyPartikkel] = TVSkyPartikler.fall
        // Kortene i stedslista er små: en tredel av partiklene holder.
        let andel: Double = kort ? 0.32 : (b * h > 300000 ? 1 : 0.75)
        let n: Int = Int((Double(alle.count) * valg.styrke * byge * andel).rounded())
        let vx: Double = valg.vindX
        let natt: Bool = valg.tid != .dag
        let snoFarge: TVRGB = natt ? TVRGB(214, 222, 240) : TVRGB(255, 255, 255)
        var fjern: Path = Path()
        var middels: Path = Path()
        var naer: Path = Path()
        let sludd: Bool = valg.nedfall == .sludd
        for i in 0..<Swift.min(n, alle.count) {
            let p: TVSkyPartikkel = alle[i]
            let erSno: Bool = valg.nedfall == .sno || (sludd && i % 2 == 0)
            if erSno {
                let fart: Double = (0.03 + p.z * 0.075) * p.f * (sludd ? 1.9 : 1)
                let y01: Double = TVSkyMat.frac(p.y + t * fart)
                let y: Double = y01 * h * 1.08 - h * 0.04
                let sving: Double = sin(t * (0.4 + p.z * 0.8) + p.fase) * 0.012 * (1 + p.z)
                let x: Double = TVSkyMat.frac(p.x + vx * y01 * 0.3 + sving + vx * t * 0.012 * (0.5 + p.z)) * b
                let r: Double = (sludd ? 0.8 : 1) * (0.7 + p.z * p.z * 3.6)
                if p.z > 0.85 && !sludd {
                    // De nærmeste flakene er store og uskarpe.
                    let rr: Double = r * 2.2
                    let g: Gradient = Gradient(colors: [snoFarge.farge(0.55), snoFarge.farge(0)])
                    let c: CGPoint = CGPoint(x: x, y: y)
                    ctx.fill(Path(ellipseIn: CGRect(x: x - rr, y: y - rr, width: rr * 2, height: rr * 2)),
                             with: .radialGradient(g, center: c, startRadius: 0, endRadius: rr))
                } else {
                    let flak: Path = Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
                    ctx.fill(flak, with: .color(snoFarge.farge(0.3 + p.z * 0.6)))
                }
            } else {
                let fart: Double = (0.6 + p.z * 0.6) * p.f * (sludd ? 0.75 : 1)
                let y01: Double = TVSkyMat.frac(p.y + t * fart)
                let lengde: Double = (8 + p.z * p.z * 22) * (0.7 + valg.styrke * 0.5)
                let x0: Double = TVSkyMat.frac(p.x + vx * y01 * 0.25 + vx * t * 0.02) * b
                let y: Double = y01 * (h + lengde * 2) - lengde
                let fra: CGPoint = CGPoint(x: x0, y: y)
                let til: CGPoint = CGPoint(x: x0 - vx * lengde * 0.5, y: y - lengde)
                if p.z > 0.7 {
                    naer.move(to: fra)
                    naer.addLine(to: til)
                } else if p.z > 0.35 {
                    middels.move(to: fra)
                    middels.addLine(to: til)
                } else {
                    fjern.move(to: fra)
                    fjern.addLine(to: til)
                }
            }
        }
        let fr: TVRGB = natt ? TVRGB(150, 170, 200) : TVRGB(205, 222, 240)
        ctx.stroke(fjern, with: .color(fr.farge(0.18)), style: StrokeStyle(lineWidth: 0.8, lineCap: .round))
        ctx.stroke(middels, with: .color(fr.farge(0.3)), style: StrokeStyle(lineWidth: 1.1, lineCap: .round))
        ctx.stroke(naer, with: .color(fr.farge(0.42)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
    }

    /// Litt mørkere nederst, så teksten og kortene leses godt.
    private func bunn(_ ctx: inout GraphicsContext, _ b: Double, _ h: Double) {
        let g: Gradient = Gradient(colors: [Color.black.opacity(0), Color.black.opacity(valg.tid == .dag ? 0.18 : 0.3)])
        let r: CGRect = CGRect(x: 0, y: h * 0.55, width: b, height: h * 0.45)
        ctx.fill(Path(r), with: .linearGradient(g, startPoint: CGPoint(x: 0, y: h * 0.55), endPoint: CGPoint(x: 0, y: h)))
    }
}

// MARK: - Visningen

/// Tordens himmel som visning. Regner ut skyene på en bakgrunnstråd første gang en værtype vises, og toner dem inn.
struct TVSkyVisning: View {
    let valg: TVSkyValg
    /// Himmelen i et kort i stedslista (uten sol, måne og lyn, og med færre partikler).
    var kort: Bool = false
    /// Står stille i tillegg til de vanlige grunnene (f.eks. mens lista rulles).
    var stilleEkstra: Bool = false
    /// 15 bilder i sekundet i stedet for 30 (mens værsiden rulles), så rullingen får mer av tiden.
    var sakte: Bool = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var phase
    /// Står stille under ark og fullskjerm i Torden.
    @Environment(\.tordenAnimasjonPause) private var tordenPause
    @State private var ferdig: TVSkyFerdig? = nil
    @State private var ferdigNokkel: String = ""
    @State private var klarTid: Date = .distantPast
    @State private var synlig: Bool = true
    @State private var lowPower: Bool = ProcessInfo.processInfo.isLowPowerModeEnabled

    /// Bakgrunnen trenger ikke 120 bilder i sekundet: 30 (20 i Strømsparing) gir jevn bevegelse og lar rullingen av
    /// kortene få resten av tiden. Kortene i stedslista har nok med 15.
    private var interval: Double {
        // Kort med regn eller snø får 20, så nedbøren ikke hakker.
        if kort && valg.nedfall != .ingen { return lowPower ? 1.0 / 15.0 : 1.0 / 20.0 }
        // Mens siden rulles holder 15 for skyene, men ikke for regn og snø: dråpene faller etter klokka, så færre
        // bilder gir lengre hopp, og regnet ser raskere og hakkete ut. Med nedbør beholdes farten.
        if kort || (sakte && valg.nedfall == .ingen) { return 1.0 / 15.0 }
        return lowPower ? 1.0 / 20.0 : 1.0 / 30.0
    }

    var body: some View {
        let paused: Bool = reduceMotion || phase != .active || !synlig || tordenPause || stilleEkstra
        let rolig: Bool = reduceMotion
        let nokkel: String = valg.teksturNokkel
        let bilder: TVSkyFerdig? = ferdigNokkel == nokkel ? ferdig : TVSkyLager.hent(nokkel)
        let klar: Date = klarTid
        let v: TVSkyValg = valg
        let erKort: Bool = kort
        let fase: Double = TVAstro.maaneFase(Date()).fase
        TimelineView(.animation(minimumInterval: interval, paused: paused)) { tl in
            Canvas { ctx, size in
                let naa: Date = tl.date
                // Stillbildet med «Reduser bevegelse» er alltid det samme.
                let t: Double = rolig ? 9 : naa.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 100_000)
                let inn: Double = (rolig || paused) ? 1 : TVSkyMat.klem(naa.timeIntervalSince(klar) / 0.8)
                let tegner: TVSkyTegner = TVSkyTegner(valg: v, ferdig: bilder, inn: inn, t: t, rolig: rolig, kort: erKort, maaneFase: fase)
                tegner.tegn(&ctx, size)
            }
        }
        .drawingGroup()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .task(id: nokkel) {
            await lagSkyer(nokkel)
        }
        .onAppear { synlig = true }
        .onDisappear { synlig = false }
        .onReceive(NotificationCenter.default.publisher(for: Notification.Name.NSProcessInfoPowerStateDidChange)) { _ in
            lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        }
    }

    /// Henter skyene fra lageret, eller regner dem ut på en bakgrunnstråd.
    private func lagSkyer(_ nokkel: String) async {
        if let f = TVSkyLager.hent(nokkel) {
            ferdig = f
            ferdigNokkel = nokkel
            klarTid = .distantPast
            return
        }
        let (f, fraDisk): (TVSkyFerdig, Bool) = await TVSkyLager.lag(valg, nokkel, prioritet: .userInitiated)
        if Task.isCancelled { return }
        TVSkyLager.lagre(nokkel, f)
        ferdig = f
        ferdigNokkel = nokkel
        // Fra disken er den klar nesten med en gang, så den tones ikke inn.
        klarTid = fraDisk ? .distantPast : Date()
    }
}
