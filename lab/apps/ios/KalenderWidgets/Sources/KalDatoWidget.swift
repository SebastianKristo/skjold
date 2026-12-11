import SwiftUI
import WidgetKit

/* ---------------- Dato-widgeten (Kalender) ---------------- */
// Ønsket var at Kalender-ikonet på Hjem-skjermen skulle vise dagens dato, som Apples Kalender. Det kan ikke andre apper på iOS,
// så Dato-widgeten ser ut som ikonet i stedet (Kalender/Resources/KalAssets.xcassets/AppIcon): rødt felt øverst med ukedagen,
// dagens tall stort i Newsreader under, og måneden liten nederst. Farger fra tokens (Papir): feltet er accent med onAccent
// i lys modus også i mørk modus (som ikonet), flaten er surfaceRaised og tallet textPrimary.
// Låseskjerm (bare iOS): rund (kort ukedag og tallet), rektangulær («Lørdag 29. november» og neste hendelse fra App Group-
// bufferen når Kalender er logget inn) og over klokka («Lør 29. nov»). Trykk åpner Kalender på dagen (kalender://dag/…).
// Datoen regnes i Oslo-tid (KalDato, SharedKal/Core/KalDatoCore.swift). Tidslinjen har en oppføring nå og ved hver av de neste
// midnattene (policy .atEnd), så datoen skifter ved midnatt uten nett og uten at appen åpnes.

struct KalDatoEntry: TimelineEntry {
    let date: Date
    let snap: KalSnapshot
    let linked: Bool
}

struct KalDatoProvider: TimelineProvider {
    /// Så mange midnatter frem tidslinjen rekker før WidgetKit ber om en ny (.atEnd).
    static let days: Int = 7

    func placeholder(in context: Context) -> KalDatoEntry {
        KalDatoEntry(date: Date(), snap: KalWData.sample(Date()), linked: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (KalDatoEntry) -> Void) {
        if context.isPreview {
            completion(KalDatoEntry(date: Date(), snap: KalWData.sample(Date()), linked: true))
            return
        }
        completion(KalDatoProvider.entry(Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<KalDatoEntry>) -> Void) {
        completion(KalDatoProvider.timeline(now: Date()))
    }

    /// Bare bufferen i App Group (ingen nettkall): datoen trenger ikke nett, og Kalender-widgeten og appen holder bufferen fersk.
    static func entry(_ d: Date) -> KalDatoEntry {
        let linked: Bool = KalGroup.token != nil
        let snap: KalSnapshot = linked ? (KalNet.loadSnapshot() ?? KalSnapshot()) : KalSnapshot()
        return KalDatoEntry(date: d, snap: snap, linked: linked)
    }

    static func timeline(now: Date) -> Timeline<KalDatoEntry> {
        let first: KalDatoEntry = entry(now)
        var dates: [Date] = KalDato.midnights(after: now, count: days)
        // Neste hendelse i den rektangulære låseskjermwidgeten skifter også når en hendelse starter eller slutter.
        if first.linked {
            let end: Date = dates.first ?? now
            for d in KalWData.refreshDates(first.snap, now: now) where d > now && d < end {
                dates.append(d)
            }
        }
        var entries: [KalDatoEntry] = [first]
        for d in Array(Set(dates)).sorted() {
            entries.append(KalDatoEntry(date: d, snap: first.snap, linked: first.linked))
        }
        return Timeline(entries: entries, policy: .atEnd)
    }
}

struct KalDatoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "no.kristo.kalender.dato", provider: KalDatoProvider()) { (e: KalDatoEntry) in
            KalDatoWidgetView(entry: e)
        }
        .configurationDisplayName("Dato")
        .description("Dagens dato, som ikonet til Kalender.")
        .supportedFamilies(KalDatoWidget.families)
        .contentMarginsDisabled()
    }

    /// Låseskjermen finnes bare på iOS; Mac får den lille.
    static var families: [WidgetFamily] {
        #if os(iOS)
        return [.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline]
        #else
        return [.systemSmall]
        #endif
    }
}

