import SwiftUI
import UIKit

nonisolated extension Color {
    init(lys: UInt32, mork: UInt32, lysAlfa: Double = 1, morkAlfa: Double = 1) {
        self.init(uiColor: UIColor { trekk in
            let m = trekk.userInterfaceStyle == .dark, h = m ? mork : lys
            return UIColor(
                red: CGFloat(h >> 16 & 0xFF) / 255, green: CGFloat(h >> 8 & 0xFF) / 255,
                blue: CGFloat(h & 0xFF) / 255, alpha: m ? morkAlfa : lysAlfa
            )
        })
    }
}

/// Fargene i DESIGN.md. Blått viser fremdrift og status, gult viser neste handling.
nonisolated enum Farge {
    static let bakgrunn = Color(lys: 0xF0F1F3, mork: 0x0B0B0D)
    static let kort = Color(lys: 0xFFFFFF, mork: 0x1A1B1F)
    static let felt = Color(lys: 0xDFE2E7, mork: 0x2A2C32)
    static let tekst = Color(lys: 0x101114, mork: 0xF5F5F7)
    static let dempet = Color(lys: 0x5E626A, mork: 0xA3A6AE)
    static let linje = Color(lys: 0x101114, mork: 0xFFFFFF, lysAlfa: 0.10, morkAlfa: 0.11)
    static let hode = Color(lys: 0x1D3DF2, mork: 0x1B34D6)
    /// Samme blå til navigasjonslinjen, som alltid tegnes i mørk modus for å få hvit tekst.
    static func linjehode(_ modus: ColorScheme) -> Color { modus == .dark ? Color(lys: 0x1B34D6, mork: 0x1B34D6) : Color(lys: 0x1D3DF2, mork: 0x1D3DF2) }
    static let paaHode = Color(lys: 0xDDE3FF, mork: 0xDDE3FF)
    static let tone = Color(lys: 0x1D3DF2, mork: 0x9DB0FF)
    static let hake = Color(lys: 0x1D3DF2, mork: 0x4A66FF)
    static let gul = Color(lys: 0xFFD84A, mork: 0xFFD84A)
    static let gulkant = Color(lys: 0xC99700, mork: 0xC99700)
    static let paaGul = Color(lys: 0x101114, mork: 0x101114)
    /// Det appen har forstått av teksten i en ny oppgave.
    static let merket = Color(lys: 0xC4CCFA, mork: 0x2C3E9E)
    static let paaMerket = Color(lys: 0x1631C9, mork: 0xE3E8FF)
    static let fare = Color(lys: 0xB3261E, mork: 0xFF9A92)
    static let fane = Color(lys: 0x1D3DF2, mork: 0xFFD84A)
}

nonisolated extension Font {
    enum Snitt: String, Sendable {
        case vanlig = "Regular", middels = "Medium", halvfet = "SemiBold", fet = "Bold", ekstrafet = "ExtraBold"
    }

    /// Hanken Grotesk som følger tekststørrelsen på telefonen.
    static func snart(_ stoerrelse: CGFloat, _ snitt: Snitt = .vanlig, _ stil: TextStyle = .body) -> Font {
        .custom("HankenGrotesk-\(snitt.rawValue)", size: stoerrelse, relativeTo: stil)
    }

    static var rad: Font { snart(17, .halvfet) }
    static var under: Font { snart(14, .vanlig, .subheadline) }
}
