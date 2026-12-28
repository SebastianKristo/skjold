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
            try? await Task.sleep(for: .seconds(2))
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
    var body: some View {
        if !model.remoteKey.isEmpty {
            Section("Fjernkontroll") {
                Toggle("Tillat styring fra samme profil", isOn: Binding(get: { owner == model.remoteKey }, set: { owner = $0 ? model.remoteKey : "" }))
                if owner == model.remoteKey {
                    Text("Åpne appen og slå på fjernkontroll på begge enheter.").font(.caption)
                    if !remote.message.isEmpty { Text(remote.message) }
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
