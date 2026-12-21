import SwiftUI
import Charts

/* ---------------- Skjold Torden: kortet «Forhold / Nedbør / Vind» og dagslista ----------------
   Timesraden viser de neste 24 timene med soloppgang og solnedgang der de faller. Velgeren av glass (tre ikoner) bytter
   innholdet i timesraden og i dagslista under: temperatur, nedbør (søyler med mm og %) eller vind (minigrafer). */

/// Det valgte i velgeren.
enum TVModus {
    static let nokkel: String = "vaer_mode"
    static let forhold: String = "temp"
    static let nedbor: String = "rain"
    static let vind: String = "wind"

    static func nullstill() {
        UserDefaults.standard.set(forhold, forKey: nokkel)
    }

    static func valgene(sno: Bool) -> [TVValg] {
        [TVValg(id: forhold, ikon: "cloud.sun.fill", navn: "Forhold"),
         TVValg(id: nedbor, ikon: sno ? "snowflake" : "drop.fill", navn: "Nedbør"),
         TVValg(id: vind, ikon: "wind", navn: "Vind")]
    }
}

/// Et element i timesraden: en time, eller soloppgang/solnedgang.
struct TVTimePunkt: Identifiable {
    let id: String
    let tid: Date
    let time: WeatherFull.Hour?
    /// «sunrise» eller «sunset» for solen.
    let sol: String?
}

enum TVTimeRad {
    /// De neste 24 timene, med soloppgang og solnedgang satt inn etter timen de faller i.
    static func punkter(_ w: WeatherFull) -> [TVTimePunkt] {
        let timer: [WeatherFull.Hour] = w.neste24
        guard let forste = timer.first?.tidspunkt, let siste = timer.last?.tidspunkt else { return [] }
        var hendelser: [(Date, String)] = []
        for d in w.days.prefix(2) {
            if let a = TVTid.tolk(d.sunrise) { hendelser.append((a, "sunrise")) }
            if let b = TVTid.tolk(d.sunset) { hendelser.append((b, "sunset")) }
        }
        var ut: [TVTimePunkt] = []
        for (i, h) in timer.enumerated() {
            ut.append(TVTimePunkt(id: h.t, tid: h.tidspunkt, time: h, sol: nil))
            let slutt: Date = h.tidspunkt.addingTimeInterval(3600)
            for e in hendelser where e.0 >= h.tidspunkt && e.0 < slutt && e.0 > forste && e.0 <= siste.addingTimeInterval(3600) {
                ut.append(TVTimePunkt(id: e.1 + "\(i)", tid: e.0, time: nil, sol: e.1))
            }
        }
        return ut
    }
}

/// Kortet med timesraden.
struct TVTimeKort: View {
    let w: WeatherFull
    @Environment(\.tordenRutenett) private var rutenett
    /// Forhold / Nedbør / Vind (samme nøkkel som dagslista). Lest her, så siden ikke tegnes på nytt når du bytter.
    @AppStorage(TVModus.nokkel) private var modus: String = TVModus.forhold
    /// Åpner detaljarket for valget som vises.
    let apne: (String) -> Void

    private let celle: CGFloat = 58
    /// Høyden på timesraden: tidspunkt (28) + vindcellen (30 + 15 + 18 + 44), som er den høyeste.
    static let radHoyde: CGFloat = 136
    private var grafHoyde: CGFloat { rutenett ? 36 : 40 }
    private var grafPlass: CGFloat { rutenett ? 36 : 44 }

