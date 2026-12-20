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
                KalTodayPill35 {
                    s.goToday()
                    Task { await s.load() }
                }
                KalRoundIcon(name: "magnifyingglass", label: "Søk") { KalPad42Keys.openSearch() }
                KalCloudProfile()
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
    @AppStorage("kal.monthAgenda") private var agenda = false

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
                Toggle("Dagsplan i månedsvisningen", isOn: $agenda)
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

/// Felles knapp for iPhone og iPad med 44 punkters trykkflate.
struct KalTodayPill35: View {
    @Environment(\.kal) private var t
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text("I dag")
                .font(KalFont.ui(14, .bold))
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(.white)
                .padding(.horizontal, 11)
                .frame(height: 34)
                .background(RoundedRectangle(cornerRadius: 13).fill(t.red.gradient))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .fixedSize()
        .accessibilityLabel("I dag")
    }
}

struct KalCloudProfile: View {
    @Environment(\.kal) private var t
    @State private var photo: UIImage?
    @State private var showing = false
    @State private var apps = false
    @State private var expanded = false
    @State private var unavailable = false
    @Environment(\.openURL) private var openURL
    private let ring = [DS.SkjoldKonto.ringCloud, DS.SkjoldKonto.ringBilder, DS.SkjoldKonto.ringMedia, DS.SkjoldKonto.ringSkriv, DS.SkjoldKonto.ringNotat]
    private var name: String { KalStore.shared.userName }
    private var initials: String {
        let parts = name.split(whereSeparator: { $0.isWhitespace })
        return [parts.first, parts.count > 1 ? parts.last : nil].compactMap { $0?.first }.map(String.init).joined().uppercased()
    }

    private func avatar(_ size: CGFloat) -> some View {
        ZStack {
            if let photo {
                Image(uiImage: photo).resizable().scaledToFill()
            } else {
                Circle().fill(t.chip)
                if initials.isEmpty {
                    Image(systemName: "person.fill").foregroundStyle(t.mut)
                } else {
                    Text(initials).font(.system(size: size * 0.39, weight: .semibold)).foregroundStyle(t.ink)
                }
            }
        }
        .frame(width: size, height: size).clipShape(Circle()).padding(3)
        .overlay {
            ForEach(0..<5, id: \.self) { i in
                Circle().trim(from: CGFloat(i) / 5 + 0.008, to: CGFloat(i + 1) / 5 - 0.008)
                    .stroke(ring[i], lineWidth: 2).padding(1).rotationEffect(.degrees(-126))
            }
        }
    }

    private func row(_ title: String, _ symbol: String, _ action: @escaping () -> Void) -> some View {
        Button { showing = false; action() } label: {
            HStack(spacing: 12) {
                if symbol == "sparkles" { KalSpark(size: 22) }
                else { Image(systemName: symbol).foregroundStyle(t.ink).frame(width: 24) }
                Text(title).font(.body.weight(.medium))
                Spacer()
            }.padding(.horizontal, 18).frame(minHeight: 56).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    var body: some View {
        Button { apps = true; showing = true } label: {
            VStack(spacing: 4) {
                ForEach(0..<3, id: \.self) { _ in
                    HStack(spacing: 4) {
                        ForEach(0..<3, id: \.self) { _ in Circle().frame(width: 3, height: 3) }
                    }
                }
            }.foregroundStyle(t.ink).frame(width: 44, height: 44).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel("Skjold-apper")
        Button { apps = false; expanded = false; showing = true } label: {
            avatar(28).frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Skjold Cloud-profil, " + name)
        .task(id: name) {
            photo = nil
            guard KalGroup.token != nil,
                  let data = try? await KalNet.get("/api/me/avatar?v=" + UUID().uuidString, timeout: 10),
                  !Task.isCancelled else { return }
            photo = UIImage(data: data)
        }
        .fullScreenCover(isPresented: $showing) {
            ZStack {
                Color.black.opacity(0.4).ignoresSafeArea().onTapGesture { showing = false }
                ScrollView {
                    VStack(spacing: 12) {
                        HStack {
                            if apps { Text("Skjold-apper").font(.headline) }
                            Spacer()
                            Button { showing = false } label: {
                                Image(systemName: "xmark").frame(width: 44, height: 44)
                            }.accessibilityLabel("Lukk")
                        }
                        if apps {
                            VStack(spacing: 0) {
                                ForEach(["Bilder", "Drive", "Media", "Notat", "Skriv", "Musikk"], id: \.self) { app in
                                    Button(app) {
                                        let scheme = app == "Musikk" ? "skjoldklang" : "skjold" + app.lowercased()
                                        if let url = URL(string: scheme + "://") {
                                            openURL(url) { ok in unavailable = !ok; showing = !ok }
                                        }
                                    }.frame(maxWidth: .infinity, minHeight: 48)
                                }
                            }.background(t.card, in: RoundedRectangle(cornerRadius: 22))
                            if unavailable { Text("Kunne ikke åpne appen. Er den installert?") }
                        } else {
                            VStack(spacing: 0) {
                                Button { expanded.toggle() } label: {
                                    HStack(spacing: 12) {
                                        avatar(60)
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(name).font(.headline)
                                            Text("Skjold Cloud").font(.subheadline).foregroundStyle(t.mut)
                                        }.lineLimit(1)
                                        Spacer(minLength: 0)
                                        Image(systemName: expanded ? "chevron.up" : "chevron.down")
                                            .font(.footnote.bold()).frame(width: 28, height: 38)
                                            .background(t.chip, in: Capsule())
                                    }.padding(10).contentShape(Rectangle())
                                }.buttonStyle(.plain).accessibilityHint("Vis konto og sikkerhet")
                                if expanded {
                                    Divider()
                                    row("Konto og sikkerhet", "lock.shield") {
                                        KalStore.shared.settingsOpen = true
                                        KalStore.shared.settingsAccountOpen = true
                                    }
                                }
                            }.background(t.bg, in: RoundedRectangle(cornerRadius: 30))
                            row("Kontoer og synk", "person.crop.circle") { KalStore.shared.openAccounts() }
                                .background(t.bg, in: Capsule())
                            row("Glimt", "sparkles") { KalStore.shared.glimtOpen = true }
                                .background(t.bg, in: Capsule())
                            VStack(spacing: 0) {
                                row("Administrer kalendere", "calendar") { KalStore.shared.openCals39() }
                                Divider()
                                row("Innstillinger", "gearshape") { KalStore.shared.settingsOpen = true }
                            }.background(t.bg, in: RoundedRectangle(cornerRadius: 28))
                        }
                    }.padding(.horizontal, 16).padding(.bottom, 16)
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(maxWidth: 420, maxHeight: apps ? 440 : (expanded ? 490 : 430))
                .background(t.card, in: RoundedRectangle(cornerRadius: 32))
                .clipShape(RoundedRectangle(cornerRadius: 32))
                .padding(14)
            }.foregroundStyle(t.ink).presentationBackground(.clear)
        }
    }
}
