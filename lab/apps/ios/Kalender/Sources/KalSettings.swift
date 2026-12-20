import SwiftUI
import UIKit
import WidgetKit

struct KalSegOpt35: Identifiable, Hashable {
    let id: String
    let name: String
}

struct KalSettings35View: View {
    @Environment(\.kal) private var t
    @MainActor private var s: KalStore { KalStore.shared }

    @State private var confirmLogout = false
    @State private var query = ""
    @AppStorage("kal.monthAgenda") private var agenda = false

    private enum Topic: String, CaseIterable {
        case account = "Konto og sikkerhet profil server enheter logg ut QR passord"
        case connections = "Kontoer og synk Google Outlook iCloud Home Assistant"
        case calendars = "Kalendere farger legg til abonnement"
        case display = "Visning og utseende tema lys mørk ukenummer vær iPad uke måned tidslinje dagsplan dagsliste åpne i"
        case defaults = "Nye hendelser standardkalender varighet standardvarsel"
        case alerts = "Varsler påminnelser reisetid bursdager studiefrister testvarsel"
        case widgets = "Widgeter widgets hjemskjerm"
        case subjects = "Fagfarger skole studie"
        case glimt = "Glimt stemme brief"
        case about = "Om Kalender versjon nyheter oppdatering personvern"
    }

    private var results: Set<Topic> {
        let terms = query.split(whereSeparator: { $0.isWhitespace })
        return Set(Topic.allCases.filter { topic in
            if topic == .widgets && KalEmbed84.on { return false }
            return terms.allSatisfy { topic.rawValue.localizedStandardContains(String($0)) }
        })
    }

    var body: some View {
        KalSrv47Host {
            NavigationStack {
                page("Innstillinger") {
                    let found = results
                    if found.isEmpty {
                        ContentUnavailableView.search(text: query).listRowBackground(Color.clear)
                    }
                    if found.contains(.account) {
                        Button { s.settingsAccountOpen = true } label: {
                            HStack {
                                profile
                                Spacer()
                                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(t.mut2)
                                    .accessibilityHidden(true)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                            .listRowBackground(t.card)
                    }
                    Section("Kalender") {
                        if found.contains(.display) {
                            NavigationLink {
                                page("Visning og utseende") { display }
                            } label: {
                                LabeledContent {
                                    Text(themeName)
                                } label: { Label("Visning og utseende", systemImage: "paintpalette") }
                            }
                        }
                        if found.contains(.defaults) {
                            NavigationLink {
                                page("Nye hendelser") {
                                    Section("Standardvalg") {
                                        KalDefCal46Row()
                                        defaultChoices
                                    }.listRowBackground(t.card)
                                }
                            } label: {
                                LabeledContent {
                                    Text(String(s.defDur) + " min")
                                } label: { Label("Nye hendelser", systemImage: "calendar.badge.plus") }
                            }
                        }
                        if found.contains(.alerts) {
                            NavigationLink {
                                page("Varsler") {
                                    Section {
                                        KalTestRow41()
                                        notifications
                                    }.listRowBackground(t.card)
                                }
                            } label: { Label("Varsler", systemImage: "bell.badge") }
                        }
                    }.listRowBackground(t.card)
                    Section("Kalendere og kontoer") {
                        if found.contains(.calendars) {
                            action("Kalendere", "calendar", s.openCals39, detail: calendarCount)
                        }
                        if found.contains(.connections) {
                            action("Kontoer og synk", "arrow.triangle.2.circlepath", s.openAccounts)
                        }
                        if found.contains(.subjects) {
                            NavigationLink {
                                page("Fagfarger") { KalFagSettings37().listRowBackground(t.card) }
                            } label: { Label("Fagfarger", systemImage: "graduationcap") }
                        }
                    }.listRowBackground(t.card)
                    Section {
                        if found.contains(.glimt) { action("Glimt", "sparkles", s.openGlimtSettings) }
                        if found.contains(.widgets) {
                            if !KalEmbed84.on {
                                NavigationLink {
                                    page("Widgeter") { KalWSettings70().listRowBackground(t.card) }
                                } label: { Label("Widgeter", systemImage: "rectangle.grid.2x2") }
                            }
                        }
                        if found.contains(.about) {
                            NavigationLink { about } label: { Label("Om Kalender", systemImage: "info.circle") }
                        }
                    }.listRowBackground(t.card)
                }
                .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Søk i innstillinger")
                .navigationDestination(isPresented: Binding(get: { s.settingsAccountOpen }, set: { s.settingsAccountOpen = $0 })) {
                    account
                }
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Ferdig", action: close)
                    }
                }
                .simultaneousGesture(DragGesture(minimumDistance: 24).onEnded { v in
                    if v.startLocation.x < 40 && v.translation.width > 80 && abs(v.translation.width) > abs(v.translation.height) { close() }
                })
                .task { if !s.settingsAccountOpen { await KalSec51Model.shared.loadPending() } }
            }
            .tint(t.acc)
        }
    }

