import AVFoundation
import MediaPlayer
import Observation
import UIKit

/// «Denne iPhonen»: spill det Skjold spiller på telefonen i stedet for i rommet.
/// Skjold fortsetter å spille, men dempet (POST /api/mute), så kø, neste/forrige, pause og spoling virker som før.
/// Telefonen speiler strømmen fra status `listen` (Skjolds /api/stream-proxy) og holder seg i takt med posisjonen.
/// Tilbake til rommet: lyden slås på igjen i Skjold, fra samme sted i låten.
@Observable @MainActor
final class LocalPlay {
    static let shared = LocalPlay()

    private(set) var on = false
    private(set) var vol: Double = {
        let v = UserDefaults.standard.double(forKey: "skjold-local-vol")
        return v > 0 ? v : 0.8
    }()

    @ObservationIgnored private var player: AVPlayer?
    @ObservationIgnored private var cur = ""
    @ObservationIgnored private var wasMuted = false
    @ObservationIgnored private var host = ""
    @ObservationIgnored private weak var m: AppModel?
    @ObservationIgnored private var commandsReady = false
    @ObservationIgnored private var artURL = ""
    @ObservationIgnored private var artwork: MPMediaItemArtwork?

    /// Kan det som spilles nå spilles på telefonen? (Radio og bibliotekene – ikke AirPlay, Blåtann, Spotify eller AUX.)
    private static let mutedKey = "skjold-local-muted-host"

    func can(_ m: AppModel) -> Bool { m.live && !m.actLyrionOnly && !(m.dev?.listen.isEmpty ?? true) }

