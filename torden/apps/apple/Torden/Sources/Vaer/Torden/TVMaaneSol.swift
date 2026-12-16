import SwiftUI

/* ---------------- Skjold Torden: månearket og solarket ----------------
   Månen: stor tegnet månefase, en vannrett tidslinje du drar i (med dagnavn), tabell (belysning, opp- og nedgang,
   neste fullmåne, avstand) og månekalender. Sola: solbuen med lys og mørk del, første og siste lys, soloppgang,
   solnedgang, totalt dagslys og lengste og korteste dag. Alt regnes ut i TVAstro. */

struct TVMaaneArk: View {
    let w: WeatherFull
    @Environment(\.dismiss) private var lukk
    /// Timer fra nå (tidslinja).
    @State private var timer: Double = 0
    @State private var dragStart: Double? = nil
    /// Glir videre etter et raskt sveip (bremses gradvis).
    @State private var glid: Task<Void, Never>? = nil
    @State private var sistTikk: Date = .distantPast
    @State private var maaned: Date = Date()

    private let pxPerTime: CGFloat = 6.5

    var body: some View {
        let tid: Date = Date().addingTimeInterval(timer * 3600)
        let fase = TVAstro.maaneFase(tid)
        ScrollView {
            VStack(spacing: 18) {
                TVMaane(fase: fase.fase)
                    .frame(width: 250, height: 250)
                    .padding(.top, 50)
                VStack(spacing: 2) {
                    Text(TVAstro.faseNavn(fase.fase)).font(.system(size: 24, weight: .bold))
                    Text(datoTekst(tid)).font(.system(size: 18, weight: .semibold))
                }
                linjal
                tabell(tid, belyst: fase.belyst)
                kalender
            }
            .padding(.horizontal, 18).padding(.bottom, 40)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .scrollIndicators(.hidden)
        .overlay(alignment: .topLeading) {
            TVLukkKnapp { lukk() }.padding(.leading, 16).padding(.top, 14)
        }
        .foregroundStyle(Color.white)
        .background(Color.black.ignoresSafeArea())
        .environment(\.colorScheme, .dark)
    }

    private static let grense: ClosedRange<Double> = (-7 * 24)...(31 * 24)

    /// Setter tidslinja og tikker (haptisk) for hver sjette time som passeres, og ved midnatt.
    private func flytt(til ny: Double) {
        let ny: Double = Swift.max(Self.grense.lowerBound, Swift.min(Self.grense.upperBound, ny))
        if floor(ny / 6) != floor(timer / 6), Date().timeIntervalSince(sistTikk) > 0.045 {
            sistTikk = Date()
            Haptics.shared.select()
        }
        timer = ny
    }

    /// Glir videre med farten fra sveipet (timer per sekund) og bremser ned, omtrent 60 bilder i sekundet.
    /// Et rolig slipp (under 6 timer per sekund) stopper med en gang.
    private func gli(fart start: Double) {
        glid?.cancel()
        guard abs(start) > 6 else { return }
        glid = Task { @MainActor in
            var fart: Double = start
            var forrige: Date = Date()
            while abs(fart) > 2, !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(16))
                let naa: Date = Date()
                let dt: Double = Swift.min(0.05, naa.timeIntervalSince(forrige))
                forrige = naa
                flytt(til: timer + fart * dt)
                if timer <= Self.grense.lowerBound || timer >= Self.grense.upperBound { break }
                // Bremsen: farten faller til en tredel på omtrent et halvt sekund.
                fart *= pow(0.11, dt)
            }
        }
    }

    private func datoTekst(_ d: Date) -> String {
        let s: String = TVTid.tekst(d, "EEEE d. MMMM 'kl.' HH:mm")
        return s.prefix(1).uppercased() + String(s.dropFirst())
    }

    /// Tidslinja: streker for hver andre time, dagnavn ved midnatt og en markør i midten. Dra for å bla i tiden.
    private var linjal: some View {
        GeometryReader { g in
            Canvas { ctx, size in
                let midt: CGFloat = size.width / 2
                let naa: Date = Date()
                let senter: Date = naa.addingTimeInterval(timer * 3600)
                let halv: Double = Double(size.width / pxPerTime) / 2 + 2
                let forste: Date = senter.addingTimeInterval(-halv * 3600)
                var t: Date = TVTid.kalender.dateInterval(of: .hour, for: forste)?.start ?? forste
                let slutt: Date = senter.addingTimeInterval(halv * 3600)
                let iDag: String = TVTid.dagNokkel(naa)
                while t <= slutt {
                    let x: CGFloat = midt + CGFloat(t.timeIntervalSince(senter) / 3600) * pxPerTime
                    let time: Int = TVTid.kalender.component(.hour, from: t)
                    let midnatt: Bool = time == 0
                    if time % 2 == 0 || midnatt {
                        var p: Path = Path()
                        p.move(to: CGPoint(x: x, y: 6))
                        p.addLine(to: CGPoint(x: x, y: midnatt ? 40 : 30))
                        ctx.stroke(p, with: .color(Color.white.opacity(midnatt ? 0.9 : 0.35)), lineWidth: midnatt ? 2 : 1)
                    }
                    if time == 12 {
                        let dag: String = TVTid.dagNokkel(t)
                        let navn: String = dag == iDag ? "I DAG" : TVTid.tekst(t, "EEE").uppercased().replacingOccurrences(of: ".", with: "")
                        ctx.draw(Text(navn).font(.system(size: 15, weight: dag == iDag ? .heavy : .semibold)).foregroundColor(.white),
                                 at: CGPoint(x: x, y: 58))
                    }
                    t = t.addingTimeInterval(3600)
                }
                var pil: Path = Path()
                pil.move(to: CGPoint(x: midt - 8, y: 2))
                pil.addLine(to: CGPoint(x: midt + 8, y: 2))
                pil.addLine(to: CGPoint(x: midt, y: 16))
                pil.closeSubpath()
                ctx.fill(pil, with: .color(TVSymbol.regnBla))
            }
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 1)
                    .onChanged { v in
                        if dragStart == nil { glid?.cancel(); dragStart = timer }
                        let start: Double = dragStart ?? timer
                        flytt(til: start - Double(v.translation.width / pxPerTime))
                    }
                    .onEnded { v in
                        dragStart = nil
                        gli(fart: -Double(v.velocity.width / pxPerTime))
                    }
            )
            .mask(LinearGradient(stops: [Gradient.Stop(color: .clear, location: 0), Gradient.Stop(color: .black, location: 0.12),
                                         Gradient.Stop(color: .black, location: 0.88), Gradient.Stop(color: .clear, location: 1)],
                                 startPoint: .leading, endPoint: .trailing))
            .frame(width: g.size.width)
        }
        .frame(height: 72)
        .onDisappear { glid?.cancel() }
        .accessibilityElement()
        .accessibilityLabel("Tidslinje for månen")
        .accessibilityValue(timer == 0 ? "Nå" : datoTekst(Date().addingTimeInterval(timer * 3600)))
        .accessibilityAdjustableAction { retning in
            switch retning {
            case .increment: timer = Swift.min(31 * 24, timer + 24)
            case .decrement: timer = Swift.max(-7 * 24, timer - 24)
            @unknown default: break
            }
        }
    }

    private func tabell(_ tid: Date, belyst: Double) -> some View {
        let lat: Double = w.lat ?? 59.91
        let lon: Double = w.lon ?? 10.75
        let dag: Date = TVTid.kalender.startOfDay(for: tid)
        let mo = TVAstro.maane(dag: dag, lat: lat, lon: lon)
        let avstand: Int = Int(TVAstro.maaneAvstand(tid).rounded())
        let fmt: NumberFormatter = NumberFormatter()
        fmt.numberStyle = .decimal
        fmt.locale = Locale(identifier: "nb_NO")
        return VStack(spacing: 0) {
            TVTabellRad(navn: "Belysning", verdi: "\(Int((belyst * 100).rounded())) %")
            TVTabellRad(navn: "Måneoppgang", verdi: TVTid.klokke(mo.opp))
            TVTabellRad(navn: "Månenedgang", verdi: TVTid.klokke(mo.ned))
            TVTabellRad(navn: "Neste fullmåne", verdi: "\(TVAstro.dagerTilFullmaane(fra: tid))", enhet: "DAGER")
            TVTabellRad(navn: "Avstand", verdi: fmt.string(from: NSNumber(value: avstand)) ?? "\(avstand)", enhet: "KM", sisteRad: true)
        }
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.white.opacity(0.14), lineWidth: 1))
    }

    /// Månekalenderen for en måned.
    private var kalender: some View {
        let k: Calendar = TVTid.kalender
        let start: Date = k.dateInterval(of: .month, for: maaned)?.start ?? maaned
        let antall: Int = k.range(of: .day, in: .month, for: start)?.count ?? 30
        let ukedag: Int = (k.component(.weekday, from: start) + 5) % 7
        let kolonner: [GridItem] = Array(repeating: GridItem(.flexible(), spacing: 4), count: 7)
        let iDag: String = TVTid.dagNokkel(Date())
        return VStack(alignment: .leading, spacing: 12) {
            Text("Kalender").font(.system(size: 26, weight: .bold)).padding(.top, 14)
            VStack(spacing: 12) {
                HStack {
                    Button { bytt(-1) } label: { Image(systemName: "chevron.left").font(.system(size: 18, weight: .semibold)).frame(width: 40, height: 40) }
                        .buttonStyle(.plain).accessibilityLabel("Forrige måned")
                    Spacer()
                    Text(TVTid.tekst(start, "LLLL yyyy").capitalized).font(.system(size: 20, weight: .bold))
                    Spacer()
                    Button { bytt(1) } label: { Image(systemName: "chevron.right").font(.system(size: 18, weight: .semibold)).frame(width: 40, height: 40) }
                        .buttonStyle(.plain).accessibilityLabel("Neste måned")
                }
                LazyVGrid(columns: kolonner, spacing: 10) {
                    ForEach(Array(["M", "T", "O", "T", "F", "L", "S"].enumerated()), id: \.offset) { par in
                        Text(par.element).font(.system(size: 13, weight: .bold)).foregroundStyle(Color.white.opacity(0.5))
                    }
                    ForEach(0..<ukedag, id: \.self) { i in Color.clear.frame(height: 10).id("tom\(i)") }
                    ForEach(0..<antall, id: \.self) { i in
                        let d: Date = start.addingTimeInterval(Double(i) * 86400 + 12 * 3600)
                        let fase: Double = TVAstro.maaneFase(d).fase
                        Button {
                            Haptics.shared.select()
                            withAnimation(.easeInOut(duration: 0.3)) { timer = d.timeIntervalSince(Date()) / 3600 }
                        } label: {
                            VStack(spacing: 4) {
                                TVMaaneIkon(fase: fase).frame(width: 24, height: 24)
                                Text("\(i + 1)").font(.system(size: 13, weight: TVTid.dagNokkel(d) == iDag ? .heavy : .medium))
                                    .foregroundStyle(TVTid.dagNokkel(d) == iDag ? TVSymbol.regnBla : Color.white.opacity(0.85))
                            }
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(i + 1). " + TVAstro.faseNavn(fase))
                    }
                }
            }
            .padding(16)
            .tvArkFlate()
        }
    }

    private func bytt(_ n: Int) {
        Haptics.shared.tap()
        maaned = TVTid.kalender.date(byAdding: .month, value: n, to: maaned) ?? maaned
    }
}