    @ViewBuilder private var defaultChoices: some View {
        choice("Varighet", "clock", String(s.defDur),
               [("30","30 min"), ("60","1 t"), ("90","1,5 t"), ("120","2 t")]) { value in
            guard let minutes = Int(value) else { return }
            s.defDur = minutes
            s.savePrefs(["defaultDuration": minutes])
        }
        choice("Standardvarsel", "bell", String(s.defRemRaw),
               KalD.remOptions.map { (String($0.0 ?? -1), $0.1) }) { value in
            guard let minutes = Int(value) else { return }
            s.defRemRaw = minutes
            s.savePrefs(["defaultReminder": KalCalAPI35.remToServer(minutes)])
        }
    }

    private func page<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        List { content() }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(t.bg.ignoresSafeArea())
            .buttonStyle(.borderless)
            .navigationTitle(title)
    }

    private var calendarCount: String {
        let visible = s.cals.uniqueIds().filter { $0.inMenu }
        return visible.isEmpty ? "" : "\(visible.filter { $0.on }.count) av \(visible.count) på"
    }

    private var themeName: String {
        switch s.theme {
        case "light": return "Lys"
        case "dark": return "Mørk"
        default: return "System"
        }
    }

    private var profile: some View {
        let name = s.userName.isEmpty ? "Skjoldlab" : s.userName
        let initials = name.split(separator: " ").prefix(2).map { $0.prefix(1) }.joined().uppercased()
        let count = KalSec51Model.shared.pending.count
        return HStack(spacing: 14) {
            Text(initials).font(.title3.bold()).foregroundStyle(t.acc)
                .frame(width: 54, height: 54).background(t.acc.opacity(0.12), in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(name).font(.headline).foregroundStyle(t.ink)
                Text("Konto og sikkerhet").font(.subheadline).foregroundStyle(t.mut)
                if count > 0 {
                    Text(count == 1 ? "Én enhet venter" : "\(count) enheter venter").font(.footnote.bold()).foregroundStyle(t.acc)
                }
                if !s.lastError.isEmpty {
                    Text("Kunne ikke oppdatere").font(.footnote.bold()).foregroundStyle(t.acc)
                }
            }
        }.padding(.vertical, 6)
    }

    private func action(_ title: String, _ icon: String, _ perform: @escaping () -> Void, detail: String = "") -> some View {
        Button(action: perform) {
            HStack {
                Label(title, systemImage: icon).foregroundStyle(t.ink, t.acc)
                Spacer()
                if !detail.isEmpty { Text(detail).foregroundStyle(t.mut).font(.subheadline) }
                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(t.mut2).accessibilityHidden(true)
            }.frame(minHeight: 44).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private func choice(_ title: String, _ icon: String, _ selected: String,
                        _ options: [(String, String)], set: @escaping (String) -> Void) -> some View {
        Picker(selection: Binding(get: { selected }, set: set)) {
            ForEach(options, id: \.0) { item in Text(item.1).tag(item.0) }
        } label: { Label(title, systemImage: icon) }
        .pickerStyle(.menu)
    }

    private var display: some View {
        Group {
            Section("Utseende") {
                choice("Tema", "paintpalette", s.theme, [("system","System"), ("light","Lys"), ("dark","Mørk")]) {
                    s.theme = $0
                    s.savePrefs(["theme": $0])
                }
                if KalPad42Model.isPad { KalWideSettings43() }
            }
            Section("Kalendervisning") {
                choice("Åpne i", "calendar", s.openView,
                       [("mnd","Måned"), ("uke","Uke"), ("3d","3 dager"), ("dag","Dag"), ("liste","Liste")]) {
                    s.openView = $0
                    s.savePrefs(["openView": $0])
                }
                choice("Uken starter", "arrow.right.to.line", s.weekStart, [("mon","Mandag"), ("sun","Søndag")]) {
                    s.weekStart = $0
                    s.savePrefs(["weekStart": $0])
                }
                choice("Tidslinjen starter", "clock", s.tlStart, [("now","Nå"), ("06","06:00"), ("08","08:00")]) {
                    s.tlStart = $0
                    s.savePrefs(["timelineStart": $0])
                }
                Toggle(isOn: $agenda) { Label("Dagsplan i månedsvisningen", systemImage: "list.bullet.below.rectangle") }
                Toggle(isOn: Binding(get: { s.showWeeks }, set: {
                    s.showWeeks = $0
                    s.savePrefs(["weekNumbers": $0])
                })) { Label("Ukenummer", systemImage: "number") }
                Toggle(isOn: Binding(get: { s.showWx }, set: {
                    s.showWx = $0
                    s.savePrefs(["weather": $0])
                })) { Label("Vær i Oslo", systemImage: "cloud.sun") }
            }
        }.listRowBackground(t.card)
    }

    private var account: some View {
        page("Konto og sikkerhet") {
            Section("Konto") {
                Text(accountText).font(.subheadline)
                if !s.lastError.isEmpty { Text(s.lastError).foregroundStyle(t.acc) }
                Button("Oppdater") { Task { await s.load(force: true) } }.disabled(s.loading)
                action("Server", "server.rack", { KalSrv47Model.shared.sheetOpen = true }, detail: KalServer41.summary())
            }.listRowBackground(t.card)
            Section("Enheter") {
                KalSec51Section()
                KalQRScan46Row()
            }.listRowBackground(t.card)
            Section {
                Button("Logg ut", role: .destructive) { confirmLogout = true }
                    .confirmationDialog("Logg ut av Kalender?", isPresented: $confirmLogout, titleVisibility: .visible) {
                        Button("Logg ut", role: .destructive) {
                            s.settingsOpen = false
                            s.drawerOpen = false
                            s.logout()
                        }
                        Button("Avbryt", role: .cancel) {}
                    }
            }.listRowBackground(t.card)
        }
    }

    private var about: some View {
        page("Om Kalender") {
            Section {
                KalBear(size: 86).frame(maxWidth: .infinity)
                Text(KalUpdateInfo43.versionText).font(.headline)
                Text("Kalenderdata lagres på hjemmeserveren din. Appen beholder en lokal kopi for bruk uten nett.")
                    .font(.subheadline).foregroundStyle(t.mut)
                if !KalEmbed84.on { KalUpdateInfo43() }
            }.listRowBackground(t.card)
            Section("Nyheter") {
                Button("Nytt i denne versjonen") { Task { await KalSec51Model.shared.loadWhatsNew(force: true) } }
                Button("Alle nyheter") { HvaErNyttVisning.shared.visAlle() }
            }.listRowBackground(t.card)
        }
    }

    private func close() {
        KalHaptic.tap()
        withAnimation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.28)) { s.settingsOpen = false }
    }

    private var notifications: some View {
        VStack(spacing: 0) {
            KalOptionRow(title: "Bursdager", sub: "Varsel kl. 09:00 samme dag", on: s.nBd) {
                s.nBd.toggle()
                s.rebuild()
                s.savePrefs(["notifyBirthdays": s.nBd])
            }
            KalOptionRow(title: "Studiefrister", sub: "3 dager og 1 dag før", on: s.nFr) {
                s.nFr.toggle()
                s.rebuild()
                s.savePrefs(["notifyDeadlines": s.nFr])
            }
            // Prompt 42: trekk fra Finans → Abonnementer (Av · Dagen før · Prøveperioder og årlige).
            KalAbNotifyRow42()
            KalOptionRow(title: "Glimt-brief", sub: "Morgen og kveld (velg i Glimt)", on: s.nBrief) {
                s.nBrief.toggle()
                s.savePrefs(["notifyBrief": s.nBrief])
            }
            KalOptionRow(title: "Reisetid", sub: "Varsle når du må dra, basert på sted", on: s.nTv) {
                s.nTv.toggle()
                s.savePrefs(["travelTime": s.nTv])
            }
        }
        .overlay(alignment: .top) { Rectangle().fill(t.line2).frame(height: 1) }
    }

    private var accountText: String {
        let who: String = s.userName.isEmpty ? "Skjoldlab" : s.userName
        let via: String = KalGroup.via == "homelab" ? " via Skjoldlab-appen" : ""
        var out: String = "Logget inn som " + who + via + "."
        if let u = s.updated {
            out += " Oppdatert " + u.formatted(date: .abbreviated, time: .shortened) + "."
        }
        if !KalGroup.linked { out += " App Group mangler i signeringen, så widgetene får ikke data." }
        return out
    }
}

