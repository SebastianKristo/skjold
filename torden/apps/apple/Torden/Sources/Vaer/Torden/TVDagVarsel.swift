import SwiftUI
import Charts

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
    /// Nedbør i sum (mm vann).
    let mm: Double
    /// Delen av nedbøren som er snø (mm vann). Er det mest snø, vises nedbøren i cm.
    var sno: Double = 0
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
        return alle.filter { $0.tidspunkt.addingTimeInterval(3600) > naa }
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
        var sumSno: Double = 0
        var sumVind: Double = 0
        var maksKast: Double = 0
        for h in del {
            maksTemp = Swift.max(maksTemp, h.temp)
            sumMm += h.precip
            if h.erSno { sumSno += h.precip }
            sumVind += h.wind
            maksKast = Swift.max(maksKast, Swift.max(h.gust, h.wind))
        }
        let snitt: Double = sumVind / Double(del.count)
        return TVDagRad(id: id, etikett: etikett, kode: valgt.code, erDag: midt.isDay, temp: maksTemp, mm: sumMm,
                        sno: sumSno, vind: snitt, kast: maksKast, retning: snittRetning(del))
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
                 sno: (d.code >= 71 && d.code <= 77) || d.code == 85 || d.code == 86 ? d.precipSum : 0, vind: d.windMax, kast: d.windMax, retning: nil)
    }

    /// «Onsdag 16. desember» (uten år).
    static func tittel(_ dag: String) -> String {
        guard let d = TVTid.dagStart(dag) else { return TVTid.langDato(dag) }
        let s: String = TVTid.tekst(d, "EEEE d. MMMM")
        return s.prefix(1).uppercased() + String(s.dropFirst())
    }
}

/// «Vis flere dager»: dagene etter de sju i dagslista. Først dagene MET har time for time (seks-timers-tabeller), så
/// langtidsvarselet fra MET (én rad per dag) til og med dag 21. Langtidsvarselet hentes fra /api/langtid når arket åpnes.
struct TVDagVarselArk: View {
    let w: WeatherFull
    /// Den første dagen som vises (indeks i w.days). 7 = dagen etter dagslista.
    let fraDag: Int
    @Environment(\.dismiss) private var lukk
    @State private var langtid: Langtid? = nil
    @State private var henter: Bool = true

    /// Dagene med timer (fra værsiden).
    private var timeDager: [WeatherFull.Day] {
        w.days.count > fraDag ? Array(w.days[fraDag...]) : []
    }

    /// Dagene etter de siste med timer, fra langtidsvarselet, til og med dag 21.
    private var langDager: [Dag] {
        let siste: String = w.days.last?.date ?? ""
        let alle: [Dag] = langtid?.dager ?? []
        // Høyst 21 dager regnet fra i dag (lista fra serveren starter i dag).
        return alle.prefix(21).filter { $0.dato > siste }
    }

