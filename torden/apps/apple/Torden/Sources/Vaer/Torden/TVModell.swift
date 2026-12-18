import SwiftUI
import WidgetKit
import CoreLocation
import Observation

/* ---------------- Skjold Torden: værsiden (0.7.0) – data, enheter og formatering ----------------
   Den nye værsiden ligger i Vaer/Torden/ (ikke i Vaer/Lab/, som kopi-skriptet skriver over). Dataene er de samme som før:
   /api/weather/full fra Torden-serveren (MET Norway, med Open-Meteo som fyll). Her er
   - enhetene brukeren har valgt (°C/°F og m/s eller km/t),
   - formateringen alle visningene bruker,
   - hjelpere på WeatherFull (dagene, nedbør siste og neste døgn, duggpunkt),
   - bufferen med været for hvert sted (stedslista og sidene du blar mellom).
   Sol og måne regnes ut i TVAstro.swift. */

/// Enhetene i menyen «…» i stedslista. Lagres lokalt.
enum TVEnhet {
    static let tempNokkel: String = "torden.vaer.temp"
    static let vindNokkel: String = "torden.vaer.vind"

    static var fahrenheit: Bool { UserDefaults.standard.string(forKey: tempNokkel) == "f" }
    static var kmt: Bool { UserDefaults.standard.string(forKey: vindNokkel) == "kmt" }
}

/// Kalenderen dataene bruker: tidene fra serveren er norsk tid.
enum TVTid {
    static let sone: TimeZone = TimeZone(identifier: "Europe/Oslo") ?? TimeZone.current

    static let kalender: Calendar = {
        var c: Calendar = Calendar(identifier: .gregorian)
        c.timeZone = TVTid.sone
        c.locale = Locale(identifier: "nb_NO")
        c.firstWeekday = 2
        return c
    }()

    private static var formatere: [String: DateFormatter] = [:]

    static func tekst(_ d: Date, _ monster: String, sone: TimeZone? = nil) -> String {
        let nokkel: String = monster + "|" + (sone?.identifier ?? "")
        let f: DateFormatter
        if let gammel = formatere[nokkel] {
            f = gammel
        } else {
            let ny: DateFormatter = DateFormatter()
            ny.locale = Locale(identifier: "nb_NO")
            ny.timeZone = sone ?? TVTid.sone
            ny.dateFormat = monster
            formatere[nokkel] = ny
            f = ny
        }
        return f.string(from: d)
    }

    /// Tolker tidspunktene i værdataene («yyyy-MM-ddTHH:mm(:ss)», norsk tid), med samme svar som `WeatherFull.parse`.
    /// `WeatherFull.parse` (kopiert fra Skjoldlab) lager en ny DateFormatter for hvert kall. Torden-sidene bruker
    /// tidspunktene i filtre over alle timene, i hver tegning, og det fikk værsiden til å hakke og fryse.
    /// Her lages formaterne én gang, og tidspunkter som alt er tolket, huskes.
    static func tolk(_ s: String) -> Date? {
        let tekst: String = String(s.prefix(19))
        return TVTidHukommelse.delt.tolk(tekst, sekunder: s.count > 16)
    }

    /// «15:10».
    static func klokke(_ d: Date?) -> String {
        guard let d else { return "–" }
        return tekst(d, "HH:mm")
    }

    /// Midnatt for dagen («yyyy-MM-dd»).
    static func dagStart(_ dag: String) -> Date? {
        guard let d = parseDay(dag) else { return nil }
        return kalender.startOfDay(for: d)
    }

    static func dagNokkel(_ d: Date) -> String { tekst(d, "yyyy-MM-dd") }

    /// «tirsdag 15. desember 2026» med stor forbokstav.
    static func langDato(_ dag: String) -> String {
        guard let d = dagStart(dag) else { return dag }
        let s: String = tekst(d, "EEEE d. MMMM yyyy")
        return s.prefix(1).uppercased() + String(s.dropFirst())
    }

    /// «I dag», ellers «Tir».
    static func kortDag(_ dag: String, iDag: String) -> String {
        if dag == iDag { return "I dag" }
        return WxFmt22.weekday(dag)
    }

