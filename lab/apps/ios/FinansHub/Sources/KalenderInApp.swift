import SwiftUI
import UIKit
import Combine
import UserNotifications

/* ---------------- Prompt 84: «Kalender i appen» – hele Kalender-appen inni Homelab ---------------- */
// For sideloading (SideStore med gratis Apple-ID har plass til tre apper): Kalender-appens kode (Kalender/Sources og
// SharedKal/Core) er med i FinansHub-målet med flagget KAL_EMBED (project.yml). Innstillinger → «Kalender i appen»
// (kal84_embed, standard på). På: alt som i dag åpner Kalender-appen (KalLink33 – Hjem-kortet og -flisen, kalenderfanen,
// Mer → Kalender, Glimt, varsler, Chat-kort, briefen, finanshub://kalender fra widgetene) åpner i stedet den innebygde
// Kalenderen i fullskjerm (prompt 57: «Homelab» øverst i sidemenyen, ikke en egen linje). Av: Kalender-appen hvis den er installert, ellers også den innebygde
// (Q26: Homelabs gamle kalenderside er fjernet; alt den kunne, finnes i Kalender).
// Presentasjonen er en UIKit-fullskjerm (samme som SwiftUI fullScreenCover) fra øverste kontroller, så den virker også over
// andre fullskjermer (briefen, Vær …) – og «Homelab» i menyen (eller kant-sveip) går tilbake dit man var.
// Innlogging: samme konto som Homelab. Kalender-økten ligger i App Group-en (kal.token, delt med den frittstående appen og
// widgetene); mangler den, logger Homelab inn med et ferskt enhets-token («Fortsett som», POST /api/auth/device-token →
// KalShared41 → device-exchange), ellers companion-tokenet (KalCompanion33 → kal.hl.*). Ingen egen innloggingsskjerm normalt.

enum Kal84 {
    /// @AppStorage-nøkkelen for bryteren i Innstillinger.
    static let key: String = "kal84_embed"

    /// «Kalender i appen» (standard på).
    static var on: Bool { (UserDefaults.standard.object(forKey: key) as? Bool) ?? true }
}

@MainActor
final class Kal84Host {
    static let shared: Kal84Host = Kal84Host()

    /// Homelab-kontoen (settes av kal84Host på roten i App.swift).
    weak var store: Store? = nil
    private weak var vc: UIViewController? = nil
    private var loginBusy: Bool = false

    var isOpen: Bool { vc != nil }
    /// Prompt 57: en widget eller et varsel åpner Kalender (ikke Homelab selv): da vises ikke «Homelab» i menyen.
    /// Settes rett før lenken håndteres og gjelder bare den neste visningen (innen 3 s).
    private var direkteAt: Date? = nil
    func direkte() { direkteAt = Date() }

    /* ---------- Åpne og lukke ---------- */

    /// Åpner den innebygde Kalenderen (eller bare lenken når den allerede er åpen). url = kalender://… fra KalLink33.
    func show(_ url: URL?) {
        prepare()
        if vc != nil {
            if let url { KalLinks.handle(url, trusted: true) }
            return
        }
        if let url { KalLinks.handle(url, trusted: true) }
        let direkte: Bool = direkteAt.map { (d: Date) -> Bool in Date().timeIntervalSince(d) < 3 } ?? false
        direkteAt = nil
        if direkte {
            KalEmbed84.shared.tilbake = nil
        } else {
            KalEmbed84.shared.tilbake = { @MainActor () -> Void in Kal84Host.shared.close() }
        }
        present(0)
    }

    /// Lukker og går tilbake dit man var i Homelab.
    func close() {
        guard let h = vc else { return }
        vc = nil
        KalKeyboard37.dismiss()
        let s: KalStore = KalStore.shared
        s.stopPolling()
        s.saveSnapshot()
        KalSec51Model.shared.inactive()
        // Lukker fullskjermen og alt den selv har vist over seg (ark o.l.).
        if let p = h.presentingViewController { p.dismiss(animated: true, completion: nil) } else { h.dismiss(animated: true, completion: nil) }
    }

