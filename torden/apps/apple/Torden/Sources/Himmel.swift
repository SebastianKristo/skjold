import SwiftUI

/* ---------------- Skjold Torden: himmelen bak alt ---------------- */
// Én levende himmel for hver værtype MET bruker (symbol_code): sol med stråler og varmeflimmer, skylag som driver i
// parallakse, tåkebanker, regn med sprut nederst, sludd, snø med dybde, byger som kommer og går, lyn som lyser opp
// skyene, stjerner, månen (riktig fase) og nordlys når Kp er høyt. Vinden styrer vinkelen og farten på alt som faller
// og driver. Skog-silhuetten nederst er felles.
//
// Batteri: alt regnes ut fra tiden (ingen tilstand per partikkel), høyst ca. 180 partikler, 30 bilder i sekundet, og
// tegningen står stille når appen ikke vises. Med «Reduser bevegelse» blir det et stillbilde av samme vær.

enum HimmelScene: Equatable {
    case natt, dag, skyetDag, skumring, uvaer

    var farger: [Color] {
        switch self {
        case .natt: return [Color(hex: 0x070A1F), Color(hex: 0x16205E), Color(hex: 0x0B1030)]
        case .dag: return [Color(hex: 0x123B86), Color(hex: 0x2563A8), Color(hex: 0x173B6A)]
        case .skyetDag: return [Color(hex: 0x1C2436), Color(hex: 0x34405A), Color(hex: 0x1A2233)]
        case .skumring: return [Color(hex: 0x0C0F2C), Color(hex: 0x33266A), Color(hex: 0x6A3557)]
        case .uvaer: return [Color(hex: 0x0D1120), Color(hex: 0x232A44), Color(hex: 0x141827)]
        }
    }

    /// Gløden nede til høyre (turkis) og nede til venstre (lilla eller varm).
    var glod: (Color, Color) {
        switch self {
        case .natt: return (Color(hex: 0x0F5F70), Color(hex: 0x4A2C7A))
        case .dag: return (Color(hex: 0x2B9BB8), Color(hex: 0x4E5FD0))
        case .skyetDag: return (Color(hex: 0x3E6F80), Color(hex: 0x50507A))
        case .skumring: return (Color(hex: 0x1D6F86), Color(hex: 0xC0624E))
        case .uvaer: return (Color(hex: 0x2A3F66), Color(hex: 0x3B2C5E))
        }
    }

    var skog: (Color, Color) {
        switch self {
        case .natt: return (Color(hex: 0x1A1E44), Color(hex: 0x090B1C))
        case .dag: return (Color(hex: 0x1C3566), Color(hex: 0x0C1A36))
        case .skyetDag: return (Color(hex: 0x252C3E), Color(hex: 0x10141E))
        case .skumring: return (Color(hex: 0x2C1F4A), Color(hex: 0x120C22))
        case .uvaer: return (Color(hex: 0x1A1F30), Color(hex: 0x0A0C14))
        }
    }

    var erMorkt: Bool { self == .natt || self == .skumring }
}

enum Nedfall: Equatable { case ingen, sno, regn, sludd }

/// Alt himmelen trenger å vite om været. Lages fra symbolkoden, vinden og Kp.
struct HimmelValg: Equatable {
    var scene: HimmelScene = .natt
    var nedfall: Nedfall = .ingen
    var torden = false
    /// 0–1: hvor mye nedbør (lett 0,45, vanlig 0,7, mye 1).
    var styrke: Double = 0.6
    /// 0–1: hvor mye av himmelen som er dekket av skyer.
    var skydekke: Double = 0
    var byger = false
    var taake = false
    var vind: Double = 3
    /// Retningen vinden kommer fra, i grader (MET).
    var retning: Double? = nil
    /// 0–1: hvor sterkt nordlys (fra Kp, bare om natta).
    var nordlys: Double = 0
    var kode: String? = nil

    /// Vinden langs skjermen: positiv mot høyre (øst), omtrent −1,5 til 1,5.
    var vindX: Double {
        guard let r = retning else { return 0.15 }
        let mot = (r + 180) * .pi / 180
        return max(-1.5, min(1.5, sin(mot) * vind / 9))
    }

    static func fra(_ vaer: Vaer?, kp: Double? = nil) -> HimmelValg {
        guard let na = vaer?.na else { return HimmelValg() }
        let naa = Date().timeIntervalSince1970 * 1000
        var skumring = false
        var morkt = false
        if let opp = vaer?.sol?.opp, let ned = vaer?.sol?.ned {
            if abs(naa - opp) < 45 * 60e3 || abs(naa - ned) < 45 * 60e3 { skumring = true }
            // Symboler som «rain» og «cloudy» sier ikke om det er dag eller natt. Da avgjør sola.
            morkt = naa < opp || naa >= ned
        }
        return fra(kode: na.symbol, vind: na.vind, retning: na.retning, kp: kp, skumring: skumring, natt: morkt)
    }

