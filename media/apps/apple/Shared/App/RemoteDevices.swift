import SwiftUI
import AVFoundation

struct ScreenPeer: Codable, Identifiable {
    let id, name, title, itemId: String
    let position: Double
    let paused: Bool
}
private struct PeerReply: Decodable {
    struct Command: Decodable {
        let action, itemId: String
        let position: Double
    }
    let devices: [ScreenPeer]
    let command: Command?
}
private struct PeerAction: Encodable {
    let target, action: String
    let position: Double
    let source: String?
}

@MainActor @Observable final class RemoteDevices {
    static let shared = RemoteDevices()
    var peers: [ScreenPeer] = []
    var message = ""
    let id = UUID().uuidString
    #if os(tvOS)
    let name = "Apple TV"
    #elseif os(macOS)
    let name = "Mac"
    #else
    var name: String { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }
    #endif

    func poll(_ model: AppModel) async {
        let api = model.api
        while !Task.isCancelled {
            var nextPoll = Duration.seconds(2)
            let player = PlayerController.active
            if player?.partySync == nil && player?.isOffline != true {
                let peer = ScreenPeer(id: id, name: name, title: player?.title ?? "", itemId: player?.itemId ?? "",
                                      position: max(0, player?.currentTime ?? 0), paused: player?.player.timeControlStatus != .playing)
                do {
                    let reply: PeerReply = try await api.send("POST", "/api/me/remote", body: peer)
                    guard !Task.isCancelled else { return }
                    guard player === PlayerController.active, player?.partySync == nil else { continue }
                    peers = reply.devices
                    message = ""
                    if let c = reply.command {
                        if c.action == "open" {
                            if let player { player.partyOpen(itemId: c.itemId, at: c.position) }
                            else { model.play(c.itemId, startPosition: c.position) }
                        } else if let player, player.itemId == c.itemId {
                            nextPoll = .milliseconds(200)
                            switch c.action {
                            case "play": player.play()
                            case "pause": player.pause()
                            case "seek": player.seek(to: c.position)
                            default: break
                            }
                        }
                    }
                } catch {
                    if !Task.isCancelled { message = "Får ikke kontakt med fjernstyring."; peers = [] }
                }
            } else { peers = [] }
            try? await Task.sleep(for: nextPoll)
        }
    }
}

struct RemoteLink: ViewModifier {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var phase
    @AppStorage("remoteOwner") private var owner = ""
    func body(content: Content) -> some View {
        let key = model.remoteKey
        let allowed = owner == key && !key.isEmpty && phase == .active
        content.task(id: allowed ? key : "") {
            RemoteDevices.shared.peers = []
            if allowed { await RemoteDevices.shared.poll(model) }
        }
    }
}
extension AppModel {
    var remoteKey: String {
        guard phase == .ready, !isDemo, !showProfilePicker, let user, let serverURL else { return "" }
        return serverURL.absoluteString + "|" + user.id
    }
}
struct RemoteControls: View {
    @Environment(AppModel.self) private var model
    @AppStorage("remoteOwner") private var owner = ""
    private let remote = RemoteDevices.shared
    #if os(iOS)
    @State private var presenting = false
    #endif
    var body: some View {
        if !model.remoteKey.isEmpty {
            Section("Fjernkontroll") {
                Toggle("Tillat styring fra samme profil", isOn: Binding(get: { owner == model.remoteKey }, set: { owner = $0 ? model.remoteKey : "" }))
                if owner == model.remoteKey {
                    Text("Åpne appen og slå på fjernkontroll på begge enheter.").font(.caption)
                    if !remote.message.isEmpty { Text(remote.message) }
                    #if os(iOS)
                    Button("Åpne fjernkontroll", systemImage: "appletvremote.gen4") { presenting = true }
                        .sheet(isPresented: $presenting) { PlaybackRemote(send: send) }
                    #else
                    ForEach(remote.peers) { p in
                        Text(p.name + (p.id == remote.id ? " · her" : "") + "   " + p.title)
                        if !p.itemId.isEmpty {
                            HStack {
                                Button("−15 s") { send(p, "seek", max(0, p.position-15)) }
                                Button(p.paused ? "Spill" : "Pause") { send(p, p.paused ? "play" : "pause") }
                                Button("+15 s") { send(p, "seek", p.position+15) }
                            }.buttonStyle(.bordered)
                            ForEach(remote.peers.filter { $0.id != p.id }) { other in
                                Button("Flytt til " + other.name) { send(other, "move", 0, p.id) }
                            }
                        }
                    }
                    #endif
                }
            }
        }
    }
    private func send(_ peer: ScreenPeer, _ action: String, _ position: Double = 0, _ source: String? = nil) {
        Task {
            do { try await model.api.perform("POST", "/api/me/remote/control", body: PeerAction(target: peer.id, action: action, position: position, source: source)) }
            catch { remote.message = "Enheten eller filmen er utilgjengelig." }
        }
    }
}

