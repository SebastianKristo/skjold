import SwiftUI

/* ---------------- Skjold Torden: tegningene på værsiden ---------------- */
// Kompasset, trykkmåleren, solkurven, temperaturspennet, vindkurvene, grafene i arkene og de tre figurene i
// «Glimt · ukas vær» (Sky, Ugle og Spire). Alt er enkle former tegnet for Torden, ingen bilder.

/// Vindkompasset: prikket ring, N Ø S V, en pil gjennom midten (prikken er der vinden kommer fra) og farten i midten.
struct VsKompass: View {
    let vind: Double?
    let retning: Double?
    var storrelse: CGFloat = 124

    var body: some View {
        let s = storrelse / 100
        ZStack {
            Circle()
                .stroke(Color.white.opacity(0.35), style: StrokeStyle(lineWidth: 7 * s, dash: [0.8 * s, 2.5 * s]))
                .frame(width: 84 * s, height: 84 * s)
            bokstav("N", x: 0, y: -40 * s, sterk: true)
            bokstav("Ø", x: 41 * s, y: 0, sterk: false)
            bokstav("S", x: 0, y: 44 * s, sterk: false)
            bokstav("V", x: -41 * s, y: 0, sterk: false)
            Canvas { c, str in
                let m = CGPoint(x: str.width / 2, y: str.height / 2)
                func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: m.x + (x - 50) * s, y: m.y + (y - 50) * s) }
                c.fill(Path(ellipseIn: CGRect(x: p(50, 12).x - 3.2 * s, y: p(50, 12).y - 3.2 * s, width: 6.4 * s, height: 6.4 * s)), with: .color(.white))
                var l = Path()
                l.move(to: p(50, 15)); l.addLine(to: p(50, 34))
                l.move(to: p(50, 66)); l.addLine(to: p(50, 86))
                l.move(to: p(45, 80)); l.addLine(to: p(50, 89)); l.addLine(to: p(55, 80))
                c.stroke(l, with: .color(.white), style: StrokeStyle(lineWidth: 2 * s, lineCap: .round, lineJoin: .round))
            }
            .frame(width: storrelse, height: storrelse)
            .rotationEffect(.degrees(retning ?? 0))
            Circle().fill(Color(hex: 0x14325A, alpha: 0.35)).frame(width: 38 * s, height: 38 * s)
            VStack(spacing: 0) {
                Text(F.heltall(vind)).font(S.sora(14 * s, .semibold))
                Text("m/s").font(S.sora(7.5 * s, .semibold))
            }
            .foregroundStyle(.white)
        }
        .frame(width: storrelse, height: storrelse)
        .accessibilityHidden(true)
    }

    private func bokstav(_ t: String, x: CGFloat, y: CGFloat, sterk: Bool) -> some View {
        Text(t).font(S.sora(8 * storrelse / 100, .semibold)).foregroundStyle(.white.opacity(sterk ? 1 : 0.75)).offset(x: x, y: y)
    }
}

/// Lufttrykket som en måler fra «Lavt» til «Høyt» (970–1060 hPa), med pil for stigende eller synkende.
struct VsTrykkMaaler: View {
    let trykk: Double?
    let trend: String?

    var body: some View {
        let rot: Double = trykk.map { max(-135, min(135, ($0 - 1013) / 50 * 135)) } ?? 0
        ZStack {
            Circle()
                .trim(from: 0, to: 0.75)
                .stroke(Color.white.opacity(0.35), style: StrokeStyle(lineWidth: 8, dash: [1, 2.6]))
                .rotationEffect(.degrees(135))
                .frame(width: 84, height: 84)
            Capsule().fill(Color.white).frame(width: 3, height: 11).offset(y: -36).rotationEffect(.degrees(rot))
            VStack(spacing: 0) {
                Text(trend == "stiger" ? "↑" : trend == "synker" ? "↓" : "→").font(S.sora(12, .semibold))
                Text(F.heltall(trykk)).font(S.sora(16, .semibold))
                Text("hPa").font(S.sora(8, .semibold))
            }
            HStack {
                Text("Lavt")
                Spacer()
                Text("Høyt")
            }
            .font(S.sora(8, .semibold))
            .frame(width: 70)
            .offset(y: 38)
        }
        .foregroundStyle(.white)
        .frame(width: 100, height: 92)
        .accessibilityHidden(true)
    }
}

