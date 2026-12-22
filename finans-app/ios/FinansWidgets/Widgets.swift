import SwiftUI
import WidgetKit

struct Purchase: Codable, Identifiable {
    let id, name, date, amount: String
    var brand: String? = nil
}
struct Summary: Codable {
    let day, month, week: String
    let bars: [Int]
    let checks: Int
    let buys, plans: [Purchase]
    let offline, hidden, empty: Bool
    let stamp: String
    static let sample = Summary(day: "", month: "15 960 kr", week: "2 460 kr",
        bars: [350,480,0,260,371,612,387], checks: 2, buys: [
            .init(id:"", name:"REMA 1000",date:"I dag",amount:"386,50 kr",brand:"rema-1000"),
            .init(id:"", name:"Circle K",date:"I går",amount:"612,40 kr",brand:"circle-k"),
            .init(id:"", name:"Clas Ohlson",date:"20. des.",amount:"371 kr",brand:"clas-ohlson")],
        plans:[.init(id:"",name:"Netflix",date:"28. des.",amount:"279 kr",brand:"netflix"),
               .init(id:"",name:"Spotify",date:"30. des.",amount:"129 kr",brand:"spotify")],
        offline:false,hidden:false,empty:false,stamp:"")
}
struct Entry: TimelineEntry {
    let date: Date
    let data: Summary?
}
struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, data: .sample) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in:context) : read())
    }
    func read() -> Entry {
        let summary = WidgetCache.read().flatMap { try? JSONDecoder().decode(Summary.self, from:$0) }
        return Entry(date:.now, data:summary)
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let next = Calendar.current.startOfDay(for:.now).addingTimeInterval(60)
        completion(Timeline(entries:[read()],policy:.after(Calendar.current.date(byAdding:.day,value:1,to:next)!)))
    }
}
enum Kind: String, CaseIterable {
    case week, plans, review, overview
    var title: String {
        switch self {
        case .week: "Siste 7 dager"
        case .plans: "Kommende trekk"
        case .review: "Kvitteringer"
        case .overview: "Oversikt"
        }
    }
}
private func link(_ path:String) -> URL { URL(string:"com.skjold.finans://widget/"+path)! }
struct FinanceView: View {
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme
    @Environment(\.widgetRenderingMode) var mode
    let kind: Kind
    let entry: Entry
    var accent: Color { scheme == .dark ? Color(red:1, green:0.56, blue:0.48) : Color(red:0.73, green:0.2, blue:0.13) }
    var wallet: some View {
        Group {
            if mode == .fullColor, let logo=UIImage(named:"Wallet") { Image(uiImage:logo).resizable().scaledToFit() }
            else { Image(systemName:"creditcard.fill").widgetAccentable() }
        }.frame(width:26,height:26)
    }
    func title(_ text:String) -> some View {
        HStack { Text(text).font(.subheadline.bold()); Spacer(); wallet }
    }
    func money(_ value:String) -> some View {
        Text(value).font(.system(size:30,weight:.semibold,design:.rounded)).monospacedDigit().minimumScaleFactor(0.55)
    }
    func action(_ name:String, _ symbol:String, _ path:String) -> some View {
        Link(destination:link(path)) {
            HStack(spacing:6) {
                if path=="glimt", mode == .fullColor, let image=UIImage(named:"Glimt") {
                    Image(uiImage:image).resizable().scaledToFit().frame(width:23,height:23)
                } else { Image(systemName:symbol) }
                Text(name)
            }.font(.subheadline.bold()).foregroundStyle(path=="glimt" ? Color.primary : accent)
                .frame(maxWidth:.infinity,minHeight:42).background((path=="glimt" ? Color.secondary : accent).opacity(0.12),in: Capsule()).widgetAccentable()
        }
    }
    func bars(_ d:Summary) -> some View {
        let maxValue = max(1,d.bars.max() ?? 1)
        return HStack(alignment:.bottom,spacing:5) {
            ForEach(0..<d.bars.count,id:\.self) { i in
                VStack(spacing:4) {
                    Capsule().fill(accent.opacity(i == 6 ? 1:0.42)).frame(height:max(3,34*CGFloat(d.bars[i])/CGFloat(maxValue)))
                    Text(Calendar.current.date(byAdding:.day,value:i-6,to:entry.date)!,format:.dateTime.weekday(.narrow))
                        .font(.caption2).foregroundStyle(.secondary)
                }
            }
        }.frame(maxHeight:56).widgetAccentable()
    }
    func rows(_ items:[Purchase], _ type:String, _ count:Int) -> some View {
        ForEach(Array(items.prefix(count).enumerated()),id:\.offset) { _,item in
            Link(destination:link(type+"/"+item.id)) {
                HStack(spacing:8) {
                    if mode == .fullColor, let brand=item.brand, let image=UIImage(named:brand) {
                        Image(uiImage:image).resizable().scaledToFit().padding(2)
                            .frame(width:31,height:31).background(.white,in:RoundedRectangle(cornerRadius:9))
                    } else {
                        Image(systemName:type == "plan" ? "repeat" : "bag").foregroundStyle(accent)
                        .frame(width:27,height:27).background(accent.opacity(0.11),in:Circle()).widgetAccentable()
                    }
                    VStack(alignment:.leading,spacing:1) {
                        Text(item.name).font(.subheadline.weight(.medium))
                        Text(item.date).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer(minLength:3)
                    Text(item.amount).font(.subheadline.bold()).monospacedDigit().layoutPriority(1)
                }.foregroundStyle(Color.primary).frame(maxHeight:.infinity).contentShape(Rectangle())
            }
        }
    }
    func main(_ d:Summary) -> some View {
        VStack(alignment:.leading,spacing:5) {
            switch kind {
            case .week:
                title(kind.title)
                money(d.week)
                Spacer(minLength:0)
                bars(d)
            case .review:
                title(kind.title)
                Link(destination:link("review")){
                    HStack { Text("\(d.checks)").font(.title.bold()).foregroundStyle(accent).widgetAccentable()
                        Text(d.checks == 0 ? "Alt er gjennomgått" : "til gjennomgang")
                        Spacer(); Image(systemName:"chevron.right") }.foregroundStyle(Color.primary)
                }
                Spacer(minLength:0)
                HStack { action("Skann","viewfinder","scan"); action("Glimt","sparkles","glimt") }
            case .plans:
                title(family == .systemSmall ? "Neste trekk" : kind.title)
                if let plan = d.plans.first {
                    if family == .systemSmall {
                        Spacer(minLength:0)
                        HStack(spacing:6) {
                            if mode == .fullColor, let brand=plan.brand, let logo=UIImage(named:brand) {
                                Image(uiImage:logo).resizable().scaledToFit().frame(width:28,height:28)
                            }
                            Text(plan.name).font(.headline)
                        }
                        money(plan.amount)
                        Text(plan.date).foregroundStyle(.secondary)
                    } else { rows(d.plans,"plan",2) }
                } else { Spacer(); Text("Ingen kommende trekk").lineLimit(2); Spacer() }
            case .overview:
                if family == .systemExtraLarge {
                    HStack(spacing:16) {
                        VStack(alignment:.leading) {
                            title("Denne måneden"); money(d.month); Spacer()
                            Text("Siste 7 dager").font(.caption); money(d.week); bars(d)
                        }.frame(maxWidth:.infinity)
                        Divider()
                        VStack { title("Siste kjøp"); rows(d.buys,"buy",3); Spacer(minLength:0)
                            action("\(d.checks) til gjennomgang","doc.text","review") }.frame(maxWidth:.infinity)
                        Divider()
                        VStack { title("Kommende trekk"); rows(d.plans,"plan",3)
                            if d.plans.isEmpty { Text("Ingen planlagte trekk") }
                            Spacer(minLength:0); action("Skann bilag","viewfinder","scan") }.frame(maxWidth:.infinity)
                    }
                } else {
                    HStack {
                        VStack(alignment:.leading) { Text("Denne måneden").font(.caption); money(d.month) }
                        Spacer(); action("Skann","viewfinder","scan").frame(width:98)
                    }
                    Text("Siste kjøp").font(.caption.bold()).foregroundStyle(.secondary)
                    rows(d.buys,"buy",3)
                    if !d.plans.isEmpty {
                        Divider(); Text("Kommende trekk").font(.caption.bold()).foregroundStyle(.secondary)
                        rows(d.plans,"plan",2)
                    }
                }
            }
        }
    }
    var destination:String {
        guard let d=entry.data else { return "login" }
        if d.offline || d.hidden { return "overview" }
        if kind == .plans, family == .systemSmall, let p=d.plans.first { return "plan/"+p.id }
        if d.empty && (kind == .week || kind == .overview) { return "scan" }
        return kind.rawValue
    }
    var body: some View {
        Group {
            if let d=entry.data {
                if d.offline || (!d.day.isEmpty && d.day != Date.ISO8601FormatStyle(timeZone: .current).year().month().day().format(.now)) {
                    message(d.offline ? "Frakoblet" : "Åpne for å oppdatere",d.stamp)
                } else if d.hidden { message("Beløp skjult","Åpne Finans") }
                else if d.empty && (kind == .week || kind == .overview) { message("Ingen kjøp ennå","Skann bilag") }
                else { main(d).privacySensitive() }
            } else { message("Logg inn i Finans","Åpne appen") }
        }.frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.leading)
        .lineLimit(1).minimumScaleFactor(0.72).widgetURL(link(destination))
        .containerBackground(for:.widget) { Color(uiColor:.systemBackground) }
    }
    func message(_ text:String,_ detail:String) -> some View {
        VStack(alignment:.leading) { title("Finans"); Spacer(); Text(text).font(.headline).lineLimit(2)
            Text(detail).font(.caption).foregroundStyle(.secondary).lineLimit(2) }
    }
}
protocol FinanceWidget: Widget {
    var kind: Kind { get }
}
extension FinanceWidget {
    var sizes:[WidgetFamily] {
        switch kind {
        case .week: [.systemSmall]
        case .plans: [.systemSmall,.systemMedium]
        case .review: [.systemMedium]
        case .overview: [.systemLarge,.systemExtraLarge]
        }
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:"Finans."+kind.rawValue,provider:Provider()) { entry in
            FinanceView(kind:kind,entry:entry)
        }.configurationDisplayName(kind.title).description("Skjold Finans · "+kind.title).supportedFamilies(sizes)
    }
}
struct WeekWidget: FinanceWidget { let kind = Kind.week }
struct PlanWidget: FinanceWidget { let kind = Kind.plans }
struct ReviewWidget: FinanceWidget { let kind = Kind.review }
struct OverviewWidget: FinanceWidget { let kind = Kind.overview }
@main
struct FinanceWidgets: WidgetBundle {
    var body: some Widget {
        WeekWidget()
        PlanWidget()
        ReviewWidget()
        OverviewWidget()
    }
}
