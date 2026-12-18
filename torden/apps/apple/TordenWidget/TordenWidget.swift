import WidgetKit
import SwiftUI
import AppIntents

/* ---------------- Skjold Torden: widgetene ----------------
   Liten (stedet, temperaturen og været), middels (pluss de neste seks timene) og stor (pluss de neste fem dagene).
   Leser været appen har lagret i App Group-mappa (Delt/TordenWidgetData.swift), og viser det time for time fra
   varselet de neste tolv timene, uten nett. Hold inne på widgeten for å velge sted. Eget utseende (ingen grafikk fra
   andre værapper). Data fra MET Norway. */

@main
struct TordenWidgetPakke: WidgetBundle {
    var body: some Widget {
        TordenVaerWidget()
        TordenFarevarselWidget()
        GlimtVertWidget()
    }
}

struct TordenVaerWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: TordenDelt.widgetType, intent: VelgStedIntent.self, provider: TordenLeverandor()) { e in
            TordenWidgetVisning(e: e)
        }
        .configurationDisplayName("Været")
        .description("Været for et av stedene dine i Torden.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

/* ---------- Valg av sted ---------- */

struct TordenStedValg: AppEntity {
    let id: String
    let navn: String

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Sted"
    static let defaultQuery: TordenStedSok = TordenStedSok()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(navn)") }
}

struct TordenStedSok: EntityQuery {
    private func alle() -> [TordenStedValg] {
        (TordenDelt.les()?.steder ?? []).map { TordenStedValg(id: $0.id, navn: $0.gps ? "Min posisjon" : $0.navn) }
    }
    func entities(for identifiers: [String]) async throws -> [TordenStedValg] {
        alle().filter { identifiers.contains($0.id) }
    }
    func suggestedEntities() async throws -> [TordenStedValg] { alle() }
    func defaultResult() async -> TordenStedValg? { alle().first }
}

struct VelgStedIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Velg sted"
    static let description: IntentDescription = IntentDescription("Stedet widgeten viser været for.")

    @Parameter(title: "Sted")
    var sted: TordenStedValg?
}

/* ---------- Tidslinja ---------- */

struct TordenInnslag: TimelineEntry {
    let date: Date
    let sted: TordenWidgetSted?
}

struct TordenLeverandor: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> TordenInnslag {
        TordenInnslag(date: Date(), sted: TordenEksempel.sted)
    }

    func snapshot(for configuration: VelgStedIntent, in context: Context) async -> TordenInnslag {
        TordenInnslag(date: Date(), sted: velg(configuration) ?? (context.isPreview ? TordenEksempel.sted : nil))
    }

    func timeline(for configuration: VelgStedIntent, in context: Context) async -> Timeline<TordenInnslag> {
        let sted: TordenWidgetSted? = velg(configuration)
        let naa: Date = Date()
        var innslag: [TordenInnslag] = [TordenInnslag(date: naa, sted: sted)]
        // Ett innslag ved hver hele time de neste tolv timene, fra varselet som allerede er lagret.
        if let sted {
            for t in sted.timer where t.tid > naa && t.tid < naa.addingTimeInterval(12 * 3600) {
                innslag.append(TordenInnslag(date: t.tid, sted: sted))
            }
        }
        let neste: Date = innslag.last.map { $0.date.addingTimeInterval(3600) } ?? naa.addingTimeInterval(3600)
        return Timeline(entries: innslag, policy: .after(neste))
    }

    private func velg(_ c: VelgStedIntent) -> TordenWidgetSted? {
        let steder: [TordenWidgetSted] = TordenDelt.les()?.steder ?? []
        if let id = c.sted?.id, let s = steder.first(where: { $0.id == id }) { return s }
        return steder.first
    }
}

/* ---------- Visningene ---------- */

struct TordenWidgetVisning: View {
    let e: TordenInnslag
    @Environment(\.widgetFamily) private var familie

