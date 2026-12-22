import SwiftUI
import WidgetKit

struct Side: Codable, Identifiable {
    var id: String
    var title: String
    var sub: String
    var kind: String
    var date: String
    var time: Double

    var symbol: String {
        kind == "list" ? "checklist" : kind == "school" ? "graduationcap" : "doc.text"
    }
    func tid(_ nå: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier:"nb_NO")
        f.dateFormat = "yyyy-MM-dd"
        let frist = f.date(from:date)
        guard let dag = frist ?? (time > 0 ? Date(timeIntervalSince1970:time/1000) : nil) else { return "" }
        if Calendar.current.isDate(dag, inSameDayAs:nå) {
            if frist != nil { return "I dag" }
            f.dateFormat = "HH.mm"
        } else { f.dateFormat = "d. MMM" }
        return f.string(from:dag)
    }
}

struct Innhold: Codable {
    var state: String
    var scope: String?
    var offline: Bool?
    var notes: [Side]?
    var due: [Side]?
    var school: String?
    var pin: Side?
    func url(_ action: String, _ id: String? = nil) -> URL {
        var u = URLComponents()
        u.scheme = "skjoldnotat"
        u.host = "widget"
        u.path = "/" + action
        u.queryItems = [URLQueryItem(name:"scope",value:scope),URLQueryItem(name:"id",value:id)]
        return u.url!
    }
    static func les() -> Self {
        guard let data = WidgetLager.les(),
              let innhold = try? JSONDecoder().decode(Self.self,from:data) else { return Self(state:"out") }
        return innhold
    }
    static let eksempel = Innhold(state:"ready", notes:[
        Side(id:"a",title:"Logiske porter",sub:"DATA1200",kind:"note",date:"",time:0),
        Side(id:"b",title:"Handleliste",sub:"3 av 7 ferdig",kind:"list",date:"",time:0),
        Side(id:"c",title:"Prosjektmøte",sub:"Notat",kind:"note",date:"",time:0)],
        due:[Side(id:"d",title:"Øving 7 · Boolsk algebra",sub:"DATA1200",kind:"school",date:"",time:0)])
}

struct NotatEntry: TimelineEntry {
    let date: Date
    let innhold: Innhold
}