    /// En Homelab-lenke (finanshub://, homelab://, papir://) mens Kalender er åpen – f.eks. «Bursdager ›» eller «Kontoer og synk»
    /// i Kalender: lukk først, så vises siden i Homelab. finanshub://kalender… blir i Kalender. false = ikke åpen.
    func closeFirst(_ url: URL, _ then: @escaping @MainActor () -> Void) -> Bool {
        if vc == nil { return false }
        let host: String = (url.host ?? "").lowercased()
        if url.scheme == "finanshub" && (host == "kalender" || host == "calendar") && Kal84.on { return false }
        close()
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 450_000_000)
            then()
        }
        return true
    }

    /// Før visning: varsler, enhetsnøkkel og automatisk innlogging med Homelab-kontoen.
    private func prepare() {
        let e: KalEmbed84 = KalEmbed84.shared
        if e.login == nil { e.login = { Kal84Host.shared.login(force: true) } }
        // Q26: widget-forhåndsvisningene fra den gamle kalendersiden vises i Kalender → Oversikt → Widgets.
        if e.widgetPreview == nil { e.widgetPreview = { AnyView(KalenderWidgetVisning()) } }
        e.notify = !KalLink33.installed
        if !e.notify { Kal84Host.clearReminders() }
        // Prompt 51: enhetsnøkkel på innlogging/token-kall og flagg (som KalApp.init).
        KalSec51.enabled = true
        if let st = store, st.loggedIn { UserDefaults.standard.set(false, forKey: "kal.noAuto") }
        login(force: false)
    }

    private func present(_ attempt: Int) {
        Task { @MainActor in
            // Vent til en annen fullskjerm som er på vei ut (briefen lukkes før kalenderen åpnes) er borte.
            try? await Task.sleep(nanoseconds: attempt == 0 ? 80_000_000 : 200_000_000)
            if self.vc != nil { return }
            let top: (UIViewController?, Bool) = Kal84Host.top()
            guard let from = top.0 else { return }
            if top.1 {
                if attempt < 12 { self.present(attempt + 1) }
                return
            }
            let h: UIHostingController<Kal84Root> = UIHostingController(rootView: Kal84Root())
            h.modalPresentationStyle = .fullScreen
            self.vc = h
            KalEmbed84.shared.host = h
            from.present(h, animated: true, completion: nil)
        }
    }

    /// Øverste kontroller i nøkkelvinduet, og om en presentasjon er på vei inn eller ut.
    static func top() -> (UIViewController?, Bool) {
        let scenes: [UIWindowScene] = UIApplication.shared.connectedScenes.compactMap { (s: UIScene) -> UIWindowScene? in s as? UIWindowScene }
        let scene: UIWindowScene? = scenes.first(where: { (s: UIWindowScene) -> Bool in s.activationState == .foregroundActive }) ?? scenes.first
        let wins: [UIWindow] = scene?.windows ?? []
        let win: UIWindow? = wins.first(where: { (w: UIWindow) -> Bool in w.isKeyWindow }) ?? wins.first
        var vc: UIViewController? = win?.rootViewController
        var moving: Bool = false
        while let p = vc?.presentedViewController {
            if p.isBeingDismissed {
                moving = true
                break
            }
            if p.isBeingPresented { moving = true }
            vc = p
        }
        return (vc, moving)
    }

    /* ---------- Aktiv / bakgrunn (som scenePhase i KalApp) ---------- */

    func active() {
        if vc == nil { return }
        let s: KalStore = KalStore.shared
        KalLogin41Model.shared.returned44()
        s.bootstrap()
        login(force: false)
        s.startPolling()
        Task { await s.load(force: true) }
        if s.loggedIn { Task { await KalLogin41Model.syncServers() } }
        KalSec51Model.shared.active()
    }

    func background() {
        if vc == nil { return }
        let s: KalStore = KalStore.shared
        KalSec51Model.shared.inactive()
        s.stopPolling()
        s.saveSnapshot()
    }

    func appeared() {
        let s: KalStore = KalStore.shared
        KalThemed.apply(s.theme)
        // Temaet på nytt når fullskjermen står i vinduet («System» leser telefonens stil fra skjermen).
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 400_000_000)
            KalThemed.apply(KalStore.shared.theme)
        }
        s.startPolling()
        if s.loggedIn { Task { await KalLogin41Model.syncServers() } }
    }

    /* ---------- Innlogging med Homelab-kontoen ---------- */

    /// Kalender-økten fra App Group-en (kal.token) eller Homelabs companion-token (kal.hl.*); ellers et ferskt enhets-token
    /// fra Homelab som byttes mot Kalenders eget («Fortsett som», uten trykk). force = knappen «Logg inn med Homelab-appen».
    func login(force: Bool) {
        let s: KalStore = KalStore.shared
        // Prompt 85: et companion-token (kal.hl.*) laget for en annen Homelab-konto fjernes før bootstrap() kan ta det i bruk.
        if let a = store?.account, KalGroup.homelabToken != nil, KalGroup.homelabFor != KalGroup.fingerprint(a.token) { KalCompanion33.clear() }
        s.bootstrap()
        dropForeign85(s)
        if s.loggedIn { return }
        if !force && UserDefaults.standard.bool(forKey: "kal.noAuto") { return }
        guard let st = store, st.loggedIn, !loginBusy else { return }
        loginBusy = true
        Task { @MainActor in
            defer { self.loginBusy = false }
            if await Kal84Host.shareDevice(st) {
                KalLogin41Model.shared.quick()
                return
            }
            await KalCompanion33.ensure84(st)
            if KalStore.shared.adoptHomelab() { return }
            if force { KalLogin41Model.shared.quick() }
        }
    }

    /* ---------- Prompt 85: Kalender-økten følger Homelab-kontoen ---------- */

    /// Hvilken Homelab-konto den innebygde Kalender-økten ble laget for (brukernavn + server).
    static let acctDef85: String = "kal84.acct"

    static func acctKey85(_ a: LoginAccount) -> String {
        a.username.trimmingCharacters(in: .whitespaces).lowercased() + "|" + API.normalize(a.server).lowercased()
    }

    /// Hører økten til en annen konto? saved = kontoen økten ble laget for (tom = ukjent, f.eks. fra før oppdateringen):
    /// da sammenlignes navnet på økten med navnene på Homelab-kontoen.
    nonisolated static func foreign85(saved: String, key: String, kalUser: String, names: [String]) -> Bool {
        if !saved.isEmpty { return saved != key }
        let u: String = kalUser.trimmingCharacters(in: .whitespaces).lowercased()
        if u.isEmpty { return false }
        let known: [String] = names.map { (n: String) -> String in n.trimmingCharacters(in: .whitespaces).lowercased() }
        return !known.contains(u)
    }

    /// Før: økten (kal.token) ble liggende når Homelab byttet konto eller logget inn som en annen, og den innebygde Kalenderen
    /// viste (og skrev til) den forrige brukerens kalender. Nå glemmes en økt som hører til en annen konto, og Homelab logger
    /// inn med kontoen som er i bruk.
    private func dropForeign85(_ s: KalStore) {
        guard let st = store, st.loggedIn, let a = st.account else { return }
        let d: UserDefaults = UserDefaults.standard
        let key: String = Kal84Host.acctKey85(a)
        if s.loggedIn {
            let saved: String = d.string(forKey: Kal84Host.acctDef85) ?? ""
            let names: [String] = [a.username, a.name, a.label, st.displayName]
            if Kal84Host.foreign85(saved: saved, key: key, kalUser: KalGroup.user, names: names) {
                s.dropSession85()
                d.set(false, forKey: "kal.noAuto")
            }
        }
        if d.string(forKey: Kal84Host.acctDef85) != key { d.set(key, forKey: Kal84Host.acctDef85) }
    }

    /// Samme som AppAuth41.shareDevice, men nå (ikke høyst hvert 2. min) og med svar: kortlivet enhets-token i KalShared41.
    static func shareDevice(_ st: Store) async -> Bool {
        guard let a = st.account else { return false }
        var bases: [String] = []
        for b in [st.base, a.server, a.external, a.local] where !b.isEmpty && !bases.contains(b) { bases.append(b) }
        let name: String = st.displayName.isEmpty ? a.label : st.displayName
        guard let d = try? await st.api.callAt("/api", "POST", "/auth/device-token", json: ["app": "kalender"], timeout: 12) else { return false }
        let o: [String: Any] = JS.obj(d)
        guard let tok = JS.str(o, "device_token"), !tok.isEmpty else { return false }
        let exp: Double = JS.date(o["expiresAt"])?.timeIntervalSince1970 ?? (Date().timeIntervalSince1970 + (JS.num(o, "expiresIn") ?? 900))
        KalShared41.save(KalDevice41(token: tok, user: a.username, name: name, bases: bases, exp: exp))
        return true
    }

    /// Den frittstående Kalender-appen er installert og planlegger påminnelsene: fjern de innebygde (kal33-…) fra Homelab.
    static func clearReminders() {
        let center: UNUserNotificationCenter = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { (reqs: [UNNotificationRequest]) in
            let ids: [String] = reqs.map { (r: UNNotificationRequest) -> String in r.identifier }.filter { (id: String) -> Bool in id.hasPrefix(KalNotify.prefix) }
            if !ids.isEmpty { center.removePendingNotificationRequests(withIdentifiers: ids) }
        }
    }
}

