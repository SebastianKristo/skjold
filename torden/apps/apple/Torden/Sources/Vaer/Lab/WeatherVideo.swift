// Kopiert fra Skjoldlab: lab/apps/ios/FinansHub/Sources/WeatherVideo.swift, commit 446f5b3e.
// Ikke rediger her. Endre lab-koden eller torden/apps/apple/kopier-vaer-fra-lab.mjs og kjør skriptet på nytt.
import AVFoundation
import SwiftUI
import UIKit

/* ---------------- «Vær nå» som levende bakgrunn ---------------- */
// Serveren velger videoen (værtype × tid på døgnet i Oslo) og sender `video {key, url}` i /api/background når den er
// lastet ned (server/backgrounds/video.js). Appen henter fila én gang med innloggingen til Caches/vaervideo/<nøkkel>.mp4
// og spiller den dempet i løkke over bildet (BgPhotoLayer). Bildet fra Wx52Bg står som reserve til videoen er klar.
// Ingen video når animasjon er slått av, med redusert bevegelse, eller på mobilnett med «Kun på Wi-Fi» (da står bildet).

@MainActor
@Observable
final class WeatherVideo {
    static let shared = WeatherVideo()

    /// Lokal fil som spilles nå. nil = bare bildet.
    var fileURL: URL? = nil
    @ObservationIgnored private var loading: Set<String> = []

    private static var dir: URL {
        let base: URL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("vaervideo", isDirectory: true)
    }

    /// Kalles med svaret fra /api/background?type=weather. Laster ned videoen når den mangler lokalt.
    func update(_ store: Store, _ o: [String: Any]) async {
        guard store.photo == "weather", store.bgPrefs.animate,
              let v = JS.dict(o, "video"), let key = JS.str(v, "key"), let path = JS.str(v, "url"),
              key.range(of: "^[a-z_]+$", options: .regularExpression) != nil else { fileURL = nil; return }
        // Den forrige videoen står til den nye er lastet ned.
        // Ny video bare på Wi-Fi når brukeren har valgt det; den forrige står (eller bildet).
        guard let file = await file(key: key, path: path, store) else { return }
        if store.photo == "weather", fileURL != file { fileURL = file }
    }

    /// Lokal fil for en video (Caches/vaervideo/<nøkkel>.mp4), lastet ned med innloggingen når den mangler.
    /// Brukes av «Vær nå» og Vær-siden. nil når den ikke finnes og ikke kan hentes nå (Wi-Fi-valget, feil, lastes allerede).
    func file(key: String, path: String, _ store: Store) async -> URL? {
        guard key.range(of: "^[a-z_]+$", options: .regularExpression) != nil, path.hasPrefix("/api/background/video/") else { return nil }
        let file: URL = WeatherVideo.dir.appendingPathComponent("\(key).mp4")
        if FileManager.default.fileExists(atPath: file.path) { return file }
        if store.bgPrefs.wifiOnly && !store.onWifi { return nil }
        if loading.contains(key) { return nil }
        loading.insert(key)
        defer { loading.remove(key) }
        do {
            let data: Data = try await store.api.send51("GET", path, headers: ["Accept": "video/mp4"], timeout: 60)
            guard data.count > 1000 else { return nil }
            try FileManager.default.createDirectory(at: WeatherVideo.dir, withIntermediateDirectories: true)
            try data.write(to: file, options: .atomic)
            return file
        } catch {
            print("[Bakgrunn] Fikk ikke lastet værvideoen \(key): \(error.localizedDescription)")
            return nil
        }
    }

    /// Henter svaret på nytt (hvert 10. minutt fra Wx52Bg), så nytt tidsrom eller vær gir ny video.
    func refresh(_ store: Store) async {
        guard store.photo == "weather" else { fileURL = nil; return }
        let size: (w: Int, dpr: Int) = Store.bgPixelWidth()
        guard let d = try? await store.api.callAt("/api", "GET", "/background?type=weather&w=\(size.w)&dpr=\(size.dpr)") else { return }
        await update(store, JS.obj(d))
    }

    func stop() { fileURL = nil }
}