    /// Lengden som «5 t 56 min».
    static func varighet(minutter: Int) -> String {
        let m: Int = Swift.max(0, minutter)
        if m < 60 { return "\(m) min" }
        return "\(m / 60) t \(m % 60) min"
    }
}

/// Formaterne og de tolkede tidspunktene for `TVTid.tolk`. Trygg fra flere tråder.
final class TVTidHukommelse: @unchecked Sendable {
    static let delt: TVTidHukommelse = TVTidHukommelse()

    private let laas: NSLock = NSLock()
    private var kjente: [String: Date?] = [:]
    private let medSekunder: DateFormatter = TVTidHukommelse.format("yyyy-MM-dd'T'HH:mm:ss")
    private let utenSekunder: DateFormatter = TVTidHukommelse.format("yyyy-MM-dd'T'HH:mm")

    private static func format(_ monster: String) -> DateFormatter {
        let f: DateFormatter = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "Europe/Oslo")
        f.dateFormat = monster
        return f
    }

    func tolk(_ tekst: String, sekunder: Bool) -> Date? {
        laas.lock()
        defer { laas.unlock() }
        if let kjent = kjente[tekst] { return kjent }
        let d: Date? = (sekunder ? medSekunder : utenSekunder).date(from: tekst)
        // Noen tusen tidspunkter er nok. Blir det flere, starter den på nytt.
        if kjente.count > 4000 { kjente.removeAll(keepingCapacity: true) }
        kjente[tekst] = d
        return d
    }
}

/// Formatering i den nye værsiden.
enum TVF {
    /// Temperaturen i valgt enhet (tallet).
    static func temp(_ c: Double) -> Double { TVEnhet.fahrenheit ? c * 9.0 / 5.0 + 32.0 : c }

    /// «-2°».
    static func grad(_ c: Double) -> String {
        let v: Int = Int(temp(c).rounded())
        return "\(v)°"
    }

    static func gradValgfri(_ c: Double?) -> String { c.map { grad($0) } ?? "–" }

    /// Forskjell i grader (uten å legge til 32 for °F).
    static func gradForskjell(_ c: Double) -> String {
        let v: Double = TVEnhet.fahrenheit ? c * 9.0 / 5.0 : c
        let n: Int = Int(v.rounded())
        return n > 0 ? "+\(n)°" : "\(n)°"
    }

    static var tempEnhet: String { TVEnhet.fahrenheit ? "°F" : "°C" }

    /// Vinden i valgt enhet (tallet), fra m/s.
    static func vindVerdi(_ ms: Double) -> Double { TVEnhet.kmt ? ms * 3.6 : ms }

    static func vind(_ ms: Double) -> String { "\(Int(vindVerdi(ms).rounded()))" }

    static var vindEnhet: String { TVEnhet.kmt ? "km/t" : "m/s" }

    /// «1,5 mm» / «<1 mm».
    static func mm(_ v: Double) -> String {
        if v > 0 && v < 0.95 { return "<1 mm" }
        return WxFmt22.f1(v) + " mm"
    }

    /// Er nedbøren mest snø? Da vises den som snø (cm), ellers som regn (mm).
    static func erMestSno(mm: Double, sno: Double) -> Bool { mm > 0 && sno >= mm * 0.5 }

    /// Nedbøren som tekst: «1,5 cm» når det er mest snø (1 mm nedbør gir omtrent 1 cm snø), ellers «1,5 mm».
    static func nedbor(mm: Double, sno: Double) -> String { erMestSno(mm: mm, sno: sno) ? cm(mm) : self.mm(mm) }

    /// Snø i cm (1 mm vann gir omtrent 1 cm snø).
    static func cm(_ mmVann: Double) -> String {
        if mmVann > 0 && mmVann < 0.95 { return "<1 cm" }
        return WxFmt22.f1(mmVann) + " cm"
    }

    static func prosent(_ v: Double) -> String { "\(Int(v.rounded())) %" }

    /// Kompassretning (der vinden kommer fra), «V».
    static func retning(_ grader: Double) -> String {
        let i: Int = Int(((grader.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) / 22.5).rounded()) % 16
        return WxFmt22.d16[i]
    }