    var body: some View {
        let punkter: [TVTimePunkt] = TVTimeRad.punkter(w)
        // Snø (❄) når det meste av nedbøren de neste 24 timene er snø. Ellers regn (dråpe).
        let neste: [WeatherFull.Hour] = w.neste24
        let sumMm: Double = neste.reduce(0) { $0 + $1.precip }
        let sumSno: Double = neste.reduce(0) { $0 + ($1.erSno ? $1.precip : 0) }
        let sno: Bool = sumMm > 0 ? TVF.erMestSno(mm: sumMm, sno: sumSno) : (w.code >= 71 && w.code <= 86)
        VStack(alignment: .leading, spacing: rutenett ? 8 : 10) {
            HStack(alignment: .top) {
                Button { apne(modus) } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(tittel).font(.system(size: 19, weight: .bold))
                        // én linje, så kortet ikke blir høyere når undertittelen er lang («Mengde · Sjanse for nedbør»)
                        Text(undertittel(sno: sno)).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.white.opacity(0.7))
                            .lineLimit(1).minimumScaleFactor(0.75)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Spacer(minLength: 8)
                TVGlassVelger(valg: $modus, valgene: TVModus.valgene(sno: sno))
            }
            .padding(.horizontal, 16).padding(.top, rutenett ? 12 : 14)
            ScrollView(.horizontal) {
                HStack(spacing: 0) {
                    ForEach(Array(punkter.enumerated()), id: \.element.id) { par in
                        celleVisning(par.element, forste: par.offset == 0)
                            .frame(width: celle)
                    }
                }
                // Samme høyde i alle tre visningene, så kortet ikke hopper når du bytter (vind er høyest)
                .frame(height: rutenett ? 128 : TVTimeKort.radHoyde, alignment: .top)
                .overlay(alignment: .bottom) {
                    if modus == TVModus.vind {
                        TVVindLinje(punkter: punkter, celle: celle).frame(height: grafHoyde).allowsHitTesting(false)
                    }
                }
                .padding(.horizontal, 8)
            }
            .scrollIndicators(.hidden)
            .padding(.bottom, 4)
        }
        .frame(maxWidth: .infinity, maxHeight: rutenett ? .infinity : nil, alignment: .topLeading)
        // Trykk hvor som helst på kortet (ikke velgeren) åpner detaljarket for visningen: Forhold, Nedbør eller Vind.
        .contentShape(Rectangle())
        .onTapGesture { apne(modus) }
        .accessibilityAction(named: "Vis detaljer") { apne(modus) }
        .tvKort()
        // Kort toning når innholdet byttes (pillen glir for seg selv i velgeren).
        .animation(.easeOut(duration: 0.14), value: modus)
    }

    private var tittel: String {
        switch modus {
        case TVModus.nedbor: return "Nedbør"
        case TVModus.vind: return "Vind"
        default: return "Forhold"
        }
    }

    private func undertittel(sno: Bool) -> String {
        switch modus {
        case TVModus.nedbor: return "Mengde · Sjanse for " + (sno ? "snø" : "nedbør")
        case TVModus.vind: return "Fart (\(TVF.vindEnhet)) · Vindkast"
        default: return "Temperatur (\(TVF.tempEnhet))"
        }
    }

    @ViewBuilder
    private func celleVisning(_ p: TVTimePunkt, forste: Bool) -> some View {
        let etikett: String = forste ? "Nå" : TVTid.tekst(p.tid, p.sol == nil ? "HH" : "HH:mm")
        VStack(spacing: 0) {
            Text(etikett).font(.system(size: 16, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
                .frame(height: 28)
            if let sol = p.sol {
                solCelle(sol)
            } else if let h = p.time {
                switch modus {
                case TVModus.nedbor: nedborCelle(h)
                case TVModus.vind: vindCelle(h)
                default: forholdCelle(h)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func forholdCelle(_ h: WeatherFull.Hour) -> some View {
        VStack(spacing: 2) {
            TVAnimertSymbol(code: h.code, dag: h.isDay, storrelse: 22)
                .frame(height: 34)
            Text(h.precipProb >= 20 ? TVF.prosent(h.precipProb) : " ")
                .font(.system(size: 12, weight: .bold)).foregroundStyle(TVSymbol.regnBla)
            Text(TVF.grad(h.temp)).font(.system(size: 19, weight: .semibold)).padding(.top, 4)
        }
    }

    private func nedborCelle(_ h: WeatherFull.Hour) -> some View {
        let andel: Double = Swift.min(1, h.precip / 4.0)
        return VStack(spacing: 6) {
            ZStack(alignment: .bottom) {
                RoundedRectangle(cornerRadius: 8, style: .continuous).fill(Color.white.opacity(0.12))
                VStack(spacing: 14) {
                    Rectangle().fill(Color.white.opacity(0.25)).frame(height: 1)
                    Rectangle().fill(Color.white.opacity(0.25)).frame(height: 1)
                }
                .padding(.horizontal, 3)
                .frame(maxHeight: .infinity)
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(h.erSno ? Color.white : TVSymbol.regnBla)
                    .frame(height: h.precip > 0 ? Swift.max(4, 60 * andel) : 0)
            }
            .frame(width: 34, height: 60)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            Text(TVF.prosent(h.precipProb)).font(.system(size: 13, weight: .semibold))
                .foregroundStyle(h.precipProb >= 20 ? TVSymbol.regnBla : Color.white.opacity(0.5))
        }
    }

    private func vindCelle(_ h: WeatherFull.Hour) -> some View {
        VStack(spacing: 0) {
            Text(TVF.vind(h.wind)).font(.system(size: 19, weight: .semibold)).frame(height: 30)
            Text(TVF.vindEnhet).font(.system(size: 12, weight: .semibold)).foregroundStyle(Color.white.opacity(0.75))
            if let r = h.windDir {
                Image(systemName: "location.north.fill")
                    .font(.system(size: 10))
                    .rotationEffect(.degrees(r + 180))
                    .foregroundStyle(Color.white.opacity(0.7))
                    .frame(height: 18)
            } else {
                Color.clear.frame(height: 18)
            }
            Color.clear.frame(height: grafPlass)
        }
    }

    private func solCelle(_ sol: String) -> some View {
        VStack(spacing: 2) {
            Image(systemName: sol == "sunrise" ? "sunrise.fill" : "sunset.fill")
                .symbolRenderingMode(.multicolor).font(.system(size: 22))
                .frame(height: 34)
            Text(" ").font(.system(size: 12))
            Text(sol == "sunrise" ? "Sol opp" : "Sol ned")
                .font(.system(size: 13, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 6)
            if modus == TVModus.vind { Color.clear.frame(height: grafPlass) }
            if modus == TVModus.nedbor { Color.clear.frame(height: 6) }
        }
    }
}

/// Vindkurven nederst i timesraden: vindkast som flate, fart som linje.
struct TVVindLinje: View {
    let punkter: [TVTimePunkt]
    let celle: CGFloat

    var body: some View {
        Canvas { ctx, size in
            var fart: [CGPoint] = []
            var kast: [CGPoint] = []
            let maks: Double = Swift.max(4, punkter.compactMap { $0.time?.gust }.max() ?? 4)
            for (i, p) in punkter.enumerated() {
                guard let h = p.time else { continue }
                let x: CGFloat = celle * (CGFloat(i) + 0.5)
                fart.append(CGPoint(x: x, y: size.height - CGFloat(h.wind / maks) * (size.height - 6) - 3))
                kast.append(CGPoint(x: x, y: size.height - CGFloat(h.gust / maks) * (size.height - 6) - 3))
            }
            guard let forste = kast.first, let siste = kast.last else { return }
            var flate: Path = Path()
            flate.move(to: CGPoint(x: forste.x, y: size.height))
            for k in kast { flate.addLine(to: k) }
            flate.addLine(to: CGPoint(x: siste.x, y: size.height))
            flate.closeSubpath()
            ctx.fill(flate, with: .color(TVSymbol.vindTurkis.opacity(0.28)))
            var linje: Path = Path()
            for (i, f) in fart.enumerated() {
                if i == 0 { linje.move(to: f) } else { linje.addLine(to: f) }
            }
            ctx.stroke(linje, with: .color(TVSymbol.vindTurkis), style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round))
            if let n = fart.first {
                ctx.fill(Path(ellipseIn: CGRect(x: n.x - 5, y: n.y - 5, width: 10, height: 10)), with: .color(.white))
                ctx.stroke(Path(ellipseIn: CGRect(x: n.x - 5, y: n.y - 5, width: 10, height: 10)), with: .color(.black), lineWidth: 2)
            }
        }
        .accessibilityHidden(true)
    }
}

/* ---------- Dagslista ---------- */

/// Radenes plass på skjermen (pt fra toppen av siden) og hvor den åpne dagen sto før den ble foldet ut.
final class TVDagPlass {
    var y: [String: CGFloat] = [:]
    var h: [String: CGFloat] = [:]
    var start: CGFloat? = nil
}

struct TVDagsliste: View {
    let w: WeatherFull
    @Environment(\.tordenRutenett) private var rutenett
    /// Forhold / Nedbør / Vind. Lest her (ikke sendt fra siden), så bare timekortet og dagslista tegnes på nytt når
    /// du bytter, ikke hele siden.
    @AppStorage(TVModus.nokkel) private var modus: String = TVModus.forhold
    /// Åpner arket med alle dagene, med dagen (indeksen) øverst.
    var apneAlle: (Int) -> Void = { _ in }
    /// Ruller siden til en dag (id fra `TVDagsliste.radId`). Med en høyde (pt fra toppen av siden) havner dagen der;
    /// uten havner den øverst, rett under overskriften.
    /// Det tredje tallet er høyden på raden.
    var rullTil: (String, CGFloat?, CGFloat) -> Void = { _, _, _ in }
    /// Dagen som er foldet ut («yyyy-MM-dd»). Et trykk på en dag viser seks-timers-tabellen rett under den.
    @State private var apen: String?
    /// Hvor radene står på skjermen nå, og hvor dagen sto før den ble foldet ut. Ikke observert, så rullingen ikke
    /// tegner lista på nytt.
    @State private var plass: TVDagPlass = TVDagPlass()
    /// Hele sju-dagerskortet som tabell. Valget er lokalt for stedet, uavhengig av værmodusen.
    @State private var visTabell = false
    @Environment(\.accessibilityReduceMotion) private var reduserBevegelse

    /// Id-en til raden for en dag, så siden kan rulle til den.
    static func radId(_ dag: String) -> String { "tv-dag-" + dag }

    /// Antall dager som vises når lista er lukket.
    private static let standard: Int = 7

    /// Dagene i kortet (de første sju). Resten står i arket med alle dagene.
    private var synlige: [WeatherFull.Day] { Array(w.days.prefix(TVDagsliste.standard)) }

    var body: some View {
        let dager: [WeatherFull.Day] = synlige
        VStack(alignment: .leading, spacing: 0) {
            overskrift(dager.count)
            if visTabell {
                tabell(dager)
                    .transition(.opacity)
            } else {
                oversikt(dager)
                    .transition(.opacity)
            }
            alleKnapp
        }
        .padding(.bottom, 4)
        .tvKort()
    }

    @ViewBuilder
    private func overskrift(_ antall: Int) -> some View {
        #if os(iOS) && !targetEnvironment(macCatalyst)
        HStack(spacing: 8) {
            TVKortTittel(ikon: "calendar", tekst: "Varsel for \(antall) dager")
                .lineLimit(1).minimumScaleFactor(0.8)
            Spacer(minLength: 2)
            Button {
                Haptics.shared.tap()
                // Lukk eventuell enkeltdag før hele kortet skifter visning.
                withAnimation(reduserBevegelse ? nil : .easeInOut(duration: 0.28)) {
                    apen = nil
                    plass.start = nil
                    visTabell.toggle()
                }
            } label: {
                HStack(spacing: 5) {
                    Text(visTabell ? "Oversikt" : "Tabell")
                        .font(.system(size: 13, weight: .semibold))
                    Image(systemName: "chevron.down")
                        .font(.system(size: 10, weight: .bold))
                        .rotationEffect(.degrees(visTabell ? 180 : 0))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 11).padding(.vertical, 8)
                .tordenGlass(Capsule(), interaktiv: true) { v in
                    v.background(.ultraThinMaterial, in: Capsule())
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(visTabell ? "Vis kompakt oversikt" : "Vis alle dager som tabell")
            .accessibilityHint(visTabell ? "Folder inn tabellen i værkortet." : "Folder ut seks-timersvarsler for alle dagene i værkortet.")
            .accessibilityIdentifier("torden.dagsvarsel.tabell")
        }
        .padding(.horizontal, 16).padding(.top, 5).padding(.bottom, 2)
        #else
        TVKortTittel(ikon: "calendar", tekst: "Varsel for \(antall) dager")
            .padding(.horizontal, 16).padding(.top, 14).padding(.bottom, 4)
        #endif
    }

    /// Det vanlige kompakte varselet, med samme enkeltdagsutvidelse som før.
    private func oversikt(_ dager: [WeatherFull.Day]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(dager.enumerated()), id: \.element.id) { par in
                let erApen: Bool = apen == par.element.date
                Button { brett(par.element.date) } label: {
                    rad(par.element, i: par.offset)
                        .padding(.horizontal, 16)
                        .frame(minHeight: rutenett ? 52 : 56, maxHeight: rutenett ? .infinity : nil)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .id(TVDagsliste.radId(par.element.date))
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .scrollView(axis: .vertical)) } action: { r in
                    plass.y[par.element.date] = r.minY
                    plass.h[par.element.date] = r.height
                }
                .accessibilityHint(erApen ? "Skjuler varselet for dagen." : "Viser varselet for dagen.")
                .accessibilityAddTraits(erApen ? .isSelected : [])
                if erApen {
                    Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1).padding(.horizontal, 16)
                    TVDagTabell(w: w, dag: par.element, detaljerEndret: { ut in detaljer(par.element.date, ut) })
                        .padding(.top, 8)
                        .transition(.opacity.combined(with: .move(edge: .top)))
                }
                Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1).padding(.horizontal, 16)
            }
        }
    }

    /// Samme værdata og seks-timersbolker som i detaljarket, men direkte i sju-dagerskortet.
    private func tabell(_ dager: [WeatherFull.Day]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Varsel i seks-timersperioder")
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(Color.white.opacity(0.6))
                .padding(.horizontal, 6)
            ForEach(dager, id: \.date) { dag in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text(tabellTittel(dag))
                            .font(.system(size: 15, weight: .bold))
                            .lineLimit(1).minimumScaleFactor(0.75)
                            .accessibilityAddTraits(.isHeader)
                        Spacer(minLength: 4)
                        Text("\(TVF.grad(dag.lo)) / \(TVF.grad(dag.hi))")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(Color.white.opacity(0.65))
                            .monospacedDigit()
                            .lineLimit(1).minimumScaleFactor(0.75)
                            .accessibilityLabel("Laveste \(TVF.grad(dag.lo)), høyeste \(TVF.grad(dag.hi))")
                    }
                    .padding(.horizontal, 10).padding(.top, 12)
                    TVDagTabell(w: w, dag: dag, kompakt: true)
                }
                .padding(.bottom, 2)
                .background(Color.black.opacity(0.12), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .padding(.horizontal, 10).padding(.top, 4)
    }

    private func tabellTittel(_ dag: WeatherFull.Day) -> String {
        if dag.date == w.iDag, let dato = TVTid.dagStart(dag.date) {
            return "I dag · " + TVTid.tekst(dato, "d. MMMM")
        }
        return TVDagRegning.tittel(dag.date)
    }

    /// Folder dagen ut, eller inn igjen hvis den alt er åpen. Bare én dag er åpen om gangen.
    /// Ut: dagen rulles til toppen og folder seg ut nedover. Inn: siden rulles tilbake dit du var før du trykket.
    private func brett(_ dag: String) {
        Haptics.shared.tap()
        let lukker: Bool = apen == dag
        // Første dag som åpnes: husk hvor den sto. Bytter du til en annen dag, beholdes stedet du startet fra.
        if apen == nil { plass.start = plass.y[dag] }
        withAnimation(.spring(response: 0.42, dampingFraction: 0.88)) {
            apen = lukker ? nil : dag
            if lukker {
                if let y = plass.start { rullTil(TVDagsliste.radId(dag), y, plass.h[dag] ?? 56) }
                plass.start = nil
            } else {
                rullTil(TVDagsliste.radId(dag), nil, plass.h[dag] ?? 56)
            }
        }
    }

    /// Timene i en dag foldes ut eller inn (Detaljer / Lukk): dagen holdes øverst, og Lukk går tilbake dit du var.
    private func detaljer(_ dag: String, _ ut: Bool) {
        if ut {
            if plass.start == nil { plass.start = plass.y[dag] }
            rullTil(TVDagsliste.radId(dag), nil, plass.h[dag] ?? 56)
        } else {
            if let y = plass.start { rullTil(TVDagsliste.radId(dag), y, plass.h[dag] ?? 56) }
        }
    }

    /// Raden nederst: åpner arket med dagene etter de sju her, til og med dag 21 (MET sitt langtidsvarsel).
    private var alleKnapp: some View {
        Button {
            Haptics.shared.tap()
            apneAlle(TVDagsliste.standard)
        } label: {
            HStack(spacing: 8) {
                Text("Vis flere dager")
                    .font(.system(size: 16, weight: .semibold))
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .bold))
            }
            .foregroundStyle(Color.white.opacity(0.75))
            .frame(maxWidth: .infinity)
            .frame(minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Åpner varselet for dagene etter disse sju, til og med dag 21.")
    }

    @ViewBuilder
    private func rad(_ d: WeatherFull.Day, i: Int) -> some View {
        HStack(spacing: 10) {
            Text(TVTid.kortDag(d.date, iDag: w.iDag)).font(.system(size: 19, weight: .semibold))
                .frame(width: 62, alignment: .leading).lineLimit(1).minimumScaleFactor(0.8)
            switch modus {
            case TVModus.nedbor: nedborRad(d)
            case TVModus.vind: vindRad(d)
            default: tempRad(d, i: i)
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// Symbolet, sjansen for nedbør og (når det kommer noe) mengden for døgnet, som i tabellen for dagen.
    private func ikon(_ d: WeatherFull.Day) -> some View {
        let delt = w.dagsNedborDelt(d.date)
        let mm: Double = delt.mm
        let sno: Bool = TVF.erMestSno(mm: delt.mm, sno: delt.sno)
        return VStack(spacing: 0) {
            TVAnimertSymbol(code: d.code, dag: true, storrelse: 20)
            if d.precipProb >= 20 {
                Text(TVF.prosent(d.precipProb)).font(.system(size: 11, weight: .bold)).foregroundStyle(TVSymbol.regnBla)
            }
            if mm >= 0.1 {
                // Snø i cm (hvit), regn i mm (blå).
                Text(WxFmt22.f1(mm) + (sno ? " cm" : " mm")).font(.system(size: 11, weight: .bold))
                    .foregroundStyle(sno ? Color.white.opacity(0.85) : TVSymbol.regnBla.opacity(0.8))
                    .lineLimit(1).minimumScaleFactor(0.8)
                    .accessibilityLabel(sno ? WxFmt22.f1(mm) + " centimeter snø" : WxFmt22.f1(mm) + " millimeter regn")
            }
        }
        .frame(width: 50)
    }

    private func tempRad(_ d: WeatherFull.Day, i: Int) -> some View {
        let spenn = w.tempSpenn
        return HStack(spacing: 10) {
            ikon(d)
            Text(TVF.grad(d.lo)).font(.system(size: 19, weight: .semibold)).foregroundStyle(Color.white.opacity(0.55))
                .frame(width: 42, alignment: .trailing)
            TVSpennStolpe(lo: d.lo, hi: d.hi, minAlle: spenn.lo, maxAlle: spenn.hi, naa: i == 0 ? w.temp : nil)
            Text(TVF.grad(d.hi)).font(.system(size: 19, weight: .semibold))
                .frame(width: 42, alignment: .trailing)
        }
    }

    private func nedborRad(_ d: WeatherFull.Day) -> some View {
        let timer: [WeatherFull.Hour] = w.timer(dag: d.date)
        let delt = w.dagsNedborDelt(d.date)
        let sno: Bool = delt.mm > 0 ? TVF.erMestSno(mm: delt.mm, sno: delt.sno) : (d.code >= 71 && d.code <= 86)
        // Typene som kommer i løpet av dagen: snø og regn (eller sludd) gir snøfnugg med dråpe.
        let typer: Set<String> = Set(timer.filter { $0.precip > 0 }.map { "\(TVNedborType.fra($0))" })
        let blandet: Bool = typer.contains("sludd") || (typer.contains("sno") && typer.contains("regn"))
        let ingen: Bool = d.precipProb < 1 && delt.mm < 0.05
        return HStack(spacing: 8) {
            TVMiniSoyler(timer: timer, iDag: d.date == w.iDag)
                .frame(height: 30)
            Text(TVF.nedbor(mm: delt.mm, sno: delt.sno)).font(.system(size: 17, weight: .semibold))
                .foregroundStyle(Color.white.opacity(ingen ? 0.35 : 0.65))
                .frame(width: 62, alignment: .trailing).lineLimit(1).minimumScaleFactor(0.7)
            HStack(spacing: 3) {
                if !ingen { TVNedborMerke(sno: sno || typer.contains("sno"), blandet: blandet) }
                Text(TVF.prosent(d.precipProb)).font(.system(size: 17, weight: .semibold))
            }
            .foregroundStyle(Color.white.opacity(ingen ? 0.35 : 1))
            .frame(width: 70, alignment: .trailing)
        }
    }

    private func vindRad(_ d: WeatherFull.Day) -> some View {
        let timer: [WeatherFull.Hour] = w.timer(dag: d.date)
        let lo: Double = timer.map(\.wind).min() ?? 0
        let hi: Double = timer.map(\.wind).max() ?? d.windMax
        let maks: Double = Swift.max(4, w.hours.map(\.gust).max() ?? 4)
        return HStack(spacing: 8) {
            TVMiniVind(timer: timer, maks: maks, iDag: d.date == w.iDag)
                .frame(height: 30)
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text("\(TVF.vind(lo))–\(TVF.vind(hi))").font(.system(size: 18, weight: .semibold))
                Text(TVF.vindEnhet).font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.white.opacity(0.6))
            }
            .frame(width: 104, alignment: .trailing).lineLimit(1).minimumScaleFactor(0.7)
        }
    }
}

/// 12 små søyler (to timer hver) for nedbøren gjennom dagen. Timene som har vært er dempet.
/// Hvilken nedbør en time har: snø, sludd eller regn (styrer fargen på stolpene og symbolet).
enum TVNedborType {
    case regn, sludd, sno

    static func fra(_ h: WeatherFull.Hour) -> TVNedborType {
        if [56, 57, 66, 67].contains(h.code) { return .sludd }
        if h.erSno { return .sno }
        // Rundt null grader faller det ofte som sludd.
        if h.precip > 0 && h.temp > 0.5 && h.temp <= 1.5 { return .sludd }
        return .regn
    }

    var farge: Color {
        switch self {
        case .regn: return TVSymbol.regnBla
        case .sludd: return Color(hex: "#8f86ff")
        case .sno: return Color.white
        }
    }
}

/// Stolpene for nedbøren gjennom døgnet (tolv toer-timer) i dagslista. Tomme spor der det ikke kommer noe, en tynn strek
/// for spor av nedbør, fargen etter typen (snø hvit, sludd lilla, regn blå) og et lysere bånd midt på dagen.
/// Timen nå har en kant.
struct TVMiniSoyler: View {
    let timer: [WeatherFull.Hour]
    let iDag: Bool

    var body: some View {
        let naa: Date = Date()
        HStack(spacing: 3) {
            ForEach(0..<12, id: \.self) { b in
                let blokk: [WeatherFull.Hour] = timer.filter { $0.hourInt / 2 == b }
                let mm: Double = blokk.reduce(0) { $0 + $1.precip }
                // Typen til timen med mest nedbør i blokka.
                let type: TVNedborType = blokk.max(by: { $0.precip < $1.precip }).map(TVNedborType.fra) ?? .regn
                let forbi: Bool = iDag && (blokk.last.map { $0.tidspunkt.addingTimeInterval(3600) < naa } ?? false)
                let naaBlokk: Bool = iDag && blokk.contains { $0.tidspunkt <= naa && $0.tidspunkt.addingTimeInterval(3600) > naa }
                GeometryReader { g in
                    ZStack(alignment: .bottom) {
                        // Sporet: lysere midt på dagen (kl. 10–16).
                        Capsule().fill(Color.white.opacity(b >= 5 && b <= 7 ? 0.16 : 0.08))
                        if mm >= 0.05 {
                            Capsule()
                                .fill(type.farge)
                                .frame(height: Swift.max(g.size.width, g.size.height * CGFloat(Swift.min(1, mm / 3))))
                        } else if mm > 0 {
                            // Spor av nedbør: en liten strek.
                            Capsule().fill(type.farge).frame(height: 2.5)
                        }
                        if naaBlokk {
                            Capsule().stroke(Color.white, lineWidth: 1.5)
                        }
                    }
                }
                .opacity(forbi ? 0.4 : 1)
            }
        }
        .accessibilityHidden(true)
    }
}

/// Minigraf for vinden gjennom dagen: kast som flate, fart som linje.
struct TVMiniVind: View {
    let timer: [WeatherFull.Hour]
    let maks: Double
    let iDag: Bool

    var body: some View {
        Canvas { ctx, size in
            guard timer.count > 1 else { return }
            let n: CGFloat = CGFloat(timer.count - 1)
            func y(_ v: Double) -> CGFloat { size.height - CGFloat(v / maks) * size.height }
            var flate: Path = Path()
            flate.move(to: CGPoint(x: 0, y: size.height))
            for (i, h) in timer.enumerated() { flate.addLine(to: CGPoint(x: size.width * CGFloat(i) / n, y: y(h.gust))) }
            flate.addLine(to: CGPoint(x: size.width, y: size.height))
            flate.closeSubpath()
            ctx.fill(flate, with: .color(TVSymbol.vindTurkis.opacity(0.3)))
            var linje: Path = Path()
            for (i, h) in timer.enumerated() {
                let p: CGPoint = CGPoint(x: size.width * CGFloat(i) / n, y: y(h.wind))
                if i == 0 { linje.move(to: p) } else { linje.addLine(to: p) }
            }
            ctx.stroke(linje, with: .color(TVSymbol.vindTurkis), style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
            if iDag, let naa = timer.firstIndex(where: { $0.tidspunkt.addingTimeInterval(3600) > Date() }) {
                let p: CGPoint = CGPoint(x: size.width * CGFloat(naa) / n, y: y(timer[naa].wind))
                ctx.fill(Path(ellipseIn: CGRect(x: p.x - 4, y: p.y - 4, width: 8, height: 8)), with: .color(.white))
            }
        }
        .background(RoundedRectangle(cornerRadius: 4).fill(Color.black.opacity(0.12)))
        .accessibilityHidden(true)
    }
}


/* ---------- Nedbør den neste timen (MET Nowcast) ----------
   Vises bare når det er relevant: det regner eller snør nå, eller nedbør er på vei de neste 90 minuttene. Tittelen
   sier hva som skjer («Regn på vei», «Regnet gir seg», «Kort opphold»), teksten er fra serveren, og stolpene viser
   mengden hvert femte minutt. */
struct TVNaaNedborKort: View {
    let w: WeatherFull

    /// Fra 0,1 mm/t regnes det som nedbør.
    private static let grense: Double = 0.1

    /// Om kortet har noe å vise: det regner eller snør nå, eller nedbør er på vei de neste 90 minuttene.
    @MainActor static func relevant(_ w: WeatherFull) -> Bool {
        guard let lat = w.lat, let lon = w.lon, let n = TVEkstra.delt.nedbor[TVEkstra.nokkel(lat, lon)], n.dekning != false else { return false }
        let naa: Double = Date().timeIntervalSince1970 * 1000
        return (n.punkter ?? []).contains { $0.tid >= naa - 5 * 60_000 && $0.tid <= naa + 95 * 60_000 && ($0.mm ?? 0) >= grense }
    }

    var body: some View {
        let n: Nowcast? = w.lat.flatMap { lat in w.lon.flatMap { TVEkstra.delt.nedbor[TVEkstra.nokkel(lat, $0)] } }
        let naa: Double = Date().timeIntervalSince1970 * 1000
        let punkter: [NedborPunkt] = (n?.punkter ?? []).filter { $0.tid >= naa - 5 * 60_000 && $0.tid <= naa + 95 * 60_000 }
        Group {
            if let n, n.dekning != false, punkter.contains(where: { ($0.mm ?? 0) >= Self.grense }) {
                innhold(n, punkter)
            }
        }
    }

    private var sno: Bool {
        if let h = w.timeNaa { return h.erSno || h.temp <= 0.5 }
        return w.temp <= 0.5
    }

    private func tittel(_ p: [NedborPunkt]) -> String {
        let vat: [Bool] = p.map { ($0.mm ?? 0) >= Self.grense }
        let ord: String = sno ? "Snø" : "Regn"
        let bestemt: String = sno ? "Snøen" : "Regnet"
        guard let forst = vat.first else { return ord }
        if !forst { return "\(ord) på vei" }
        guard let opphold = vat.firstIndex(of: false) else { return "\(ord) den neste timen" }
        if vat[opphold...].contains(true) { return "Kort opphold" }
        return "\(bestemt) gir seg"
    }

    private func innhold(_ n: Nowcast, _ p: [NedborPunkt]) -> some View {
        let start: Date = Date(timeIntervalSince1970: (p.first?.tid ?? 0) / 1000)
        let topp: Double = Swift.max(3, (p.compactMap(\.mm).max() ?? 0) * 1.1)
        let farge: Color = sno ? Color.white : TVSymbol.regnBla
        return VStack(alignment: .leading, spacing: 10) {
            Text(tittel(p)).font(.system(size: 19, weight: .bold))
            if let t = n.tekst, !t.isEmpty {
                Text(t).font(.system(size: 16)).fixedSize(horizontal: false, vertical: true)
            }
            Chart {
                ForEach(p) { x in
                    BarMark(x: .value("Tid", Date(timeIntervalSince1970: x.tid / 1000), unit: .minute),
                            y: .value("mm/t", Swift.min(x.mm ?? 0, topp)), width: .fixed(5))
                        .foregroundStyle(farge.gradient)
                        .clipShape(Capsule())
                }
                RuleMark(y: .value("Moderat", 1)).foregroundStyle(Color.white.opacity(0.18)).lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 3]))
                RuleMark(y: .value("Kraftig", 3)).foregroundStyle(Color.white.opacity(0.18)).lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 3]))
            }
            .chartYScale(domain: 0...topp)
            .chartYAxis {
                AxisMarks(position: .trailing, values: [0.5, 2, Swift.min(topp, 4.5)]) { v in
                    AxisValueLabel {
                        if let d = v.as(Double.self) { Text(d < 1 ? "Lett" : d < 3 ? "Moderat" : "Kraftig") }
                    }
                    .foregroundStyle(Color.white.opacity(0.5))
                }
            }
            .chartXAxis {
                AxisMarks(values: .stride(by: .minute, count: 15)) { v in
                    AxisTick().foregroundStyle(Color.white.opacity(0.3))
                    AxisValueLabel {
                        if let d = v.as(Date.self) {
                            let m: Int = Int((d.timeIntervalSince(start) / 60).rounded())
                            Text(m <= 0 ? "Nå" : "\(m) min")
                        }
                    }
                    .foregroundStyle(Color.white.opacity(0.6))
                }
            }
            .frame(height: 96)
            .accessibilityLabel("Nedbøren de neste 90 minuttene")
            .accessibilityValue(n.tekst ?? "")
            Text("Fra radaren til MET Norway").font(.system(size: 12)).foregroundStyle(Color.white.opacity(0.45))
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .tvKort()
    }
}