    var body: some View {
        VStack(spacing: 0) {
            topp
            ScrollView {
                VStack(spacing: 16) {
                    ForEach(timeDager) { d in
                        TVDagKort(w: w, dag: d)
                    }
                    if !langDager.isEmpty {
                        TVLangtidKort(dager: langDager, iDag: w.iDag)
                    } else if henter {
                        ProgressView().tint(.white).padding(.vertical, 30)
                    } else if timeDager.isEmpty {
                        Text("Fant ikke flere dager for dette stedet.")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(Color.white.opacity(0.6))
                            .padding(.vertical, 30)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 6)
                .padding(.bottom, 40)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .foregroundStyle(Color.white)
        .background(bakgrunn.ignoresSafeArea())
        .environment(\.colorScheme, .dark)
        .task { await hent() }
    }

    private func hent() async {
        defer { henter = false }
        guard let lat = w.lat, let lon = w.lon else { return }
        langtid = try? await TordenAPI.hent("/api/langtid", ["lat": String(lat), "lon": String(lon)])
    }

    /// Mørk blå bakgrunn, litt lysere øverst.
    private var bakgrunn: LinearGradient {
        LinearGradient(colors: [Color(red: 0.07, green: 0.12, blue: 0.23), Color(red: 0.03, green: 0.05, blue: 0.12)],
                       startPoint: .top, endPoint: .bottom)
    }

    private var topp: some View {
        ZStack {
            VStack(spacing: 1) {
                Text(w.placeName)
                    .font(.system(size: 19, weight: .bold))
                    .lineLimit(1)
                    .accessibilityAddTraits(.isHeader)
                Text("Flere dager")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color.white.opacity(0.6))
            }
            .padding(.horizontal, 56)
            HStack {
                TVLukkKnapp { lukk() }
                Spacer()
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
    }
}

/// Langtidsvarselet: én rad per dag med temperaturspennet, nedbøren og sjansen for nedbør.
struct TVLangtidKort: View {
    let dager: [Dag]
    let iDag: String

    var body: some View {
        let lo: Double = dager.compactMap(\.tmin).min() ?? -5
        let hi: Double = Swift.max(dager.compactMap(\.tmaks).max() ?? 5, lo + 1)
        let fraEnsemble: Bool = dager.contains { $0.kilde == "ensemble" }
        VStack(alignment: .leading, spacing: 0) {
            TVKortTittel(ikon: "calendar.badge.clock", tekst: "Langtidsvarsel")
                .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 4)
            ForEach(dager) { d in
                rad(d, lo: lo, hi: hi)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 56)
                if d.id != dager.last?.id {
                    Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1).padding(.horizontal, 16)
                }
            }
            Text(fraEnsemble ? "Data fra MET Norway og modelldata fra Open-Meteo (CC BY 4.0). Jo lenger fram, jo mer usikkert."
                             : "Langtidsvarsel fra MET Norway (CC BY 4.0). Jo lenger fram, jo mer usikkert.")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Color.white.opacity(0.5))
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 16).padding(.top, 10).padding(.bottom, 14)
        }
        .tvKort()
    }

    private func rad(_ d: Dag, lo: Double, hi: Double) -> some View {
        let mm: Double = d.nedbor ?? 0
        let sjanse: Double = d.sjanse ?? 0
        // Langtidsvarselet har ikke timer: snø når det er kaldt hele døgnet (høyeste temperatur rundt null eller under).
        let sno: Bool = (d.tmaks ?? 1) <= 0.5
        return HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 0) {
                Text(TVTid.kortDag(d.dato, iDag: iDag)).font(.system(size: 19, weight: .semibold))
                Text(dato(d.dato)).font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.white.opacity(0.5))
            }
            .frame(width: 62, alignment: .leading)
            VStack(spacing: 0) {
                Image(systemName: mm >= 0.5 ? (sno ? "cloud.snow.fill" : "cloud.rain.fill") : "cloud.fill")
                    .symbolRenderingMode(.multicolor).font(.system(size: 18))
                if sjanse >= 20 {
                    Text(TVF.prosent(sjanse)).font(.system(size: 11, weight: .bold)).foregroundStyle(TVSymbol.regnBla)
                }
                if mm >= 0.1 {
                    Text(WxFmt22.f1(mm) + (sno ? " cm" : " mm")).font(.system(size: 11, weight: .bold))
                        .foregroundStyle(sno ? Color.white.opacity(0.85) : TVSymbol.regnBla.opacity(0.8))
                        .lineLimit(1).minimumScaleFactor(0.8)
                }
            }
            .frame(width: 50)
            Text(TVF.grad(d.tmin ?? 0)).font(.system(size: 19, weight: .semibold)).foregroundStyle(Color.white.opacity(0.55))
                .frame(width: 42, alignment: .trailing)
            TVSpennStolpe(lo: d.tmin ?? 0, hi: d.tmaks ?? 0, minAlle: lo, maxAlle: hi)
            Text(TVF.grad(d.tmaks ?? 0)).font(.system(size: 19, weight: .semibold))
                .frame(width: 42, alignment: .trailing)
        }
        .accessibilityElement(children: .combine)
    }

    /// «28.12.»
    private func dato(_ s: String) -> String {
        guard let d = TVTid.dagStart(s) else { return "" }
        return TVTid.tekst(d, "d.M.")
    }
}

