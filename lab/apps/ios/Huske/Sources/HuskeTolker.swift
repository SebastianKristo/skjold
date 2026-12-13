import Foundation
import JavaScriptCore

/* ---------------- Skjold Huske: «Skriv som du snakker» uten nett ---------------- */
// Appen kjører serverens egen tolker (server/gjoremal/tolker.js med server/dates/parse.js og oslo.js) i JavaScriptCore,
// pakket til ett skript av lab/scripts/huske-tolker-bundle.mjs (Resources/huske-tolker.js). Da gir appen nøyaktig samme
// svar som /api/huske/parse, og fasiten shared/testvektorer/huske-tolker.json gjelder for begge (test/huske-tolker-bundle.test.js
// kjører fasiten mot pakken). Ingen port til Swift som kan skli fra serveren.
// Brukes bare når serveren ikke svarer: teksten legges i køen og sendes til /api/huske/add når nettet er tilbake.

struct HuskeTolkerOppsett {
    var lister: [(id: String, name: String)] = []
    var personer: [(id: String, name: String, username: String?)] = []
    var steder: [HuskeSted] = []
    var aktivListe: String?
    var standardListe: String?
    var standardVarsel: String = "1h"
}

final class HuskeTolker {
    static let delt = HuskeTolker()

    private let kø = DispatchQueue(label: "no.kristo.skjold.huske.tolker")
    private var kontekst: JSContext?
    private let fastKilde: String?

    /// `kilde` er skriptet selv (testene leser det fra repoet). Uten den lastes Resources/huske-tolker.js fra appen.
    init(kilde: String? = nil) {
        fastKilde = kilde
    }

    private func lesKilde() -> String? {
        if let fastKilde { return fastKilde }
        guard let url = Bundle.main.url(forResource: "huske-tolker", withExtension: "js") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }

    private func klar() -> JSContext? {
        if let kontekst { return kontekst }
        guard let kilde = lesKilde(), let k = JSContext() else { return nil }
        k.exceptionHandler = { _, unntak in
            NSLog("Huske-tolkeren: %@", unntak?.toString() ?? "ukjent feil")
        }
        k.evaluateScript(kilde)
        guard let h = k.objectForKeyedSubscript("HuskeTolker"), !h.isUndefined else { return nil }
        kontekst = k
        return k
    }

    /// «I dag» og minuttene etter midnatt i Oslo, som serveren bruker.
    static func osloNaa(_ dato: Date = Date()) -> (idag: String, minutter: Int) {
        let c = OsloDate.calendar.dateComponents([.hour, .minute], from: dato)
        return (OsloDate.key(dato), (c.hour ?? 12) * 60 + (c.minute ?? 0))
    }

    /// Tolker teksten lokalt. Gir samme JSON-form som /api/huske/parse (dekodes til HuskeTolking), eller nil.
    func tolkJSON(_ tekst: String, oppsett: HuskeTolkerOppsett, naa: Date = Date()) -> Data? {
        let (idag, minutter) = HuskeTolker.osloNaa(naa)
        var valg: [String: Any] = [
            "idag": idag, "naaMin": minutter,
            "lister": oppsett.lister.map { ["id": $0.id, "name": $0.name] },
            "personer": oppsett.personer.map { p -> [String: Any] in
                var o: [String: Any] = ["id": p.id, "name": p.name]
                if let u = p.username { o["username"] = u }
                return o
            },
            "steder": oppsett.steder.map { s -> [String: Any] in
                var o: [String: Any] = ["id": s.id, "name": s.name, "lat": s.lat, "lon": s.lon, "radius": s.radius ?? 150]
                if let p = s.place { o["place"] = p }
                return o
            },
            "standardVarsel": oppsett.standardVarsel,
        ]
        if let a = oppsett.aktivListe { valg["aktivListe"] = a }
        if let s = oppsett.standardListe { valg["standardListe"] = s }
        guard let valgData = try? JSONSerialization.data(withJSONObject: valg),
              let valgTekst = String(data: valgData, encoding: .utf8),
              let tekstData = try? JSONSerialization.data(withJSONObject: [tekst]),
              let tekstListe = String(data: tekstData, encoding: .utf8) else { return nil }
        return kø.sync { () -> Data? in
            guard let k = klar() else { return nil }
            // [tekst][0] gir en trygg JavaScript-streng uansett hva brukeren skrev.
            let skript = "JSON.stringify(HuskeTolker.tolk(" + tekstListe + "[0], " + valgTekst + "))"
            guard let svar = k.evaluateScript(skript), svar.isString, let s = svar.toString() else { return nil }
            return s.data(using: .utf8)
        }
    }

    func tolk(_ tekst: String, oppsett: HuskeTolkerOppsett) -> HuskeTolking? {
        guard let d = tolkJSON(tekst, oppsett: oppsett) else { return nil }
        return try? JSONDecoder().decode(HuskeTolking.self, from: d)
    }
}
