import SwiftUI

/* ---------------- Skjold Torden: dagsvisningen ----------------
   Åpnes når du trykker på en dag i dagslista. Ett kort per dag, og arket ruller til dagen du trykket på. Hvert kort
   viser døgnet i fire bolker på seks timer (00–06, 06–12, 12–18, 18–00) med symbol, høyeste temperatur, nedbør og
   vind (snitt og kast) med en pil for retningen. «Detaljer» bytter bolkene ut med én rad per time. */

/// Én rad i dagsvisningen: en bolk på seks timer, eller én time.
struct TVDagRad: Identifiable {
    let id: String
    let etikett: String
    let kode: Int
    let erDag: Bool
    /// Høyeste temperatur (°C).
    let temp: Double
    /// Nedbør i sum (mm).
    let mm: Double
    /// Snittvind (m/s).
    let vind: Double
    /// Sterkeste kast (m/s).
    let kast: Double
    /// Retningen vinden kommer fra (grader), om den finnes.
    let retning: Double?
}

/// Regner ut radene for en dag.
enum TVDagRegning {
    /// Timene for dagen. I dag hoppes timene som er over.
    static func timer(_ w: WeatherFull, dag: String) -> [WeatherFull.Hour] {
        let alle: [WeatherFull.Hour] = w.timer(dag: dag)
        if dag != w.iDag { return alle }
        let naa: Date = Date()
        return alle.filter { $0.date.addingTimeInterval(3600) > naa }
    }

    /// De fire bolkene på seks timer. Bolker uten timer er med ikke.
    static func bolker(_ timer: [WeatherFull.Hour]) -> [TVDagRad] {
        let etiketter: [String] = ["00–06", "06–12", "12–18", "18–00"]
        var rader: [TVDagRad] = []
        for b in 0..<4 {
            let del: [WeatherFull.Hour] = timer.filter { $0.hourInt / 6 == b }
            if del.isEmpty { continue }
            if let r = rad(del, id: "bolk-\(b)", etikett: etiketter[b]) {
                rader.append(r)
            }
        }
        return rader
    }

    /// Én rad per time.
    static func timeRader(_ timer: [WeatherFull.Hour]) -> [TVDagRad] {
        var rader: [TVDagRad] = []
        for h in timer {
            if let r = rad([h], id: "time-" + h.t, etikett: h.hour) {
                rader.append(r)
            }
        }
        return rader
    }

    /// Lager en rad av timene: symbolet til den mest alvorlige timen (ellers den midterste), høyeste temperatur,
    /// sum nedbør, snittvind og sterkeste kast.
    static func rad(_ del: [WeatherFull.Hour], id: String, etikett: String) -> TVDagRad? {
        guard !del.isEmpty else { return nil }
        let midt: WeatherFull.Hour = del[del.count / 2]
        var valgt: WeatherFull.Hour = midt
        for h in del where h.code > valgt.code && h.code >= 45 {
            valgt = h
        }
        var maksTemp: Double = del[0].temp
        var sumMm: Double = 0
        var sumVind: Double = 0
        var maksKast: Double = 0
        for h in del {
            maksTemp = Swift.max(maksTemp, h.temp)
            sumMm += h.precip
            sumVind += h.wind
            maksKast = Swift.max(maksKast, Swift.max(h.gust, h.wind))
        }
        let snitt: Double = sumVind / Double(del.count)
        return TVDagRad(id: id, etikett: etikett, kode: valgt.code, erDag: midt.isDay, temp: maksTemp, mm: sumMm,
                        vind: snitt, kast: maksKast, retning: snittRetning(del))
    }

    /// Snittet av vindretningene (som vektorer, så 350° og 10° blir 0°).
    static func snittRetning(_ del: [WeatherFull.Hour]) -> Double? {
        var x: Double = 0
        var y: Double = 0
        var n: Int = 0
        for h in del {
            guard let d = h.windDir else { continue }
            let r: Double = d * Double.pi / 180.0
            x += sin(r)
            y += cos(r)
            n += 1
        }
        if n == 0 { return nil }
        var g: Double = atan2(x, y) * 180.0 / Double.pi
        if g < 0 { g += 360.0 }
        return g
    }

