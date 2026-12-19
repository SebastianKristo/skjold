import SwiftUI

/* ---------------- Prompt 33: Kalender – toppfeltet og visningsvelgeren ---------------- */
// Visningsmeny og raske handlinger øverst. Trykk på periodetittelen for å zoome ut.

struct KalHead {
    let kicker: String
    let title: String
    let inToday: Bool
    let nav: Bool
}

enum KalHeadText {
    static func range(_ a: Date, _ b: Date) -> String {
        if KalD.month(a) == KalD.month(b) {
            return String(KalD.dayOfMonth(a)) + ".–" + String(KalD.dayOfMonth(b)) + ". " + KalD.monthsShort[KalD.month(b) - 1]
        }
        return String(KalD.dayOfMonth(a)) + ". " + KalD.monthsShort[KalD.month(a) - 1] + "–" + String(KalD.dayOfMonth(b)) + ". " + KalD.monthsShort[KalD.month(b) - 1]
    }

    @MainActor static func make(_ s: KalStore) -> KalHead {
        let A: Date = KalD.date(s.anchor)
        let T: Date = KalD.today()
        let wk: Int = KalD.isoWeek(A)
        switch s.view {
        case "mnd":
            let same: Bool = KalD.month(A) == KalD.month(T) && KalD.year(A) == KalD.year(T)
            return KalHead(kicker: String(KalD.year(A)), title: KalD.cap(KalD.months[KalD.month(A) - 1]), inToday: same, nav: true)
        case "uke":
            // Prompt 35: «Uken starter» (mandag/søndag).
            let m0: Date = KalWeek35.start(A)
            let inT: Bool = KalD.key(KalWeek35.start(T)) == KalD.key(m0)
            return KalHead(kicker: "UKE " + String(KalWeek35.weekNo(m0)) + " · " + String(KalD.year(m0)), title: range(m0, KalD.add(m0, 6)), inToday: inT, nav: true)
        case "3d":
            let inT: Bool = T >= A && T <= KalD.add(A, 2)
            return KalHead(kicker: "UKE " + String(wk), title: range(A, KalD.add(A, 2)), inToday: inT, nav: true)
        case "dag":
            let k: String = KalD.weekdays[KalD.wd(A)].uppercased() + " · UKE " + String(wk)
            let title: String = String(KalD.dayOfMonth(A)) + ". " + KalD.months[KalD.month(A) - 1]
            return KalHead(kicker: k, title: title, inToday: s.anchor == KalD.todayKey(), nav: true)
        case "ar":
            return KalHead(kicker: "ÅR", title: String(KalD.year(A)), inToday: KalD.year(A) == KalD.year(T), nav: true)
        default:
            return KalHead(kicker: "NESTE 6 UKER", title: "Agenda", inToday: true, nav: false)
        }
    }
}

struct KalHeader: View {
    @Environment(\.kal) private var t
    @MainActor private var s: KalStore { KalStore.shared }

