import SwiftUI
import UIKit

/* ---------------- Prompt 44: sveip mellom måneder åpner ikke uke, hold inne / trykk for ny hendelse ---------------- */
// Fasit: Kalender App.dc.html → te / swClk (klikk innen 450 ms etter et sveip stoppes), newOn(k) (hold 480 ms) og tap i
// tidsrutenettet (floor(min/30)*30). Spesifikasjon: claude-code-kalender-sveip-maned.md og claude-code-kalender-hold-dag-ny.md.
// Årsak (iPhone/iPad): dagcellen var en Button. Et kort, horisontalt sveip som slapp innenfor knappens sporingsflate
// ga både månedsbytte (sveipet) og trykk på dagen (Button) – uke-visningen åpnet seg. Nå: sveipet merkes så snart fingeren
// har flyttet seg mer enn 12 pt, og trykk/hold innen 450 ms etter et sveip ignoreres.

@MainActor
enum KalSwipe44 {
    /// Sist fingeren flyttet seg mer enn 12 pt (sveip), eller et langt trykk ble utløst.
    static var at: Date = .distantPast

    static func mark() { at = Date() }

    /// true rett etter et sveip (450 ms): trykket skal ikke åpne noe.
    static var recent: Bool { Date().timeIntervalSince(at) < 0.45 }

    /// Lett vibrasjon for hold inne.
    static func hold() {
        let g: UIImpactFeedbackGenerator = UIImpactFeedbackGenerator(style: .medium)
        g.impactOccurred()
    }
}

/// Trykk på tom plass i tidsrutenettet: ny hendelse på klokkeslettet, avrundet ned til halvtime (21:10 → 21:00–22:00).
/// (Hold inne i rutenettet er ikke med: et langt trykk og et trykk på samme flate ga to ark etter hverandre.)
struct KalSlotTap44: ViewModifier {
    let day: String
    let hourH: CGFloat

    func body(content: Content) -> some View {
        content
            .contentShape(Rectangle())
            .onTapGesture(coordinateSpace: .local) { (p: CGPoint) in tap(p.y) }
    }

    private func minutes(_ y: CGFloat, step: Int) -> Int {
        let raw: Int = Int((y / hourH) * 60)
        let m: Int = (raw / step) * step
        return Swift.max(0, Swift.min(23 * 60 + 30, m))
    }

    @MainActor private func tap(_ y: CGFloat) {
        if KalSwipe44.recent { return }
        KalStore.shared.newOn44(day: day, at: minutes(y, step: 30))
    }
}

/* ---------------- Sveip mellom perioder: retningslås og blading som følger fingeren ---------------- */
// Årsak: sveipet for neste/forrige periode var en DragGesture ved siden av (simultaneousGesture) rullingen i Uke, Dag,
// 3 dager og År. Begge reagerte på samme finger, så et sveip til siden rullet også opp/ned, og bladingen kom først når
// fingeren slapp. Nå bestemmes aksen ut fra de første ~12 pt: vannrett (|dx| > |dy| · 1,2) låser rullingen
// (scrollDisabled) resten av gesten og lar innholdet følge fingeren; loddrett lar rullingen være i fred og blar ikke.
// Når fingeren slipper teller farten (predictedEndTranslation), så et raskt, kort sveip også blar. Én blading per gest.

/// Aksen gesten er låst til.
enum KalPageAxis: Equatable {
    /// Ikke bestemt ennå (gesten har ikke startet eller fingeren har flyttet seg for lite).
    case undecided
    /// Blar mellom perioder; rullingen står stille.
    case horizontal
    /// Rulling; bladingen reagerer ikke.
    case vertical
    /// Sveip inn fra venstre kant: åpner menyen.
    case edge
    /// Ingen blading (Liste, eller en blading er i gang).
    case ignored
}

/// Tilstanden til bladingen (én per visning).
struct KalPage: Equatable {
    var axis: KalPageAxis = .undecided
    /// Vannrett forskyvning der aksen ble låst (trekkes fra, så innholdet ikke hopper).
    var lockDx: CGFloat = 0
    /// Forskyvningen av innholdet akkurat nå.
    var x: CGFloat = 0
    /// Bredden på visningen (blad helt ut av skjermen).
    var width: CGFloat = 390
    /// true mens en blading animeres (ingen dobbel blading).
    var busy: Bool = false

    /// Hvor langt fingeren må flytte seg før aksen bestemmes (samme som DragGesture(minimumDistance:)).
    static let lockDistance: CGFloat = 12
    /// Vannrett vinner bare når den er klart større enn den loddrette bevegelsen.
    static let ratio: CGFloat = 1.2
    /// Sveip som starter innenfor så mange pt fra venstre kant åpner menyen.
    static let edgeWidth: CGFloat = 28

    /// Bestemmer aksen ut fra den første bevegelsen.
    static func lock(dx: CGFloat, dy: CGFloat, startX: CGFloat, edgeMenu: Bool, canPage: Bool) -> KalPageAxis {
        let horizontal: Bool = abs(dx) > abs(dy) * ratio
        if horizontal && edgeMenu && startX < edgeWidth && dx > 0 { return .edge }
        if !horizontal { return .vertical }
        return canPage ? .horizontal : .ignored
    }

    /// Retningen å bla når fingeren slipper: 1 = neste, -1 = forrige, 0 = tilbake på plass.
    /// Raskt sveip: farten bærer fram over 35 % av bredden. Sakte drag: over halve bredden.
    /// Kastes fingeren tilbake mot start, blas det ikke.
    static func decide(dx: CGFloat, predicted: CGFloat, width: CGFloat) -> Int {
        if dx == 0 { return 0 }
        if (predicted < 0) != (dx < 0) { return 0 }
        if abs(predicted) > width * 0.35 || abs(dx) > width * 0.5 { return dx < 0 ? 1 : -1 }
        return 0
    }
}
