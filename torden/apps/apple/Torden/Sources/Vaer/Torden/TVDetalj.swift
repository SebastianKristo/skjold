import SwiftUI

/* ---------------- Skjold Torden: detaljarket ----------------
   Fullskjermsark med lukkeknapp av glass og tittel med ikon. Ukelinja (dagtall, valgt dag er en fylt sirkel) og datoen,
   stor verdi, grafen for døgnet og en meny av glass for å bytte mellom Forhold, UV-indeks, Vind, Nedbør, Fuktighet,
   Sikt og Trykk. Under grafen kommer det som hører til målet: sammenligning med i går, nedbørtotaler, forklaringer. */

enum TVMaal: String, CaseIterable, Identifiable {
    case forhold, uv, vind, nedbor, fukt, sikt, trykk

    var id: String { rawValue }

    var navn: String {
        switch self {
        case .forhold: return "Forhold"
        case .uv: return "UV-indeks"
        case .vind: return "Vind"
        case .nedbor: return "Nedbør"
        case .fukt: return "Fuktighet"
        case .sikt: return "Sikt"
        case .trykk: return "Trykk"
        }
    }

    var ikon: String {
        switch self {
        case .forhold: return "cloud.sun.fill"
        case .uv: return "sun.max.fill"
        case .vind: return "wind"
        case .nedbor: return "drop.fill"
        case .fukt: return "humidity.fill"
        case .sikt: return "eye.fill"
        case .trykk: return "gauge.with.dots.needle.33percent"
        }
    }
}

/// Hvilket ark som er åpent fra en side.
enum TVArk: Identifiable {
    case detalj(TVMaal, Int, Bool)
    case maane
    case sol
    /// Dagsvisningen fra dagslista (indeksen til dagen du trykket på).
    case dagVarsel(Int)
    /// Luftkvaliteten (fra feltet).
    case luft
    /// Badetemperaturen (fra feltet).
    case bad
    /// Farevarslene, med varselet du trykket på øverst.
    case farevarsel(String)

    var id: String {
        switch self {
        case .detalj(let m, let d, let f): return "detalj-\(m.rawValue)-\(d)-\(f)"
        case .maane: return "maane"
        case .sol: return "sol"
        case .dagVarsel(let i): return "dagvarsel-\(i)"
        case .luft: return "luft"
        case .bad: return "bad"
        case .farevarsel(let id): return "farevarsel-\(id)"
        }
    }
}

struct TVDetaljArk: View {
    let w: WeatherFull
    @State var maal: TVMaal
    @State var dag: Int
    @State var foles: Bool
    /// Tiden du peker på i grafen (hold og dra). Nil ellers.
    @State private var pek: Date? = nil
    @Environment(\.dismiss) private var lukk

    init(w: WeatherFull, maal: TVMaal, dag: Int, foles: Bool = false) {
        self.w = w
        _maal = State(initialValue: maal)
        _dag = State(initialValue: Swift.max(0, Swift.min(dag, Swift.max(0, w.days.count - 1))))
        _foles = State(initialValue: foles)
    }