    var body: some View {
        Group {
            if let s = e.sted, let naa = s.time(e.date) {
                switch familie {
                case .systemSmall: liten(s, naa)
                case .systemLarge: stor(s, naa)
                default: middels(s, naa)
                }
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    Image(systemName: "cloud.sun.fill").symbolRenderingMode(.multicolor).font(.system(size: 26))
                    Text("Åpne Torden én gang, så kommer været her.")
                        .font(.system(size: 14, weight: .semibold))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
        .foregroundStyle(Color.white)
        .containerBackground(for: .widget) { TordenWidgetBakgrunn(time: e.sted?.time(e.date)) }
        .widgetURL(e.sted.map { URL(string: "torden://sted/\($0.id)") } ?? nil)
    }

    private func dag(_ s: TordenWidgetSted, _ d: Date) -> TordenWidgetSted.Dag? {
        let f: DateFormatter = TordenWidgetFormat.dato
        return s.dager.first(where: { $0.dato == f.string(from: d) })
    }

    private func navn(_ s: TordenWidgetSted) -> some View {
        HStack(spacing: 4) {
            Text(s.navn).font(.system(size: 15, weight: .semibold)).lineLimit(1)
            if s.gps {
                // Samme farge som stedsnavnet.
                Image(systemName: "location.fill").font(.system(size: 10, weight: .bold))
            }
        }
    }

    private func hl(_ s: TordenWidgetSted, _ d: Date) -> String {
        guard let x = dag(s, d) else { return "" }
        return "H:\(TordenWidgetFormat.grad(x.hoy))  L:\(TordenWidgetFormat.grad(x.lav))"
    }

    private func liten(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            navn(s)
            Text(TordenWidgetFormat.grad(t.temp)).font(.system(size: 44, weight: .light)).minimumScaleFactor(0.7)
            Spacer(minLength: 0)
            Image(systemName: TordenKode.symbol(t.kode, dag: t.dag)).symbolRenderingMode(.multicolor).font(.system(size: 17))
            Text(TordenKode.tekst(t.kode)).font(.system(size: 14, weight: .semibold)).lineLimit(1)
            Text(hl(s, e.date)).font(.system(size: 13, weight: .semibold)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func topp(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 0) {
                navn(s)
                Text(TordenWidgetFormat.grad(t.temp)).font(.system(size: 40, weight: .light))
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Image(systemName: TordenKode.symbol(t.kode, dag: t.dag)).symbolRenderingMode(.multicolor).font(.system(size: 18))
                Text(TordenKode.tekst(t.kode)).font(.system(size: 14, weight: .semibold))
                Text(hl(s, e.date)).font(.system(size: 14, weight: .semibold))
            }
        }
    }

    private func timer(_ s: TordenWidgetSted) -> some View {
        HStack(spacing: 0) {
            ForEach(s.timerEtter(e.date, antall: 6), id: \.tid) { t in
                VStack(spacing: 6) {
                    Text(TordenWidgetFormat.time.string(from: t.tid)).font(.system(size: 13, weight: .semibold)).opacity(0.7)
                    Image(systemName: TordenKode.symbol(t.kode, dag: t.dag)).symbolRenderingMode(.multicolor)
                        .font(.system(size: 17)).frame(height: 20)
                    Text(TordenWidgetFormat.grad(t.temp)).font(.system(size: 15, weight: .semibold))
                }
                .frame(maxWidth: .infinity)
            }
        }
    }

    private var strek: some View {
        Rectangle().fill(Color.white.opacity(0.18)).frame(height: 1)
    }

    private func middels(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        VStack(spacing: 8) {
            topp(s, t)
            strek
            timer(s)
        }
    }

    private func stor(_ s: TordenWidgetSted, _ t: TordenWidgetSted.Time) -> some View {
        let dager: [TordenWidgetSted.Dag] = Array(s.dager.filter { $0.dato >= TordenWidgetFormat.dato.string(from: e.date) }.dropFirst().prefix(6))
        let lavest: Double = dager.map(\.lav).min() ?? 0
        let hoyest: Double = dager.map(\.hoy).max() ?? 1
        return VStack(spacing: 10) {
            topp(s, t)
            strek
            timer(s)
            strek
            VStack(spacing: 7) {
                ForEach(dager, id: \.dato) { d in
                    HStack(spacing: 8) {
                        Text(TordenWidgetFormat.ukedag(d.dato)).font(.system(size: 15, weight: .semibold))
                            .frame(width: 44, alignment: .leading)
                        Image(systemName: TordenKode.symbol(d.kode, dag: true)).symbolRenderingMode(.multicolor)
                            .font(.system(size: 15)).frame(width: 26)
                        Text(TordenWidgetFormat.grad(d.lav)).font(.system(size: 15, weight: .semibold)).opacity(0.55)
                            .frame(width: 36, alignment: .trailing)
                        TordenWidgetSpenn(lav: d.lav, hoy: d.hoy, min: lavest, maks: hoyest)
                        Text(TordenWidgetFormat.grad(d.hoy)).font(.system(size: 15, weight: .semibold))
                            .frame(width: 36, alignment: .trailing)
                    }
                }
            }
            Spacer(minLength: 0)
        }
    }
}

/// Stolpen for temperaturspennet en dag.
struct TordenWidgetSpenn: View {
    let lav: Double
    let hoy: Double
    let min: Double
    let maks: Double

    var body: some View {
        GeometryReader { g in
            let spenn: Double = Swift.max(1, maks - min)
            let w: CGFloat = g.size.width
            let x0: CGFloat = w * CGFloat((lav - min) / spenn)
            let x1: CGFloat = w * CGFloat((hoy - min) / spenn)
            // Samme eller nesten samme temperatur hele dagen: en kort stolpe rundt temperaturen, ikke en prikk.
            let minste: CGFloat = Swift.min(18, w)
            let bredde: CGFloat = Swift.max(minste, x1 - x0)
            let start: CGFloat = Swift.min(Swift.max(0, (x0 + x1) / 2 - bredde / 2), w - bredde)
            ZStack(alignment: .leading) {
                Capsule().fill(Color.black.opacity(0.25))
                Capsule()
                    .fill(LinearGradient(colors: [Color(red: 0.5, green: 0.84, blue: 0.96), Color(red: 0.94, green: 0.77, blue: 0.42)],
                                         startPoint: .leading, endPoint: .trailing))
                    .frame(width: bredde)
                    .offset(x: start)
            }
        }
        .frame(height: 5)
    }
}

/// Bakgrunnen: mørk himmel som følger været og tiden på døgnet.
struct TordenWidgetBakgrunn: View {
    let time: TordenWidgetSted.Time?

    var body: some View {
        let dag: Bool = time?.dag ?? true
        let kode: Int = time?.kode ?? 2
        let farger: [Color]
        if !dag {
            farger = [Color(red: 0.06, green: 0.08, blue: 0.16), Color(red: 0.03, green: 0.04, blue: 0.08)]
        } else if kode >= 51 || kode == 3 || kode == 45 || kode == 48 {
            farger = [Color(red: 0.27, green: 0.31, blue: 0.38), Color(red: 0.15, green: 0.18, blue: 0.24)]
        } else {
            farger = [Color(red: 0.2, green: 0.42, blue: 0.68), Color(red: 0.1, green: 0.24, blue: 0.45)]
        }
        return LinearGradient(colors: farger, startPoint: .top, endPoint: .bottom)
    }
}

enum TordenWidgetFormat {
    static let dato: DateFormatter = {
        let f: DateFormatter = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static let time: DateFormatter = {
        let f: DateFormatter = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "HH"
        return f
    }()

    private static let ukedagF: DateFormatter = {
        let f: DateFormatter = DateFormatter()
        f.locale = Locale(identifier: "nb_NO")
        f.dateFormat = "EEE"
        return f
    }()

    static func ukedag(_ dato: String) -> String {
        guard let d = tolk(dato) else { return dato }
        let t: String = ukedagF.string(from: d).replacingOccurrences(of: ".", with: "")
        return t.prefix(1).uppercased() + t.dropFirst()
    }

    private static func tolk(_ s: String) -> Date? { dato.date(from: s) }

    static func grad(_ v: Double) -> String {
        let r: Int = Int(v.rounded())
        return (r == 0 ? "0" : "\(r)") + "°"
    }
}

/// Eksempel for widget-galleriet før appen har lagret noe.
enum TordenEksempel {
    static var sted: TordenWidgetSted {
        let naa: Date = Calendar.current.date(bySetting: .minute, value: 0, of: Date()) ?? Date()
        var timer: [TordenWidgetSted.Time] = []
        for i in 0..<12 {
            let x: Double = Double(i)
            let tort: Bool = i < 4
            let tid: Date = naa.addingTimeInterval(x * 3600)
            let temp: Double = 4 - x * 0.4
            timer.append(TordenWidgetSted.Time(tid: tid, temp: temp, kode: tort ? 2 : 61, dag: true,
                                               mm: tort ? 0 : 0.6, sjanse: tort ? 10 : 70))
        }
        let koder: [Int] = [2, 3, 61, 71, 0, 2, 3]
        var dager: [TordenWidgetSted.Dag] = []
        for i in 0..<7 {
            let d: Date = naa.addingTimeInterval(Double(i) * 86400)
            let hoy: Double = 5 - Double(i % 3)
            let lav: Double = -2 + Double(i % 2)
            dager.append(TordenWidgetSted.Dag(dato: TordenWidgetFormat.dato.string(from: d), kode: koder[i], hoy: hoy, lav: lav, sjanse: 30))
        }
        return TordenWidgetSted(id: "eksempel", navn: "Oslo", gps: true, oppdatert: naa, timer: timer, dager: dager, varsler: nil)
    }
}

/* ---------- Farevarsler ----------
   Farevarslene fra MET for stedet: liten (det farligste varselet), middels (opptil tre) og på låseskjermen (iPhone).
   «Ingen farevarsler» når stedet ikke har noen. Varslene som er over, forsvinner av seg selv (nytt innslag når et
   varsel slutter). */

struct TordenFarevarselWidget: Widget {
    private var familier: [WidgetFamily] {
        #if targetEnvironment(macCatalyst)
        return [.systemSmall, .systemMedium]
        #else
        return [.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline]
        #endif
    }

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: TordenDelt.farevarselType, intent: VelgStedIntent.self, provider: TordenVarselLeverandor()) { e in
            TordenFarevarselVisning(e: e)
        }
        .configurationDisplayName("Farevarsler")
        .description("Farevarslene fra MET for et av stedene dine.")
        .supportedFamilies(familier)
    }
}

struct TordenVarselLeverandor: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> TordenInnslag {
        TordenInnslag(date: Date(), sted: TordenEksempel.medVarsel)
    }

