import SwiftUI
#if os(iOS)
import UIKit
#endif

// «Hva er nytt i Skjold Media»: nyhetene som vises i et ark etter en oppdatering (media/docs/nyheter.md).
// Arket ligger i Screens/NyheterArk.swift.
//
// Slik legger du til en nyhet:
// 1. Legg den øverst i `Nyheter.alle`. `id` må være unik og aldri endres (den lagres som sett på enheten).
// 2. Bruk samme id på web (web/src/nyheter/nyheter.ts) og Android (apps/android/app/src/main/java/no/skjold/app/ui/Nyheter.kt)
//    hvis nyheten gjelder der også.
// 3. `tegning` er navnet på en tegning i `NyhetTegning` (NyheterArk.swift). Lag en ny der, eller bruk en som finnes.
// 4. `plattformer`: hvor nyheten vises (iphone, ipad, mac, appletv). Tom liste = overalt.
// Bare skriv om ting som finnes i appen. Korte setninger.

struct Nyhet: Identifiable, Equatable {
    let id: String
    let tittel: String
    let tekst: String
    let tegning: String
    let plattformer: [String]
}

enum Nyheter {
    static let alle: [Nyhet] = [
        Nyhet(id: "fanelinje-krymper",
              tittel: "Fanelinjen gir plass",
              tekst: "Når du ruller nedover, krymper fanelinjen til én glassknapp. Rull opp igjen, så er den tilbake.",
              tegning: "fanelinje",
              plattformer: ["iphone"]),
        Nyhet(id: "mac-tastatur",
              tittel: "Raskere med tastaturet",
              tekst: "I spilleren hopper ← 10 sekunder tilbake og → 30 sekunder frem. Hold inne ⇧ for et helt minutt. Trykk ⌘K for å søke.",
              tegning: "tastatur",
              plattformer: ["mac"]),
        Nyhet(id: "ipad-peker",
              tittel: "Pek med mus eller Apple Pencil",
              tekst: "Hold musepekeren eller Apple Pencil over et kort, så løfter det seg litt. Over tidslinjen i spilleren ser du et lite bilde fra filmen.",
              tegning: "peker",
              plattformer: ["ipad"]),
        Nyhet(id: "logg-inn-med-skjold",
              tittel: "Logg inn med Skjold",
              tekst: "Innloggingen har fått knappen «Logg inn med Skjold». Har serveren slått det på, bruker du Skjold-kontoen din i stedet for et eget passord.",
              tegning: "innlogging",
              plattformer: ["iphone", "ipad", "mac"]),
        Nyhet(id: "oppsettveiviser",
              tittel: "Oppsettveiviser for serveren",
              tekst: "Er du administrator, går veiviseren gjennom serveren steg for steg: avspilling, biblioteker, metadata og tilgang. Du kan kjøre den igjen fra innstillingene for serveren.",
              tegning: "veiviser",
              plattformer: ["iphone", "ipad", "mac"]),
        Nyhet(id: "mykere-bevegelser",
              tittel: "Mykere bevegelser",
              tekst: "Knapper og kort gir litt etter når du trykker. Ark og menyer glir mykt inn og ut. Har du slått på «Reduser bevegelse», blir det bare en rolig toning.",
              tegning: "bevegelse",
              plattformer: []),
    ]

    private static let nokkel = "nyheterSett"

    /// Plattformen appen kjører på, slik listen bruker den.
    @MainActor
    static var plattform: String {
        #if os(tvOS)
        return "appletv"
        #elseif os(macOS)
        return "mac"
        #else
        return UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "iphone"
        #endif
    }

    /// Alle nyhetene for denne plattformen, også de som er sett («Hva er nytt» i innstillingene).
    @MainActor
    static var forPlattformen: [Nyhet] {
        let p = plattform
        return alle.filter { $0.plattformer.isEmpty || $0.plattformer.contains(p) }
    }

    private static var sett: [String]? {
        UserDefaults.standard.stringArray(forKey: nokkel)
    }

    /// Kalles én gang ved oppstart (AppModel.init), før appen lagrer noe. `fantesFraFor` = appen var i bruk før
    /// (en lagret server). Ny installasjon: alt regnes som sett, så arket ikke vises.
    static func start(fantesFraFor: Bool) {
        guard sett == nil else { return }
        UserDefaults.standard.set(fantesFraFor ? [] : alle.map(\.id), forKey: nokkel)
    }

    /// Nyhetene brukeren ikke har sett ennå.
    @MainActor
    static var usette: [Nyhet] {
        guard let sett else { return [] }
        return forPlattformen.filter { !sett.contains($0.id) }
    }

    static func merkSett(_ ids: [String]) {
        var liste = sett ?? []
        for id in ids where !liste.contains(id) { liste.append(id) }
        UserDefaults.standard.set(liste, forKey: nokkel)
    }
}
