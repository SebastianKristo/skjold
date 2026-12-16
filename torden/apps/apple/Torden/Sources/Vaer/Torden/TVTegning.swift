import SwiftUI
import UIKit

/* ---------------- Skjold Torden: tegnet i kode (månen, himmelen bak kortene, skravur) ----------------
   Månen er et NASA-fotografi av fullmånen (public domain) med fasen og skyggen ved terminatoren tegnet over i Canvas.
   Himmelen bak sidene er Tordens egen (TVSky.swift, samme som web-appen). */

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
        morkt.fill(disk, with: .color(Color(red: 0, green: 0.02, blue: 0.06).opacity(dempet ? 0.5 : 0.6)))
        // Den lyse delen.
        let lys: Path = TVMaane.lysDel(fase: fase, c: c, r: r)
        var lyst = ctx
        lyst.clip(to: lys)
        if let ferdig { lyst.draw(ferdig, in: flateRekt) } else { TVMaane.flate(&lyst, c: c, r: r) }
        // Sola står lavere nær terminatoren, så den lyse siden blir mørkere innover (ikke ved fullmåne).
        let f: Double = ((fase.truncatingRemainder(dividingBy: 1)) + 1).truncatingRemainder(dividingBy: 1)
        let belyst: Double = (1 - cos(2 * Double.pi * f)) / 2
        let lysSide: Double = f < 0.5 ? 1 : -1
        // Fra den lyse kanten til terminatoren (midt på skiva ligger den r·(1 − 2·belyst) fra midten).
        let terminatorX: Double = Double(c.x) + lysSide * r * (1 - 2 * belyst)
        lyst.fill(disk, with: .linearGradient(Gradient(stops: [
                                                  Gradient.Stop(color: Color.black.opacity(0), location: 0),
                                                  Gradient.Stop(color: Color.black.opacity(0.08 + 0.2 * (1 - belyst)), location: 0.6),
                                                  Gradient.Stop(color: Color.black.opacity(0.14 + 0.5 * (1 - belyst)), location: 1)]),
                                              startPoint: CGPoint(x: Double(c.x) + lysSide * r, y: Double(c.y)),
                                              endPoint: CGPoint(x: terminatorX, y: Double(c.y))))
        // Myk overgang ved terminatoren.
        var kant = ctx
        kant.clip(to: disk)
        kant.addFilter(.blur(radius: r * 0.06))
        kant.stroke(lys, with: .color(Color.black.opacity(0.35)), lineWidth: r * 0.08)
    }

    /// Flatene som er tegnet, per diameter og skala.
    @MainActor private static var flater: [String: Image] = [:]

    /// Flaten som bilde (tegnet én gang med ImageRenderer). Nil hvis den ikke kunne tegnes; da tegnes den direkte.
    /// Flaten er et fotografi av fullmånen fra NASA (Scientific Visualization Studio, «Moon Phase and Libration»,
    /// laget av data fra Lunar Reconnaissance Orbiter; public domain). Fasen tegnes over i koden. Mangler bildet,
    /// brukes den tegnede flaten under.
    @MainActor static func flateBilde(diameter d: Double, skala: Double) -> Image? {
        guard d >= 1 else { return nil }
        let nokkel: String = "\(Int(d.rounded()))-\(skala)"
        if let b = flater[nokkel] { return b }
        let side: Double = d.rounded()
        let foto: UIImage? = UIImage(named: "NasaMaane")
        let innhold = Canvas { ctx, size in
            let r: Double = Double(Swift.min(size.width, size.height)) / 2
            let c = CGPoint(x: size.width / 2, y: size.height / 2)
            if let foto {
                // Skiva fyller 99 % av bildet, så bildet tegnes litt større enn sirkelen og klippes.
                let rr: Double = r / 0.991
                ctx.clip(to: Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)))
                ctx.draw(Image(uiImage: foto), in: CGRect(x: c.x - rr, y: c.y - rr, width: 2 * rr, height: 2 * rr))
            } else {
                TVMaane.flate(&ctx, c: c, r: r)
            }
        }
        .frame(width: CGFloat(side), height: CGFloat(side))
        let lager = ImageRenderer(content: innhold)
        lager.scale = CGFloat(skala)
        guard let cg = lager.cgImage else { return nil }
        let b: Image = Image(decorative: cg, scale: CGFloat(skala))
        flater[nokkel] = b
        return b
    }

    /// Flaten: høyland, hav der de ligger på den ekte månen (sett fra Norge, nord opp), fint korn, myke kratere og to
    /// lyse strålekratere. Tegnet med tilfeldige, men faste tall, så den er lik hver gang.
    static func flate(_ ctx: inout GraphicsContext, c: CGPoint, r: Double) {
        let rekt: CGRect = CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r)
        let disk: Path = Path(ellipseIn: rekt)
        ctx.clip(to: disk)
        // Høylandet: lys, litt varm grå.
        ctx.fill(disk, with: .radialGradient(Gradient(colors: [Color(red: 0.86, green: 0.85, blue: 0.82), Color(red: 0.74, green: 0.73, blue: 0.71)]),
                                             center: CGPoint(x: c.x - r * 0.1, y: c.y - r * 0.1), startRadius: 0, endRadius: r * 1.1))
        var fro: TVFro = TVFro(11)
        // Havene (sentrum x, y, størrelse, mørkhet). Hvert hav er mange myke flekker, så kanten blir ujevn.
        let hav: [(Double, Double, Double, Double)] = [
            (-0.28, -0.36, 0.26, 0.5),   // Regnhavet
            (0.16, -0.36, 0.17, 0.5),    // Klarhetens hav
            (0.32, -0.06, 0.2, 0.46),    // Stillhetens hav
            (0.66, -0.24, 0.11, 0.52),   // Farenes hav
            (0.5, 0.18, 0.13, 0.4),      // Fruktbarhetens hav
            (0.3, 0.32, 0.1, 0.4),       // Nektarhavet
            (-0.56, -0.02, 0.24, 0.42),  // Stormenes hav
            (-0.42, 0.3, 0.17, 0.4),
            (-0.18, 0.4, 0.14, 0.36),    // Skyhavet
            (-0.05, -0.68, 0.1, 0.3),    // Kuldens hav (et bånd i nord)
            (0.2, -0.66, 0.09, 0.3),
            (-0.3, -0.68, 0.08, 0.28),
            (0.02, -0.08, 0.08, 0.34),
        ]
        var havLag = ctx
        havLag.addFilter(.blur(radius: r * 0.035))
        for h in hav {
            for _ in 0..<9 {
                let rr: Double = r * h.2 * fro.mellom(0.45, 0.8)
                let x: Double = Double(c.x) + r * (h.0 + fro.mellom(-h.2, h.2) * 0.75)
                let y: Double = Double(c.y) + r * (h.1 + fro.mellom(-h.2, h.2) * 0.65)
                let p: Path = Path(ellipseIn: CGRect(x: x - rr, y: y - rr * 0.8, width: rr * 2, height: rr * 1.6))
                havLag.fill(p, with: .color(Color(red: 0.34, green: 0.34, blue: 0.35).opacity(h.3 * fro.mellom(0.55, 0.85))))
            }
        }
        // Fint korn: mange små, svake prikker (ses som struktur, ikke som prikker).
        for _ in 0..<1400 {
            let x: Double = Double(c.x) + fro.mellom(-1, 1) * r
            let y: Double = Double(c.y) + fro.mellom(-1, 1) * r
            let pr: Double = r * fro.mellom(0.002, 0.006)
            let lys: Bool = fro.neste() < 0.5
            ctx.fill(Path(ellipseIn: CGRect(x: x - pr, y: y - pr, width: pr * 2, height: pr * 2)),
                     with: .color(lys ? Color.white.opacity(0.05) : Color.black.opacity(0.045)))
        }
        // Kratere: flatere bunn, lys kant oppe til venstre og skygge nede til høyre. Flest i høylandet i sør.
        for _ in 0..<34 {
            let x0: Double = fro.mellom(-0.95, 0.95)
            let y0: Double = fro.neste() < 0.6 ? fro.mellom(0.1, 0.95) : fro.mellom(-0.95, 0.95)
            let avst: Double = sqrt(x0 * x0 + y0 * y0)
            guard avst < 0.94 else { continue }
            let kr: Double = r * fro.mellom(0.014, 0.06) * (1 - avst * 0.35)
            let x: Double = Double(c.x) + x0 * r
            let y: Double = Double(c.y) + y0 * r
            // Kratere nær kanten ses på skrå (flate ellipser).
            let flat: Double = Swift.max(0.35, sqrt(Swift.max(0, 1 - avst * avst)))
            let vinkel: Angle = .radians(atan2(y0, x0))
            var k = ctx
            k.translateBy(x: x, y: y)
            k.rotate(by: vinkel)
            let bunn: Path = Path(ellipseIn: CGRect(x: -kr * flat, y: -kr, width: kr * 2 * flat, height: kr * 2))
            k.fill(bunn, with: .color(Color.black.opacity(0.07)))
            // Skyggen inne i krateret og den lyse kanten (lyset kommer fra samme kant hele tiden).
            var skygge = k
            skygge.clip(to: bunn)
            skygge.fill(Path(ellipseIn: CGRect(x: -kr * flat * 1.25, y: -kr * 1.3, width: kr * 2 * flat, height: kr * 2)),
                        with: .color(Color.black.opacity(0.16)))
            k.stroke(bunn, with: .linearGradient(Gradient(colors: [Color.white.opacity(0), Color.white.opacity(0.22)]),
                                                 startPoint: CGPoint(x: -kr, y: -kr), endPoint: CGPoint(x: kr, y: kr)),
                     lineWidth: Swift.max(0.5, kr * 0.18))
        }
        // To unge, lyse kratere med stråler (som Tycho i sør og Kopernikus i vest).
        for (kx, ky, lengde) in [(-0.1, 0.66, 0.75), (-0.3, -0.06, 0.35)] {
            let x: Double = Double(c.x) + kx * r
            let y: Double = Double(c.y) + ky * r
            var straaler = ctx
            straaler.addFilter(.blur(radius: r * 0.006))
            for _ in 0..<18 {
                let v: Double = fro.mellom(0, 2 * Double.pi)
                let l: Double = r * lengde * fro.mellom(0.4, 1)
                var p: Path = Path()
                p.move(to: CGPoint(x: x, y: y))
                p.addLine(to: CGPoint(x: x + cos(v) * l, y: y + sin(v) * l))
                // Stråla blir svakere utover.
                straaler.stroke(p, with: .linearGradient(Gradient(colors: [Color.white.opacity(0.3), Color.white.opacity(0)]),
                                                         startPoint: CGPoint(x: x, y: y), endPoint: CGPoint(x: x + cos(v) * l, y: y + sin(v) * l)),
                                lineWidth: r * fro.mellom(0.006, 0.016))
            }
            let kr: Double = r * 0.03
            ctx.fill(Path(ellipseIn: CGRect(x: x - kr * 2, y: y - kr * 2, width: kr * 4, height: kr * 4)),
                     with: .radialGradient(Gradient(colors: [Color.white.opacity(0.75), Color.white.opacity(0.25), Color.white.opacity(0)]),
                                           center: CGPoint(x: x, y: y), startRadius: 0, endRadius: kr * 2))
        }
        // Litt mørkere helt ute ved kanten.
        let kul: Gradient = Gradient(stops: [Gradient.Stop(color: .clear, location: 0.72), Gradient.Stop(color: Color.black.opacity(0.22), location: 1)])
        ctx.fill(disk, with: .radialGradient(kul, center: c, startRadius: 0, endRadius: r))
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

