import SwiftUI

/* ---------------- Skjold Torden: tegnet i kode (månen, himmelen bak kortene, skravur) ----------------
   Ingen bilder eller videoer: månen tegnes med Canvas (flater, kratere og skyggen ved terminatoren), og himmelen bak
   sidene er den samme som på Vær-siden i Skjoldlab: WxSky28 og WxFx28 (Vaer/Lab/WeatherEffects.swift). */

/// Enkel tallgenerator med fast frø, så kraterne ligger på samme sted hver gang.
struct TVFro {
    private var tilstand: UInt64

    init(_ fro: UInt64) { tilstand = fro &* 6364136223846793005 &+ 1442695040888963407 }

    mutating func neste() -> Double {
        tilstand = tilstand &* 6364136223846793005 &+ 1442695040888963407
        return Double((tilstand >> 33) & 0xFFFFFF) / Double(0xFFFFFF)
    }

    mutating func mellom(_ a: Double, _ b: Double) -> Double { a + (b - a) * neste() }
}

/// Månen med fase. `fase` 0–1 (0 nymåne, 0,5 fullmåne). Tegnet med Canvas: grå flate, mørke «hav», kratere med
/// lys kant, og skyggen over den mørke delen med et svakt jordskinn.
struct TVMaane: View {
    let fase: Double
    /// Lys flate over lys bakgrunn (kortet) eller sterkere kontrast over svart (arket).
    var dempet: Bool = false

    @Environment(\.displayScale) private var skala

    var body: some View {
        GeometryReader { g in
            let d: Double = Double(Swift.min(g.size.width, g.size.height))
            // Flaten (hav og kratere) avhenger ikke av fasen. Den tegnes én gang per størrelse og gjenbrukes, så månen
            // ikke tegner 46 kratere og et blur-filter to ganger hver gang fasen endres (når du drar i tidslinja).
            let bilde: Image? = TVMaane.flateBilde(diameter: d, skala: Double(skala))
            Canvas { ctx, size in
                tegn(&ctx, size: size, bilde: bilde)
            }
        }
        .accessibilityHidden(true)
    }

