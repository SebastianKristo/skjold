import AVFoundation
import MediaPlayer

/// Avspilling på klokka: lokale filer til Bluetooth-hodetelefonene (lang lyd, som Musikk-appen).
final class WatchPlayer: NSObject, ObservableObject {
  static let shared = WatchPlayer()

  @Published private(set) var queue: [WTrack] = []
  @Published private(set) var index = 0
  @Published private(set) var playing = false

  private var player: AVPlayer?
  private var endObserver: NSObjectProtocol?
  private var statusObserver: NSKeyValueObservation?

  var current: WTrack? { queue.indices.contains(index) ? queue[index] : nil }

  override init() {
    super.init()
    setupRemoteCommands()
  }

  /// Spill en samling fra sang nr. `at` (bare sangene som er overført til klokka).
  func play(_ tracks: [WTrack], at: Int = 0, shuffle: Bool = false) {
    var list = tracks.filter { WatchStore.shared.isAvailable($0) }
    guard !list.isEmpty else { return }
    var start = 0
    if shuffle {
      list.shuffle()
    } else if tracks.indices.contains(at), let k = list.firstIndex(of: tracks[at]) {
      start = k
    }
    queue = list
    index = start
    startSession()
  }

  /// watchOS krever en lydøkt for «lang lyd»: systemet ber deg velge hodetelefoner hvis ingen er koblet til.
  private func startSession() {
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setCategory(.playback, mode: .default, policy: .longFormAudio, options: [])
    } catch {
      return
    }
    session.activate(options: []) { [weak self] ok, _ in
      DispatchQueue.main.async {
        guard ok else { return }
        self?.load(autoplay: true)
      }
    }
  }

  private func load(autoplay: Bool) {
    guard let t = current else { return }
    let item = AVPlayerItem(url: WatchStore.shared.fileURL(for: t.id))
    if let o = endObserver { NotificationCenter.default.removeObserver(o) }
    endObserver = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
      self?.next()
    }
    if let p = player {
      p.replaceCurrentItem(with: item)
    } else {
      let p = AVPlayer(playerItem: item)
      player = p
      // Systemet kan selv sette på pause (telefon, hodetelefoner som kobles fra). Da skal knappen vise det.
      statusObserver = p.observe(\.timeControlStatus) { [weak self] _, _ in
        DispatchQueue.main.async {
          guard let self, let p = self.player else { return }
          let spiller = p.timeControlStatus != .paused
          guard spiller != self.playing else { return }
          self.playing = spiller
          self.updateNowPlaying()
        }
      }
    }
    if autoplay {
      player?.play()
      playing = true
    }
    updateNowPlaying()
  }

  func toggle() {
    guard let p = player else { return }
    if playing { p.pause() } else { p.play() }
    playing.toggle()
    updateNowPlaying()
  }

  func next() {
    guard !queue.isEmpty else { return }
    if index + 1 < queue.count {
      index += 1
      load(autoplay: true)
    } else {
      player?.pause()
      playing = false
      index = 0
      load(autoplay: false)
    }
  }

  func previous() {
    guard !queue.isEmpty else { return }
    if let p = player, p.currentTime().seconds > 3 {
      p.seek(to: .zero)
      updateNowPlaying()
      return
    }
    index = max(0, index - 1)
    load(autoplay: playing)
  }

  private func updateNowPlaying() {
    guard let t = current else {
      MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      return
    }
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: t.title,
      MPMediaItemPropertyArtist: t.artist,
      MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0,
    ]
    if let a = t.album { info[MPMediaItemPropertyAlbumTitle] = a }
    if let d = t.durationMs { info[MPMediaItemPropertyPlaybackDuration] = d / 1000 }
    if let p = player {
      let s = p.currentTime().seconds
      if s.isFinite { info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = s }
    }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  private func setupRemoteCommands() {
    let c = MPRemoteCommandCenter.shared()
    c.playCommand.addTarget { [weak self] _ in
      if self?.playing == false { self?.toggle() }
      return .success
    }
    c.pauseCommand.addTarget { [weak self] _ in
      if self?.playing == true { self?.toggle() }
      return .success
    }
    c.togglePlayPauseCommand.addTarget { [weak self] _ in
      self?.toggle()
      return .success
    }
    c.nextTrackCommand.addTarget { [weak self] _ in
      self?.next()
      return .success
    }
    c.previousTrackCommand.addTarget { [weak self] _ in
      self?.previous()
      return .success
    }
  }
}
