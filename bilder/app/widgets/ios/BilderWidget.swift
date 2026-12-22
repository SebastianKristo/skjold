import SwiftUI
import WidgetKit

struct Card: Decodable {
    let title, subtitle, path: String
    let pics: [Data]
}

struct Photos: Decodable {
    let cards: [Card]
    let updated: Double?
    let offline: Bool?
}

struct Backup: Decodable {
    let state: String
    let total, remaining: Int
    let enabled: Bool
    let lastRun: Double?
    var title: String {
        if !enabled { return "Backup er av" }
        switch state {
        case "checking": return "Sjekker bilder"
        case "error": return "Sjekk backup"
        case "waiting": return "Backup venter"
        default: return remaining > 0 ? "\(remaining) gjenstår" : total > 0 ? "Alt er sikret" : "Ingen bilder"
        }
    }
}

struct Entry: TimelineEntry {
    var date = Date()
    var photos: Photos?
    var backup: Backup?
}

struct Provider: TimelineProvider {
    let backup: Bool
    func placeholder(in context: Context) -> Entry { Entry() }
    func read<T: Decodable>(_ name: String) -> T? {
        guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:"group.no.kristo.skjold.bilder"),
              let data = try? Data(contentsOf:dir.appendingPathComponent(name+".json")) else { return nil }
        return try? JSONDecoder().decode(T.self, from:data)
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? Entry() : backup ? Entry(backup:read("backup")) : Entry(photos:read("photos")))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        getSnapshot(in:context) { entry in
            guard let ms = entry.photos?.updated else { completion(Timeline(entries:[entry],policy:.never)); return }
            let expiry = Date(timeIntervalSince1970:ms/1000+86400)
            completion(Timeline(entries:expiry > Date() ? [entry,Entry(date:expiry)] : [Entry()],policy:.never))
        }
    }
}

private func url(_ path:String) -> URL { URL(string:"skjoldbilder:///"+path) ?? URL(string:"skjoldbilder:///widget")! }

struct Mark: View {
    var body: some View {
        ZStack {
            ForEach(0..<5) { i in
                Capsule().fill([Color(red:0.48,green:0.55,blue:1),.mint,.yellow,.orange,.purple][i].opacity(0.88))
                    .frame(width:5,height:[10,13,16,13,10][i])
                    .rotationEffect(.degrees(Double(i-2)*36),anchor:.bottom)
            }
        }.frame(width:24,height:20,alignment:.bottom).widgetAccentable()
    }
}

struct Tile: View {
    let card: Card
    var index = 0
    var caption = true
    var offline = false
    @ViewBuilder func image(_ value:UIImage) -> some View {
        if #available(iOS 18, *) {
            Image(uiImage:value).resizable().widgetAccentedRenderingMode(.accentedDesaturated)
        } else { Image(uiImage:value).resizable() }
    }
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment:.bottomLeading) {
                Color.black
                if card.pics.indices.contains(index), let raw=UIImage(data:card.pics[index]) {
                    image(raw).scaledToFill().frame(width:geo.size.width,height:geo.size.height).clipped()
                }
                if caption {
                    LinearGradient(colors:[.clear,.black.opacity(0.78)],startPoint:.center,endPoint:.bottom)
                    VStack(alignment:.leading,spacing:3) {
                        Text(card.title).font(.headline).lineLimit(2)
                        Text(offline ? "Frakoblet" : card.subtitle).font(.caption).lineLimit(1)
                    }.foregroundStyle(.white).padding(16)
                }
            }.overlay(alignment:.topLeading) { if caption { Mark().padding(14) } }
        }.privacySensitive()
    }
}

