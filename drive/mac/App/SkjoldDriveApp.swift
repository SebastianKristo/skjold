import SwiftUI

/// Skjold Drive for Mac: en liten app med innlogging og status, og Skjold Drive som plassering i Finder
/// (File Provider-utvidelsen i ../FileProvider). Ligger også i menylinjen, så den kan følge med på endringer.
@main
struct SkjoldDriveApp: App {
    @StateObject private var modell = AppModell()

    var body: some Scene {
        Window("Skjold Drive", id: "hoved") {
            Hovedvindu()
                .environmentObject(modell)
        }
        .windowResizability(.contentSize)
        .windowStyle(.hiddenTitleBar)
        .commands {
            CommandGroup(after: .appInfo) {
                Button("Oppdater i TestFlight …") { modell.oppdater() }
            }
        }

        MenuBarExtra("Skjold Drive", systemImage: "shield.lefthalf.filled") {
            Menyinnhold()
                .environmentObject(modell)
        }
        .menuBarExtraStyle(.menu)
    }
}
