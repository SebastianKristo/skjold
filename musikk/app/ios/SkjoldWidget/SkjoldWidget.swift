import SwiftUI
import WidgetKit

// Skjold Musikk-widgetene for iPhone, iPad og Mac: «Spilles nå» (Hjem-skjerm og låseskjerm)
// og «Hør på nytt». Appen skriver dataene til App Group-en; her leses de og omslagene lastes ned.

private let group = "group.no.kristo.skjold.musikk"
private struct WidgetFarger {
  let lys: Bool
  var bakgrunn: Color { lys ? Color(red: 0.99, green: 0.99, blue: 1) : Color(red: 0.08, green: 0.07, blue: 0.11) }
  var tekst: Color { lys ? .primary : .white }
  var sekundær: AnyShapeStyle { lys ? AnyShapeStyle(Color(white: 0.34)) : AnyShapeStyle(.secondary) }
  var status: Color { lys ? Color(red: 0.69, green: 0.19, blue: 0.10) : Color(red: 1.0, green: 0.48, blue: 0.35) }
  var episode: Color { lys ? Color(red: 0.38, green: 0.14, blue: 0.64) : Color(red: 0.85, green: 0.62, blue: 1) }
  var radio: Color { lys ? Color(red: 0.42, green: 0.18, blue: 0.65) : .purple }
  var knapp: Color { (lys ? Color.purple : .white).opacity(0.14) }
}

struct WidgetItem: Decodable { let kind: String; let id: String; let title: String; let subtitle: String?; let cover: String? }
struct NowPlaying: Decodable { let title: String; let artist: String; let cover: String?; let playing: Bool; let podcast: Bool? }
struct Episode: Decodable {
  let id: String; let title: String; let show: String?; let cover: String?; let resume: Bool; let minutes: Int?
}
struct WidgetPayload: Decodable { let episode: Episode?; let nowPlaying: NowPlaying?; let recent: [WidgetItem] }

struct Entry: TimelineEntry {
  var episode: Episode? = nil
  var episodeImage: UIImage? = nil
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
  let format = UIGraphicsImageRendererFormat()
  format.scale = 1
  return UIGraphicsImageRenderer(size: size, format: format).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
}

struct Provider: TimelineProvider {
  var episodeOnly = false
  var recentOnly = false
  private func limit(_ context: Context) -> Int {
    if episodeOnly || context.family == .accessoryCircular || context.family == .accessoryRectangular { return 0 }
    return recentOnly ? (context.family == .systemLarge ? 9 : context.family == .systemMedium ? 4 : 1) : (context.family == .systemMedium ? 3 : 0)
  }
  func placeholder(in context: Context) -> Entry {
    Entry(episode: Episode(id: "", title: "Hvordan oppstår nordlys?", show: "På innsiden", cover: nil, resume: false, minutes: 44),
          date: .now, now: NowPlaying(title: "Halfway There", artist: "Big Time Rush", cover: nil, playing: true, podcast: false),
          nowImage: nil, recent: (0..<9).map { (WidgetItem(kind: "album", id: String($0), title: "Nordlys", subtitle: "Sondre", cover: nil), nil) })
  }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    if context.isPreview && loadPayload() == nil {
      completion(placeholder(in: context))
      return
    }
    Task { completion(await makeEntry(context)) }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    Task {
      let entry = await makeEntry(context)
      // Appen ber om nye tegninger når noe endrer seg; ellers en gang i halvtimen.
      completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(1800))))
    }
  }

  private func makeEntry(_ context: Context) async -> Entry {
    let limit = limit(context)
    let p = loadPayload()
    if episodeOnly {
      return Entry(episode: p?.episode, episodeImage: await fetchImage(p?.episode?.cover),
                   date: .now, now: nil, nowImage: nil, recent: [])
    }
    let kunTekst = context.family == .accessoryCircular || context.family == .accessoryRectangular
    let nowImage = recentOnly || kunTekst ? nil : await fetchImage(p?.nowPlaying?.cover)
    let items = Array((p?.recent ?? []).prefix(limit))
    var recent: [(WidgetItem, UIImage?)] = items.map { ($0, nil) }
    await withTaskGroup(of: (Int, UIImage?).self) { group in
      for (i, item) in items.enumerated() {
        group.addTask { (i, await fetchImage(item.cover)) }
      }
      for await (i, image) in group { recent[i].1 = image }
    }
    return Entry(date: .now, now: p?.nowPlaying, nowImage: nowImage, recent: recent)
  }
}

