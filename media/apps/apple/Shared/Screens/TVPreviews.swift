#if os(tvOS)
import SwiftUI
import AVFoundation

private final class SilentSurface: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
}
private struct SilentVideo: UIViewRepresentable {
    let player: AVPlayer
    func makeUIView(context: Context) -> SilentSurface {
        let view = SilentSurface()
        (view.layer as? AVPlayerLayer)?.videoGravity = .resizeAspectFill
        return view
    }
    func updateUIView(_ view: SilentSurface, context: Context) {
        (view.layer as? AVPlayerLayer)?.player = player
    }
}

struct TVPreview: View {
    let model: AppModel
    let item: ItemSummary
    let background: Bool
    @Environment(\.accessibilityReduceMotion) private var reduce
    @Environment(\.scenePhase) private var scene
    @AppStorage("tvPreviews") private var enabled = true
    @State private var preview: AVPlayer?
    var body: some View {
        ZStack {
            if let preview {
                SilentVideo(player: preview)
                if background {
                    LinearGradient(colors: [.black.opacity(0.95), .black.opacity(0.12)], startPoint: .leading, endPoint: .trailing)
                    LinearGradient(colors: [.clear, Brand.background], startPoint: .top, endPoint: .bottom)
                }
            }
        }
        .allowsHitTesting(false)
        .animation(reduce ? nil : .easeInOut(duration: 0.4), value: preview != nil)
        .task(id: "\(item.id)-\(scene)-\(enabled)-\(reduce)") {
            guard scene == .active, enabled, !reduce, !model.isDemo else { return }
            let api = model.api
            do {
                try await Task.sleep(for: .milliseconds(background ? 2800 : 400))
                if background, PlayerController.active != nil { return }
                guard item.type == .movie || item.type == .episode else { return }
                let data = try await api.data("GET", "/api/items/\(APIClient.pathComponent(item.id))/preview.mp4")
                try Task.checkCancellation()
                let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".mp4")
                try data.write(to: url, options: .atomic)
                defer { try? FileManager.default.removeItem(at: url) }
                let player = AVPlayer(url: url)
                player.isMuted = true
                player.allowsExternalPlayback = false
                defer {
                    player.pause()
                    player.replaceCurrentItem(with: nil)
                    if preview === player { preview = nil }
                }
                try Task.checkCancellation()
                player.play()
                for _ in 0..<64 {
                    try await Task.sleep(for: .milliseconds(250))
                    if background && PlayerController.active != nil || player.status == .failed || player.currentTime().seconds >= 11.9 { return }
                    if player.timeControlStatus == .playing { preview = player }
                }
            } catch { /* Behold omslaget ved avbrudd eller manglende støtte. */ }
        }
    }
}

struct TVPreviewTimeline: View {
    let controller: PlayerController
    @State private var time: Double = 0
    var body: some View {
        if let sheet = controller.info?.trickplay, let duration = controller.info?.duration {
            let step = max(10, sheet.interval)
            HStack(spacing: 42) {
                ForEach([-1,0,1], id: \.self) { n in
                    let position = max(0, min(duration-1, time + Double(n)*step))
                    VStack {
                        TrickplayThumbnail(trickplay: sheet, time: position, width: n == 0 ? 560 : 350)
                            .opacity(n == 0 ? 1 : 0.65)
                        Text(String(format: "%d:%02d", Int(position)/60, Int(position)%60)).monospacedDigit()
                    }
                }
            }
            .environment(controller.model)
            .focusable()
            .onAppear { time = controller.currentTime }
            .onMoveCommand { direction in
                if direction == .left { time = max(0,time-step) }
                if direction == .right { time = min(max(0,duration-1),time+step) }
            }
            .onTapGesture { controller.seek(to: time); controller.play() }
        }
    }
}

struct TVPosterRest: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var index = 0
    let movies: [ItemSummary]
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if !movies.isEmpty {
                let item = movies[index % movies.count]
                RemoteImage(url: model.api.imageURL(item.posterUrl, width: 900), placeholderSymbol: "film")
                    .frame(width: 540, height: 810).clipped()
                    .offset(x: CGFloat(index % 3 - 1) * 480).id(item.id)
                    .transition(.opacity)
            }
        }
        .focusable()
        .onExitCommand { dismiss() }
        .onMoveCommand { _ in dismiss() }
        .onTapGesture { dismiss() }
        .onPlayPauseCommand { dismiss() }
        .task {
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(10)) } catch { return }
                if PlayerController.active != nil || model.showProfilePicker { dismiss(); return }
                withAnimation(reduce ? nil : .easeInOut(duration: 1)) { index += 1 }
            }
        }
    }
}
#endif