    /// Hele dagen som én rad (for dager uten timevarsel).
    static func dagsRad(_ d: WeatherFull.Day) -> TVDagRad {
        TVDagRad(id: "dag-" + d.date, etikett: "Døgn", kode: d.code, erDag: true, temp: d.hi, mm: d.precipSum,
                 vind: d.windMax, kast: d.windMax, retning: nil)
    }

    /// «Onsdag 16. desember» (uten år).
    static func tittel(_ dag: String) -> String {
        guard let d = TVTid.dagStart(dag) else { return TVTid.langDato(dag) }
        let s: String = TVTid.tekst(d, "EEEE d. MMMM")
        return s.prefix(1).uppercased() + String(s.dropFirst())
    }
}

struct TVDagVarselArk: View {
    let w: WeatherFull
    let startDag: Int
    @Environment(\.dismiss) private var lukk

    var body: some View {
        VStack(spacing: 0) {
            topp
            ScrollViewReader { leser in
                ScrollView {
                    VStack(spacing: 16) {
                        ForEach(w.days) { d in
                            TVDagKort(w: w, dag: d)
                                .id(d.date)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 6)
                    .padding(.bottom, 40)
                    .frame(maxWidth: 720)
                    .frame(maxWidth: .infinity)
                }
                .scrollIndicators(.hidden)
                .onAppear { rullTilStart(leser) }
            }
        }
        .foregroundStyle(Color.white)
        .background(bakgrunn.ignoresSafeArea())
        .environment(\.colorScheme, .dark)
    }

    /// Mørk blå bakgrunn, litt lysere øverst.
    private var bakgrunn: LinearGradient {
        LinearGradient(colors: [Color(red: 0.07, green: 0.12, blue: 0.23), Color(red: 0.03, green: 0.05, blue: 0.12)],
                       startPoint: .top, endPoint: .bottom)
    }

    private var topp: some View {
        ZStack {
            Text(w.placeName)
                .font(.system(size: 19, weight: .bold))
                .lineLimit(1)
                .padding(.horizontal, 56)
                .accessibilityAddTraits(.isHeader)
            HStack {
                TVLukkKnapp { lukk() }
                Spacer()
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
    }

    private func rullTilStart(_ leser: ScrollViewProxy) {
        guard let d = w.dag(startDag), startDag > 0 else { return }
        let id: String = d.date
        DispatchQueue.main.async {
            leser.scrollTo(id, anchor: .top)
        }
    }
}

/// Kortet for én dag.
struct TVDagKort: View {
    let w: WeatherFull
    let dag: WeatherFull.Day
    @State private var detaljer: Bool = false

    var body: some View {
        let timer: [WeatherFull.Hour] = TVDagRegning.timer(w, dag: dag.date)
        let rader: [TVDagRad] = lagRader(timer)
        VStack(alignment: .leading, spacing: 0) {
            Text(TVDagRegning.tittel(dag.date))
                .font(.system(size: 20, weight: .bold))
                .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 8)
                .accessibilityAddTraits(.isHeader)
            hoder
            skillelinje
            ForEach(rader) { r in
                TVDagRadVisning(rad: r)
                    .padding(.horizontal, 16)
                skillelinje
            }
            if rader.isEmpty {
                Text("Resten av dagen er over.")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color.white.opacity(0.55))
                    .padding(.horizontal, 16)
                    .frame(minHeight: 48)
            }
            if !timer.isEmpty {
                detaljKnapp
            }
        }
        .padding(.bottom, timer.isEmpty ? 6 : 0)
        .tvKort()
    }

    private func lagRader(_ timer: [WeatherFull.Hour]) -> [TVDagRad] {
        if timer.isEmpty {
            // Ingen timevarsel: i dag er døgnet over, ellers bare dagstall fra serveren.
            if dag.date == w.iDag { return [] }
            return [TVDagRegning.dagsRad(dag)]
        }
        if detaljer { return TVDagRegning.timeRader(timer) }
        return TVDagRegning.bolker(timer)
    }

    private var skillelinje: some View {
        Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1).padding(.horizontal, 16)
    }

