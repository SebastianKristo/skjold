import SwiftUI

/* ---------------- Skjold Torden: innholdet under grafen i detaljarket ----------------
   Forhold: Faktisk / Føles som, sjansen for nedbør (skravert fortid), nedbørtotaler (siste og neste 24 t, snø og regn
   hver for seg), varseltekst, sammenligning med i går og en forklaring. Vind: oppsummering, sammenligning og
   Beaufort-tabellen. Nedbør, UV, Fuktighet, Sikt og Trykk har oppsummering og egne korte forklaringer. */

struct TVDetaljInnhold: View {
    let w: WeatherFull
    let maal: TVMaal
    let dag: String
    let dagIndeks: Int
    @Binding var foles: Bool

    private var iDag: Bool { dag == w.iDag }
    private var timer: [WeatherFull.Hour] { w.timer(dag: dag) }
    private var naa: Date? { iDag ? Date() : nil }
    private var dagStart: Date { TVTid.dagStart(dag) ?? Date() }

    private var igaar: String {
        guard let d = TVTid.dagStart(dag) else { return dag }
        return TVTid.dagNokkel(d.addingTimeInterval(-86400 + 3600))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 26) {
            switch maal {
            case .forhold: forhold
            case .uv: uv
            case .vind: vind
            case .nedbor: nedbor
            case .fukt: fukt
            case .sikt: sikt
            case .trykk: trykk
            }
        }
    }

    /* ---------- Forhold ---------- */

    @ViewBuilder
    private var forhold: some View {
        VStack(alignment: .leading, spacing: 10) {
            Picker("Temperatur", selection: $foles) {
                Text("Faktisk").tag(false)
                Text("Føles som").tag(true)
            }
            .pickerStyle(.segmented)
            Text(foles ? "Slik kroppen kjenner temperaturen, med vind og fuktighet regnet inn." : "Temperaturen i lufta, målt i skyggen.")
                .font(.system(size: 15, weight: .medium)).foregroundStyle(Color.white.opacity(0.6))
        }
        sjanse
        totaler
        if iDag {
            TVSeksjon(tittel: "Varsel") { TVTekstBoks(tekst: varselTekst) }
        }
        tempSammenligning
        TVSeksjon(tittel: "Om føles som") {
            TVTekstBoks(tekst: "Føles som tar med det som gjør at kroppen mister eller får varme. Vind gjør at det kjennes kaldere, mens høy fuktighet og sol kan gjøre at det kjennes varmere.")
        }
    }

    private var sjanse: some View {
        let p: [TVGrafPunkt] = timer.enumerated().map { TVGrafPunkt(id: $0.offset, tid: $0.element.tidspunkt, verdi: $0.element.precipProb) }
        return TVSeksjon(tittel: "Sjanse for nedbør", undertittel: "Sjansen for dagen: " + TVF.prosent(w.dagsSjanse(dag))) {
            if p.count > 1 {
                TVSjanseGraf(punkter: p, dagStart: dagStart, naa: naa)
            }
            Text("Sjansen for hele dagen er ofte høyere enn for hver enkelt time.")
                .font(.system(size: 14, weight: .medium)).foregroundStyle(Color.white.opacity(0.55))
        }
    }

    private var totaler: some View {
        let s = w.sisteDogn
        let n = w.nesteDogn
        return TVSeksjon(tittel: "Nedbørtotaler") {
            VStack(alignment: .leading, spacing: 0) {
                totalBlokk("Siste 24 timer", regn: s.regn, sno: s.sno)
                Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1).padding(.horizontal, 18)
                totalBlokk("Neste 24 timer", regn: n.regn, sno: n.sno)
            }
            .tvArkFlate()
        }
    }

    private func totalBlokk(_ tittel: String, regn: Double, sno: Double) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(tittel.uppercased()).font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.white.opacity(0.5))
            if regn < 0.05 && sno < 0.05 {
                Text("Ingen nedbør").font(.system(size: 17, weight: .semibold))
            }
            if sno >= 0.05 { totalRad("Snø", TVF.cm(sno), Color.white) }
            if regn >= 0.05 { totalRad("Regn", TVF.mm(regn), TVSymbol.regnBla) }
        }
        .padding(18)
    }

    private func totalRad(_ navn: String, _ verdi: String, _ farge: Color) -> some View {
        HStack {
            Circle().fill(farge).frame(width: 14, height: 14)
            Text(navn).font(.system(size: 17, weight: .semibold))
            Spacer()
            Text(verdi).font(.system(size: 17, weight: .semibold)).foregroundStyle(farge)
        }
    }

    private var varselTekst: String {
        var t: String = TVF.grad(w.temp) + " nå, " + WxFmt22.desc(w.code).lowercased() + "."
        let d: Double = w.feels - w.temp
        if abs(d) >= 1 { t += d < 0 ? " Det føles kaldere, rundt \(TVF.grad(w.feels))." : " Det føles varmere, rundt \(TVF.grad(w.feels))." }
        let naaTekst: String = WxFmt22.desc(w.code)
        if let skifte = w.neste24.first(where: { WxFmt22.desc($0.code) != naaTekst && $0.tidspunkt > Date() }) {
            t += " " + WxFmt22.desc(skifte.code) + " ventet rundt " + TVTid.klokke(skifte.tidspunkt) + "."
        }
        if let lo = w.lo, let hi = w.hi { t += " I dag fra \(TVF.grad(lo)) til \(TVF.grad(hi))." }
        return t
    }

    @ViewBuilder
    private var tempSammenligning: some View {
        let d: WeatherFull.Day? = w.days.first { $0.date == dag }
        let forrige: (Double, Double)? = forrigeTemp
        if let d, let forrige {
            let lo: Double = Swift.min(d.lo, forrige.0)
            let hi: Double = Swift.max(d.hi, forrige.1)
            let forskjell: Double = d.hi - forrige.1
            TVSeksjon(tittel: "Sammenligning") {
                VStack(spacing: 0) {
                    Text(abs(forskjell) < 0.5 ? "Høyeste temperatur er omtrent som \(iDag ? "i går" : "dagen før")." :
                            forskjell > 0 ? "Høyeste temperatur er høyere enn \(iDag ? "i går" : "dagen før")." : "Høyeste temperatur er lavere enn \(iDag ? "i går" : "dagen før").")
                        .font(.system(size: 17)).frame(maxWidth: .infinity, alignment: .leading).padding(18)
                    Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1)
                    VStack(spacing: 14) {
                        spennRad(iDag ? "I dag" : WxFmt22.weekday(dag), d.lo, d.hi, lo, hi, naa: iDag ? w.temp : nil)
                        spennRad(iDag ? "I går" : "Dagen før", forrige.0, forrige.1, lo, hi, naa: nil)
                    }
                    .padding(18)
                }
                .tvArkFlate()
            }
        }
    }

    private var forrigeTemp: (Double, Double)? {
        if iDag, let a = w.yLo, let b = w.yHi { return (a, b) }
        if dagIndeks > 0, let f = w.dag(dagIndeks - 1) { return (f.lo, f.hi) }
        return nil
    }

    private func spennRad(_ navn: String, _ lo: Double, _ hi: Double, _ minAlle: Double, _ maxAlle: Double, naa: Double?) -> some View {
        HStack(spacing: 10) {
            Text(navn).font(.system(size: 19, weight: .semibold)).frame(width: 92, alignment: .leading)
            Text(TVF.grad(lo)).font(.system(size: 19, weight: .semibold)).foregroundStyle(Color.white.opacity(0.5)).frame(width: 44, alignment: .trailing)
            TVSpennStolpe(lo: lo, hi: hi, minAlle: minAlle, maxAlle: maxAlle, naa: naa, farge: TVSymbol.regnBla)
            Text(TVF.grad(hi)).font(.system(size: 19, weight: .semibold)).frame(width: 44, alignment: .trailing)
        }
    }

    /* ---------- UV ---------- */

    @ViewBuilder
    private var uv: some View {
        let maks: WeatherFull.Hour? = timer.max { ($0.uv ?? 0) < ($1.uv ?? 0) }
        let topp: Double = maks?.uv ?? 0
        TVSeksjon(tittel: "Oppsummering") {
            TVTekstBoks(tekst: topp < 1 ? "UV-indeksen er lav hele dagen." :
                            "Høyest \(Int(topp.rounded())) (\(TVF.uvNiva(topp).lowercased())) rundt \(TVTid.klokke(maks?.tidspunkt)).")
        }
        TVSeksjon(tittel: "Om UV-indeksen") {
            TVTekstBoks(tekst: "UV-indeksen sier hvor sterk sola er. Fra 3 og oppover lønner det seg med solkrem, solbriller og skygge midt på dagen. Snø og vann kaster sola tilbake og gir mer UV.")
        }
    }

    /* ---------- Vind ---------- */

    @ViewBuilder
    private var vind: some View {
        let lo: Double = timer.map(\.wind).min() ?? 0
        let hi: Double = timer.map(\.wind).max() ?? 0
        let kast: Double = timer.map(\.gust).max() ?? 0
        let ig: [WeatherFull.Hour] = w.timer(dag: igaar)
        TVSeksjon(tittel: "Oppsummering") {
            TVTekstBoks(tekst: (iDag ? "Vinden er nå \(TVF.vind(w.wind)) \(TVF.vindEnhet)" + (w.windDir.map { " fra " + TVF.retningOrd($0) } ?? "") + ". " : "")
                + "Farten er \(TVF.vind(lo))–\(TVF.vind(hi)) \(TVF.vindEnhet), med kast opp mot \(TVF.vind(kast)) \(TVF.vindEnhet).")
        }
        if let igKast = ig.map(\.gust).max(), ig.count >= 12 {
            TVSeksjon(tittel: "Sammenligning") {
                TVStolpeSammenligning(
                    tekst: kast > igKast + 0.5 ? "De sterkeste kastene er kraftigere enn dagen før." :
                        kast < igKast - 0.5 ? "De sterkeste kastene er svakere enn dagen før." : "De sterkeste kastene er omtrent som dagen før.",
                    rader: [(iDag ? "I dag" : WxFmt22.weekday(dag), kast), (iDag ? "I går" : "Dagen før", igKast)],
                    format: { TVF.vind($0) + " " + TVF.vindEnhet })
            }
        }
        TVSeksjon(tittel: "Om vind og vindkast") {
            TVTekstBoks(tekst: "Vindfarten er et snitt over noen minutter. Vindkast er korte støt som er sterkere enn snittet, ofte bare noen sekunder lange.")
        }
        TVSeksjon(tittel: "Beaufort-skalaen") { TVBeaufortTabell(aktiv: TVF.beaufort(iDag ? w.wind : hi)) }
    }

    /* ---------- Nedbør ---------- */

    @ViewBuilder
    private var nedbor: some View {
        sjanse
        totaler
        TVSeksjon(tittel: "Om nedbørsmengder") {
            TVTekstBoks(tekst: "Lett nedbør er under 2,5 mm i timen, moderat opp til 7,6 mm og kraftig over det. Én millimeter regn blir omtrent én centimeter snø.")
        }
    }

    /* ---------- Fuktighet ---------- */

    @ViewBuilder
    private var fukt: some View {
        let snitt: Double = TVDetaljVerdi.snitt(timer.map(\.fukt))
        let dugg: [Double] = timer.map(\.duggpunkt)
        let ig: [WeatherFull.Hour] = w.timer(dag: igaar)
        TVSeksjon(tittel: "Oppsummering") {
            TVTekstBoks(tekst: "Snittet for dagen er \(Int(snitt.rounded())) %. Duggpunktet er \(TVF.grad(dugg.min() ?? 0)) til \(TVF.grad(dugg.max() ?? 0)).")
        }
        if ig.count >= 12 {
            let igSnitt: Double = TVDetaljVerdi.snitt(ig.map(\.fukt))
            TVSeksjon(tittel: "Sammenligning") {
                TVStolpeSammenligning(
                    tekst: snitt > igSnitt + 2 ? "Fuktigheten er høyere enn dagen før." : snitt < igSnitt - 2 ? "Fuktigheten er lavere enn dagen før." : "Fuktigheten er omtrent som dagen før.",
                    rader: [(iDag ? "I dag" : WxFmt22.weekday(dag), snitt), (iDag ? "I går" : "Dagen før", igSnitt)],
                    format: { "\(Int($0.rounded())) %" })
            }
        }
        TVSeksjon(tittel: "Om relativ fuktighet") {
            TVTekstBoks(tekst: "Relativ fuktighet er hvor mye vanndamp lufta holder, sett mot det den kan holde ved den temperaturen. Nær 100 % kan det bli dugg, tåke eller rim.")
        }
        TVSeksjon(tittel: "Om duggpunktet") {
            TVTekstBoks(tekst: "Duggpunktet er temperaturen lufta må ned til før vanndampen blir til dråper. Jo høyere duggpunkt, jo råere kjennes lufta.")
        }
    }

    /* ---------- Sikt og trykk ---------- */

    @ViewBuilder
    private var sikt: some View {
        let km: [Double] = timer.compactMap(\.visibility)
        TVSeksjon(tittel: "Oppsummering") {
            TVTekstBoks(tekst: km.isEmpty ? "Ingen siktdata for denne dagen." : "Sikten er fra \(TVF.sikt(km.min() ?? 0)) til \(TVF.sikt(km.max() ?? 0)) i løpet av dagen.")
        }
        TVSeksjon(tittel: "Om sikt") {
            TVTekstBoks(tekst: "Sikt er hvor langt unna du kan se et tydelig mål. Tåke, dis, nedbør og røyk gjør sikten kortere.")
        }
    }

    @ViewBuilder
    private var trykk: some View {
        let p: [Double] = timer.compactMap(\.pressure)
        let endring: Double = (p.last ?? 0) - (p.first ?? 0)
        TVSeksjon(tittel: "Oppsummering") {
            TVTekstBoks(tekst: p.isEmpty ? "Ingen trykkdata for denne dagen." :
                            "Trykket går fra \(Int((p.first ?? 0).rounded())) til \(Int((p.last ?? 0).rounded())) hPa" + (abs(endring) < 2 ? ", nokså stabilt." : endring > 0 ? ", stigende." : ", synkende."))
        }
        TVSeksjon(tittel: "Om lufttrykk") {
            TVTekstBoks(tekst: "Fallende trykk betyr ofte at et lavtrykk med skyer, vind og nedbør er på vei. Stigende trykk gir gjerne roligere og tørrere vær.")
        }
    }
}