/// Dempet videoløkke som fyller rammen (AVPlayerLooper). Pauser i bakgrunnen, når visningen ikke er i et vindu, og i
/// Strømsparingsmodus. Videoen er usynlig til første bilde er klart (ingen svart ramme), og tones så inn over bildet under.
/// Lyden tar aldri over: økten er .ambient med mixWithOthers, så musikk fra andre apper spiller videre.
struct LoopingVideoView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PlayerView {
        let v = PlayerView()
        v.play(url)
        return v
    }

    func updateUIView(_ v: PlayerView, context: Context) {
        if v.current != url { v.play(url) }
    }

    static func dismantleUIView(_ v: PlayerView, coordinator: ()) { v.stop() }

    final class PlayerView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        private var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
        private var player: AVQueuePlayer? = nil
        private var looper: AVPlayerLooper? = nil
        private var observers: [NSObjectProtocol] = []
        private var readyObs: NSKeyValueObservation? = nil
        private var active: Bool = UIApplication.shared.applicationState != .background
        private(set) var current: URL? = nil

        override init(frame: CGRect) {
            super.init(frame: frame)
            isUserInteractionEnabled = false
            backgroundColor = .clear
            playerLayer.videoGravity = .resizeAspectFill
            playerLayer.backgroundColor = UIColor.clear.cgColor
            let nc = NotificationCenter.default
            observers = [
                nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] (_: Notification) in
                    MainActor.assumeIsolated { self?.active = false; self?.sync() }
                },
                nc.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] (_: Notification) in
                    MainActor.assumeIsolated { self?.active = true; self?.sync() }
                },
                nc.addObserver(forName: Notification.Name.NSProcessInfoPowerStateDidChange, object: nil, queue: .main) { [weak self] (_: Notification) in
                    MainActor.assumeIsolated { self?.sync() }
                },
            ]
        }

        required init?(coder: NSCoder) { fatalError("init(coder:) brukes ikke") }

        deinit {
            for o in observers { NotificationCenter.default.removeObserver(o) }
        }

        /// Spill bare når appen er aktiv, visningen ligger i et vindu og Strømsparing er av.
        private var shouldPlay: Bool {
            active && window != nil && !ProcessInfo.processInfo.isLowPowerModeEnabled
        }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            sync()
        }

        private func sync() {
            guard let p = player else { return }
            if shouldPlay {
                if p.timeControlStatus == .paused { PlayerView.useAmbientAudio(); p.play() }
            } else if p.timeControlStatus != .paused {
                p.pause()
            }
        }

        /// En dempet AVPlayer aktiverer likevel lydøkten. Med standardkategorien (.soloAmbient) stopper det musikk fra
        /// andre apper. .ambient + mixWithOthers lar den spille videre. Rører ikke økten når en annen del av appen bruker
        /// den (opplesning eller mikrofon).
        static func useAmbientAudio() {
            let s: AVAudioSession = AVAudioSession.sharedInstance()
            if s.category == .soloAmbient {
                try? s.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
            }
        }

        func play(_ url: URL) {
            stop()
            current = url
            let item = AVPlayerItem(url: url)
            // Bare så mye buffer som trengs for en lokal fil, og aldri lyd ut.
            item.preferredForwardBufferDuration = 2
            let q = AVQueuePlayer()
            q.isMuted = true
            q.preventsDisplaySleepDuringVideoPlayback = false
            q.automaticallyWaitsToMinimizeStalling = false
            q.audiovisualBackgroundPlaybackPolicy = .pauses
            looper = AVPlayerLooper(player: q, templateItem: item)
            player = q
            // Usynlig til første bilde er dekodet: ellers vises en svart ramme før videoen starter.
            playerLayer.opacity = 0
            playerLayer.player = q
            readyObs = playerLayer.observe(\.isReadyForDisplay, options: [.initial, .new]) { [weak self] l, _ in
                guard l.isReadyForDisplay else { return }
                DispatchQueue.main.async { MainActor.assumeIsolated { self?.reveal() } }
            }
            sync()
        }

        private func reveal() {
            guard playerLayer.opacity < 1 else { return }
            readyObs?.invalidate()
            readyObs = nil
            let fade = CABasicAnimation(keyPath: "opacity")
            fade.fromValue = playerLayer.presentation()?.opacity ?? 0
            fade.toValue = 1
            fade.duration = UIAccessibility.isReduceMotionEnabled ? 0 : 0.6
            fade.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
            playerLayer.opacity = 1
            playerLayer.add(fade, forKey: "fadeIn")
        }

        func stop() {
            readyObs?.invalidate()
            readyObs = nil
            player?.pause()
            looper?.disableLooping()
            looper = nil
            player = nil
            playerLayer.player = nil
            playerLayer.opacity = 0
            current = nil
        }
    }
}