    /// «fra vest».
    static func retningOrd(_ grader: Double) -> String {
        let ord: [String] = ["nord", "nordøst", "øst", "sørøst", "sør", "sørvest", "vest", "nordvest"]
        let i: Int = Int(((grader.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) / 45).rounded()) % 8
        return ord[i]
    }

    /// Duggpunktet (Magnus-formelen) fra temperatur og relativ fuktighet.
    static func duggpunkt(temp: Double, fukt: Double) -> Double {
        let rh: Double = Swift.max(1, Swift.min(100, fukt))
        let a: Double = 17.62
        let b: Double = 243.12
        let g: Double = log(rh / 100.0) + a * temp / (b + temp)
        return b * g / (a - g)
    }

    /// UV-nivået med ord.
    static func uvNiva(_ x: Double) -> String { WxUvTile22.level(x) }

    /// Sikt med ord (km).
    static func siktTekst(_ km: Double) -> String {
        if km < 1 { return "Tett tåke gir dårlig sikt." }
        if km < 4 { return "Dis eller tåke gjør sikten kortere." }
        if km < 10 { return "Grei sikt." }
        if km < 20 { return "God sikt." }
        return "Svært god sikt."
    }

    /// «268 m» under 1 km, ellers «12 km».
    static func sikt(_ km: Double) -> String {
        if km < 1 { return "\(Int((km * 1000).rounded())) m" }
        return WxFmt22.f1(km < 10 ? km : km.rounded()) + " km"
    }

    /// Beaufort-tallet fra m/s.
    static func beaufort(_ ms: Double) -> Int {
        let grenser: [Double] = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7]
        for (i, g) in grenser.enumerated() where ms < g { return i }
        return 12
    }
}

/// Beaufort-skalaen med norske navn (vindtabellen i detaljarket).
struct TVBeaufort: Identifiable {
    let id: Int
    let navn: String
    let fra: Double
    let til: Double?
    let farge: Color

    static let alle: [TVBeaufort] = [
        TVBeaufort(id: 0, navn: "Stille", fra: 0, til: 0.2, farge: Color(hex: "#4fb6e8")),
        TVBeaufort(id: 1, navn: "Flau vind", fra: 0.3, til: 1.5, farge: Color(hex: "#3fc8d6")),
        TVBeaufort(id: 2, navn: "Svak vind", fra: 1.6, til: 3.3, farge: Color(hex: "#36c9a6")),
        TVBeaufort(id: 3, navn: "Lett bris", fra: 3.4, til: 5.4, farge: Color(hex: "#3dc173")),
        TVBeaufort(id: 4, navn: "Laber bris", fra: 5.5, til: 7.9, farge: Color(hex: "#6cc24a")),
        TVBeaufort(id: 5, navn: "Frisk bris", fra: 8.0, til: 10.7, farge: Color(hex: "#a9c53d")),
        TVBeaufort(id: 6, navn: "Liten kuling", fra: 10.8, til: 13.8, farge: Color(hex: "#e0c23a")),
        TVBeaufort(id: 7, navn: "Stiv kuling", fra: 13.9, til: 17.1, farge: Color(hex: "#efa23a")),
        TVBeaufort(id: 8, navn: "Sterk kuling", fra: 17.2, til: 20.7, farge: Color(hex: "#ef7d3a")),
        TVBeaufort(id: 9, navn: "Liten storm", fra: 20.8, til: 24.4, farge: Color(hex: "#e85a44")),
        TVBeaufort(id: 10, navn: "Full storm", fra: 24.5, til: 28.4, farge: Color(hex: "#d9435f")),
        TVBeaufort(id: 11, navn: "Sterk storm", fra: 28.5, til: 32.6, farge: Color(hex: "#c13b84")),
        TVBeaufort(id: 12, navn: "Orkan", fra: 32.7, til: nil, farge: Color(hex: "#9b3bb0")),
    ]

    /// «3,4–5,4» i valgt enhet.
    var intervall: String {
        let a: String = TVF.vind(fra)
        guard let til else { return "≥ " + a }
        if id == 0 { return "< " + TVF.vind(0.3) }
        return a + "–" + TVF.vind(til)
    }
}