/// Symbolet for nedbørstypen: dråpe (regn), snøfnugg (snø) eller snøfnugg med en liten blå dråpe (sludd eller blandet).
struct TVNedborMerke: View {
    let sno: Bool
    let blandet: Bool

    var body: some View {
        if blandet {
            Image(systemName: "snowflake").font(.system(size: 14, weight: .bold))
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "drop.fill").font(.system(size: 8)).foregroundStyle(TVSymbol.regnBla)
                        .offset(x: 3, y: 2)
                }
                .padding(.trailing, 3)
                .accessibilityLabel("Snø og regn")
        } else if sno {
            Image(systemName: "snowflake").font(.system(size: 14, weight: .bold)).accessibilityLabel("Snø")
        } else {
            Image(systemName: "drop.fill").font(.system(size: 13)).foregroundStyle(TVSymbol.regnBla).accessibilityLabel("Regn")
        }
    }
}

/// Værsymbolet i timeraden og dagslista, med en rolig animasjon etter været. Ved nedbør tegnes skya alene, og dråper,
/// sludd eller snøfnugg faller fra den (Canvas, høyst 30 bilder i sekundet, 20 i Strømsparing). Ved torden blinker et
/// lyn. Sola, stjernene og skyene puster med SF Symbols-effekter. Alt står stille med «Reduser bevegelse» og når siden
/// er dekket (tordenAnimasjonPause).
struct TVAnimertSymbol: View {
    let code: Int
    let dag: Bool
    var storrelse: CGFloat = 22

