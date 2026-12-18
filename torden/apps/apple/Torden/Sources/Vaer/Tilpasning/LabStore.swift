import SwiftUI
import UIKit
import Observation

/* ---------------- Skjold Torden: adapter for værsiden fra Skjoldlab ---------------- */
// Værsiden (Vaer/Lab) er kopiert fra Skjoldlab-appen og bruker Skjoldlabs `Store`, `API`, `APIError` og noen få
// verdier til. Her er de samme navnene, skrevet for Torden: kallene går til Torden-serveren (Konto.adresse) med
// Torden-innloggingen (økta «torden_okt»), og meldinger vises som Torden-toast. Bare det værsiden trenger er med.
// Se torden/docs/vaer-fra-lab.md.

/// Feil fra serveren, som i Skjoldlab (`message`, `status`).
struct APIError: Error, LocalizedError {
    var message: String
    var status: Int
    init(message: String, status: Int) { self.message = message; self.status = status }
    var errorDescription: String? { message }
}

/// Eldre servere brukte koordinater som stedsnavn. Gjelder bare «Min posisjon».
enum TordenPosisjonsnavn {
    static func mangler(_ navn: String) -> Bool {
        let n = navn.trimmingCharacters(in: .whitespacesAndNewlines)
        return n.isEmpty || n == "Her" || n == "Min posisjon" ||
            n.range(of: #"^[+−-]?\d+(?:[.,]\d+)?°\s*[NS]?\s*,\s*[+−-]?\d+(?:[.,]\d+)?°\s*[ØEVW]?$"#,
                    options: .regularExpression) != nil
    }
}

/// Nettkallene værsiden gjør. Samme form som i Skjoldlab, men mot Torden-serveren.
struct API {
    /// Kalles når serveren svarer 401 (økta er ute): Torden viser innloggingen.
    var utlogget: @MainActor () -> Void = {}

    /// Kall mot `prefix + path` (f.eks. "/api" + "/weather/full?place=oslo").
    @discardableResult
    func callAt(_ prefix: String, _ method: String, _ path: String, json: [String: Any]? = nil, timeout: TimeInterval = 30) async throws -> Data {
        try await send51(method, prefix + path, json: json, timeout: timeout)
    }

    /// Kall mot en sti fra serverens rot, med egne headere.
    @discardableResult
    func send51(_ method: String, _ path: String, headers: [String: String] = [:], json: [String: Any]? = nil, timeout: TimeInterval = 20) async throws -> Data {
        guard path.hasPrefix("/"), let u = URL(string: Konto.adresse + path) else { throw APIError(message: "Ugyldig adresse", status: 0) }
        var r = URLRequest(url: u)
        r.httpMethod = method
        r.timeoutInterval = timeout
        for (k, v) in headers { r.setValue(v, forHTTPHeaderField: k) }
        // Torden-serveren krever JSON på alle kall som endrer noe, også DELETE.
        if method != "GET" {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: json ?? [:])
        }
        do {
            let svar = try await TordenAPI.raa(r)
            // Vaer46 bruker Apples stedsoppslag når navnet mangler eller er «Her».
            if path.split(separator: "?", maxSplits: 1).first == "/api/weather/here" {
                var data = JS.obj(svar)
                if var sted = data["place"] as? [String: Any],
                   let navn = sted["name"] as? String, navn != "Her", TordenPosisjonsnavn.mangler(navn) {
                    sted["name"] = "Her"
                    data["place"] = sted
                    return try JSONSerialization.data(withJSONObject: data)
                }
            }
            // Eldre servere kan sende eksempelvær ved kildefeil.
            if path.hasPrefix("/api/weather/full") || path.hasPrefix("/api/weather/compare"),
               JS.bool(JS.obj(svar), "mock") == true {
                throw APIError(message: "Kunne ikke hente været. Prøv igjen senere.", status: 502)
            }
            return svar
        } catch let f as TordenFeil {
            if f.status == 401 { await utlogget() }
            throw APIError(message: f.melding, status: f.status)
        }
    }
}

/// Været på Hjem i Skjoldlab. Torden har ingen Hjem-side, så den står tom (nil); typen trengs bare for værsiden.
struct WeatherX: Hashable {
    var place = ""
    var temp: Double?
    var text = ""
    var symbol = ""
    var hi: Double?
    var lo: Double?
}

/// Bakgrunnsvalgene i Skjoldlab (animasjon og «Kun på Wi-Fi» for værvideoen). Torden har ingen værvideo.
struct BgPrefs: Equatable {
    var animate = true
    var wifiOnly = false
}

