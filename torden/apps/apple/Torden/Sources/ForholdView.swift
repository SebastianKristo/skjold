import SwiftUI
import Charts

/* ---------------- Skjold Torden: Forhold ---------------- */
// Observasjoner fra nærmeste målestasjon (Frost, når serveren har en nøkkel), sola, UV, luftkvalitet og nordlys.

private enum ObsFelt: Hashable { case temp, nedbor, vind }

struct ForholdView: View {
    @Environment(TordenStore.self) private var store
    @State private var felt: ObsFelt = .temp

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("Observasjoner").font(S.sora(38, .semibold, .largeTitle)).foregroundStyle(T.tekst).padding(.top, 10)
            if let f = store.forhold {
                if let o = f.observasjoner, let punkter = o.punkter, !punkter.isEmpty {
                    observasjoner(o, punkter)
                } else {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Ingen målestasjon ennå").font(S.sora(19, .semibold)).foregroundStyle(T.tekst)
                        Text(f.observasjonerAv == true
                             ? "Observasjonene fra MET (Frost) er av på denne serveren. Administratoren kan slå dem på med en gratis Frost-nøkkel (FROST_CLIENT_ID)."
                             : "Fant ingen målestasjon i nærheten med ferske målinger.")
                            .font(S.sora(15)).foregroundStyle(T.dempet)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(22).kort()
                }
                solKort(f.sol ?? store.vaer?.sol)
                HStack(alignment: .top, spacing: 14) {
                    smaKort("sun.max", "UV nå", F.heltall(f.uv?.na), f.uv?.naNivaa ?? "")
                    smaKort("aqi.medium", "Luft", f.luft?.na?.nivaa ?? "–", f.luft == nil ? "Bare i Norge" : "Luftkvalitet")
                    smaKort("sparkles", "Nordlys", f.nordlys?.beste?.sjanse ?? "–", "Best sjanse")
                }
                Button { withAnimation { store.underside = .detaljer } } label: {
                    HStack {
                        Text("Alle detaljer").font(S.sora(18, .semibold))
                        Spacer()
                        Image(systemName: "chevron.right")
                    }
                    .foregroundStyle(T.tekst)
                    .padding(20)
                    .kort(radius: 24, tone: Color(hex: 0x4A3A9E))
                }
                .buttonStyle(.plain)
                KrediteringLinje(kilder: f.kreditering ?? ["met", "frost", "noaa"])
            } else {
                LasterVisning(tekst: "Henter forholdene …")
            }
        }
        .task(id: store.sted.id) { await store.hentForhold() }
    }

    private func observasjoner(_ o: Observasjoner, _ punkter: [ObsPunkt]) -> some View {
        let verdier: [(Double, Double)] = punkter.compactMap { p in
            let v: Double? = felt == .temp ? p.temp : felt == .nedbor ? p.nedbor : p.vind
            return v.map { (p.tid, $0) }
        }
        let siste = verdier.last
        let navn = felt == .temp ? "Temperatur" : felt == .nedbor ? "Nedbør" : "Vind"
        let enhet = felt == .temp ? "°" : felt == .nedbor ? " mm" : " m/s"
        let tall = verdier.map(\.1)
        return VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
                Text(o.stasjon?.navn ?? "Målestasjonen").font(S.sora(24, .semibold)).foregroundStyle(T.tekst)
                Text([o.stasjon?.moh.map { "\(F.heltall($0)) moh." }, o.stasjon?.avstandKm.map { "\(F.komma($0)) km unna" }].compactMap { $0 }.joined(separator: " · "))
                    .font(S.sora(15)).foregroundStyle(T.dempet)
            }
            Segment(valg: $felt, alternativer: [(.temp, "Temperatur"), (.nedbor, "Nedbør"), (.vind, "Vind")], hoyde: 50)
            if let siste {
                Text("\(navn) kl. \(F.klokke(siste.0, tz: store.tz))").font(S.sora(17)).foregroundStyle(T.tekst)
                Text(F.komma(siste.1) + enhet).font(S.tall(56)).foregroundStyle(felt == .temp ? T.temp(siste.1) : felt == .nedbor ? T.regn : T.tekst)
                Chart {
                    ForEach(verdier.indices, id: \.self) { i in
                        if felt == .nedbor {
                            BarMark(x: .value("Tid", F.dato(ms: verdier[i].0), unit: .hour), y: .value(navn, verdier[i].1))
                                .foregroundStyle(T.regn)
                        } else {
                            LineMark(x: .value("Tid", F.dato(ms: verdier[i].0)), y: .value(navn, verdier[i].1))
                                .foregroundStyle(Color(hex: 0x8FB4FF))
                                .lineStyle(StrokeStyle(lineWidth: 2.5))
                        }
                    }
                    if felt != .nedbor {
                        PointMark(x: .value("Tid", F.dato(ms: siste.0)), y: .value(navn, siste.1))
                            .symbolSize(90).foregroundStyle(Color(hex: 0x8FB4FF))
                    }
                }
                .chartYScale(domain: ((tall.min() ?? 0) - (felt == .nedbor ? 0 : 1))...((tall.max() ?? 1) + 1))
                .chartXAxis {
                    AxisMarks(values: .stride(by: .hour, count: 6)) { x in
                        AxisValueLabel { if let d = x.as(Date.self) { Text(F.formater("HH", tz: store.tz).string(from: d)).font(S.sora(13)).foregroundStyle(T.dempet) } }
                    }
                }
                .chartYAxis {
                    AxisMarks(position: .leading, values: .automatic(desiredCount: 4)) { y in
                        AxisGridLine().foregroundStyle(Color.white.opacity(0.12))
                        AxisValueLabel { if let d = y.as(Double.self) { Text(F.komma(d, 0) + (felt == .temp ? "°" : "")).font(S.sora(12)).foregroundStyle(T.dempet) } }
                    }
                }
                .frame(height: 220)
                if felt == .temp, let lo = tall.min(), let hi = tall.max() {
                    Text("Siste døgn: laveste \(F.komma(lo))°, høyeste \(F.komma(hi))°").font(S.sora(15)).foregroundStyle(T.dempet)
                } else if felt == .nedbor {
                    Text("Siste døgn: \(F.komma(tall.reduce(0, +))) mm").font(S.sora(15)).foregroundStyle(T.dempet)
                }
            } else {
                Text("Ingen målinger av \(navn.lowercased()) det siste døgnet.").font(S.sora(15)).foregroundStyle(T.dempet)
            }
        }
        .padding(22)
        .kort()
    }

    private func solKort(_ s: Sol?) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Soloppgang").font(S.sora(16)).foregroundStyle(T.dempet)
                    Text(F.klokke(s?.opp, tz: store.tz)).font(S.tall(40)).foregroundStyle(T.gullLys)
                }
                Spacer()
                VStack(alignment: .leading, spacing: 4) {
                    Text("Solnedgang").font(S.sora(16)).foregroundStyle(T.dempet)
                    Text(F.klokke(s?.ned, tz: store.tz)).font(S.tall(40)).foregroundStyle(T.varm)
                }
                Spacer()
            }
            Text(solTekst(s)).font(S.sora(17)).foregroundStyle(T.tekst)
        }
        .padding(22)
        .kort(tone: Color(hex: 0x6A3FB0))
        .accessibilityElement(children: .combine)
    }

    private func solTekst(_ s: Sol?) -> String {
        switch s?.tilstand {
        case "mørketid": return "Mørketid: sola kommer ikke over horisonten i dag."
        case "midnattssol": return "Midnattssol: sola går ikke ned i dag."
        default: return "Dagen varer \(F.varighet(minutter: s?.lengdeMin))."
        }
    }

    private func smaKort(_ symbol: String, _ tittel: String, _ verdi: String, _ under: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Image(systemName: symbol).font(.system(size: 16, weight: .semibold)).foregroundStyle(T.dempet)
            Text(tittel).font(S.sora(13)).foregroundStyle(T.dempet)
            Text(verdi).font(S.sora(20, .semibold)).foregroundStyle(T.tekst).lineLimit(1).minimumScaleFactor(0.6)
            Text(under).font(S.sora(12)).foregroundStyle(T.svak).lineLimit(2)
        }
        .frame(maxWidth: .infinity, minHeight: 120, alignment: .topLeading)
        .padding(16)
        .kort(radius: 22, tone: Color(hex: 0x1C7C94))
        .accessibilityElement(children: .combine)
    }
}