    private func tegn(_ ctx: inout GraphicsContext, size: CGSize, bilde: Image?) {
        let r: Double = Double(Swift.min(size.width, size.height)) / 2
        let c: CGPoint = CGPoint(x: size.width / 2, y: size.height / 2)
        let disk: Path = Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
        let flateRekt: CGRect = CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)
        var ferdig: GraphicsContext.ResolvedImage? = nil
        if let bilde { ferdig = ctx.resolve(bilde) }
        // Den mørke siden (jordskinn).
        var morkt = ctx
        morkt.clip(to: disk)
        morkt.opacity = 0.22
        if let ferdig { morkt.draw(ferdig, in: flateRekt) } else { TVMaane.flate(&morkt, c: c, r: r) }
        morkt.opacity = 1
        morkt.fill(disk, with: .color(Color.black.opacity(dempet ? 0.25 : 0.55)))
        // Den lyse delen.
        let lys: Path = TVMaane.lysDel(fase: fase, c: c, r: r)
        var lyst = ctx
        lyst.clip(to: lys)
        if let ferdig { lyst.draw(ferdig, in: flateRekt) } else { TVMaane.flate(&lyst, c: c, r: r) }
        // Myk overgang ved terminatoren.
        var kant = ctx
        kant.clip(to: disk)
        kant.addFilter(.blur(radius: r * 0.06))
        kant.stroke(lys, with: .color(Color.black.opacity(0.35)), lineWidth: r * 0.08)
    }

    /// Flatene som er tegnet, per diameter og skala.
    @MainActor private static var flater: [String: Image] = [:]

    /// Flaten som bilde (tegnet én gang med ImageRenderer). Nil hvis den ikke kunne tegnes; da tegnes den direkte.
    @MainActor static func flateBilde(diameter d: Double, skala: Double) -> Image? {
        guard d >= 1 else { return nil }
        let nokkel: String = "\(Int(d.rounded()))-\(skala)"
        if let b = flater[nokkel] { return b }
        let side: Double = d.rounded()
        let innhold = Canvas { ctx, size in
            let r: Double = Double(Swift.min(size.width, size.height)) / 2
            TVMaane.flate(&ctx, c: CGPoint(x: size.width / 2, y: size.height / 2), r: r)
        }
        .frame(width: CGFloat(side), height: CGFloat(side))
        let lager = ImageRenderer(content: innhold)
        lager.scale = CGFloat(skala)
        guard let cg = lager.cgImage else { return nil }
        let b: Image = Image(decorative: cg, scale: CGFloat(skala))
        flater[nokkel] = b
        return b
    }

    /// Flaten: lys grå med radial skygge, «hav» og kratere.
    static func flate(_ ctx: inout GraphicsContext, c: CGPoint, r: Double) {
        let rekt: CGRect = CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)
        let grunn: Gradient = Gradient(colors: [Color(white: 0.86), Color(white: 0.7), Color(white: 0.5)])
        ctx.fill(Path(ellipseIn: rekt), with: .radialGradient(grunn, center: CGPoint(x: c.x - r * 0.25, y: c.y - r * 0.3),
                                                                startRadius: 0, endRadius: r * 1.25))
        // Mørke hav (store, myke flekker).
        let hav: [(Double, Double, Double)] = [(-0.25, -0.3, 0.32), (0.1, -0.2, 0.26), (0.25, 0.1, 0.22), (-0.35, 0.15, 0.2), (0.0, 0.32, 0.16), (0.4, -0.35, 0.12)]
        var havLag = ctx
        havLag.addFilter(.blur(radius: r * 0.05))
        for h in hav {
            let rr: Double = r * h.2
            let p: Path = Path(ellipseIn: CGRect(x: c.x + r * h.0 - rr, y: c.y + r * h.1 - rr * 0.85, width: rr * 2, height: rr * 1.7))
            havLag.fill(p, with: .color(Color(white: 0.38).opacity(0.55)))
        }
        // Kratere: mørk bunn og lys kant nede til høyre.
        var fro: TVFro = TVFro(7)
        for _ in 0..<46 {
            let vinkel: Double = fro.mellom(0, 2 * Double.pi)
            let avst: Double = sqrt(fro.neste()) * 0.92
            let x: Double = Double(c.x) + cos(vinkel) * avst * r
            let y: Double = Double(c.y) + sin(vinkel) * avst * r
            let kr: Double = r * fro.mellom(0.015, 0.075) * (1 - avst * 0.4)
            let krater: Path = Path(ellipseIn: CGRect(x: x - kr, y: y - kr, width: kr * 2, height: kr * 2))
            ctx.fill(krater, with: .color(Color(white: 0.35).opacity(0.45)))
            let kantRekt: CGRect = CGRect(x: x - kr * 0.85, y: y - kr * 0.75, width: kr * 1.9, height: kr * 1.9)
            ctx.stroke(Path(ellipseIn: kantRekt), with: .color(Color.white.opacity(0.28)), lineWidth: Swift.max(0.5, kr * 0.22))
        }
        // Mørkere mot kanten (kulen).
        let kul: Gradient = Gradient(stops: [Gradient.Stop(color: .clear, location: 0.6), Gradient.Stop(color: Color.black.opacity(0.35), location: 1)])
        ctx.fill(Path(ellipseIn: rekt), with: .radialGradient(kul, center: c, startRadius: 0, endRadius: r))
    }

    /// Den belyste delen: en halvsirkel på den lyse siden og en halv ellipse (terminatoren) tilbake.
    static func lysDel(fase: Double, c: CGPoint, r: Double) -> Path {
        let f: Double = ((fase.truncatingRemainder(dividingBy: 1)) + 1).truncatingRemainder(dividingBy: 1)
        let side: Double = f < 0.5 ? 1 : -1
        let e: Double = side * cos(2 * Double.pi * f)
        var p: Path = Path()
        let n: Int = 48
        // Halvsirkelen fra toppen til bunnen på den lyse siden.
        for i in 0...n {
            let t: Double = Double.pi * Double(i) / Double(n)
            let x: Double = Double(c.x) + side * r * sin(t)
            let y: Double = Double(c.y) - r * cos(t)
            if i == 0 { p.move(to: CGPoint(x: x, y: y)) } else { p.addLine(to: CGPoint(x: x, y: y)) }
        }
        // Terminatoren fra bunnen tilbake til toppen.
        for i in 0...n {
            let t: Double = Double.pi * Double(i) / Double(n)
            let x: Double = Double(c.x) + e * r * sin(t)
            let y: Double = Double(c.y) + r * cos(t)
            p.addLine(to: CGPoint(x: x, y: y))
        }
        p.closeSubpath()
        return p
    }
}

/// Lite månesymbol (fase) i overskrifter og kalenderen.
struct TVMaaneIkon: View {
    let fase: Double

    var body: some View {
        Canvas { ctx, size in
            let r: Double = Double(Swift.min(size.width, size.height)) / 2
            let c: CGPoint = CGPoint(x: size.width / 2, y: size.height / 2)
            ctx.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)), with: .color(Color.white.opacity(0.25)))
            ctx.fill(TVMaane.lysDel(fase: fase, c: c, r: r), with: .color(Color.white))
        }
        .accessibilityHidden(true)
    }
}

/// Skravur (skrå streker) for timene som har vært, i grafen for sjansen for nedbør.
struct TVSkravur: View {
    var body: some View {
        Canvas { ctx, size in
            var p: Path = Path()
            let avstand: Double = 9
            var x: Double = -Double(size.height)
            while x < Double(size.width) {
                p.move(to: CGPoint(x: x, y: Double(size.height)))
                p.addLine(to: CGPoint(x: x + Double(size.height), y: 0))
                x += avstand
            }
            ctx.stroke(p, with: .color(Color.white.opacity(0.09)), lineWidth: 3)
        }
        .background(Color.white.opacity(0.03))
        .accessibilityHidden(true)
    }
}