/// Kortet for én dag (i arket): tittelen og tabellen.
struct TVDagKort: View {
    let w: WeatherFull
    let dag: WeatherFull.Day

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(TVDagRegning.tittel(dag.date))
                .font(.system(size: 20, weight: .bold))
                .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 8)
                .accessibilityAddTraits(.isHeader)
            TVDagTabell(w: w, dag: dag)
        }
        .padding(.bottom, TVDagRegning.timer(w, dag: dag.date).isEmpty ? 6 : 0)
        .tvKort()
    }
}

/// Tabellen for én dag: kolonnehodene, seks-timers-bolkene og «Detaljer» (én rad per time).
/// Brukes i dagskortet i arket og når en dag foldes ut i «Varsel for 7 dager».
struct TVDagTabell: View {
    let w: WeatherFull
    let dag: WeatherFull.Day
    @State private var detaljer: Bool = false

    var body: some View {
        let timer: [WeatherFull.Hour] = TVDagRegning.timer(w, dag: dag.date)
        let rader: [TVDagRad] = lagRader(timer)
        VStack(alignment: .leading, spacing: 0) {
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
            Text("Nedbør").frame(width: TVDagKolonne.mm, alignment: .trailing)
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
    /// «12,4 mm» eller «3,5 cm».
    static let mm: CGFloat = 64
    static let vind: CGFloat = 78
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
                .font(.system(size: 15, weight: .semibold))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                // Snø er hvit, regn er blå (som søylene i timekortet).
                .foregroundStyle(erSno ? Color.white : TVSymbol.regnBla)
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

    private var erSno: Bool { TVF.erMestSno(mm: rad.mm, sno: rad.sno) }

    /// «0,7 mm» regn eller «0,7 cm» snø. Tom når det ikke kommer nedbør.
    private var mmTekst: String {
        if rad.mm < 0.05 { return "" }
        return WxFmt22.f1(rad.mm) + (erSno ? " cm" : " mm")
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
        if rad.mm >= 0.05 { s += ". " + (erSno ? "Snø " + TVF.cm(rad.mm) : "Regn " + TVF.mm(rad.mm)) }
        s += ". Vind " + TVF.vind(rad.vind) + " " + TVF.vindEnhet + ", kast " + TVF.vind(rad.kast)
        if let r = rad.retning { s += ", fra " + TVF.retningOrd(r) }
        return s
    }
}


/* ---------------- MET mot ECMWF ----------------
   Samme stil som de andre arkene: mørk blå bakgrunn, lukkeknapp av glass, kort med myk flate. Enighet øverst, de neste
   24 timene som graf (temperatur og nedbør), så dag for dag med begge varslene og avviket. Merkene er tegnet av oss
   (ingen logoer fra andre). */

struct TVSammenlignArk: View {
    let w: WeatherFull
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var lukk

    static let metFarge: Color = Color(hex: "#5ec8f2")
    static let ecmwfFarge: Color = Color(hex: "#ff9f5a")

    var body: some View {
        VStack(spacing: 0) {
            topp
            ScrollView {
                VStack(spacing: 16) {
                    if let c = w.compare {
                        enighet(c)
                        let timer: [TVSammenlignTime] = TVSammenlignTime.liste(w, c)
                        if !timer.isEmpty { TVSammenlignGraf(timer: timer) }
                        if !c.days.isEmpty { dager(c) }
                    } else if w.compareState == 2 {
                        TVTekstBoks(tekst: "ECMWF svarte ikke. Prøv igjen senere.")
                    } else {
                        ProgressView().tint(.white).padding(.vertical, 40)
                    }
                    lenker
                    Text("MET er MET Norway (api.met.no). ECMWF er den europeiske modellen ECMWF IFS (0,25°), hentet fra Open-Meteo. Avviket er forskjellen i høyeste temperatur for dagen.")
                        .font(.system(size: 13))
                        .foregroundStyle(Color.white.opacity(0.55))
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 4)
                }
                .padding(.horizontal, 16)
                .padding(.top, 6)
                .padding(.bottom, 40)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .foregroundStyle(Color.white)
        .background(LinearGradient(colors: [Color(red: 0.07, green: 0.12, blue: 0.23), Color(red: 0.03, green: 0.05, blue: 0.12)],
                                   startPoint: .top, endPoint: .bottom).ignoresSafeArea())
        .environment(\.colorScheme, .dark)
    }

    private var topp: some View {
        ZStack {
            VStack(spacing: 1) {
                Text(w.placeName)
                    .font(.system(size: 19, weight: .bold))
                    .lineLimit(1)
                    .accessibilityAddTraits(.isHeader)
                Text("MET mot ECMWF")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(Color.white.opacity(0.6))
            }
            .padding(.horizontal, 56)
            HStack {
                TVLukkKnapp { lukk() }
                Spacer()
            }
        }
        .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
    }

    /// Hvor enige modellene er: farget prikk, tittel og snittavviket.
    private func enighet(_ c: WxCompare22) -> some View {
        HStack(spacing: 14) {
            HStack(spacing: -8) {
                WxLogo30(asset: "MetMerke", size: 34)
                WxLogo30(asset: "EcmwfMerke", size: 34)
            }
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 7) {
                    Circle().fill(c.color).frame(width: 10, height: 10)
                    Text(c.title).font(.system(size: 18, weight: .bold))
                }
                Text(c.subtitle).font(.system(size: 14, weight: .medium)).foregroundStyle(Color.white.opacity(0.6))
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .tvKort()
        .accessibilityElement(children: .combine)
    }

    /// Dag for dag: begge varslene og avviket i makstemperatur.
    private func dager(_ c: WxCompare22) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            TVKortTittel(ikon: "calendar", tekst: "Dag for dag")
                .padding(.bottom, 10)
            HStack(spacing: 8) {
                Color.clear.frame(width: 50, height: 1)
                merke("MET", Self.metFarge)
                merke("ECMWF", Self.ecmwfFarge)
                Text("Avvik").frame(width: 58, alignment: .trailing)
            }
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(Color.white.opacity(0.6))
            .padding(.bottom, 6)
            .accessibilityHidden(true)
            ForEach(c.days) { d in
                Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1)
                dagRad(d)
            }
        }
        .padding(16)
        .tvKort()
    }