    @Environment(\.accessibilityReduceMotion) private var reduser
    @Environment(\.tordenAnimasjonPause) private var pause
    /// Om sidene rulles eller sveipes. Da står nedbøren stille (bildet fryses der det er), så rullingen får tiden.
    @Environment(TVListeRulling.self) private var rulling: TVListeRulling?

    private enum Nedbor { case regn, sludd, sno }

    /// Hva som faller, hvor mange og om det tordner. nil når det ikke kommer nedbør.
    private var nedbor: (slag: Nedbor, antall: Int, torden: Bool)? {
        switch code {
        case 51, 53, 55: return (.regn, 2, false)
        case 56, 57, 66, 67: return (.sludd, 3, false)
        case 61, 80: return (.regn, 3, false)
        case 63, 81: return (.regn, 4, false)
        case 65, 82: return (.regn, 5, false)
        case 71, 77, 85: return (.sno, 3, false)
        case 73: return (.sno, 4, false)
        case 75, 86: return (.sno, 5, false)
        case 95, 96, 99: return (.regn, 4, true)
        default: return nil
        }
    }

    var body: some View {
        let aktiv: Bool = !reduser && !pause
        if let n = nedbor {
            nedborSymbol(n, aktiv: aktiv)
        } else {
            let symbol = Image(systemName: TVSymbol.navn(code, dag: dag))
                .symbolRenderingMode(.multicolor)
                .font(.system(size: storrelse))
            switch code {
            case 0 where dag: symbol.symbolEffect(.breathe.pulse, options: .repeat(.continuous).speed(0.5), isActive: aktiv)
            case 0: symbol.symbolEffect(.variableColor.cumulative.reversing, options: .repeat(.continuous).speed(0.35), isActive: aktiv)
            default: symbol.symbolEffect(.breathe.plain, options: .repeat(.continuous).speed(0.3), isActive: aktiv)
            }
        }
    }