    var body: some View {
        VStack(spacing: 0) {
            topp
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    VStack(spacing: 8) {
                        TVUkeLinje(w: w, valgt: $dag)
                        Text(TVTid.langDato(dagNokkel)).font(.system(size: 19, weight: .semibold))
                    }
                    Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1)
                    verdiRad
                    graf
                    TVDetaljInnhold(w: w, maal: maal, dag: dagNokkel, dagIndeks: dag, foles: $foles)
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 40)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .foregroundStyle(Color.white)
        .background(Color(red: 0.11, green: 0.11, blue: 0.12).ignoresSafeArea())
        .environment(\.colorScheme, .dark)
        .animation(.easeInOut(duration: 0.2), value: maal)
        .animation(.easeInOut(duration: 0.2), value: dag)
        .onChange(of: pekTime?.tidspunkt) { _, ny in
            if ny != nil { Haptics.shared.select() }
        }
        .onChange(of: dag) { _, _ in pek = nil }
        .onChange(of: maal) { _, _ in pek = nil }
    }

    /// Timen nærmest der du peker i grafen.
    private var pekTime: WeatherFull.Hour? {
        guard let pek else { return nil }
        return w.timer(dag: dagNokkel).min(by: { abs($0.tidspunkt.timeIntervalSince(pek)) < abs($1.tidspunkt.timeIntervalSince(pek)) })
    }

    private var dagNokkel: String { w.dag(dag)?.date ?? w.iDag }

    private var topp: some View {
        ZStack {
            HStack(spacing: 8) {
                Image(systemName: maal.ikon).symbolRenderingMode(.multicolor)
                Text(maal.navn)
            }
            .font(.system(size: 19, weight: .bold))
            .accessibilityAddTraits(.isHeader)
            HStack {
                TVLukkKnapp { lukk() }
                Spacer()
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
    }

    /// Stor verdi til venstre og menyen av glass til høyre.
    private var verdiRad: some View {
        let peker: WeatherFull.Hour? = pekTime
        let v = peker.map { TVDetaljVerdi.time($0, maal: maal, foles: foles) } ?? TVDetaljVerdi.lag(w, maal: maal, dag: dagNokkel, foles: foles)
        return HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(v.verdi).font(.system(size: 46, weight: .medium)).lineLimit(1).minimumScaleFactor(0.6)
                    if let e = v.enhet { Text(e).font(.system(size: 26, weight: .semibold)).foregroundStyle(v.enhetDempet ? Color.white.opacity(0.5) : Color.white) }
                    if let i = v.ikon { Image(systemName: i).symbolRenderingMode(.multicolor).font(.system(size: 34)) }
                }
                Text(v.under).font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.white.opacity(0.55))
            }
            // Klokkeslettet for timen du peker på ligger over verdien uten å ta plass, så ingenting flytter seg.
            .overlay(alignment: .topLeading) {
                if let peker {
                    Text(TVTid.klokke(peker.tidspunkt)).font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.white.opacity(0.6))
                        .fixedSize()
                        .offset(y: -24)
                        .allowsHitTesting(false)
                }
            }
            Spacer(minLength: 8)
            maalMeny
        }
    }

    private var maalMeny: some View {
        Menu {
            Picker("Vis", selection: $maal) {
                ForEach(TVMaal.allCases) { m in
                    Label(m.navn, systemImage: m.ikon).tag(m)
                }
            }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: maal.ikon).symbolRenderingMode(.multicolor).font(.system(size: 17))
                Image(systemName: "chevron.down").font(.system(size: 14, weight: .bold))
            }
            .foregroundStyle(Color.white)
            .padding(.horizontal, 16)
            .frame(height: 44)
            .tordenGlass(Capsule(), interaktiv: true) { v in
                v.background(Color.white.opacity(0.14), in: Capsule())
            }
            .contentShape(Capsule())
        }
        .menuStyle(.button)
        .buttonStyle(.plain)
        .accessibilityLabel("Velg hva som vises, nå \(maal.navn)")
    }

    @ViewBuilder
    private var graf: some View {
        let timer: [WeatherFull.Hour] = w.timer(dag: dagNokkel)
        if timer.count < 2 {
            Text("Ingen timedata for denne dagen ennå.")
                .font(.system(size: 15)).foregroundStyle(Color.white.opacity(0.6))
                .frame(maxWidth: .infinity, minHeight: 120)
                .tvArkFlate()
        } else {
            TVDetaljGraf(w: w, maal: maal, timer: timer, dag: dagNokkel, foles: foles, pek: $pek)
        }
    }
}

/// Ukelinja: i går (dempet) og dagene vi har, med bokstav og dagtall. Valgt dag er en fylt sirkel.
struct TVUkeLinje: View {
    let w: WeatherFull
    @Binding var valgt: Int

    var body: some View {
        ScrollViewReader { leser in
            ScrollView(.horizontal) {
                HStack(spacing: 4) {
                    if let gaar = igaar {
                        celle(gaar, valgt: false, aktiv: false)
                    }
                    ForEach(Array(w.days.enumerated()), id: \.element.id) { par in
                        Button {
                            Haptics.shared.select()
                            valgt = par.offset
                        } label: {
                            celle(par.element.date, valgt: valgt == par.offset, aktiv: true)
                        }
                        .buttonStyle(.plain)
                        .id(par.offset)
                    }
                }
                .padding(.horizontal, 4)
            }
            .scrollIndicators(.hidden)
            .onAppear { leser.scrollTo(valgt, anchor: .center) }
        }
    }

    private var igaar: String? {
        guard let d = TVTid.dagStart(w.iDag) else { return nil }
        return TVTid.dagNokkel(d.addingTimeInterval(-86400 + 3600))
    }

