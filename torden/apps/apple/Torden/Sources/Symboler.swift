import SwiftUI

/* ---------------- Skjold Torden: værsymbolene ---------------- */
// Egne tegninger i Skjold-stil, de samme som web-appen (torden/public/symboler.js): skyene er liggende kapsler (som
// stavene i Skjold-merket), sola har korte kapsler som stråler, og lynet er gull. Tegnes fra MET-symbolkoden
// (f.eks. «lightsnowshowers_night») i et rutenett på 64 × 64.

enum SymbolFarge {
    static let sol = Color(hex: 0xF0C46A)
    static let mane = Color(hex: 0xD7DAE3)
    static let sky = Color(hex: 0xE4E6EC)
    static let sky2 = Color(hex: 0x8F95A3)
    static let skyMork = Color(hex: 0xB9BEC9)
    static let regn = Color(hex: 0x6FD3E8)
    static let sno = Color(hex: 0xF4F8FF)
    static let snoKant = Color(hex: 0x9DB8EE)
    static let lyn = Color(hex: 0xF0C46A)
    static let lynKant = Color(hex: 0x0B0B0C)
}

struct SymbolDeler {
    var grunn: String
    var tid: String
    var torden: Bool

    init(_ kode: String?) {
        let deler = (kode ?? "").split(separator: "_", maxSplits: 1).map(String.init)
        var g = deler.first ?? ""
        tid = deler.count > 1 ? deler[1] : "day"
        torden = g.hasSuffix("andthunder")
        if torden { g = String(g.dropLast("andthunder".count)) }
        grunn = g
    }

    var erNatt: Bool { tid == "night" }
    var snor: Bool { grunn.contains("snow") }
    var sludd: Bool { grunn.contains("sleet") }
    var regner: Bool { grunn.contains("rain") }
    var nedbor: Bool { snor || sludd || regner }
    var skyet: Bool { grunn == "cloudy" || grunn == "fog" || nedbor }
}

struct VaerSymbol: View {
    let kode: String?
    var storrelse: CGFloat = 40
    /// Diskret animasjon (strålene dreier, skyene vugger, dråper og fnugg faller, lynet blinker). Bare der det er få
    /// symboler samtidig, ikke i lange tabeller. Står stille med «Reduser bevegelse» og når appen ikke vises.
    var animert = false
    @Environment(\.accessibilityReduceMotion) private var reduser
    @Environment(\.scenePhase) private var fase

    var body: some View {
        Group {
            if animert && !reduser {
                TimelineView(.animation(minimumInterval: 1.0 / 24, paused: fase != .active)) { tl in
                    let t = tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 10_000)
                    lerret(t)
                }
            } else {
                lerret(nil)
            }
        }
        .frame(width: storrelse, height: storrelse)
        .accessibilityHidden(true)
    }

    private func lerret(_ t: Double?) -> some View {
        Canvas { c, str in
            let k = str.width / 64
            c.scaleBy(x: k, y: k)
            SymbolTegner(deler: SymbolDeler(kode), t: t).tegn(&c)
        }
    }
}

/// Dagsymbolet: varianten for dagen (oversikter med én rad per dag).
func dagKode(_ k: String?) -> String? { k?.replacingOccurrences(of: "_night", with: "_day") }

struct SymbolTegner {
    let deler: SymbolDeler
    /// Tiden i sekunder når symbolet er animert, ellers nil.
    var t: Double? = nil

    /// Hvor langt skyene vugger sideveis.
    private var skyVugg: CGFloat { t.map { CGFloat(sin($0 * 0.9)) * 1.4 } ?? 0 }
    /// 0–1 gjennom fallet for dråper og fnugg.
    private func fall(_ fart: Double, _ fase: Double) -> CGFloat {
        guard let t else { return 0 }
        let x = t * fart + fase
        return CGFloat(x - floor(x))
    }

