import SwiftUI
import UIKit
import UserNotifications
import WidgetKit

/* ---------------- Prompt 33: Kalender – egen app (no.kristo.kalender) ---------------- */
// Fasit: design/Kalender App.dc.html (platform ios), Kalender App Oversikt.dc.html, Kalender iPhone.dc.html.
// Én skjerm: toppfelt, visning og skrivefelt. Sidemeny, ark, Glimt-panel og bakteppe dekker hele skjermen (også statuslinjen).

// Prompt 84: @main bare i den frittstående appen. I Homelab-appen (FinansHub-målet, KAL_EMBED) er Kalender en fullskjerm
// inni Homelab (Kal84Embed.swift): ingen egen App, BGTask, varsel-delegat, krasjfanger eller URL-skjema der.
#if !KAL_EMBED
@main
struct KalApp: App {
    @Environment(\.scenePhase) private var phase

    init() {
        KalCache44.launched = Date()
        // Opprydding H2: kal.token, kal.hl.token og hl41.device fra App Group-UserDefaults til Nøkkelringen (slettes der),
        // og Kalenders egne Nøkkelring-elementer skrives på nytt med ThisDeviceOnly.
        KalGroup.migrateSecrets()
        // Prompt 51: krasjfangeren først (forrige økts krasj legges i køen), så enhetsnøkkel/flagg (KalSecurityCore.swift).
        KalSec51.enabled = true
        KalCrash51.install()
        // Prompt 44: forhåndslasting i bakgrunnen (BGAppRefreshTask) må registreres før appen er ferdig startet.
        KalBg44.register()
        KalNotify.setup()
        UNUserNotificationCenter.current().delegate = KalNotifyDelegate.shared
    }

    var body: some Scene {
        WindowGroup {
            KalAppRoot()
        }
        .onChange(of: phase) { (_: ScenePhase, p: ScenePhase) in
            let s: KalStore = KalStore.shared
            if p == .active {
                // Prompt 44: tilbake fra Homelab uten svar → feilmelding etter 20 s.
                KalLogin41Model.shared.returned44()
                s.bootstrap()
                s.startPolling()
                Task { await s.load(force: true) }
                // Prompt 41: lokal eller ekstern adresse (Bytt automatisk), hentet fra Homelab-serveren.
                if s.loggedIn { Task { await KalLogin41Model.syncServers() } }
                KalSec51Model.shared.active()
            } else if p == .background {
                KalSec51Model.shared.inactive()
                s.stopPolling()
                s.saveSnapshot()
                KalBg44.schedule()
            }
        }
    }
}
#endif

/// Prompt 84: rotvisningen til Kalender-appen – brukt av KalApp (egen app) og av Homelab-appen (Kal84Root, innebygd).
/// Innebygd tar Homelab seg av lenker (kalender:// er ikke registrert i Homelab) og aktivering/bakgrunn (Kal84Host).
struct KalAppRoot: View {
    #if KAL_EMBED
    var body: some View {
        KalThemed()
            .task { await KalAppRoot.start() }
    }
    #else
    @MainActor private var ask86: KalLinkAsk86 { KalLinkAsk86.shared }

    var body: some View {
        // Prompt 86: lenker utenfra som vil utføre noe (kalender://glimt?q=…) må bekreftes først (KalLinks.swift).
        let shown86: Bool = ask86.shown
        let text86: String = ask86.text
        let on86: Binding<Bool> = Binding<Bool>(get: { shown86 }, set: { (v: Bool) in if !v { KalLinkAsk86.shared.shown = false } })
        return KalThemed()
            .modifier(SkjoldLaunch(name: "Kalender", accent: Color(uiColor: UIColor(named: "LaunchAccent") ?? .systemRed)) { frame in
                    CalendarLaunchMark(frame: frame)
                })
            .onOpenURL { (url: URL) in KalLinks.handle(url) }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { (a: NSUserActivity) in
                if let u = a.webpageURL { KalLinks.handle(u) }
            }
            .alert("Vil du sende dette til Glimt?", isPresented: on86) {
                Button("Avbryt", role: .cancel) { KalLinkAsk86.shared.cancel() }
                Button("Utfør") { KalLinkAsk86.shared.run() }
            } message: {
                Text(text86)
            }
            .task { await KalAppRoot.start() }
    }
    #endif