struct Kilde: TimelineProvider {
    func placeholder(in context: Context) -> NotatEntry { .init(date:Date(),innhold:.eksempel) }
    func getSnapshot(in context: Context, completion: @escaping (NotatEntry)->Void) {
        completion(.init(date:Date(),innhold:context.isPreview ? .eksempel : .les()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<NotatEntry>)->Void) {
        let nå = Date(), data = Innhold.les()
        let midnatt = Calendar.current.date(byAdding:.day,value:1,to:Calendar.current.startOfDay(for:nå))!
        completion(Timeline(entries:[.init(date:nå,innhold:data)],policy:data.state=="ready" ? .after(midnatt) : .never))
    }
}

struct NotatFlate: View {
    let entry: NotatEntry
    let familie: WidgetFamily
    var skole = false
    @Environment(\.colorScheme) var tema
    private var gull: Color { tema == .dark ? Color(red:0.94,green:0.77,blue:0.42) : Color(red:0.56,green:0.35,blue:0.02) }
    private var data: Innhold { entry.innhold }
    private var liten: Bool { familie == .systemSmall }
    private var bred: Bool { familie == .systemExtraLarge }
    private var stor: Bool { familie == .systemLarge || bred }
    private var siste: [Side] { data.notes ?? [] }
    private var frister: [Side] { data.due ?? [] }
    private var valgt: Side? { skole ? frister.first : data.pin ?? siste.first ?? frister.first }
    private var tom: String {
        switch data.state {
        case "out": return "Logg inn i Notater"
        case "hidden": return "Velg hva som vises i Utseende"
        default: return skole ? "Ingen åpne frister" : "Skriv ditt første notat"
        }
    }
    private var mål: URL {
        if data.state == "hidden" || data.state == "out" { return data.url("settings") }
        if let side = valgt { return data.url("page",side.id) }
        if skole, let id = data.school { return data.url("page",id) }
        return data.url("new")
    }
    private var merke: Image {
        if let path = Bundle.main.path(forResource:"NotatMerke",ofType:"png"),
           let original = UIImage(contentsOfFile:path) {
            return Image(uiImage:original).renderingMode(.original)
        }
        return Image(systemName:"note.text")
    }
    private func topp(_ navn: String) -> some View {
        HStack(spacing:6) {
            merke.resizable().scaledToFit().frame(width:21,height:21)
            Text(navn).font(.headline).lineLimit(1).minimumScaleFactor(0.75)
            Spacer(minLength:0)
            if data.offline == true { Image(systemName:"wifi.slash").font(.caption).accessibilityLabel("Frakoblet") }
            if !liten && !bred && data.state != "out" {
                Link(destination:data.url("new")) {
                    Image(systemName:"square.and.pencil").foregroundStyle(gull).frame(width:32,height:30).background(gull.opacity(0.13), in:Circle()).widgetAccentable()
                }.accessibilityLabel("Nytt notat")
            }
        }
    }
    private func rader(_ liste: [Side], _ n: Int) -> some View {
        ForEach(liste.prefix(n)) { side in
            Link(destination:data.url("page",side.id)) {
                HStack(spacing:9) {
                    Image(systemName:side.symbol).foregroundStyle(gull).widgetAccentable().frame(width:20)
                    VStack(alignment:.leading,spacing:1) {
                        Text(side.title).font(.subheadline.weight(.medium))
                        Text(side.sub).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer(minLength:2)
                    Text(side.tid(entry.date)).font(.caption).foregroundStyle(.secondary)
                }.lineLimit(1).frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.leading).contentShape(Rectangle())
            }.privacySensitive()
        }
    }
    private func etikett(_ navn:String) -> some View {
        Text(navn).font(.caption.bold()).foregroundStyle(gull).widgetAccentable()
    }
    var body: some View {
        VStack(alignment:.leading,spacing:4) {
            topp(skole ? "Skole" : liten && data.pin != nil ? "Festet" : stor ? "Notater" : "Nylige")
            if liten || valgt == nil {
                Spacer(minLength:0)
                if let side = valgt {
                    VStack(alignment:.leading,spacing:4) {
                        etikett(side.sub)
                        Text(side.title).font(.headline).lineLimit(2).minimumScaleFactor(0.8)
                        Text(side.tid(entry.date)).font(.caption).foregroundStyle(.secondary)
                    }.privacySensitive()
                } else { Text(tom).font(.subheadline).foregroundStyle(.secondary) }
                Spacer(minLength:0)
            } else if skole {
                rader(frister,2)
            } else if bred {
                HStack(spacing:22) {
                    VStack(alignment:.leading) {
                        etikett("Nylige")
                        rader(siste,4)
                        if siste.isEmpty { Text("Ingen nylige sider"); Spacer() }
                        HStack { Link("＋ Nytt notat",destination:data.url("new")); Link("Søk",destination:data.url("search")) }
                    }.frame(maxWidth:.infinity)
                    Divider()
                    VStack(alignment:.leading) {
                        etikett("Skole")
                        rader(frister,4)
                        if frister.isEmpty { Text("Ingen åpne frister"); Spacer() }
                        if let id=data.school { Link("Åpne Skole",destination:data.url("page",id)) }
                    }.frame(maxWidth:.infinity)
                }.font(.subheadline)
            } else if stor {
                if !siste.isEmpty { etikett("Nylige"); rader(siste,frister.isEmpty ? 4 : 3) }
                if !frister.isEmpty { etikett("Skole · neste frister"); rader(frister,siste.isEmpty ? 4 : 2) }
            } else { rader(siste.isEmpty ? frister : siste,2) }
        }.frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.topLeading)
        .widgetURL(mål)
        .containerBackground(for:.widget) { Color(uiColor:.secondarySystemBackground) }
    }
}
struct NotatWidget: Widget {
    init() { skole = false }
    init(skole: Bool) { self.skole = skole }
    var skole: Bool
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:skole ? "SkjoldSkole" : "SkjoldNotater",provider:Kilde()) { entry in
            WidgetVisning(entry:entry,skole:skole)
        }.configurationDisplayName(skole ? "Skole" : "Notater")
        .description(skole ? "Se neste øving eller eksamen." : "Åpne en favoritt, nylige sider og frister.")
        .supportedFamilies(skole ? [.systemSmall,.systemMedium] : [.systemSmall,.systemMedium,.systemLarge,.systemExtraLarge])
    }
}
struct WidgetVisning: View {
    @Environment(\.widgetFamily) var familie
    let entry: NotatEntry
    let skole: Bool
    var body: some View { NotatFlate(entry:entry,familie:familie,skole:skole) }
}
@main struct NotaterPakke: WidgetBundle {
    var body: some Widget { NotatWidget(skole:false); NotatWidget(skole:true) }
}