    private func merke(_ t: String, _ farge: Color) -> some View {
        HStack(spacing: 5) {
            Capsule().fill(farge).frame(width: 12, height: 3)
            Text(t)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func dagRad(_ d: WxCompare22.Day) -> some View {
        HStack(spacing: 8) {
            Text(TVTid.kortDag(d.date, iDag: w.iDag))
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 50, alignment: .leading)
            side(d.yr)
            side(d.pent)
            avvik(d)
        }
        .padding(.vertical, 11)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(lesetekst(d))
    }

    private func side(_ s: WxCompare22.Side) -> some View {
        HStack(spacing: 6) {
            if let k = s.code {
                Image(systemName: TVSymbol.navn(k, dag: true)).symbolRenderingMode(.multicolor)
                    .font(.system(size: 17)).frame(width: 24)
            } else {
                Color.clear.frame(width: 24, height: 1)
            }
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(s.max.map { TVF.grad($0) } ?? "–").font(.system(size: 17, weight: .semibold))
                Text(s.min.map { TVF.grad($0) } ?? "").font(.system(size: 14, weight: .medium)).foregroundStyle(Color.white.opacity(0.55))
            }
            .lineLimit(1)
            .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func avviket(_ d: WxCompare22.Day) -> Double? {
        // MET minus ECMWF, som kortet på værsiden.
        if let y = d.yr.max, let p = d.pent.max { return y - p }
        return d.diff
    }

    private func avvik(_ d: WxCompare22.Day) -> some View {
        let a: Double? = avviket(d)
        let storrelse: Double = abs(a ?? 0)
        let farge: Color = storrelse < 1.5 ? Color(hex: "#6fdc8c") : storrelse < 3 ? Color(hex: "#ffb347") : Color(hex: "#f26b5e")
        return Text(a.map { ($0 > 0.05 ? "+" : $0 < -0.05 ? "−" : "") + WxFmt22.f1(abs($0)) + "°" } ?? "–")
            .font(.system(size: 13, weight: .bold))
            .monospacedDigit()
            .lineLimit(1)
            .fixedSize()
            .foregroundStyle(a == nil ? Color.white.opacity(0.5) : farge)
            .padding(.horizontal, 7).padding(.vertical, 3)
            .background((a == nil ? Color.white : farge).opacity(0.15), in: Capsule())
            .frame(width: 58, alignment: .trailing)
    }

    private func lesetekst(_ d: WxCompare22.Day) -> String {
        func del(_ navn: String, _ s: WxCompare22.Side) -> String {
            let hi: String = s.max.map { TVF.grad($0) } ?? "ukjent"
            let lo: String = s.min.map { TVF.grad($0) } ?? "ukjent"
            return "\(navn): høyest \(hi), lavest \(lo)"
        }
        let a: String = avviket(d).map { "Avvik " + WxFmt22.f1(abs($0)) + " grader" } ?? "Avvik ukjent"
        return "\(TVTid.kortDag(d.date, iDag: w.iDag)). \(del("MET", d.yr)). \(del("ECMWF", d.pent)). \(a)."
    }

    private var lenker: some View {
        HStack(spacing: 10) {
            lenke("api.met.no", w.kildeUrl)
            lenke("Om ECMWF", "https://www.ecmwf.int/")
        }
        .tordenGlassGruppe(avstand: 10)
    }

    private func lenke(_ t: String, _ url: String) -> some View {
        Button {
            Haptics.shared.tap()
            store.openLink(url)
        } label: {
            HStack(spacing: 5) {
                Text(t).font(.system(size: 15, weight: .semibold))
                Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .bold))
            }
            .frame(maxWidth: .infinity).frame(height: 44)
            .contentShape(Capsule())
            .tordenGlass(Capsule(), interaktiv: true) { v in v.background(Color.white.opacity(0.12), in: Capsule()) }
        }
        .buttonStyle(.plain)
        .accessibilityHint("Åpner nettsiden")
    }
}