struct Content: View {
    let entry:Entry
    let family:WidgetFamily
    let backup:Bool
    var body: some View {
        if backup {
            VStack(alignment:.leading,spacing:7) {
                HStack { Image(systemName:"icloud.and.arrow.up"); Spacer(); Mark() }
                Spacer(minLength:0)
                if let b=entry.backup {
                    Text(b.title).font(.headline).minimumScaleFactor(0.7).lineLimit(1)
                    if b.enabled && b.total>0 {
                        GeometryReader { size in
                            Capsule().fill(Color.secondary.opacity(0.24))
                            Capsule().fill(Color(red:0.88, green:0.44, blue:0.35))
                                .frame(width:size.size.width * CGFloat(max(0,b.total-b.remaining))/CGFloat(b.total))
                                .widgetAccentable()
                        }.frame(height:6)
                        Text("\(max(0,b.total-b.remaining)) av \(b.total)").font(.caption)
                    } else { Text("Backup").font(.caption) }
                    if family != .systemSmall, let run=b.lastRun {
                        Text("Sist sjekket \(Date(timeIntervalSince1970:run/1000).formatted(date:.abbreviated,time:.shortened))").font(.caption2)
                    }
                } else { Text("Åpne Bilder").font(.headline); Text("Backup") }
            }.privacySensitive().padding(16).widgetURL(url("backup"))
        } else if let feed=entry.photos,let first=feed.cards.first {
            let offline=feed.offline==true
            if family == .systemExtraLarge && feed.cards.count>1 {
                HStack(spacing:3) {
                    Link(destination:url(first.path)){Tile(card:first,offline:offline)}.frame(maxWidth:.infinity)
                    VStack(spacing:3) {
                        ForEach(Array(feed.cards.dropFirst()),id:\.path) { card in
                            Link(destination:url(card.path)){Tile(card:card,offline:offline)}
                        }
                    }.frame(maxWidth:300)
                }
            } else if family == .systemLarge || family == .systemExtraLarge {
                VStack(spacing:0){
                    HStack(spacing:3){
                        Tile(card:first,caption:false)
                        if first.pics.count>1 {
                            VStack(spacing:3){
                                ForEach(1..<first.pics.count,id:\.self){ Tile(card:first,index:$0,caption:false) }
                            }.frame(maxWidth:125)
                        }
                    }
                    HStack{
                        VStack(alignment:.leading){Text(first.title).font(.headline);Text(offline ? "Frakoblet" : first.subtitle).font(.caption)}
                        Spacer(); Image(systemName:"chevron.right")
                    }.lineLimit(1).padding(16).privacySensitive()
                }.widgetURL(url(first.path))
            } else { Tile(card:first,offline:offline).widgetURL(url(first.path)) }
        } else {
            VStack { Mark(); Text(entry.photos == nil ? "Åpne Bilder" : "Velg et album").font(.headline); Text("Hjemmeskjerm").font(.caption) }.padding(12).widgetURL(url("widget"))
        }
    }
}

struct WidgetView: View {
    let entry:Entry
    let backup:Bool
    @Environment(\.widgetFamily) var family
    var body: some View {
        Content(entry:entry,family:family,backup:backup).containerBackground(for:.widget){Color(uiColor:.systemBackground)}
    }
}

struct BilderWidget: Widget {
    init(){backup=false}
    init(backup:Bool){self.backup=backup}
    let backup:Bool
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:backup ? "BilderBackup":"BilderAlbum",provider:Provider(backup:backup)) { entry in
            WidgetView(entry:entry,backup:backup)
        }.configurationDisplayName(backup ? "Backup" : "Album og minner")
        .description(backup ? "Se hvor mange bilder som gjenstår." : "Velg innhold i Bilder under Innstillinger → Widgeter.")
        .supportedFamilies(backup ? [.systemSmall,.systemMedium] : [.systemSmall,.systemMedium,.systemLarge,.systemExtraLarge])
        .contentMarginsDisabled()
    }
}
#if !WIDGET_TEST
@main struct BilderWidgets: WidgetBundle {
    var body: some Widget {
        BilderWidget(backup:false)
        BilderWidget(backup:true)
    }
}
#endif