/// Solkurven: sola over horisonten mellom soloppgang og solnedgang, og prikken der den står nå.
struct VsSolKurve: View {
    /// Brøkdel av døgnet (0–1) for soloppgang, solnedgang og nå.
    let opp: Double
    let ned: Double
    let naa: Double

    private func y(_ f: Double) -> Double {
        if f >= opp && f <= ned && ned > opp { return 25 - 22 * sin((f - opp) / (ned - opp) * .pi) }
        let utenfor = f < opp ? opp - f : f - ned
        return 25 + 12 * sin(min(1, utenfor / max(0.05, 1 - (ned - opp))) * .pi / 2)
    }

    var body: some View {
        Canvas { c, str in
            let sx = str.width / 120, sy = str.height / 50
            var h = Path()
            h.move(to: CGPoint(x: 0, y: 25 * sy)); h.addLine(to: CGPoint(x: str.width, y: 25 * sy))
            c.stroke(h, with: .color(.white.opacity(0.45)), lineWidth: 1)
            var k = Path()
            for i in 0...48 {
                let f = Double(i) / 48
                let pt = CGPoint(x: f * 120 * sx, y: y(f) * sy)
                if i == 0 { k.move(to: pt) } else { k.addLine(to: pt) }
            }
            c.stroke(k, with: .color(.white.opacity(0.55)), lineWidth: 2.2)
            let sol = CGPoint(x: naa * 120 * sx, y: y(naa) * sy)
            c.fill(Path(ellipseIn: CGRect(x: sol.x - 4.5, y: sol.y - 4.5, width: 9, height: 9)), with: .color(.white))
        }
        .frame(height: 50)
        .accessibilityHidden(true)
    }
}

/// Temperaturspennet for en dag i ukeslisten, med prikk for temperaturen nå (i dag).
struct VsTempSpenn: View {
    let lavest: Double
    let hoyest: Double
    let min: Double?
    let maks: Double?
    var naa: Double?

