import SwiftUI
import WidgetKit

/* ---------------- Skjold Huske: widgets (iPhone og iPad) ---------------- */
// «Nå»: forfalt og i dag, fra oversikten appen sist hentet (lagret i App Group-en group.no.kristo.finanshub, uten token).
// Appen ber WidgetKit tegne på nytt hver gang oversikten er hentet. Trykk åpner appen (huske://oppgave/<id>).

struct HuskeWidgetOppgave: Hashable, Identifiable {
    let id: Int
    let tittel: String
    let tid: String?
    let over: Bool
}

struct HuskeWidgetInnslag: TimelineEntry {
    let date: Date
    let antall: Int
    let forfalt: Int
    let oppgaver: [HuskeWidgetOppgave]
    let innlogget: Bool
}

struct HuskeWidgetLeverandor: TimelineProvider {
    func placeholder(in context: Context) -> HuskeWidgetInnslag {
        HuskeWidgetInnslag(date: Date(), antall: 3, forfalt: 1,
                           oppgaver: [HuskeWidgetOppgave(id: 1, tittel: "Tannlege", tid: "10:00", over: false),
                                      HuskeWidgetOppgave(id: 2, tittel: "Ta ut søpla", tid: nil, over: true),
                                      HuskeWidgetOppgave(id: 3, tittel: "Ring mamma", tid: "20:00", over: false)], innlogget: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (HuskeWidgetInnslag) -> Void) {
        completion(les() ?? placeholder(in: context))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<HuskeWidgetInnslag>) -> Void) {
        let innslag = les() ?? HuskeWidgetInnslag(date: Date(), antall: 0, forfalt: 0, oppgaver: [], innlogget: false)
        completion(Timeline(entries: [innslag], policy: .after(Date().addingTimeInterval(30 * 60))))
    }

    private func les() -> HuskeWidgetInnslag? {
        let d = UserDefaults(suiteName: "group.no.kristo.finanshub") ?? UserDefaults.standard
        guard let data = d.data(forKey: "huske.oversikt"), let o = try? JSONDecoder().decode(HuskeOversikt.self, from: data) else { return nil }
        let seksjoner = o.views["na"] ?? []
        var liste: [HuskeWidgetOppgave] = []
        var forfalt = 0
        for s in seksjoner {
            for id in s.ids {
                guard let t = o.items.first(where: { $0.id == id }) else { continue }
                if s.tone == "over" { forfalt += 1 }
                liste.append(HuskeWidgetOppgave(id: t.id, tittel: t.title, tid: t.time, over: s.tone == "over"))
            }
        }
        return HuskeWidgetInnslag(date: Date(), antall: liste.count, forfalt: forfalt, oppgaver: liste, innlogget: true)
    }
}

struct HuskeNaWidgetVisning: View {
    let innslag: HuskeWidgetInnslag
    @Environment(\.widgetFamily) private var familie

    var body: some View {
        switch familie {
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("Nå · \(innslag.antall)").font(.headline)
                ForEach(Array(innslag.oppgaver.prefix(2))) { t in
                    Text(t.tittel).font(.caption).lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Nå").font(.custom("Sora-SemiBold", size: 15, relativeTo: .headline))
                    Spacer()
                    Text("\(innslag.antall)").font(.custom("Sora-SemiBold", size: 22, relativeTo: .title2)).foregroundStyle(DS.SkjoldKonto.markAccent)
                }
                if !innslag.innlogget {
                    Text("Åpne Huske og logg inn").font(.caption).foregroundStyle(.secondary)
                } else if innslag.oppgaver.isEmpty {
                    Text("Ingenting nå").font(.caption).foregroundStyle(.secondary)
                } else {
                    ForEach(Array(innslag.oppgaver.prefix(familie == .systemSmall ? 3 : 4))) { t in
                        Link(destination: URL(string: "huske://oppgave/\(t.id)") ?? URL(fileURLWithPath: "/")) {
                            HStack(spacing: 6) {
                                Circle().stroke(t.over ? DS.category(.red) : DS.SkjoldKonto.markAccent, lineWidth: 1.4).frame(width: 11, height: 11)
                                Text(t.tittel).font(.caption.weight(.semibold)).lineLimit(1)
                                Spacer(minLength: 0)
                                if let tid = t.tid, familie != .systemSmall {
                                    Text(tid).font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

struct HuskeNaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "HuskeNa", provider: HuskeWidgetLeverandor()) { innslag in
            HuskeNaWidgetVisning(innslag: innslag)
                .containerBackground(for: .widget) { DS.color(.surface, stil: .glass) }
                .widgetURL(URL(string: "huske://liste"))
        }
        .configurationDisplayName("Huske · Nå")
        .description("Forfalt og i dag.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

@main
struct HuskeWidgetPakke: WidgetBundle {
    var body: some Widget {
        HuskeNaWidget()
    }
}
