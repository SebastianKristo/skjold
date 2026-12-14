import SwiftUI
import UserNotifications
#if os(iOS)
import BackgroundTasks
import UIKit
#else
import AppKit
#endif

/* ---------------- Skjold Huske for iPhone, iPad og Mac ---------------- */
// Påminnelsesappen i Skjold-familien. Én SwiftUI-kodebase: målene Huske (iPhone og iPad) og HuskeMac (Mac) i project.yml.
// Kontrakten er lab/docs/huske-kontrakt.md. Lenker: huske://oppgave/42 åpner en oppgave, huske://ny?tekst=… legger til.

@main
struct HuskeApp: App {
    #if os(iOS)
    @UIApplicationDelegateAdaptor(HuskeAppDelegat.self) private var delegat
    #else
    @NSApplicationDelegateAdaptor(HuskeAppDelegat.self) private var delegat
    #endif
    @Environment(\.scenePhase) private var fase
    @State private var store = HuskeStore.delt

    static let bakgrunnsjobb = "no.kristo.skjold.huske.plan"

    init() {
        // «Hva er nytt» (SharedKal/Core/HvaErNytt.swift): en ny installasjon har sett alt, en oppdatert app viser nyhetene én gang.
        HvaErNytt.start(innlogget: HuskeKonto.lagretToken != nil)
    }

    var body: some Scene {
        WindowGroup {
            Rot()
                .environment(store)
                .onOpenURL { apne($0) }
        }
        .onChange(of: fase) { _, ny in
            switch ny {
            case .active:
                Task {
                    await store.start()
                    // Påminnelser kan være endret mens appen var lukket.
                    await HuskePaminnelser.delt.synk()
                }
            case .background:
                store.gaarIBakgrunnen()
                #if os(iOS)
                HuskeApp.planleggBakgrunn()
                #endif
            default:
                break
            }
        }
        #if os(iOS)
        .backgroundTask(.appRefresh(HuskeApp.bakgrunnsjobb)) {
            // Henter planen og geofencene på nytt, så de lokale varslene stemmer også når appen ikke har vært åpen.
            await HuskeApp.oppfriskIBakgrunnen()
        }
        #endif
        #if os(macOS)
        .defaultSize(width: 1180, height: 760)
        .commands {
            CommandGroup(after: .newItem) {
                Button("Hent på nytt") { Task { await HuskeStore.delt.oppfrisk() } }
                    .keyboardShortcut("r", modifiers: .command)
            }
        }
        #endif
    }

    @MainActor private func apne(_ url: URL) {
        guard url.scheme == "huske" else { return }
        let deler = url.pathComponents.filter { $0 != "/" }
        switch url.host {
        case "oppgave":
            if let s = deler.first, let id = Int(s) { store.valgtOppgave = id }
        case "liste":
            if let id = deler.first {
                store.velg(.liste(id))
                store.navigerTil = .liste(id)
            }
        case "ny":
            let tekst = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "tekst" || $0.name == "text" }?.value ?? ""
            if !tekst.isEmpty { Task { _ = await store.leggTil(tekst) } }
        default:
            break
        }
    }

    #if os(iOS)
    static func planleggBakgrunn() {
        let r = BGAppRefreshTaskRequest(identifier: bakgrunnsjobb)
        r.earliestBeginDate = Date().addingTimeInterval(3 * 3600)
        try? BGTaskScheduler.shared.submit(r)
    }

    static func oppfriskIBakgrunnen() async {
        let (base, token) = await MainActor.run { (HuskeStore.delt.adresse, HuskeStore.delt.token) }
        guard token != nil else { return }
        let api = HuskeAPI(base: base, token: token)
        await HuskeVarsler.planlegg(api: api)
        await HuskeStedsvarsler.delt.oppdater(api: api)
        // Synk med Påminnelser (bare når den er slått på). Oversikten trengs for å vite hvem som er innlogget.
        if await MainActor.run(body: { HuskePaminnelser.delt.på }) {
            await HuskeStore.delt.oppfrisk()
            await HuskePaminnelser.delt.synk(api: api)
        }
        planleggBakgrunn()
    }
    #endif
}

/// Innlogging eller appen.
private struct Rot: View {
    @Environment(HuskeStore.self) private var store

    var body: some View {
        Group {
            if store.innlogget {
                HovedView()
                    .task {
                        await store.start()
                        HvaErNyttVisning.shared.sjekk()
                    }
            } else {
                InnloggingView()
            }
        }
        .tint(HuskeFarge.gull)
        // «Hva er nytt» (Kalender/Sources/HvaErNyttArk.swift, delt): arket én gang etter en oppdatering, bare innlogget.
        .overlay { HvaErNyttVert(kanVises: store.innlogget) }
        #if os(macOS)
        .frame(minWidth: 820, minHeight: 560)
        #endif
    }
}

/* ---------------- Oppstart: varselkategorien og stedsvarslene ---------------- */

#if os(iOS)
final class HuskeAppDelegat: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        HuskeAppDelegat.felles()
        return true
    }

    static func felles() {
        UNUserNotificationCenter.current().delegate = HuskeVarselDelegat.delt
        HuskeVarsler.registrer()
        // Core Location leverer geofence-treff til delegaten selv når appen startes i bakgrunnen.
        _ = HuskeStedsvarsler.delt
        Task { _ = await HuskeVarsler.spørOmLov() }
    }
}
#else
final class HuskeAppDelegat: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        UNUserNotificationCenter.current().delegate = HuskeVarselDelegat.delt
        HuskeVarsler.registrer()
        _ = HuskeStedsvarsler.delt
        Task { _ = await HuskeVarsler.spørOmLov() }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
}
#endif