/// Det værsiden fra Skjoldlab leser og skriver. Bygger på TordenStore (innloggingen, toast).
@MainActor
@Observable
final class Store {
    @ObservationIgnored let torden: TordenStore
    @ObservationIgnored var api = API()

    /// Værappen er åpen (i Skjoldlab et vindu over Hjem; i Torden er den hele appen).
    var weatherOpen = true
    var weatherFull: WeatherFull?
    /// Valgt sted. Standard er Min posisjon («__gps», WeatherLocation.swift), som i Skjoldlab.
    var weatherPlace = UserDefaults.standard.string(forKey: "fh_wx_place") ?? "__gps" {
        didSet { UserDefaults.standard.set(weatherPlace, forKey: "fh_wx_place") }
    }
    var weatherBusy = false
    /// Værstedene til brukeren (/api/weather/places). Standard: Oslo, Bergen, Trondheim og Tromsø.
    var weatherPlaces: [WxPlace] = WxPlace.loadLocal() {
        didSet { WxPlace.saveLocal(weatherPlaces) }
    }
    var homeWeather: WeatherX?
    /// Meldinger fra værsiden vises som Torden-toast.
    var message: String? {
        didSet { if let m = message, !m.isEmpty { torden.vis(m) } }
    }
    var paperTapBlocked: Bool { false }

    /// Bakgrunnen i Skjoldlab («weather» gir værvideo). Torden-serveren sender ingen video, så den står av.
    var photo = "torden"
    var bgPrefs = BgPrefs()
    var onWifi = true

    init(torden: TordenStore) {
        self.torden = torden
        // Et lagret koordinatpar ville ellers hindre nytt navneoppslag helt til brukeren flyttet seg.
        if TordenPosisjonsnavn.mangler(Vaer46.shared.name) {
            Vaer46.shared.name = ""
            UserDefaults.standard.removeObject(forKey: "vaer46_name")
        }
        api = API(utlogget: { [weak torden] in torden?.tilstand = .innlogging })
    }

    func flash(_ text: String) {
        let bad = ["Kunne ikke", "Fikk ikke", "Feil", "Skriv inn", "Ugyldig"].contains { text.hasPrefix($0) }
        if bad { Haptics.shared.error() } else { Haptics.shared.success() }
        message = text
        Task { try? await Task.sleep(for: .seconds(2)); if self.message == text { self.message = nil } }
    }

    func openLink(_ raw: String) {
        guard let u = URL(string: raw), u.scheme != nil else { return }
        Haptics.shared.tap()
        UIApplication.shared.open(u, options: [:], completionHandler: nil)
    }

    /// Lagrer valg for værsiden per bruker (PUT /api/me/layout), som i Skjoldlab.
    func savePaperLayout(_ body: [String: Any]) {
        Task { _ = try? await self.api.callAt("/api", "PUT", "/me/layout", json: body) }
    }

    static func bgPixelWidth() -> (w: Int, dpr: Int) {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return (w: Int(scene?.screen.bounds.width ?? 430), dpr: Int(scene?.screen.scale ?? 3))
    }

    /// Ny bruker eller ny server: glem været og stedene fra forrige konto.
    func nullstill() {
        weatherFull = nil
        weatherPlaces = WxPlace.defaults
        message = nil
    }

    /// Torden-sidene i ☰-menyen (10 dager, Forhold, Detaljer …) viser stedet som er valgt på værsiden.
    func synkTilTorden() async {
        guard let la = weatherFull?.lat ?? weatherPlaceObj?.lat, let lo = weatherFull?.lon ?? weatherPlaceObj?.lon else { return }
        let navn = weatherFull?.placeName ?? weatherPlaceObj?.name ?? "Stedet"
        let id = String(format: "%.4f,%.4f", la, lo)
        if torden.sted.id == id, torden.vaer != nil { return }
        torden.sted = torden.mine.first { $0.id == id } ?? Sted(id: id, navn: navn, lat: la, lon: lo, tz: "Europe/Oslo")
        torden.vaer = nil; torden.nowcast = nil; torden.langtid = nil
        torden.forhold = nil; torden.sammenligning = nil; torden.info = nil
        await torden.lastVaer()
    }

    /// Et sted valgt i Tordens egne sider (Steder, Kart): vis det på værsiden.
    func velgFraTorden(_ s: Sted) {
        if let pl = weatherPlaces.first(where: { abs(($0.lat ?? 999) - s.lat) < 0.01 && abs(($0.lon ?? 999) - s.lon) < 0.01 }) {
            setWeatherPlace(pl.id)
        } else {
            addWeatherPlace(WxPlace(id: s.id, name: s.navn, lat: s.lat, lon: s.lon, region: s.beskrivelse ?? ""))
        }
    }
}
