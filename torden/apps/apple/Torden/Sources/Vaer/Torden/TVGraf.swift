import SwiftUI
import Charts

/* ---------------- Skjold Torden: grafene i detaljarkene (Swift Charts) ----------------
   Linja er stiplet for timene som har vært og heltrukket etter nå. Prikken viser nå, H og L markerer høyeste og
   laveste, og raden øverst viser ikoner (vær, vindretning) eller tall for tidspunktene. */

/// Et punkt i en graf. `ekstra` er linje nummer to (føles som, vindkast).
struct TVGrafPunkt: Identifiable {
    let id: Int
    let tid: Date
    let verdi: Double
    var ekstra: Double? = nil
    /// Snø (søylene i nedbørsgrafen).
    var sno: Bool = false
}

/// Det som står i raden øverst i grafen.
struct TVToppEtikett: Identifiable {
    let tid: Date
    var ikon: String? = nil
    var tekst: String? = nil
    /// Pila for vindretningen (grader, der vinden blåser mot).
    var rotasjon: Double? = nil
    var id: Date { tid }
}

/// Linjegrafen for et døgn.
struct TVLinjeGraf: View {
    let punkter: [TVGrafPunkt]
    let dagStart: Date
    let naa: Date?
    let domene: ClosedRange<Double>
    let farge: Color
    var flate: [Color] = []
    var ekstraFarge: Color = Color.white.opacity(0.45)
    var visHL: Bool = false
    /// Når ekstra-linja er den valgte (føles som), byttes rollene.
    var ekstraForan: Bool = false
    var topp: [TVToppEtikett] = []
    var aksetekst: (Double) -> String = { "\(Int($0.rounded()))" }
    /// Tiden fingeren peker på (hold og dra i grafen). Nil når du ikke peker.
    var pek: Binding<Date?>? = nil

    var body: some View {
        Chart {
            flateMerker
            ekstraMerker
            hovedMerker
            naaMerker
            hlMerker
            pekMerker
        }
        .tvPek(pek)
        .chartLegend(.hidden)
        .chartXScale(domain: dagStart...dagStart.addingTimeInterval(86400))
        .chartYScale(domain: domene)
        .chartXAxis { xAkse }
        .chartYAxis { yAkse }
        .frame(height: topp.isEmpty ? 240 : 280)
    }

    private var fortid: [TVGrafPunkt] {
        guard let naa else { return [] }
        let liste: [TVGrafPunkt] = punkter.filter { $0.tid <= naa }
        if let neste = punkter.first(where: { $0.tid > naa }) { return liste + [neste] }
        return liste
    }

    private var framtid: [TVGrafPunkt] {
        guard let naa else { return punkter }
        return punkter.filter { $0.tid >= naa.addingTimeInterval(-3600) }
    }

    @ChartContentBuilder
    private var flateMerker: some ChartContent {
        if !flate.isEmpty {
            ForEach(punkter) { p in
                AreaMark(x: .value("Tid", p.tid),
                         yStart: .value("Bunn", domene.lowerBound),
                         yEnd: .value("Verdi", ekstraForan ? (p.ekstra ?? p.verdi) : p.verdi))
                    .foregroundStyle(LinearGradient(colors: flate, startPoint: .top, endPoint: .bottom))
                    .interpolationMethod(.catmullRom)
            }
        }
    }

    @ChartContentBuilder
    private var ekstraMerker: some ChartContent {
        ForEach(punkter.filter { $0.ekstra != nil }) { p in
            LineMark(x: .value("Tid", p.tid), y: .value("Verdi", ekstraForan ? p.verdi : (p.ekstra ?? p.verdi)), series: .value("Del", "ekstra"))
                .foregroundStyle(ekstraFarge)
                .lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
                .interpolationMethod(.catmullRom)
        }
    }