/* ---------- Fullskjermen: hele Kalender-appen ---------- */
// Prompt 57 (claude-code-kalender-homelab-i-meny.md): «‹ Homelab»-linja over Kalender er fjernet. Headeren starter rett under
// statuslinja; «Homelab» ligger øverst i sidemenyen (☰, KalDrawer) når Kalender er åpnet fra Homelab. Kant-sveip fra venstre
// (UIKit-kantgesten, EdgeClose50) går tilbake til Homelab, også når Kalender er åpnet fra en widget eller et varsel.

struct Kal84Root: View {
    @Environment(\.colorScheme) private var cs
    @MainActor private var s: KalStore { KalStore.shared }

    private var t: KalTheme { cs == .dark ? KalTheme.darkTheme : KalTheme.light }

    /// Kant-sveipet går tilbake bare fra selve kalenderen (ikke over menyen, Innstillinger eller et ark).
    private var kantTilbake: Bool {
        !s.drawerOpen && !s.settingsOpen && !s.overviewOpen && !s.cals39Open && s.cal39Edit == nil && s.detId == nil && s.newForm == nil
    }

    var body: some View {
        KalAppRoot()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .edgeSwipeClose30(enabled: kantTilbake) { Kal84Host.shared.close() }
            .background(t.bg.ignoresSafeArea())
            .onAppear { Kal84Host.shared.appeared() }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { (_: Notification) in
                Kal84Host.shared.active()
            }
            .onReceive(NotificationCenter.default.publisher(for: UIApplication.didEnterBackgroundNotification)) { (_: Notification) in
                Kal84Host.shared.background()
            }
    }
}

