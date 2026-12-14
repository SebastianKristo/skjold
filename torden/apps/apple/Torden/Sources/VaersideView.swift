import SwiftUI

/* ---------------- Skjold Torden: værsiden (Varsel → Nå) ---------------- */
// Samme oppsett, kort, rekkefølge og tekster som værsiden i Skjoldlab-appen: stor sentrert topp (sted, temperatur, vær,
// H/L og kildelinja), «Forhold» med temperatur, nedbør og vind de neste 24 timene og 7 dager, «MET mot ECMWF», vind med
// kompass, månen, flisene (sol, UV, føles som, mot i går, nedbør, sikt, luftfuktighet, lufttrykk) og «Glimt · ukas vær».
// Runde glassknapper nederst: kartet (vårt eget, MapKit med lag fra Open-Meteo) og Steder.
// Data: GET /api/vaerside og /api/sammenligning/uke. Eldre servere uten /api/vaerside får den gamle Nå-siden (NaView).

/// Hvilken dag et ark viser.
struct VsDagValg: Identifiable { let i: Int; var id: Int { i } }

/// Kortene som åpner et detaljark.
enum VsMaal: String, Identifiable {
    case vind, mane, sol, uv, foles, igaar, nedbor, sikt, fukt, trykk
    var id: String { rawValue }
}

enum VsModus: String { case temp, regn, vind }

struct VaersideView: View {
    @Environment(TordenStore.self) private var store
    @AppStorage("torden.vs.modus") private var modusNavn = VsModus.temp.rawValue
    @AppStorage("torden.glimt") private var figur = "sky"
    @State private var forholdDag: VsDagValg?
    @State private var maal: VsMaal?
    @State private var visSml = false

    private var modus: VsModus { VsModus(rawValue: modusNavn) ?? .temp }

    var body: some View {
        if let v = store.vaerside, let n = v.na {
            VStack(alignment: .leading, spacing: 12) {
                topp(v, n)
                ForEach(v.farevarsler ?? []) { FarevarselKort(varsel: $0, tz: store.tz) }
                if let nc = store.nowcast { NedborGraf(nowcast: nc, tz: store.tz).padding(16).kort(radius: 24) }
                forholdKort(v)
                dagKort(v, n)
                smlKort
                vindKort(n)
                maaneKort(v)
                fliser(v, n)
                ukeKort(v)
                KrediteringLinje(kilder: v.kreditering ?? ["met", "openmeteo"])
                Color.clear.frame(height: 70)
            }
            .task(id: store.sted.id) { await store.hentUkeSml() }
            .sheet(item: $forholdDag) { d in VsForholdArk(v: v, start: d.i) }
            .sheet(item: $maal) { m in VsMaalArk(v: v, maal: m) }
            .sheet(isPresented: $visSml) { VsSmlArk() }
        } else {
            VStack(alignment: .leading, spacing: 12) {
                if let f = store.vaersideFeil {
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                        Text(f).font(S.sora(14)).foregroundStyle(T.tekst).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .kort(radius: 20)
                }
                NaView()
            }
        }
    }

    private var tz: String { store.vaerside?.tz ?? store.tz }

    // ── toppen ──────────────────────────────────────────────────────────────

    private func topp(_ v: Vaerside, _ n: VsNa) -> some View {
        let minPos = store.minPosisjon?.id == store.sted.id
        return VStack(spacing: 2) {
            Text(minPos ? "MIN POSISJON" : "VALGT STED").font(S.sora(12, .semibold)).tracking(1.9).opacity(0.85)
            Text(store.sted.navn).font(S.sora(34)).lineLimit(1).minimumScaleFactor(0.6)
            Text(F.grad(n.temp))
                .font(S.sora(104))
                .padding(.leading, 20)
                .contentTransition(.numericText())
            Text(n.tekst ?? "").font(S.sora(19, .semibold))
            Text("H:\(F.grad(v.iDag?.tmaks))  L:\(F.grad(v.iDag?.tmin))").font(S.sora(16, .semibold)).opacity(0.9)
            Text("MET Norway · \(F.klokke(v.oppdatert ?? v.hentet, tz: tz))").font(S.mono(11)).opacity(0.7).padding(.top, 4)
        }
        .foregroundStyle(T.tekst)
        .shadow(color: .black.opacity(0.2), radius: 10, y: 2)
        .frame(maxWidth: .infinity)
        .padding(.top, 6)
        .padding(.bottom, 18)
        .accessibilityElement(children: .combine)
    }