private func link(_ item: WidgetItem) -> URL {
  let id = item.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? item.id
  return URL(string: item.kind == "track" ? "skjoldklang://player" : "skjoldklang://\(item.kind)/\(id)")!
}

struct Cover: View {
  @Environment(\.colorScheme) private var modus
  let image: UIImage?
  var radius: CGFloat = 12
  var body: some View {
    Group {
      if let image { Image(uiImage: image).resizable().aspectRatio(contentMode: .fill) }
      else { ZStack { (modus == .light ? Color.black : .white).opacity(0.08); Image(systemName: "music.note").foregroundStyle(.secondary) } }
    }
    .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
  }
}

struct NowPlayingView: View {
  @Environment(\.widgetFamily) var family
  @Environment(\.colorScheme) private var modus
  private var farger: WidgetFarger { WidgetFarger(lys: modus == .light) }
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
        Text(entry.now?.artist ?? "Trykk for å åpne").font(.caption).foregroundStyle(farger.sekundær).lineLimit(1)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    default:
      HStack(spacing: 14) {
        Cover(image: entry.nowImage, radius: 14).aspectRatio(1, contentMode: .fit)
        VStack(alignment: .leading, spacing: 4) {
          Text(entry.now == nil ? "SKJOLD MUSIKK" : entry.now!.playing ? "SPILLES NÅ" : "PAUSET")
            .font(.caption2.weight(.bold)).foregroundStyle(farger.status)
          Text(entry.now?.title ?? "Ingenting spilles").font(.headline).lineLimit(2)
          Text(entry.now?.artist ?? "Trykk for å åpne appen").font(.subheadline).foregroundStyle(farger.sekundær).lineLimit(1)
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

private func playLink(_ item: WidgetItem) -> URL {
  guard item.kind == "album", let id = item.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics),
        let url = URL(string: "skjoldklang://widget-play?album=\(id)") else { return link(item) }
  return url
}

struct RecentView: View {
  @Environment(\.widgetFamily) var family
  @Environment(\.colorScheme) private var modus
  private var farger: WidgetFarger { WidgetFarger(lys: modus == .light) }
  let entry: Entry
  var body: some View {
    if let first = entry.recent.first {
      GeometryReader { g in
        let small = family == .systemSmall
        let large = family == .systemLarge
        let side = min((g.size.width - 30) / 4, g.size.height * 0.22)
        let hero = large ? max(32, min(g.size.width * 0.42, g.size.height - side * 2 - 34)) : min(g.size.width * 0.44, g.size.height)
        VStack(alignment: .leading, spacing: 10) {
          if small {
            HStack(alignment: .top) {
              let size = max(36, min(g.size.width - 30, g.size.height - 46))
              Cover(image: first.1, radius: 9).frame(width: size, height: size)
              Spacer(minLength: 0)
              Image(systemName: "play.circle.fill").font(.title2)
            }
            VStack(alignment: .leading, spacing: 2) {
              Text(first.0.title).font(.subheadline.bold()).lineLimit(1)
              Text(first.0.subtitle ?? "Album").font(.caption).foregroundStyle(farger.sekundær).lineLimit(1)
            }
          } else {
            HStack(spacing: 14) {
              Cover(image: first.1).frame(width: hero, height: hero)
              VStack(alignment: .leading, spacing: 3) {
                HStack { Spacer(); Image(systemName: "play.circle.fill").font(.title2) }
                Spacer(minLength: 0)
                if large { Text("SIST SPILT").font(.caption2.bold()).foregroundStyle(farger.sekundær) }
                Text(first.0.title).font(.headline).lineLimit(large ? 2 : 1)
                Text(first.0.subtitle ?? "Album").font(.subheadline).foregroundStyle(farger.sekundær).lineLimit(1)
                if !large {
                  HStack(spacing: 6) {
                    ForEach(Array(entry.recent.dropFirst().prefix(3).enumerated()), id: \.offset) { _, r in
                      Link(destination: link(r.0)) {
                        Cover(image: r.1, radius: 5).frame(width: 28, height: 28)
                      }.accessibilityLabel(r.0.title)
                    }
                  }
                }
              }
            }.frame(height: hero)
            if large && entry.recent.count > 1 {
              Divider()
              LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 10) {
                ForEach(Array(entry.recent.dropFirst().enumerated()), id: \.offset) { _, r in
                  Link(destination: link(r.0)) {
                    Cover(image: r.1, radius: 9).frame(width: side, height: side)
                  }.accessibilityLabel(r.0.title)
                }
              }
            }
          }
        }.minimumScaleFactor(0.78)
      }
    } else {
      Label("Spill et album i Musikk for å se det her.", systemImage: "music.note").font(.subheadline)
    }
  }
}

struct EpisodeView: View {
  @Environment(\.widgetFamily) var family
  @Environment(\.colorScheme) private var modus
  private var farger: WidgetFarger { WidgetFarger(lys: modus == .light) }
  let entry: Entry
  var body: some View {
    let wide = family == .systemMedium
    let e = entry.episode
    HStack(spacing: 14) {
      if wide { Cover(image: entry.episodeImage).aspectRatio(1, contentMode: .fit) }
      VStack(alignment: .leading, spacing: 4) {
        HStack(alignment: .top) {
          if !wide { Cover(image: entry.episodeImage, radius: 8).frame(width: 39, height: 39) }
          else { Text(e?.show ?? "Podkaster").font(.caption.bold()).lineLimit(1) }
          Spacer(minLength: 0)
          Image(systemName: "dot.radiowaves.left.and.right").font(.headline).foregroundStyle(farger.radio)
        }
        Text(e == nil ? "Podkaster" : e?.resume == true ? "Fortsett" : "Ny episode")
          .font(.caption2.bold()).foregroundStyle(farger.episode)
        Text(e?.title ?? "Finn podkaster i Media").font(.subheadline.weight(.semibold)).lineLimit(wide ? 3 : 2)
        Spacer(minLength: 0)
        if let e {
          Label(e.minutes.map { "\($0) min" } ?? "Spill", systemImage: "play.fill")
            .font(.caption.bold()).padding(.horizontal, 10).padding(.vertical, 5).background(farger.knapp, in: Capsule())
        }
      }.minimumScaleFactor(0.75)
    }
  }
}

struct EpisodeWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Podcast", provider: Provider(episodeOnly: true)) { entry in
      EpisodeView(entry: entry).widgetBackground(image: entry.episodeImage)
        .widgetURL(URL(string: entry.episode.map { "skjoldklang://widget-play?episode=\($0.id)" } ?? "skjoldklang://podcasts"))
    }
    .configurationDisplayName("Ny episode")
    .description("Spill en episode fra podkastene du følger.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

private struct WidgetBakgrunn: ViewModifier {
  @Environment(\.colorScheme) private var modus
  @Environment(\.widgetFamily) private var familie
  let image: UIImage?
  let systemtekst: Bool

  func body(content: Content) -> some View {
    // Låseskjermen beholder systemets tekstfarge og den opprinnelige bakgrunnen.
    let låst = familie == .accessoryCircular || familie == .accessoryRectangular
    let farger = WidgetFarger(lys: !låst && modus == .light)
    let backdrop = ZStack {
      farger.bakgrunn
      if let image {
        Image(uiImage: image).resizable().scaledToFill().blur(radius: 32).opacity(farger.lys ? 0.12 : 0.38)
        LinearGradient(colors: [.clear, (farger.lys ? Color.white : .black).opacity(0.34)], startPoint: .top, endPoint: .bottom)
      }
    }
    let visning = Group {
      if systemtekst { content }
      else { content.foregroundStyle(farger.tekst) }
    }
    if #available(iOSApplicationExtension 17.0, *) {
      visning.containerBackground(for: .widget) { backdrop }
    } else {
      visning.background(backdrop)
    }
  }
}

private extension View {
  func widgetBackground(image: UIImage? = nil, systemtekst: Bool = false) -> some View {
    modifier(WidgetBakgrunn(image: image, systemtekst: systemtekst))
  }
}

struct NowPlayingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "NowPlaying", provider: Provider()) { entry in
      NowPlayingView(entry: entry).widgetBackground(systemtekst: true).widgetURL(URL(string: "skjoldklang://player"))
    }
    .configurationDisplayName("Spilles nå")
    .description("Det som spilles i Skjold Musikk.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
  }
}

struct RecentWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Recent", provider: Provider(recentOnly: true)) { entry in
      RecentView(entry: entry).widgetBackground(image: entry.recent.first?.1).widgetURL(entry.recent.first.map { playLink($0.0) } ?? URL(string: "skjoldklang://"))
    }
    .configurationDisplayName("Hør på nytt")
    .description("Spill det siste albumet eller åpne et av de andre.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

@main
struct SkjoldWidgets: WidgetBundle {
  var body: some Widget {
    NowPlayingWidget()
    RecentWidget()
    EpisodeWidget()
  }
}