/* ---------- Innstillinger → «Kalender i appen» ---------- */

struct Kal84Settings: View {
    @Environment(\.paper) private var p
    @AppStorage("kal84_embed") private var embed: Bool = true

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            PLabel(text: "Kalender").padding(.top, 12).padding(.leading, 4)
            PCard(padding: 0) {
                Toggle(isOn: Binding<Bool>(get: { embed }, set: { (v: Bool) in
                    embed = v
                    Haptics.shared.select()
                })) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Kalender i appen").font(PF.ui(15, .semibold)).foregroundStyle(p.ink)
                        Text(Kal84Settings.sub).font(PF.ui(12.5)).foregroundStyle(p.mut).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .tint(p.pos)
                .padding(.horizontal, 14).padding(.vertical, 10)
            }
        }
    }

    /// Q26: av = Kalender-appen når den er installert, ellers den innebygde (Homelab har ikke lenger en egen kalenderside).
    static let sub: String = "Bruk hele Kalender-appen inni Skjoldlab. Nyttig når du sideloader og bare har plass til én app. Av: Kalender-appen åpnes når den er installert."
}

extension View {
    /// Prompt 84: gir den innebygde Kalenderen Homelab-kontoen, og lukker den når Homelab logger ut.
    func kal84Host(_ store: Store) -> some View {
        onAppear { Kal84Host.shared.store = store }
            .onChange(of: store.loggedIn) { (_: Bool, v: Bool) in
                if !v { Kal84Host.shared.close() }
            }
    }
}