    // ── Forhold: timeraden ──────────────────────────────────────────────────

    private func forholdKort(_ v: Vaerside) -> some View {
        let timer = v.timer ?? []
        let under = modus == .regn ? "Nedbør (mm) · Sjanse" : modus == .vind ? "Vind (m/s) · Kast" : "Temperatur (°C)"
        return VStack(spacing: 8) {
            HStack(alignment: .center) {
                Button { forholdDag = VsDagValg(i: 0) } label: {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Forhold ›").font(S.sora(16, .semibold)).foregroundStyle(T.tekst)
                        Text(under).font(S.sora(12.5)).foregroundStyle(Color(hex: 0x9FE0FF))
                    }
                }
                .buttonStyle(.plain)
                Spacer()
                modusVelger
            }
            .padding(.horizontal, 16)
            Divider().overlay(T.linje)
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 0) {
                    ForEach(Array(timer.enumerated()), id: \.element.id) { i, t in
                        timeKolonne(timer, i, t)
                    }
                }
                .padding(.horizontal, 8)
            }
            .scrollIndicators(.hidden)
        }
        .padding(.vertical, 12)
        .kort(radius: 24)
    }

    private var modusVelger: some View {
        let valg: [(VsModus, String, String)] = [(.temp, "thermometer.medium", "Temperatur"), (.regn, "drop.fill", "Nedbør"), (.vind, "wind", "Vind")]
        return HStack(spacing: 2) {
            ForEach(valg.indices, id: \.self) { i in
                let (m, symbol, navn) = valg[i]
                Button { withAnimation(.snappy) { modusNavn = m.rawValue } } label: {
                    Image(systemName: symbol)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(T.tekst)
                        .frame(width: 44, height: 30)
                        .background(Capsule().fill(Color.white.opacity(modus == m ? 0.28 : 0)))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(navn)
                .accessibilityAddTraits(modus == m ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Capsule().fill(Color.black.opacity(0.18)))
    }

    @ViewBuilder
    private func timeKolonne(_ timer: [VsTime], _ i: Int, _ t: VsTime) -> some View {
        let navn = i == 0 ? "Nå" : String(format: "%02d", t.time ?? 0)
        VStack(spacing: 6) {
            Text(navn).font(S.sora(14, i == 0 ? .semibold : .regular)).opacity(i == 0 ? 1 : 0.9)
            switch modus {
            case .temp:
                VaerSymbol(kode: t.symbol, storrelse: 28, animert: i == 0)
                Text((t.sjanse ?? 0) >= 20 ? "\(F.heltall(t.sjanse)) %" : " ").font(S.sora(11, .semibold)).foregroundStyle(Color(hex: 0x9FE0FF))
                Text(F.grad(t.temp)).font(S.sora(17, .semibold))
                Text(F.grad(t.folesSom)).font(S.sora(12.5, .semibold)).foregroundStyle(Color(hex: 0xFFB27A))
                    .accessibilityLabel("føles som \(F.grad(t.folesSom))")
            case .regn:
                let mm = t.nedbor ?? 0
                ZStack(alignment: .bottom) {
                    Rectangle().fill(Color.black.opacity(0.2))
                    Rectangle().fill(LinearGradient(colors: [Color(hex: 0x5AD1FF), Color(hex: 0x2F8FE0)], startPoint: .top, endPoint: .bottom))
                        .frame(height: 64 * CGFloat(min(1, mm / 3)))
                }
                .frame(width: 18, height: 64)
                .clipShape(Capsule())
                Text(mm >= 0.05 ? "\(F.komma(mm)) mm" : " ").font(S.sora(12, .semibold)).lineLimit(1).fixedSize()
                Text("\(F.heltall(t.sjanse ?? 0)) %").font(S.sora(12, .semibold)).foregroundStyle(Color(hex: 0x9FE0FF))
            case .vind:
                let ws = timer.map { $0.vind ?? 0 }
                let wg = timer.enumerated().map { max($0.element.kast ?? 0, ws[$0.offset]) }
                let maks = max(4, wg.max() ?? 4)
                Text(F.heltall(t.vind)).font(S.sora(20, .semibold))
                Text("m/s").font(S.sora(11)).opacity(0.75).padding(.top, -6)
                Text("kast \(F.heltall(t.kast))").font(S.sora(11.5)).foregroundStyle(Color(hex: 0x9FE0FF)).lineLimit(1).fixedSize()
                VsVindBit(v: (ws[max(0, i - 1)], ws[i], i + 1 < ws.count ? ws[i + 1] : ws[i]),
                          k: (wg[max(0, i - 1)], wg[i], i + 1 < wg.count ? wg[i + 1] : wg[i]), maks: maks)
            }
        }
        .foregroundStyle(T.tekst)
        .frame(width: 56)
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }

    // ── Forhold: dagene ─────────────────────────────────────────────────────

    private func dagKort(_ v: Vaerside, _ n: VsNa) -> some View {
        let dager = Array((v.dager ?? []).prefix(7))
        let lav = dager.compactMap(\.tmin).min() ?? 0, hoy = dager.compactMap(\.tmaks).max() ?? 1
        let naaTime = v.timer?.first?.time ?? 12
        return VStack(spacing: 0) {
            ForEach(Array(dager.enumerated()), id: \.element.id) { i, d in
                Button { forholdDag = VsDagValg(i: i) } label: {
                    dagRad(d, i: i, lav: lav, hoy: hoy, naa: n.temp, naaTime: naaTime)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if i < dager.count - 1 { Divider().overlay(T.linje) }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 2)
        .kort(radius: 24)
    }

    private func dagNavn(_ d: VsDag, _ i: Int) -> String { i == 0 ? "I dag" : F.kortUkedag(d.dato) }

    @ViewBuilder
    private func dagRad(_ d: VsDag, i: Int, lav: Double, hoy: Double, naa: Double?, naaTime: Int) -> some View {
        let timer = d.timer ?? []
        HStack(spacing: 8) {
            Text(dagNavn(d, i)).font(S.sora(16, .semibold)).frame(width: 48, alignment: .leading)
            switch modus {
            case .temp:
                VStack(spacing: 1) {
                    VaerSymbol(kode: dagKode(d.symbol), storrelse: 26)
                    Text((d.sjanse ?? 0) >= 20 ? "\(F.heltall(d.sjanse)) %" : " ").font(S.sora(11, .semibold)).foregroundStyle(Color(hex: 0x9FE0FF))
                }
                .frame(width: 42)
                Text(F.grad(d.tmin)).font(S.sora(16)).opacity(0.65).frame(width: 40, alignment: .trailing)
                VsTempSpenn(lavest: lav, hoyest: hoy, min: d.tmin, maks: d.tmaks, naa: i == 0 ? naa : nil)
                Text(F.grad(d.tmaks)).font(S.sora(16, .semibold)).frame(width: 40, alignment: .leading)
            case .regn:
                let to: [Double] = (0..<12).map { q in
                    let a = q * 2 < timer.count ? (timer[q * 2].nedbor ?? 0) : 0
                    let b = q * 2 + 1 < timer.count ? (timer[q * 2 + 1].nedbor ?? 0) : 0
                    return a + b
                }
                HStack(alignment: .bottom, spacing: 3) {
                    ForEach(0..<12, id: \.self) { q in
                        ZStack(alignment: .bottom) {
                            RoundedRectangle(cornerRadius: 3).fill(Color.white.opacity(q >= 3 && q < 9 ? 0.1 : 0.05))
                            RoundedRectangle(cornerRadius: 3).fill(Color(hex: 0x5AD1FF)).frame(height: 30 * CGFloat(min(1, to[q] / 4)))
                        }
                        .overlay { if i == 0 && naaTime / 2 == q { RoundedRectangle(cornerRadius: 3).stroke(Color.white.opacity(0.7), lineWidth: 1.5) } }
                    }
                }
                .frame(height: 30)
                let sum = d.nedbor ?? 0
                Text("\(F.komma(sum)) mm").font(S.sora(13.5, .semibold)).opacity(sum >= 0.05 ? 1 : 0.55).frame(width: 64, alignment: .trailing)
                HStack(spacing: 2) {
                    if (d.sjanse ?? 0) >= 30 { Image(systemName: "drop.fill").font(.system(size: 10)) }
                    Text("\(F.heltall(d.sjanse ?? 0))%")
                }
                .font(S.sora(13.5, .semibold)).foregroundStyle(Color(hex: 0x9FE0FF)).opacity((d.sjanse ?? 0) >= 30 ? 1 : 0.55)
                .frame(width: 46, alignment: .trailing)
            case .vind:
                let s = timer.map { $0.vind ?? 0 }
                let g = timer.enumerated().map { max($0.element.kast ?? 0, s[$0.offset]) }
                VsDagVind(vind: s, kast: g, iDag: i == 0, naaTime: naaTime)
                Group {
                    if let lo = s.min(), let hi = g.max() {
                        Text("\(F.heltall(lo))–\(F.heltall(hi))") + Text(" m/s").foregroundStyle(T.dempet)
                    } else { Text("–") }
                }
                .font(S.sora(14, .semibold)).frame(width: 80, alignment: .trailing)
            }
        }
        .foregroundStyle(T.tekst)
        .padding(.vertical, 12)
    }

    // ── MET mot ECMWF ───────────────────────────────────────────────────────

    private var smlKort: some View {
        let c = store.ukeSml
        let farge: Color = c?.enighet == "dårlig" ? Color(hex: 0xF26B5E) : c?.enighet == "middels" ? Color(hex: 0xFFB347) : c == nil ? Color(hex: 0x9AA3AE) : Color(hex: 0x6FDC8C)
        let tekst = c?.enighetTekst ?? (store.ukeSmlFeil != nil ? "ECMWF svarte ikke" : "Henter …")
        return Button { visSml = true } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 10) {
                    Image(systemName: "arrow.left.arrow.right").font(.system(size: 15, weight: .semibold))
                        .frame(width: 34, height: 34).background(RoundedRectangle(cornerRadius: 10).fill(Color.white.opacity(0.18)))
                    VStack(alignment: .leading, spacing: 1) {
                        Text("MET mot ECMWF").font(S.sora(16, .semibold))
                        HStack(spacing: 6) { Circle().fill(farge).frame(width: 8, height: 8); Text(tekst).font(S.sora(12.5)).opacity(0.9) }
                    }
                }
                if let c {
                    HStack(spacing: 8) {
                        Text("").frame(width: 44)
                        Text("MET").foregroundStyle(Color(hex: 0x7FD6F5)).frame(maxWidth: .infinity, alignment: .leading)
                        Text("ECMWF").foregroundStyle(Color(hex: 0xFFB27A)).frame(maxWidth: .infinity, alignment: .leading)
                        Text("AVVIK").frame(width: 46, alignment: .trailing)
                    }
                    .font(S.mono(10.5, .semibold))
                    ForEach(Array((c.dager ?? []).prefix(4).enumerated()), id: \.element.id) { k, d in
                        Divider().overlay(T.linje)
                        smlRad(d, k: k)
                    }
                }
                Divider().overlay(T.linje)
                HStack { Text("Time for time og hele uka"); Spacer(); Text("›").opacity(0.7) }.font(S.sora(13.5, .semibold))
            }
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .kort(radius: 24)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("MET mot ECMWF. \(tekst). Åpne time for time og hele uka")
    }

    private func smlRad(_ d: UkeSmlDag, k: Int) -> some View {
        let df = d.avvik
        let bg: Color = df == nil || abs(df ?? 0) < 2 ? Color.white.opacity(0.1) : abs(df ?? 0) < 4 ? Color(hex: 0xFFB347, alpha: 0.3) : Color(hex: 0xF26B5E, alpha: 0.4)
        let avvik = df.map { ($0 > 0 ? "+" : "") + F.grad($0) } ?? "–"
        return HStack(spacing: 8) {
            Text(k == 0 ? "I dag" : F.kortUkedag(d.dato)).font(S.sora(14, .semibold)).frame(width: 44, alignment: .leading)
            smlCelle(d.met, reserve: nil)
            smlCelle(d.ecmwf, reserve: d.met?.symbol)
            Text(avvik).font(S.sora(12.5, .semibold)).padding(.horizontal, 8).padding(.vertical, 3).background(Capsule().fill(bg)).frame(width: 46, alignment: .trailing)
        }
    }

    private func smlCelle(_ x: UkeSmlVerdi?, reserve: String?) -> some View {
        HStack(spacing: 6) {
            VaerSymbol(kode: dagKode(x?.symbol ?? reserve), storrelse: 22)
            VStack(alignment: .leading, spacing: 0) {
                Text("\(F.grad(x?.tmaks)) / \(F.grad(x?.tmin))").font(S.sora(13.5, .semibold)).lineLimit(1)
                Text(x?.nedbor.map { "\(F.komma($0)) mm" } ?? "–").font(S.sora(11.5)).opacity(0.75)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // ── vind og måne ────────────────────────────────────────────────────────

    private func rader(_ r: [(String, String)]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(r.enumerated()), id: \.offset) { i, x in
                if i > 0 { Divider().overlay(T.linje) }
                HStack { Text(x.0); Spacer(); Text(x.1).font(S.sora(15, .semibold)) }.font(S.sora(15)).padding(.vertical, 8)
            }
        }
    }

    private func vindKort(_ n: VsNa) -> some View {
        Button { maal = .vind } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 0) {
                    etikett("wind", "VIND")
                    rader([("Vind", n.vind.map { "\(F.heltall($0)) m/s" } ?? "–"), ("Vindkast", n.kast.map { "\(F.heltall($0)) m/s" } ?? "–"),
                           ("Retning", n.retning.map { "\(F.heltall($0))° \(retningKort($0))" } ?? "–")])
                }
                VsKompass(vind: n.vind, retning: n.retning)
            }
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .kort(radius: 24)
        }
        .buttonStyle(.plain)
    }

    private func maaneKort(_ v: Vaerside) -> some View {
        let m = v.mane
        return Button { maal = .mane } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 0) {
                    etikett("moon", (m?.navn ?? Maanefase().navn).uppercased())
                    rader([("Belyst", "\(F.heltall(m?.belyst)) %"), ("Neste fullmåne", kortDato(m?.nesteFull)), ("Neste nymåne", kortDato(m?.nesteNy))])
                }
                MaaneTegning(fase: Maanefase(), storrelse: 96)
            }
            .foregroundStyle(T.tekst)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .kort(radius: 24)
        }
        .buttonStyle(.plain)
    }

    // ── flisene ─────────────────────────────────────────────────────────────

    private func fliser(_ v: Vaerside, _ n: VsNa) -> some View {
        let kol = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]
        return LazyVGrid(columns: kol, spacing: 12) {
            solFlis(v)
            uvFlis(v, n)
            flis(.foles, "thermometer.medium", "FØLES SOM") {
                let fd = (n.folesSom ?? 0) - (n.temp ?? 0)
                stor(F.grad(n.folesSom))
                Spacer(minLength: 0)
                liten(fd <= -2 ? "Vinden gjør at det føles kaldere." : fd >= 2 ? "Fuktigheten gjør at det føles varmere." : "Ligner den faktiske temperaturen.")
            }
            flis(.igaar, "chart.line.uptrend.xyaxis", "MOT I GÅR") {
                let yh = v.iGaar?.tmaks, th = v.iDag?.tmaks
                let diff: Int? = (yh != nil && th != nil) ? Int((th! - yh!).rounded()) : nil
                stor(diff.map { ($0 > 0 ? "+" : "") + "\($0 == 0 ? 0 : $0)°" } ?? "–")
                Text(diff == nil ? "Ingen data for i går" : diff! > 0 ? "Varmere enn i går" : diff! < 0 ? "Kaldere enn i går" : "Likt som i går").font(S.sora(13, .semibold))
                Spacer(minLength: 0)
                HStack { Text("I dag"); Spacer(); Text("H:\(F.grad(th))").font(S.sora(13, .semibold)) }.font(S.sora(13))
                HStack { Text("I går"); Spacer(); Text("H:\(F.grad(yh))").font(S.sora(13, .semibold)) }.font(S.sora(13))
            }
            flis(.nedbor, "drop.fill", "NEDBØR") {
                stor("\(F.komma(v.iDag?.nedbor ?? 0)) mm")
                Text("I dag").font(S.sora(17, .semibold))
                Spacer(minLength: 0)
                liten(nesteNedborTekst(v))
            }
            flis(.sikt, "eye", "SIKT") {
                stor(n.sikt.map { "\(F.heltall($0)) km" } ?? "–")
                Spacer(minLength: 0)
                liten(n.sikt.map { $0 >= 10 ? "Helt klar sikt akkurat nå." : $0 >= 4 ? "Litt dis." : "Dårlig sikt." } ?? "")
            }
            flis(.fukt, "humidity", "LUFTFUKTIGHET") {
                stor("\(F.heltall(n.fukt)) %")
                Spacer(minLength: 0)
                liten("Duggpunktet er \(F.grad(n.duggpunkt)) akkurat nå.")
            }
            flis(.trykk, "gauge.with.dots.needle.33percent", "LUFTTRYKK") {
                Spacer(minLength: 0)
                VsTrykkMaaler(trykk: n.trykk, trend: n.trykkTrend).frame(maxWidth: .infinity)
            }
        }
    }

    private func flis<Innhold: View>(_ m: VsMaal, _ symbol: String, _ tittel: String, @ViewBuilder _ innhold: () -> Innhold) -> some View {
        Button { maal = m } label: {
            VStack(alignment: .leading, spacing: 6) {
                etikett(symbol, tittel)
                innhold()
            }
            .foregroundStyle(T.tekst)
            .frame(maxWidth: .infinity, minHeight: 150, alignment: .topLeading)
            .padding(.horizontal, 16).padding(.vertical, 14)
            .kort(radius: 24)
        }
        .buttonStyle(.plain)
    }

    private func solFlis(_ v: Vaerside) -> some View {
        let d = v.iDag
        let naa = Date().timeIntervalSince1970 * 1000
        let tilstand = d?.soltilstand ?? "vanlig"
        let forNed = (d?.ned).map { naa < $0 && naa > (d?.opp ?? 0) } ?? false
        let tittel = tilstand == "mørketid" ? "MØRKETID" : tilstand == "midnattssol" ? "MIDNATTSSOL" : forNed ? "SOLNEDGANG" : "SOLOPPGANG"
        let storTekst = tilstand == "mørketid" ? "Ingen sol" : tilstand == "midnattssol" ? "Hele døgnet" : F.klokke(forNed ? d?.ned : d?.opp, tz: tz)
        let under = tilstand == "mørketid" ? "Sola er under horisonten hele dagen." : tilstand == "midnattssol" ? "Sola går ikke ned i dag." : forNed ? "Soloppgang: \(F.klokke(d?.opp, tz: tz))" : "Solnedgang: \(F.klokke(d?.ned, tz: tz))"
        let opp = brokDogn(d?.opp) ?? (tilstand == "midnattssol" ? 0 : 0.5)
        let ned = brokDogn(d?.ned) ?? (tilstand == "midnattssol" ? 1 : 0.5)
        return Button { maal = .sol } label: {
            VStack(alignment: .leading, spacing: 6) {
                etikett("sunset", tittel).padding(.horizontal, 16)
                stor(storTekst).padding(.horizontal, 16)
                VsSolKurve(opp: opp, ned: ned, naa: brokDogn(naa) ?? 0.5)
                liten(under).padding(.horizontal, 16)
            }
            .foregroundStyle(T.tekst)
            .frame(maxWidth: .infinity, minHeight: 150, alignment: .topLeading)
            .padding(.vertical, 14)
            .kort(radius: 24)
        }
        .buttonStyle(.plain)
    }

    private func uvFlis(_ v: Vaerside, _ n: VsNa) -> some View {
        let uv = n.uv ?? v.dager?.first?.uvMaks
        return flis(.uv, "sun.max", "UV-INDEKS") {
            Text(uv.map { F.heltall($0) } ?? "–").font(S.sora(30, .semibold))
            Text(uv.map { vsUvNivaa($0) } ?? "–").font(S.sora(17, .semibold))
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(LinearGradient(colors: vsUvSkala.map { $0.2 }, startPoint: .leading, endPoint: .trailing)).frame(height: 6)
                    Circle().fill(Color.white).overlay { Circle().stroke(Color.black.opacity(0.3), lineWidth: 2) }
                        .frame(width: 12, height: 12)
                        .offset(x: CGFloat(min(1, (uv ?? 0) / 11)) * g.size.width - 6)
                }
            }
            .frame(height: 12)
            liten((uv ?? 0) >= 3 ? "Bruk solkrem midt på dagen." : "Lav resten av dagen.")
        }
    }

    // ── Glimt · ukas vær ────────────────────────────────────────────────────

    @ViewBuilder
    private func ukeKort(_ v: Vaerside) -> some View {
        if let u = v.uke, let figurer = u.figurer, !figurer.isEmpty {
            let f = figurer.first { $0.id == figur } ?? figurer[0]
            let t = u.tekst(for: f.id)
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    HStack(spacing: 8) {
                        Circle().strokeBorder(AngularGradient(colors: [T.gullLys, Color(hex: 0x7FD6F5), Color(hex: 0xB38CFF), T.gullLys], center: .center), lineWidth: 2.5)
                            .frame(width: 18, height: 18)
                        Text("GLIMT · UKAS VÆR").font(S.sora(11.5, .semibold)).tracking(0.9).opacity(0.85)
                    }
                    Spacer()
                    Segmentvalg(tittel: "Figur", valg: Binding(get: { f.id }, set: { figur = $0 }), alternativer: figurer.map { ($0.id, $0.navn) })
                        .frame(maxWidth: 200)
                }
                HStack(alignment: .top, spacing: 12) {
                    GlimtFigur(id: f.id)
                        .frame(width: 58, height: 58)
                        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Color.white.opacity(0.12)))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(f.navn) · \(f.om ?? "")").font(S.sora(15, .semibold))
                        Text(t?.tekst ?? "Ingen værdata for uka ennå.").font(S.sora(14)).fixedSize(horizontal: false, vertical: true)
                    }
                }
                HStack(spacing: 8) {
                    ForEach(Array((t?.tall ?? []).enumerated()), id: \.offset) { _, x in
                        VStack(alignment: .leading, spacing: 1) {
                            Text(x.count > 0 ? x[0] : "").font(S.mono(10, .semibold)).opacity(0.75)
                            Text(x.count > 1 ? x[1] : "").font(S.sora(18, .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                            Text(x.count > 2 ? x[2] : "").font(S.sora(11.5)).opacity(0.75).lineLimit(2)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 10).padding(.vertical, 8)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Color.black.opacity(0.16)))
                    }
                }
                VStack(spacing: 0) {
                    ForEach(Array((t?.rader ?? []).enumerated()), id: \.offset) { _, x in
                        Divider().overlay(T.linje)
                        HStack(alignment: .top) {
                            Text(x.count > 0 ? x[0] : "")
                            Spacer(minLength: 12)
                            Text(x.count > 1 ? x[1] : "").font(S.sora(14, .semibold)).multilineTextAlignment(.trailing)
                        }
                        .font(S.sora(14))
                        .padding(.vertical, 7)
                    }
                }
                Text("Regnet ut på serveren fra varselet og forrige uke (Open-Meteo).").font(S.sora(12)).opacity(0.6)
            }
            .foregroundStyle(T.tekst)
            .padding(16)
            .kort(radius: 24)
        }
    }

    // ── små hjelpere ────────────────────────────────────────────────────────

    private func etikett(_ symbol: String, _ tekst: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: symbol).font(.system(size: 12, weight: .semibold))
            Text(tekst).font(S.sora(11.5, .semibold)).tracking(0.9)
        }
        .opacity(0.75)
        .padding(.bottom, 4)
    }

    private func stor(_ t: String) -> some View { Text(t).font(S.sora(30, .semibold)).lineLimit(1).minimumScaleFactor(0.6) }
    private func liten(_ t: String) -> some View { Text(t).font(S.sora(13)).opacity(0.92).fixedSize(horizontal: false, vertical: true) }

    private func brokDogn(_ ms: Double?) -> Double? {
        guard let ms else { return nil }
        let k = F.klokke(ms, tz: tz).split(separator: ":").compactMap { Double($0) }
        guard k.count == 2 else { return nil }
        return (k[0] * 60 + k[1]) / 1440
    }

    private func nesteNedborTekst(_ v: Vaerside) -> String {
        guard let nr = v.nesteNedbor else { return "Ingen nedbør ventet de neste dagene." }
        let iDag = F.isoDato(nr.tid, tz: tz) == F.iDag(tz: tz)
        let naar = iDag ? "rundt" : F.kortUkedag(F.isoDato(nr.tid, tz: tz)).lowercased()
        return "\(F.komma(nr.mm ?? 0)) mm ventet \(naar) \(F.klokke(nr.tid, tz: tz))."
    }
}