    var body: some View {
        GeometryReader { g in
            let sp = max(1, hoyest - lavest)
            let l = ((min ?? lavest) - lavest) / sp * g.size.width
            let w = Swift.max(g.size.width * 0.04, ((maks ?? hoyest) - (min ?? lavest)) / sp * g.size.width)
            ZStack(alignment: .leading) {
                Capsule().fill(Color.black.opacity(0.2))
                Capsule()
                    .fill(LinearGradient(colors: [Color(hex: 0x7FD6F5), Color(hex: 0xA6E3B0), Color(hex: 0xFFD36B)], startPoint: .leading, endPoint: .trailing))
                    .frame(width: w)
                    .offset(x: l)
                if let n = naa {
                    let x = Swift.max(0, Swift.min(1, (n - lavest) / sp)) * g.size.width
                    Circle().fill(Color.white)
                        .overlay { Circle().stroke(Color(hex: 0x285A96, alpha: 0.6), lineWidth: 2) }
                        .frame(width: 12, height: 12)
                        .offset(x: x - 6)
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

/// Vindkurven under én time i timeraden: vinden som linje, kastene som flate.
struct VsVindBit: View {
    /// Vind før, nå og etter, og kast før, nå og etter.
    let v: (Double, Double, Double)
    let k: (Double, Double, Double)
    let maks: Double

    var body: some View {
        Canvas { c, str in
            let w = str.width, h = str.height
            func y(_ x: Double) -> CGFloat { h - CGFloat(Swift.min(1, x / maks)) * (h - 4) }
            var f = Path()
            f.move(to: CGPoint(x: 0, y: h))
            f.addLine(to: CGPoint(x: 0, y: y((k.0 + k.1) / 2)))
            f.addLine(to: CGPoint(x: w / 2, y: y(k.1)))
            f.addLine(to: CGPoint(x: w, y: y((k.1 + k.2) / 2)))
            f.addLine(to: CGPoint(x: w, y: h))
            f.closeSubpath()
            c.fill(f, with: .color(Color(hex: 0x5AD1FF, alpha: 0.28)))
            var l = Path()
            l.move(to: CGPoint(x: 0, y: y((v.0 + v.1) / 2)))
            l.addLine(to: CGPoint(x: w / 2, y: y(v.1)))
            l.addLine(to: CGPoint(x: w, y: y((v.1 + v.2) / 2)))
            c.stroke(l, with: .color(Color(hex: 0x3FD0E0)), style: StrokeStyle(lineWidth: 3, lineCap: .round))
        }
        .frame(width: 56, height: 34)
        .accessibilityHidden(true)
    }
}

/// Vinden gjennom en dag i ukeslisten (vindmodus): kastene som flate, vinden som linje, stiplet i dag.
struct VsDagVind: View {
    let vind: [Double]
    let kast: [Double]
    var iDag = false
    var naaTime = 12

    var body: some View {
        Canvas { c, str in
            let w = str.width, h = str.height
            let maks = Swift.max(4, kast.max() ?? 4)
            func x(_ i: Int) -> CGFloat { CGFloat(i) / CGFloat(Swift.max(1, vind.count - 1)) * w }
            func y(_ v: Double) -> CGFloat { h - 2 - CGFloat(Swift.min(1, v / maks)) * (h - 6) }
            c.fill(Path(CGRect(x: w * 0.25, y: 0, width: w * 0.5, height: h)), with: .color(.white.opacity(0.08)))
            guard !vind.isEmpty else { return }
            var f = Path()
            f.move(to: CGPoint(x: 0, y: h))
            for (i, v) in kast.enumerated() { f.addLine(to: CGPoint(x: x(i), y: y(v))) }
            f.addLine(to: CGPoint(x: w, y: h))
            f.closeSubpath()
            c.fill(f, with: .color(Color(hex: 0x5AD1FF, alpha: 0.3)))
            var l = Path()
            for (i, v) in vind.enumerated() {
                let p = CGPoint(x: x(i), y: y(v))
                if i == 0 { l.move(to: p) } else { l.addLine(to: p) }
            }
            c.stroke(l, with: .color(Color(hex: 0x3FD0E0)), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, dash: iDag ? [5, 4] : []))
            if iDag {
                let i = Swift.min(vind.count - 1, naaTime)
                let p = CGPoint(x: x(i), y: y(vind[i]))
                c.fill(Path(ellipseIn: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)), with: .color(.white))
            }
        }
        .frame(height: 28)
        .accessibilityHidden(true)
    }
}

/// Grafen i arkene: én linje (eller søyler) gjennom døgnet, en stiplet sammenligningslinje, nå-linjen og H/L.
struct VsDognGraf: View {
    let verdier: [Double?]
    var sammenlign: [Double?]? = nil
    var soyler = false
    var farge: (Double) -> Color = { _ in Color(hex: 0x5EC8F2) }
    var naaTime: Int? = nil
    /// Stiplet linje for timene som har vært (i dag).
    var stipleFor = false
    var visHL = false
    var minVerdi: Double? = nil
    var maksVerdi: Double? = nil
    var minSpenn: Double = 1
    var etikett: (Double) -> String

    private var spenn: (Double, Double) {
        let alle = (verdier + (sammenlign ?? [])).compactMap { $0 }
        let mn = alle.min() ?? 0, mx = alle.max() ?? 1
        let lo = minVerdi ?? (mn - (mx - mn) * 0.15 - 0.5).rounded(.down)
        var hi = maksVerdi ?? Swift.max(lo + minSpenn, (mx + (mx - mn) * 0.15 + 0.5).rounded(.up))
        if hi - lo < 1 { hi = lo + 1 }
        return (lo, hi)
    }

    var body: some View {
        let (lo, hi) = spenn
        Canvas { c, str in
            let w = str.width - 34, h = str.height - 22
            let n = Swift.max(1, verdier.count - 1)
            func x(_ i: Int) -> CGFloat { 4 + CGFloat(i) / CGFloat(n) * (w - 8) }
            func y(_ v: Double) -> CGFloat { 6 + CGFloat(1 - (v - lo) / (hi - lo)) * (h - 6) }
            for q in 0...3 {
                let v = lo + (hi - lo) * Double(q) / 3
                var g = Path()
                g.move(to: CGPoint(x: 0, y: y(v))); g.addLine(to: CGPoint(x: w, y: y(v)))
                c.stroke(g, with: .color(Color(hex: 0x2C3038)), lineWidth: 1)
                c.draw(Text(etikett(v)).font(S.sora(10, .semibold)).foregroundStyle(Color(hex: 0x9AA0AA)), at: CGPoint(x: w + 4, y: y(v)), anchor: .leading)
            }
            for t in [0, 6, 12, 18] where t < verdier.count {
                c.draw(Text(String(format: "%02d", t)).font(S.sora(11, .semibold)).foregroundStyle(Color(hex: 0x9AA0AA)), at: CGPoint(x: x(t), y: str.height - 6), anchor: .leading)
            }
            if soyler {
                for (i, v) in verdier.enumerated() {
                    guard let v else { continue }
                    let topp = y(v), bunn = y(lo)
                    let r = CGRect(x: x(i) - 4, y: Swift.min(topp, bunn - 1.5), width: 8, height: Swift.max(1.5, bunn - topp))
                    let tidligere = (naaTime.map { i < $0 }) ?? false
                    c.fill(Path(roundedRect: r, cornerRadius: 2), with: .color(tidligere ? .white.opacity(0.25) : farge(v)))
                }
            } else {
                func linje(_ a: [Double?], fra: Int = 0, til: Int? = nil) -> Path {
                    var p = Path(); var start = true
                    for (i, v) in a.enumerated() where i >= fra && i <= (til ?? a.count - 1) {
                        guard let v else { start = true; continue }
                        let pt = CGPoint(x: x(i), y: y(v))
                        if start { p.move(to: pt); start = false } else { p.addLine(to: pt) }
                    }
                    return p
                }
                var flate = linje(verdier)
                if let siste = verdier.lastIndex(where: { $0 != nil }), let forste = verdier.firstIndex(where: { $0 != nil }) {
                    flate.addLine(to: CGPoint(x: x(siste), y: y(lo)))
                    flate.addLine(to: CGPoint(x: x(forste), y: y(lo)))
                    flate.closeSubpath()
                    c.fill(flate, with: .linearGradient(Gradient(colors: [Color(hex: 0x5EC8D8, alpha: 0.5), Color(hex: 0x2B6EA8, alpha: 0.25)]), startPoint: CGPoint(x: 0, y: 0), endPoint: CGPoint(x: 0, y: h)))
                }
                if let s = sammenlign {
                    c.stroke(linje(s), with: .color(Color(hex: 0x9AA0AA)), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [4, 4]))
                }
                let stil = StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round)
                if stipleFor, let nt = naaTime {
                    c.stroke(linje(verdier, til: nt), with: .color(Color(hex: 0x5EC8F2)), style: StrokeStyle(lineWidth: 3, lineCap: .round, dash: [6, 5]))
                    c.stroke(linje(verdier, fra: nt), with: .color(Color(hex: 0x5EC8F2)), style: stil)
                } else {
                    c.stroke(linje(verdier), with: .color(Color(hex: 0x5EC8F2)), style: stil)
                }
            }
            if let nt = naaTime, nt < verdier.count {
                var l = Path()
                l.move(to: CGPoint(x: x(nt), y: 0)); l.addLine(to: CGPoint(x: x(nt), y: y(lo)))
                c.stroke(l, with: .color(.white.opacity(0.35)), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                if !soyler, let v = verdier[nt] {
                    let p = CGPoint(x: x(nt), y: y(v))
                    c.fill(Path(ellipseIn: CGRect(x: p.x - 5, y: p.y - 5, width: 10, height: 10)), with: .color(.white))
                }
            }
            if visHL {
                let kjente = verdier.enumerated().compactMap { e in e.element.map { (e.offset, $0) } }
                if let h1 = kjente.max(by: { $0.1 < $1.1 }), let l1 = kjente.min(by: { $0.1 < $1.1 }) {
                    for (i, v, t) in [(h1.0, h1.1, "H"), (l1.0, l1.1, "L")] {
                        let p = CGPoint(x: x(i), y: y(v))
                        c.fill(Path(ellipseIn: CGRect(x: p.x - 4.5, y: p.y - 4.5, width: 9, height: 9)), with: .color(.white))
                        c.stroke(Path(ellipseIn: CGRect(x: p.x - 4.5, y: p.y - 4.5, width: 9, height: 9)), with: .color(Color(hex: 0x17191E)), lineWidth: 2.5)
                        c.draw(Text(t).font(S.sora(12, .semibold)).foregroundStyle(Color(hex: 0xC7CCD4)), at: CGPoint(x: p.x, y: t == "H" ? p.y - 13 : p.y + 14))
                    }
                }
            }
        }
        .frame(height: 190)
    }
}

/// De tre figurene i «Glimt · ukas vær». Egne, enkle tegninger.
struct GlimtFigur: View {
    let id: String
    var storrelse: CGFloat = 54

    var body: some View {
        Canvas { c, str in
            let s = str.width / 60
            func r(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect { CGRect(x: x * s, y: y * s, width: w * s, height: h * s) }
            func sirkel(_ cx: CGFloat, _ cy: CGFloat, _ rad: CGFloat, _ farge: Color) { c.fill(Path(ellipseIn: r(cx - rad, cy - rad, rad * 2, rad * 2)), with: .color(farge)) }
            func strek(_ p: Path, _ farge: Color, _ w: CGFloat) { c.stroke(p, with: .color(farge), style: StrokeStyle(lineWidth: w * s, lineCap: .round)) }
            func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * s, y: y * s) }
            let mork = Color(hex: 0x1D1D20)
            switch id {
            case "ugle":
                let brun = Color(hex: 0x8B6F4E)
                c.fill(Path(ellipseIn: r(11, 13, 38, 42)), with: .color(brun))
                var orer = Path(); orer.move(to: pt(13, 18)); orer.addLine(to: pt(19, 25)); orer.move(to: pt(47, 18)); orer.addLine(to: pt(41, 25))
                strek(orer, brun, 6)
                c.fill(Path(ellipseIn: r(19, 28, 22, 24)), with: .color(Color(hex: 0xC9AD86)))
                for x in [CGFloat(22), 38] {
                    sirkel(x, 28, 7.5, .white)
                    sirkel(x, 28, 3.4, mork)
                    c.stroke(Path(ellipseIn: r(x - 9, 19, 18, 18)), with: .color(T.gullLys), lineWidth: 1.6 * s)
                }
                var nebb = Path(); nebb.move(to: pt(27, 35)); nebb.addLine(to: pt(30, 39)); nebb.addLine(to: pt(33, 35)); nebb.closeSubpath()
                c.fill(nebb, with: .color(T.gullLys))
            case "spire":
                var stilk = Path(); stilk.move(to: pt(30, 52)); stilk.addLine(to: pt(30, 30))
                strek(stilk, Color(hex: 0x5FB36B), 4)
                var b1 = Path(); b1.move(to: pt(30, 34)); b1.addCurve(to: pt(13, 19), control1: pt(19, 34), control2: pt(13, 27)); b1.addCurve(to: pt(30, 34), control1: pt(22, 19), control2: pt(30, 24))
                c.fill(b1, with: .color(Color(hex: 0x79CF7F)))
                var b2 = Path(); b2.move(to: pt(30, 30)); b2.addCurve(to: pt(47, 13), control1: pt(30, 20), control2: pt(37, 13)); b2.addCurve(to: pt(30, 30), control1: pt(47, 23), control2: pt(40, 30))
                c.fill(b2, with: .color(Color(hex: 0x5FB36B)))
                c.fill(Path(ellipseIn: r(15, 49, 30, 8)), with: .color(Color(hex: 0x7A5A3C)))
                sirkel(24, 24, 1.6, mork); sirkel(20, 23, 1.6, mork)
                var smil = Path(); smil.move(to: pt(19, 27)); smil.addQuadCurve(to: pt(25, 27), control: pt(22, 29.5))
                strek(smil, mork, 1.4)
            default:
                let lys = Color(hex: 0xF4F7FC), lys2 = Color(hex: 0xE7ECF5)
                sirkel(22, 34, 12, lys2); sirkel(34, 27, 15, lys); sirkel(44, 36, 10, lys2)
                c.fill(Path(roundedRect: r(14, 34, 38, 12), cornerRadius: 6 * s), with: .color(lys))
                var oyne = Path(); oyne.move(to: pt(27, 31)); oyne.addQuadCurve(to: pt(31, 31), control: pt(29, 33)); oyne.move(to: pt(37, 31)); oyne.addQuadCurve(to: pt(41, 31), control: pt(39, 33))
                strek(oyne, mork, 1.6)
                var smil = Path(); smil.move(to: pt(31, 37)); smil.addQuadCurve(to: pt(37, 37), control: pt(34, 39.4))
                strek(smil, mork, 1.5)
                sirkel(26, 36, 2, Color(hex: 0xF6B8B8).opacity(0.7)); sirkel(42, 36, 2, Color(hex: 0xF6B8B8).opacity(0.7))
            }
        }
        .frame(width: storrelse, height: storrelse)
        .accessibilityHidden(true)
    }
}