    private func nedborSymbol(_ n: (slag: Nedbor, antall: Int, torden: Bool), aktiv: Bool) -> some View {
        let s: CGFloat = storrelse
        return ZStack(alignment: .top) {
            TimelineView(.animation(minimumInterval: ProcessInfo.processInfo.isLowPowerModeEnabled ? 1.0 / 20 : 1.0 / 30,
                                    paused: !aktiv || (rulling?.aktiv ?? false))) { tl in
                // Med «Reduser bevegelse» alltid samme stillbilde; ellers fryses bildet der det er mens du ruller.
                let t: Double = reduser ? 0.35 : tl.date.timeIntervalSinceReferenceDate
                Canvas { ctx, size in
                    tegnNedbor(&ctx, size: size, t: t, n: n)
                }
            }
            .frame(width: s * 1.3, height: s * 0.95)
            .offset(y: s * 0.62)
            Image(systemName: "cloud.fill")
                .symbolRenderingMode(.multicolor)
                .font(.system(size: s))
            if n.torden {
                TimelineView(.animation(minimumInterval: 1.0 / 20, paused: !aktiv || (rulling?.aktiv ?? false))) { tl in
                    let t: Double = aktiv ? tl.date.timeIntervalSinceReferenceDate : 0
                    // Et kort blink omtrent hvert tredje sekund.
                    let f: Double = (t + Double(code)).truncatingRemainder(dividingBy: 3.1)
                    Image(systemName: "bolt.fill")
                        .font(.system(size: s * 0.5, weight: .bold))
                        .foregroundStyle(Color(hex: "#ffd54a"))
                        .opacity(aktiv ? (f < 0.12 || (f > 0.22 && f < 0.3) ? 1 : 0.15) : 1)
                }
                .offset(y: s * 0.55)
            }
        }
        .frame(width: s * 1.4, height: s * 1.55, alignment: .top)
        .accessibilityHidden(true)
    }

