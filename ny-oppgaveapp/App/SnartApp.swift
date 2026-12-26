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
                .modelContainer(handlinger.lager)
                // Et nytt lager gir nye visninger, så ingen side blander to kontoer.
                .id(ObjectIdentifier(handlinger.lager))
                .environment(handlinger)
                .environment(nav)
                .background(Temavindu(stil: tema == "lys" ? .light : tema == "mork" ? .dark : .unspecified))
                .onOpenURL { nav.aapne($0) }
        }
        // Sidene og arkene tilhører kontoen som var åpen.
        .onChange(of: ObjectIdentifier(handlinger.lager)) { nav.nullstill() }
        .onChange(of: fase) { _, ny in
            switch ny {
            case .active:
                nav.idag = .idag
                Konto.delt.lesDomene()
                handlinger.hentFraWidget()
                handlinger.synk?.snart(.zero)
                GlimtAIKonto.delt.oppdater()
            case .background:
                handlinger.fullforVentende()
                if handlinger.lagre() { Varsler.delt.fullforIBakgrunnen() }
                Bakgrunn.planlegg()
            default: break
            }
        }
        .backgroundTask(.appRefresh(Bakgrunn.id)) {
            await Handlinger.delt.hentFraWidget()
            await Varsler.delt.planlegg()
            await Bakgrunn.planlegg()
        }
    }
}

/// Setter lyst eller mørkt på hele vinduet. `preferredColorScheme` ville også bestemt fargen på klokka øverst,
/// og den skal være hvit over det blå feltet.
private struct Temavindu: UIViewRepresentable {
    let stil: UIUserInterfaceStyle

    func makeUIView(context: Context) -> Visning { Visning() }
    func updateUIView(_ v: Visning, context: Context) { v.stil = stil }

    final class Visning: UIView {
        var stil = UIUserInterfaceStyle.unspecified { didSet { window?.overrideUserInterfaceStyle = stil } }
        override func didMoveToWindow() {
            super.didMoveToWindow()
            window?.overrideUserInterfaceStyle = stil
        }
    }
}