    func snapshot(for configuration: VelgStedIntent, in context: Context) async -> TordenInnslag {
        let s: TordenWidgetSted? = velg(configuration)
        return TordenInnslag(date: Date(), sted: context.isPreview && (s?.varsler ?? []).isEmpty ? TordenEksempel.medVarsel : s)
    }

    func timeline(for configuration: VelgStedIntent, in context: Context) async -> Timeline<TordenInnslag> {
        let sted: TordenWidgetSted? = velg(configuration)
        let naa: Date = Date()
        var tider: [Date] = [naa]
        if let utlop = sted?.fareSjekket?.addingTimeInterval(900), utlop > naa { tider.append(utlop) }
        // Nytt innslag når et varsel begynner eller slutter, de neste to døgnene.
        for v in sted?.varsler ?? [] {
            for t in [v.fra, v.til].compactMap({ $0 }) where t > naa && t < naa.addingTimeInterval(48 * 3600) { tider.append(t) }
        }
        let innslag: [TordenInnslag] = Set(tider).sorted().map { TordenInnslag(date: $0, sted: sted) }
        return Timeline(entries: innslag, policy: .after(naa.addingTimeInterval(3600)))
    }

    private func velg(_ c: VelgStedIntent) -> TordenWidgetSted? {
        let steder: [TordenWidgetSted] = TordenDelt.les()?.steder ?? []
        if let id = c.sted?.id, let s = steder.first(where: { $0.id == id }) { return s }
        return steder.first
    }
}