/// Himmelen bak alle sidene: Tordens egen himmel (TVSky.swift), tegnet i kode. Gradienten for været og tiden på døgnet,
/// myke skylag som driver med vinden, og sol, måne, stjerner, regn, snø, tåke og lyn over. Animasjonen går med 30 bilder
/// i sekundet (20 i Strømsparing) og står stille når siden ikke synes (tordenAnimasjonPause), når appen ikke er aktiv og
/// med «Reduser bevegelse».
struct TVHimmel: View {
    let w: WeatherFull?
    /// Om en side rulles (opp/ned eller til neste sted). Bare himmelen leser den, så ingenting annet tegnes på nytt.
    var rulling: TVListeRulling? = nil

    var body: some View {
        let valg: TVSkyValg = TVSkyValg.fra(w, husk: true)
        TVSkyVisning(valg: valg, sakte: rulling?.aktiv ?? false)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// Himmelen i et kort i stedslista: samme himmel som på værsiden med regn, snø og tåke (uten sol, måne og lyn), 15–20 bilder i sekundet.
struct TVKortHimmel: View {
    let w: WeatherFull?
    /// Står stille mens lista rulles og mens siden for et sted ligger over lista (skyene driver bare noen punkter i
    /// sekundet, så det synes ikke).
    @Environment(TVListeRulling.self) private var rulling: TVListeRulling?

    var body: some View {
        let valg: TVSkyValg = TVSkyValg.fra(w)
        TVSkyVisning(valg: valg, kort: true, stilleEkstra: rulling?.aktiv ?? false)
            .allowsHitTesting(false)
    }
}
