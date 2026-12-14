import SwiftUI
import Charts

/* ---------------- Skjold Torden: Dagsforløp ---------------- */
// Dagsvelger øverst (S M T O T F L), dagens høyeste og laveste, temperaturen time for time (faktisk eller føles som) med H og L, og
// sjansen for nedbør time for time.

private enum TempValg: Hashable { case faktisk, folesSom }

private struct TempPunkt: Identifiable {
    let t: VaerTime
    let v: Double
    var id: Double { t.tid }
}

struct DagsforlopView: View {
    @Environment(TordenStore.self) private var store
    let dato: String
    /// Inne i «Andre forhold»: en uke i dagsvelgeren og ingen kreditering (den står nederst på siden).
    var innebygd = false
    @State private var valgt: String = ""
    @State private var tempValg: TempValg = .faktisk

    var body: some View {
        let v = store.vaer
        let alle = v?.datoer ?? []
        let datoer = innebygd ? Array(alle.prefix(7)) : alle
        let d = valgt.isEmpty ? dato : valgt
        let timer = v?.timer?[d] ?? []
        let dag = v?.dager?.first { $0.dato == d }
        VStack(alignment: .leading, spacing: 20) {
            // Dagsvelgeren: S M T O T F L med datoen under. Den valgte dagen har en gullsirkel.
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(datoer, id: \.self) { x in
                        Button { withAnimation(.snappy) { valgt = x } } label: {
                            VStack(spacing: 8) {
                                Text(F.forbokstav(x)).font(S.sora(14, .semibold)).foregroundStyle(T.dempet)
                                Text(F.dagNr(x))
                                    .font(S.sora(20, .semibold))
                                    .foregroundStyle(x == d ? T.paGull : T.tekst)
                                    .frame(width: 44, height: 44)
                                    .background { if x == d { Circle().fill(T.gullLys) } }
                            }
                            .frame(minWidth: 44, maxWidth: .infinity)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel(F.langDato(x))
                        .accessibilityAddTraits(x == d ? .isSelected : [])
                    }
                }
                .frame(minWidth: innebygd ? 320 : nil)
                .padding(.vertical, 4)
            }
            .scrollIndicators(.hidden)

            Text(F.langDato(d)).font(S.sora(18, .semibold)).foregroundStyle(T.tekst).frame(maxWidth: .infinity)
            Divider().overlay(T.linje)

            let temp = timer.compactMap(\.temp)
            HStack(alignment: .center, spacing: 14) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 12) {
                        TempTekst(verdi: dag?.tmaks ?? temp.max(), font: S.tall(58))
                        VaerSymbol(kode: dagKode(dag?.symbol), storrelse: 48, animert: true)
                    }
                    Text("H: \(F.grad(dag?.tmaks ?? temp.max()))  L: \(F.grad(dag?.tmin ?? temp.min()))").font(S.sora(16, .semibold)).foregroundStyle(T.dempet)
                }
                Spacer()
                Text(dag?.tekst ?? "").font(S.sora(16)).foregroundStyle(T.dempet).multilineTextAlignment(.trailing)
            }

            if timer.isEmpty {
                Text("Ingen timer for denne dagen.").font(S.sora(15)).foregroundStyle(T.dempet)
            } else {
                symbolRad(timer)
                tempGraf(timer)
                Segmentvalg(tittel: "Temperatur", valg: $tempValg, alternativer: [(.faktisk, "Faktisk"), (.folesSom, "Føles som")])
                    .frame(maxWidth: 320)
                    .frame(maxWidth: .infinity)
                Text(tempValg == .faktisk ? "Den faktiske temperaturen." : "Slik det kjennes med vinden (vindavkjøling).")
                    .font(S.sora(14)).foregroundStyle(T.dempet).frame(maxWidth: .infinity)
                nedborGraf(timer)
            }
            if !innebygd { KrediteringLinje(kilder: ["met"]) }
        }
        .onAppear { if valgt.isEmpty { valgt = dato } }
        .onChange(of: dato) { _, ny in valgt = ny }
    }

    /// Symbolene annenhver time over grafen.
    private func symbolRad(_ timer: [VaerTime]) -> some View {
        let utvalg = timer.enumerated().filter { $0.offset % 2 == 0 }.map(\.element).prefix(12)
        return HStack(spacing: 0) {
            ForEach(Array(utvalg)) { t in
                VaerSymbol(kode: t.symbol, storrelse: 24).frame(maxWidth: .infinity)
            }
        }
        .accessibilityHidden(true)
    }

    private func verdi(_ t: VaerTime) -> Double? {
        tempValg == .faktisk ? t.temp : F.folesSom(temp: t.temp, vind: t.vind)
    }

    private func tempGraf(_ timer: [VaerTime]) -> some View {
        let punkter: [TempPunkt] = timer.compactMap { t in verdi(t).map { TempPunkt(t: t, v: $0) } }
        let maks = punkter.max { $0.v < $1.v }
        let min = punkter.min { $0.v < $1.v }
        let lav = (min?.v ?? 0) - 2, hoy = (maks?.v ?? 0) + 2
        return Chart {
            ForEach(punkter) { p in
                AreaMark(x: .value("Tid", p.t.dato), yStart: .value("Bunn", lav), yEnd: .value("Temp", p.v))
                    .interpolationMethod(.monotone)
                    .foregroundStyle(LinearGradient(colors: [T.regn.opacity(0.35), T.regn.opacity(0.06)], startPoint: .top, endPoint: .bottom))
                LineMark(x: .value("Tid", p.t.dato), y: .value("Temp", p.v))
                    .interpolationMethod(.monotone)
                    .foregroundStyle(T.regn)
                    .lineStyle(StrokeStyle(lineWidth: 3))
            }
            if let maks {
                PointMark(x: .value("Tid", maks.t.dato), y: .value("Temp", maks.v))
                    .symbolSize(110).foregroundStyle(.white)
                    .annotation(position: .top) { Text("H").font(S.sora(13, .semibold)).foregroundStyle(.white) }
            }
            if let min, min.id != maks?.id {
                PointMark(x: .value("Tid", min.t.dato), y: .value("Temp", min.v))
                    .symbolSize(110).foregroundStyle(.white)
                    .annotation(position: .top) { Text("L").font(S.sora(13, .semibold)).foregroundStyle(.white) }
            }
        }
        .chartYScale(domain: lav...hoy)
        .chartXAxis {
            AxisMarks(values: .stride(by: .hour, count: 6)) { x in
                AxisValueLabel { if let d = x.as(Date.self) { Text(F.formater("HH", tz: store.tz).string(from: d)).font(S.sora(13)).foregroundStyle(T.dempet) } }
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { y in
                AxisGridLine().foregroundStyle(Color.white.opacity(0.12))
                AxisValueLabel { if let d = y.as(Double.self) { Text(F.grad(d)).font(S.sora(13)).foregroundStyle(T.dempet) } }
            }
        }
        .frame(height: 230)
        .padding(22)
        .kort()
        .accessibilityLabel("Temperaturen gjennom dagen, høyest \(F.grad(maks?.v)), lavest \(F.grad(min?.v))")
    }

    private func nedborGraf(_ timer: [VaerTime]) -> some View {
        let maks = timer.compactMap(\.sjanse).max() ?? 0
        let sum = timer.reduce(0.0) { $0 + ($1.nedbor ?? 0) }
        return VStack(alignment: .leading, spacing: 4) {
            Text("Sjanse for nedbør").font(S.sora(24, .semibold)).foregroundStyle(T.tekst)
            Text("Dagens sjanse: \(F.heltall(maks)) % · \(F.komma(sum)) mm").font(S.sora(16)).foregroundStyle(T.dempet)
            Chart(timer) { t in
                BarMark(x: .value("Tid", t.dato, unit: .hour), y: .value("Sjanse", max(t.sjanse ?? 0, 3)), width: .ratio(0.7))
                    .foregroundStyle((t.sjanse ?? 0) >= 30 ? T.regn : T.regnMork.opacity(0.6))
                    .cornerRadius(3)
            }
            .chartYScale(domain: 0...100)
            .chartYAxis(.hidden)
            .chartXAxis {
                AxisMarks(values: .stride(by: .hour, count: 6)) { x in
                    AxisValueLabel { if let d = x.as(Date.self) { Text(F.formater("HH", tz: store.tz).string(from: d)).font(S.sora(13)).foregroundStyle(T.dempet) } }
                }
            }
            .frame(height: 170)
            .padding(.top, 14)
        }
        .padding(22)
        .kort()
    }
}
