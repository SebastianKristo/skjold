// Kopiert fra Skjoldlab: lab/apps/ios/FinansHub/Sources/PlatformHost.swift (utdrag, linje 23–36), commit 446f5b3e.
// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.
import SwiftUI
import UIKit

/* ---------- Dynamisk tekst ---------- */

extension Font {
    /// Som .system(size:weight:design:), men skalert med Dynamisk tekst. Store tall (≥ 28 pt) skaleres høyst 1,35×,
    /// så store sifre i kort ikke sprenger oppsettet; vanlig tekst opptil 2×.
    static func dyn51(size: CGFloat, weight: Font.Weight = .regular, design: Font.Design = .default) -> Font {
        // Brødtekst er 17 pt på standard tekststørrelse → faktor 1 (ingen endring for dem som ikke har endret tekststørrelse).
        // UIFont (ikke UIFontMetrics) – trådsikker, så hjelperen kan brukes utenfor hovedaktøren.
        let factor: CGFloat = UIFont.preferredFont(forTextStyle: .body).pointSize / 17
        let scaled: CGFloat = size * Swift.max(0.85, factor)
        let cap: CGFloat = size >= 28 ? size * 1.35 : size * 2
        return .system(size: Swift.min(scaled, cap), weight: weight, design: design)
    }
}