enum TordenFare {
    static func farge(_ nivaa: String) -> Color {
        switch nivaa.lowercased() {
        case "rødt": return Color(red: 0.92, green: 0.34, blue: 0.34)
        case "oransje": return Color(red: 0.95, green: 0.58, blue: 0.29)
        default: return Color(red: 0.95, green: 0.81, blue: 0.29)
        }
    }

    static func niva(_ nivaa: String) -> String {
        switch nivaa.lowercased() {
        case "rødt": return "Rødt"
        case "oransje": return "Oransje"
        default: return "Gult"
        }
    }

    /// «til i morgen 06» eller «fra 14».
    static func naar(_ v: TordenWidgetSted.Varsel, _ naa: Date) -> String {
        let kal: Calendar = Calendar.current
        func t(_ d: Date) -> String {
            let dag: String = kal.isDate(d, inSameDayAs: naa) ? "" : (kal.isDate(d, inSameDayAs: naa.addingTimeInterval(86400)) ? "i morgen " : TordenWidgetFormat.ukedag(TordenWidgetFormat.dato.string(from: d)).lowercased() + " ")
            return dag + TordenWidgetFormat.time.string(from: d)
        }
        if let f = v.fra, f > naa { return "Fra " + t(f) }
        if let s = v.til { return "Til " + t(s) }
        return ""
    }
}

