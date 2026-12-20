import SwiftUI
import MapKit

/* ---------------- Skjold Torden: værkartet i fullskjerm ----------------
   Bygger på TordenVaerkart.swift: Apple Kart med Tordens egne værlag fra /api/kart (modelldata fra Open-Meteo).
   Lukkeknapp av glass øverst til venstre, lag- og posisjonsknapper i en glasskapsel til høyre, fargeforklaring for
   nedbøren og en tidslinje av glass nederst med avspilling, 1t/12t og glidebryter. Med timer=12 sender serveren de
   neste timene per punkt i samme kall, så tidslinja trenger ikke flere kall. */

struct TVKartTime: Decodable {
    var tid: Double
    var temp: Double?
    var nedbor: Double?
    var vind: Double?
    var retning: Double?
    var sky: Double?

    enum CodingKeys: String, CodingKey {
        case tid, temp, vind, retning, sky
        case nedbor = "nedbør"
    }
}

struct TVKartPunkt: Decodable, Identifiable {
    var lat: Double
    var lon: Double
    var temp: Double?
    var nedbor: Double?
    var vind: Double?
    var retning: Double?
    var sky: Double?
    var timer: [TVKartTime]?
    var id: String { "\(lat),\(lon)" }

    enum CodingKeys: String, CodingKey {
        case lat, lon, temp, vind, retning, sky, timer
        case nedbor = "nedbør"
    }

    /// Verdiene ved steg `t` (timer fra nå, kan være brøk: 1t-visningen glir mellom timene).
    func ved(_ t: Double) -> TVKartTime {
        let naa: TVKartTime = TVKartTime(tid: 0, temp: temp, nedbor: nedbor, vind: vind, retning: retning, sky: sky)
        guard let timer, !timer.isEmpty, t > 0 else { return naa }
        let i: Int = Swift.min(timer.count - 1, Int(t.rounded(.down)))
        let j: Int = Swift.min(timer.count - 1, i + 1)
        let f: Double = t - Double(i)
        let a: TVKartTime = i == 0 ? naa : timer[i]
        let b: TVKartTime = timer[j]
        func blend(_ x: Double?, _ y: Double?) -> Double? {
            guard let x else { return y }
            guard let y else { return x }
            return x + (y - x) * f
        }
        return TVKartTime(tid: 0, temp: blend(a.temp, b.temp), nedbor: blend(a.nedbor, b.nedbor), vind: blend(a.vind, b.vind),
                          retning: b.retning ?? a.retning, sky: blend(a.sky, b.sky))
    }
}

struct TVKartSvar: Decodable { var punkter: [TVKartPunkt]? }

/// Lagene i kartet.
enum TVKartLag: String, CaseIterable, Identifiable {
    case nedbor, temperatur, vind, skyer
    var id: String { rawValue }
    var navn: String {
        switch self {
        case .nedbor: return "Nedbør"
        case .temperatur: return "Temperatur"
        case .vind: return "Vind"
        case .skyer: return "Skyer"
        }
    }
    var ikon: String {
        switch self {
        case .nedbor: return "umbrella.fill"
        case .temperatur: return "thermometer.medium"
        case .vind: return "wind"
        case .skyer: return "cloud.fill"
        }
    }
}

/// Fargene for nedbøren: lett (blå), moderat (lilla), kraftig (gul), ekstrem (hvit-gul).
enum TVNedborFarge {
    static let stopp: [Color] = [Color(hex: "#2f7cf6"), Color(hex: "#8a4cf0"), Color(hex: "#e04bd0"), Color(hex: "#f5d84b"), Color(hex: "#fff6c4")]

    static func farge(_ mm: Double) -> Color {
        if mm < 0.5 { return stopp[0] }
        if mm < 2.5 { return stopp[1] }
        if mm < 5 { return stopp[2] }
        if mm < 10 { return stopp[3] }
        return stopp[4]
    }
}