    /// Kolonnehodene i dempet tekst.
    private var hoder: some View {
        HStack(spacing: 8) {
            Text("Tid").frame(width: TVDagKolonne.tid, alignment: .leading)
            Color.clear.frame(width: TVDagKolonne.ikon, height: 1)
            Spacer(minLength: 0)
            Text(TVF.tempEnhet).frame(width: TVDagKolonne.temp, alignment: .trailing)
            Text("mm").frame(width: TVDagKolonne.mm, alignment: .trailing)
            Text(TVF.vindEnhet).frame(width: TVDagKolonne.vind, alignment: .trailing)
        }
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(Color.white.opacity(0.5))
        .padding(.horizontal, 16)
        .padding(.bottom, 6)
        .accessibilityHidden(true)
    }

    private var detaljKnapp: some View {
        Button {
            Haptics.shared.tap()
            withAnimation(.spring(response: 0.4, dampingFraction: 0.86)) { detaljer.toggle() }
        } label: {
            HStack(spacing: 8) {
                Text("Detaljer").font(.system(size: 16, weight: .semibold))
                Image(systemName: "chevron.down")
                    .font(.system(size: 13, weight: .bold))
                    .rotationEffect(.degrees(detaljer ? 180 : 0))
            }
            .foregroundStyle(Color.white.opacity(0.75))
            .frame(maxWidth: .infinity)
            .frame(minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(detaljer ? "Skjul timene" : "Vis time for time")
    }
}

/// Breddene på kolonnene (like i hodet og radene).
enum TVDagKolonne {
    static let tid: CGFloat = 58
    static let ikon: CGFloat = 36
    static let temp: CGFloat = 52
    static let mm: CGFloat = 50
    static let vind: CGFloat = 86
}

/// Én rad: tid, symbol, temperatur, nedbør og vind med pil.
struct TVDagRadVisning: View {
    let rad: TVDagRad

    private static let varm: Color = Color(red: 1, green: 0.55, blue: 0.25)

    var body: some View {
        HStack(spacing: 8) {
            Text(rad.etikett)
                .font(.system(size: 17, weight: .semibold))
                .monospacedDigit()
                .frame(width: TVDagKolonne.tid, alignment: .leading)
            Image(systemName: TVSymbol.navn(rad.kode, dag: rad.erDag))
                .symbolRenderingMode(.multicolor)
                .font(.system(size: 22))
                .frame(width: TVDagKolonne.ikon)
            Spacer(minLength: 0)
            Text(TVF.grad(rad.temp))
                .font(.system(size: 18, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(tempFarge)
                .frame(width: TVDagKolonne.temp, alignment: .trailing)
            Text(mmTekst)
                .font(.system(size: 17, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(TVSymbol.regnBla)
                .frame(width: TVDagKolonne.mm, alignment: .trailing)
            vindVisning
                .frame(width: TVDagKolonne.vind, alignment: .trailing)
        }
        .frame(minHeight: 48)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(lesetekst)
    }

    private var tempFarge: Color {
        rad.temp >= 0 ? TVDagRadVisning.varm : TVSymbol.regnBla
    }

    /// Tom når det ikke kommer nedbør.
    private var mmTekst: String {
        if rad.mm < 0.05 { return "" }
        return WxFmt22.f1(rad.mm)
    }

    private var vindTekst: String {
        TVF.vind(rad.vind) + " (" + TVF.vind(rad.kast) + ")"
    }

    private var vindVisning: some View {
        HStack(spacing: 5) {
            Text(vindTekst)
                .font(.system(size: 16, weight: .semibold))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            if let r = rad.retning {
                // Retningen er der vinden kommer fra, så pila snus 180°.
                Image(systemName: "arrow.up")
                    .font(.system(size: 13, weight: .bold))
                    .rotationEffect(.degrees(r + 180.0))
                    .foregroundStyle(Color.white.opacity(0.8))
            }
        }
    }

    private var lesetekst: String {
        var s: String = rad.etikett + ". " + WxFmt22.desc(rad.kode) + ". " + TVF.grad(rad.temp)
        if rad.mm >= 0.05 { s += ". " + TVF.mm(rad.mm) }
        s += ". Vind " + TVF.vind(rad.vind) + " " + TVF.vindEnhet + ", kast " + TVF.vind(rad.kast)
        if let r = rad.retning { s += ", fra " + TVF.retningOrd(r) }
        return s
    }
}