struct TordenFarevarselVisning: View {
    let e: TordenInnslag
    @Environment(\.widgetFamily) private var familie

    var body: some View {
        let varsler: [TordenWidgetSted.Varsel] = e.sted?.aktiveVarsler(e.date) ?? []
        Group {
            switch familie {
            case .accessoryInline:
                if let v = varsler.first {
                    Label((bekreftet ? "" : "Sist kjent · ") + "\(TordenFare.niva(v.nivaa)): \(v.tittel)", systemImage: "exclamationmark.triangle.fill")
                } else {
                    Label(tomTekst, systemImage: bekreftet ? "checkmark.shield" : "questionmark.circle")
                }
            case .accessoryRectangular:
                laas(varsler)
            case .systemSmall:
                liten(varsler)
            default:
                middels(varsler)
            }
        }
        .foregroundStyle(familie == .accessoryInline || familie == .accessoryRectangular ? Color.primary : Color.white)
        .containerBackground(for: .widget) {
            // Mørk bunn under en svak farge (fargen alene ble lys bak hvit tekst).
            ZStack {
                Color(red: 0.06, green: 0.08, blue: 0.13)
                LinearGradient(colors: [(varsler.first.map { TordenFare.farge($0.nivaa) } ?? Color(red: 0.2, green: 0.42, blue: 0.68)).opacity(0.28),
                                        Color.clear],
                               startPoint: .top, endPoint: .bottom)
            }
        }
        .widgetURL(e.sted.map { URL(string: "torden://sted/\($0.id)") } ?? nil)
    }

    private var navn: some View {
        Text(e.sted?.navn ?? "Torden").font(.system(size: 15, weight: .semibold)).lineLimit(1)
    }

    private func merke(_ v: TordenWidgetSted.Varsel, _ str: CGFloat) -> some View {
        Image(systemName: "exclamationmark.triangle.fill")
            .font(.system(size: str * 0.5, weight: .bold))
            .foregroundStyle(Color.black.opacity(0.8))
            .frame(width: str, height: str)
            .background(TordenFare.farge(v.nivaa), in: RoundedRectangle(cornerRadius: str * 0.26, style: .continuous))
    }

