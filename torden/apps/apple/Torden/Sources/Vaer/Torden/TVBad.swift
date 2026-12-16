import SwiftUI

/* ---------------- Skjold Torden: badetemperatur ----------------
   Feltet viser vanntemperaturen ved stedet: målt på badeplasser i nærheten (MET Havvarsel, også innsjøer) eller
   sjøtemperaturen (MET Oceanforecast i Norden, Open-Meteo ellers). Arket viser alt for stedet, og badestedene du har
   lagt til selv. Søk etter et sted (en strand, et vann eller en by) for å legge det til. Badestedene lagres på enheten.
   Dataene kommer fra /api/bad (src/bad.js), på serveren eller i appen uten innlogging. */

struct BadSvar: Codable {
    var sjo: BadSjo?
    var badeplasser: [Badeplass]?
    var kreditering: String?
}

struct BadSjo: Codable {
    var temp: Double
    var tid: Double?
    var km: Double?
    var kilde: String?
    var neste: [BadTid]?
}

struct BadTid: Codable {
    var tid: Double
    var temp: Double
}

struct Badeplass: Codable, Identifiable {
    var navn: String
    var temp: Double
    var tid: Double?
    var lat: Double
    var lon: Double
    var km: Double?
    var id: String { "\(navn)-\(lat),\(lon)" }
}

/// Et badested du har lagt til selv.
struct TVBadSted: Codable, Identifiable, Hashable {
    var navn: String
    var omrade: String
    var lat: Double
    var lon: Double
    var id: String { String(format: "%.4f,%.4f", lat, lon) }
}

/// Svarene per punkt (huskes i tretti minutter) og badestedene dine.
@MainActor @Observable final class TVBadLager {
    static let delt: TVBadLager = TVBadLager()
    private static let stederNokkel: String = "torden.bad.steder"

    private(set) var svar: [String: BadSvar] = [:]
    private(set) var steder: [TVBadSted] = []
    @ObservationIgnored private var hentet: [String: Date] = [:]

    init() {
        if let d = UserDefaults.standard.data(forKey: Self.stederNokkel), let s = try? JSONDecoder().decode([TVBadSted].self, from: d) {
            steder = s
        }
    }

    func data(_ lat: Double?, _ lon: Double?) -> BadSvar? {
        guard let lat, let lon else { return nil }
        return svar[TVEkstra.nokkel(lat, lon)]
    }

    func hent(_ lat: Double, _ lon: Double) async {
        let k: String = TVEkstra.nokkel(lat, lon)
        if let t = hentet[k], Date().timeIntervalSince(t) < 1800 { return }
        hentet[k] = Date()
        let q: [String: String] = ["lat": String(lat), "lon": String(lon)]
        if let s: BadSvar = try? await TordenAPI.hent("/api/bad", q) {
            svar[k] = s
        } else {
            // Prøves igjen neste gang (eldre servere har ikke /api/bad).
            hentet[k] = nil
        }
    }

    func leggTil(_ s: TVBadSted) {
        guard !steder.contains(where: { $0.id == s.id }) else { return }
        steder.insert(s, at: 0)
        lagre()
    }

    func fjern(_ s: TVBadSted) {
        steder.removeAll { $0.id == s.id }
        lagre()
    }

    private func lagre() {
        if let d = try? JSONEncoder().encode(steder) { UserDefaults.standard.set(d, forKey: Self.stederNokkel) }
    }
}

enum TVBad {
    /// «12,4°» med én desimal under 10 grader, ellers hele grader.
    static func grad(_ t: Double) -> String {
        if abs(t) < 10 && t.rounded() != t { return String(format: "%.1f°", t).replacingOccurrences(of: ".", with: ",") }
        return "\(Int(t.rounded()))°"
    }

    /// Hvordan vannet kjennes.
    static func folelse(_ t: Double) -> String {
        if t < 10 { return "Iskaldt. Bare for de tøffeste." }
        if t < 15 { return "Kaldt. En rask dukkert." }
        if t < 18 { return "Friskt å bade." }
        if t < 21 { return "Godt å bade." }
        return "Varmt og deilig."
    }

    /// «Målt i dag kl. 10» / «Målt 12. juli».
    static func maalt(_ ms: Double?) -> String? {
        guard let ms else { return nil }
        let d: Date = Date(timeIntervalSince1970: ms / 1000)
        let f: DateFormatter = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        if Calendar.current.isDateInToday(d) {
            f.dateFormat = "HH:mm"
            return "Målt i dag \(f.string(from: d))"
        }
        f.dateFormat = "d. MMMM"
        return "Målt \(f.string(from: d))"
    }
}

/// Feltet på værsiden.
struct TVBadFelt: View {
    let w: WeatherFull