    private func sirkel(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: cx - r, y: cy - r, width: 2 * r, height: 2 * r))
    }

    private func sol(_ c: inout GraphicsContext, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        c.fill(sirkel(cx, cy, r), with: .color(SymbolFarge.sol))
        var p = Path()
        let vri = CGFloat((t ?? 0) * 0.35)
        let puls = CGFloat(t.map { sin($0 * 2.1) } ?? 0) * 0.8
        for i in 0..<8 {
            let a = CGFloat(i) * .pi / 4 + vri, r1 = r + 3.2, r2 = r + 7.6 + (i % 2 == 0 ? puls : -puls)
            p.move(to: CGPoint(x: cx + r1 * cos(a), y: cy + r1 * sin(a)))
            p.addLine(to: CGPoint(x: cx + r2 * cos(a), y: cy + r2 * sin(a)))
        }
        c.stroke(p, with: .color(SymbolFarge.sol), style: StrokeStyle(lineWidth: 3.2, lineCap: .round))
    }

    private func mane(_ c: inout GraphicsContext, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        let hel = sirkel(cx, cy, r)
        let skygge = sirkel(cx + r * 0.55, cy - r * 0.45, r * 0.85)
        c.fill(hel.subtracting(skygge), with: .color(SymbolFarge.mane))
    }

    private func skumring(_ c: inout GraphicsContext, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        var k = c
        k.clip(to: Path(CGRect(x: 0, y: 0, width: 64, height: cy)))
        sol(&k, cx, cy, r)
        let horisont = Path(roundedRect: CGRect(x: cx - r - 9, y: cy + 1, width: 2 * r + 18, height: 3.4), cornerRadius: 1.7)
        c.fill(horisont, with: .color(SymbolFarge.sol.opacity(0.55)))
    }

    private func himmel(_ c: inout GraphicsContext, _ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) {
        switch deler.tid {
        case "night": mane(&c, cx, cy, r)
        case "polartwilight": skumring(&c, cx, cy + 2, r)
        default: sol(&c, cx, cy, r)
        }
    }

    private func sky(_ c: inout GraphicsContext, _ x0: CGFloat, _ y: CGFloat, _ b: CGFloat, _ farge: Color = SymbolFarge.sky) {
        let x = x0 + (farge == SymbolFarge.sky2 ? -skyVugg * 0.6 : skyVugg)
        let h = b * 0.3
        let biter = [CGRect(x: x + b * 0.26, y: y, width: b * 0.46, height: h),
                     CGRect(x: x + b * 0.08, y: y + h * 0.72, width: b * 0.78, height: h),
                     CGRect(x: x, y: y + h * 1.44, width: b, height: h)]
        for r in biter { c.fill(Path(roundedRect: r, cornerRadius: h / 2), with: .color(farge)) }
    }

    private func draaper(_ c: inout GraphicsContext, _ n: Int, _ x0: CGFloat, _ y0: CGFloat) {
        for i in 0..<n {
            var p = Path()
            let k = fall(1.3, Double(i) * 0.37)
            let x = x0 + CGFloat(i) * 8.5 - k * 2.2, y = y0 + CGFloat(i % 2) * 4 + (t == nil ? 0 : k * 7 - 3)
            p.move(to: CGPoint(x: x + 2.2, y: y))
            p.addLine(to: CGPoint(x: x - 1.4, y: y + 7))
            let alfa = t == nil ? 1 : Double(min(1, (1 - k) * 2.2))
            c.stroke(p, with: .color(SymbolFarge.regn.opacity(alfa)), style: StrokeStyle(lineWidth: 3.2, lineCap: .round))
        }
    }

    private func fnugg(_ c: inout GraphicsContext, _ n: Int, _ x0: CGFloat, _ y0: CGFloat) {
        for i in 0..<n {
            let k = fall(0.45, Double(i) * 0.41)
            let vugg = t.map { CGFloat(sin($0 * 1.8 + Double(i))) * 1.3 } ?? 0
            let x = x0 + CGFloat(i) * 8.5 + vugg, y = y0 + 2 + CGFloat(i % 2) * 4 + (t == nil ? 0 : k * 6 - 2)
            let p = sirkel(x, y + 2, 3)
            let alfa = t == nil ? 1 : Double(min(1, (1 - k) * 2.5))
            c.fill(p, with: .color(SymbolFarge.sno.opacity(alfa)))
            c.stroke(p, with: .color(SymbolFarge.snoKant.opacity(alfa)), lineWidth: 1.2)
        }
    }

    private func lyn(_ c: inout GraphicsContext, _ x: CGFloat, _ y: CGFloat) {
        var p = Path()
        p.move(to: CGPoint(x: x + 5, y: y))
        p.addLine(to: CGPoint(x: x - 1, y: y + 10))
        p.addLine(to: CGPoint(x: x + 4.2, y: y + 10))
        p.addLine(to: CGPoint(x: x + 1, y: y + 19))
        p.addLine(to: CGPoint(x: x + 11, y: y + 6.5))
        p.addLine(to: CGPoint(x: x + 5.4, y: y + 6.5))
        p.addLine(to: CGPoint(x: x + 9.5, y: y))
        p.closeSubpath()
        if let t {
            // Lynet blinker: kort glimt hvert tredje sekund.
            let u = t.truncatingRemainder(dividingBy: 3)
            let glimt = u < 0.12 || (u > 0.22 && u < 0.3)
            if glimt { c.fill(p, with: .color(Color.white.opacity(0.6))) }
            c.opacity = glimt ? 1 : 0.8
        }
        c.fill(p, with: .color(SymbolFarge.lyn))
        c.stroke(p, with: .color(SymbolFarge.lynKant), style: StrokeStyle(lineWidth: 1.2, lineJoin: .round))
    }

    func tegn(_ c: inout GraphicsContext) {
        let g = deler.grunn
        if g.isEmpty {
            c.fill(Path(roundedRect: CGRect(x: 16, y: 29, width: 32, height: 6), cornerRadius: 3), with: .color(SymbolFarge.sky2))
        } else if g == "clearsky" {
            switch deler.tid {
            case "night": mane(&c, 32, 32, 15)
            case "polartwilight": skumring(&c, 32, 36, 12)
            default: sol(&c, 32, 32, 11.5)
            }
        } else if g == "fair" {
            himmel(&c, 24, 22, 10); sky(&c, 28, 34, 28)
        } else if g == "partlycloudy" {
            himmel(&c, 22, 20, 9); sky(&c, 14, 26, 42)
        } else if g == "cloudy" {
            sky(&c, 20, 12, 34, SymbolFarge.sky2); sky(&c, 8, 24, 44)
        } else if g == "fog" {
            sky(&c, 10, 10, 42, SymbolFarge.sky2)
            for (i, y) in [38.0, 45.0, 52.0].enumerated() {
                let gli = t.map { CGFloat(sin($0 * 0.8 + Double(i) * 1.6)) * 2.5 } ?? 0
                let r = CGRect(x: 8 + CGFloat(i) * 4 + gli, y: y, width: 46 - CGFloat(i) * 6, height: 4)
                c.fill(Path(roundedRect: r, cornerRadius: 2), with: .color(SymbolFarge.sky.opacity(0.9 - Double(i) * 0.2)))
            }
        } else {
            // Nedbør: lett, vanlig og mye, som byger (med sol eller måne) eller som jevn nedbør (to skyer).
            let lett = g.hasPrefix("light"), mye = g.hasPrefix("heavy"), byger = g.hasSuffix("showers")
            let n = lett ? 2 : mye ? 4 : 3
            let skyFarge = mye ? SymbolFarge.skyMork : SymbolFarge.sky
            if byger { himmel(&c, 20, 15, 8.5); sky(&c, 12, 15, 40, skyFarge) } else { sky(&c, 20, 4, 32, SymbolFarge.sky2); sky(&c, 8, 13, 44, skyFarge) }
            let x0 = 32 - CGFloat(n - 1) * 8.5 / 2, y0: CGFloat = 48
            if g.contains("snow") { fnugg(&c, n, x0, y0) }
            else if g.contains("sleet") {
                let a = (n + 1) / 2
                draaper(&c, a, x0, y0)
                fnugg(&c, max(n / 2, 1), x0 + CGFloat(a) * 8.5, y0)
            } else { draaper(&c, n, x0, y0) }
        }
        if deler.torden { lyn(&c, 36, 38) }
    }
}
