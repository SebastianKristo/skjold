import SwiftUI
import WidgetKit
import CoreLocation

/// Avstand i meter mellom to punkter (for «er i sonen»).
func famDistance(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D) -> Double {
    CLLocation(latitude: a.latitude, longitude: a.longitude).distance(from: CLLocation(latitude: b.latitude, longitude: b.longitude))
}

/* ---------------- Huskeliste (prompt 17): /api/tasks, delt i familien, sanntid via /api/ws ---------------- */

struct TaskList17: Identifiable, Hashable {
    var id: String
    var name: String
    var color: String
    /// Prompt 21: eier (bruker-id) og navn, og hvem listen er delt med. Tomt fra eldre servere.
    var owner: String = ""
    var ownerName: String = ""
    var memberIds: [String] = []
    var memberNames: [String] = []
    /// `mine` fra serveren. nil = eldre server (alle lister regnes som egne).
    var mineFlag: Bool? = nil
    init(_ o: [String: Any]) {
        id = JS.str(o, "id") ?? UUID().uuidString
        name = JS.str(o, "name") ?? "Liste"
        color = JS.str(o, "color") ?? "#1b1a17"
        let share: TaskListShare21 = TaskListShare21(o)
        owner = share.owner
        ownerName = share.ownerName
        memberIds = share.ids
        memberNames = share.names
        mineFlag = JS.bool(o, "mine")
    }
    init(id: String, name: String, color: String) { self.id = id; self.name = name; self.color = color }
}

struct TaskItem17: Identifiable, Hashable {
    var id: String
    var title: String
    var list: String
    var due: Date?
    var assignee: String?
    var note: String
    var done: Bool
    /// Prompt 37: feltene i detaljarket (TasksDetailSheet.swift). Tomme/standard fra eldre servere.
    var time: String = ""
    var urgent: Bool = false
    var rep: String = "never"
    var early: String = "none"
    var prio: Int = 0
    var flag: Bool = false
    var tags: [String] = []
    var subs: [TaskSub37] = []
    var by: String = ""
    var place: String = ""
    var doneAt: Date? = nil
    /// Prompt 41: beskjeden punktet ble laget fra («Laget med Glimt», TasksGlimt.swift).
    var origin41: TaskOrigin41? = nil
    /// Prompt 44: frist (siste dag, `dl`) og stedets koordinater (`geo` = [lat, lon]), se TasksInfoPage.swift.
    var dl44: Date? = nil
    var geo44: [Double] = []
    init(_ o: [String: Any]) {
        id = JS.str(o, "id") ?? UUID().uuidString
        title = JS.str(o, "title") ?? JS.str(o, "n") ?? ""
        list = JS.str(o, "list") ?? JS.str(o, "l") ?? "hjem"
        due = JS.str(o, "due").flatMap { parseDay($0) }
        assignee = JS.str(o, "assignee") ?? JS.str(o, "who")
        note = JS.str(o, "note") ?? JS.str(o, "notes") ?? ""
        done = JS.bool(o, "done") ?? false
        Tasks37.fill(&self, o)
        origin41 = TaskOrigin41(JS.dict(o, "origin"))
    }
}

struct TaskMember17: Identifiable, Hashable {
    var id: String
    var name: String
    var username: String = ""
    init(_ o: [String: Any]) {
        id = JS.str(o, "id") ?? ""
        name = JS.str(o, "name") ?? JS.str(o, "username") ?? "–"
        username = JS.str(o, "username") ?? ""
    }
    var first: String { name.split(separator: " ").first.map(String.init) ?? name }
}

@MainActor
@Observable
final class TasksModel {
    static let shared = TasksModel()
    var lists: [TaskList17] = [
        TaskList17(id: "hjem", name: "Hjem", color: "#b23a2a"), TaskList17(id: "handel", name: "Handel", color: "#2f6b45"),
        TaskList17(id: "hytta", name: "Hytta", color: "#a8661a"), TaskList17(id: "jobb", name: "Jobb", color: "#2b5d8a"),
    ]
    var items: [TaskItem17] = []
    var members: [TaskMember17] = []
    var loaded = false
    var error: String?