/// Én time i sammenligningen: MET fra timevarselet, ECMWF fra serverens sammenligning.
struct TVSammenlignTime: Identifiable {
    let tid: Date
    let met: Double?
    let ecmwf: Double?
    let metMm: Double
    let ecmwfMm: Double
    var id: Date { tid }

    static func liste(_ w: WeatherFull, _ c: WxCompare22) -> [TVSammenlignTime] {
        let timer: [WeatherFull.Hour] = w.neste24
        if timer.isEmpty {
            return c.hours.prefix(24).compactMap { h in
                TVTid.tolk(h.t).map { TVSammenlignTime(tid: $0, met: h.yr, ecmwf: h.pent, metMm: h.yrMm, ecmwfMm: h.pentMm) }
            }
        }
        // Oppslag på «yyyy-MM-ddTHH» én gang, ikke et søk per time.
        var ec: [String: WxCompare22.Hour] = [:]
        for h in c.hours { ec[String(h.t.prefix(13))] = h }
        return timer.map { h in
            let m: WxCompare22.Hour? = ec[String(h.t.prefix(13))]
            return TVSammenlignTime(tid: h.tidspunkt, met: h.temp, ecmwf: m?.pent, metMm: h.precip, ecmwfMm: m?.pentMm ?? 0)
        }
    }
}

/// Grafen for de neste 24 timene: temperaturen som to linjer, nedbøren som søyler under.
struct TVSammenlignGraf: View {
    let timer: [TVSammenlignTime]

    private var domene: ClosedRange<Double> {
        let alle: [Double] = timer.flatMap { [$0.met, $0.ecmwf].compactMap { $0 } }
        let lo: Double = floor(((alle.min() ?? 0) - 1) / 2) * 2
        let hi: Double = ceil(((alle.max() ?? 1) + 1) / 2) * 2
        return lo...Swift.max(lo + 2, hi)
    }