    /// Dråper (blå streker), sludd (lilla streker og hvite prikker) eller snø (hvite fnugg som vugger). Hver partikkel
    /// har sin egen fase, så de faller jevnt etter hverandre.
    private func tegnNedbor(_ ctx: inout GraphicsContext, size: CGSize, t: Double, n: (slag: Nedbor, antall: Int, torden: Bool)) {
        let w: Double = Double(size.width), h: Double = Double(size.height)
        let sno: Bool = n.slag == .sno
        let fart: Double = sno ? 0.55 : 1.5
        for i in 0..<n.antall {
            let x0: Double = w * (0.2 + 0.6 * (Double(i) + 0.5) / Double(n.antall))
            let fase: Double = (t * fart + Double(i) * 0.37 + Double(code) * 0.11).truncatingRemainder(dividingBy: 1)
            let y: Double = fase * h
            // Tones inn øverst og ut nederst.
            let a: Double = Swift.min(1, fase * 5) * Swift.min(1, (1 - fase) * 3)
            let erPrikk: Bool = sno || (n.slag == .sludd && i % 2 == 1)
            if erPrikk {
                let x: Double = x0 + (sno ? sin(t * 2.2 + Double(i) * 1.7) * w * 0.06 : 0)
                let r: Double = Swift.max(1.3, Double(storrelse) * (sno ? 0.1 : 0.075))
                ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r)), with: .color(Color.white.opacity(0.95 * a)))
            } else {
                let lengde: Double = Double(storrelse) * 0.24
                var p = Path()
                p.move(to: CGPoint(x: x0 + lengde * 0.18, y: y - lengde))
                p.addLine(to: CGPoint(x: x0, y: y))
                let farge: Color = n.slag == .sludd ? Color(hex: "#8f86ff") : TVSymbol.regnBla
                ctx.stroke(p, with: .color(farge.opacity(a)), style: StrokeStyle(lineWidth: Swift.max(1.4, Double(storrelse) * 0.08), lineCap: .round))
            }
        }
    }
}
