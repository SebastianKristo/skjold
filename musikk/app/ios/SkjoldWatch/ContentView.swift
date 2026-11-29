import SwiftUI
import WatchKit

struct ContentView: View {
  @EnvironmentObject var store: WatchStore
  @EnvironmentObject var player: WatchPlayer

  var body: some View {
    NavigationStack {
      List {
        if let t = player.current {
          NavigationLink {
            PlayerScreen()
          } label: {
            HStack(spacing: 8) {
              Image(systemName: player.playing ? "waveform" : "pause.fill")
                .foregroundStyle(Color.accentSkjold)
              VStack(alignment: .leading, spacing: 1) {
                Text("Spilles nå").font(.caption2).foregroundStyle(.secondary)
                Text(t.title).lineLimit(1)
              }
            }
          }
        }
        if store.collections.isEmpty {
          VStack(alignment: .leading, spacing: 6) {
            Image(systemName: "applewatch").font(.title3).foregroundStyle(Color.accentSkjold)
            Text("Velg spillelister og album på iPhonen: Innstillinger → Apple Watch.")
              .font(.footnote)
              .foregroundStyle(.secondary)
          }
          .padding(.vertical, 6)
        }
        ForEach(store.collections) { c in
          NavigationLink {
            CollectionView(collection: c)
          } label: {
            CollectionRow(collection: c)
          }
        }
      }
      .navigationTitle("Skjold")
    }
  }
}

struct CoverImage: View {
  @EnvironmentObject var store: WatchStore
  let collectionId: String
  let size: CGFloat

  var body: some View {
    let _ = store.coverVersion
    Group {
      if let img = UIImage(contentsOfFile: store.coverURL(for: collectionId).path) {
        Image(uiImage: img).resizable().scaledToFill()
      } else {
        ZStack {
          Color.white.opacity(0.12)
          Image(systemName: "music.note.list").foregroundStyle(.secondary)
        }
      }
    }
    .frame(width: size, height: size)
    .clipShape(RoundedRectangle(cornerRadius: 6))
  }
}

struct CollectionRow: View {
  @EnvironmentObject var store: WatchStore
  let collection: WCollection

  var body: some View {
    let n = store.availableCount(collection)
    HStack(spacing: 10) {
      CoverImage(collectionId: collection.id, size: 36)
      VStack(alignment: .leading, spacing: 1) {
        Text(collection.name).lineLimit(2)
        Text(n < collection.tracks.count ? "\(n) av \(collection.tracks.count) sanger" : "\(collection.tracks.count) sanger")
          .font(.caption2)
          .foregroundStyle(.secondary)
      }
    }
  }
}

struct CollectionView: View {
  @EnvironmentObject var store: WatchStore
  @EnvironmentObject var player: WatchPlayer
  let collection: WCollection
  @State private var showPlayer = false

  var body: some View {
    let n = store.availableCount(collection)
    List {
      Section {
        Button {
          player.play(collection.tracks)
          showPlayer = true
        } label: {
          Label("Spill", systemImage: "play.fill")
        }
        .disabled(n == 0)
        Button {
          player.play(collection.tracks, shuffle: true)
          showPlayer = true
        } label: {
          Label("Tilfeldig", systemImage: "shuffle")
        }
        .disabled(n == 0)
      } footer: {
        if n < collection.tracks.count {
          Text("\(collection.tracks.count - n) sanger er ikke overført ennå. Det går raskest når klokka lader.")
        }
      }
      Section {
        ForEach(Array(collection.tracks.enumerated()), id: \.offset) { i, t in
          let ok = store.isAvailable(t)
          Button {
            player.play(collection.tracks, at: i)
            showPlayer = true
          } label: {
            VStack(alignment: .leading, spacing: 1) {
              Text(t.title).lineLimit(1)
                .foregroundStyle(player.current?.id == t.id ? Color.accentSkjold : Color.primary)
              Text(t.artist).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            }
          }
          .disabled(!ok)
          .opacity(ok ? 1 : 0.4)
        }
      }
    }
    .navigationTitle(collection.name)
    .navigationDestination(isPresented: $showPlayer) {
      PlayerScreen()
    }
  }
}

/// Systemets «Spilles nå» (som i Musikk-appen): kontroller, volum med Digital Crown og valg av hodetelefoner.
struct PlayerScreen: View {
  var body: some View {
    NowPlayingView()
  }
}

extension Color {
  static let accentSkjold = Color(red: 1.0, green: 0.42, blue: 0.35)
}