/* ---------- Hjelpere på dataene ---------- */

extension WeatherFull.Hour {
    /// Når timen begynner. Som `date`, men rask (se `TVTid.tolk`). Bruk denne i Torden-koden.
    var tidspunkt: Date { TVTid.tolk(t) ?? Date() }

    /// Snø når koden sier snø, eller når det er kaldt nok.
    var erSno: Bool {
        if (code >= 71 && code <= 77) || code == 85 || code == 86 { return true }
        return precip > 0 && temp <= 0.5
    }

    /// Fuktigheten, eller et anslag fra været når serveren ikke har den.
    var fukt: Double { humidity ?? 80 }

    var duggpunkt: Double { TVF.duggpunkt(temp: temp, fukt: fukt) }
}

extension WeatherFull {
    /// Dagen i dag («yyyy-MM-dd»).
    var iDag: String { days.first?.date ?? TVTid.dagNokkel(Date()) }

    /// Timene for en dag (00–23), sortert.
    func timer(dag: String) -> [Hour] { hours(on: dag) }

    /// De neste 24 timene (samme som `next24`, men rask: se `TVTid.tolk`).
    var neste24: [Hour] {
        let naa: Date = Date().addingTimeInterval(-3600)
        return Array(hours.filter { $0.tidspunkt > naa }.prefix(24))
    }

    /// Timen nå (den siste som har begynt).
    var timeNaa: Hour? {
        let naa: Date = Date()
        let tidligere: [Hour] = hours.filter { $0.tidspunkt <= naa }
        return tidligere.last ?? hours.first
    }

    /// Nedbøren i et tidsrom, delt i regn og snø (mm vann).
    func nedbor(fra: Date, til: Date) -> (regn: Double, sno: Double) {
        var regn: Double = 0
        var sno: Double = 0
        for h in hours where h.tidspunkt > fra && h.tidspunkt <= til {
            if h.erSno { sno += h.precip } else { regn += h.precip }
        }
        return (regn, sno)
    }

    var sisteDogn: (regn: Double, sno: Double) {
        let naa: Date = Date()
        return nedbor(fra: naa.addingTimeInterval(-24 * 3600), til: naa)
    }

    var nesteDogn: (regn: Double, sno: Double) {
        let naa: Date = Date()
        return nedbor(fra: naa, til: naa.addingTimeInterval(24 * 3600))
    }

    /// Dagen med indeks (0 = i dag).
    func dag(_ i: Int) -> Day? { i >= 0 && i < days.count ? days[i] : nil }

    /// Laveste og høyeste temperatur over alle dagene (skalaen i dagslista).
    var tempSpenn: (lo: Double, hi: Double) {
        let lo: Double = days.map(\.lo).min() ?? (lo ?? 0)
        let hi: Double = days.map(\.hi).max() ?? (hi ?? 10)
        return (lo, Swift.max(hi, lo + 1))
    }

    /// Nedbør per dag fra timene (mm), så dagslista viser det samme som grafen.
    func dagsNedbor(_ dag: String) -> Double {
        let t: [Hour] = timer(dag: dag)
        if t.isEmpty { return days.first { $0.date == dag }?.precipSum ?? 0 }
        return t.reduce(0) { $0 + $1.precip }
    }

    /// Nedbøren for en dag, og hvor mye av den som er snø (mm vann). Uten timer: dagens sum, som snø når koden sier snø.
    func dagsNedborDelt(_ dag: String) -> (mm: Double, sno: Double) {
        // I dag: bare timene som er igjen (som sjansen for nedbør og tabellen for dagen).
        let t: [Hour] = TVDagRegning.timer(self, dag: dag)
        if t.isEmpty {
            let d: Day? = days.first { $0.date == dag }
            let sum: Double = d?.precipSum ?? 0
            let snoKode: Bool = d.map { ($0.code >= 71 && $0.code <= 77) || $0.code == 85 || $0.code == 86 } ?? false
            return (sum, snoKode ? sum : 0)
        }
        var mm: Double = 0
        var sno: Double = 0
        for h in t {
            mm += h.precip
            if h.erSno { sno += h.precip }
        }
        return (mm, sno)
    }

