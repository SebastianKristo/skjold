import SwiftUI

/* ---------------- Skjold Torden: himmelen bak alt ---------------- */
// Natteblå gradient med stjerner, snø eller regn, og en skog-silhuett nederst. Den skifter med været nå og tiden på
// døgnet: natt, dag, skyet dag og skumring (rundt soloppgang og solnedgang, og i mørketiden). Med «Reduser bevegelse»
// står den stille.

enum HimmelScene: Equatable {
    case natt, dag, skyetDag, skumring

    var farger: [Color] {
        switch self {
        case .natt: return [Color(hex: 0x070A1F), Color(hex: 0x16205E), Color(hex: 0x0B1030)]
        case .dag: return [Color(hex: 0x123B86), Color(hex: 0x2563A8), Color(hex: 0x173B6A)]
        case .skyetDag: return [Color(hex: 0x1C2436), Color(hex: 0x34405A), Color(hex: 0x1A2233)]
        case .skumring: return [Color(hex: 0x0C0F2C), Color(hex: 0x33266A), Color(hex: 0x6A3557)]
        }
    }

    /// Gløden nede til høyre (turkis) og nede til venstre (lilla eller varm).
    var glod: (Color, Color) {
        switch self {
        case .natt: return (Color(hex: 0x0F5F70), Color(hex: 0x4A2C7A))
        case .dag: return (Color(hex: 0x2B9BB8), Color(hex: 0x4E5FD0))
        case .skyetDag: return (Color(hex: 0x3E6F80), Color(hex: 0x50507A))
        case .skumring: return (Color(hex: 0x1D6F86), Color(hex: 0xC0624E))
        }
    }

    var skog: (Color, Color) {
        switch self {
        case .natt: return (Color(hex: 0x1A1E44), Color(hex: 0x090B1C))
        case .dag: return (Color(hex: 0x1C3566), Color(hex: 0x0C1A36))
        case .skyetDag: return (Color(hex: 0x252C3E), Color(hex: 0x10141E))
        case .skumring: return (Color(hex: 0x2C1F4A), Color(hex: 0x120C22))
        }
    }

    var stjerner: Double {
        switch self { case .natt: return 1; case .skumring: return 0.55; case .dag: return 0.0; case .skyetDag: return 0.0 }
    }
}

enum Nedfall: Equatable { case ingen, sno, regn, sludd }

struct HimmelValg: Equatable {
    var scene: HimmelScene = .natt
    var nedfall: Nedfall = .ingen
    var torden = false
    var styrke: Double = 0.6

    static func fra(_ vaer: Vaer?) -> HimmelValg {
        guard let na = vaer?.na else { return HimmelValg() }
        let d = SymbolDeler(na.symbol)
        var v = HimmelValg()
        let naa = Date().timeIntervalSince1970 * 1000
        if let opp = vaer?.sol?.opp, let ned = vaer?.sol?.ned, abs(naa - opp) < 45 * 60e3 || abs(naa - ned) < 45 * 60e3 {
            v.scene = .skumring
        } else if d.tid == "polartwilight" {
            v.scene = .skumring
        } else if d.erNatt {
            v.scene = .natt
        } else {
            v.scene = d.skyet ? .skyetDag : .dag
        }
        v.nedfall = d.snor ? .sno : d.sludd ? .sludd : d.regner ? .regn : .ingen
        v.styrke = d.grunn.hasPrefix("light") ? 0.45 : d.grunn.hasPrefix("heavy") ? 1 : 0.7
        v.torden = d.torden
        return v
    }
}

/// Fast «tilfeldighet», så stjernene og trærne står på samme sted hver gang.
private struct Frø {
    var s: UInt64
    mutating func neste() -> Double {
        s = s &* 6364136223846793005 &+ 1442695040888963407
        return Double((s >> 33) & 0xFFFFFF) / Double(0xFFFFFF)
    }
}

private struct Partikkel { var x, y, r, fart, fase: Double }
private struct Tre { var x, h, b: Double }

private let stjerneListe: [Partikkel] = {
    var f = Frø(s: 7)
    return (0..<110).map { _ in Partikkel(x: f.neste(), y: f.neste() * 0.85, r: 0.5 + f.neste() * 1.4, fart: 0.5 + f.neste() * 1.5, fase: f.neste() * 6.28) }
}()