    var body: some View {
        let s: BadSvar? = TVBadLager.delt.data(w.lat, w.lon)
        let naermest: Badeplass? = s?.badeplasser?.first
        // «Badetemperatur» får ikke plass i et 1×1-felt, så feltet heter «Bading» (arket heter Badetemperatur).
        TVFelt(ikon: "water.waves", tittel: "Bading") {
            if let b = naermest {
                TVStorVerdi(tekst: TVBad.grad(b.temp))
                Text(b.navn).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                TVFeltTekst(tekst: TVBad.folelse(b.temp))
            } else if let sjo = s?.sjo {
                TVStorVerdi(tekst: TVBad.grad(sjo.temp))
                Text("Sjøen").font(.system(size: 15, weight: .semibold))
                TVFeltTekst(tekst: TVBad.folelse(sjo.temp))
            } else if let mitt = TVBadLager.delt.steder.first, let t = TVBadArk.temp(TVBadLager.delt.data(mitt.lat, mitt.lon)) {
                // Ingen målinger ved stedet: viser det første av badestedene dine, og sier det.
                TVStorVerdi(tekst: TVBad.grad(t))
                Text(mitt.navn).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                TVFeltTekst(tekst: "Ingen målinger her. Fra Mine badesteder.")
            } else {
                Spacer(minLength: 0)
                TVFeltTekst(tekst: s == nil ? "Henter …" : "Ingen målinger i nærheten. Trykk for å søke etter et badested.")
            }
        }
        .task(id: w.lat.map { TVEkstra.nokkel($0, w.lon ?? 0) }) {
            if let lat = w.lat, let lon = w.lon { await TVBadLager.delt.hent(lat, lon) }
            if let mitt = TVBadLager.delt.steder.first { await TVBadLager.delt.hent(mitt.lat, mitt.lon) }
        }
    }
}

/// Arket: vannet ved stedet, badestedene dine og søket.
struct TVBadArk: View {
    let w: WeatherFull
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var lukk
    @State private var sok: String = ""
    @State private var treff: [WxPlace] = []
    @State private var soker: Bool = false
    @FocusState private var sokFokus: Bool

    /// Den beste temperaturen i et svar: nærmeste badeplass, ellers sjøen.
    static func temp(_ s: BadSvar?) -> Double? {
        s?.badeplasser?.first?.temp ?? s?.sjo?.temp
    }