    /// Sjansen for nedbør for en dag (høyeste time, ellers dagens tall).
    func dagsSjanse(_ dag: String) -> Double {
        if let d = days.first(where: { $0.date == dag }) { return d.precipProb }
        return timer(dag: dag).map(\.precipProb).max() ?? 0
    }

    /// Snitt av dagenes høyeste temperatur (kortet «Gjennomsnitt»: perioden vi har data for).
    var snittHoy: Double? {
        var verdier: [Double] = days.map(\.hi)
        if let y = yHi { verdier.append(y) }
        guard !verdier.isEmpty else { return nil }
        return verdier.reduce(0, +) / Double(verdier.count)
    }

    /// Soloppgang og solnedgang i dag som tid.
    var oppgang: Date? { TVTid.tolk(sunrise) }
    var nedgang: Date? { TVTid.tolk(sunset) }
}

/* ---------- Symbolene ---------- */

enum TVSymbol {
    /// SF Symbol for værkoden (flerfarget).
    static func navn(_ code: Int, dag: Bool) -> String { wxSymbol(code, day: dag) }

    /// Fargen på regndråpene og prosenten.
    static let regnBla: Color = Color(hex: "#5ec8f2")
    static let vindTurkis: Color = Color(hex: "#2fc1d3")
    static let lilla: Color = Color(hex: "#a77bf3")
}

/// Fargen på temperaturstolpene: blå når det er kaldt, grønn, gul og oransje når det er varmt.
enum TVTempFarge {
    static func farge(_ c: Double) -> Color {
        let stopp: [(Double, Color)] = [
            (-20, Color(hex: "#6a8cff")), (-5, Color(hex: "#5ec8f2")), (5, Color(hex: "#7ed9b4")),
            (12, Color(hex: "#c6e26b")), (20, Color(hex: "#f5c84b")), (28, Color(hex: "#f5934b")), (35, Color(hex: "#ef5a4b")),
        ]
        if c <= stopp[0].0 { return stopp[0].1 }
        for s in stopp where c <= s.0 { return s.1 }
        return stopp[stopp.count - 1].1
    }

    static func gradient(lo: Double, hi: Double) -> LinearGradient {
        let n: Int = 4
        var farger: [Color] = []
        for i in 0...n {
            let t: Double = lo + (hi - lo) * Double(i) / Double(n)
            farger.append(farge(t))
        }
        return LinearGradient(colors: farger, startPoint: .leading, endPoint: .trailing)
    }
}

/* ---------- Bufferen med været per sted ---------- */

/// Været for hvert sted i lista og på sidene. Det valgte stedet kommer fra `Store.weatherFull` (som før), de andre
/// hentes her med samme kall (/api/weather/full).
@MainActor
@Observable
final class TVData {
    static let shared: TVData = TVData()

    var vaer: [String: WeatherFull] = [:]
    var feil: [String: String] = [:]
    /// Tidssonen for stedet (fra Apple Kart sin omvendte geokoding), for den lokale tiden i stedslista.
    var soner: [String: String] = UserDefaults.standard.dictionary(forKey: "torden.vaer.soner") as? [String: String] ?? [:]
    @ObservationIgnored private var henter: Set<String> = []

    /// Sidene: Min posisjon (når vi har en) og de lagrede stedene.
    func steder(_ store: Store) -> [WxPlace] {
        var liste: [WxPlace] = []
        if let g = Vaer46.shared.place { liste.append(g) }
        liste.append(contentsOf: store.weatherPlaces)
        return liste
    }

    /// Været for stedet fra bufferen (det valgte stedet legges også inn fra Store når det er hentet der).
    func vaer(for id: String, _ store: Store) -> WeatherFull? {
        if let w = vaer[id] { return w }
        if let w = store.weatherFull, w.placeId == id { return w }
        return nil
    }

    /// Navnet kan komme etter prognosen, uten at selve været trenger å lastes på nytt.
    func oppdaterPosisjonsnavn(_ store: Store) {
        let id = Vaer46.gpsId
        let navn = Vaer46.shared.title
        if store.weatherFull?.placeId == id { store.weatherFull?.placeName = navn }
        if vaer[id] != nil {
            vaer[id]?.placeName = navn
            TVWidgetEksport.lagre(self, store, tving: true)
        }
    }

