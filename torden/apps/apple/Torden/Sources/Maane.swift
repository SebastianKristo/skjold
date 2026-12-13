import SwiftUI

/* ---------------- Skjold Torden: månefasen ---------------- */
// Regnes ut i appen fra en kjent nymåne (6. januar 2000, 18:14 UTC) og den midlere synodiske måneden. Nøyaktig nok til
// fasen, hvor mye som er belyst og dagene til neste fullmåne og nymåne.

struct Maanefase {
    static let syklus = 29.530588853
    static let kjentNy = Date(timeIntervalSince1970: 947_182_440)

    let alder: Double

    init(_ dato: Date = Date()) {
        let d = dato.timeIntervalSince(Maanefase.kjentNy) / 86400
        let a = d.truncatingRemainder(dividingBy: Maanefase.syklus)
        alder = a < 0 ? a + Maanefase.syklus : a
    }

    /// 0 = ny, 0,5 = full.
    var andel: Double { alder / Maanefase.syklus }
    var belyst: Double { (1 - cos(2 * .pi * andel)) / 2 }
    var voksende: Bool { andel < 0.5 }

    var navn: String {
        switch andel {
        case ..<0.03, 0.97...: return "Nymåne"
        case ..<0.22: return "Voksende sigd"
        case ..<0.28: return "Første kvarter"
        case ..<0.47: return "Voksende måne"
        case ..<0.53: return "Fullmåne"
        case ..<0.72: return "Minkende måne"
        case ..<0.78: return "Siste kvarter"
        default: return "Minkende sigd"
        }
    }

    var dagerTilFull: Int {
        let d = (Maanefase.syklus / 2 - alder)
        return Int((d < 0 ? d + Maanefase.syklus : d).rounded())
    }

    var dagerTilNy: Int { Int((Maanefase.syklus - alder).rounded()) }
}

/// Månen tegnet med den belyste delen (lys på høyre side når den vokser, sett fra nord).
struct MaaneTegning: View {
    let fase: Maanefase
    var storrelse: CGFloat = 110

    var body: some View {
        Canvas { c, str in
            let r = str.width / 2
            let sentrum = CGPoint(x: r, y: r)
            let hel = Path(ellipseIn: CGRect(origin: .zero, size: str))
            c.fill(hel, with: .color(Color(hex: 0x2A3157)))
            // Kratere i skyggen.
            for (x, y, s) in [(0.32, 0.38, 0.10), (0.42, 0.62, 0.14), (0.25, 0.55, 0.06)] {
                c.fill(Path(ellipseIn: CGRect(x: x * str.width, y: y * str.height, width: s * str.width, height: s * str.width)),
                       with: .color(Color(hex: 0x3A4270)))
            }
            // Den belyste delen: halvsirkel pluss eller minus en ellipse.
            let k = cos(2 * .pi * fase.andel)   // 1 = ny, -1 = full
            var lys = Path()
            let hoyre = fase.voksende
            lys.addArc(center: sentrum, radius: r, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: !hoyre)
            let ex = r * abs(k)
            let ellipse = Path(ellipseIn: CGRect(x: r - ex, y: 0, width: 2 * ex, height: str.height))
            var halv = Path()
            halv.addPath(lys)
            halv.closeSubpath()
            let form: Path = k > 0 ? halv.subtracting(ellipse) : halv.union(ellipse)
            c.fill(form, with: .color(Color(hex: 0xE9ECF7)))
        }
        .frame(width: storrelse, height: storrelse)
        .accessibilityLabel("\(fase.navn), \(Int((fase.belyst * 100).rounded())) prosent belyst")
    }
}
