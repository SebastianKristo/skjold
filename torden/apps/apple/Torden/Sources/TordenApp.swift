import SwiftUI

/* ---------------- Skjold Torden for iPhone, iPad og Mac ---------------- */
// Været for stedene dine, fra din egen Torden-server. Data fra MET Norway (CC BY 4.0).

@main
struct TordenApp: App {
    @State private var store = TordenStore()

    var body: some Scene {
        WindowGroup {
            RotView()
                .environment(store)
                .task { await store.start() }
        }
        #if os(macOS)
        .defaultSize(width: 520, height: 900)
        .windowResizability(.contentMinSize)
        .commands {
            CommandGroup(replacing: .newItem) {}
            CommandMenu("Været") {
                Button("Oppdater") { Task { await store.lastVaer() } }.keyboardShortcut("r")
                Button("Søk etter sted") { store.underside = nil; store.fane = .steder }.keyboardShortcut("f")
                Divider()
                Button("Nå") { store.underside = nil; store.fane = .varsel; store.visning = .na }.keyboardShortcut("1")
                Button("10 dager") { store.underside = nil; store.fane = .varsel; store.visning = .tiDager }.keyboardShortcut("2")
                Button("21 dager") { store.underside = nil; store.fane = .varsel; store.visning = .tjueEn }.keyboardShortcut("3")
                Button("Forhold") { store.underside = nil; store.fane = .forhold }.keyboardShortcut("4")
                Button("Kart") { store.underside = nil; store.fane = .kart }.keyboardShortcut("5")
            }
        }
        #endif
    }
}

struct RotView: View {
    @Environment(TordenStore.self) private var store
    @Environment(\.scenePhase) private var fase

    var body: some View {
        Group {
            switch store.tilstand {
            case .starter:
                ZStack {
                    InnloggingBakgrunn(varm: false)
                    ProgressView().tint(.white)
                }
            case .server, .innlogging, .oppsett:
                InnloggingView()
            case .klar:
                HovedView()
            }
        }
        #if os(macOS)
        .frame(minWidth: 420, minHeight: 640)
        #endif
        .preferredColorScheme(.dark)
        .onChange(of: fase) { _, ny in
            // Tilbake i appen etter en stund: hent været på nytt.
            if ny == .active, store.tilstand == .klar, let t = store.vaer?.oppdatert,
               Date().timeIntervalSince1970 * 1000 - t > 15 * 60e3 {
                Task { await store.lastVaer() }
            }
        }
    }
}