    private func celle(_ dag: String, valgt: Bool, aktiv: Bool) -> some View {
        VStack(spacing: 8) {
            Text(WxFmt22.letter(dag)).font(.system(size: 14, weight: .bold))
            Text(WxFmt22.dayNum(dag))
                .font(.system(size: 21, weight: .semibold))
                .foregroundStyle(valgt ? Color.black : Color.white)
                .frame(width: 42, height: 42)
                .background { if valgt { Circle().fill(TVSymbol.regnBla) } }
        }
        .frame(width: 46)
        .opacity(aktiv ? 1 : 0.4)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(valgt ? .isSelected : [])
    }
}

/// Den store verdien øverst.
struct TVDetaljVerdi {
    var verdi: String
    var enhet: String? = nil
    var enhetDempet: Bool = false
    var ikon: String? = nil
    var under: String

    static func lag(_ w: WeatherFull, maal: TVMaal, dag: String, foles: Bool) -> TVDetaljVerdi {
        let iDag: Bool = dag == w.iDag
        let timer: [WeatherFull.Hour] = w.timer(dag: dag)
        let d: WeatherFull.Day? = w.days.first { $0.date == dag }
        let middag: WeatherFull.Hour? = timer.first(where: { $0.hourInt == 12 }) ?? timer.first
        let naa: WeatherFull.Hour? = iDag ? w.timeNaa : middag
        switch maal {
        case .forhold:
            if iDag {
                if foles { return TVDetaljVerdi(verdi: TVF.grad(w.feels), ikon: TVSymbol.navn(w.code, dag: w.isDay), under: "Faktisk: " + TVF.grad(w.temp)) }
                return TVDetaljVerdi(verdi: TVF.grad(w.temp), ikon: TVSymbol.navn(w.code, dag: w.isDay),
                                     under: "H:" + TVF.gradValgfri(w.hi) + " L:" + TVF.gradValgfri(w.lo))
            }
            let hi: Double = d?.hi ?? 0
            let lo: Double = d?.lo ?? 0
            return TVDetaljVerdi(verdi: TVF.grad(hi), ikon: TVSymbol.navn(d?.code ?? 2, dag: true), under: "L:" + TVF.grad(lo))
        case .uv:
            let v: Double = iDag ? w.uv : (d?.uvMax ?? timer.compactMap(\.uv).max() ?? 0)
            return TVDetaljVerdi(verdi: "\(Int(v.rounded()))", enhet: TVF.uvNiva(v), enhetDempet: true, under: iDag ? "UV-indeksen nå" : "Høyeste for dagen")
        case .vind:
            let v: Double = iDag ? w.wind : (timer.map(\.wind).max() ?? d?.windMax ?? 0)
            let r: Double? = iDag ? w.windDir : naa?.windDir
            let kast: Double = iDag ? w.gust : (timer.map(\.gust).max() ?? 0)
            return TVDetaljVerdi(verdi: TVF.vind(v), enhet: TVF.vindEnhet + (r.map { " " + TVF.retning($0) } ?? ""), enhetDempet: false,
                                 under: "Vindkast: " + TVF.vind(kast) + " " + TVF.vindEnhet)
        case .nedbor:
            if iDag {
                let s = w.sisteDogn
                if s.sno > s.regn { return TVDetaljVerdi(verdi: TVF.cm(s.sno), under: "Snø de siste 24 timene") }
                return TVDetaljVerdi(verdi: TVF.mm(s.regn + s.sno), under: "Nedbør de siste 24 timene")
            }
            let sum: Double = w.dagsNedbor(dag)
            return TVDetaljVerdi(verdi: TVF.mm(sum), under: "Ventet for dagen")
        case .fukt:
            let f: Double = iDag ? (w.humidity ?? naa?.fukt ?? 0) : snitt(timer.map(\.fukt))
            let dugg: Double = iDag ? (w.dew ?? TVF.duggpunkt(temp: w.temp, fukt: f)) : snitt(timer.map(\.duggpunkt))
            return TVDetaljVerdi(verdi: "\(Int(f.rounded())) %", under: "Duggpunkt: " + TVF.grad(dugg))
        case .sikt:
            let km: Double = iDag ? (w.visibility ?? naa?.visibility ?? 0) : snitt(timer.compactMap(\.visibility))
            return TVDetaljVerdi(verdi: TVF.sikt(km), under: TVF.siktTekst(km))
        case .trykk:
            let p: Double = iDag ? (w.pressure ?? naa?.pressure ?? 1013) : snitt(timer.compactMap(\.pressure))
            let trend: String = w.pressureTrend == "rising" ? "Stigende" : w.pressureTrend == "falling" ? "Synkende" : "Stabilt"
            return TVDetaljVerdi(verdi: "\(Int(p.rounded()))", enhet: "hPa", enhetDempet: true, under: iDag ? trend : "Snitt for dagen")
        }
    }