    func start(_ m: AppModel) {
        guard let d = m.dev, !d.listen.isEmpty, let h = m.activeHost else { Haptics.warning(); return }
        self.m = m
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default)
        try? session.setActive(true)
        on = true
        host = h
        wasMuted = d.mute
        cur = ""
        setupCommands()
        sync(d, host: h)
        if !wasMuted {
            m.devSend("/api/mute", ["mute": true])
            UserDefaults.standard.set(h, forKey: Self.mutedKey)   // huskes til lyden er slått på igjen (se sync)
        }
        Haptics.success()
    }

    func stop() {
        guard on else { return }
        on = false
        let pos = player?.currentTime().seconds
        player?.pause()
        player?.replaceCurrentItem(with: nil)
        cur = ""
        if let m, let d = m.dev {
            if d.duration > 0, let pos, pos.isFinite, abs(Double(d.position) - pos) > 3 { m.devSend("/api/seek", ["pos": Int(pos)], on: host) }
            if !wasMuted { m.devSend("/api/mute", ["mute": false], on: host) }
        }
        UserDefaults.standard.removeObject(forKey: Self.mutedKey)
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        MPNowPlayingInfoCenter.default().playbackState = .stopped
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    // MARK: Apples mediespiller (låseskjerm, Dynamic Island, Kontrollsenter)

    /// Knappene i systemets mediespiller styrer Skjold (som knappene i appen), siden lyden følger Skjold.
    /// Handlerne kan kalles utenfor hovedtråden: de sender bare videre til hovedtråden (se `remote`).
    private func setupCommands() {
        guard !commandsReady else { return }
        commandsReady = true
        let c = MPRemoteCommandCenter.shared()
        Self.remote(c.playCommand) { _ in Task { @MainActor in LocalPlay.shared.command("play", 0) } }
        Self.remote(c.pauseCommand) { _ in Task { @MainActor in LocalPlay.shared.command("pause", 0) } }
        Self.remote(c.togglePlayPauseCommand) { _ in Task { @MainActor in LocalPlay.shared.command("toggle", 0) } }
        Self.remote(c.nextTrackCommand) { _ in Task { @MainActor in LocalPlay.shared.command("next", 0) } }
        Self.remote(c.previousTrackCommand) { _ in Task { @MainActor in LocalPlay.shared.command("prev", 0) } }
        Self.remote(c.changePlaybackPositionCommand) { t in Task { @MainActor in LocalPlay.shared.command("seek", t) } }
    }

    /// Kommando fra systemets mediespiller (på hovedtråden).
    func command(_ c: String, _ t: Double) {
        guard on, let m else { return }
        switch c {
        case "play": if !m.playing { m.togglePlay() }
        case "pause": if m.playing { m.togglePlay() }
        case "toggle": m.togglePlay()
        case "next": m.next()
        case "prev": m.prev()
        case "seek": m.seek(to: Int(t))
        default: break
        }
    }

    /// Legger til en handler som ikke er bundet til hovedtråden; `t` er ny posisjon ved spoling, ellers 0.
    nonisolated private static func remote(_ cmd: MPRemoteCommand, _ act: @escaping @Sendable (Double) -> Void) {
        cmd.isEnabled = true
        cmd.addTarget { e in
            act((e as? MPChangePlaybackPositionCommandEvent)?.positionTime ?? 0)
            return .success
        }
    }

    /// Omslaget til systemets mediespiller. Laget utenfor hovedtråden: iOS henter bildet fra en annen tråd.
    nonisolated private static func makeArtwork(_ img: UIImage) -> MPMediaItemArtwork {
        MPMediaItemArtwork(boundsSize: img.size) { _ in img }
    }

    /// Tittel, artist, omslag og fremdrift til systemets mediespiller.
    private func updateNowPlaying(_ d: DevStatus) {
        guard on, let m else { return }
        let np = m.np
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: np.t,
            MPMediaItemPropertyArtist: np.s,
            MPMediaItemPropertyAlbumTitle: d.album.isEmpty ? np.st : d.album,
            MPNowPlayingInfoPropertyPlaybackRate: d.playing ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyIsLiveStream: d.duration <= 0,
        ]
        if d.duration > 0 {
            info[MPMediaItemPropertyPlaybackDuration] = Double(d.duration)
            let t = player?.currentTime().seconds ?? Double(d.position)
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = t.isFinite ? t : Double(d.position)
        }
        if let artwork { info[MPMediaItemPropertyArtwork] = artwork }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        MPNowPlayingInfoCenter.default().playbackState = d.playing ? .playing : .paused
        // Omslaget (sang eller kanallogo) hentes én gang per bilde
        let src = d.coverURL.isEmpty ? (d.radioNow?.image ?? "") : d.coverURL
        let full = src.hasPrefix("/") ? DeviceLink.shared.coverURL(src, on: host) : src
        guard full != artURL else { return }
        artURL = full
        artwork = nil
        guard let url = URL(string: full), full.lowercased().hasPrefix("http") else { return }
        Task { [weak self] in
            guard let (data, _) = try? await URLSession.shared.data(from: url), let img = UIImage(data: data) else { return }
            guard let self, self.artURL == full, self.on else { return }
            self.artwork = Self.makeArtwork(img)
            var i = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
            i[MPMediaItemPropertyArtwork] = self.artwork
            MPNowPlayingInfoCenter.default().nowPlayingInfo = i
        }
    }

    func setVol(_ v: Double) {
        vol = max(0, min(1, v))
        player?.volume = Float(vol)
        UserDefaults.standard.set(vol, forKey: "skjold-local-vol")
    }

    /// Kalles for hver ny status fra det aktive rommet: ny strøm, pause/spill og posisjon.
    func sync(_ d: DevStatus, host: String) {
        // Appen ble lukket mens rommet var dempet av «Denne iPhonen»: slå lyden på igjen første gang vi ser rommet
        if !on, d.mute, UserDefaults.standard.string(forKey: Self.mutedKey) == host {
            UserDefaults.standard.removeObject(forKey: Self.mutedKey)
            Task { _ = await DeviceLink.shared.sendRaw("/api/mute", DeviceLink.json(["mute": false]), on: host, timeout: 6) }
        }
        guard on else { return }
        guard host == self.host else { stop(); return }   // byttet rom: lyden tilbake til rommet den kom fra
        guard !d.listen.isEmpty, let url = Net.url(host, d.listen) else { stop(); return }
        let track = d.duration > 0
        if d.listen != cur {
            cur = d.listen
            let item = AVPlayerItem(url: url)
            if let p = player { p.replaceCurrentItem(with: item) } else { player = AVPlayer(playerItem: item) }
            if track && d.position > 1 { player?.seek(to: CMTime(seconds: Double(d.position), preferredTimescale: 600)) }
        } else if track, let p = player {
            let t = p.currentTime().seconds
            if t.isFinite && abs(t - Double(d.position)) > 4 {
                p.seek(to: CMTime(seconds: Double(d.position), preferredTimescale: 600))
            }
        }
        player?.volume = Float(vol)
        if d.playing { player?.play() } else { player?.pause() }
        updateNowPlaying(d)
    }
}