    /// Legger været Store har hentet for det valgte stedet inn i bufferen.
    func taVare(_ store: Store) {
        guard var w = store.weatherFull, let p = store.weatherPlaceObj else { return }
        // Bare når været faktisk er for det valgte stedet (du kan ha blant videre mens det ble hentet).
        if let a = w.lat, let b = w.lon, let c = p.lat, let d = p.lon, abs(a - c) > 0.05 || abs(b - d) > 0.05 { return }
        // Samme vær som i bufferen (f.eks. lagt tilbake i Store etter et sveip): ingenting å endre, så sidene som leser
        // bufferen ikke tegnes på nytt.
        if let gammel = vaer[store.weatherPlace], gammel.loadedAt == w.loadedAt { return }
        w.placeId = store.weatherPlace
        if !p.name.isEmpty { w.placeName = p.name }
        feil[store.weatherPlace] = nil
        vaer[store.weatherPlace] = w
        TVWidgetEksport.lagre(self, store)
    }

    func hent(_ p: WxPlace, _ store: Store, tving: Bool = false) async {
        if !tving, let w = vaer[p.id], Date().timeIntervalSince(w.loadedAt) < 15 * 60 { return }
        if henter.contains(p.id) { return }
        henter.insert(p.id)
        defer { henter.remove(p.id) }
        do {
            let d: Data = try await store.api.callAt("/api", "GET", "/weather/full?\(p.query)&source=met&compare=1", timeout: 20)
            var w: WeatherFull = WeatherFull(JS.obj(d))
            w.placeId = p.id
            if p.id == Vaer46.gpsId {
                w.placeName = Vaer46.shared.title
            } else if !p.name.isEmpty {
                w.placeName = p.name
            }
            w.loadedAt = Date()
            vaer[p.id] = w
            feil[p.id] = nil
            TVWidgetEksport.lagre(self, store)
        } catch let e as APIError {
            feil[p.id] = e.message
        } catch {
            feil[p.id] = error.localizedDescription
        }
        await finnSone(p)
    }

    /// Henter alle stedene (stedslista).
    func hentAlle(_ store: Store, tving: Bool = false) async {
        let liste: [WxPlace] = steder(store)
        await withTaskGroup(of: Void.self) { gruppe in
            for p in liste {
                gruppe.addTask { await self.hent(p, store, tving: tving) }
            }
        }
    }

    /// Tidssonen for stedet, slått opp én gang.
    private func finnSone(_ p: WxPlace) async {
        guard soner[p.id] == nil, let la = p.lat, let lo = p.lon else { return }
        let geo: CLGeocoder = CLGeocoder()
        let treff: [CLPlacemark]? = try? await geo.reverseGeocodeLocation(CLLocation(latitude: la, longitude: lo))
        if let tz = treff?.first?.timeZone {
            soner[p.id] = tz.identifier
            UserDefaults.standard.set(soner, forKey: "torden.vaer.soner")
        }
    }

    /// Lokal tid på stedet, eller nil når den er den samme som her.
    func lokalTid(_ id: String) -> String? {
        guard let s = soner[id], let tz = TimeZone(identifier: s) else { return nil }
        let naa: Date = Date()
        if tz.secondsFromGMT(for: naa) == TimeZone.current.secondsFromGMT(for: naa) { return nil }
        return TVTid.tekst(naa, "HH:mm", sone: tz)
    }
}

/* ---------- Nedbør den neste timen og luftkvaliteten ----------
   Hentes fra Torden-serveren (/api/nedbor er MET Nowcast, /api/forhold har luftkvaliteten fra MET) én gang per sted,
   og huskes i fem minutter (nedbøren) og tretti minutter (lufta). Bare visningene som leser et sted tegnes på nytt. */

@MainActor @Observable final class TVEkstra {
    static let delt: TVEkstra = TVEkstra()

    private(set) var nedbor: [String: Nowcast] = [:]
    private(set) var luft: [String: Luft] = [:]
    private(set) var varsler: [String: [Farevarsel]] = [:]
    private(set) var bekreftet: [String: Date] = [:]
    private(set) var varselFeil: [String: String] = [:]