struct KalDatoWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: KalDatoEntry

    var body: some View {
        content
            .widgetURL(KalWData.dayURL(KalDato.key(entry.date)))
    }

    @ViewBuilder private var content: some View {
        #if os(iOS)
        switch family {
        case .accessoryCircular:
            KalDatoCircular(date: entry.date)
        case .accessoryRectangular:
            KalDatoRectangular(entry: entry)
        case .accessoryInline:
            Text(KalDato.inline(entry.date))
                .containerBackground(for: .widget) { Color.clear }
        default:
            KalDatoIcon(date: entry.date)
        }
        #else
        KalDatoIcon(date: entry.date)
        #endif
    }
}

/// Den lille: som Kalender-ikonet.
struct KalDatoIcon: View {
    @Environment(\.widgetRenderingMode) private var mode
    let date: Date

    private var tinted: Bool { mode != .fullColor }

    var body: some View {
        GeometryReader { (g: GeometryProxy) in
            let h: CGFloat = g.size.height
            VStack(spacing: 0) {
                band(h)
                VStack(spacing: 0) {
                    Text(String(KalDato.dayOfMonth(date)))
                        .font(KalFont.serifW(h * 0.46))
                        .foregroundStyle(DS.color(.textPrimary, stil: .papir))
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                    Text(KalDato.month(date))
                        .font(KalFont.uiW(h * 0.08, .semibold))
                        .foregroundStyle(DS.color(.textSecondary, stil: .papir))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .padding(.bottom, h * 0.05)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(KalDato.long(date))
        .modifier(KalDatoBackground(tinted: tinted))
    }

    /// Det røde feltet med ukedagen. Lys modus også i mørk modus, så feltet er like rødt med hvit tekst som ikonet.
    @ViewBuilder private func band(_ h: CGFloat) -> some View {
        if tinted {
            bandLabel(h)
                .background(Color.primary.opacity(0.15))
                .widgetAccentable()
        } else {
            bandLabel(h)
                .foregroundStyle(DS.color(.onAccent, stil: .papir))
                .background(DS.color(.accent, stil: .papir))
                .environment(\.colorScheme, .light)
        }
    }

    private func bandLabel(_ h: CGFloat) -> some View {
        Text(KalDato.band(date))
            .font(KalFont.monoW(h * 0.12))
            .tracking(h * 0.008)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .padding(.horizontal, DS.Space.md)
            .frame(maxWidth: .infinity)
            .frame(height: h * 0.285)
    }
}

/// Flaten bak den lille: surfaceRaised (Papir), eller systemets når widgeten er tonet (tonet Hjem-skjerm, StandBy, Mac).
struct KalDatoBackground: ViewModifier {
    let tinted: Bool

    @ViewBuilder func body(content: Content) -> some View {
        if tinted {
            content.containerBackground(.fill.tertiary, for: .widget)
        } else {
            content.containerBackground(for: .widget) { DS.color(.surfaceRaised, stil: .papir) }
        }
    }
}

#if os(iOS)
/// Rund: «LØR» over «29».
struct KalDatoCircular: View {
    let date: Date

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text(KalDato.circular(date)).font(.system(size: 11, weight: .bold)).opacity(0.85)
                Text(String(KalDato.dayOfMonth(date))).font(.system(size: 24, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
        }
        .widgetAccentable()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(KalDato.long(date))
        .containerBackground(for: .widget) { Color.clear }
    }
}

/// Rektangulær: «Lørdag 29. november» og neste hendelse (når Kalender er logget inn og har noe), ellers bare datoen.
struct KalDatoRectangular: View {
    let entry: KalDatoEntry

    var body: some View {
        let n: KalEvent? = entry.linked ? KalWData.upcoming(entry.snap, now: entry.date).first : nil
        VStack(alignment: .leading, spacing: 1) {
            Text(KalDato.long(entry.date)).font(.system(size: 15, weight: .bold)).lineLimit(1)
                .minimumScaleFactor(0.8)
                .widgetAccentable()
            if let n {
                Text(KalWData.title70(entry.snap, n)).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                Text(KalWData.wl70(n, now: entry.date)).font(.system(size: 12)).opacity(0.8).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .containerBackground(for: .widget) { Color.clear }
    }
}
#endif
