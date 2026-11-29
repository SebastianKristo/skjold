import SwiftUI

/// Skjold på Apple Watch: spillelistene og albumene du har valgt på iPhonen (Innstillinger → Apple Watch)
/// ligger lagret på klokka og spilles derfra, også uten iPhonen i nærheten.
@main
struct SkjoldWatchApp: App {
  @StateObject private var store = WatchStore.shared
  @StateObject private var player = WatchPlayer.shared

  var body: some Scene {
    WindowGroup {
      ContentView()
        .environmentObject(store)
        .environmentObject(player)
    }
  }
}