/// Myk kant uten blur-filter: en radial gradient som går fra fargen i midten til gjennomsiktig ytterst.
/// Mye billigere enn `addFilter(.blur)`, som må regnes ut på nytt for hver frame.
enum TVMyk {
    static func fyll(_ rekt: CGRect, _ farge: Color) -> GraphicsContext.Shading {
        .radialGradient(
            Gradient(stops: [
                .init(color: farge, location: 0),
                .init(color: farge.opacity(0.6), location: 0.45),
                .init(color: farge.opacity(0), location: 1),
            ]),
            center: CGPoint(x: rekt.midX, y: rekt.midY),
            startRadius: 0,
            endRadius: Swift.max(rekt.width, rekt.height) / 2
        )
    }
}

/// Himmelen bak alle sidene: den samme bakgrunnen som Vær-siden i Skjoldlab (PaperWeatherView i
/// Vaer/Lab/PaperWeather.swift): gradienten for været og tiden på døgnet (WxSky28), og over den animasjonen (WxFx28) med
/// sol, stjerner, skyer, regn, snø, tåke og lyn. Begge er kopiert fra Skjoldlab med kopier-vaer-fra-lab.mjs, så de holdes
/// like. Animasjonen går med 30 bilder i sekundet (20 i Strømsparing), i Metal, og står stille når siden ikke synes
/// (tordenAnimasjonPause), når appen ikke er aktiv og med «Reduser bevegelse».
/// Værvideoen fra Skjoldlab er ikke med (lisensiert til Skjoldlab); da tegner Skjoldlab den samme gradienten og animasjonen.
struct TVHimmel: View {
    let w: WeatherFull?

    var body: some View {
        let code: Int = w?.code ?? 2
        let natt: Bool = !(w?.isDay ?? WxFmt22.dayByClock())
        let cfg: WxFxCfg28 = WxFxCfg28.from(code: code, night: natt)
        ZStack {
            WxSky28(code: code, night: natt)
            WxFx28(cfg: cfg, sunrise: w?.oppgang, sunset: w?.nedgang)
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Himmelen i et kort i stedslista: gradienten og noen få skyer som driver sakte (lett, uten partikler).
struct TVKortHimmel: View {
    let w: WeatherFull?
    @Environment(\.accessibilityReduceMotion) private var rolig
    @Environment(\.scenePhase) private var fase
    /// Står stille mens lista rulles og mens siden for et sted ligger over lista (skyene driver bare noen punkter i
    /// sekundet, så det synes ikke).
    @Environment(\.tordenAnimasjonPause) private var pause
    @Environment(TVListeRulling.self) private var rulling: TVListeRulling?

    var body: some View {
        let code: Int = w?.code ?? 2
        let stille: Bool = rolig || pause || fase != .active || (rulling?.aktiv ?? false)
        let natt: Bool = !(w?.isDay ?? WxFmt22.dayByClock())
        let type: String = wxFxKind22(code, night: natt)
        ZStack {
            WxSky28(code: code, night: natt)
            if type != "sun" && type != "stars" {
                TimelineView(.animation(minimumInterval: 1.0 / 15.0, paused: stille)) { tl in
                    Canvas { ctx, size in
                        let t: Double = rolig ? 0 : tl.date.timeIntervalSinceReferenceDate
                        var fro: TVFro = TVFro(UInt64(code + 3))
                        let farge: Color = natt ? Color(white: 0.5) : Color(white: 0.95)
                        let antall: Int = type == "part" || type == "partn" ? 3 : 6
                        for _ in 0..<antall {
                            let bredde: Double = Double(size.width) * fro.mellom(0.35, 0.7)
                            let hoyde: Double = Double(size.height) * fro.mellom(0.25, 0.5)
                            let spenn: Double = Double(size.width) + bredde
                            let x: Double = (fro.neste() * spenn + t * fro.mellom(3, 8)).truncatingRemainder(dividingBy: spenn) - bredde
                            let y: Double = Double(size.height) * fro.mellom(-0.1, 0.7)
                            let rekt: CGRect = CGRect(x: x, y: y, width: bredde, height: hoyde)
                            ctx.fill(Path(ellipseIn: rekt), with: TVMyk.fyll(rekt, farge.opacity(type == "fog" ? 0.3 : 0.18)))
                        }
                    }
                }
            }
            if type == "stars" {
                Canvas { ctx, size in
                    var fro: TVFro = TVFro(99)
                    for _ in 0..<30 {
                        let x: Double = fro.neste() * Double(size.width)
                        let y: Double = fro.neste() * Double(size.height)
                        let r: Double = fro.mellom(0.4, 1.2)
                        ctx.fill(Path(ellipseIn: CGRect(x: x, y: y, width: r * 2, height: r * 2)), with: .color(Color.white.opacity(fro.mellom(0.3, 0.8))))
                    }
                }
            }
        }
        .allowsHitTesting(false)
    }
}
