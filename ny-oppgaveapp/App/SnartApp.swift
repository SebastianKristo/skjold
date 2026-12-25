import SwiftData
import SwiftUI

@main
struct SnartApp: App {
    @Environment(\.scenePhase) private var fase
    @AppStorage(Nokkel.tema, store: .felles) private var tema = "system"
    private let handlinger: Handlinger
    @State private var nav = Navigasjon()

    init() {
        Nokkel.registrer()
        handlinger = Handlinger.delt
        Varsler.delt.start()
        #if DEBUG
        Demo.start(handlinger)
        #endif
    }

    var body: some Scene {
        WindowGroup {
            Rotvisning()
                .environment(handlinger)
                .environment(nav)
                .preferredColorScheme(tema == "lys" ? .light : tema == "mork" ? .dark : nil)
                .onOpenURL { nav.aapne($0) }
        }
        .modelContainer(handlinger.lager)
        .onChange(of: fase) { _, ny in
            switch ny {
            case .active:
                nav.idag = .idag
                handlinger.hentFraWidget()
            case .background:
                handlinger.fullforVentende()
                handlinger.lagre()
                Bakgrunn.planlegg()
            default: break
            }
        }
        .backgroundTask(.appRefresh(Bakgrunn.id)) {
            await Varsler.delt.planlegg()
            await Bakgrunn.planlegg()
        }
    }
}
