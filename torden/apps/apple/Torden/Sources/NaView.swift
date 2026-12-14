import SwiftUI
import Charts

/* ---------------- Skjold Torden: Nå ---------------- */
// Stor temperatur, vindskive til høyre, værteksten i stor skrift, neste døgn, nedbør de neste 90 minuttene, farevarsler
// og de neste timene. «Lufttrykk, sol og måne» åpner Detaljer.

struct NaView: View {
    @Environment(TordenStore.self) private var store

    var body: some View {
        if let v = store.vaer, let na = v.na {
            VStack(alignment: .leading, spacing: 22) {
                Text("NÅ · KL. \(F.klokke(Date().timeIntervalSince1970 * 1000, tz: store.tz))")
                    .font(S.mono(15, .semibold)).tracking(1.6)
                    .foregroundStyle(T.dempet)
                    .padding(.top, 18)

                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(F.grad(na.temp))
                            .font(S.tall(108))
                            .foregroundStyle(T.tekst)
                            .minimumScaleFactor(0.5)
                            .lineLimit(1)
                            .accessibilityLabel("\(F.grad(na.temp)), \(na.tekst ?? "")")
                        Text("Føles som \(F.grad(na.folesSom))")
                            .font(S.sora(20))
                            .foregroundStyle(T.dempet)
                    }
                    Spacer(minLength: 12)
                    VStack(alignment: .trailing, spacing: 8) {
                        VindSkive(vind: na.vind, retning: na.retning)
                            .padding(.top, 14)
                        Text(na.vindNavn ?? "–").font(S.sora(19, .semibold)).foregroundStyle(T.tekst)
                        Text(vindLinje(na)).font(S.sora(15)).foregroundStyle(T.dempet).multilineTextAlignment(.trailing)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("Vind \(F.komma(na.vind)) meter per sekund, \(na.vindNavn ?? ""), fra \(na.fra ?? F.retningOrd(na.retning))")
                }

                ForEach(v.farevarsler ?? []) { FarevarselKort(varsel: $0, tz: store.tz) }

                if let b = v.beskrivelse, !b.isEmpty {
                    Text(b)
                        .font(S.sora(29, .semibold, .title))
                        .foregroundStyle(T.tekst)
                        .lineSpacing(2)
                        .fixedSize(horizontal: false, vertical: true)
                }

                nesteDogn(v)

                if let n = store.nowcast { NedborKort(nowcast: n, tz: store.tz) }

                Button { withAnimation { store.underside = .detaljer } } label: {
                    HStack {
                        Text("Lufttrykk, vind, sol og måne").font(S.sora(19, .semibold))
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 17, weight: .semibold))
                    }
                    .foregroundStyle(T.tekst)
                    .padding(.vertical, 10)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                nesteTimer(v)

                KrediteringLinje(kilder: v.kreditering ?? ["met"])
            }
        }
    }

    private func vindLinje(_ na: Na) -> String {
        var s = "fra \(na.fra ?? F.retningOrd(na.retning)), m/s"
        if let k = na.kast, k >= (na.vind ?? 0) + 2 { s += "\nkast \(F.heltall(k))" }
        return s
    }

    @ViewBuilder
    private func nesteDogn(_ v: Vaer) -> some View {
        let naa = Date().timeIntervalSince1970 * 1000
        let timer = v.alleTimer.filter { $0.tid >= naa - 3600e3 && $0.tid <= naa + 24 * 3600e3 }
        let temp = timer.compactMap(\.temp)
        if let maks = temp.max(), let min = temp.min() {
            HStack(spacing: 18) {
                (Text("Neste døgn: maks ").foregroundColor(T.dempet) + Text(F.grad(maks)).foregroundColor(T.temp(maks)).bold())
                (Text("min ").foregroundColor(T.dempet) + Text(F.grad(min)).foregroundColor(T.temp(min)).bold())
            }
            .font(S.sora(19))
        }
    }

    @ViewBuilder
    private func nesteTimer(_ v: Vaer) -> some View {
        let naa = Date().timeIntervalSince1970 * 1000
        let timer = Array(v.alleTimer.filter { $0.tid >= naa - 3600e3 }.prefix(24))
        if !timer.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                Text("De neste timene").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                ScrollView(.horizontal) {
                    HStack(spacing: 16) {
                        ForEach(timer) { t in
                            VStack(spacing: 8) {
                                Text(F.time(t.tid, tz: store.tz)).font(S.mono(13)).foregroundStyle(T.dempet)
                                VaerSymbol(kode: t.symbol, storrelse: 34, animert: t.id == timer.first?.id)
                                TempTekst(verdi: t.temp, font: S.sora(16, .semibold))
                                Text((t.nedbor ?? 0) >= 0.1 ? F.komma(t.nedbor) : " ").font(S.sora(12)).foregroundStyle(T.regn)
                            }
                            .frame(minWidth: 40)
                            .accessibilityElement(children: .combine)
                        }
                    }
                    .padding(.horizontal, 18).padding(.vertical, 16)
                }
                .scrollIndicators(.hidden)
                .kort(radius: 26)
            }
        }
    }
}