    var body: some View {
        let lager: TVBadLager = TVBadLager.delt
        let her: BadSvar? = lager.data(w.lat, w.lon)
        VStack(spacing: 0) {
            ZStack {
                HStack(spacing: 8) {
                    Image(systemName: "water.waves")
                    Text("Badetemperatur")
                }
                .font(.system(size: 19, weight: .bold))
                .accessibilityAddTraits(.isHeader)
                HStack {
                    TVLukkKnapp { lukk() }
                    Spacer()
                }
            }
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    sokefelt
                    if !sok.trimmingCharacters(in: .whitespaces).isEmpty {
                        sokeTreff
                    } else {
                        seksjon("Ved \(w.placeName.isEmpty ? "stedet" : w.placeName)") {
                            if let her {
                                herListe(her)
                            } else {
                                rad(navn: "Henter …", under: nil, temp: nil)
                            }
                        }
                        if !lager.steder.isEmpty {
                            seksjon("Mine badesteder") {
                                ForEach(Array(lager.steder.enumerated()), id: \.element.id) { par in
                                    mittSted(par.element, siste: par.offset == lager.steder.count - 1)
                                }
                            }
                        }
                        TVTekstBoks(tekst: "Sjøtemperaturen er beregnet for nærmeste punkt i sjøen. Badeplassene er målt der, ofte av kommunen eller frivillige. Søk etter en strand, et vann eller en by for å legge til et badested. Hold inne på et badested for å fjerne det.")
                        Text(her?.kreditering?.isEmpty == false ? her!.kreditering! : "Data fra MET Norway og Open-Meteo (CC BY 4.0)")
                            .font(.system(size: 13)).foregroundStyle(Color.white.opacity(0.5))
                    }
                }
                .padding(.horizontal, 18).padding(.bottom, 40)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
        }
        .foregroundStyle(Color.white)
        .background(Color(red: 0.11, green: 0.11, blue: 0.12).ignoresSafeArea())
        .environment(\.colorScheme, .dark)
        .task(id: sok) { await sokEtter(sok) }
        .task {
            if let lat = w.lat, let lon = w.lon { await lager.hent(lat, lon) }
            for s in lager.steder { await lager.hent(s.lat, s.lon) }
        }
    }

    // ── søket ───────────────────────────────────────────────────────────────

    private var sokefelt: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(Color.white.opacity(0.6))
            TextField("", text: $sok, prompt: Text("Søk etter et badested").foregroundStyle(Color.white.opacity(0.5)))
                .focused($sokFokus)
                .submitLabel(.search)
                .autocorrectionDisabled()
            if !sok.isEmpty {
                Button { sok = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.white.opacity(0.5)) }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Tøm søket")
            }
        }
        .font(.system(size: 17))
        .padding(.horizontal, 14)
        .frame(height: 46)
        .background(Color.white.opacity(0.1), in: Capsule())
    }

    @ViewBuilder
    private var sokeTreff: some View {
        if soker && treff.isEmpty {
            ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 20)
        } else if treff.isEmpty {
            Text("Ingen treff.").foregroundStyle(Color.white.opacity(0.6)).frame(maxWidth: .infinity).padding(.top, 20)
        } else {
            VStack(spacing: 0) {
                ForEach(Array(treff.enumerated()), id: \.element.id) { par in
                    let p: WxPlace = par.element
                    Button {
                        guard let lat = p.lat, let lon = p.lon else { return }
                        Haptics.shared.select()
                        let s: TVBadSted = TVBadSted(navn: p.name, omrade: p.region, lat: lat, lon: lon)
                        TVBadLager.delt.leggTil(s)
                        sok = ""
                        sokFokus = false
                        Task { await TVBadLager.delt.hent(lat, lon) }
                    } label: {
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.name).font(.system(size: 17, weight: .semibold))
                                if !p.region.isEmpty { Text(p.region).font(.system(size: 14)).foregroundStyle(Color.white.opacity(0.55)).lineLimit(1) }
                            }
                            Spacer(minLength: 8)
                            Image(systemName: "plus.circle.fill").font(.system(size: 22)).foregroundStyle(Color.white.opacity(0.85))
                        }
                        .padding(.horizontal, 18).padding(.vertical, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Legg til \(p.name) som badested")
                    if par.offset < treff.count - 1 { Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1) }
                }
            }
            .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }

    private func sokEtter(_ q: String) async {
        let t: String = q.trimmingCharacters(in: .whitespaces)
        guard t.count >= 2 else { treff = []; return }
        try? await Task.sleep(nanoseconds: 300_000_000)
        if Task.isCancelled { return }
        soker = true
        defer { soker = false }
        if case .hits(let liste) = await store.searchWeatherPlaces28(t) { treff = liste } else { treff = [] }
    }

    // ── radene ──────────────────────────────────────────────────────────────

    @ViewBuilder
    private func herListe(_ s: BadSvar) -> some View {
        let plasser: [Badeplass] = s.badeplasser ?? []
        if plasser.isEmpty && s.sjo == nil {
            rad(navn: "Ingen målinger i nærheten", under: "Søk etter et badested i nærheten.", temp: nil, siste: true)
        }
        ForEach(Array(plasser.enumerated()), id: \.element.id) { par in
            let b: Badeplass = par.element
            let avstand: String? = b.km.map { "\(String(format: "%.1f", $0).replacingOccurrences(of: ".", with: ",")) km unna" }
            rad(navn: b.navn, under: [avstand, TVBad.maalt(b.tid)].compactMap { $0 }.joined(separator: " · "), temp: b.temp,
                siste: s.sjo == nil && par.offset == plasser.count - 1)
        }
        if let sjo = s.sjo {
            rad(navn: "Sjøen", under: "Beregnet av \(sjo.kilde ?? "MET Norway")\(sjo.km.map { $0 >= 1 ? ", \(Int($0.rounded())) km unna" : "" } ?? "")",
                temp: sjo.temp, siste: true)
        }
    }

    private func mittSted(_ s: TVBadSted, siste: Bool) -> some View {
        let d: BadSvar? = TVBadLager.delt.data(s.lat, s.lon)
        let navnPaaPlass: String? = d?.badeplasser?.first.map { $0.navn }
        let under: String = d == nil ? "Henter …" : (TVBadArk.temp(d) == nil ? "Ingen målinger her" : (navnPaaPlass.map { "Målt ved \($0)" } ?? "Sjøen, beregnet"))
        return rad(navn: s.navn, under: under, temp: TVBadArk.temp(d), siste: siste)
            .contextMenu {
                Button(role: .destructive) { TVBadLager.delt.fjern(s) } label: { Label("Fjern badestedet", systemImage: "trash") }
            }
    }

    private func seksjon<Innhold: View>(_ tittel: String, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(tittel).font(.system(size: 22, weight: .bold))
            VStack(spacing: 0) { innhold() }
                .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }

    private func rad(navn: String, under: String?, temp: Double?, siste: Bool = false) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(navn).font(.system(size: 17, weight: .semibold)).lineLimit(1)
                    if let under, !under.isEmpty { Text(under).font(.system(size: 14)).foregroundStyle(Color.white.opacity(0.55)).lineLimit(2) }
                }
                Spacer(minLength: 8)
                if let temp {
                    Text(TVBad.grad(temp)).font(.system(size: 26, weight: .medium)).foregroundStyle(TVBad.farge(temp))
                }
            }
            .padding(.horizontal, 18).padding(.vertical, 14)
            if !siste { Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1) }
        }
        .accessibilityElement(children: .combine)
    }
}

extension TVBad {
    /// Blå når vannet er kaldt, turkis midt på, varm oransje når det er godt å bade.
    static func farge(_ t: Double) -> Color {
        if t < 12 { return Color(hex: "#7fb2ff") }
        if t < 18 { return Color(hex: "#5fd3dc") }
        return Color(hex: "#ffb05c")
    }
}