/// Sammenligning med vannrette stolper (den første er hvit).
struct TVStolpeSammenligning: View {
    let tekst: String
    let rader: [(String, Double)]
    let format: (Double) -> String

    var body: some View {
        let maks: Double = Swift.max(0.1, rader.map { $0.1 }.max() ?? 1)
        VStack(spacing: 0) {
            Text(tekst).font(.system(size: 17)).frame(maxWidth: .infinity, alignment: .leading).padding(18)
            Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1)
            VStack(spacing: 12) {
                ForEach(Array(rader.enumerated()), id: \.offset) { par in
                    GeometryReader { g in
                        HStack(spacing: 8) {
                            Text(par.element.0)
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(par.offset == 0 ? Color.black : Color.white.opacity(0.8))
                                .padding(.horizontal, 10)
                                .frame(width: Swift.max(90, (g.size.width - 110) * CGFloat(par.element.1 / maks)), height: 30, alignment: .leading)
                                .background(par.offset == 0 ? Color.white : Color.white.opacity(0.2), in: RoundedRectangle(cornerRadius: 6))
                            Text(format(par.element.1)).font(.system(size: 19, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                        }
                    }
                    .frame(height: 30)
                }
            }
            .padding(18)
        }
        .tvArkFlate()
    }
}

/// Beaufort-tabellen med fargeprikker. Raden for vinden nå er uthevet.
struct TVBeaufortTabell: View {
    let aktiv: Int

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Bft").frame(width: 54, alignment: .leading)
                Text("Beskrivelse")
                Spacer()
                Text(TVF.vindEnhet).frame(width: 90, alignment: .leading)
            }
            .font(.system(size: 16, weight: .bold))
            .padding(.horizontal, 18).padding(.vertical, 12)
            ForEach(TVBeaufort.alle) { b in
                Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1)
                HStack {
                    HStack(spacing: 8) {
                        Circle().fill(b.farge).frame(width: 16, height: 16)
                        Text("\(b.id)")
                    }
                    .frame(width: 54, alignment: .leading)
                    Text(b.navn).foregroundStyle(Color.white.opacity(b.id == aktiv ? 1 : 0.6))
                    Spacer()
                    Text(b.intervall).foregroundStyle(Color.white.opacity(0.6)).frame(width: 90, alignment: .leading)
                }
                .font(.system(size: 16, weight: b.id == aktiv ? .bold : .regular))
                .padding(.horizontal, 18).padding(.vertical, 11)
                .background(b.id == aktiv ? Color.white.opacity(0.08) : Color.clear)
                .accessibilityElement(children: .combine)
            }
        }
        .tvArkFlate()
    }
}