    private var harNedbor: Bool { timer.contains { $0.metMm > 0 || $0.ecmwfMm > 0 } }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                TVKortTittel(ikon: "chart.xyaxis.line", tekst: "Neste 24 timer")
                Spacer()
                HStack(spacing: 12) {
                    forklaring("MET", TVSammenlignArk.metFarge)
                    forklaring("ECMWF", TVSammenlignArk.ecmwfFarge)
                }
                .font(.system(size: 12, weight: .semibold))
                .accessibilityHidden(true)
            }
            Chart {
                ForEach(timer) { t in
                    if let v = t.met {
                        LineMark(x: .value("Tid", t.tid), y: .value("Temperatur", v), series: .value("Modell", "MET"))
                            .foregroundStyle(TVSammenlignArk.metFarge)
                            .interpolationMethod(.monotone)
                            .lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round))
                    }
                }
                ForEach(timer) { t in
                    if let v = t.ecmwf {
                        LineMark(x: .value("Tid", t.tid), y: .value("Temperatur", v), series: .value("Modell", "ECMWF"))
                            .foregroundStyle(TVSammenlignArk.ecmwfFarge)
                            .interpolationMethod(.monotone)
                            .lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round))
                    }
                }
            }
            .chartLegend(.hidden)
            .chartYScale(domain: domene)
            .chartXAxis { akseX }
            .chartYAxis {
                AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { v in
                    AxisGridLine().foregroundStyle(Color.white.opacity(0.12))
                    AxisValueLabel { if let d = v.as(Double.self) { Text("\(Int(d.rounded()))°") } }
                        .foregroundStyle(Color.white.opacity(0.6))
                }
            }
            .frame(height: 190)
            .accessibilityLabel("Temperaturen de neste 24 timene, MET og ECMWF")
            if harNedbor {
                Text("Nedbør per time").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.white.opacity(0.6))
                Chart {
                    ForEach(timer) { t in
                        BarMark(x: .value("Tid", t.tid, unit: .hour), y: .value("mm", t.metMm))
                            .foregroundStyle(TVSammenlignArk.metFarge)
                            .position(by: .value("Modell", "MET"))
                        BarMark(x: .value("Tid", t.tid, unit: .hour), y: .value("mm", t.ecmwfMm))
                            .foregroundStyle(TVSammenlignArk.ecmwfFarge)
                            .position(by: .value("Modell", "ECMWF"))
                    }
                }
                .chartLegend(.hidden)
                .chartXAxis { akseX }
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 2)) { v in
                        AxisGridLine().foregroundStyle(Color.white.opacity(0.12))
                        AxisValueLabel { if let d = v.as(Double.self) { Text(WxFmt22.f1(d)) } }
                            .foregroundStyle(Color.white.opacity(0.6))
                    }
                }
                .frame(height: 80)
                .accessibilityLabel("Nedbør per time, MET og ECMWF")
            } else {
                Text("Ingen av modellene venter nedbør det neste døgnet.")
                    .font(.system(size: 13, weight: .medium)).foregroundStyle(Color.white.opacity(0.6))
            }
        }
        .padding(16)
        .tvKort()
    }

    private var akseX: some AxisContent {
        AxisMarks(values: .stride(by: .hour, count: 6)) { v in
            AxisGridLine().foregroundStyle(Color.white.opacity(0.08))
            AxisValueLabel {
                if let d = v.as(Date.self) { Text(TVTid.tekst(d, "HH")) }
            }
            .foregroundStyle(Color.white.opacity(0.6))
        }
    }

    private func forklaring(_ t: String, _ farge: Color) -> some View {
        HStack(spacing: 5) {
            Capsule().fill(farge).frame(width: 14, height: 3)
            Text(t)
        }
    }
}


/* ---------------- Farevarsler (MET MetAlerts) ----------------
   Øverst på værsiden når det finnes farevarsler for stedet: ett felt per varsel med fargen for nivået (gult, oransje,
   rødt), hva det gjelder og når. Trykk for hele varselet med konsekvenser og råd. */