    /// Første visning: innlogging fra Homelab (App Group), krasjrapporter/flagg og første henting.
    @MainActor static func start() async {
        KalStore.shared.bootstrap()
        // Prompt 51: krasjrapporter, flagg, ventende enheter og «Nytt i denne versjonen».
        KalSec51Model.shared.active()
        await KalStore.shared.load(force: true)
    }
}

/// Velger tema (System / Lys / Mørk) og legger tokens i miljøet.
struct KalThemed: View {
    @MainActor private var s: KalStore { KalStore.shared }

    private var scheme: ColorScheme? {
        if s.theme == "light" { return .light }
        if s.theme == "dark" { return .dark }
        return nil
    }

    #if KAL_EMBED
    // Prompt 84: innebygd i Homelab settes temaet bare på Kalender-fullskjermen (KalEmbed84), aldri på Homelabs vinduer.
    var body: some View {
        KalSchemeReader()
            .onAppear { KalThemed.apply(s.theme) }
            .onChange(of: s.theme) { (_: String, v: String) in KalThemed.apply(v) }
    }
    #else
    var body: some View {
        KalSchemeReader()
            .preferredColorScheme(scheme)
            .onAppear { KalThemed.apply(s.theme) }
            .onChange(of: s.theme) { (_: String, v: String) in KalThemed.apply(v) }
    }
    #endif

    /// overrideUserInterfaceStyle på vinduene (preferredColorScheme(nil) går ikke alltid tilbake til System).
    @MainActor static func apply(_ theme: String) {
        let style: UIUserInterfaceStyle = theme == "light" ? .light : (theme == "dark" ? .dark : .unspecified)
        #if KAL_EMBED
        KalEmbed84.shared.apply(style)
        #else
        for scene in UIApplication.shared.connectedScenes {
            guard let ws = scene as? UIWindowScene else { continue }
            // Prompt 47: også tastaturvinduene får stilen (tastaturet følger temaet), men aldri bakgrunnsfarge (se KalKeyboard37.windowBg).
            for w in ws.windows { w.overrideUserInterfaceStyle = style }
        }
        #endif
    }
}

struct KalSchemeReader: View {
    @Environment(\.colorScheme) private var cs

    #if KAL_EMBED
    // Prompt 84: innebygd i Homelab – ingen «Nytt i denne versjonen» for Kalender-appen og ingen «Kalender på hjemskjermen»
    // (widgetene hører til den frittstående appen).
    var body: some View {
        KalRoot()
            .environment(\.kal, cs == .dark ? KalTheme.darkTheme : KalTheme.light)
    }
    #else
    var body: some View {
        // Prompt 51: «Nytt i denne versjonen» over alt annet (tegner ingenting når det ikke er noe nytt).
        KalRoot()
            .overlay { KalNew51Host() }
            // «Hva er nytt» (HvaErNyttArk.swift): arket én gang etter en oppdatering (bare innlogget, se KalSec51Model.refreshAll).
            .overlay { HvaErNyttVert() }
            // Prompt 70: «Kalender på hjemskjermen» én gang etter oppdateringen (etter «Nytt i denne versjonen»).
            .overlay { KalWIntro70Host() }
            .environment(\.kal, cs == .dark ? KalTheme.darkTheme : KalTheme.light)
    }
    #endif
}