    var openCount: Int { items.filter { !$0.done }.count }

    func color(_ list: String) -> Color { Color(hex: lists.first { $0.id == list }?.color ?? "#1b1a17") }
    func listName(_ list: String) -> String { lists.first { $0.id == list }?.name ?? list }
    func memberName(_ id: String?) -> String? {
        guard let id, !id.isEmpty else { return nil }
        return members.first { $0.id == id }?.first ?? id
    }

    func load(_ store: Store) async {
        do {
            let d = try await store.api.callAt("/api", "GET", "/tasks", timeout: 15)
            let o = JS.obj(d)
            let ls = JS.list(o, "lists").map { TaskList17($0) }
            if !ls.isEmpty { lists = ls }
            items = JS.list(o, "items").map { TaskItem17($0) }
            members = JS.list(o, "members").map { TaskMember17($0) }
            error = nil
            // Prompt 21: eier og deling fra /api/tasks/lists (eldre servere: 404, da beholdes listene over).
            await loadListSharing(store)
        } catch let e as APIError {
            error = e.status == 404 ? "Gjøremål finnes ikke på serveren ennå. Oppdater Skjoldlab." : e.message
        } catch {
            self.error = error.localizedDescription
        }
        loaded = true
        WidgetCenter.shared.reloadTimelines(ofKind: "no.kristo.finanshub.tasks")
    }

    func add(_ title: String, list: String, due: Date?, assignee: String?, _ store: Store) {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { return }
        var body: [String: Any] = ["title": t, "list": list]
        if let due { body["due"] = JS.fmt(due, "yyyy-MM-dd") }
        if let assignee, !assignee.isEmpty { body["assignee"] = assignee }
        Haptics.shared.success()
        Task {
            do {
                _ = try await store.api.callAt("/api", "POST", "/tasks", json: body)
                await self.load(store)
            } catch {
                store.flash("Kunne ikke lagre oppgaven: \(error.localizedDescription)")
            }
        }
    }

    func toggle(_ t: TaskItem17, _ store: Store) {
        if let i = items.firstIndex(where: { $0.id == t.id }) { items[i].done.toggle() }
        Haptics.shared.tick()
        let id = t.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? t.id
        let v = !t.done
        Task {
            _ = try? await store.api.callAt("/api", "PATCH", "/tasks/\(id)", json: ["done": v])
            WidgetCenter.shared.reloadTimelines(ofKind: "no.kristo.finanshub.tasks")
        }
    }

    func update(_ t: TaskItem17, title: String, list: String, due: Date?, assignee: String?, _ store: Store) {
        let id = t.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? t.id
        var body: [String: Any] = ["title": title, "list": list, "due": NSNull(), "assignee": NSNull()]
        if let due { body["due"] = JS.fmt(due, "yyyy-MM-dd") }
        if let assignee, !assignee.isEmpty { body["assignee"] = assignee }
        Task {
            _ = try? await store.api.callAt("/api", "PATCH", "/tasks/\(id)", json: body)
            await self.load(store)
        }
    }

    func delete(_ t: TaskItem17, _ store: Store) {
        items.removeAll { $0.id == t.id }
        let id = t.id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? t.id
        Task {
            _ = try? await store.api.callAt("/api", "DELETE", "/tasks/\(id)")
            WidgetCenter.shared.reloadTimelines(ofKind: "no.kristo.finanshub.tasks")
        }
    }

    func clearDone(_ list: String?, _ store: Store) {
        items.removeAll { $0.done && (list == nil || $0.list == list) }
        var body: [String: Any] = [:]
        if let list { body["list"] = list }
        Task { _ = try? await store.api.callAt("/api", "POST", "/tasks/clear-done", json: body) }
    }

