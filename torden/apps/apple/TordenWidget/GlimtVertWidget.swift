import SwiftUI
import WidgetKit
import AppIntents

/* ---------------- Skjold Torden: Glimt presenterer været (widget) ----------------
   En Glimt-figur står som værvert i et lite TV-studio: værskjermen bak (symbol, temperatur og de neste timene), figuren
   foran og en tekstlinje nederst med det verten sier. Hver figur har sin måte å si det på: Sky er rolig, Ugle liker tall,
   Spire tenker på å være ute. Figurene er de samme som i «Glimt · ukas vær» (GlimtFiguresLab.swift), stillestående. */

/// Figurene som kan være vert. (Blekksprut er et bilde i appens assets og er ikke med i widgeten.)
enum GlimtVertFigur: String, AppEnum {
    case sky, ugle, spire, glimt, drape, stjerne

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Figur"
    static let caseDisplayRepresentations: [GlimtVertFigur: DisplayRepresentation] = [
        .sky: "Sky · den rolige",
        .ugle: "Ugle · tallknuseren",
        .spire: "Spire · ut og lek",
        .glimt: "Glimt",
        .drape: "Dråpe",
        .stjerne: "Stjerne",
    ]

    var navn: String {
        switch self {
        case .sky: return "Sky"
        case .ugle: return "Ugle"
        case .spire: return "Spire"
        case .glimt: return "Glimt"
        case .drape: return "Dråpe"
        case .stjerne: return "Stjerne"
        }
    }
}

struct VelgGlimtVertIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Glimt presenterer været"
    static let description: IntentDescription = IntentDescription("Velg stedet og figuren som presenterer været.")

    @Parameter(title: "Sted")
    var sted: TordenStedValg?

    @Parameter(title: "Figur", default: .sky)
    var figur: GlimtVertFigur
}

struct GlimtVertInnslag: TimelineEntry {
    let date: Date
    let sted: TordenWidgetSted?
    let figur: GlimtVertFigur
}

struct GlimtVertLeverandor: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> GlimtVertInnslag {
        GlimtVertInnslag(date: Date(), sted: TordenEksempel.sted, figur: .sky)
    }

    func snapshot(for configuration: VelgGlimtVertIntent, in context: Context) async -> GlimtVertInnslag {
        GlimtVertInnslag(date: Date(), sted: velg(configuration) ?? TordenEksempel.sted, figur: configuration.figur)
    }

    func timeline(for configuration: VelgGlimtVertIntent, in context: Context) async -> Timeline<GlimtVertInnslag> {
        let sted: TordenWidgetSted? = velg(configuration)
        let naa: Date = Date()
        let start: Date = Calendar.current.dateInterval(of: .hour, for: naa)?.start ?? naa
        // Nytt innslag hver time (teksten og hilsenen følger klokka).
        let innslag: [GlimtVertInnslag] = (0..<12).map { i in
            GlimtVertInnslag(date: i == 0 ? naa : start.addingTimeInterval(Double(i) * 3600), sted: sted, figur: configuration.figur)
        }
        return Timeline(entries: innslag, policy: .atEnd)
    }

    private func velg(_ c: VelgGlimtVertIntent) -> TordenWidgetSted? {
        let steder: [TordenWidgetSted] = TordenDelt.les()?.steder ?? []
        if let id = c.sted?.id, let s = steder.first(where: { $0.id == id }) { return s }
        return steder.first
    }
}

