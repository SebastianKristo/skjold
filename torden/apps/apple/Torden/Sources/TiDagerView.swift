import SwiftUI
import Charts

/* ---------------- Skjold Torden: 10 dager (tabell eller graf) ---------------- */
// Tabell: ett kort per dag med periodene 00–06, 06–12, 12–18 og 18–00 (symbol, temperatur, nedbør som intervall, vind
// med kast og pil) og «Detaljer» som foldes ut med time for time. Graf: temperatur og nedbør de neste 48 timene, vinden, og spennet per dag.

enum Varselvisning: String { case tabell, graf }

struct TiDagerView: View {
    @Environment(TordenStore.self) private var store
    @AppStorage("torden.varselvisning") private var visning: String = Varselvisning.tabell.rawValue

    var body: some View {
        let valg = Binding<Varselvisning>(get: { Varselvisning(rawValue: visning) ?? .tabell }, set: { visning = $0.rawValue })
        VStack(alignment: .leading, spacing: 18) {
            Segmentvalg(tittel: "Vis som", valg: valg, alternativer: [(.tabell, "Tabell"), (.graf, "Graf")])
                .frame(maxWidth: 240)
            if let v = store.vaer {
                if valg.wrappedValue == .tabell {
                    ForEach(Array((v.perioder ?? []).prefix(10))) { d in
                        DagKort(dag: d, timer: v.timer?[d.dato] ?? [], tz: store.tz)
                    }
                    Text("Nedbør i mm. Vind i m/s, vindkast i parentes. Pilen viser vindretningen. «Detaljer» viser time for time, og dagen øverst åpner dagsforløpet.")
                        .font(S.sora(14)).foregroundStyle(T.dempet)
                } else {
                    VarselGraf(vaer: v, tz: store.tz)
                }
                KrediteringLinje(kilder: ["met"])
            }
        }
        .padding(.top, 4)
    }
}