struct TVKart: View {
    let navn: String
    let lat: Double
    let lon: Double
    let w: WeatherFull?
    @Environment(\.dismiss) private var lukk
    @Environment(TordenStore.self) private var torden
    @Environment(\.accessibilityReduceMotion) private var rolig
    @State private var posisjon: MapCameraPosition = .automatic
    @State private var punkter: [TVKartPunkt] = []
    @AppStorage("torden.kart.lag") private var lag: TVKartLag = .nedbor
    /// Timer fra nå (0 = nå).
    @State private var steg: Double = 0
    @State private var spiller: Bool = false
    /// «1t» glir i ti minutters steg den neste timen, «12t» viser time for time.
    @State private var omfang: String = "12t"
    @State private var henter: Task<Void, Never>?
    /// Der du er, når du har trykket på posisjonsknappen (nil før det, eller hvis posisjonen ikke er tillatt).
    @State private var minPos: CLLocationCoordinate2D?
    @State private var finner: Bool = false

    private var maks: Double { omfang == "1t" ? 1 : 12 }
    private var trinn: Double { omfang == "1t" ? 1.0 / 6.0 : 1 }

    var body: some View {
        ZStack {
            Color(hex: "#0d1520").ignoresSafeArea()
            kart.ignoresSafeArea()
            VStack(spacing: 0) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 12) {
                        TVLukkKnapp { lukk() }
                        forklaring
                    }
                    Spacer()
                    knapper
                }
                .padding(.horizontal, 16).padding(.top, 8)
                Spacer()
                tidslinje.padding(.horizontal, 16).padding(.bottom, 12)
            }
        }
        .environment(\.colorScheme, .dark)
        // Meldingene vises over kartet (laget på sidene ligger under dette arket).
        .overlay(alignment: .top) { TVToastLag().padding(.top, 60) }
        .task(id: spiller) { await spill() }
        .onAppear { tilStedet() }
    }

    private var kart: some View {
        Map(position: $posisjon) {
            ForEach(punkter) { p in
                Annotation("", coordinate: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon), anchor: .center) {
                    TVKartMerke(verdi: p.ved(steg), lag: lag)
                }
            }
            if let m = minPos {
                Annotation("Min posisjon", coordinate: m, anchor: .center) {
                    Circle().fill(Color(hex: "#3B8CFF")).frame(width: 16, height: 16)
                        .overlay(Circle().stroke(Color.white, lineWidth: 3))
                        .accessibilityLabel("Min posisjon")
                }
            }
            Annotation(navn, coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lon), anchor: .bottom) {
                VStack(spacing: 2) {
                    if let w {
                        VStack(spacing: 0) {
                            Text(TVF.grad(w.temp)).font(.system(size: 20, weight: .bold))
                            Image(systemName: TVSymbol.navn(w.code, dag: w.isDay)).symbolRenderingMode(.multicolor).font(.system(size: 16))
                        }
                        .foregroundStyle(Color.white)
                        .frame(width: 62, height: 62)
                        .background(Circle().fill(Color(hex: "#1d2633")))
                        .overlay(Circle().stroke(Color.white.opacity(0.3), lineWidth: 1))
                    }
                    Circle().fill(Color.white).frame(width: 8, height: 8)
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, pointsOfInterest: .excludingAll))
        .onMapCameraChange(frequency: .onEnd) { ctx in hent(ctx.region) }
    }

    /// Fargeforklaringen for laget.
    @ViewBuilder
    private var forklaring: some View {
        if lag == .nedbor {
            VStack(alignment: .leading, spacing: 8) {
                Text("Nedbør").font(.system(size: 16, weight: .bold))
                HStack(alignment: .top, spacing: 8) {
                    Capsule().fill(LinearGradient(colors: TVNedborFarge.stopp.reversed(), startPoint: .top, endPoint: .bottom))
                        .frame(width: 5, height: 108)
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach(["Ekstrem", "Kraftig", "Moderat", "Lett"], id: \.self) { t in
                            Text(t).font(.system(size: 15, weight: .medium)).foregroundStyle(Color.white.opacity(0.7)).frame(height: 27, alignment: .leading)
                        }
                    }
                }
            }
            .padding(12)
            .background(Color.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .accessibilityElement(children: .combine)
        }
    }

    /// Lag og posisjon i en glasskapsel.
    private var knapper: some View {
        VStack(spacing: 0) {
            Menu {
                Picker("Kartlag", selection: $lag) {
                    ForEach(TVKartLag.allCases) { l in Label(l.navn, systemImage: l.ikon).tag(l) }
                }
            } label: {
                Image(systemName: "square.3.layers.3d").font(.system(size: 19, weight: .semibold))
                    .frame(width: 50, height: 50).contentShape(Rectangle())
            }
            .accessibilityLabel("Kartlag")
            Rectangle().fill(Color.white.opacity(0.18)).frame(width: 28, height: 1)
            Button {
                Haptics.shared.tap()
                tilMeg()
            } label: {
                Group {
                    if finner {
                        ProgressView().tint(Color.white)
                    } else {
                        Image(systemName: minPos == nil ? "location" : "location.fill").font(.system(size: 19, weight: .semibold))
                    }
                }
                .frame(width: 50, height: 50).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(finner)
            .accessibilityLabel("Min posisjon")
            .accessibilityHint("Viser kartet der du er. Uten tilgang til posisjonen går kartet til stedet.")
        }
        .foregroundStyle(Color.white)
        .tordenGlass(Capsule(), interaktiv: true) { v in
            v.background(.ultraThinMaterial, in: Capsule())
        }
    }

    /// Tidslinja av glass: avspilling, tiden, 1t/12t og glidebryteren.
    private var tidslinje: some View {
        let tid: Date = Date().addingTimeInterval(steg * 3600)
        return VStack(spacing: 10) {
            HStack(spacing: 12) {
                Button {
                    Haptics.shared.tap()
                    if !spiller && steg >= maks { steg = 0 }
                    spiller.toggle()
                } label: {
                    Image(systemName: spiller ? "pause.fill" : "play.fill").font(.system(size: 18, weight: .bold))
                        .frame(width: 44, height: 44)
                        .background(Color.white.opacity(0.16), in: Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(spiller ? "Pause" : "Spill av")
                VStack(alignment: .leading, spacing: 0) {
                    Text(steg == 0 ? "Nå" : "Varsel").font(.system(size: 18, weight: .bold))
                    Text(TVTid.tekst(tid, "EEEE HH:mm").capitalized).font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.white.opacity(0.6))
                }
                Spacer(minLength: 4)
                Picker("Tidsrom", selection: $omfang) {
                    Text("1t").tag("1t")
                    Text("12t").tag("12t")
                }
                .pickerStyle(.segmented)
                .frame(width: 110)
                .onChange(of: omfang) { _, _ in
                    spiller = false
                    steg = 0
                }
            }
            Slider(value: $steg, in: 0...maks, step: trinn) { Text("Tid") }
                .tint(Color.white)
                .onChange(of: steg) { gammel, ny in
                    if !spiller && Int(gammel) != Int(ny) { Haptics.shared.select() }
                }
            HStack {
                Text("Nå")
                Spacer()
                Text(TVTid.klokke(Date().addingTimeInterval(maks / 2 * 3600)))
                Spacer()
                Text(TVTid.klokke(Date().addingTimeInterval(maks * 3600)))
            }
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(Color.white.opacity(0.6))
        }
        .padding(16)
        .frame(maxWidth: 560)
        .tordenGlass(RoundedRectangle(cornerRadius: 28, style: .continuous)) { v in
            v.background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        }
    }

    private func spill() async {
        guard spiller else { return }
        while spiller && !Task.isCancelled {
            try? await Task.sleep(nanoseconds: rolig ? 900_000_000 : 450_000_000)
            if Task.isCancelled || !spiller { return }
            if steg + trinn > maks + 0.0001 {
                spiller = false
                return
            }
            withAnimation(.linear(duration: 0.3)) { steg = Swift.min(maks, steg + trinn) }
        }
    }

    /// Posisjonsknappen: kartet går dit du er. Får appen ikke posisjonen (ikke tillatt eller feil), går kartet til
    /// stedet du ser været for, som før.
    private func tilMeg() {
        finner = true
        Task {
            let l: CLLocation? = await Posisjon.delt.hent()
            finner = false
            withAnimation(rolig ? nil : .easeInOut(duration: 0.6)) {
                if let c = l?.coordinate {
                    minPos = c
                    posisjon = .region(MKCoordinateRegion(center: c, span: MKCoordinateSpan(latitudeDelta: 1.2, longitudeDelta: 1.6)))
                } else {
                    torden.vis(Posisjon.delt.tillatt ? "Fikk ikke posisjonen din. Viser stedet." : "Torden har ikke lov til å se posisjonen. Slå det på i Innstillinger.")
                    tilStedet()
                }
            }
        }
    }

    private func tilStedet() {
        posisjon = .region(MKCoordinateRegion(center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
                                              span: MKCoordinateSpan(latitudeDelta: 5, longitudeDelta: 7)))
    }

    private func hent(_ r: MKCoordinateRegion) {
        henter?.cancel()
        henter = Task {
            try? await Task.sleep(nanoseconds: 350_000_000)
            if Task.isCancelled { return }
            let halvLat: Double = Swift.min(r.span.latitudeDelta, 30) / 2
            let halvLon: Double = Swift.min(r.span.longitudeDelta, 60) / 2
            let nord: Double = Swift.min(r.center.latitude + halvLat, 85)
            let sor: Double = Swift.max(r.center.latitude - halvLat, -85)
            let ost: Double = Swift.min(r.center.longitude + halvLon, 180)
            let vest: Double = Swift.max(r.center.longitude - halvLon, -180)
            let q: [String: String] = ["nord": String(format: "%.3f", nord), "sor": String(format: "%.3f", sor),
                                       "ost": String(format: "%.3f", ost), "vest": String(format: "%.3f", vest), "timer": "12"]
            if let s: TVKartSvar = try? await TordenAPI.hent("/api/kart", q), !Task.isCancelled {
                punkter = s.punkter ?? []
            }
        }
    }
}

/// Et punkt i kartet: en myk farget flekk for nedbør og skyer, tall for temperatur og pil for vind.
struct TVKartMerke: View {
    let verdi: TVKartTime
    let lag: TVKartLag

    var body: some View {
        switch lag {
        case .nedbor:
            let mm: Double = verdi.nedbor ?? 0
            if mm >= 0.1 {
                Circle()
                    .fill(TVNedborFarge.farge(mm).opacity(0.55))
                    .frame(width: 70, height: 70)
                    .blur(radius: 14)
                    .allowsHitTesting(false)
            }
        case .skyer:
            let sky: Double = verdi.sky ?? 0
            if sky > 20 {
                Circle().fill(Color.white.opacity(sky / 100 * 0.45)).frame(width: 80, height: 80).blur(radius: 18).allowsHitTesting(false)
            }
        case .temperatur:
            if let t = verdi.temp {
                Text(TVF.grad(t))
                    .font(.system(size: 13, weight: .bold)).foregroundStyle(Color.black.opacity(0.8))
                    .padding(.horizontal, 7).padding(.vertical, 3)
                    .background(TVTempFarge.farge(t), in: Capsule())
            }
        case .vind:
            if let v = verdi.vind {
                VStack(spacing: 1) {
                    Image(systemName: "location.north.fill")
                        .font(.system(size: 12))
                        .rotationEffect(.degrees((verdi.retning ?? 0) + 180))
                    Text(TVF.vind(v)).font(.system(size: 11, weight: .bold))
                }
                .foregroundStyle(Color.white)
                .padding(5)
                .background(Circle().fill(TVSymbol.vindTurkis.opacity(0.55)))
            }
        }
    }
}