struct GlimtVertWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "TordenGlimtVert", intent: VelgGlimtVertIntent.self, provider: GlimtVertLeverandor()) { e in
            GlimtVertVisning(e: e)
        }
        .configurationDisplayName("Glimt presenterer været")
        .description("En Glimt-figur presenterer været som på TV.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

/* ---------- Det verten sier ---------- */

enum GlimtVertManus {
    static func hilsen(_ d: Date) -> String {
        let t: Int = Calendar.current.component(.hour, from: d)
        if t >= 5 && t < 10 { return "God morgen" }
        if t >= 17 && t < 23 { return "God kveld" }
        if t >= 23 || t < 5 { return "God natt" }
        return "Hei"
    }

    /// Første time med nedbør de neste 12 timene (når det er opphold nå), eller første time med opphold (når det regner).
    static func skifte(_ s: TordenWidgetSted, _ naa: Date) -> (tid: Date, vaat: Bool)? {
        guard let na = s.time(naa) else { return nil }
        let vaatNaa: Bool = na.mm >= 0.1
        return s.timerEtter(naa, antall: 12).first { ($0.mm >= 0.1) != vaatNaa }.map { ($0.tid, !vaatNaa) }
    }

    static func ord(_ t: TordenWidgetSted.Time) -> String {
        (71...86).contains(t.kode) || t.temp <= 0.5 ? "snø" : "regn"
    }

    /// Én eller to korte setninger i figurens stil.
    static func replikk(_ s: TordenWidgetSted, _ naa: Date, _ f: GlimtVertFigur, kort: Bool) -> String {
        guard let t = s.time(naa) else { return "" }
        let tekst: String = TordenKode.tekst(t.kode).lowercased()
        let grad: String = TordenWidgetFormat.grad(t.temp)
        let i: String = TordenWidgetFormat.dato.string(from: naa)
        let dag: TordenWidgetSted.Dag? = s.dager.first { $0.dato == i } ?? s.dager.first
        let neste: (tid: Date, vaat: Bool)? = skifte(s, naa)
        let kl: (Date) -> String = { "kl. " + TordenWidgetFormat.time.string(from: $0) }
        let varsel: TordenWidgetSted.Varsel? = s.aktiveVarsler(naa).first
        switch f {
        case .ugle:
            // Tallknuseren: temperaturer, mengder og prosent.
            var r: String = "\(grad) nå"
            if let dag { r += ", \(TordenWidgetFormat.grad(dag.hoy)) på det varmeste" }
            r += "."
            if kort { return r }
            let mm: Double = s.timer.filter { TordenWidgetFormat.dato.string(from: $0.tid) == i }.reduce(0) { $0 + $1.mm }
            if mm >= 0.1 {
                r += " \(String(format: "%.1f", mm).replacingOccurrences(of: ".", with: ",")) mm i dag, \(Int((dag?.sjanse ?? 0).rounded())) % sjanse."
            } else {
                r += " 0 mm nedbør. Hoo!"
            }
            return r
        case .spire:
            // Ut og lek: er det fint å være ute?
            if let neste, neste.vaat {
                return kort ? "Ut før \(kl(neste.tid))!" : "Ut og lek før \(kl(neste.tid))! Da kommer \(ord(t))."
            }
            if t.mm >= 0.1 {
                if let neste { return kort ? "Opphold \(kl(neste.tid))." : "Regntøy på! Opphold fra \(kl(neste.tid))." }
                return kort ? "Regntøy på!" : "Regntøy og støvler i dag. Hopp i sølepyttene!"
            }
            return kort ? "Fint ute nå!" : "\(grad) og \(tekst). Perfekt for en tur ute!"
        default:
            // Rolig og vennlig (Sky og de andre).
            var r: String = "\(hilsen(naa)), \(s.navn)!"
            if kort { return "\(grad) og \(tekst)." }
            r += " Nå er det \(tekst) og \(grad)."
            if let varsel {
                r += " Husk farevarselet: \(varsel.tittel.lowercased())."
            } else if let neste {
                r += neste.vaat ? " \(ord(t).prefix(1).uppercased() + ord(t).dropFirst()) fra \(kl(neste.tid))." : " Opphold fra \(kl(neste.tid))."
            } else if let dag {
                r += " Opptil \(TordenWidgetFormat.grad(dag.hoy)) i dag."
            }
            return r
        }
    }

    /// Glad når det er fint (klart eller lettskyet og tørt), ellers snakker figuren. Sover om natta.
    static func humor(_ t: TordenWidgetSted.Time?, _ naa: Date) -> Glimt35Mood {
        let h: Int = Calendar.current.component(.hour, from: naa)
        if h >= 23 || h < 6 { return .sover }
        guard let t else { return .talk }
        return t.kode <= 1 && t.mm < 0.1 ? .glad : .talk
    }
}

/* ---------- Visningen ---------- */

struct GlimtVertVisning: View {
    let e: GlimtVertInnslag
    @Environment(\.widgetFamily) private var familie

    var body: some View {
        let s: TordenWidgetSted? = e.sted
        let t: TordenWidgetSted.Time? = s?.time(e.date)
        Group {
            if let s, let t {
                switch familie {
                case .systemSmall: liten(s, t)
                case .systemLarge: stor(s, t)
                default: middels(s, t)
                }
            } else {
                Text("Åpne Torden én gang, så presenterer \(e.figur.navn) været her.")
                    .font(.system(size: 14, weight: .semibold))
                    .padding(16)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .foregroundStyle(Color.white)
        .containerBackground(for: .widget) { GlimtVertStudio(time: t) }
        .widgetURL(s.map { URL(string: "torden://sted/\($0.id)") } ?? nil)
    }

    private func figur(_ str: CGFloat, _ t: TordenWidgetSted.Time) -> some View {
        Glimt35Fig(id: e.figur.rawValue, size: str, mood: GlimtVertManus.humor(t, e.date), still: true, noJul: true)
            .shadow(color: Color.black.opacity(0.35), radius: 6, y: 4)
    }

    /// Lysstripa nederst med «TORDEN · VÆRET», stedet og det verten sier.
    private func tekstlinje(_ s: TordenWidgetSted, kort: Bool, linjer: Int) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Text("TORDEN · VÆRET").font(.system(size: 9, weight: .heavy)).tracking(0.8)
                    .padding(.horizontal, 5).padding(.vertical, 2)
                    .background(Color(red: 0.93, green: 0.36, blue: 0.27), in: RoundedRectangle(cornerRadius: 3))
                Text(s.navn.uppercased()).font(.system(size: 10, weight: .heavy)).tracking(0.6).lineLimit(1)
                    .opacity(0.85)
            }
            Text(GlimtVertManus.replikk(s, e.date, e.figur, kort: kort))
                .font(.system(size: kort ? 12 : 13, weight: .semibold))
                .lineLimit(linjer)
                .minimumScaleFactor(0.85)
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.45))
    }

    /// Værskjermen bak verten: symbolet og temperaturen nå.
    private func skjerm(_ t: TordenWidgetSted.Time, stor: Bool) -> some View {
        HStack(spacing: 6) {
            Image(systemName: TordenKode.symbol(t.kode, dag: t.dag)).symbolRenderingMode(.multicolor)
                .font(.system(size: stor ? 34 : 26))
            Text(TordenWidgetFormat.grad(t.temp)).font(.system(size: stor ? 44 : 34, weight: .light))
        }
    }

    private func timeRad(_ s: TordenWidgetSted, antall: Int) -> some View {
        HStack(spacing: 0) {
            ForEach(s.timerEtter(e.date, antall: antall), id: \.tid) { h in
                VStack(spacing: 3) {
                    Text(TordenWidgetFormat.time.string(from: h.tid)).font(.system(size: 11, weight: .semibold)).opacity(0.75)
                    Image(systemName: TordenKode.symbol(h.kode, dag: h.dag)).symbolRenderingMode(.multicolor).font(.system(size: 15))
                        .frame(height: 18)
                    Text(TordenWidgetFormat.grad(h.temp)).font(.system(size: 13, weight: .semibold))
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    private func liten(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .top) {
                skjerm(t, stor: false).scaleEffect(0.85, anchor: .topLeading)
                Spacer(minLength: 0)
            }
            .padding(.top, 10).padding(.leading, 12)
            Spacer(minLength: 0)
            tekstlinje(s, kort: true, linjer: 2)
        }
        .overlay(alignment: .trailing) {
            figur(58, t).offset(x: -6, y: -6)
        }
    }

    private func middels(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 10) {
                figur(78, t).padding(.leading, 12)
                VStack(alignment: .leading, spacing: 6) {
                    skjerm(t, stor: false)
                    timeRad(s, antall: 4)
                }
                .padding(10)
                .background(GlimtVertSkjermFlate())
                .padding(.trailing, 12)
            }
            .frame(maxHeight: .infinity)
            tekstlinje(s, kort: false, linjer: 2)
        }
    }

    private func stor(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    skjerm(t, stor: true)
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(TordenKode.tekst(t.kode)).font(.system(size: 15, weight: .semibold))
                        if let d = s.dager.first {
                            Text("H:\(TordenWidgetFormat.grad(d.hoy))  L:\(TordenWidgetFormat.grad(d.lav))")
                                .font(.system(size: 13, weight: .semibold)).opacity(0.8)
                        }
                    }
                }
                timeRad(s, antall: 6)
                Rectangle().fill(Color.white.opacity(0.15)).frame(height: 1)
                ForEach(s.dager.dropFirst().prefix(3), id: \.dato) { d in
                    HStack {
                        Text(TordenWidgetFormat.ukedag(d.dato)).font(.system(size: 14, weight: .semibold)).frame(width: 46, alignment: .leading)
                        Image(systemName: TordenKode.symbol(d.kode, dag: true)).symbolRenderingMode(.multicolor).font(.system(size: 15))
                        Spacer()
                        Text("\(TordenWidgetFormat.grad(d.lav)) / \(TordenWidgetFormat.grad(d.hoy))").font(.system(size: 14, weight: .semibold))
                    }
                }
            }
            .padding(12)
            .background(GlimtVertSkjermFlate())
            .padding(.horizontal, 12).padding(.top, 12)
            Spacer(minLength: 0)
            HStack(alignment: .bottom, spacing: 0) {
                figur(96, t).padding(.leading, 14).padding(.bottom, 4)
                Spacer()
            }
            tekstlinje(s, kort: false, linjer: 3)
        }
    }
}