    static func fra(kode: String?, vind: Double?, retning: Double?, kp: Double?, skumring: Bool = false, natt: Bool = false) -> HimmelValg {
        let d = SymbolDeler(kode)
        var v = HimmelValg()
        v.kode = kode
        v.vind = vind ?? 3
        v.retning = retning
        v.torden = d.torden
        v.byger = d.grunn.hasSuffix("showers")
        v.taake = d.grunn == "fog"
        v.nedfall = d.snor ? .sno : d.sludd ? .sludd : d.regner ? .regn : .ingen
        v.styrke = d.grunn.hasPrefix("light") ? 0.45 : d.grunn.hasPrefix("heavy") ? 1 : 0.7
        switch d.grunn {
        case "clearsky", "": v.skydekke = 0
        case "fair": v.skydekke = 0.22
        case "partlycloudy": v.skydekke = 0.5
        case "fog": v.skydekke = 0.55
        case "cloudy": v.skydekke = 0.95
        default: v.skydekke = v.byger ? 0.62 : (d.grunn.hasPrefix("heavy") ? 1 : 0.92)
        }
        if v.torden { v.skydekke = max(v.skydekke, 0.85) }

        if skumring || d.tid == "polartwilight" {
            v.scene = .skumring
        } else if d.erNatt || natt {
            v.scene = .natt
        } else if v.torden || (d.grunn.hasPrefix("heavy") && !v.byger) {
            v.scene = .uvaer
        } else {
            v.scene = v.skydekke >= 0.8 || v.taake ? .skyetDag : .dag
        }
        // Nordlys fra Kp 3 og oppover, bare når det er mørkt nok og ikke helt overskyet.
        if let kp, kp >= 3, v.scene.erMorkt {
            v.nordlys = min(1, (kp - 2.5) / 4) * (1 - v.skydekke * 0.8)
        }
        return v
    }
}

/* ---------------- faste «tilfeldige» tall ---------------- */

/// Fast «tilfeldighet», så stjernene, skyene og trærne står på samme sted hver gang.
private struct Frø {
    var s: UInt64
    mutating func neste() -> Double {
        s = s &* 6364136223846793005 &+ 1442695040888963407
        return Double((s >> 33) & 0xFFFFFF) / Double(0xFFFFFF)
    }
}

/// Et tall 0–1 fra et heltall (lynene, bygene).
private func hash(_ n: Int) -> Double {
    var f = Frø(s: UInt64(bitPattern: Int64(n &* 2654435761 &+ 97)))
    _ = f.neste()
    return f.neste()
}

private func frac(_ x: Double) -> Double { x - floor(x) }

private struct Partikkel { var x, y, z, fart, fase: Double }
private struct Tre { var x, h, b: Double }
private struct Sky { var x, y, b, fart: Double; var lag: Int }

private let stjerneListe: [Partikkel] = {
    var f = Frø(s: 7)
    return (0..<110).map { _ in Partikkel(x: f.neste(), y: f.neste() * 0.7, z: 0.5 + f.neste() * 1.4, fart: 0.5 + f.neste() * 1.5, fase: f.neste() * 6.28) }
}()

private let fallListe: [Partikkel] = {
    var f = Frø(s: 21)
    return (0..<180).map { _ in Partikkel(x: f.neste(), y: f.neste(), z: f.neste(), fart: 0.8 + f.neste() * 0.4, fase: f.neste() * 6.28) }
}()

private let skyListe: [Sky] = {
    var f = Frø(s: 41)
    var liste: [Sky] = []
    for lag in 0..<3 {
        let n = lag == 0 ? 5 : lag == 1 ? 4 : 3
        for i in 0..<n {
            let b = (lag == 0 ? 0.26 : lag == 1 ? 0.38 : 0.55) * (0.8 + f.neste() * 0.4)
            let y = (lag == 0 ? 0.06 : lag == 1 ? 0.14 : 0.24) + f.neste() * 0.12
            liste.append(Sky(x: (Double(i) + f.neste() * 0.6) / Double(n), y: y, b: b, fart: 0.004 + Double(lag) * 0.005, lag: lag))
        }
    }
    return liste
}()