private let fallListe: [Partikkel] = {
    var f = Frø(s: 21)
    return (0..<120).map { _ in Partikkel(x: f.neste(), y: f.neste(), r: 1.2 + f.neste() * 2.6, fart: 0.03 + f.neste() * 0.05, fase: f.neste() * 6.28) }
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

struct Himmel: View {
    var valg: HimmelValg
    @Environment(\.accessibilityReduceMotion) private var reduser

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduser)) { tl in
            let t = reduser ? 0 : tl.date.timeIntervalSinceReferenceDate
            Canvas { c, str in tegn(&c, str, t) }
        }
        .background(valg.scene.farger[0])
        .ignoresSafeArea()
        .animation(.easeInOut(duration: 1.2), value: valg)
        .accessibilityHidden(true)
    }

    private func tegn(_ c: inout GraphicsContext, _ str: CGSize, _ t: Double) {
        let w = str.width, h = str.height
        let alt = CGRect(origin: .zero, size: str)
        let f = valg.scene.farger
        c.fill(Path(alt), with: .linearGradient(Gradient(colors: f), startPoint: .zero, endPoint: CGPoint(x: w * 0.3, y: h)))
        let (g1, g2) = valg.scene.glod
        c.fill(Path(alt), with: .radialGradient(Gradient(colors: [g1.opacity(0.75), .clear]), center: CGPoint(x: w * 0.95, y: h * 0.52), startRadius: 0, endRadius: max(w, h) * 0.55))
        c.fill(Path(alt), with: .radialGradient(Gradient(colors: [g2.opacity(0.65), .clear]), center: CGPoint(x: w * 0.05, y: h * 0.88), startRadius: 0, endRadius: max(w, h) * 0.5))
        c.fill(Path(alt), with: .radialGradient(Gradient(colors: [Color(hex: 0x2B3CA8).opacity(0.45), .clear]), center: CGPoint(x: w * 0.15, y: h * 0.12), startRadius: 0, endRadius: max(w, h) * 0.45))

        // Stjernene blinker sakte.
        if valg.scene.stjerner > 0 {
            let dempet = valg.nedfall == .ingen ? 1.0 : 0.45
            for s in stjerneListe {
                let a = (0.35 + 0.65 * (0.5 + 0.5 * sin(t * s.fart + s.fase))) * valg.scene.stjerner * dempet
                let r = s.r
                c.fill(Path(ellipseIn: CGRect(x: s.x * w - r / 2, y: s.y * h - r / 2, width: r, height: r)), with: .color(.white.opacity(a * 0.8)))
            }
        }

        // Lyn: et kort blink innimellom.
        if valg.torden {
            let syklus = t.truncatingRemainder(dividingBy: 9)
            if syklus < 0.12 || (syklus > 0.25 && syklus < 0.32) {
                c.fill(Path(alt), with: .color(Color(hex: 0xF0C46A).opacity(0.10)))
            }
        }

        // Snø og regn.
        let antall = Int(Double(fallListe.count) * valg.styrke)
        for (i, p) in fallListe.prefix(antall).enumerated() {
            let erSno = valg.nedfall == .sno || (valg.nedfall == .sludd && i % 2 == 0)
            switch valg.nedfall {
            case .ingen: break
            case .sno, .regn, .sludd:
                if erSno {
                    let y = (p.y + t * p.fart * 0.6).truncatingRemainder(dividingBy: 1.05) - 0.03
                    let x = p.x + sin(t * 0.6 + p.fase) * 0.012
                    let r = p.r
                    c.fill(Path(ellipseIn: CGRect(x: x * w - r / 2, y: y * h - r / 2, width: r, height: r)), with: .color(.white.opacity(0.35 + p.r / 10)))
                } else {
                    let y = (p.y + t * p.fart * 6).truncatingRemainder(dividingBy: 1.1) - 0.05
                    let x = p.x + y * 0.06
                    var l = Path()
                    l.move(to: CGPoint(x: x * w, y: y * h))
                    l.addLine(to: CGPoint(x: x * w - 3, y: y * h + 10 + p.r * 3))
                    c.stroke(l, with: .color(Color(hex: 0x9FD6F0).opacity(0.28)), style: StrokeStyle(lineWidth: 1.1, lineCap: .round))
                }
            }
        }

        // Skogen nederst: to lag med smale grantrær.
        let (bak, fram) = valg.scene.skog
        for (lag, trær) in skogListe.enumerated() {
            var p = Path()
            let bunn = h + 2
            for tre in trær {
                let topp = bunn - tre.h * h * (lag == 0 ? 1.3 : 1.0)
                p.move(to: CGPoint(x: (tre.x - tre.b / 2) * w, y: bunn))
                p.addLine(to: CGPoint(x: tre.x * w, y: topp))
                p.addLine(to: CGPoint(x: (tre.x + tre.b / 2) * w, y: bunn))
                p.closeSubpath()
            }
            c.fill(p, with: .color((lag == 0 ? bak : fram).opacity(lag == 0 ? 0.75 : 0.95)))
            if valg.nedfall == .sno, lag == 1 {
                c.fill(Path(CGRect(x: 0, y: bunn - h * 0.015, width: w, height: h * 0.02)), with: .color(.white.opacity(0.10)))
            }
        }
    }
}