/// Værskjermen i studioet: en blank, mørkeblå flate med en tynn kant.
struct GlimtVertSkjermFlate: View {
    var body: some View {
        RoundedRectangle(cornerRadius: 14, style: .continuous)
            .fill(LinearGradient(colors: [Color(red: 0.16, green: 0.34, blue: 0.62).opacity(0.85), Color(red: 0.07, green: 0.16, blue: 0.34).opacity(0.85)],
                                 startPoint: .topLeading, endPoint: .bottomTrailing))
            .overlay { RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.white.opacity(0.18), lineWidth: 1) }
    }
}

/// Studioet: himmelen for været, mørkere gulv og et svakt lys bak verten.
struct GlimtVertStudio: View {
    let time: TordenWidgetSted.Time?

    var body: some View {
        ZStack {
            TordenWidgetBakgrunn(time: time)
            // Gulvet i studioet.
            LinearGradient(stops: [Gradient.Stop(color: .clear, location: 0.6), Gradient.Stop(color: Color.black.opacity(0.35), location: 1)],
                           startPoint: .top, endPoint: .bottom)
            // Lyskaster bak verten.
            RadialGradient(colors: [Color.white.opacity(0.14), .clear], center: UnitPoint(x: 0.2, y: 0.7), startRadius: 0, endRadius: 140)
        }
    }
}