private let skogListe: [[Tre]] = {
    var f = Frø(s: 99)
    return [0, 1].map { lag in
        var trær: [Tre] = []
        var x = -0.04
        while x < 1.06 {
            let h = lag == 0 ? 0.10 + f.neste() * 0.12 : 0.06 + f.neste() * 0.10
            trær.append(Tre(x: x, h: h, b: h * (0.20 + f.neste() * 0.08)))
            x += lag == 0 ? 0.035 + f.neste() * 0.07 : 0.03 + f.neste() * 0.05
        }
        return trær
    }
}()

/* ---------------- visningen ---------------- */

struct Himmel: View {
    var valg: HimmelValg
    @Environment(\.accessibilityReduceMotion) private var reduser
    @Environment(\.scenePhase) private var fase

    var body: some View {
        // Står stille når appen ikke vises, og med «Reduser bevegelse».
        let pause = reduser || fase != .active
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: pause)) { tl in
            let t = reduser ? 9.0 : tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 100_000)
            Canvas { c, str in
                HimmelTegner(valg: valg, t: t, stille: reduser).tegn(&c, str)
            }
        }
        .background(valg.scene.farger[0])
        .ignoresSafeArea()
        .animation(.easeInOut(duration: 1.2), value: valg)
        .accessibilityHidden(true)
    }
}

/// Tegner én ramme av himmelen. Alt er en funksjon av tiden `t`, så ingenting må huskes mellom rammene.
struct HimmelTegner {
    let valg: HimmelValg
    let t: Double
    var stille = false

    func tegn(_ c: inout GraphicsContext, _ str: CGSize) {
        let w = str.width, h = str.height
        guard w > 1, h > 1 else { return }
        let lyn = lynStyrke()
        bakgrunn(&c, w, h)
        if valg.nordlys > 0.02 { nordlys(&c, w, h) }
        stjerner(&c, w, h)
        if valg.scene == .natt || valg.scene == .skumring { mane(&c, w, h) }
        if valg.scene == .dag || valg.scene == .skumring || (valg.scene == .skyetDag && valg.skydekke < 0.9) { sol(&c, w, h) }
        skyer(&c, w, h, lyn: lyn)
        if valg.torden { lynGlimt(&c, w, h, lyn: lyn) }
        if valg.taake { taake(&c, w, h) }
        nedbor(&c, w, h)
        if valg.scene == .dag && valg.skydekke < 0.3 && valg.nedfall == .ingen { varmeflimmer(&c, w, h) }
        skog(&c, w, h)
    }

    // ── bakgrunn ────────────────────────────────────────────────────────────

    private func bakgrunn(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        let alt = Path(CGRect(x: 0, y: 0, width: w, height: h))
        let f = valg.scene.farger
        c.fill(alt, with: .linearGradient(Gradient(colors: f), startPoint: .zero, endPoint: CGPoint(x: w * 0.3, y: h)))
        let (g1, g2) = valg.scene.glod
        let m = max(w, h)
        c.fill(alt, with: .radialGradient(Gradient(colors: [g1.opacity(0.75), .clear]), center: CGPoint(x: w * 0.95, y: h * 0.52), startRadius: 0, endRadius: m * 0.55))
        c.fill(alt, with: .radialGradient(Gradient(colors: [g2.opacity(0.65), .clear]), center: CGPoint(x: w * 0.05, y: h * 0.88), startRadius: 0, endRadius: m * 0.5))
        c.fill(alt, with: .radialGradient(Gradient(colors: [Color(hex: 0x2B3CA8).opacity(0.45), .clear]), center: CGPoint(x: w * 0.15, y: h * 0.12), startRadius: 0, endRadius: m * 0.45))
    }

    // ── nordlys ─────────────────────────────────────────────────────────────

    private func nordlys(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        let styrke = valg.nordlys
        c.drawLayer { l in
            l.addFilter(.blur(radius: 22))
            let farger: [Color] = [Color(hex: 0x4FF0A8), Color(hex: 0x3BD6C6), Color(hex: 0xA77BFF)]
            for b in 0..<3 {
                let bd = Double(b)
                let topp = h * (0.08 + bd * 0.07)
                let dybde = h * (0.16 + bd * 0.04)
                var p = Path()
                let steg = 24
                for i in 0...steg {
                    let x = w * Double(i) / Double(steg)
                    let bolge1: Double = sin(x / w * 5.2 + t * (0.18 + bd * 0.05) + bd * 1.7) * h * 0.035
                    let bolge2: Double = sin(x / w * 13 + t * 0.4) * h * 0.012
                    let y = topp + bolge1 + bolge2
                    if i == 0 { p.move(to: CGPoint(x: x, y: y)) } else { p.addLine(to: CGPoint(x: x, y: y)) }
                }
                for i in stride(from: steg, through: 0, by: -1) {
                    let x = w * Double(i) / Double(steg)
                    let y = topp + dybde + sin(x / w * 4.1 + t * 0.22 + bd) * h * 0.05
                    p.addLine(to: CGPoint(x: x, y: y))
                }
                p.closeSubpath()
                let puls = 0.75 + 0.25 * sin(t * 0.5 + bd * 2)
                let farge = farger[b]
                l.fill(p, with: .linearGradient(Gradient(colors: [farge.opacity(0), farge.opacity(0.55 * styrke * puls), farge.opacity(0)]),
                                                startPoint: CGPoint(x: 0, y: topp - h * 0.04), endPoint: CGPoint(x: 0, y: topp + dybde + h * 0.06)))
            }
        }
    }