    /// Verdien for én time (når du peker i grafen).
    static func time(_ h: WeatherFull.Hour, maal: TVMaal, foles: Bool) -> TVDetaljVerdi {
        switch maal {
        case .forhold:
            return TVDetaljVerdi(verdi: TVF.grad(foles ? h.feels : h.temp), ikon: TVSymbol.navn(h.code, dag: h.isDay),
                                 under: foles ? "Faktisk: " + TVF.grad(h.temp) : "Føles som " + TVF.grad(h.feels))
        case .uv:
            let v: Double = h.uv ?? 0
            return TVDetaljVerdi(verdi: "\(Int(v.rounded()))", enhet: TVF.uvNiva(v), enhetDempet: true, under: "UV-indeks")
        case .vind:
            return TVDetaljVerdi(verdi: TVF.vind(h.wind), enhet: TVF.vindEnhet + (h.windDir.map { " " + TVF.retning($0) } ?? ""),
                                 under: "Vindkast: " + TVF.vind(h.gust) + " " + TVF.vindEnhet)
        case .nedbor:
            return TVDetaljVerdi(verdi: h.erSno ? TVF.cm(h.precip) : TVF.mm(h.precip), under: "Sjanse: " + TVF.prosent(h.precipProb))
        case .fukt:
            return TVDetaljVerdi(verdi: "\(Int(h.fukt.rounded())) %", under: "Duggpunkt: " + TVF.grad(h.duggpunkt))
        case .sikt:
            let km: Double = h.visibility ?? 0
            return TVDetaljVerdi(verdi: TVF.sikt(km), under: TVF.siktTekst(km))
        case .trykk:
            return TVDetaljVerdi(verdi: "\(Int((h.pressure ?? 1013).rounded()))", enhet: "hPa", enhetDempet: true, under: "Lufttrykk")
        }
    }

    static func snitt(_ v: [Double]) -> Double { v.isEmpty ? 0 : v.reduce(0, +) / Double(v.count) }
}

/// Grafen for målet og dagen.
struct TVDetaljGraf: View {
    let w: WeatherFull
    let maal: TVMaal
    let timer: [WeatherFull.Hour]
    let dag: String
    let foles: Bool
    @Binding var pek: Date?

    var body: some View {
        let start: Date = TVTid.dagStart(dag) ?? Date()
        let naa: Date? = dag == w.iDag ? Date() : nil
        Group {
            switch maal {
            case .forhold:
                let p: [TVGrafPunkt] = punkter { TVF.temp($0.temp) } ekstra: { TVF.temp($0.feels) }
                TVLinjeGraf(punkter: p, dagStart: start, naa: naa, domene: tempDomene(p), farge: TVSymbol.regnBla,
                            flate: foles ? [] : [TVSymbol.regnBla.opacity(0.45), Color(hex: "#1f4f8a").opacity(0.35)],
                            ekstraFarge: Color.white.opacity(foles ? 0.35 : 0),
                            visHL: true, ekstraForan: foles, topp: vaerIkoner, pek: $pek)
            case .uv:
                let p: [TVGrafPunkt] = punkter { $0.uv ?? 0 } ekstra: { _ in nil }
                TVLinjeGraf(punkter: p, dagStart: start, naa: naa, domene: 0...Swift.max(11, (p.map(\.verdi).max() ?? 0) + 1),
                            farge: Color(hex: "#e0d23a"), flate: [Color(hex: "#efa23a").opacity(0.45), Color(hex: "#3dc173").opacity(0.2)],
                            visHL: false, topp: vaerIkoner, pek: $pek)
            case .vind:
                let p: [TVGrafPunkt] = punkter { TVF.vindVerdi($0.wind) } ekstra: { TVF.vindVerdi($0.gust) }
                let maks: Double = Swift.max(5, (p.compactMap(\.ekstra).max() ?? 0) * 1.2)
                TVLinjeGraf(punkter: p, dagStart: start, naa: naa, domene: 0...maks, farge: TVSymbol.vindTurkis,
                            flate: [TVSymbol.vindTurkis.opacity(0.45), TVSymbol.vindTurkis.opacity(0.15)],
                            ekstraFarge: TVSymbol.vindTurkis.opacity(0.4), topp: vindPiler, pek: $pek)
            case .nedbor:
                let p: [TVGrafPunkt] = timer.enumerated().map { TVGrafPunkt(id: $0.offset, tid: $0.element.tidspunkt, verdi: $0.element.precip, sno: $0.element.erSno) }
                TVSoyleGraf(punkter: p, dagStart: start, naa: naa, pek: $pek)
            case .fukt:
                let p: [TVGrafPunkt] = punkter { $0.fukt } ekstra: { _ in nil }
                TVLinjeGraf(punkter: p, dagStart: start, naa: naa, domene: 0...100, farge: TVSymbol.lilla,
                            flate: [TVSymbol.lilla.opacity(0.5), Color(hex: "#1f6fb0").opacity(0.45), Color(hex: "#2f8f4f").opacity(0.45)],
                            topp: snittEtiketter(p, format: { "\(Int($0.rounded())) %" }), aksetekst: { "\(Int($0)) %" }, pek: $pek)
            case .sikt:
                let p: [TVGrafPunkt] = punkter { $0.visibility ?? 0 } ekstra: { _ in nil }
                TVLinjeGraf(punkter: p, dagStart: start, naa: naa, domene: 0...Swift.max(10, (p.map(\.verdi).max() ?? 0) * 1.1),
                            farge: Color.white.opacity(0.9), flate: [Color.white.opacity(0.25), Color.white.opacity(0.05)],
                            topp: vaerIkoner, aksetekst: { "\(Int($0)) km" }, pek: $pek)
            case .trykk:
                let p: [TVGrafPunkt] = punkter { $0.pressure ?? 1013 } ekstra: { _ in nil }
                let lo: Double = (p.map(\.verdi).min() ?? 1000) - 4
                let hi: Double = (p.map(\.verdi).max() ?? 1020) + 4
                TVLinjeGraf(punkter: p, dagStart: start, naa: naa, domene: lo...hi, farge: Color(hex: "#9fb4d0"),
                            flate: [Color(hex: "#9fb4d0").opacity(0.35), Color(hex: "#9fb4d0").opacity(0.05)],
                            topp: snittEtiketter(p, format: { "\(Int($0.rounded()))" }), pek: $pek)
            }
        }
        .padding(.top, 4)
    }