    func sjekket(_ lat: Double?, _ lon: Double?) -> Date? {
        guard let lat, let lon else { return nil }
        return bekreftet[Self.nokkel(lat, lon)]
    }

    @ObservationIgnored private var hentetVarsler: [String: Date] = [:]
    @ObservationIgnored private var hentetNedbor: [String: Date] = [:]
    @ObservationIgnored private var hentetLuft: [String: Date] = [:]

    /// Nøkkel for et punkt (rundet, så små forskjeller i posisjonen gir samme svar).
    static func nokkel(_ lat: Double, _ lon: Double) -> String {
        String(format: "%.2f,%.2f", lat, lon)
    }

    func hentNedbor(_ lat: Double, _ lon: Double) async {
        let k: String = Self.nokkel(lat, lon)
        if let t = hentetNedbor[k], Date().timeIntervalSince(t) < 300 { return }
        hentetNedbor[k] = Date()
        let q: [String: String] = ["lat": String(lat), "lon": String(lon)]
        if let svar: NedborSvar = try? await TordenAPI.hent("/api/nedbor", q), let n = svar.nedbor {
            nedbor[k] = n
        } else {
            hentetNedbor[k] = nil
        }
    }

    /// Farevarslene fra MET for punktet. Eldre servere har ikke /api/farevarsler; da brukes /api/vaer.
    func hentVarsler(_ lat: Double, _ lon: Double) async {
        let k: String = Self.nokkel(lat, lon)
        if let t = hentetVarsler[k], Date().timeIntervalSince(t) < 300 { return }
        hentetVarsler[k] = Date()
        let q: [String: String] = ["lat": String(lat), "lon": String(lon)]
        var svar: FarevarselSvar? = try? await TordenAPI.hent("/api/farevarsler", q)
        if svar == nil { svar = try? await TordenAPI.hent("/api/vaer", q) }
        // Bare et bekreftet svar kan fjerne tidligere varsler. Behold aktive varsler ved kildefeil.
        if let liste = svar?.farevarsler, svar?.farestatus == "ok" {
            varsler[k] = liste
            bekreftet[k] = Date()
            varselFeil[k] = nil
        } else {
            if let liste = svar?.farevarsler, !liste.isEmpty { varsler[k] = liste }
            let sist = svar?.fareHentet.map { Date(timeIntervalSince1970: $0 / 1000) } ?? bekreftet[k]
            varselFeil[k] = "Farevarsler kunne ikke bekreftes." + (sist.map { " Sist hentet " + $0.formatted(date: .abbreviated, time: .shortened) + "." } ?? "")
            bekreftet[k] = nil
            hentetVarsler[k] = nil
        }
        TVWidgetEksport.lagreIgjen()
    }

    /// Varslene som gjelder nå eller senere, for et sted.
    func aktive(_ lat: Double?, _ lon: Double?) -> [Farevarsel] {
        guard let lat, let lon else { return [] }
        let naa: Double = Date().timeIntervalSince1970 * 1000
        return (varsler[Self.nokkel(lat, lon)] ?? []).filter { ($0.til ?? .infinity) > naa }
    }

    func hentLuft(_ lat: Double, _ lon: Double) async {
        let k: String = Self.nokkel(lat, lon)
        if let t = hentetLuft[k], Date().timeIntervalSince(t) < 1800 { return }
        hentetLuft[k] = Date()
        let q: [String: String] = ["lat": String(lat), "lon": String(lon)]
        // Uten svar (utenfor Norge, eller feil) prøves det igjen etter tretti minutter.
        if let f: Forhold = try? await TordenAPI.hent("/api/forhold", q), let l = f.luft, l.na?.aqi != nil {
            luft[k] = l
        }
    }
}

/* ---------- Været til widgetene ---------- */

/// Skriver stedene og varselet til App Group-mappa (Delt/TordenWidgetData.swift), og ber widgetene tegne seg på nytt.
/// Høyst hvert femte minutt, så widgetene ikke bruker opp budsjettet sitt.
/// Om stedssidene sveipes akkurat nå (settes av TVSider). Lagringer venter til sveipet er ferdig.
@MainActor enum TVSveipStatus {
    static var aktiv: Bool = false
}