/// Knappene nederst på værsiden: kartet til venstre og Steder til høyre (runde glassknapper).
struct VaersideKnapper: View {
    @State private var visKart = false
    @State private var visSteder = false

    var body: some View {
        GlassGruppe(avstand: 12) {
            HStack {
                GlassRund(symbol: "map", storrelse: 52, etikett: "Værkart") { visKart = true }
                Spacer()
                GlassRund(symbol: "line.3.horizontal", storrelse: 52, etikett: "Steder") { visSteder = true }
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
        .sheet(isPresented: $visSteder) { MineStederArk() }
        #if os(iOS)
        .fullScreenCover(isPresented: $visKart) { VsKartArk() }
        #else
        .sheet(isPresented: $visKart) { VsKartArk().frame(minWidth: 720, minHeight: 560) }
        #endif
    }
}

/// Kartet i fullskjerm fra værsiden: vårt eget kart (MapKit og lag fra Open-Meteo) med en lukkeknapp.
struct VsKartArk: View {
    @Environment(\.dismiss) private var lukk

    var body: some View {
        ZStack(alignment: .topLeading) {
            KartView()
            GlassRund(symbol: "xmark", storrelse: 44, etikett: "Lukk kartet") { lukk() }
                .keyboardShortcut(.cancelAction)
                .padding(.leading, 16)
                .padding(.top, 8)
        }
    }
}

// ── felles for værsiden og arkene ────────────────────────────────────────────

let vsUvSkala: [(String, String, Color)] = [("0–2", "Lav", Color(hex: 0x6FDC8C)), ("3–5", "Moderat", Color(hex: 0xFFD34D)), ("6–7", "Høy", Color(hex: 0xFF9A3D)),
                                            ("8–10", "Svært høy", Color(hex: 0xF2555A)), ("11+", "Ekstrem", Color(hex: 0xB36BFF))]

func vsUvNivaa(_ x: Double) -> String { x < 3 ? "Lav" : x < 6 ? "Moderat" : x < 8 ? "Høy" : x < 11 ? "Svært høy" : "Ekstrem" }

func vsUvFarge(_ x: Double) -> Color { x < 3 ? vsUvSkala[0].2 : x < 6 ? vsUvSkala[1].2 : x < 8 ? vsUvSkala[2].2 : x < 11 ? vsUvSkala[3].2 : vsUvSkala[4].2 }

/// «24. des.» fra «ÅÅÅÅ-MM-DD».
func kortDato(_ d: String?) -> String {
    guard let d else { return "–" }
    return F.formater("d. MMM", tz: "UTC").string(from: F.fraIso(d))
}

/// Vindretningen med 16 streker: N, NNØ, NØ …
func retningKort(_ g: Double) -> String {
    let navn = ["N", "NNØ", "NØ", "ØNØ", "Ø", "ØSØ", "SØ", "SSØ", "S", "SSV", "SV", "VSV", "V", "VNV", "NV", "NNV"]
    let v = (g.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360)
    return navn[Int((v / 22.5).rounded()) % 16]
}