enum TVFare {
    static func farge(_ nivaa: String?) -> Color { T.farevarsel(nivaa) }

    static func ikon(_ hendelse: String?) -> String {
        switch (hendelse ?? "").lowercased() {
        case "wind", "gale": return "wind"
        case "rain", "rainflood", "flood": return "cloud.heavyrain.fill"
        case "snow", "blowingsnow": return "cloud.snow.fill"
        case "ice", "icing": return "thermometer.snowflake"
        case "avalanches": return "mountain.2.fill"
        case "forestfire": return "flame.fill"
        case "lightning", "thunderstorm": return "cloud.bolt.fill"
        case "polarlow": return "hurricane"
        case "stormsurge": return "water.waves"
        default: return "exclamationmark.triangle.fill"
        }
    }

    static func niva(_ nivaa: String?) -> String {
        switch nivaa?.lowercased() {
        case "rødt": return "Rødt nivå"
        case "oransje": return "Oransje nivå"
        default: return "Gult nivå"
        }
    }

    /// «Fra i dag 14:00 til i morgen 06:00».
    static func periode(_ v: Farevarsel) -> String {
        func t(_ ms: Double?) -> String? {
            guard let ms else { return nil }
            let d: Date = Date(timeIntervalSince1970: ms / 1000)
            let kal: Calendar = TVTid.kalender
            let dag: String = kal.isDateInToday(d) ? "i dag" : kal.isDateInTomorrow(d) ? "i morgen" : TVTid.tekst(d, "EEEE d. MMM")
            return dag + " " + TVTid.tekst(d, "HH:mm")
        }
        switch (t(v.fra), t(v.til)) {
        case let (f?, s?): return "Fra \(f) til \(s)"
        case let (nil, s?): return "Til \(s)"
        case let (f?, nil): return "Fra \(f)"
        default: return ""
        }
    }
}

extension Farevarsel {
    /// MET-tittelen er «Is, gult nivå, Deler av Østlandet, 2026-12-16T00:00:00+00:00, …». Nivået, området og tidene
    /// vises for seg, så her blir den bare «Is». Nyere servere gjør det samme; dette er for eldre servere.
    var kortTittel: String {
        let deler: [String] = (tittel ?? "").components(separatedBy: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { d in
            !d.isEmpty && d != omrade && !d.contains("UTC")
                && d.range(of: #"\d{4}-\d{2}-\d{2}T"#, options: .regularExpression) == nil
                && d.range(of: #"^(gult|oransje|rødt) nivå$"#, options: [.regularExpression, .caseInsensitive]) == nil
        }
        return deler.isEmpty ? "Farevarsel" : deler.joined(separator: ", ")
    }
}

/// Kortet øverst på værsiden. Tomt (ingenting vises) når stedet ikke har farevarsler.
/// Varslene hentes av `tvHentEkstra` på en visning som alltid finnes (en tom Group kjører aldri `.task`).
struct TVFarevarselKort: View {
    let w: WeatherFull
    let apne: (String) -> Void

    var body: some View {
        let liste: [Farevarsel] = TVEkstra.delt.aktive(w.lat, w.lon)
        Group {
            if !liste.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        TVKortTittel(ikon: "exclamationmark.triangle.fill", tekst: liste.count == 1 ? "Farevarsel" : "\(liste.count) farevarsler")
                        Spacer()
                        Text(TVFare.niva(liste.first?.nivaa).uppercased())
                            .font(.system(size: 11, weight: .bold)).tracking(0.4)
                            .foregroundStyle(TVFare.farge(liste.first?.nivaa))
                    }
                    .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 2)
                    ForEach(Array(liste.prefix(3).enumerated()), id: \.element.id) { i, v in
                        if i > 0 { Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1).padding(.leading, 58) }
                        rad(v)
                    }
                    if liste.count > 3 {
                        Button { apne(liste[3].id) } label: {
                            Text("\(liste.count - 3) farevarsler til ›").font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(Color.white.opacity(0.75))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.leading, 58).padding(.bottom, 12)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .tvKort()
            }
        }
    }