    // ── stjerner, måne og sol ───────────────────────────────────────────────

    private func stjerner(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        let synlig: Double = valg.scene == .natt ? 1 : valg.scene == .skumring ? 0.5 : 0
        let klar = synlig * (1 - valg.skydekke * 0.85) * (valg.nedfall == .ingen ? 1 : 0.5)
        guard klar > 0.03 else { return }
        for s in stjerneListe {
            let a = (0.3 + 0.7 * (0.5 + 0.5 * sin(t * s.fart + s.fase))) * klar
            let r = s.z
            c.fill(Path(ellipseIn: CGRect(x: s.x * w - r / 2, y: s.y * h - r / 2, width: r, height: r)), with: .color(.white.opacity(a * 0.85)))
        }
        // Et stjerneskudd innimellom på klare netter.
        if valg.skydekke < 0.3, valg.scene == .natt, !stille {
            let periode = 23.0
            let n = Int(floor(t / periode))
            let u = (t - Double(n) * periode)
            if u < 0.9 {
                let k = u / 0.9
                let x0 = (0.15 + hash(n) * 0.6) * w, y0 = (0.05 + hash(n + 7) * 0.25) * h
                let dx = w * 0.22, dy = h * 0.08
                let hode = CGPoint(x: x0 + dx * k, y: y0 + dy * k)
                let hale = CGPoint(x: x0 + dx * max(0, k - 0.25), y: y0 + dy * max(0, k - 0.25))
                var p = Path(); p.move(to: hale); p.addLine(to: hode)
                c.stroke(p, with: .linearGradient(Gradient(colors: [.white.opacity(0), .white.opacity(0.9 * (1 - k))]), startPoint: hale, endPoint: hode),
                         style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
            }
        }
    }

    private func mane(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        let synlig = 1 - valg.skydekke * 0.75
        guard synlig > 0.1 else { return }
        let r = min(w, h) * 0.055
        let sentrum = CGPoint(x: w * 0.8, y: h * 0.14)
        // Månelyset: en myk glød rundt.
        c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h)),
               with: .radialGradient(Gradient(colors: [Color(hex: 0xC9D6FF).opacity(0.22 * synlig), .clear]), center: sentrum, startRadius: r, endRadius: r * 7))
        let fase = Maanefase()
        let disk = Path(ellipseIn: CGRect(x: sentrum.x - r, y: sentrum.y - r, width: 2 * r, height: 2 * r))
        c.fill(disk, with: .color(Color(hex: 0x2A3157).opacity(0.55 * synlig)))
        // Den belyste delen: hele skiva minus en forskjøvet skive (sigd) eller pluss (nesten full).
        let belyst = max(0.08, fase.belyst)
        let forskyv = (1 - belyst) * 2 * r * (fase.voksende ? -1 : 1)
        let skygge = Path(ellipseIn: CGRect(x: sentrum.x - r + forskyv, y: sentrum.y - r, width: 2 * r, height: 2 * r))
        let lys = belyst > 0.97 ? disk : disk.subtracting(skygge)
        c.fill(lys, with: .color(Color(hex: 0xE6EAF5).opacity(0.95 * synlig)))
        // To svake «hav» på månen.
        var k = c
        k.clip(to: lys)
        k.fill(Path(ellipseIn: CGRect(x: sentrum.x - r * 0.35, y: sentrum.y - r * 0.4, width: r * 0.55, height: r * 0.45)), with: .color(Color(hex: 0xB9C0D6).opacity(0.45)))
        k.fill(Path(ellipseIn: CGRect(x: sentrum.x + r * 0.05, y: sentrum.y + r * 0.15, width: r * 0.4, height: r * 0.32)), with: .color(Color(hex: 0xB9C0D6).opacity(0.35)))
    }

    private func sol(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        let lav = valg.scene == .skumring
        let synlig = (1 - valg.skydekke * 0.8) * (valg.taake ? 0.4 : 1)
        guard synlig > 0.1 else { return }
        let r = min(w, h) * (lav ? 0.075 : 0.06)
        let sentrum = CGPoint(x: w * 0.78, y: lav ? h * 0.62 : h * 0.13)
        let farge = lav ? Color(hex: 0xF5A26B) : Color(hex: 0xF0C46A)
        let puls = 1 + 0.06 * sin(t * 0.9)
        c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h)),
               with: .radialGradient(Gradient(colors: [farge.opacity(0.42 * synlig), farge.opacity(0.10 * synlig), .clear]), center: sentrum, startRadius: r * 0.6, endRadius: r * 8 * puls))
        // Strålene: korte kapsler som sakte dreier rundt (som i Skjold-symbolene).
        var straaler = Path()
        let vri = t * 0.12
        for i in 0..<12 {
            let a = Double(i) * .pi / 6 + vri
            let lengde = (i % 2 == 0 ? 1.0 : 0.6) * r * (0.85 + 0.15 * sin(t * 1.3 + Double(i)))
            let r1 = r * 1.45, r2 = r1 + lengde
            straaler.move(to: CGPoint(x: sentrum.x + r1 * cos(a), y: sentrum.y + r1 * sin(a)))
            straaler.addLine(to: CGPoint(x: sentrum.x + r2 * cos(a), y: sentrum.y + r2 * sin(a)))
        }
        c.stroke(straaler, with: .color(farge.opacity(0.55 * synlig)), style: StrokeStyle(lineWidth: max(2, r * 0.16), lineCap: .round))
        c.fill(Path(ellipseIn: CGRect(x: sentrum.x - r, y: sentrum.y - r, width: 2 * r, height: 2 * r)), with: .color(farge.opacity(0.95 * synlig)))
    }

    private func varmeflimmer(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        // Svake bølgende striper rett over skogen, som luft som dirrer i varmen.
        for i in 0..<5 {
            let di = Double(i)
            let y0 = h * (0.80 + di * 0.025)
            var p = Path()
            for s in 0...30 {
                let x = w * Double(s) / 30
                let b1: Double = sin(x / w * 18 + t * 2.2 + di) * 2.5
                let b2: Double = sin(x / w * 7 - t * 1.4) * 1.5
                let y = y0 + b1 + b2
                if s == 0 { p.move(to: CGPoint(x: x, y: y)) } else { p.addLine(to: CGPoint(x: x, y: y)) }
            }
            c.stroke(p, with: .color(Color(hex: 0xFFE7B0).opacity(0.05 + 0.03 * sin(t * 1.7 + di))), lineWidth: 6)
        }
    }

    // ── skyer ───────────────────────────────────────────────────────────────

    /// En sky i Skjold-stil: tre liggende kapsler oppå hverandre, med myke kanter.
    private func skyForm(_ x: Double, _ y: Double, _ b: Double) -> Path {
        let hk = b * 0.26
        var p = Path()
        p.addRoundedRect(in: CGRect(x: x + b * 0.24, y: y, width: b * 0.46, height: hk), cornerSize: CGSize(width: hk / 2, height: hk / 2))
        p.addRoundedRect(in: CGRect(x: x + b * 0.08, y: y + hk * 0.62, width: b * 0.78, height: hk), cornerSize: CGSize(width: hk / 2, height: hk / 2))
        p.addRoundedRect(in: CGRect(x: x, y: y + hk * 1.24, width: b, height: hk), cornerSize: CGSize(width: hk / 2, height: hk / 2))
        return p
    }

    private func skyer(_ c: inout GraphicsContext, _ w: Double, _ h: Double, lyn: Double) {
        let dekke = valg.skydekke
        guard dekke > 0.05 else { return }
        let antallPerLag: [Int] = [Int((5 * min(1, dekke * 1.6)).rounded()), Int((4 * dekke).rounded()), Int((3 * max(0, dekke - 0.3) / 0.7).rounded())]
        let natt = valg.scene.erMorkt
        let mork = valg.scene == .uvaer || valg.styrke >= 1 && valg.nedfall != .ingen
        let grunnFarge: Color = natt ? Color(hex: 0x3A4370) : mork ? Color(hex: 0x4A5168) : Color(hex: 0xDDE4F2)
        let lysFarge = Color(hex: 0xEDE7FF)
        let vindFart = 0.6 + abs(valg.vindX) * 1.6
        let retning: Double = valg.vindX < -0.05 ? -1 : 1
        c.drawLayer { l in
            l.addFilter(.blur(radius: 6))
            var teller = [0, 0, 0]
            for s in skyListe {
                guard teller[s.lag] < antallPerLag[s.lag] else { continue }
                teller[s.lag] += 1
                let bredde = s.b * w * (w > h ? 0.7 : 1)
                let spenn = 1 + s.b
                let x = (frac(s.x + retning * t * s.fart * vindFart / spenn) * spenn - s.b) * w
                let y = s.y * h
                let dybde = Double(s.lag) / 2
                let alfa = (natt ? 0.35 : mork ? 0.55 : 0.28) + dybde * 0.25
                l.fill(skyForm(x, y, bredde), with: .color(grunnFarge.opacity(min(0.92, alfa * (0.6 + dekke * 0.5)))))
                if lyn > 0 {
                    l.fill(skyForm(x, y, bredde), with: .color(lysFarge.opacity(lyn * (0.35 + dybde * 0.3))))
                }
            }
        }
        // Tett skydekke: et slør over toppen av himmelen.
        if dekke > 0.7 {
            let a = (dekke - 0.7) / 0.3
            c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h * 0.5)),
                   with: .linearGradient(Gradient(colors: [grunnFarge.opacity(0.45 * a), .clear]), startPoint: .zero, endPoint: CGPoint(x: 0, y: h * 0.5)))
        }
    }

    // ── lyn ─────────────────────────────────────────────────────────────────

    /// 0–1: hvor sterkt det lyser akkurat nå. Et glimt hvert 5.–11. sekund, gjerne dobbelt.
    private func lynStyrke() -> Double {
        guard valg.torden, !stille else { return 0 }
        let periode = 8.0
        let n = Int(floor(t / periode))
        let start = hash(n) * 3
        let u = t - Double(n) * periode - start
        guard u >= 0, u < 0.5 else { return 0 }
        if u < 0.08 { return 1 }
        if u < 0.16 { return 0.25 }
        if u < 0.24, hash(n + 3) > 0.4 { return 0.8 }
        return max(0, 0.3 * (1 - (u - 0.24) / 0.26))
    }

    private func lynGlimt(_ c: inout GraphicsContext, _ w: Double, _ h: Double, lyn: Double) {
        guard lyn > 0 else { return }
        c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h)), with: .color(Color(hex: 0xDDE3FF).opacity(0.16 * lyn)))
        guard lyn > 0.5 else { return }
        let n = Int(floor(t / 8))
        var f = Frø(s: UInt64(bitPattern: Int64(n &+ 1000)))
        var p = Path()
        var x = w * (0.2 + f.neste() * 0.6)
        var y = h * 0.18
        p.move(to: CGPoint(x: x, y: y))
        let slutt = h * (0.55 + f.neste() * 0.2)
        var grener: [CGPoint] = []
        while y < slutt {
            x += (f.neste() - 0.5) * w * 0.07
            y += h * (0.03 + f.neste() * 0.04)
            p.addLine(to: CGPoint(x: x, y: y))
            if f.neste() > 0.8 { grener.append(CGPoint(x: x, y: y)) }
        }
        for g in grener.prefix(2) {
            p.move(to: g)
            var gx = Double(g.x), gy = Double(g.y)
            for _ in 0..<3 {
                gx += (f.neste() - 0.3) * w * 0.05
                gy += h * 0.03
                p.addLine(to: CGPoint(x: gx, y: gy))
            }
        }
        c.stroke(p, with: .color(Color(hex: 0xB9C6FF).opacity(0.35 * lyn)), style: StrokeStyle(lineWidth: 9, lineCap: .round, lineJoin: .round))
        c.stroke(p, with: .color(Color.white.opacity(0.95 * lyn)), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
    }

    // ── tåke ────────────────────────────────────────────────────────────────

    private func taake(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        c.fill(Path(CGRect(x: 0, y: 0, width: w, height: h)), with: .color(Color(hex: 0xB8C2D6).opacity(valg.scene.erMorkt ? 0.08 : 0.14)))
        c.drawLayer { l in
            l.addFilter(.blur(radius: 26))
            for i in 0..<6 {
                let di = Double(i)
                let y = h * (0.42 + di * 0.085)
                let b = w * (0.9 + 0.3 * sin(di * 1.3))
                let x = (frac(di * 0.37 + t * (0.006 + di * 0.002) * (valg.vindX < 0 ? -1 : 1)) * 1.8 - 0.9) * w
                let alfa = 0.16 + di * 0.035
                let r = CGRect(x: x, y: y, width: b, height: h * 0.07)
                l.fill(Path(roundedRect: r, cornerRadius: h * 0.035), with: .color(Color(hex: 0xD5DCEA).opacity(alfa)))
                l.fill(Path(roundedRect: r.offsetBy(dx: b > w ? -w * 1.8 : w * 1.8, dy: 0), cornerRadius: h * 0.035), with: .color(Color(hex: 0xD5DCEA).opacity(alfa)))
            }
        }
    }

    // ── nedbør ──────────────────────────────────────────────────────────────

    /// Byger kommer og går: styrken svinger over ca. 40 sekunder (aldri helt borte).
    private var bygeFaktor: Double {
        guard valg.byger, !stille else { return 1 }
        let s = 0.5 + 0.5 * sin(t * 2 * .pi / 40)
        return 0.12 + 0.88 * s * s
    }

    private func nedbor(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        guard valg.nedfall != .ingen else { return }
        let maks = Double(fallListe.count)
        let antall = Int(maks * valg.styrke * bygeFaktor * (w * h > 600_000 ? 1 : 0.75))
        let vx = valg.vindX
        let bakke = h * 0.965
        var regn = Path(), regnNaer = Path(), sprut = Path()
        for (i, p) in fallListe.prefix(antall).enumerated() {
            let erSno: Bool
            switch valg.nedfall {
            case .sno: erSno = true
            case .sludd: erSno = i % 2 == 0
            default: erSno = false
            }
            if erSno {
                // Snø: fnugg i ulik dybde. De nære er større, raskere og tydeligere.
                let fart = (0.035 + p.z * 0.07) * p.fart * (valg.nedfall == .sludd ? 1.8 : 1)
                let y01 = frac(p.y + t * fart)
                let y = y01 * h * 1.06 - h * 0.03
                let vugg: Double = sin(t * (0.5 + p.z) + p.fase) * 0.012 * (1 + p.z)
                let drift: Double = vx * y01 * 0.35 + vugg
                let x = frac(p.x + drift + vx * t * 0.01 * (0.5 + p.z)) * w
                let r = (valg.nedfall == .sludd ? 1.2 : 1.4) + p.z * (valg.nedfall == .sludd ? 2 : 3.6)
                c.fill(Path(ellipseIn: CGRect(x: x - r / 2, y: y - r / 2, width: r, height: r)), with: .color(.white.opacity(0.3 + p.z * 0.6)))
            } else {
                // Regn: streker som faller skrått med vinden, og sprut der de treffer bakken.
                let fart = (0.55 + p.z * 0.5) * p.fart * (valg.nedfall == .sludd ? 0.75 : 1)
                let y01 = frac(p.y + t * fart)
                let lengde = (10 + p.z * 14) * (0.7 + valg.styrke * 0.5)
                let x0 = frac(p.x + vx * y01 * 0.25 + vx * t * 0.02) * w
                if y01 < 0.93 {
                    let y = y01 / 0.93 * bakke
                    let dx = vx * lengde * 0.55
                    var l = Path()
                    l.move(to: CGPoint(x: x0, y: y))
                    l.addLine(to: CGPoint(x: x0 - dx, y: y - lengde))
                    if p.z > 0.6 { regnNaer.addPath(l) } else { regn.addPath(l) }
                } else if i % 2 == 0 {
                    let k = (y01 - 0.93) / 0.07
                    let r = 2 + k * (4 + p.z * 5)
                    sprut.addEllipse(in: CGRect(x: x0 - r, y: bakke - r * 0.3, width: 2 * r, height: r * 0.6))
                }
            }
        }
        let regnFarge = Color(hex: 0x9FD6F0)
        c.stroke(regn, with: .color(regnFarge.opacity(0.22)), style: StrokeStyle(lineWidth: 1, lineCap: .round))
        c.stroke(regnNaer, with: .color(regnFarge.opacity(0.42)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round))
        c.stroke(sprut, with: .color(regnFarge.opacity(0.35)), lineWidth: 1)
    }

    // ── skogen ──────────────────────────────────────────────────────────────

    private func skog(_ c: inout GraphicsContext, _ w: Double, _ h: Double) {
        let (bak, fram) = valg.scene.skog
        let bunn = h + 2
        for (lag, trær) in skogListe.enumerated() {
            var p = Path()
            var sno = Path()
            for tre in trær {
                let topp = bunn - tre.h * h * (lag == 0 ? 1.3 : 1.0)
                let venstre = (tre.x - tre.b / 2) * w, hoyre = (tre.x + tre.b / 2) * w, midt = tre.x * w
                p.move(to: CGPoint(x: venstre, y: bunn))
                p.addLine(to: CGPoint(x: midt, y: topp))
                p.addLine(to: CGPoint(x: hoyre, y: bunn))
                p.closeSubpath()
                if valg.nedfall == .sno {
                    // Snø på toppen av trærne.
                    let k = 0.22
                    sno.move(to: CGPoint(x: midt, y: topp))
                    sno.addLine(to: CGPoint(x: midt + (hoyre - midt) * k, y: topp + (bunn - topp) * k))
                    sno.addLine(to: CGPoint(x: midt - (midt - venstre) * k, y: topp + (bunn - topp) * k))
                    sno.closeSubpath()
                }
            }
            c.fill(p, with: .color((lag == 0 ? bak : fram).opacity(lag == 0 ? 0.75 : 0.95)))
            if valg.nedfall == .sno {
                c.fill(sno, with: .color(.white.opacity(lag == 0 ? 0.10 : 0.16)))
            }
            if valg.nedfall == .sno, lag == 1 {
                c.fill(Path(CGRect(x: 0, y: bunn - h * 0.015, width: w, height: h * 0.02)), with: .color(.white.opacity(0.12)))
            }
        }
    }
}