#if os(iOS)
private struct PlaybackRemote: View {
    let send: (ScreenPeer, String, Double, String?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var choice: String?
    private let remote = RemoteDevices.shared
    private let gold = Color(red: 0.94, green: 0.77, blue: 0.42)

    private var selected: ScreenPeer? {
        if let choice { return remote.peers.first { $0.id == choice } }
        return remote.peers.first { $0.id != remote.id && !$0.itemId.isEmpty }
            ?? remote.peers.first { !$0.itemId.isEmpty } ?? remote.peers.first { $0.id != remote.id }
    }

    private func name(_ p: ScreenPeer) -> String {
        p.name + (p.id == remote.id ? " · her" : "")
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 22) {
                    Menu {
                        ForEach(remote.peers) { p in
                            Button(name(p) + (p.title.isEmpty ? "" : " · " + p.title)) { choice = p.id }
                        }
                    } label: {
                        Label(selected.map(name) ?? "Velg enhet", systemImage: "tv")
                        Image(systemName: "chevron.down")
                    }.buttonStyle(.bordered).buttonBorderShape(.capsule).controlSize(.large)
                    if let p = selected, !p.itemId.isEmpty {
                        controls(p).onAppear { if choice == nil { choice = p.id } }
                    } else {
                        ContentUnavailableView("Venter på avspilling", systemImage: "tv", description: Text("Slå på fjernkontroll på begge enheter med samme profil. Start en film eller episode og velg enheten over."))
                    }
                    if !remote.message.isEmpty { Text(remote.message).font(.callout) }
                }.frame(maxWidth: 420).padding().frame(maxWidth: .infinity)
            }
            .navigationTitle("Fjernkontroll").navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Ferdig") { dismiss() } }
        }.tint(gold).preferredColorScheme(.dark)
    }

    @ViewBuilder private func controls(_ p: ScreenPeer) -> some View {
        let toggle = { send(p, p.paused ? "play" : "pause", 0, nil) }
        let seek = { (seconds: Double) in send(p, "seek", max(0, p.position + seconds), nil) }
        VStack(spacing: 6) {
            Text(p.title.isEmpty ? "Avspilling" : p.title).font(.title2.bold()).multilineTextAlignment(.center)
            Text((p.paused ? "Pauset" : "Spiller") + String(format: " · %d:%02d", Int(p.position)/60, Int(p.position)%60)).monospacedDigit().foregroundStyle(.secondary)
        }
        VStack(spacing: 16) {
            Image(systemName: "arrow.left.and.right").font(.largeTitle)
            Text("Sveip for å spole").bold()
            Text("Trykk for å spille eller pause").font(.footnote).foregroundStyle(.secondary)
        }.frame(maxWidth: .infinity, minHeight: 225).background(.thinMaterial, in: RoundedRectangle(cornerRadius: 32))
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 28).onEnded { v in
                if abs(v.translation.width) > abs(v.translation.height) { seek(v.translation.width > 0 ? 15 : -15) }
            }.exclusively(before: TapGesture().onEnded { toggle() }))
            .accessibilityHidden(true)
        HStack(spacing: 22) {
            Button { seek(-15) } label: { Image(systemName: "gobackward.15").frame(width: 58,height: 58) }.accessibilityLabel("15 sekunder tilbake")
            Button(action: toggle) {
                Image(systemName: p.paused ? "play.fill" : "pause.fill").foregroundStyle(.black).frame(width: 76,height: 76).background(gold, in: Circle())
            }.accessibilityLabel(p.paused ? "Spill" : "Pause")
            Button { seek(15) } label: { Image(systemName: "goforward.15").frame(width: 58,height: 58) }.accessibilityLabel("15 sekunder frem")
        }.font(.title)
        Menu {
            ForEach(remote.peers.filter { $0.id != p.id }) { other in
                Button(name(other)) { send(other, "move", 0, p.id) }
            }
        } label: { Label("Flytt avspilling", systemImage: "airplayvideo") }
            .buttonStyle(.bordered).controlSize(.large).disabled(remote.peers.count < 2)
    }
}
#endif