struct KalRoot: View {
    @Environment(\.kal) private var t
    @Environment(\.accessibilityReduceMotion) private var reduce
    /// Prompt 42: iPad – bred layout når vinduet er regular (fullskjerm, Split View 1/2 og 2/3), ellers iPhone-layouten.
    @Environment(\.horizontalSizeClass) private var hsc
    @MainActor private var s: KalStore { KalStore.shared }

    private var pad: Bool { hsc == .regular && KalPad42Model.isPad }
    /// Sveip mellom perioder: retningslås og sidebla som følger fingeren (KalPage og KalPager i KalPager.swift).
    @State private var page: KalPage = KalPage()
    /// true mens fingeren er nede (nullstilles også når systemet avbryter gesten).
    @GestureState private var dragging: Bool = false
    @State private var drawerDrag: CGFloat = 0

    var body: some View {
        ZStack {
            t.bg.ignoresSafeArea()
            if s.loggedIn {
                // Prompt 43: steg 2 av 2 etter innlogging på bred skjerm (≥ 600 pt): velg oppsett. Én gang per enhet.
                GeometryReader { (g: GeometryProxy) in
                    if pad && g.size.width >= 600 && !KalWide43.shared.done {
                        KalLayoutStep43()
                            .transition(.opacity)
                    } else {
                        ZStack {
                            let splitDetail = pad && g.size.width >= 780
                                && ["full", "delt"].contains(KalWide43.shared.mode)
                                && !s.searchOpen && !s.glimtOpen
                            main(detail: splitDetail ? s.detId.flatMap { s.event($0) } : nil)
                            overlays(splitDetail: splitDetail, width: g.size.width)
                        }
                    }
                }
            } else {
                // Prompt 41: innlogging uten serveradresse (Fortsett som · Logg inn med Homelab-appen · passord).
                KalLogin41View()
            }
        }
        .onAppear { firstFrame44() }
        .tint(t.red)
        // Prompt 42: arkene legges i midten på iPad (bred layout), tastatursnarveiene finnes i begge layoutene.
        .environment(\.kalPad42, pad)
        .background { if s.loggedIn { KalPad42Keys() } }
        .animation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.3), value: KalPad42Model.shared.sideOpen)
        .animation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.3), value: KalPad42Model.shared.overlayOpen)
        .animation(sheetAnim, value: s.glimtOpen)
        .animation(sheetAnim, value: s.detId)
        .animation(sheetAnim, value: s.newForm != nil)
        .animation(sheetAnim, value: s.drawerOpen)
        .animation(reduce ? Animation.easeOut(duration: 0.2) : Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.28), value: s.settingsOpen)
        .animation(reduce ? Animation.easeOut(duration: 0.2) : Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.28), value: s.overviewOpen)
        .animation(.easeOut(duration: 0.2), value: s.searchOpen)
        .animation(reduce ? Animation.easeOut(duration: 0.2) : Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.28), value: s.cals39Open)
        .animation(reduce ? Animation.easeOut(duration: 0.2) : Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.28), value: s.cal39Edit)
        .animation(sheetAnim, value: s.cal39AddOpen)
        .animation(sheetAnim, value: s.gmap39Open)
        .animation(.easeOut(duration: 0.2), value: s.toast)
        // Prompt 41: testvarselet vises også som banner i appen.
        .overlay(alignment: .top) {
            if KalNotify41.shared.banner { KalTestBanner41() }
        }
    }

    /// Prompt 44: «cal.firstFrame» – første bilde etter trykk på ikonet (mål: < 300 ms, bufferen tegnes uten nett).
    private func firstFrame44() {
        if s.firstFrame44 { return }
        s.firstFrame44 = true
        let ms: Int = Int(Date().timeIntervalSince(KalCache44.launched) * 1000)
        KalLog44.send("cal.firstFrame", ["ms": String(ms), "events": String(s.events.count)])
    }

    /// 0,3 s cubic-bezier(.2,.8,.2,1); med «Reduser bevegelse» bare en kort fade.
    private var sheetAnim: Animation {
        if reduce { return Animation.easeOut(duration: 0.2) }
        return Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.32)
    }

    @ViewBuilder private func main(detail: KalEvent?) -> some View {
        // Prompt 43: Innstillinger → Generelt → Oppsett på iPad og Fold (tlf | delt | full).
        if pad && KalWide43.shared.mode == "full" {
            KalPad42Main(full43: true, detail: detail) { stage }
        } else if pad && KalWide43.shared.mode == "delt" {
            KalPad42Main(detail: detail) { stage }
        } else if pad {
            // «Som på telefonen»: iPhone-layouten, sentrert med maks-bredde 700 pt.
            phoneLayout
                .frame(maxWidth: 700)
                .frame(maxWidth: .infinity)
        } else {
            phoneLayout
        }
    }

    private var phoneLayout: some View {
        Group {
            // Prompt 35 (tastatur): toppfeltet og skrivefeltet har fast høyde og prioritet; bare visningen krymper når tastaturet kommer.
            // Uten minHeight 0 kunne innholdet ikke krympe, VStack-en ble høyere enn skjermen og toppen havnet under statuslinjen
            // mens skrivefeltet havnet bak tastaturet.
            VStack(spacing: 0) {
                KalHeader()
                    .fixedSize(horizontal: false, vertical: true)
                    .layoutPriority(2)
                stage
                    .frame(minHeight: 0, maxHeight: .infinity)
                    .layoutPriority(0)
                KalComposer()
                    .fixedSize(horizontal: false, vertical: true)
                    .layoutPriority(2)
            }
        }
    }

    /// Visningen med zoom, sveip, klyp og toast (felles for iPhone- og iPad-layouten).
    private var stage: some View {
            ZStack(alignment: .bottom) {
                // Prompt 35: zoom mellom visningene – den nye visningen vokser fra trykk-/klypepunktet. «Uken starter» bygger alt på nytt.
                ZStack {
                    pager
                        .id(s.view + "|" + s.weekStart)
                        .transition(zoomTransition)
                        // Retningslås: mens et vannrett sveip pågår står rullingen stille, og sidene følger fingeren.
                        .scrollDisabled(page.axis == .horizontal || page.axis == .edge)
                }
                .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity)
                .clipped()
                .contentShape(Rectangle())
                .background {
                    GeometryReader { (g: GeometryProxy) in
                        Color.clear
                            .onAppear { page.width = g.size.width }
                            .onChange(of: g.size.width) { (_: CGFloat, w: CGFloat) in page.width = w }
                    }
                }
                .simultaneousGesture(swipe)
                // Avbrutt gest (f.eks. et varsel eller et anrop): uten onEnded ville rullingen bli stående låst.
                .onChange(of: dragging) { (_: Bool, now: Bool) in
                    if !now { DispatchQueue.main.async { dragCancelled() } }
                }
                .simultaneousGesture(pinch)
                .overlay { keyboardCatcher }
                // Q34: «Slå sammen kalenderne: 6 → 4?» øverst over kalenderen (KalMerge.swift).
                if s.mergeProposal != nil {
                    KalMergeBanner()
                        .padding(.horizontal, 14)
                        .padding(.top, 8)
                        .frame(maxHeight: .infinity, alignment: .top)
                        .transition(.opacity)
                }
                if let toast = s.toast {
                    KalToastView(toast: toast)
                        .padding(.horizontal, 14)
                        .padding(.bottom, 10)
                        .transition(.opacity.combined(with: .offset(y: 10)))
                }
            }
    }

    /// Sidebla: perioden som vises, og mens det blas også forrige og neste rett ved siden av. Alle følger fingeren, så man
    /// ser kalender hele veien. id er ankeret: siden som glir inn, er samme side når den blir den som vises (beholder
    /// rulleposisjonen, ingen ny tegning). Nabosidene tegnes bare mens det blas (lat), og tar ikke imot trykk eller VoiceOver.
    private var pager: some View {
        let w: CGFloat = Swift.max(page.width, 1)
        return ZStack {
            ForEach(KalPager.sides(view: s.view, anchor: s.anchor, neighbors: page.neighbors)) { (side: KalPagerSide) in
                content
                    .environment(\.kalPageAnchor, side.anchor)
                    .environment(\.kalPageNeighbor, side.dir != 0)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .offset(x: KalPager.offset(dir: side.dir, x: page.x, width: w))
                    .allowsHitTesting(side.dir == 0)
                    .accessibilityHidden(side.dir != 0)
            }
        }
    }

    @ViewBuilder private var content: some View {
        switch s.view {
        case "ar": KalYearView()
        case "uke", "3d", "dag": KalGridView()
        case "liste": KalListView()
        default: KalMonthView()
        }
    }

    /// Prompt 35: inn = scale(.55) → 1 + fade, ut = scale(1.6) → 1, fra punktet man trykket. «Reduser bevegelse»: bare fade.
    private var zoomTransition: AnyTransition {
        if reduce { return AnyTransition.opacity }
        let from: CGFloat = s.zoomInward ? 0.55 : 1.6
        let ins: AnyTransition = AnyTransition.scale(scale: from, anchor: s.zoomOrigin).combined(with: .opacity)
        return AnyTransition.asymmetric(insertion: ins, removal: .opacity)
    }

    /// Spre to fingre (> 1,22×) zoomer inn fra punktet, klyp sammen (< 0,82×) zoomer ut.
    private var pinch: some Gesture {
        MagnifyGesture(minimumScaleDelta: 0.05).onEnded { (v: MagnifyGesture.Value) in
            s.pinch(v.magnification, at: v.startAnchor)
        }
    }

    /// Prompt 35: trykk utenfor feltet lukker tastaturet (laget finnes bare mens feltet har fokus).
    @ViewBuilder private var keyboardCatcher: some View {
        if KalComposerModel.shared.focused {
            Color.black.opacity(0.001)
                .contentShape(Rectangle())
                .onTapGesture { KalComposerModel.shared.focused = false }
                .gesture(DragGesture(minimumDistance: 12).onEnded { (v: DragGesture.Value) in
                    if v.translation.height > 20 { KalComposerModel.shared.focused = false }
                })
                .accessibilityHidden(true)
        }
    }

    /// Sveip inn fra venstre kant (de første 28 pt) åpner Kalendere; ellers bytter sveip venstre/høyre periode (ikke i Liste).
    /// Aksen låses etter de første 12 pt (KalPage.lock): vannrett blar, loddrett ruller – aldri begge.
    private var swipe: some Gesture {
        DragGesture(minimumDistance: KalPage.lockDistance)
            .updating($dragging) { (_: DragGesture.Value, st: inout Bool, _: inout Transaction) in st = true }
            .onChanged { (v: DragGesture.Value) in dragChanged(v) }
            .onEnded { (v: DragGesture.Value) in dragEnded(v) }
    }

    private func dragChanged(_ v: DragGesture.Value) {
        let dx: CGFloat = v.translation.width
        let dy: CGFloat = v.translation.height
        // Prompt 44: merk sveipet så snart fingeren har flyttet seg > 12 pt (trykk rett etter ignoreres, KalSwipe44).
        if abs(dx) > 12 || abs(dy) > 12 { KalSwipe44.mark() }
        if page.axis == .undecided {
            // Prompt 57: åpnet fra Homelab går kant-sveipet tilbake til Homelab (Kal84Root), så det åpner ikke menyen her.
            page.axis = KalPage.lock(dx: dx, dy: dy, startX: v.startLocation.x,
                                     edgeMenu: KalEmbed84.shared.tilbake == nil,
                                     canPage: s.view != "liste" && !page.busy)
            page.lockDx = dx
            // Sidebla: tegn forrige og neste periode ved siden av (lat: bare når det faktisk blas).
            if page.axis == .horizontal && !reduce { page.neighbors = true }
        }
        if page.axis == .edge && !KalPad42Model.isPad && !reduce {
            drawerDrag = max(0, dx)
        }
        if page.axis == .horizontal && !reduce {
            // Følger fingeren direkte (ingen animasjon mellom hendelsene).
            var tr: Transaction = Transaction()
            tr.disablesAnimations = true
            withTransaction(tr) { page.x = dx - page.lockDx }
        }
    }

    private func dragEnded(_ v: DragGesture.Value) {
        let axis: KalPageAxis = page.axis
        page.axis = .undecided
        let dx: CGFloat = v.translation.width
        let dy: CGFloat = v.translation.height
        switch axis {
        case .edge:
            let open = KalPad42Model.isPad ? dx > 50 && abs(dx) > abs(dy)
                : KalPage.opensDrawer(dx: dx, predicted: v.predictedEndTranslation.width)
            if open {
                KalHaptic.tap()
                // Prompt 42: på iPad glir sidepanelet inn i stedet for sidemenyen.
                withAnimation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.3)) {
                    // Prompt 43: «Som på telefonen» på iPad har sidemenyen fra iPhone (ikke sidepanelet).
                    drawerDrag = 0
                    if pad && KalWide43.shared.mode != "tlf" { KalPad42Model.shared.overlayOpen = true } else { s.drawerOpen = true }
                }
            } else {
                withAnimation(.easeOut(duration: 0.18)) { drawerDrag = 0 }
            }
        case .horizontal:
            let w: CGFloat = Swift.max(page.width, 1)
            let dir: Int = KalPage.decide(dx: dx - page.lockDx, predicted: v.predictedEndTranslation.width - page.lockDx, width: w)
            if dir == 0 {
                settle()
            } else {
                turn(dir)
            }
        default:
            break
        }
    }

    /// Gesten ble avbrutt uten onEnded: lås opp rullingen og legg innholdet tilbake på plass.
    private func dragCancelled() {
        if page.axis == .undecided { return }
        page.axis = .undecided
        if drawerDrag > 0 {
            withAnimation(.easeOut(duration: 0.18)) { drawerDrag = 0 }
        }
        if !page.busy { settle() }
    }

    /// Tilbake på plass med en fjær; nabosidene fjernes når fjæren er ferdig (med mindre et nytt sveip har startet).
    private func settle() {
        withAnimation(.spring(response: 0.3, dampingFraction: 0.86), completionCriteria: .logicallyComplete) {
            page.x = 0
        } completion: {
            if page.axis != .horizontal && !page.busy { page.neighbors = false }
        }
    }

    /// Blar én periode: hele raden (forrige, nå, neste) glir med en fjær til nabosiden står der den som vises sto.
    /// Så, i samme bilde og uten animasjon, byttes perioden og raden legges tilbake. Nabosiden har samme id som den nye
    /// perioden (KalPager.sides), så den blir stående som den er – ingen hopp og ingen blink.
    private func turn(_ dir: Int) {
        if reduce {
            // «Reduser bevegelse»: bare bytt periode (med den vanlige korte overgangen).
            page.x = 0
            page.neighbors = false
            s.step(dir)
            return
        }
        page.busy = true
        let w: CGFloat = Swift.max(page.width, 1)
        // Kritisk dempet (ingen overskyting): bak nabosiden er det ingen side å vise.
        withAnimation(.spring(response: 0.3, dampingFraction: 1), completionCriteria: .logicallyComplete) {
            page.x = KalPager.target(dir: dir, width: w)
        } completion: {
            var tr: Transaction = Transaction()
            tr.disablesAnimations = true
            withTransaction(tr) {
                s.step(dir, animated: false)
                page.x = 0
                page.neighbors = false
                page.busy = false
            }
        }
    }

    private var sheetIn: AnyTransition { reduce ? AnyTransition.opacity : AnyTransition.move(edge: .bottom) }
    private var drawerIn: AnyTransition { reduce ? AnyTransition.opacity : AnyTransition.move(edge: .leading) }

    @ViewBuilder private func overlays(splitDetail: Bool, width: CGFloat) -> some View {
        if s.searchOpen {
            KalSearchView()
                .transition(.opacity)
                .zIndex(20)
        }
        if s.glimtOpen {
            KalDim { withAnimation(.easeOut(duration: 0.25)) { KalGlimtModel.shared.finishAll(); s.glimtOpen = false } }
                .zIndex(45)
            KalGlimtPanel()
                .frame(maxWidth: pad ? 680 : .infinity)
                .ignoresSafeArea(.container, edges: .bottom)
                .transition(sheetIn)
                .zIndex(46)
        }
        if !splitDetail, let id = s.detId, let e = s.event(id) {
            KalDim { withAnimation(.easeOut(duration: 0.22)) { s.detId = nil } }
                .zIndex(47)
            KalDetailSheet(e: e)
                .ignoresSafeArea(.container, edges: .bottom)
                .transition(sheetIn)
                .zIndex(48)
        }
        if let f = s.newForm {
            KalDim { withAnimation(.easeOut(duration: 0.22)) { s.newForm = nil } }
                .zIndex(49)
            // Prompt 37: arket ligger også bak tastaturet (ingen grå dimming i tastaturets runde hjørner).
            KalNewSheet(form: f)
                .ignoresSafeArea([.container, .keyboard], edges: .bottom)
                .transition(sheetIn)
                .zIndex(50)
        }
        if s.drawerOpen || drawerDrag > 0 {
            let panelWidth = KalDrawer.width(in: width)
            let visible = s.drawerOpen ? panelWidth : min(panelWidth, drawerDrag)
            KalDim { withAnimation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.3)) { s.drawerOpen = false } }
                .opacity(visible / max(1, panelWidth))
                .allowsHitTesting(s.drawerOpen)
                .zIndex(51)
            KalDrawer()
                .offset(x: visible - panelWidth)
                .allowsHitTesting(s.drawerOpen)
                .accessibilityHidden(!s.drawerOpen)
                .transition(drawerIn)
                .zIndex(52)
        }
        // Q26: «Lær Glimt hva dette er…» (KalLearn.swift).
        if KalLearnModel.shared.form != nil {
            KalDim { KalLearnModel.shared.close() }
                .zIndex(55)
            KalLearnSheet()
                .ignoresSafeArea([.container, .keyboard], edges: .bottom)
                .transition(sheetIn)
                .zIndex(56)
        }
        // Prompt 46: arket kom ikke fram – feilmelding med «Prøv igjen» i stedet for grå skjerm.
        if KalNew46Guard.shared.failed != nil {
            KalNewFail46()
                .frame(maxHeight: .infinity, alignment: .bottom)
                .padding(.bottom, 90)
                .transition(.opacity)
                .zIndex(69)
        }
        // Prompt 44: «Endret et annet sted. Behold din eller deres?» etter Lagre.
        if KalEdit44Model.shared.conflict != nil {
            KalDim { KalStore.shared.resolveConflict44(keepMine: false) }
                .zIndex(67)
            KalConflict44View()
                .zIndex(68)
        }
        // Q26: Oversikt glir inn fra høyre som Innstillinger (KalOverview.swift).
        if s.overviewOpen {
            KalOverviewView()
                .modifier(KalPadSide42(pad: pad))
                .transition(reduce ? AnyTransition.opacity : AnyTransition.move(edge: .trailing))
                .zIndex(59)
        }
        // Prompt 35: Innstillinger glir inn fra høyre over hele skjermen (0,28 s).
        if s.settingsOpen {
            KalSettings35View()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(t.bg.ignoresSafeArea())
                .transition(reduce ? AnyTransition.opacity : AnyTransition.move(edge: .trailing))
                .zIndex(60)
        }
        // Prompt 39: Kalendere (1a) → Rediger (1b), Legg til (1c) og Google-velgeren (1d).
        if s.cals39Open {
            KalCals39View()
                .modifier(KalPadSide42(pad: pad))
                .transition(reduce ? AnyTransition.opacity : AnyTransition.move(edge: .trailing))
                .zIndex(61)
        }
        if let id = s.cal39Edit, let c = s.cals.first(where: { (x: KalCal) -> Bool in x.id == id }) {
            KalCalEdit39View(c: c)
                .modifier(KalPadSide42(pad: pad))
                .id(id)
                .transition(reduce ? AnyTransition.opacity : AnyTransition.move(edge: .trailing))
                .zIndex(62)
        }
        if s.cal39AddOpen {
            KalDim { withAnimation(.easeOut(duration: 0.22)) { s.cal39AddOpen = false } }
                .zIndex(63)
            KalCalAdd39Sheet()
                .frame(maxWidth: pad ? 620 : .infinity)
                .ignoresSafeArea([.container, .keyboard], edges: .bottom)
                .transition(sheetIn)
                .zIndex(64)
        }
        if s.gmap39Open {
            KalDim { withAnimation(.easeOut(duration: 0.22)) { s.gmap39Open = false } }
                .zIndex(65)
            KalGMap39Sheet()
                .frame(maxWidth: pad ? 620 : .infinity)
                .ignoresSafeArea(.container, edges: .bottom)
                .transition(sheetIn)
                .zIndex(66)
        }
    }
}