/// Segmentvelger i pillestil (valgt = kort med skygge).
struct KalSegment35: View {
    @Environment(\.kal) private var t
    let options: [KalSegOpt35]
    let selected: String
    let choose: (String) -> Void

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options) { (o: KalSegOpt35) in
                Button(action: {
                    KalHaptic.tap()
                    choose(o.id)
                }) {
                    Text(o.name).font(KalFont.ui(12.5, .bold)).lineLimit(1).minimumScaleFactor(0.75)
                        .foregroundStyle(selected == o.id ? t.ink : t.mut)
                        .frame(maxWidth: .infinity).frame(height: 32)
                        .background(pill(o.id))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(o.name)
                .accessibilityAddTraits(selected == o.id ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Capsule().fill(t.chip))
    }

    @ViewBuilder private func pill(_ id: String) -> some View {
        if selected == id {
            Capsule().fill(t.card).shadow(color: Color.black.opacity(0.16), radius: 1.5, y: 1)
        } else {
            Capsule().fill(Color.clear)
        }
    }
}

/// Rad i GENERELT: tittel, undertekst og segmenter.
struct KalSegRow35: View {
    @Environment(\.kal) private var t
    let title: String
    let sub: String
    let options: [KalSegOpt35]
    let selected: String
    let choose: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(KalFont.ui(14.5, .bold)).foregroundStyle(t.ink)
                if !sub.isEmpty { Text(sub).font(KalFont.ui(12)).foregroundStyle(t.mut) }
            }
            KalSegment35(options: options, selected: selected, choose: choose)
        }
        .padding(.vertical, 11)
        .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
    }
}