    private func punkter(_ verdi: (WeatherFull.Hour) -> Double, ekstra: (WeatherFull.Hour) -> Double?) -> [TVGrafPunkt] {
        var ut: [TVGrafPunkt] = []
        for (i, h) in timer.enumerated() {
            ut.append(TVGrafPunkt(id: i, tid: h.tidspunkt, verdi: verdi(h), ekstra: ekstra(h)))
        }
        return ut
    }

    private func tempDomene(_ p: [TVGrafPunkt]) -> ClosedRange<Double> {
        let alle: [Double] = p.map(\.verdi) + p.compactMap(\.ekstra)
        let lo: Double = ((alle.min() ?? 0) - 3) / 3
        let hi: Double = ((alle.max() ?? 10) + 3) / 3
        return (lo.rounded(.down) * 3)...(hi.rounded(.up) * 3)
    }

    /// Værikon annenhver time.
    private var vaerIkoner: [TVToppEtikett] {
        timer.filter { $0.hourInt % 2 == 0 }.map { h in
            TVToppEtikett(tid: h.tidspunkt.addingTimeInterval(1800), ikon: TVSymbol.navn(h.code, dag: h.isDay))
        }
    }

    /// Piler for vindretningen annenhver time (pila peker dit vinden blåser).
    private var vindPiler: [TVToppEtikett] {
        timer.filter { $0.hourInt % 2 == 0 }.map { h in
            TVToppEtikett(tid: h.tidspunkt.addingTimeInterval(1800), ikon: h.windDir == nil ? "circle.fill" : "arrow.up", rotasjon: (h.windDir ?? 0) + 180)
        }
    }

    /// Snittet for hver sjette time.
    private func snittEtiketter(_ p: [TVGrafPunkt], format: (Double) -> String) -> [TVToppEtikett] {
        guard let start = TVTid.dagStart(dag) else { return [] }
        var ut: [TVToppEtikett] = []
        for blokk in 0..<4 {
            let fra: Date = start.addingTimeInterval(Double(blokk) * 6 * 3600)
            let til: Date = fra.addingTimeInterval(6 * 3600)
            let verdier: [Double] = p.filter { $0.tid >= fra && $0.tid < til }.map(\.verdi)
            if verdier.isEmpty { continue }
            ut.append(TVToppEtikett(tid: fra.addingTimeInterval(3 * 3600), tekst: format(TVDetaljVerdi.snitt(verdier))))
        }
        return ut
    }
}