    private var bekreftet: Bool {
        guard let t = e.sted?.fareSjekket else { return false }
        return (0..<900).contains(e.date.timeIntervalSince(t))
    }

    private var tomTekst: String {
        guard bekreftet, let t = e.sted?.fareSjekket else { return "Farevarsler ikke bekreftet" }
        return "Ingen farevarsler kl. " + t.formatted(date: .omitted, time: .shortened)
    }

    private var ingen: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: bekreftet ? "checkmark.shield.fill" : "questionmark.circle").font(.system(size: 24))
                .foregroundStyle(bekreftet ? Color(red: 0.43, green: 0.86, blue: 0.55) : Color.primary)
            Text(tomTekst).font(.system(size: 15, weight: .semibold))
        }
    }

    private func liten(_ varsler: [TordenWidgetSted.Varsel]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            navn
            Spacer(minLength: 0)
            if let v = varsler.first {
                if !bekreftet { Text("Sist kjent").font(.caption) }
                merke(v, 30)
                Text(v.tittel).font(.system(size: 14, weight: .semibold)).lineLimit(3).minimumScaleFactor(0.85)
                Text(TordenFare.naar(v, e.date)).font(.system(size: 12, weight: .medium)).opacity(0.7)
                if varsler.count > 1 {
                    Text("+\(varsler.count - 1) til").font(.system(size: 12, weight: .semibold)).opacity(0.7)
                }
            } else {
                ingen
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func middels(_ varsler: [TordenWidgetSted.Varsel]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                navn
                Spacer()
                Text(bekreftet || varsler.isEmpty ? "Farevarsler" : "Sist kjent").font(.system(size: 13, weight: .semibold)).opacity(0.7)
            }
            if varsler.isEmpty {
                Spacer(minLength: 0)
                ingen
                Spacer(minLength: 0)
            } else {
                ForEach(varsler.prefix(3), id: \.id) { v in
                    HStack(spacing: 10) {
                        merke(v, 26)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(v.tittel).font(.system(size: 14, weight: .semibold)).lineLimit(1)
                            Text(TordenFare.naar(v, e.date) + (v.omrade.isEmpty ? "" : " · " + v.omrade))
                                .font(.system(size: 12, weight: .medium)).opacity(0.7).lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }

    private func laas(_ varsler: [TordenWidgetSted.Varsel]) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            if let v = varsler.first {
                Label((bekreftet ? "" : "Sist kjent · ") + TordenFare.niva(v.nivaa) + " farevarsel", systemImage: "exclamationmark.triangle.fill")
                    .font(.system(size: 13, weight: .semibold))
                Text(v.tittel).font(.system(size: 14, weight: .semibold)).lineLimit(2)
                Text(TordenFare.naar(v, e.date)).font(.system(size: 12)).opacity(0.8)
            } else {
                Label(tomTekst, systemImage: bekreftet ? "checkmark.shield" : "questionmark.circle")
                    .font(.system(size: 14, weight: .semibold))
                Text(e.sted?.navn ?? "").font(.system(size: 13)).opacity(0.8)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension TordenEksempel {
    static var medVarsel: TordenWidgetSted {
        var s: TordenWidgetSted = sted
        let naa: Date = Date()
        s.varsler = [
            TordenWidgetSted.Varsel(id: "eksempel-1", tittel: "Is og glatte veier", nivaa: "gult", omrade: "Østlandet",
                                    fra: naa.addingTimeInterval(-3600), til: naa.addingTimeInterval(20 * 3600)),
            TordenWidgetSted.Varsel(id: "eksempel-2", tittel: "Kraftige vindkast", nivaa: "oransje", omrade: "Kysten",
                                    fra: naa.addingTimeInterval(4 * 3600), til: naa.addingTimeInterval(30 * 3600)),
        ]
        return s
    }
}
