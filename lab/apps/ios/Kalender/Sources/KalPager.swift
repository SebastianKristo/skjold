import CoreGraphics
import Foundation

/* ---------------- Sveip mellom perioder: retningslås og blading som følger fingeren ---------------- */
// Årsak: sveipet for neste/forrige periode var en DragGesture ved siden av (simultaneousGesture) rullingen i Uke, Dag,
// 3 dager og År. Begge reagerte på samme finger, så et sveip til siden rullet også opp/ned, og bladingen kom først når
// fingeren slapp. Nå bestemmes aksen ut fra de første ~12 pt: vannrett (|dx| > |dy| · 1,2) låser rullingen
// (scrollDisabled) resten av gesten og lar innholdet følge fingeren; loddrett lar rullingen være i fred og blar ikke.
// Når fingeren slipper teller farten (predictedEndTranslation), så et raskt, kort sveip også blar. Én blading per gest.
// Sidebla: forrige og neste periode er tegnet rett ved siden av og følger fingeren sammen med den som vises, så skjermen aldri
// er tom mellom sveipene. Når fingeren slipper, glir raden med en fjær til nabosiden, og perioden byttes i samme bilde som
// raden legges tilbake (KalRoot.turn). Ren logikk her (Foundation), så den testes i HomelabTests (KalPagerTests.swift).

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
    /// true mens forrige og neste periode er tegnet ved siden av (fra aksen låses vannrett til fjæren er ferdig).
    var neighbors: Bool = false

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

    /// Et kort kast kan åpne menyen. Drar man tilbake mot kanten, avbrytes åpningen.
    static func opensDrawer(dx: CGFloat, predicted: CGFloat) -> Bool {
        dx >= 24 && predicted >= 50 && predicted >= dx - 24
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

/// Én side i sideblaen: -1 forrige, 0 den som vises, 1 neste. id er ankeret, så siden beholder identiteten
/// (og rulleposisjonen) når den glir inn og blir den som vises.
struct KalPagerSide: Identifiable, Equatable {
    let dir: Int
    let anchor: String
    var id: String { anchor }
}

/// Sidebla: hvilke perioder som ligger ved siden av, og hvor hver side står.
enum KalPager {
    /// Perioden dir steg fra anchor i visningen (1 = neste, -1 = forrige). Brukes av ‹ ›, sveipet og nabosidene
    /// (KalStore.step), så siden som glir inn er nøyaktig den perioden som vises etterpå.
    static func anchor(view: String, anchor: String, dir: Int) -> String {
        let A: Date = KalD.date(anchor)
        let n: Date
        switch view {
        case "mnd": n = KalD.addMonths(KalD.firstOfMonth(A), dir)
        case "ar": n = KalD.addMonths(KalD.firstOfMonth(A), dir * 12)
        case "uke": n = KalD.add(A, dir * 7)
        case "3d": n = KalD.add(A, dir * 3)
        default: n = KalD.add(A, dir)
        }
        return KalD.key(n)
    }

    /// Ankeret (og nøkkelen) til siden dir: den som vises (0) er selve ankeret, naboene perioden ved siden av.
    /// Nøkkelen til neste side er lik nøkkelen den får når den vises, så den beholder rulleposisjonen (ingen blink).
    static func pageAnchor(view: String, anchor: String, dir: Int) -> String {
        dir == 0 ? anchor : self.anchor(view: view, anchor: anchor, dir: dir)
    }

    /// Sidene som tegnes: bare den som vises, eller forrige, nå og neste mens det blas. Liste blar ikke.
    static func pages(view: String, neighbors: Bool) -> [Int] {
        neighbors && view != "liste" ? [-1, 0, 1] : [0]
    }

    /// Sidene med anker (nøkkel), i rekkefølgen forrige, nå, neste.
    static func sides(view: String, anchor: String, neighbors: Bool) -> [KalPagerSide] {
        pages(view: view, neighbors: neighbors).map { (d: Int) -> KalPagerSide in
            KalPagerSide(dir: d, anchor: pageAnchor(view: view, anchor: anchor, dir: d))
        }
    }

    /// Hvor siden dir står når innholdet er dratt x: naboene rett utenfor kanten, alle følger fingeren.
    static func offset(dir: Int, x: CGFloat, width: CGFloat) -> CGFloat {
        CGFloat(dir) * width + x
    }

    /// Målet for fjæren når fingeren slipper: neste glir inn fra høyre (innholdet til −bredde), forrige fra venstre.
    static func target(dir: Int, width: CGFloat) -> CGFloat {
        dir == 0 ? 0 : -CGFloat(dir) * width
    }
}

/// Rulleposisjonen i tidslinjen (Uke, 3 dager, Dag), delt mellom sidene så klokkeslettet er det samme i forrige, nå og
/// neste periode. Bare siden som vises skriver; en naboside starter der (KalGridBody). Ikke observert (ingen ny tegning).
enum KalTimelineScroll {
    /// Hvor langt tidslinjen er rullet (pt fra toppen).
    nonisolated(unsafe) static var y: CGFloat = 0
    /// Høyden på den synlige delen av tidslinjen.
    nonisolated(unsafe) static var viewport: CGFloat = 0

    /// Startpunktet for en naboside (defaultScrollAnchor): andelen av det som kan rulles, 0 = øverst, 1 = nederst.
    static func anchorY(y: CGFloat, content: CGFloat, viewport: CGFloat) -> CGFloat {
        let room: CGFloat = content - viewport
        if room <= 0 { return 0 }
        return Swift.min(1, Swift.max(0, y / room))
    }
}