/* ---------------- forhåndsvisning av alle værtypene ---------------- */

/// Alle symbolkodene MET bruker (uten dag/natt), med norske navn. Brukes av «Forhåndsvis vær».
enum Vaertyper {
    static let alle: [(String, String)] = [
        ("clearsky", "Klarvær"), ("fair", "Lettskyet"), ("partlycloudy", "Delvis skyet"), ("cloudy", "Skyet"), ("fog", "Tåke"),
        ("lightrainshowers", "Lette regnbyger"), ("rainshowers", "Regnbyger"), ("heavyrainshowers", "Kraftige regnbyger"),
        ("lightrain", "Lett regn"), ("rain", "Regn"), ("heavyrain", "Kraftig regn"),
        ("lightsleetshowers", "Lette sluddbyger"), ("sleetshowers", "Sluddbyger"), ("heavysleetshowers", "Kraftige sluddbyger"),
        ("lightsleet", "Lett sludd"), ("sleet", "Sludd"), ("heavysleet", "Kraftig sludd"),
        ("lightsnowshowers", "Lette snøbyger"), ("snowshowers", "Snøbyger"), ("heavysnowshowers", "Kraftige snøbyger"),
        ("lightsnow", "Lett snø"), ("snow", "Snø"), ("heavysnow", "Kraftig snø"),
        ("lightrainshowersandthunder", "Lette regnbyger og torden"), ("rainshowersandthunder", "Regnbyger og torden"),
        ("heavyrainshowersandthunder", "Kraftige regnbyger og torden"),
        ("lightrainandthunder", "Lett regn og torden"), ("rainandthunder", "Regn og torden"), ("heavyrainandthunder", "Kraftig regn og torden"),
        ("lightssleetshowersandthunder", "Lette sluddbyger og torden"), ("sleetshowersandthunder", "Sluddbyger og torden"),
        ("heavysleetshowersandthunder", "Kraftige sluddbyger og torden"),
        ("lightsleetandthunder", "Lett sludd og torden"), ("sleetandthunder", "Sludd og torden"), ("heavysleetandthunder", "Kraftig sludd og torden"),
        ("lightssnowshowersandthunder", "Lette snøbyger og torden"), ("snowshowersandthunder", "Snøbyger og torden"),
        ("heavysnowshowersandthunder", "Kraftige snøbyger og torden"),
        ("lightsnowandthunder", "Lett snø og torden"), ("snowandthunder", "Snø og torden"), ("heavysnowandthunder", "Kraftig snø og torden"),
    ]

    /// Typene som har dag-, natt- og skumringsvariant (resten er like hele døgnet).
    static func harTid(_ grunn: String) -> Bool {
        grunn == "clearsky" || grunn == "fair" || grunn == "partlycloudy" || grunn.contains("showers")
    }
}

/// Valget i «Forhåndsvis vær».
struct VaerForhandsvisning: Equatable {
    var grunn: String = "clearsky"
    var tid: String = "day"
    var vind: Double = 4
    var retning: Double = 225
    var kp: Double = 0

    var kode: String { Vaertyper.harTid(grunn) ? "\(grunn)_\(tid)" : grunn }
    var navn: String { Vaertyper.alle.first { $0.0 == grunn }?.1 ?? grunn }
    var valg: HimmelValg {
        // Uten tidsvariant følger himmelen likevel dag eller natt fra valget.
        var v = HimmelValg.fra(kode: kode, vind: vind, retning: retning, kp: kp, skumring: tid == "polartwilight")
        if !Vaertyper.harTid(grunn), tid == "night" {
            v = HimmelValg.fra(kode: grunn + "_night", vind: vind, retning: retning, kp: kp)
            v.kode = grunn
        }
        return v
    }
}