@MainActor enum TVWidgetEksport {
    private static var sist: Date = .distantPast
    /// Store fra forrige lagring, så nye farevarsler kan skrives uten at været hentes på nytt.
    private static weak var forrigeStore: Store?

    static func lagreIgjen() {
        if let s = forrigeStore { lagre(TVData.shared, s, tving: true) }
    }

    /// Om en lagring venter, og om den skal laste widgetene på nytt med en gang.
    private static var venter: Bool = false
    private static var venterTving: Bool = false

    /// Samler lagringene: mange sider henter vær rett etter hverandre (når du sveiper), og hver henting ba om en
    /// lagring av alle stedene. Nå lagres det én gang, to sekunder etter den siste, og filen skrives i bakgrunnen.
    static func lagre(_ data: TVData, _ store: Store, tving: Bool = false) {
        forrigeStore = store
        venterTving = venterTving || tving
        guard !venter else { return }
        venter = true
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            // Venter til sidene står stille, så lagringen ikke kommer midt i et sveip.
            while TVSveipStatus.aktiv { try? await Task.sleep(nanoseconds: 300_000_000) }
            let t: Bool = venterTving
            venter = false
            venterTving = false
            lagreNaa(data, store, tving: t)
        }
    }

    private static func lagreNaa(_ data: TVData, _ store: Store, tving: Bool) {
        let steder: [TordenWidgetSted] = data.steder(store).compactMap { p in
            guard let w = data.vaer[p.id] else { return nil }
            let timer: [TordenWidgetSted.Time] = w.hours.prefix(48).map { h in
                TordenWidgetSted.Time(tid: h.tidspunkt, temp: h.temp, kode: h.code, dag: h.isDay, mm: h.precip, sjanse: h.precipProb)
            }
            let dager: [TordenWidgetSted.Dag] = w.days.prefix(10).map { d in
                TordenWidgetSted.Dag(dato: d.date, kode: d.code, hoy: d.hi, lav: d.lo, sjanse: d.precipProb)
            }
            let varsler: [TordenWidgetSted.Varsel] = TVEkstra.delt.aktive(w.lat, w.lon).map { v in
                TordenWidgetSted.Varsel(id: v.id, tittel: v.kortTittel, nivaa: v.nivaa ?? "gult", omrade: v.omrade ?? "",
                                        fra: v.fra.map { Date(timeIntervalSince1970: $0 / 1000) },
                                        til: v.til.map { Date(timeIntervalSince1970: $0 / 1000) })
            }
            return TordenWidgetSted(id: p.id, navn: w.placeName.isEmpty ? p.name : w.placeName, gps: p.id == Vaer46.gpsId,
                                    oppdatert: w.loadedAt, timer: timer, dager: dager, varsler: varsler, fareSjekket: TVEkstra.delt.sjekket(w.lat, w.lon))
        }
        if steder.isEmpty { return }
        let innhold: TordenWidgetData = TordenWidgetData(steder: steder, skrevet: Date())
        let last: Bool = tving || Date().timeIntervalSince(sist) > 300
        if last { sist = Date() }
        // JSON og skriving til App Group-mappa på en bakgrunnstråd; widgetene lastes etterpå.
        Task.detached(priority: .utility) {
            TordenDelt.skriv(innhold)
            if last { WidgetCenter.shared.reloadAllTimelines() }
        }
    }
}

extension View {
    /// Henter farevarslene (og nedbør den neste timen) for stedet når visningen vises. Legg den på en visning som
    /// alltid finnes: `.task` på en tom visning kjører aldri.
    func tvHentEkstra(lat: Double?, lon: Double?, nedbor: Bool = true) -> some View {
        task(id: lat.map { TVEkstra.nokkel($0, lon ?? 0) }) {
            guard let lat, let lon else { return }
            async let varsler: Void = TVEkstra.delt.hentVarsler(lat, lon)
            if nedbor { await TVEkstra.delt.hentNedbor(lat, lon) }
            await varsler
        }
    }
}
