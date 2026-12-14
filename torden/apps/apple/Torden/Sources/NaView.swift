import SwiftUI
import Charts

/* ---------------- Skjold Torden: Nå ---------------- */
// Brukes når serveren er for gammel til værsiden (/api/vaerside, se VaersideView.swift). NedborGraf og FarevarselKort
// brukes også på værsiden.
// Som i referansen: «Nå», stor temperatur og «Føles som» til venstre, vindskiva med vindnavn og retning til høyre,
// farevarsler, værteksten i stor skrift med ↑ maks og ↓ min, nedbør de neste 90 minuttene som graf og de neste timene.

struct NaView: View {
    @Environment(TordenStore.self) private var store

    var body: some View {
        if let v = store.vaer, let na = v.na {
            VStack(alignment: .leading, spacing: 22) {
                Text("Nå")
                    .font(S.sora(20, .semibold))
                    .foregroundStyle(T.tekst)
                    .padding(.top, 10)

                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(F.grad(na.temp))
                            .font(S.tall(112))
                            .foregroundStyle(T.tekst)
                            .minimumScaleFactor(0.5)
                            .lineLimit(1)
                            .contentTransition(.numericText())
                            .accessibilityLabel("\(F.grad(na.temp)), \(na.tekst ?? "")")
                        Text("Føles som \(F.grad(na.folesSom))")
                            .font(S.sora(17))
                            .foregroundStyle(T.dempet)
                    }
                    Spacer(minLength: 12)
                    VStack(alignment: .trailing, spacing: 6) {
                        VindSkive(vind: na.vind, retning: na.retning, storrelse: 62)
                            .padding(.top, 20)
                            .padding(.bottom, 6)
                        Text(na.vindNavn ?? "–").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                        Text("fra \(na.fra ?? F.retningOrd(na.retning)) (m/s)").font(S.sora(15)).foregroundStyle(T.dempet)
                            .multilineTextAlignment(.trailing)
                        if let k = na.kast, k >= (na.vind ?? 0) + 2 {
                            Text("kast \(F.heltall(k))").font(S.sora(15)).foregroundStyle(T.dempet)
                        }
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("Vind \(F.komma(na.vind)) meter per sekund, \(na.vindNavn ?? ""), fra \(na.fra ?? F.retningOrd(na.retning))")
                }

                ForEach(v.farevarsler ?? []) { FarevarselKort(varsel: $0, tz: store.tz) }

                VStack(alignment: .leading, spacing: 10) {
                    if let b = v.beskrivelse, !b.isEmpty {
                        Text(b)
                            .font(S.sora(27, .regular, .title))
                            .foregroundStyle(T.tekst)
                            .lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true)
                    } else if let t = na.tekst {
                        Text(t).font(S.sora(27, .regular, .title)).foregroundStyle(T.tekst)
                    }
                    maksMin(v)
                }
                .padding(.top, 18)

                if let n = store.nowcast { NedborGraf(nowcast: n, tz: store.tz).padding(.top, 10) }

                nesteTimer(v)

                Button { withAnimation { store.fane = .forhold } } label: {
                    HStack {
                        Text("Andre forhold: lufttrykk, vind, sol og måne").font(S.sora(17, .semibold))
                        Spacer()
                        Image(systemName: "chevron.right").font(.system(size: 15, weight: .semibold))
                    }
                    .foregroundStyle(T.tekst)
                    .padding(.vertical, 8)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                KrediteringLinje(kilder: v.kreditering ?? ["met"])
            }
        }
    }

    /// «↑ maks ↓ min» for det neste døgnet.
    @ViewBuilder
    private func maksMin(_ v: Vaer) -> some View {
        let naa = Date().timeIntervalSince1970 * 1000
        let timer = v.alleTimer.filter { $0.tid >= naa - 3600e3 && $0.tid <= naa + 24 * 3600e3 }
        let temp = timer.compactMap(\.temp)
        if let maks = temp.max(), let min = temp.min() {
            HStack(spacing: 16) {
                Label { Text(F.grad(maks)) } icon: { Image(systemName: "arrow.up") }
                Label { Text(F.grad(min)) } icon: { Image(systemName: "arrow.down") }
            }
            .labelStyle(TettLabel())
            .font(S.sora(17))
            .foregroundStyle(T.dempet)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Neste døgn: høyest \(F.grad(maks)), lavest \(F.grad(min))")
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
                                Text(t.id == timer.first?.id ? "Nå" : F.time(t.tid, tz: store.tz)).font(S.mono(13)).foregroundStyle(T.dempet)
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

/// Symbolet tett inntil teksten (↑ -8°).
struct TettLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 4) { configuration.icon; configuration.title }
    }
}

/// «Nedbør neste 90 min» rett på himmelen (uten kort), med dråper i tre størrelser som skala.
struct NedborGraf: View {
    let nowcast: Nowcast
    let tz: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Circle().fill(T.regn).frame(width: 9, height: 9)
                Text("Nedbør neste 90 min").font(S.sora(17, .semibold)).foregroundStyle(T.tekst)
                Spacer()
                Text(kortTekst).font(S.sora(15, .semibold)).foregroundStyle(T.regn)
            }
            if nowcast.dekning == false {
                Text("Stedet er utenfor radaren. Se varselet time for time.").font(S.sora(15)).foregroundStyle(T.dempet)
            } else {
                let p = nowcast.punkter ?? []
                let start = p.first?.tid ?? 0
                HStack(alignment: .top, spacing: 8) {
                    Chart(p) { x in
                        AreaMark(x: .value("Minutter", (x.tid - start) / 60000), y: .value("mm/t", x.mm ?? 0))
                            .interpolationMethod(.monotone)
                            .foregroundStyle(LinearGradient(colors: [T.regn.opacity(0.45), T.regn.opacity(0.10)], startPoint: .top, endPoint: .bottom))
                        LineMark(x: .value("Minutter", (x.tid - start) / 60000), y: .value("mm/t", x.mm ?? 0))
                            .interpolationMethod(.monotone)
                            .foregroundStyle(T.tekst)
                            .lineStyle(StrokeStyle(lineWidth: 2))
                    }
                    .chartYScale(domain: 0...max(3, (p.compactMap(\.mm).max() ?? 0) * 1.15))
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
                        AxisMarks(values: [1.0, 2.0, 3.0]) { _ in AxisGridLine().foregroundStyle(Color.white.opacity(0.16)) }
                    }
                    .frame(height: 110)
                    // Skalaen: svak, middels og kraftig nedbør.
                    VStack(spacing: 0) {
                        Image(systemName: "drop.fill").font(.system(size: 13))
                        Spacer()
                        Image(systemName: "drop.halffull").font(.system(size: 11))
                        Spacer()
                        Image(systemName: "drop").font(.system(size: 9))
                    }
                    .foregroundStyle(T.dempet)
                    .frame(height: 84)
                    .accessibilityHidden(true)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(nowcast.tekst ?? "Nedbør de neste 90 minuttene: \(kortTekst)")
            }
        }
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
            .glass(RoundedRectangle(cornerRadius: 22, style: .continuous), tonet: T.farevarsel(varsel.nivaa).opacity(0.28))
        }
        .buttonStyle(.plain)
    }
}
