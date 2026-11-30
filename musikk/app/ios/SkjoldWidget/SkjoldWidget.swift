import SwiftUI
import WidgetKit

// Skjold Musikk-widgetene for iPhone, iPad og Mac: «Spilles nå» (Hjem-skjerm og låseskjerm)
// og «Hør på nytt». Appen skriver dataene til App Group-en; her leses de og omslagene lastes ned.

private let group = "group.no.kristo.skjold.musikk"
private let accent = Color(red: 1.0, green: 0.48, blue: 0.35)
private let bg = Color(red: 0.08, green: 0.07, blue: 0.11)

struct WidgetItem: Decodable { let kind: String; let id: String; let title: String; let subtitle: String?; let cover: String? }
struct NowPlaying: Decodable { let title: String; let artist: String; let cover: String?; let playing: Bool; let podcast: Bool? }
struct WidgetPayload: Decodable { let nowPlaying: NowPlaying?; let recent: [WidgetItem] }

struct Entry: TimelineEntry {
  let date: Date
  let now: NowPlaying?
  let nowImage: UIImage?
  let recent: [(WidgetItem, UIImage?)]
}

private func loadPayload() -> WidgetPayload? {
  guard let json = UserDefaults(suiteName: group)?.string(forKey: "widget"), let data = json.data(using: .utf8) else { return nil }
  return try? JSONDecoder().decode(WidgetPayload.self, from: data)
}

private func fetchImage(_ url: String?) async -> UIImage? {
  guard let url, let u = URL(string: url) else { return nil }
  var req = URLRequest(url: u)
  req.timeoutInterval = 8
  guard let (data, _) = try? await URLSession.shared.data(for: req), let img = UIImage(data: data) else { return nil }
  // Små bilder: widgeter har et stramt minnetak.
  let size = CGSize(width: 300, height: 300)
  return UIGraphicsImageRenderer(size: size).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry {
    Entry(date: .now, now: NowPlaying(title: "Halfway There", artist: "Big Time Rush", cover: nil, playing: true, podcast: false), nowImage: nil, recent: [])
  }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    Task { completion(await makeEntry(limit: context.isPreview ? 0 : 4)) }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    Task {
      let entry = await makeEntry(limit: 4)
      // Appen ber om nye tegninger når noe endrer seg; ellers en gang i halvtimen.
      completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(1800))))
    }
  }

  private func makeEntry(limit: Int) async -> Entry {
    let p = loadPayload()
    let nowImage = await fetchImage(p?.nowPlaying?.cover)
    var recent: [(WidgetItem, UIImage?)] = []
    for item in (p?.recent ?? []).prefix(limit) { recent.append((item, await fetchImage(item.cover))) }
    return Entry(date: .now, now: p?.nowPlaying, nowImage: nowImage, recent: recent)
  }
}

private func link(_ item: WidgetItem) -> URL {
  let id = item.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? item.id
  return URL(string: item.kind == "track" ? "skjoldklang://player" : "skjoldklang://\(item.kind)/\(id)")!
}

struct Cover: View {
  let image: UIImage?
  var radius: CGFloat = 12
  var body: some View {
    Group {
      if let image { Image(uiImage: image).resizable().aspectRatio(contentMode: .fill) }
      else { ZStack { Color.white.opacity(0.08); Image(systemName: "music.note").foregroundStyle(.secondary) } }
    }
    .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
  }
}

struct NowPlayingView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry

  var body: some View {
    switch family {
    case .accessoryCircular:
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: entry.now?.playing == true ? "waveform" : "music.note").font(.title3)
      }
    case .accessoryRectangular:
      VStack(alignment: .leading, spacing: 1) {
        Label(entry.now?.playing == true ? "Spilles nå" : "Skjold Musikk", systemImage: "music.note").font(.caption2).foregroundStyle(.secondary)
        Text(entry.now?.title ?? "Ingenting spilles").font(.headline).lineLimit(1)
        Text(entry.now?.artist ?? "").font(.caption).lineLimit(1)
      }
    case .systemSmall:
      VStack(alignment: .leading, spacing: 6) {
        Cover(image: entry.nowImage).frame(width: 64, height: 64)
        Spacer(minLength: 0)
        Text(entry.now?.title ?? "Ingenting spilles").font(.headline).lineLimit(2)
        Text(entry.now?.artist ?? "Trykk for å åpne").font(.caption).foregroundStyle(.secondary).lineLimit(1)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    default:
      HStack(spacing: 14) {
        Cover(image: entry.nowImage, radius: 14).aspectRatio(1, contentMode: .fit)
        VStack(alignment: .leading, spacing: 4) {
          Text(entry.now == nil ? "SKJOLD MUSIKK" : entry.now!.playing ? "SPILLES NÅ" : "PAUSET")
            .font(.caption2.weight(.bold)).foregroundStyle(accent)
          Text(entry.now?.title ?? "Ingenting spilles").font(.headline).lineLimit(2)
          Text(entry.now?.artist ?? "Trykk for å åpne appen").font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
          Spacer(minLength: 0)
          if !entry.recent.isEmpty {
            HStack(spacing: 6) {
              ForEach(Array(entry.recent.prefix(3).enumerated()), id: \.offset) { _, r in
                Link(destination: link(r.0)) { Cover(image: r.1, radius: 6).frame(width: 30, height: 30) }
              }
            }
          }
        }
        Spacer(minLength: 0)
      }
    }
  }
}

struct RecentView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry
  var body: some View {
    let cols = family == .systemLarge ? 2 : 4
    let items = Array(entry.recent.prefix(family == .systemLarge ? 4 : 4))
    VStack(alignment: .leading, spacing: 8) {
      Text("Hør på nytt").font(.headline)
      if items.isEmpty {
        Spacer()
        Text("Spill noe i appen, så dukker det opp her.").font(.caption).foregroundStyle(.secondary)
        Spacer()
      } else {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: cols), spacing: 8) {
          ForEach(Array(items.enumerated()), id: \.offset) { _, r in
            Link(destination: link(r.0)) {
              VStack(alignment: .leading, spacing: 3) {
                Cover(image: r.1, radius: 10).aspectRatio(1, contentMode: .fit)
                if family == .systemLarge {
                  Text(r.0.title).font(.caption.weight(.semibold)).lineLimit(1)
                  Text(r.0.subtitle ?? "").font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                }
              }
            }
          }
        }
      }
    }
  }
}

extension View {
  @ViewBuilder func widgetBackground() -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
      containerBackground(for: .widget) { bg }
    } else {
      background(bg)
    }
  }
}

struct NowPlayingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "NowPlaying", provider: Provider()) { entry in
      NowPlayingView(entry: entry).widgetBackground().widgetURL(URL(string: "skjoldklang://player"))
    }
    .configurationDisplayName("Spilles nå")
    .description("Det som spilles i Skjold Musikk.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
  }
}

struct RecentWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Recent", provider: Provider()) { entry in
      RecentView(entry: entry).widgetBackground().widgetURL(URL(string: "skjoldklang://"))
    }
    .configurationDisplayName("Hør på nytt")
    .description("Album og spillelister du har hørt på sist.")
    .supportedFamilies([.systemMedium, .systemLarge])
  }
}

@main
struct SkjoldWidgets: WidgetBundle {
  var body: some Widget {
    NowPlayingWidget()
    RecentWidget()
  }
}
