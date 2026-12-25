import AppIntents
import SwiftData
import SwiftUI
import WidgetKit

nonisolated struct Widgetoppgave: Identifiable, Sendable {
    let id: UUID
    let tittel: String
    let minutt: Int?
    let forfalt: Bool
}

nonisolated struct Innslag: TimelineEntry {
    let date: Date
    let oppgaver: [Widgetoppgave]
    let ferdige: Int
    var igjen: Int { oppgaver.count }
}

/// Krysser av i widgeten. Appen fullfører oppgaven i databasen neste gang den åpnes.
struct FullfoerIntent: AppIntent {
    static let title: LocalizedStringResource = "Fullfør oppgave"
    static let isDiscoverable = false
    @Parameter(title: "Oppgave") var id: String

    init() {}
    init(id: UUID) { self.id = id.uuidString }

    func perform() async throws -> some IntentResult {
        let felles = UserDefaults.felles
        var ider = felles.stringArray(forKey: Fellesomraade.widgetFullfoert) ?? []
        if !ider.contains(id) { ider.append(id) }
        felles.set(ider, forKey: Fellesomraade.widgetFullfoert)
        return .result()
    }
}

struct Leverandor: TimelineProvider {
    nonisolated func placeholder(in context: Context) -> Innslag { Innslag(date: .now, oppgaver: [], ferdige: 0) }

    nonisolated func getSnapshot(in context: Context, completion: @escaping @Sendable (Innslag) -> Void) {
        Task { @MainActor in completion(Self.hent(.now)) }
    }

    nonisolated func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<Innslag>) -> Void) {
        Task { @MainActor in
            let naa = Date.now, midnatt = Dag(naa).pluss(1).tidspunkt(minutt: 0) ?? naa.addingTimeInterval(3600)
            completion(Timeline(entries: [Self.hent(naa), Self.hent(midnatt)], policy: .after(midnatt.addingTimeInterval(60))))
        }
    }

    @MainActor static func hent(_ dato: Date) -> Innslag {
        let idag = Dag(dato)
        let krysset = Set(UserDefaults.felles.stringArray(forKey: Fellesomraade.widgetFullfoert) ?? [])
        guard let lager = try? Lager.lag(),
              let alle = try? lager.mainContext.fetch(FetchDescriptor<Oppgave>(predicate: #Predicate { $0.slettet == nil }))
        else { return Innslag(date: dato, oppgaver: [], ferdige: 0) }
        let aapne = alle.filter { FastVisning.idag.passer($0, idag: idag) }.sortert(.frist)
        let igjen = aapne.filter { !krysset.contains($0.id.uuidString) }
        let ferdige = alle.count { $0.erFullfoert && ($0.dag == idag || $0.fullfoert.map { Dag($0) } == idag) } + aapne.count - igjen.count
        return Innslag(
            date: dato,
            oppgaver: igjen.map { Widgetoppgave(id: $0.id, tittel: $0.tittel, minutt: $0.minutt, forfalt: $0.erForfalt(idag: idag)) },
            ferdige: ferdige
        )
    }
}

struct Widgetvisning: View {
    let innslag: Innslag
    @Environment(\.widgetFamily) private var familie

    private var andel: Double {
        let alle = innslag.ferdige + innslag.igjen
        return alle == 0 ? 0 : Double(innslag.ferdige) / Double(alle)
    }

    var body: some View {
        switch familie {
        case .accessoryCircular:
            Gauge(value: andel) { Text("I dag") } currentValueLabel: { Text("\(innslag.igjen)") }.gaugeStyle(.accessoryCircularCapacity)
                .accessibilityLabel("\(innslag.igjen) oppgaver igjen i dag")
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(innslag.igjen == 0 ? "Snart" : "\(innslag.igjen) igjen i dag").font(.headline).widgetAccentable()
                Text(innslag.oppgaver.first?.tittel ?? "Ingenting mer i dag").lineLimit(1)
                if let m = innslag.oppgaver.first?.minutt { Text("Kl. \(Norsk.klokke(m))").foregroundStyle(.secondary) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        case .systemMedium: middels
        default: liten
        }
    }

    private var liten: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                Text("\(innslag.igjen)").font(.snart(46, .fet, .largeTitle)).tracking(-2).contentTransition(.numericText())
                Spacer()
                ZStack {
                    Circle().stroke(.white.opacity(0.2), lineWidth: 5)
                    Circle().trim(from: 0, to: andel).stroke(.white, style: StrokeStyle(lineWidth: 5, lineCap: .round)).rotationEffect(.degrees(-90))
                }
                .frame(width: 32, height: 32).padding(.top, 6)
            }
            Text("igjen i dag").font(.snart(14, .halvfet, .footnote))
            Spacer(minLength: 4)
            Text(innslag.oppgaver.first?.tittel ?? "Alt er gjort").font(.snart(14, .fet, .footnote)).lineLimit(2)
            if let m = innslag.oppgaver.first?.minutt { Text("Kl. \(Norsk.klokke(m))").font(.snart(13, .vanlig, .caption)) }
        }
        .foregroundStyle(.white)
        .widgetURL(URL(string: "snart://idag"))
    }

    private var middels: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("I dag").font(.snart(16, .fet, .headline))
                Spacer()
                Text("\(innslag.igjen) igjen").font(.snart(14, .halvfet, .footnote)).foregroundStyle(Farge.dempet)
            }
            if innslag.oppgaver.isEmpty {
                Spacer()
                Text("Ingenting mer i dag").font(.snart(16, .halvfet)).frame(maxWidth: .infinity)
                Spacer()
            }
            ForEach(innslag.oppgaver.prefix(3)) { o in
                HStack(spacing: 8) {
                    Button(intent: FullfoerIntent(id: o.id)) {
                        Circle().strokeBorder(Farge.dempet, lineWidth: 2).frame(width: 22, height: 22).frame(width: 30, height: 32).contentShape(.rect)
                    }
                    .buttonStyle(.plain).accessibilityLabel("Fullfør \(o.tittel)")
                    if let u = URL(string: "snart://oppgave/\(o.id.uuidString)") {
                        Link(destination: u) {
                            HStack {
                                Text(o.tittel).font(.snart(15, .halvfet)).lineLimit(1)
                                Spacer()
                                if let m = o.minutt { Text(Norsk.klokke(m)).font(.snart(14)).monospacedDigit().foregroundStyle(o.forfalt ? Farge.fare : Farge.dempet) }
                            }
                        }
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .foregroundStyle(Farge.tekst)
    }
}

struct SnartWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "idag", provider: Leverandor()) { i in Widgetramme(innslag: i) }
            .configurationDisplayName("I dag")
            .description("Dagens oppgaver og hvor mye som er igjen.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

private struct Widgetramme: View {
    let innslag: Innslag
    @Environment(\.widgetFamily) private var familie

    var body: some View {
        Widgetvisning(innslag: innslag)
            .containerBackground(for: .widget) { familie == .systemSmall ? Farge.hode : Farge.kort }
    }
}

@main
struct SnartWidgeter: WidgetBundle {
    var body: some Widget { SnartWidget() }
}