    @ChartContentBuilder
    private var hovedMerker: some ChartContent {
        ForEach(fortid) { p in
            LineMark(x: .value("Tid", p.tid), y: .value("Verdi", verdi(p)), series: .value("Del", "før"))
                .foregroundStyle(farge.opacity(0.85))
                .lineStyle(StrokeStyle(lineWidth: 4, lineCap: .round, dash: [6, 7]))
                .interpolationMethod(.catmullRom)
        }
        ForEach(framtid) { p in
            LineMark(x: .value("Tid", p.tid), y: .value("Verdi", verdi(p)), series: .value("Del", "etter"))
                .foregroundStyle(farge)
                .lineStyle(StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                .interpolationMethod(.catmullRom)
        }
    }

    /// Linja og den store prikken der fingeren er.
    @ChartContentBuilder
    private var pekMerker: some ChartContent {
        if let t = pek?.wrappedValue, let p = naermest(t) {
            RuleMark(x: .value("Pek", p.tid))
                .foregroundStyle(Color.white)
                .lineStyle(StrokeStyle(lineWidth: 1.5))
            PointMark(x: .value("Tid", p.tid), y: .value("Verdi", verdi(p)))
                .symbol {
                    Circle().fill(Color.white)
                        .frame(width: 20, height: 20)
                        .overlay(Circle().stroke(Color.black.opacity(0.7), lineWidth: 2))
                }
        }
    }

    @ChartContentBuilder
    private var naaMerker: some ChartContent {
        if pek?.wrappedValue == nil, let naa, let p = naermest(naa) {
            RuleMark(x: .value("Nå", naa))
                .foregroundStyle(Color.white.opacity(0.35))
                .lineStyle(StrokeStyle(lineWidth: 1))
            PointMark(x: .value("Tid", p.tid), y: .value("Verdi", verdi(p)))
                .symbol {
                    Circle().fill(Color.white)
                        .frame(width: 10, height: 10)
                        .overlay(Circle().stroke(Color.black, lineWidth: 2.5))
                }
        }
    }

    @ChartContentBuilder
    private var hlMerker: some ChartContent {
        if visHL, let hoy = punkter.max(by: { verdi($0) < verdi($1) }), let lav = punkter.min(by: { verdi($0) < verdi($1) }) {
            PointMark(x: .value("Tid", hoy.tid), y: .value("Verdi", verdi(hoy)))
                .symbolSize(0)
                .annotation(position: .top, spacing: 4) {
                    Text("H").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.white.opacity(0.7))
                }
            PointMark(x: .value("Tid", lav.tid), y: .value("Verdi", verdi(lav)))
                .symbolSize(0)
                .annotation(position: .bottom, spacing: 4) {
                    Text("L").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.white.opacity(0.7))
                }
        }
    }

    private func verdi(_ p: TVGrafPunkt) -> Double { ekstraForan ? (p.ekstra ?? p.verdi) : p.verdi }

    private func naermest(_ d: Date) -> TVGrafPunkt? {
        punkter.min(by: { abs($0.tid.timeIntervalSince(d)) < abs($1.tid.timeIntervalSince(d)) })
    }

    @AxisContentBuilder
    private var xAkse: some AxisContent {
        AxisMarks(values: .stride(by: .hour, count: 6)) { _ in
            AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [2, 3]))
            AxisValueLabel(format: .dateTime.hour(.twoDigits(amPM: .omitted)), anchor: .topLeading)
        }
        AxisMarks(position: .top, values: topp.map(\.tid)) { v in
            AxisValueLabel(collisionResolution: .disabled) {
                TVToppVisning(etikett: topp.first { $0.tid == v.as(Date.self) })
            }
        }
    }

    @AxisContentBuilder
    private var yAkse: some AxisContent {
        AxisMarks(position: .trailing, values: .automatic(desiredCount: 6)) { v in
            AxisGridLine()
            AxisValueLabel {
                if let d = v.as(Double.self) { Text(aksetekst(d)) }
            }
        }
    }
}

/// Ett ikon eller tall i raden øverst.
struct TVToppVisning: View {
    let etikett: TVToppEtikett?

    var body: some View {
        if let e = etikett {
            if let i = e.ikon {
                Image(systemName: i)
                    .symbolRenderingMode(.multicolor)
                    .font(.system(size: 17))
                    .rotationEffect(.degrees(e.rotasjon ?? 0))
                    .foregroundStyle(Color.white)
            } else if let t = e.tekst {
                Text(t).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.white.opacity(0.8))
            }
        }
    }
}

/// Søylene for nedbøren time for time, med nivåene Lett, Moderat og Kraftig.
struct TVSoyleGraf: View {
    let punkter: [TVGrafPunkt]
    let dagStart: Date
    let naa: Date?
    /// Tiden fingeren peker på (hold og dra i grafen).
    var pek: Binding<Date?>? = nil

