import SwiftUI
import WidgetKit

struct DriveItem: Codable, Identifiable {
    let id, name, detail, kind: String
    var symbol: String {
        switch kind {
        case "folder": return "folder.fill"
        case "sheet": return "tablecells.fill"
        case "slides": return "rectangle.on.rectangle.fill"
        case "photo": return "photo.fill"
        case "pdf": return "doc.richtext.fill"
        default: return "doc.text.fill"
        }
    }
    var color: Color {
        switch kind {
        case "folder", "slides": return .orange
        case "sheet": return .green
        case "pdf": return .red
        case "photo": return .purple
        default: return .blue
        }
    }
}

struct DriveData: Codable {
    var state = "login"
    var scope = ""
    var files: [DriveItem] = []
    var pins: [DriveItem] = []
    static let sample = DriveData(state: "ready", files: [
        .init(id:"1", name:"Reiseplan Lofoten", detail:"Åpnet i dag", kind:"doc"),
        .init(id:"2", name:"Togbilletter til Bodø.pdf", detail:"Lastet opp i går", kind:"pdf"),
        .init(id:"3", name:"Hyttebudsjett", detail:"Endret i går", kind:"sheet"),
        .init(id:"4", name:"Årsplan 2027", detail:"Delt med meg", kind:"slides"),
        .init(id:"5", name:"Møtenotater", detail:"Åpnet søndag", kind:"doc")
    ], pins: ["Lofoten 2027","Kvitteringer","Tegninger"].map {
        DriveItem(id:$0, name:$0, detail:"Festet mappe", kind:"folder")
    })
    var message: String {
        switch state {
        case "login": return "Logg inn i Drive"
        case "offline": return "Uten nett"
        case "loading": return "Henter filer …"
        default: return "Ingen nylige filer"
        }
    }
}

