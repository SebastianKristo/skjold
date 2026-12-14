import Foundation
import Observation

/* ---------------- «Hva er nytt» ---------------- */
// Lista og «sett»-reglene for arket som forteller om nyheter én gang etter en oppdatering (docs/nyheter.md).
// Samme oppførsel som i Skjold Notat og de andre Skjold-appene:
// - Lista er shared/hva-er-nytt.json, den samme fila som web og Android bruker. Den er en ressurs i appen (project.yml).
//   Slik legger du til en nyhet: se øverst i den fila.
// - Ny installasjon (ikke innlogget første gang appen starter med denne koden): alt regnes som sett, så arket ikke vises.
//   Var appen innlogget fra før, er den oppdatert, og det som ikke er sett vises én gang.
// - «Sett» lagres per id på enheten (UserDefaults). Arket vises aldri under innlogging eller oppsett.
// Ren Foundation + Observation, så den også bygges i HomelabTests og widgetene (der finnes ingen liste, og ingenting vises).
// Arket selv er HvaErNyttArk.swift (Kalender/Sources, delt med Skjoldlab og Mac).

enum HvaErNytt {
    struct Nyhet: Identifiable, Equatable, Sendable {
        let id: String
        let versjon: String
        let tittel: String
        let tekst: String
        let illustrasjon: String
        let apper: [String]
        let plattformer: [String]
    }

    /// skjoldlab (Skjoldlab-appen med den innebygde Kalenderen), kalender (Skjold Kalender for iPhone, iPad og Mac) eller
    /// huske (Skjold Huske for iPhone, iPad og Mac, bygget med HUSKE i project.yml).
    static var app: String {
        #if KAL_EMBED
        return "skjoldlab"
        #elseif HUSKE
        return "huske"
        #else
        return "kalender"
        #endif
    }

    /// Produktnavnet øverst i arket.
    static var appNavn: String {
        switch app {
        case "skjoldlab": return "Skjoldlab"
        case "huske": return "Skjold Huske"
        default: return "Skjold Kalender"
        }
    }

    static var plattform: String {
        #if os(macOS)
        return "mac"
        #else
        return "ios"
        #endif
    }

    private static let nokkel: String = "hvaErNytt.sett"

    /// Nyhetene for denne appen og plattformen, i rekkefølgen i fila (nyeste først).
    static func liste(bundle: Bundle = .main) -> [Nyhet] {
        guard let url = bundle.url(forResource: "hva-er-nytt", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return [] }
        return tolk(data).filter { (n: Nyhet) -> Bool in
            (n.apper.isEmpty || n.apper.contains(app)) && (n.plattformer.isEmpty || n.plattformer.contains(plattform))
        }
    }

    /// Leser {nyheter: [...]} fra JSON-fila. Ukjente felt hoppes over.
    static func tolk(_ data: Data) -> [Nyhet] {
        guard let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let a = o["nyheter"] as? [[String: Any]] else { return [] }
        return a.compactMap { (x: [String: Any]) -> Nyhet? in
            guard let id = x["id"] as? String, !id.isEmpty, let tittel = x["tittel"] as? String else { return nil }
            return Nyhet(id: id, versjon: (x["versjon"] as? String) ?? "", tittel: tittel, tekst: (x["tekst"] as? String) ?? "",
                         illustrasjon: (x["illustrasjon"] as? String) ?? "", apper: (x["apper"] as? [String]) ?? [],
                         plattformer: (x["plattformer"] as? [String]) ?? [])
        }
    }

    static func sett(_ d: UserDefaults = .standard) -> [String]? { d.stringArray(forKey: nokkel) }

    /// Kalles én gang når appen starter, før innloggingen kan skje. Ny installasjon (ikke innlogget): alt regnes som sett.
    static func start(innlogget: Bool, liste: [Nyhet]? = nil, _ d: UserDefaults = .standard) {
        if sett(d) != nil { return }
        d.set(innlogget ? [] : (liste ?? Self.liste()).map { (n: Nyhet) -> String in n.id }, forKey: nokkel)
    }

    /// Det brukeren ikke har sett. Uten lagret valg regnes alt som sett.
    static func usette(_ liste: [Nyhet], _ d: UserDefaults = .standard) -> [Nyhet] {
        let s: Set<String> = Set(sett(d) ?? liste.map { (n: Nyhet) -> String in n.id })
        return liste.filter { (n: Nyhet) -> Bool in !s.contains(n.id) }
    }

    static func merkSett(_ ids: [String], _ d: UserDefaults = .standard) {
        var s: [String] = sett(d) ?? []
        for id in ids where !s.contains(id) { s.append(id) }
        d.set(s, forKey: nokkel)
    }
}

/// Det arket viser nå. Hostene (FH51Host i Skjoldlab, KalSchemeReader og MacRoot i Kalender) legger HvaErNyttVert over appen.
@MainActor
@Observable
final class HvaErNyttVisning {
    static let shared: HvaErNyttVisning = HvaErNyttVisning()

    /// Tom = ingenting vises.
    private(set) var liste: [HvaErNytt.Nyhet] = []

    /// Etter innlogging: legger fram det som ikke er sett. true = arket skal vises (da vises ikke «Nytt i denne versjonen»).
    @discardableResult
    func sjekk() -> Bool {
        if !liste.isEmpty { return true }
        let nye: [HvaErNytt.Nyhet] = HvaErNytt.usette(HvaErNytt.liste())
        liste = nye
        return !nye.isEmpty
    }

    /// «Hva er nytt» fra Innstillinger: hele lista, også det som er sett.
    func visAlle() {
        liste = HvaErNytt.liste()
    }

    /// Arket er lukket: alt som ble vist, er sett.
    func ferdig() {
        HvaErNytt.merkSett(liste.map { (n: HvaErNytt.Nyhet) -> String in n.id })
        liste = []
    }
}
