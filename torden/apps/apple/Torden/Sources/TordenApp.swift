import SwiftUI

/* ---------------- Skjold Torden for iPhone, iPad og Mac ---------------- */
// Været for stedene dine, fra din egen Torden-server. Data fra MET Norway (CC BY 4.0).
// Værsiden er den samme som i Skjoldlab-appen (Vaer/Lab). På Mac kjører appen som Mac Catalyst (samme kode som iPad).

@main
struct TordenApp: App {
    @State private var store: TordenStore
    /// Værsiden fra Skjoldlab leser og skriver `Store` (Vaer/Tilpasning/LabStore.swift).
    @State private var lab: Store
    #if os(iOS) && !targetEnvironment(macCatalyst)
    @Environment(\.scenePhase) private var appFase
    #endif

    init() {
        #if os(iOS) && !targetEnvironment(macCatalyst)
        // Velg Forhold før værkortene leser lagret modus ved oppstart.
        TVModus.nullstill()
        #endif
        let t = TordenStore()
        _store = State(initialValue: t)
        _lab = State(initialValue: Store(torden: t))
    }

    var body: some Scene {
        WindowGroup {
            RotView()
                .environment(store)
                .environment(lab)
                .task { await store.start() }
        }
        #if os(iOS) && !targetEnvironment(macCatalyst)
        .onChange(of: appFase) { _, ny in
            // Appens samlede fase: ikke nullstill når bare ett iPad-vindu eller et systemark blir inaktivt.
            // Gjør Forhold klart før appen åpnes igjen fra bakgrunnen.
            if ny == .background { TVModus.nullstill() }
        }
        #endif
    }
}

struct RotView: View {
    @Environment(TordenStore.self) private var store
    @Environment(Store.self) private var lab
    @Environment(\.scenePhase) private var fase

    var body: some View {
        Group {
            switch store.tilstand {
            case .starter:
                // Samme himmel som værsiden (sist kjente vær, ellers delvis skyet etter klokka), så oppstarten går
                // rett over i værsiden uten et fargeskifte.
                ZStack {
                    TVHimmel(w: lab.weatherFull)
                    ProgressView().tint(.white)
                }
            case .server, .innlogging, .oppsett:
                InnloggingView()
            case .klar:
                HovedView()
            }
        }
        .preferredColorScheme(.dark)
        // Ny bruker eller ny server: værsiden starter på nytt med stedene til den nye kontoen.
        .onChange(of: store.bruker?.id) { gammel, ny in
            if gammel != nil, gammel != ny { lab.nullstill() }
        }
        .onChange(of: fase) { _, ny in
            // Tilbake i appen etter en stund: hent været på nytt.
            if ny == .active, store.tilstand == .klar, let w = lab.weatherFull, Date().timeIntervalSince(w.loadedAt) > 15 * 60 {
                Task { await lab.loadWeatherFull(force: true) }
            }
        }
    }
}
