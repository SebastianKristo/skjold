import SwiftUI
import WidgetKit

struct MediaEntry: TimelineEntry {
    var date: Date
    var snapshot: WidgetSnapshot?
}

struct MediaTimeline: TimelineProvider {
    func placeholder(in context: Context) -> MediaEntry {
        MediaEntry(date: .now, snapshot: nil)
    }
    func getSnapshot(in context: Context, completion: @escaping (MediaEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : MediaEntry(date: .now, snapshot: .read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<MediaEntry>) -> Void) {
        let data = WidgetSnapshot.read()
        let now = Date()
        let times = data?.rows(.calendar, at: now).compactMap { $0.time?.addingTimeInterval(1) } ?? []
        let dates = [now] + times + [now.addingTimeInterval(21600)]
        completion(Timeline(entries: Set(dates).sorted().map { MediaEntry(date: $0, snapshot: data) }, policy: .never))
    }
}

struct MediaCard: View {
    let entry: MediaEntry
    let kind: MediaKind
    let family: WidgetFamily
    @Environment(\.widgetRenderingMode) private var rendering
    private var compact: Bool { family == .systemSmall }
    private var large: Bool { family == .systemLarge || family == .systemExtraLarge }
    private var rows: [WidgetRow] { entry.snapshot?.rows(kind, at: entry.date) ?? [] }
    private var upcoming: [WidgetRow] { entry.snapshot?.rows(.calendar, at: entry.date) ?? [] }

    func heading(_ label: String) -> some View {
        HStack(spacing: 5) {
            ZStack {
                ForEach(0..<4, id: \.self) { i in
                    Image(systemName: "play.fill").foregroundStyle([Color.orange,.pink,.purple,.primary][i]).offset(x: CGFloat(i * 3 - 4))
                }
            }.frame(width: 21).widgetAccentable()
            Text(label).font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.73)
            Spacer(minLength: 0)
            if let data = entry.snapshot, data.offline || entry.date.timeIntervalSince(data.updated) >= 21600 {
                Image(systemName: "icloud.slash").accessibilityLabel("Lagret visning")
            }
        }
    }