    var body: some View {
        let maks: Double = Swift.max(10, (punkter.map(\.verdi).max() ?? 0) * 1.15)
        let valgt: TVGrafPunkt? = pek?.wrappedValue.flatMap { t in punkter.min(by: { abs($0.tid.timeIntervalSince(t)) < abs($1.tid.timeIntervalSince(t)) }) }
        Chart {
            ForEach(punkter) { p in
                BarMark(x: .value("Tid", p.tid, unit: .hour), y: .value("mm", p.verdi), width: .ratio(0.6))
                    .foregroundStyle(p.sno ? Color.white : TVSymbol.regnBla)
                    .opacity(valgt.map { $0.id == p.id ? 1 : 0.35 } ?? ((naa.map { p.tid.addingTimeInterval(3600) < $0 } ?? false) ? 0.5 : 1))
                    .cornerRadius(2)
            }
            if let valgt {
                RuleMark(x: .value("Pek", valgt.tid.addingTimeInterval(1800)))
                    .foregroundStyle(Color.white)
                    .lineStyle(StrokeStyle(lineWidth: 1.5))
            }
            RuleMark(y: .value("Lett", 2.5))
                .foregroundStyle(Color.white.opacity(0.2))
                .annotation(position: .bottom, alignment: .leading) { niva("Lett") }
            RuleMark(y: .value("Moderat", 7.6))
                .foregroundStyle(Color.white.opacity(0.2))
                .annotation(position: .bottom, alignment: .leading) { niva("Moderat") }
            RuleMark(y: .value("Kraftig", maks))
                .foregroundStyle(Color.white.opacity(0.2))
                .annotation(position: .bottom, alignment: .leading) { niva("Kraftig") }
            if let naa {
                RuleMark(x: .value("Nå", naa)).foregroundStyle(Color.white.opacity(0.35))
            }
        }
        .tvPek(pek)
        .chartXScale(domain: dagStart...dagStart.addingTimeInterval(86400))
        .chartYScale(domain: 0...maks)
        .chartYAxis(.hidden)
        .chartXAxis {
            AxisMarks(values: .stride(by: .hour, count: 6)) { _ in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [2, 3]))
                AxisValueLabel(format: .dateTime.hour(.twoDigits(amPM: .omitted)), anchor: .topLeading)
            }
        }
        .frame(height: 260)
    }

    private func niva(_ t: String) -> some View {
        Text(t).font(.system(size: 13, weight: .bold)).foregroundStyle(Color.white.opacity(0.6))
            .padding(.horizontal, 5).padding(.vertical, 1)
            .background(Color.black.opacity(0.4), in: RoundedRectangle(cornerRadius: 4))
    }
}

/// Sjansen for nedbør gjennom døgnet (0–100 %). Timene som har vært er skravert.
struct TVSjanseGraf: View {
    let punkter: [TVGrafPunkt]
    let dagStart: Date
    let naa: Date?

    var body: some View {
        Chart {
            ForEach(punkter) { p in
                LineMark(x: .value("Tid", p.tid), y: .value("Sjanse", p.verdi))
                    .foregroundStyle(TVSymbol.regnBla)
                    .lineStyle(StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
                    .interpolationMethod(.monotone)
            }
            if let naa, let p = punkter.min(by: { abs($0.tid.timeIntervalSince(naa)) < abs($1.tid.timeIntervalSince(naa)) }) {
                PointMark(x: .value("Tid", p.tid), y: .value("Sjanse", p.verdi))
                    .symbol {
                        Circle().fill(Color.white).frame(width: 9, height: 9).overlay(Circle().stroke(Color.black, lineWidth: 2))
                    }
            }
        }
        .chartXScale(domain: dagStart...dagStart.addingTimeInterval(86400))
        .chartYScale(domain: 0...100)
        .chartXAxis {
            AxisMarks(values: .stride(by: .hour, count: 6)) { _ in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [2, 3]))
                AxisValueLabel(format: .dateTime.hour(.twoDigits(amPM: .omitted)), anchor: .topLeading)
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: [0, 20, 40, 60, 80, 100]) { v in
                AxisGridLine()
                AxisValueLabel {
                    if let d = v.as(Double.self) { Text("\(Int(d)) %") }
                }
            }
        }
        .chartBackground { proxy in
            GeometryReader { geo in
                if let naa, let ramme = proxy.plotFrame {
                    let r: CGRect = geo[ramme]
                    let x: CGFloat = Swift.max(0, Swift.min(r.width, proxy.position(forX: naa) ?? 0))
                    TVSkravur()
                        .frame(width: x, height: r.height)
                        .position(x: r.minX + x / 2, y: r.midY)
                }
            }
        }
        .frame(height: 240)
    }
}

extension View {
    /// Hold og dra i grafen for å peke på en tid (Swift Charts tar seg av fingeren og rulling).
    @ViewBuilder
    func tvPek(_ pek: Binding<Date?>?) -> some View {
        if let pek {
            chartXSelection(value: pek)
        } else {
            self
        }
    }
}