/// «Nedbør neste 90 min» som en myk graf.
struct NedborKort: View {
    let nowcast: Nowcast
    let tz: String

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .firstTextBaseline) {
                Text("Nedbør neste 90 min").font(S.sora(19, .semibold)).foregroundStyle(T.tekst)
                Spacer()
                Text(kortTekst).font(S.sora(15, .semibold)).foregroundStyle(T.regn).multilineTextAlignment(.trailing)
            }
            if nowcast.dekning == false {
                Text("Stedet er utenfor radaren. Se varselet time for time.").font(S.sora(15)).foregroundStyle(T.dempet)
            } else {
                let p = nowcast.punkter ?? []
                let start = p.first?.tid ?? 0
                Chart(p) { x in
                    AreaMark(x: .value("Minutter", (x.tid - start) / 60000), y: .value("mm/t", x.mm ?? 0))
                        .interpolationMethod(.monotone)
                        .foregroundStyle(LinearGradient(colors: [T.regn.opacity(0.45), T.regn.opacity(0.12)], startPoint: .top, endPoint: .bottom))
                    LineMark(x: .value("Minutter", (x.tid - start) / 60000), y: .value("mm/t", x.mm ?? 0))
                        .interpolationMethod(.monotone)
                        .foregroundStyle(T.regn)
                        .lineStyle(StrokeStyle(lineWidth: 2.5))
                }
                .chartYScale(domain: 0...max(1.5, (p.compactMap(\.mm).max() ?? 0) * 1.15))
                .chartXScale(domain: 0...90)
                .chartXAxis {
                    AxisMarks(values: [0, 30, 60, 90]) { v in
                        AxisValueLabel {
                            let m = v.as(Double.self) ?? 0
                            Text(m == 0 ? "Nå" : m == 90 ? "90 min" : "\(Int(m))").font(S.sora(13)).foregroundStyle(T.dempet)
                        }
                    }
                }
                .chartYAxis {
                    AxisMarks(values: .automatic(desiredCount: 3)) { _ in AxisGridLine().foregroundStyle(Color.white.opacity(0.12)) }
                }
                .frame(height: 120)
                .accessibilityLabel(nowcast.tekst ?? "Nedbør de neste 90 minuttene")
            }
        }
        .padding(22)
        .kort()
    }

    private var kortTekst: String {
        let maks = (nowcast.punkter ?? []).compactMap(\.mm).max() ?? 0
        if nowcast.dekning == false { return "" }
        if maks < 0.1 { return "Opphold" }
        if maks < 1 { return "Svak nedbør" }
        if maks < 4 { return "Nedbør" }
        return "Kraftig nedbør"
    }
}

struct FarevarselKort: View {
    let varsel: Farevarsel
    let tz: String
    @State private var apen = false

    var body: some View {
        Button { withAnimation(.easeInOut(duration: 0.2)) { apen.toggle() } } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 10) {
                    Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(T.farevarsel(varsel.nivaa))
                    Text(varsel.tittel ?? "Farevarsel").font(S.sora(16, .semibold)).foregroundStyle(T.tekst).multilineTextAlignment(.leading)
                    Spacer()
                    Image(systemName: apen ? "chevron.up" : "chevron.down").foregroundStyle(T.dempet)
                }
                if apen {
                    if let o = varsel.omrade { Text(o).font(S.sora(14, .semibold)).foregroundStyle(T.dempet) }
                    if let b = varsel.beskrivelse { Text(b).font(S.sora(15)).foregroundStyle(T.tekst) }
                    if let r = varsel.raad { Text(r).font(S.sora(14)).foregroundStyle(T.dempet) }
                    Text("Fra \(F.klokke(varsel.fra, tz: tz)) til \(F.klokke(varsel.til, tz: tz)) · Farevarsel fra MET Norway")
                        .font(S.sora(12)).foregroundStyle(T.svak)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .background(T.farevarsel(varsel.nivaa).opacity(0.14), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .glass(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}