    func poster(_ row: WidgetRow, height: CGFloat) -> some View {
        Group {
            if let data = row.artwork, let ui = UIImage(data: data) {
                if #available(iOS 18, *) {
                    Image(uiImage: ui).resizable().widgetAccentedRenderingMode(.accentedDesaturated).scaledToFill()
                } else {
                    Image(uiImage: ui).resizable().scaledToFill()
                }
            } else {
                ZStack { Color.secondary.opacity(0.18); Image(systemName: "film") }
            }
        }.frame(width: height * 0.78, height: height).clipShape(RoundedRectangle(cornerRadius: 11))
    }

    func details(_ row: WidgetRow) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(row.title).font(compact ? .subheadline.bold() : .headline).lineLimit(compact ? 2 : 1)
            Text([row.subtitle, row.minutes.map { "\($0) min igjen" } ?? ""].filter { !$0.isEmpty }.joined(separator: " · "))
                .font(.caption).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.75)
            if row.progress > 0 {
                GeometryReader { bounds in
                    Capsule().fill(.secondary.opacity(0.25)).overlay(alignment: .leading) {
                        Capsule().fill(rendering == .fullColor ? Color.orange : Color.primary)
                            .frame(width: bounds.size.width * min(1, row.progress)).widgetAccentable()
                    }
                }.frame(height: 5).accessibilityLabel("Sett \(Int(row.progress * 100)) prosent")
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    func feature(_ row: WidgetRow) -> some View {
        HStack(spacing: 13) {
            poster(row, height: 112)
            VStack(alignment: .leading, spacing: 8) {
                heading(kind.rawValue)
                details(row)
                Label(kind == .resume ? "Fortsett" : "Spill av", systemImage: "play.fill")
                    .font(.caption.bold()).padding(.horizontal, 14).padding(.vertical, 7)
                    .foregroundStyle(Color(uiColor: .systemBackground)).background(.primary, in: Capsule())
            }
        }
    }

    func list(_ label: String, _ items: [WidgetRow], count: Int) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            heading(label)
            if items.isEmpty { Text("Ingen titler nå").font(.subheadline).foregroundStyle(.secondary) }
            ForEach(items.prefix(count), id: \.key) { row in
                Link(destination: row.link!) {
                    HStack {
                        if let time = row.time {
                            VStack {
                                if row.dateOnly == true { Text(time, format: .dateTime.day().month()).bold() }
                                else { Text(time, style: .time).bold() }
                                Text(time, format: .dateTime.weekday())
                            }
                                .font(.caption).frame(width: 48).widgetAccentable()
                        } else { poster(row, height: 40) }
                        details(row)
                    }.frame(maxHeight: .infinity).foregroundStyle(.primary)
                }.buttonStyle(.plain)
            }
        }
    }

    var body: some View {
        Group {
            if let first = rows.first {
                if compact {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            poster(first, height: 54)
                            Spacer()
                            if let t = first.time {
                                if first.dateOnly == true { Image(systemName: "calendar") }
                                else { Text(t, style: .time).font(.caption.bold()) }
                            }
                            else { Image(systemName: kind == .favorites ? "bookmark.fill" : "play.circle.fill").font(.title).widgetAccentable() }
                        }
                        details(first)
                        if let t = first.time { Text(t, format: .dateTime.weekday().day().month()).font(.caption2) }
                    }
                } else if kind == .calendar || kind == .favorites {
                    if family == .systemExtraLarge {
                        HStack(spacing: 22) {
                            list(kind.rawValue, Array(rows.prefix(4)), count: 4)
                            list(kind == .calendar ? "Senere" : "Flere favoritter", Array(rows.dropFirst(4)), count: 4)
                        }
                    } else { list(kind.rawValue, rows, count: large ? 5 : 2) }
                } else if family == .systemExtraLarge {
                    HStack(spacing: 22) {
                        VStack { feature(first); list("Flere titler", Array(rows.dropFirst()), count: 2) }
                        Divider()
                        list("Kommer snart", upcoming, count: 4)
                    }
                } else {
                    VStack(spacing: 14) {
                        feature(first)
                        if large {
                            Divider()
                            if upcoming.isEmpty { list("Flere titler", Array(rows.dropFirst()), count: 2) }
                            else { list("Kommer snart", upcoming, count: 3) }
                        }
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    heading(kind.rawValue)
                    Text(entry.snapshot == nil ? "Åpne Skjold Media" : entry.snapshot?.offline == true ? "Frakoblet" : "Ingen titler nå").font(.subheadline)
                }
            }
        }.privacySensitive().widgetURL(rows.first?.link ?? URL(string: "skjoldmedia://widget"))
    }
}

protocol MediaWidget: Widget { var kind: MediaKind { get } }
extension MediaWidget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind.identifier, provider: MediaTimeline()) { entry in
            SizedCard(entry: entry, kind: kind)
        }.configurationDisplayName(kind.rawValue).description("Skjold Media · " + kind.rawValue)
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
    }
}
struct SizedCard: View {
    let entry: MediaEntry
    let kind: MediaKind
    @Environment(\.widgetFamily) var family
    var body: some View {
        MediaCard(entry: entry, kind: kind, family: family).containerBackground(.background, for: .widget)
    }
}
struct ResumeWidget: MediaWidget { let kind = MediaKind.resume }
struct NextWidget: MediaWidget { let kind = MediaKind.next }
struct CalendarWidget: MediaWidget { let kind = MediaKind.calendar }
struct FavoritesWidget: MediaWidget { let kind = MediaKind.favorites }
@main struct SkjoldWidgets: WidgetBundle {
    var body: some Widget {
        ResumeWidget()
        NextWidget()
        CalendarWidget()
        FavoritesWidget()
    }
}