/// Bakteppet (rgba(27,26,23,.32) / rgba(0,0,0,.55)) over hele skjermen, også statuslinjen.
struct KalDim: View {
    @Environment(\.kal) private var t
    let close: () -> Void

    var body: some View {
        t.dim
            .ignoresSafeArea()
            .contentShape(Rectangle())
            .onTapGesture {
                KalHaptic.tap()
                close()
            }
            .transition(.opacity)
            .accessibilityLabel("Lukk")
            .accessibilityAddTraits(.isButton)
    }
}

struct KalToastView: View {
    @Environment(\.kal) private var t
    let toast: KalToast

    var body: some View {
        HStack(spacing: 12) {
            Text(toast.text).font(KalFont.ui(13, .semibold)).foregroundStyle(t.bg).lineLimit(1)
            if !toast.undoId.isEmpty {
                Button(action: {
                    KalStore.shared.undo(toast.undoId)
                    withAnimation(.easeOut(duration: 0.2)) { KalStore.shared.toast = nil }
                }) {
                    Text("Angre").font(KalFont.ui(12, .bold)).foregroundStyle(t.ink)
                        .padding(.horizontal, 12).frame(height: 28)
                        .background(Capsule().fill(t.bg))
                }
                .buttonStyle(.plain)
                .frame(minHeight: 44)
                .accessibilityLabel("Angre")
            }
        }
        .padding(.leading, 16).padding(.trailing, 10).padding(.vertical, 4)
        .frame(minHeight: 44)
        .background(Capsule().fill(t.ink))
        .shadow(color: Color.black.opacity(0.25), radius: 15, y: 12)
    }
}

/// Prompt 42: Innstillinger og Kalendere glir inn fra høyre som et panel (maks 480 pt) på iPad, ikke over hele skjermen.
struct KalPadSide42: ViewModifier {
    let pad: Bool

    @ViewBuilder func body(content: Content) -> some View {
        if pad {
            content
                .frame(width: 480)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: 24, bottomLeadingRadius: 24))
                .shadow(color: Color.black.opacity(0.18), radius: 20, x: -12)
                .frame(maxWidth: .infinity, alignment: .trailing)
        } else {
            content
        }
    }
}