struct DagKort: View {
    @Environment(TordenStore.self) private var store
    let dag: PeriodeDag
    let timer: [VaerTime]
    let tz: String
    @State private var apen = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { withAnimation { store.underside = .dagsforlop(dag.dato) } } label: {
                HStack {
                    Text(tittel).font(S.sora(19, .semibold)).foregroundStyle(T.tekst)
                    Spacer()
                    Image(systemName: "chevron.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(T.dempet)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.bottom, 12)
            .accessibilityHint("Åpner dagsforløpet")

            Rad(tid: "Tid", symbol: nil, temp: nil, nedbor: "mm", vind: "m/s", topp: true)
            ForEach(dag.perioder) { p in
                Divider().overlay(T.linje)
                Rad(tid: p.navn, symbol: p.symbol, temp: p.temp, nedbor: F.nedbor(p.nedborMin, p.nedborMaks, p.nedbor),
                    vind: F.heltall(p.vind), kast: p.kast, retning: p.retning)
            }
            if apen {
                ForEach(timer) { t in
                    Divider().overlay(T.linje)
                    Rad(tid: F.klokke(t.tid, tz: tz), symbol: t.symbol, temp: t.temp, nedbor: F.nedbor(t.nedborMin, t.nedborMaks, t.nedbor),
                        vind: F.heltall(t.vind), kast: t.kast, retning: t.retning, liten: true)
                }
            }
            Divider().overlay(T.linje)
            Button { withAnimation(.easeInOut(duration: 0.25)) { apen.toggle() } } label: {
                HStack(spacing: 8) {
                    Text(apen ? "Skjul detaljer" : "Detaljer")
                    Image(systemName: apen ? "chevron.up" : "chevron.down").font(.system(size: 13, weight: .semibold))
                }
                .font(S.sora(16))
                .foregroundStyle(T.tekst.opacity(0.85))
                .frame(maxWidth: .infinity, minHeight: 50)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(timer.isEmpty)
        }
        .padding(.horizontal, 22).padding(.top, 20).padding(.bottom, 6)
        .kort()
    }

    private var tittel: String {
        let n = F.dagNavn(dag.dato, tz: tz)
        return n == "I dag" || n == "I morgen" ? "\(n), \(F.dagMnd(dag.dato))" : F.langDato(dag.dato)
    }
}

/// Én rad i tabellen: tid, symbol, temperatur, nedbør og vind (kast) med pil.
private struct Rad: View {
    let tid: String
    let symbol: String?
    let temp: Double?
    let nedbor: String
    let vind: String
    var kast: Double? = nil
    var retning: Double? = nil
    var topp = false
    var liten = false

    var body: some View {
        HStack(spacing: 4) {
            Text(tid).font(topp ? S.sora(14) : S.sora(liten ? 15 : 17)).foregroundStyle(topp ? T.dempet : T.tekst)
                .lineLimit(1).minimumScaleFactor(0.8).frame(width: 54, alignment: .leading)
            Group {
                if let symbol { VaerSymbol(kode: symbol, storrelse: liten ? 30 : 36) } else { Color.clear.frame(width: 36, height: 1) }
            }
            .frame(width: 40)
            Group {
                if topp { Text("°C").font(S.sora(14)).foregroundStyle(T.dempet) }
                else { TempTekst(verdi: temp, font: S.sora(liten ? 17 : 21, .semibold)) }
            }
            .frame(width: 46, alignment: .trailing)
            Text(nedbor).font(topp ? S.sora(14) : S.sora(liten ? 15 : 17)).foregroundStyle(topp ? T.dempet : T.regn)
                .lineLimit(1).minimumScaleFactor(0.75)
                .frame(maxWidth: .infinity, alignment: .trailing).monospacedDigit()
            HStack(spacing: 4) {
                if topp { Text(vind).font(S.sora(14)).foregroundStyle(T.dempet) }
                else {
                    Text(vind).font(S.sora(liten ? 15 : 17)).foregroundStyle(T.tekst)
                    if let kast { Text("(\(F.heltall(kast)))").font(S.sora(liten ? 15 : 17)).foregroundStyle(T.dempet) }
                    VindPil(retning: retning, storrelse: 14).foregroundStyle(T.tekst).frame(width: 16)
                }
            }
            .lineLimit(1)
            .frame(width: 78, alignment: .trailing)
            .monospacedDigit()
        }
        .padding(.vertical, topp ? 6 : (liten ? 8 : 14))
        .accessibilityElement(children: .combine)
    }
}

/// Grafen: temperatur og nedbør de neste 48 timene, vinden og spennet per dag.
struct VarselGraf: View {
    let vaer: Vaer
    let tz: String

    var body: some View {
        let naa = Date().timeIntervalSince1970 * 1000
        let timer = vaer.alleTimer.filter { $0.tid >= naa - 3600e3 && $0.tid <= naa + 48 * 3600e3 }
        let temp = timer.compactMap(\.temp)
        let lav = (temp.min() ?? 0) - 2, hoy = (temp.max() ?? 0) + 2
        let maksMm = max(2, timer.compactMap(\.nedbor).max() ?? 0)
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Temperatur og nedbør, 48 timer").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                Chart {
                    ForEach(timer) { t in
                        BarMark(x: .value("Tid", t.dato, unit: .hour), yStart: .value("Bunn", lav), yEnd: .value("Nedbør", lav + ((t.nedbor ?? 0) / maksMm) * (hoy - lav) * 0.6))
                            .foregroundStyle(T.regn.opacity(0.55))
                            .opacity((t.nedbor ?? 0) >= 0.1 ? 1 : 0)
                    }
                    ForEach(timer) { t in
                        if let v = t.temp {
                            LineMark(x: .value("Tid", t.dato, unit: .hour), y: .value("Temperatur", v))
                                .interpolationMethod(.monotone)
                                .foregroundStyle(LinearGradient(colors: [T.varm, T.kald], startPoint: .top, endPoint: .bottom))
                                .lineStyle(StrokeStyle(lineWidth: 3))
                        }
                    }
                    RuleMark(y: .value("Null", 0)).foregroundStyle(Color.white.opacity(0.25)).lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))
                }
                .chartYScale(domain: lav...hoy)
                .chartXAxis {
                    AxisMarks(values: .stride(by: .hour, count: 6)) { v in
                        AxisGridLine().foregroundStyle(Color.white.opacity(0.08))
                        AxisValueLabel {
                            if let d = v.as(Date.self) { Text(F.formater("HH", tz: tz).string(from: d)).font(S.sora(12)).foregroundStyle(T.dempet) }
                        }
                    }
                }
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { v in
                        AxisGridLine().foregroundStyle(Color.white.opacity(0.1))
                        AxisValueLabel { if let d = v.as(Double.self) { Text(F.grad(d)).font(S.sora(12)).foregroundStyle(T.dempet) } }
                    }
                }
                .frame(height: 220)
                Text("Søylene er nedbør (høyest \(F.komma(maksMm)) mm i timen).").font(S.sora(13)).foregroundStyle(T.dempet)
            }
            .padding(20).kort()

            VStack(alignment: .leading, spacing: 10) {
                Text("Vind og kast, m/s").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                Chart {
                    ForEach(timer) { t in
                        if let k = t.kast {
                            AreaMark(x: .value("Tid", t.dato, unit: .hour), y: .value("Kast", k))
                                .interpolationMethod(.monotone)
                                .foregroundStyle(Color.white.opacity(0.10))
                        }
                    }
                    ForEach(timer) { t in
                        if let v = t.vind {
                            LineMark(x: .value("Tid", t.dato, unit: .hour), y: .value("Vind", v))
                                .interpolationMethod(.monotone)
                                .foregroundStyle(T.tekst)
                                .lineStyle(StrokeStyle(lineWidth: 2.5))
                        }
                    }
                }
                .chartXAxis {
                    AxisMarks(values: .stride(by: .hour, count: 6)) { v in
                        AxisValueLabel { if let d = v.as(Date.self) { Text(F.formater("HH", tz: tz).string(from: d)).font(S.sora(12)).foregroundStyle(T.dempet) } }
                    }
                }
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                        AxisGridLine().foregroundStyle(Color.white.opacity(0.1))
                        AxisValueLabel { if let d = v.as(Double.self) { Text(F.heltall(d)).font(S.sora(12)).foregroundStyle(T.dempet) } }
                    }
                }
                .frame(height: 140)
            }
            .padding(20).kort()

            VStack(alignment: .leading, spacing: 12) {
                Text("Dag for dag").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                let dager = Array((vaer.dager ?? []).prefix(10))
                Chart {
                    ForEach(dager) { d in
                        if let a = d.tmin, let b = d.tmaks {
                            BarMark(x: .value("Dag", F.kortUkedag(d.dato) + " " + F.dagNr(d.dato)), yStart: .value("Lav", a), yEnd: .value("Høy", max(b, a + 0.4)), width: .fixed(12))
                                .foregroundStyle(LinearGradient(colors: [T.varm, T.kald], startPoint: .top, endPoint: .bottom))
                                .cornerRadius(6)
                        }
                    }
                }
                .chartXAxis {
                    AxisMarks { v in AxisValueLabel { if let s = v.as(String.self) { Text(s).font(S.sora(11)).foregroundStyle(T.dempet) } } }
                }
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { v in
                        AxisGridLine().foregroundStyle(Color.white.opacity(0.1))
                        AxisValueLabel { if let d = v.as(Double.self) { Text(F.grad(d)).font(S.sora(12)).foregroundStyle(T.dempet) } }
                    }
                }
                .frame(height: 180)
            }
            .padding(20).kort()
        }
    }
}