/// Rad med bryter (VISNING, VARSLER).
struct KalOptionRow: View {
    @Environment(\.kal) private var t
    let title: String
    let sub: String
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button(action: {
            KalHaptic.tap()
            action()
        }) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(KalFont.ui(14.5, .bold)).foregroundStyle(t.ink)
                    Text(sub).font(KalFont.ui(12)).foregroundStyle(t.mut)
                }
                Spacer()
                KalToggle(on: on)
            }
            .padding(.vertical, 11)
            .contentShape(Rectangle())
            .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title + (on ? ", på" : ", av"))
    }
}

/// Rad med › (GLIMT OG KONTO).
struct KalLinkRow35: View {
    @Environment(\.kal) private var t
    let title: String
    let sub: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(KalFont.ui(14.5, .bold)).foregroundStyle(t.ink)
                    Text(sub).font(KalFont.ui(12)).foregroundStyle(t.mut)
                }
                Spacer()
                Image(systemName: "chevron.right").font(KalFont.ui(13, .semibold)).accessibilityHidden(true).foregroundStyle(t.mut)
            }
            .padding(.vertical, 11)
            .contentShape(Rectangle())
            .overlay(alignment: .bottom) { Rectangle().fill(t.line2).frame(height: 1) }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
    }
}

/// Prompt 47: arket Innstillinger → Server (egen visning, så KalSettings35View ikke trenger å observere modellen).
struct KalSrv47Host<Content: View>: View {
    @Environment(\.kal) private var t
    @Bindable private var m: KalSrv47Model = KalSrv47Model.shared
    @ViewBuilder let content: () -> Content

    var body: some View {
        content()
            .sheet(isPresented: $m.sheetOpen) {
                KalSrv47Sheet().environment(\.kal, t)
            }
    }
}