    /// De neste oppgavene (forfalte og i dag først, deretter etter dato).
    var next: [TaskItem17] {
        items.filter { !$0.done }.sorted { a, b in
            (a.due ?? .distantFuture) < (b.due ?? .distantFuture)
        }
    }

    static func dueText(_ d: Date?) -> (String, Bool) {
        guard let d else { return ("", false) }
        let cal = Calendar.current
        let n = cal.dateComponents([.day], from: cal.startOfDay(for: Date()), to: cal.startOfDay(for: d)).day ?? 0
        if n < 0 { return ("Forfalt \(-n) d", true) }
        if n == 0 { return ("I dag", true) }
        if n == 1 { return ("I morgen", false) }
        return (JS.fmt(d, "EEE d. MMM"), false)
    }
}

struct PaperTasksView: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p
    @Environment(\.paperWide) private var wide
    @State private var text = ""
    @State private var editing: TaskItem17?
    /// Prompt 22: valgt liste, frist og person deles med feltet over fanelinjen (TaskDock22).
    @MainActor private var cur: String {
        get { TaskDock22.shared.cur }
        nonmutating set { TaskDock22.shared.cur = newValue }
    }
    @MainActor private var dueDays: Int? {
        get { TaskDock22.shared.dueDays }
        nonmutating set { TaskDock22.shared.dueDays = newValue }
    }
    @MainActor private var who: String {
        get { TaskDock22.shared.who }
        nonmutating set { TaskDock22.shared.who = newValue }
    }
    @FocusState private var focused: Bool
    @MainActor private var m: TasksModel { TasksModel.shared }
    /// Prompt 43: iPad (bred + regular) → 1a med tre kolonner (TasksWide.swift). Split View 1/3 faller tilbake til mobil.
    @Environment(\.horizontalSizeClass) private var hsc43
    private var split43: Bool { wide && hsc43 == .regular }

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
        if split43 {
            Tasks43ListColumn()
                .frame(width: 250)
            Rectangle().fill(p.line).frame(width: 1).padding(.horizontal, 14)
        }
        VStack(alignment: .leading, spacing: 12) {
            if !split43 { listChips }
            // Prompt 41: Glimt deler opp i bakgrunnen (stiplede rader) og ferdig-raden (TasksGlimt.swift).
            Tasks41PendingRows()
            // Prompt 32: Arkivert (TasksArchive.swift) – egen liste, uten «Ny oppgave».
            if cur == Tasks32b.archId {
                Tasks32bArchiveView()
            } else if cur == Tasks41Glimt.madeId {
                // Prompt 41: «Laget med Glimt».
                Tasks41MadeView()
            } else {
            // Prompt 37: infokort for valgt liste (privat/delt + Del/Administrer), TasksLists.swift.
            if let l = m.lists.first(where: { $0.id == cur }) { Task37ListInfo(list: l) }
            // Prompt 22: på telefon ligger feltet fast over fanelinjen (TaskDockField22), ikke øverst.
            // Prompt 45: på iPad ligger feltet nederst i oppgavekolonnen med Glimt-knappen (TasksWide.swift), ikke øverst.
            if wide && !split43 { addField }
            options
            // Prompt 37: Glimt-kortene (like oppgaver, forfalte), TasksGlimt.swift. Prompt 43: på iPad i høyre kolonne.
            if !split43 { Task37GlimtCards(cur: cur) }
            if let e = m.error { PCard { Text(e).font(PF.ui(13)).foregroundStyle(p.lab).fixedSize(horizontal: false, vertical: true) } }
            ForEach(groups, id: \.0) { g in
                HStack {
                    PLabel(text: g.0, color: g.1)
                    Spacer()
                    // Prompt 32: «Arkiver alle» i FERDIG.
                    if g.0 == "Ferdig" {
                        Button { Tasks32b.shared.archiveDone(cur == "alle" ? nil : cur, store) } label: {
                            Text("Arkiver alle").font(PF.ui(12.5, .bold)).foregroundStyle(p.mut)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 4).padding(.top, 2)
                groupCard(g.2)
            }
            if inList.isEmpty && m.loaded {
                Text("Ingen oppgaver i \(curName).").font(PF.ui(14)).foregroundStyle(p.mut).padding(.horizontal, 4).padding(.vertical, 16)
            }
            if inList.contains(where: { $0.done }) {
                Button { m.clearDone(cur == "alle" ? nil : cur, store) } label: {
                    Text("Fjern ferdige").font(PF.ui(13, .semibold)).foregroundStyle(p.mut)
                }
                .buttonStyle(.plain).padding(.leading, 4)
            }
            // Prompt 45: synken med Home Assistant vises ikke i Gjøremål i det hele tatt – den ligger bare i
            // Innstillinger → Moduler → Gjøremål (Settings45.swift, Tasks44SyncPage).
            Text("Widgeten «Gjøremål» på hjemskjermen viser de tre neste oppgavene, og du kan krysse av rett i den.")
                .font(PF.ui(12)).foregroundStyle(p.mut).padding(.horizontal, 4).padding(.top, 6).fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        if split43 {
            Rectangle().fill(p.line).frame(width: 1).padding(.horizontal, 14)
            Tasks43RightColumn(cur: cur)
                .frame(width: 320)
        }
        }
        .task {
            await m.load(store)
            await Tasks32b.shared.load(store)
        }
        // Prompt 37: detaljarket, listearket og Glimt-arket er ark i appen (Tasks37*.swift). Mens et ark er åpent,
        // skjules det dokkede feltet og ✦-knappen (Tasks37UI.anySheet).
        // Prompt 43: på iPad (1a) vises valgt oppgave i høyre kolonne, ikke i et ark.
        .sheet(item: Binding<TaskItem17?>(get: { split43 ? nil : Tasks37UI.shared.detail }, set: { Tasks37UI.shared.detail = $0 })) { (t: TaskItem17) in
            Task37DetailSheet(task: t) { Tasks37UI.shared.detail = nil }
                .environment(\.paper, p)
                .presentationDetents([.large])
                .presentationDragIndicator(.visible)
                .sheetEdge30(p.bg)
        }
        .sheet(isPresented: Binding<Bool>(get: { Tasks37UI.shared.listSheet }, set: { Tasks37UI.shared.listSheet = $0 })) {
            Task37ListSheet(list: Tasks37UI.shared.listEdit) { Tasks37UI.shared.listSheet = false }
                .environment(\.paper, p)
                .presentationDetents([.large])
                .presentationDragIndicator(.visible)
                .sheetEdge30(p.bg)
        }
        // Prompt 44: infosiden i fullskjerm og «Fullfør «X» også?» (TasksSubtasks.swift).
        .tasks44Host(p)
        .sheet(isPresented: Binding<Bool>(get: { Tasks37UI.shared.glimtOpen }, set: { Tasks37UI.shared.glimtOpen = $0 })) {
            Task37GlimtSheet()
                .environment(\.paper, p)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .sheetEdge30(p.bg)
        }
    }

    private var curName: String { cur == "alle" ? "Alle" : m.listName(cur) }

    private var inList: [TaskItem17] { m.items.filter { cur == "alle" || $0.list == cur } }

    private var groups: [(String, Color, [TaskItem17])] {
        let today = Calendar.current.startOfDay(for: Date())
        let open = inList.filter { !$0.done }
        let soon = open.filter { t in t.due.map { Calendar.current.startOfDay(for: $0) <= today } ?? false }
        let later = open.filter { t in !(t.due.map { Calendar.current.startOfDay(for: $0) <= today } ?? false) }
            .sorted { ($0.due ?? .distantFuture) < ($1.due ?? .distantFuture) }
        let done = inList.filter { $0.done }
        var out: [(String, Color, [TaskItem17])] = []
        if !soon.isEmpty { out.append(("I dag og forfalt", p.lab, soon)) }
        if !later.isEmpty { out.append(("Senere", p.mut, later)) }
        if !done.isEmpty { out.append(("Ferdig", p.pos, done)) }
        return out
    }

    private var listChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                // Prompt 43: pillene i valgt rekkefølge (hold inne 0,45 s → «Rekkefølge på lister»), «+ Ny liste» alltid sist.
                ForEach(Tasks43Tabs.shared.sorted(m), id: \.self) { k in
                    tabChip43(k).tasks43Hold()
                }
                Tasks43NewListChip {
                    Haptics.shared.tap()
                    Tasks37UI.shared.listEdit = nil
                    Tasks37UI.shared.listSheet = true
                }
            }
        }
        .sheet(isPresented: Binding<Bool>(get: { Tasks43Tabs.shared.sheet }, set: { Tasks43Tabs.shared.sheet = $0 })) {
            Tasks43OrderSheet()
                .environment(\.paper, p)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
    }

    @ViewBuilder private func tabChip43(_ k: String) -> some View {
        if k == "alle" {
            chip("alle", "Alle", p.ink, m.openCount)
        } else if k == Tasks32b.archId {
            // Prompt 32: «Arkivert · N».
            Tasks32bChip(on: cur == Tasks32b.archId) {
                if Tasks43Tabs.shared.justHeld { return }
                cur = Tasks32b.archId; Haptics.shared.select()
            }
        } else if k == Tasks41Glimt.madeId {
            // Prompt 41: «Laget med Glimt · N» (bare når det finnes beskjeder).
            Tasks41MadeChip()
        } else if let l = m.lists.first(where: { $0.id == k }) {
            chip37(l)
        }
    }

    /// Prompt 37: liste-chip med avatarer for delte lister. Trykk på den aktive chipen åpner listearket.
    private func chip37(_ l: TaskList17) -> some View {
        let n: Int = m.items.filter { $0.list == l.id && !$0.done }.count
        let names: [String] = m.isPrivate37(l) ? [] : l.memberIds.map { (id: String) -> String in m.memberName(id) ?? "?" }
        let on: Bool = cur == l.id
        return Task37ListChip(name: l.name, color: Color(hex: l.color), count: n, avatars: names, on: on) {
            if Tasks43Tabs.shared.justHeld { return }
            Haptics.shared.select()
            if on {
                Tasks37UI.shared.listEdit = l
                Tasks37UI.shared.listSheet = true
            } else {
                cur = l.id
            }
        }
    }

    private func chip(_ id: String, _ name: String, _ c: Color, _ n: Int) -> some View {
        let on = cur == id
        return Button { if Tasks43Tabs.shared.justHeld { return }; cur = id; Haptics.shared.select() } label: {
            HStack(spacing: 8) {
                // Prompt 22: «Alle» har ingen fargeprikk.
                if id != "alle" { Circle().fill(c).frame(width: 9, height: 9) }
                Text(name).font(PF.ui(13, .bold))
                if n > 0 { Text("\(n)").font(PF.ui(12, .semibold)).opacity(0.6) }
            }
            .foregroundStyle(on ? p.bg : p.ink)
            .padding(.horizontal, 14).frame(height: 38)
            .background(on ? p.ink : p.card, in: Capsule())
            .overlay(Capsule().stroke(on ? p.ink : Color.clear, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private var addField: some View {
        HStack(spacing: 8) {
            TextField("Ny oppgave i \(curName)", text: $text)
                .font(PF.ui(15, .medium))
                .padding(.horizontal, 16).frame(height: 48)
                .background(p.card, in: Capsule())
                .focused($focused)
                .submitLabel(.done)
                .onSubmit { add() }
            Button { add() } label: {
                Image(systemName: "plus").font(.dyn51(size: 18, weight: .bold)).foregroundStyle(p.onLab)
                    .frame(width: 48, height: 48).background(p.lab, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Legg til")
            // Prompt 37: Glimt på brett (uten dokket felt).
            Button {
                TaskDock22.shared.text = text
                text = ""
                Tasks37Glimt.shared.open(store)
            } label: {
                Image(systemName: "sparkle").font(.dyn51(size: 18, weight: .bold)).foregroundStyle(p.ink)
                    .frame(width: 48, height: 48).background(p.card, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Glimt · skriv eller spør")
        }
    }

    private var options: some View {
        let dues: [(String, Int?)] = [("I dag", 0), ("I morgen", 1), ("Neste uke", 7), ("Uten dato", nil)]
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(dues, id: \.0) { d in
                    smallChip(d.0, dueDays == d.1) { dueDays = d.1 }
                }
                smallChip("Meg", who.isEmpty) { who = "" }
                ForEach(m.members.filter { $0.id != FamilyModel.shared.meId }) { mem in
                    smallChip(mem.first, who == mem.id) { who = mem.id }
                }
            }
        }
    }

    private func smallChip(_ t: String, _ on: Bool, _ act: @escaping () -> Void) -> some View {
        Button { act(); Haptics.shared.select() } label: {
            // Prompt 22: valgt chip er fylt (blekk-bakgrunn, lys tekst), uvalgt er kortfarge med tynn kant.
            Text(t).font(PF.ui(12.5, .semibold)).foregroundStyle(on ? p.bg : p.ink).padding(.horizontal, 12).frame(height: 32)
                .background(on ? p.ink : p.card, in: Capsule())
                .overlay(Capsule().stroke(on ? p.ink : p.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private func add() {
        let list = cur == "alle" ? (m.lists.first?.id ?? "hjem") : cur
        let due = dueDays.flatMap { Calendar.current.date(byAdding: .day, value: $0, to: Date()) }
        m.add(text, list: list, due: due, assignee: who.isEmpty ? nil : who, store)
        text = ""
    }

    private func groupCard(_ list: [TaskItem17]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(list.enumerated()), id: \.element.id) { i, t in
                if i > 0 { Rectangle().fill(p.line).frame(height: 1) }
                row(t)
                // Prompt 44: deloppgaver innrykket under oppgaven og feltet fra ↳+ (TasksSubtasks.swift).
                Tasks44SubList(t: t)
            }
        }
        .padding(.horizontal, 14).padding(.vertical, 2)
        .background(p.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    private func row(_ t: TaskItem17) -> some View {
        let c = m.color(t.list)
        let dt = TasksModel.dueText(t.due)
        let meta: String = Task37Row.meta(t, dt.0, cur, m)
        return HStack(spacing: 12) {
            Button { m.toggle(t, store) } label: {
                ZStack {
                    RoundedRectangle(cornerRadius: 8, style: .continuous).stroke(c, lineWidth: 2)
                    if t.done {
                        RoundedRectangle(cornerRadius: 8, style: .continuous).fill(c)
                        Image(systemName: "checkmark").font(.dyn51(size: 13, weight: .bold)).foregroundStyle(.white)
                    }
                }
                .frame(width: 26, height: 26)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(t.done ? "Marker som ikke ferdig" : "Fullfør")
            // Prompt 44: trykk åpner infosiden (helside) på telefon; iPad (1a) viser oppgaven i høyre kolonne som før.
            Button { if split43 { Tasks37UI.shared.detail = t } else { Tasks44UI.shared.open(t) } } label: {
                VStack(alignment: .leading, spacing: 2) {
                    // Prompt 37: ⚑ og ! / !! / !!! foran tittelen.
                    Task37Row.title(t, p).lineLimit(2)
                    if !meta.isEmpty { Text(meta).font(PF.ui(12)).foregroundStyle(t.done ? p.mut : (dt.1 ? p.lab : p.mut)) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            // Prompt 44: ↳+ legger til deloppgave rett i lista.
            if !t.done { Tasks44SubButton(t: t) }
            // Prompt 32: arkivikon på fullførte oppgaver.
            if t.done { Tasks32bArchiveButton(t: t) }
        }
        .opacity(t.done ? 0.55 : 1)
        .frame(minHeight: 54)
        .contextMenu {
            Button { Tasks37UI.shared.detail = t } label: { Label("Detaljer", systemImage: "pencil") }
            if t.done { Button { Tasks32b.shared.archive(t, store) } label: { Label("Arkiver", systemImage: "archivebox") } }
            Button(role: .destructive) { m.delete(t, store) } label: { Label("Slett", systemImage: "trash") }
        }
    }
}

/* ---------- Hjem-kortene: Huskeliste, Posisjon og Bolig ---------- */

/// «HUSKELISTE · N IGJEN» med de tre neste oppgavene og avkrysning.
struct PaperTasksCard: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p
    @MainActor private var m: TasksModel { TasksModel.shared }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                PLabel(text: "Gjøremål · \(m.openCount) igjen")
                Spacer()
                Button { store.paperGo("huske") } label: { Text("alle ›").font(PF.ui(12)).foregroundStyle(p.mut) }.buttonStyle(.plain)
            }
            let top = Array(m.next.prefix(3))
            if top.isEmpty {
                Text(m.loaded ? "Alt er gjort." : "Henter …").font(PF.ui(14)).foregroundStyle(p.mut)
            }
            ForEach(top) { t in
                HStack(spacing: 10) {
                    Button { m.toggle(t, store) } label: {
                        RoundedRectangle(cornerRadius: 7, style: .continuous).stroke(m.color(t.list), lineWidth: 2).frame(width: 22, height: 22)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Fullfør \(t.title)")
                    Text(t.title).font(PF.ui(14.5, .semibold)).foregroundStyle(p.ink).lineLimit(1)
                    Spacer(minLength: 4)
                    let dt = TasksModel.dueText(t.due)
                    Text(dt.0).font(PF.ui(12)).foregroundStyle(dt.1 ? p.lab : p.mut)
                }
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(p.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .onTapGesture { store.paperGo("huske") }
        .accessibilityAddTraits(.isButton)
        .task { if !m.loaded { await m.load(store) } }
    }
}

// «POSISJON · FAMILIE»-kortet (PaperFamilyCard) ligger i Positions20.swift (prompt 20).

/// «BOLIG»: brukt mot budsjett denne måneden, ting til gjennomgang og neste faste utgift (åpner Boliger).
struct PaperHomeBoligCard: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p

    var body: some View {
        Button { store.paperFinGo("boliger") } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline) {
                    PLabel(text: "Bolig")
                    Spacer()
                    Text("Boliger ›").font(PF.ui(12)).foregroundStyle(p.mut)
                }
                if let f = store.folders?.first {
                    Text(f.name).font(PF.serif(20, medium: true)).foregroundStyle(p.ink).lineLimit(1)
                    HStack(spacing: 14) {
                        stat("I år", f.yearTotal.map { kr($0) } ?? "–")
                        stat("Til gjennomgang", "\(store.boot?.reviewCount ?? 0)")
                        if let u = f.upcoming?.first { stat("Neste", "\(u.title ?? "") · \(kr(u.amount ?? 0))") }
                    }
                } else {
                    Text("Ingen boliger ennå. Legg til en bolig i Økonomi → Boliger.").font(PF.ui(13.5)).foregroundStyle(p.mut).fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(p.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
        .buttonStyle(.plain)
        .task { if store.folders == nil { await store.loadBoligerList() } }
    }

    private func stat(_ k: String, _ v: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(k.uppercased()).font(PF.mono(9.5)).tracking(1).foregroundStyle(p.mut)
            Text(v).font(PF.ui(13.5, .semibold)).foregroundStyle(p.ink).lineLimit(1)
        }
    }

    private func kr(_ v: Double) -> String { "\(n0(v)) kr" }
}

/* ---------- Sporing: velg flere, arkiv og bulk-handlinger ---------- */

/// Hold inne en pakke for å velge den. Menyen har Velg alle, Arkiver (Gjenopprett i Arkiv) og Slett (bekreftes).
@MainActor
@Observable
final class TrackSelect {
    static let shared = TrackSelect()
    var ids: Set<String> = []
    var active = false
    var confirmDelete = false
    var archived: [Shipment] = []
    var archivedLoaded = false

    func start(_ id: String) {
        active = true
        ids = [id]
        confirmDelete = false
        Haptics.shared.tick()
    }

    func toggle(_ id: String) {
        if ids.contains(id) { ids.remove(id) } else { ids.insert(id) }
        if ids.isEmpty { active = false }
        confirmDelete = false
        Haptics.shared.select()
    }

    func end() {
        active = false
        ids = []
        confirmDelete = false
    }

    func loadArchived(_ store: Store) async {
        guard let d = try? await store.api.callAt("/api", "GET", "/tracking?archived=1", timeout: 15) else { archivedLoaded = true; return }
        archived = TrackingData.parse(d).items.filter { $0.archived }
        archivedLoaded = true
    }

    /// POST /api/tracking/bulk {ids, action: archive | unarchive | delete}.
    func run(_ action: String, _ store: Store) {
        let list = Array(ids)
        guard !list.isEmpty else { return }
        if action == "delete" && !confirmDelete { confirmDelete = true; Haptics.shared.tick(); return }
        let n = list.count
        end()
        Task {
            do {
                _ = try await store.api.callAt("/api", "POST", "/tracking/bulk", json: ["ids": list, "action": action])
                let word = action == "delete" ? "slettet" : action == "archive" ? "arkivert" : "hentet tilbake"
                store.flash("\(n) \(n == 1 ? "sending" : "sendinger") \(word)")
                Haptics.shared.success()
            } catch {
                store.flash("Kunne ikke endre sendingene: \(error.localizedDescription)")
            }
            try? await store.loadTracking()
            await self.loadArchived(store)
        }
    }
}

/// Linjen øverst når pakker er valgt.
struct TrackSelectBar: View {
    @Environment(Store.self) private var store
    @Environment(\.paper) private var p
    let all: [Shipment]
    let inArchive: Bool
    @MainActor private var sel: TrackSelect { TrackSelect.shared }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("\(sel.ids.count) valgt").font(PF.ui(14, .bold)).foregroundStyle(p.bg)
                Spacer()
                Button { sel.ids = Set(all.map(\.id)); Haptics.shared.select() } label: {
                    Text("Velg alle").font(PF.ui(13, .semibold)).foregroundStyle(p.bg)
                }
                .buttonStyle(.plain)
                Button { sel.end() } label: {
                    Text("Ferdig").font(PF.ui(13, .bold)).foregroundStyle(p.ink).padding(.horizontal, 12).frame(height: 30).background(p.bg, in: Capsule())
                }
                .buttonStyle(.plain)
            }
            HStack(spacing: 8) {
                Button { sel.run(inArchive ? "unarchive" : "archive", store) } label: {
                    Text(inArchive ? "Gjenopprett" : "Arkiver").font(PF.ui(13.5, .bold)).foregroundStyle(p.ink)
                        .frame(maxWidth: .infinity, minHeight: 38).background(p.bg, in: Capsule())
                }
                .buttonStyle(.plain)
                Button { sel.run("delete", store) } label: {
                    Text(sel.confirmDelete ? "Trykk igjen for å slette" : "Slett").font(PF.ui(13.5, .bold)).foregroundStyle(p.onLab)
                        .frame(maxWidth: .infinity, minHeight: 38).background(p.lab, in: Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(14)
        .background(p.ink, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}