    var body: some View {
        let h = KalHeadText.make(s)
        VStack(spacing: 4) {
            HStack(spacing: 4) {
                KalRoundIcon(name: "sidebar.left", label: "Meny") { s.drawerOpen = true }
                KalViewMenu()
                Spacer(minLength: 0)
                Button("I dag") {
                    s.goToday()
                    Task { await s.load() }
                }
                .font(.subheadline.bold()).foregroundStyle(t.acc).frame(minHeight: 44)
                .padding(.horizontal, 6)
                KalRoundIcon(name: "magnifyingglass", label: "Søk") { KalPad42Keys.openSearch() }
                KalRoundIcon(name: "gearshape", label: "Innstillinger") { s.settingsOpen = true }
            }
            HStack(spacing: 0) {
                Button(action: { s.zoomOut() }) {
                    VStack(alignment: .leading, spacing: 1) {
                        HStack(spacing: 6) {
                            Text(h.kicker).font(KalFont.mono(11)).tracking(1).foregroundStyle(t.acc)
                            if s.syncing44 { KalSyncing44() }
                        }
                        Text(h.title).font(KalFont.serif(34)).foregroundStyle(t.ink)
                            .lineLimit(1).minimumScaleFactor(0.65)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel(h.title + ", zoom ut")
                if h.nav {
                    KalRoundIcon(name: "chevron.left", label: "Forrige") { s.step(-1) }
                    KalRoundIcon(name: "chevron.right", label: "Neste") { s.step(1) }
                }
            }.padding(.leading, 7)
        }
        .padding(.horizontal, 12).padding(.bottom, 8)
    }
}

struct KalViewMenu: View {
    @Environment(\.kal) private var t
    @MainActor private var s: KalStore { KalStore.shared }
    @AppStorage("kal.monthAgenda") private var agenda = true

    private func name(_ item: KalViewOpt) -> String {
        switch item.id {
        case "mnd": return "Måned"
        case "3d": return "3 dager"
        case "liste": return "Agenda"
        default: return item.name
        }
    }

    var body: some View {
        Menu {
            Picker("Visning", selection: Binding(get: { s.view }, set: { s.go(view: $0) })) {
                ForEach(KalViewPicker.views) { item in
                    Text(name(item)).tag(item.id)
                }
            }
            if s.view == "mnd" {
                Toggle("Dagsliste under måneden", isOn: $agenda)
            }
            Button { s.overviewOpen = true } label: { Label("Oversikt", systemImage: "square.grid.2x2") }
        } label: {
            HStack(spacing: 6) {
                Text(KalViewPicker.views.first(where: { $0.id == s.view }).map(name) ?? "Måned")
                    .font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.8)
                Image(systemName: "chevron.down").font(.caption.bold())
            }.foregroundStyle(t.ink).padding(.horizontal, 12).frame(height: 34)
                .background(t.chip, in: Capsule()).frame(minHeight: 44)
        }
    }
}

struct KalBear: View {
    let size: CGFloat
    private static let artwork = Bundle.main.path(forResource: "KalenderBamse", ofType: "png")
        .flatMap { UIImage(contentsOfFile: $0) }

    var body: some View {
        if let artwork = Self.artwork {
            Image(uiImage: artwork).renderingMode(.original).resizable().scaledToFit()
                .frame(width: size, height: size).accessibilityHidden(true)
        }
    }
}

/// Rund ikonknapp (34 pt, treffflate 44).
struct KalRoundIcon: View {
    @Environment(\.kal) private var t
    let name: String
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: name).font(.system(size: 14, weight: .bold))
                .foregroundStyle(t.ink)
                .frame(width: 34, height: 34)
                .background(Circle().fill(t.chip))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

struct KalViewOpt: Identifiable, Hashable {
    let id: String
    let name: String
}

struct KalViewPicker: View {
    @Environment(\.kal) private var t
    @MainActor private var s: KalStore { KalStore.shared }
    /// Fase 6: kortnavnene og rekkefølgen fra kalendervisningene i modullisten (kalender.undersider, test/ios-moduler.test.js).
    static let views: [KalViewOpt] = [KalViewOpt(id: "ar", name: "År"), KalViewOpt(id: "mnd", name: "Mnd"), KalViewOpt(id: "uke", name: "Uke"),
                                      KalViewOpt(id: "3d", name: "3 d"), KalViewOpt(id: "dag", name: "Dag"), KalViewOpt(id: "liste", name: "Liste")]

    var body: some View {
        HStack(spacing: 2) {
            ForEach(KalViewPicker.views) { (v: KalViewOpt) in
                Button(action: { s.drawerOpen = false; s.go(view: v.id) }) {
                    Text(v.name).font(KalFont.ui(12.5, .bold))
                        .foregroundStyle(s.view == v.id ? t.ink : t.mut)
                        .frame(maxWidth: .infinity)
                        .frame(height: 32)
                        .background(pill(v.id))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(v.name)
                .accessibilityAddTraits(s.view == v.id ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Capsule().fill(t.chip))
    }

    @ViewBuilder private func pill(_ id: String) -> some View {
        if s.view == id {
            Capsule().fill(t.card).shadow(color: Color.black.opacity(0.14), radius: 1.5, y: 1)
        } else {
            Capsule().fill(Color.clear)
        }
    }
}

/// Prompt 35: «I dag» er en pille (ikke en ikonknapp): ingen fast bredde, nowrap, 34 høy, padding 0 13, radius 17, mørk med lys tekst.
struct KalTodayPill35: View {
    @Environment(\.kal) private var t
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text("I dag")
                .font(KalFont.ui(12.5, .bold))
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(t.bg)
                .padding(.horizontal, 13)
                .frame(height: 34)
                .background(Capsule().fill(t.ink))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .fixedSize()
        .accessibilityLabel("I dag")
    }
}