    private func rad(_ v: Farevarsel) -> some View {
        Button {
            Haptics.shared.tap()
            apne(v.id)
        } label: {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: TVFare.ikon(v.hendelse))
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.black.opacity(0.8))
                    .frame(width: 30, height: 30)
                    .background(TVFare.farge(v.nivaa), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text(v.kortTittel).font(.system(size: 16, weight: .semibold))
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    Text(TVFare.periode(v)).font(.system(size: 13, weight: .medium)).foregroundStyle(Color.white.opacity(0.65))
                }
                Spacer(minLength: 4)
                Image(systemName: "chevron.right").font(.system(size: 13, weight: .semibold)).opacity(0.5)
                    .padding(.top, 8)
            }
            .padding(.horizontal, 16).padding(.vertical, 10)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Farevarsel, \(TVFare.niva(v.nivaa)): \(v.kortTittel)")
        .accessibilityHint("Viser hele varselet")
    }
}

/// Hele varselet: nivå, tid, område, beskrivelse, konsekvenser og råd. Alle varslene for stedet, det du trykket på først.
struct TVFarevarselArk: View {
    let w: WeatherFull
    let forst: String
    @Environment(\.dismiss) private var lukk

    var body: some View {
        let alle: [Farevarsel] = TVEkstra.delt.aktive(w.lat, w.lon)
        let liste: [Farevarsel] = alle.filter { $0.id == forst } + alle.filter { $0.id != forst }
        VStack(spacing: 0) {
            ZStack {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(TVFare.farge(liste.first?.nivaa))
                    Text(liste.count > 1 ? "Farevarsler" : "Farevarsel")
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
                VStack(alignment: .leading, spacing: 28) {
                    if liste.isEmpty {
                        TVTekstBoks(tekst: "Varselet gjelder ikke lenger.")
                    }
                    ForEach(liste) { v in varsel(v) }
                    Text("Farevarsler fra MET Norway (CC BY 4.0). Følg alltid råd fra myndighetene.")
                        .font(.system(size: 13)).foregroundStyle(Color.white.opacity(0.5))
                }
                .padding(.horizontal, 18).padding(.bottom, 40)
                .frame(maxWidth: 720)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.hidden)
        }
        .foregroundStyle(Color.white)
        .background(Color(red: 0.11, green: 0.11, blue: 0.12).ignoresSafeArea())
        .environment(\.colorScheme, .dark)
    }

    private func varsel(_ v: Farevarsel) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: TVFare.ikon(v.hendelse))
                    .font(.system(size: 22, weight: .semibold))
                    .foregroundStyle(Color.black.opacity(0.8))
                    .frame(width: 44, height: 44)
                    .background(TVFare.farge(v.nivaa), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text(TVFare.niva(v.nivaa).uppercased()).font(.system(size: 12, weight: .bold)).tracking(0.6)
                        .foregroundStyle(TVFare.farge(v.nivaa))
                    Text(v.kortTittel).font(.system(size: 22, weight: .bold))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            VStack(spacing: 0) {
                let periode: String = TVFare.periode(v)
                if !periode.isEmpty { TVTabellRad(navn: "Når", verdi: periode, sisteRad: (v.omrade ?? "").isEmpty) }
                if let o = v.omrade, !o.isEmpty { TVTabellRad(navn: "Område", verdi: o, sisteRad: true) }
            }
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.white.opacity(0.14), lineWidth: 1))
            if let b = v.beskrivelse, !b.isEmpty { TVSeksjon(tittel: "Hva som ventes") { TVTekstBoks(tekst: b) } }
            if let k = v.konsekvens, !k.isEmpty { TVSeksjon(tittel: "Mulige konsekvenser") { TVTekstBoks(tekst: k) } }
            if let r = v.raad, !r.isEmpty { TVSeksjon(tittel: "Råd") { TVTekstBoks(tekst: r) } }
        }
    }
}