struct DriveEntry: TimelineEntry {
    let date = Date()
    let data: DriveData
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> DriveEntry { DriveEntry(data: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (DriveEntry) -> Void) {
        completion(DriveEntry(data: context.isPreview ? .sample : read()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<DriveEntry>) -> Void) {
        completion(Timeline(entries: [DriveEntry(data: read())], policy: .never))
    }
    func read() -> DriveData {
        let raw = UserDefaults(suiteName:"group.no.kristo.skjold.drive.widgets")?.string(forKey:"snapshot") ?? ""
        return (try? JSONDecoder().decode(DriveData.self, from: Data(raw.utf8))) ?? DriveData()
    }
}

struct DriveView: View {
    let data: DriveData
    let family: WidgetFamily
    var pinned = false
    let coral = Color(red:0.90, green:0.42, blue:0.31)
    let surface = Color.primary.opacity(0.075)
    var files: [DriveItem] { data.files.isEmpty ? data.pins : data.files }
    var chosen: DriveItem? { pinned ? data.pins.first ?? files.first : files.first }
    func url(_ action: String, _ item: DriveItem? = nil) -> URL {
        var parts = URLComponents(string:"skjolddrive://widget")!
        parts.queryItems = [URLQueryItem(name:"action",value:action), URLQueryItem(name:"scope",value:data.scope),
                            URLQueryItem(name:"id",value:item?.id)]
        return parts.url!
    }
    var mark: some View {
        Image(uiImage: UIImage(contentsOfFile: Bundle.main.bundlePath + "/DriveMark.png") ?? UIImage())
            .renderingMode(.original).resizable().scaledToFit().frame(width:24,height:24)
            .background(Color.black, in: RoundedRectangle(cornerRadius:7)).clipShape(RoundedRectangle(cornerRadius:7))
    }
    var brand: some View {
        HStack(spacing:6) { mark; Text("Drive").font(.headline) }
    }
    func icon(_ item: DriveItem) -> some View {
        Image(systemName:item.symbol).font(.system(size:23)).foregroundStyle(item.color)
            .widgetAccentable().frame(width:27)
    }
    func action(_ key: String, _ label: String, _ symbol: String, labels: Bool) -> some View {
        Link(destination:url(key)) {
            VStack(spacing:5) {
                Image(systemName:symbol).font(.system(size:17,weight:.medium)).foregroundStyle(coral)
                    .widgetAccentable().frame(width:labels ? 46 : 38,height:38)
                    .background(surface,in:RoundedRectangle(cornerRadius:labels ? 14 : 19))
                if labels { Text(label).font(.caption).lineLimit(1).minimumScaleFactor(0.75) }
            }.frame(maxWidth:labels ? .infinity : nil)
        }.accessibilityLabel(label)
    }
    func actions(_ labels: Bool) -> some View {
        HStack(spacing:7) {
            action("search","Søk","magnifyingglass",labels:labels)
            action("upload","Last opp","square.and.arrow.up",labels:labels)
            action("scan","Skann","doc.viewfinder",labels:labels)
            if labels { action("new","Ny mappe","plus",labels:true) }
        }
    }
    func search(_ logo: Bool) -> some View {
        Link(destination:url("search")) {
            HStack { if logo { mark }; Text("Søk i Drive"); Spacer(); Image(systemName:"magnifyingglass") }
                .font(.subheadline).foregroundStyle(Color.secondary).padding(.horizontal,12)
                .frame(height:42).background(surface,in:Capsule())
        }
    }
    func rows(_ items: [DriveItem], _ title: String, limit: Int) -> some View {
        VStack(alignment:.leading,spacing:0) {
            Text(title).font(.subheadline.bold()).foregroundStyle(Color.secondary).padding(.bottom,4)
            ForEach(items.prefix(limit)) { item in
                if item.id != items.first?.id { Divider() }
                Link(destination:url("open",item)) {
                    HStack(spacing:10) {
                        icon(item)
                        VStack(alignment:.leading,spacing:2) {
                            Text(item.name).font(.subheadline.bold())
                            Text(item.detail).font(.caption).foregroundStyle(Color.secondary)
                        }.lineLimit(1).privacySensitive()
                        Spacer(minLength:0)
                    }.frame(maxHeight:.infinity,alignment:.leading).contentShape(Rectangle())
                }
            }
        }.frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.topLeading)
    }
    var body: some View {
        Group {
            if family == .systemSmall {
                VStack(alignment:.leading,spacing:4) {
                    brand
                    Spacer(minLength:2)
                    if let item = chosen {
                        icon(item)
                        Text(item.name).font(.headline).lineLimit(2).privacySensitive()
                        Text(item.detail).font(.caption).foregroundStyle(Color.secondary).lineLimit(1)
                    } else {
                        Text(data.state == "private" ? "Søk i Drive" : data.message).font(.headline)
                    }
                }.frame(maxWidth:.infinity,alignment:.leading)
                .widgetURL(url(chosen == nil ? (data.state == "private" ? "search" : "home") : "open", chosen))
            } else if data.state == "private" {
                VStack(spacing:12) { brand; actions(true) }
            } else if files.isEmpty {
                VStack(alignment:.leading,spacing:10) {
                    brand
                    Text(data.message).font(.headline)
                    Link(data.state == "ready" ? "Last opp en fil" : "Åpne Drive",
                         destination:url(data.state == "ready" ? "upload" : "home")).foregroundStyle(coral)
                }.frame(maxWidth:.infinity,alignment:.leading)
            } else if family == .systemMedium {
                VStack(spacing:9) {
                    search(true)
                    HStack(spacing:8) {
                        ForEach(files.prefix(2)) { item in
                            Link(destination:url("open",item)) {
                                HStack(spacing:5) {
                                    icon(item)
                                    Text(item.name).font(.subheadline.bold()).lineLimit(2).privacySensitive()
                                }.padding(.horizontal,10).frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.leading)
                                .background(surface,in:RoundedRectangle(cornerRadius:15))
                            }
                        }
                    }
                }
            } else {
                let xl = family == .systemExtraLarge
                VStack(spacing:10) {
                    HStack { brand; Spacer(); if xl { search(false).frame(maxWidth:340) } else { actions(false) } }
                    HStack(spacing:26) {
                        if xl {
                            VStack {
                                if !data.pins.isEmpty && !data.files.isEmpty { rows(data.pins,"Festet",limit:3) }
                                actions(true)
                            }.frame(maxWidth:.infinity)
                        }
                        rows(files,data.state == "offline" ? "Uten nett" : data.files.isEmpty ? "Festet" : "Nylige filer",limit:5)
                    }
                }
            }
        }.buttonStyle(.plain).tint(.primary).minimumScaleFactor(0.8)
    }
}

#if !DRIVE_PREVIEW
struct DriveWidget: Widget {
    init() { pinned = false }
    init(pinned: Bool) { self.pinned = pinned }
    let pinned: Bool
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:pinned ? "DrivePin" : "Drive", provider:Provider()) { entry in
            DriveContent(entry:entry,pinned:pinned)
        }
        .configurationDisplayName(pinned ? "Festet i Drive" : "Skjold Drive")
        .description(pinned ? "Åpne første festede snarvei." : "Søk, skann og åpne nylige filer.")
        .supportedFamilies(pinned ? [.systemSmall] : [.systemSmall,.systemMedium,.systemLarge,.systemExtraLarge])
    }
}
struct DriveContent: View {
    @Environment(\.widgetFamily) var family
    let entry: DriveEntry
    let pinned: Bool
    var body: some View {
        DriveView(data:entry.data,family:family,pinned:pinned)
            .containerBackground(for:.widget) { Color(uiColor:.secondarySystemGroupedBackground) }
    }
}
@main struct DriveBundle: WidgetBundle {
    var body: some Widget { DriveWidget(pinned:false); DriveWidget(pinned:true) }
}
#endif