/* ---------- Sola ---------- */

struct TVSolArk: View {
    let w: WeatherFull
    @Environment(\.dismiss) private var lukk

    var body: some View {
        let lat: Double = w.lat ?? 59.91
        let lon: Double = w.lon ?? 10.75
        let naa: Date = Date()
        let dag: Date = TVTid.kalender.startOfDay(for: naa)
        let sol = TVAstro.sol(dag: dag, lat: lat, lon: lon)
        let opp: Date? = w.oppgang ?? sol.opp
        let ned: Date? = w.nedgang ?? sol.ned
        let lys = TVAstro.lys(dag: dag, lat: lat, lon: lon)
        let visNed: Bool = opp.map { naa >= $0 } ?? true
        let igjen: Int = ned.map { Int($0.timeIntervalSince(naa) / 60) } ?? 0
        let total: Int = (opp != nil && ned != nil) ? Int((ned ?? naa).timeIntervalSince(opp ?? naa) / 60) : 0
        VStack(spacing: 0) {
            ZStack {
                HStack(spacing: 8) {
                    Image(systemName: visNed ? "sunset.fill" : "sunrise.fill").symbolRenderingMode(.multicolor)
                    Text(visNed ? "Solnedgang" : "Soloppgang")
                }
                .font(.system(size: 19, weight: .bold))
                HStack {
                    TVLukkKnapp { lukk() }
                    Spacer()
                }
            }
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 10)
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(TVTid.klokke(visNed ? ned : opp)).font(.system(size: 46, weight: .medium))
                        Text(igjen > 0 && visNed ? "Dagslys igjen: " + TVTid.varighet(minutter: igjen) : "Dagslys i dag: " + TVTid.varighet(minutter: total))
                            .font(.system(size: 17, weight: .semibold)).foregroundStyle(Color.white.opacity(0.55))
                    }
                    VStack(spacing: 6) {
                        TVSolBue(lat: lat, lon: lon, dag: dag, naa: naa)
                            .frame(height: 300)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        HStack {
                            ForEach(["00", "06", "12", "18"], id: \.self) { t in
                                Text(t).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.white.opacity(0.5))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }
                    VStack(spacing: 0) {
                        TVTabellRad(navn: "Første lys", verdi: TVTid.klokke(lys.forste))
                        TVTabellRad(navn: "Soloppgang", verdi: TVTid.klokke(opp))
                        TVTabellRad(navn: "Solnedgang", verdi: TVTid.klokke(ned))
                        TVTabellRad(navn: "Siste lys", verdi: TVTid.klokke(lys.siste))
                        TVTabellRad(navn: "Totalt dagslys", verdi: TVTid.varighet(minutter: total), sisteRad: true)
                    }
                    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.white.opacity(0.14), lineWidth: 1))
                    snitt(lat: lat, lon: lon, dag: dag, total: total)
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

    private func snitt(lat: Double, lon: Double, dag: Date, total: Int) -> some View {
        let aar: Int = TVTid.kalender.component(.year, from: dag)
        let lengste: Int? = TVAstro.lengsteDag(aar: aar, lat: lat, lon: lon)
        let imorgen: Date = dag.addingTimeInterval(86400 + 3600)
        let s2 = TVAstro.sol(dag: TVTid.kalender.startOfDay(for: imorgen), lat: lat, lon: lon)
        let morgenTotal: Int? = (s2.opp != nil && s2.ned != nil) ? Int((s2.ned ?? dag).timeIntervalSince(s2.opp ?? dag) / 60) : nil
        let endring: Int = (morgenTotal ?? total) - total
        return TVSeksjon(tittel: "Dagslyset gjennom året", undertittel: lengste.map { "Lengste dag: " + TVTid.varighet(minutter: $0) + " 21. juni" }) {
            VStack(spacing: 0) {
                TVTabellRad(navn: "I morgen", verdi: (endring >= 0 ? "+" : "−") + "\(abs(endring)) min")
                TVTabellRad(navn: "Lengste dag", verdi: lengste.map { TVTid.varighet(minutter: $0) } ?? "–", sisteRad: true)
            }
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.white.opacity(0.14), lineWidth: 1))
        }
    }
}
