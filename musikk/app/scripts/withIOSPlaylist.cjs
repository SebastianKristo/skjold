// Expo Audio 58 melder bare readyToPlay. AVQueuePlayer kan gå videre
// fra en mislykket strøm før observatøren av status får sett feilen.
const fs = require('node:fs');
const path = require('node:path');

function patchErrors(source) {
  if (source.includes('item === self.ref.currentItem, item.status == .readyToPlay,')) return source;
  function replace(before, after) {
    if (source.includes(after)) return;
    if (source.split(before).length !== 2) throw Error('Kontroller iOS-køen etter oppdatering av expo-audio');
    source = source.replace(before, after);
  }
  replace('    ref.playImmediately(atRate: rate)', '    ref.automaticallyWaitsToMinimizeStalling = true\n    ref.rate = rate');
  replace('  private func setupPublisher() {', `  private func reportFailedItem(_ index: Int) {
    ref.pause()
    updateStatus(with: ["currentIndex": index, "playing": false, "error": ["code": "item_failed"]])
  }

  private func setupPublisher() {`);
  replace('        if status == .readyToPlay {', `        if status == .failed, self.ref.currentItem?.status == .failed {
          self.reportFailedItem(self.currentTrackIndex)
        } else if status == .readyToPlay {`);
  replace('        if index != self.previousTrackIndex {', `        let previous = self.previousTrackIndex
        if index != previous, self.playerItems.indices.contains(previous),
           self.playerItems[previous]?.status == .failed {
          self.reportFailedItem(previous)
          return
        }
        if index != self.previousTrackIndex {`);
  // Musikk oppretter en tom kø. Behold kildene, men gi AVQueuePlayer
  // bare aktiv strøm slik at en feil aldri kan tømme resten av køen.
  replace(`    ref.actionAtItemEnd = mode == .single ? .pause : .advance`, `    ref.actionAtItemEnd = .pause // mode`);
  replace(`    ref.actionAtItemEnd = loopMode == .single ? .pause : .advance`, `    ref.actionAtItemEnd = .pause // loopMode`);
  replace(`      ref.advanceToNextItem()`, `      skipTo(index: currentTrackIndex + 1)`);
  replace(`    sources.append(source)
    let item = AudioUtils.createAVPlayerItem(from: source)
    if let item {
      ref.insert(item, after: nil)
    }
    playerItems.append(item)`, `    sources.append(source)
    playerItems.append(nil)
    if sources.count == 1 {
      rebuildPlaylist(startingAt: 0)
    }`);
  replace(`    var items = [AVPlayerItem?](repeating: nil, count: sources.count)
    for i in index..<sources.count {
      items[i] = AudioUtils.createAVPlayerItem(from: sources[i])
    }
    playerItems = items

    ref.removeAllItems()
    for i in index..<sources.count {
      if let item = items[i] {
        ref.insert(item, after: nil)
      }
    }
  }`, `    ref.removeAllItems()
    playerItems = [AVPlayerItem?](repeating: nil, count: sources.count)
    guard validIndex(index) else { return }
    guard let item = AudioUtils.createAVPlayerItem(from: sources[index]) else {
      reportFailedItem(index)
      return
    }
    playerItems[index] = item
    ref.insert(item, after: nil)
  }`);
  replace(`    let wasPlaying = isPlaying
    let resumeIndex: Int`, `    if ref.currentItem != nil && index > currentTrackIndex {
      sources.insert(source, at: index)
      playerItems.insert(nil, at: index)
      updateStatus(with: ["trackCount": trackCount])
      return
    }
    let wasPlaying = isPlaying
    let resumeIndex: Int`);
  replace(`    let wasPlaying = isPlaying
    rebuildPlaylist(startingAt: index)`, `    let wasPlaying = isPlaying || ref.rate > 0 || ref.timeControlStatus == .waitingToPlayAtSpecifiedRate
    rebuildPlaylist(startingAt: index)`);
  replace(`      let wasPlaying = isPlaying
      rebuildPlaylist(startingAt: currentTrackIndex - 1)
      if wasPlaying {
        play(at: currentRate)
      }`, `      skipTo(index: currentTrackIndex - 1)`);
  replace(`      queue: nil
    ) { [weak self] notification in`, `      queue: .main
    ) { [weak self] notification in`);
  replace(`            let item = notification.object as? AVPlayerItem,`, `            let item = notification.object as? AVPlayerItem,
            item === self.ref.currentItem, item.status == .readyToPlay,`);
  replace(`      let isLastTrack = finishedIndex >= self.sources.count - 1`, `      guard item.currentTime().seconds > 0 else {
        self.reportFailedItem(finishedIndex)
        return
      }
      let isLastTrack = finishedIndex >= self.sources.count - 1
      if !isLastTrack && self.loopMode != .single {
        self.skipTo(index: finishedIndex + 1)
        self.play(at: self.currentRate)
        return
      }`);
  replace(`      self.updateStatus(with: ["currentTime": time.seconds])`, `      self.updateStatus(with: ["currentTime": self.currentTime])`);
  return source;
}

// Sanger rett fra YouTube starter på første lyd, og neste sang gjøres klar mens denne spiller.
// Bare én sang i forkant. Alt som endrer køen etter den aktive, kaster den.
// Sanger fra biblioteket feiler av og til på første forespørsel (AVPlayer -11800) og virker på den neste.
// Spilleren prøver derfor én gang til selv, med en helt vanlig forespørsel, før feilen meldes til appen.
// Feilen som meldes, sier også hva som lå under, så årsaken kan leses i feilsøkingsloggen.
function patchNyttForsok(source) {
  if (source.includes('func retryPlain(')) return source;
  const bytt = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Kontroller nytt forsøk i expo-audio: ' + before);
    source = source.replace(before, () => after);
  };
  bytt(`    registerTimeObserver()
    let quickStart`, `    registerTimeObserver()
    wantedRate = rate
    let quickStart`);
  bytt(`  func pause() {
    ref.pause()`, `  func pause() {
    wantedRate = 0
    ref.pause()`);
  bytt(`    ref.pause()
    let itemErrorCode = (ref.currentItem?.error as NSError?)?.code ?? 0
    updateStatus(with: ["currentIndex": index, "playing": false, "error": ["code": "item_failed", "message": "AVPlayer " + String(itemErrorCode)]])`,
  `    if retryPlain(index) { return }
    ref.pause()
    let itemError = ref.currentItem?.error as NSError?
    let itemErrorCode = itemError?.code ?? 0
    var detail = "AVPlayer " + String(itemErrorCode)
    if let under = itemError?.userInfo[NSUnderlyingErrorKey] as? NSError { detail += " (" + under.domain + " " + String(under.code) + ")" }
    if let event = ref.currentItem?.errorLog()?.events.last { detail += " http " + String(event.errorStatusCode) }
    if let last = plainRetry, Date().timeIntervalSince(last.at) < 30 { detail += ", også etter nytt forsøk" }
    updateStatus(with: ["currentIndex": index, "playing": false, "error": ["code": "item_failed", "message": detail]])`);
  bytt('  private weak var reportedFailure: AVPlayerItem?', `  private weak var reportedFailure: AVPlayerItem?
  private var wantedRate: Float = 0
  private var plainRetry: (url: String, at: Date)?

  /// Sangen fra biblioteket feilet før lyden kom: prøv én gang til med en vanlig forespørsel, uten hurtigstart.
  private func retryPlain(_ index: Int) -> Bool {
    guard index == currentTrackIndex, validIndex(index), let failed = ref.currentItem, failed.status == .failed,
          playerItems.indices.contains(index), playerItems[index] === failed,
          !(failed.currentTime().seconds > 0), sources[index].headers == nil, let url = sources[index].uri,
          url.scheme == "https" || url.scheme == "http",
          url.deletingLastPathComponent().path.hasSuffix("/api/stream") else { return false }
    if let last = plainRetry, last.url == url.absoluteString, Date().timeIntervalSince(last.at) < 30 { return false }
    plainRetry = (url.absoluteString, Date())
    var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
    parts?.fragment = nil
    let item = AVPlayerItem(url: parts?.url ?? url)
    dropPrepared()
    playerItems[index] = item
    quickStartItem = nil
    ref.automaticallyWaitsToMinimizeStalling = true
    ref.replaceCurrentItem(with: item)
    if wantedRate > 0 { ref.rate = wantedRate }
    return true
  }`);
  return source;
}

// Oppgrader en tidligere lappet installasjon: HLS fra YouTube skal ikke hurtigstartes.
function patchHlsStart(source) {
  const gammel = `      item = directItem(url, headers: source.headers)
      // Ikke vent på full buffer. Vanlig bufring overtar etter første fremdrift.
      item?.preferredForwardBufferDuration = 1
      quickStartItem = item
    } else {`;
  const klar = '    quickStartItem = item.isPlaybackLikelyToKeepUp ? nil : item\n';
  if (source.includes(klar)) source = source.replace(klar, () => `    let hls = ((item.asset as? AVURLAsset)?.url.host ?? "").hasPrefix("manifest.")
    quickStartItem = item.isPlaybackLikelyToKeepUp || hls ? nil : item
`);
  if (!source.includes(gammel)) return source;
  return source.replace(gammel, () => `      item = directItem(url, headers: source.headers)
      // HLS starter selv når første bit er hentet. Med hurtigstart blir den stående stille på 0 sekunder.
      let hls = (url.host ?? "").hasPrefix("manifest.")
      if !hls { item?.preferredForwardBufferDuration = 1 }
      quickStartItem = hls ? nil : item
    } else {`);
}

function patchYtStart(source) {
  if (source.includes('func prepareNext()')) return source;
  const bytt = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Kontroller YouTube-start i expo-audio: ' + before);
    source = source.replace(before, () => after);
  };
  bytt(`      quickStartItem = url.fragment == "skjold-mp3" ? item : nil
    } else {`, `      quickStartItem = url.fragment == "skjold-mp3" ? item : nil
    } else if let url = source.uri, isDirectYouTube(url) {
      item = directItem(url, headers: source.headers)
      // HLS starter selv når første bit er hentet. Med hurtigstart blir den stående stille på 0 sekunder.
      let hls = (url.host ?? "").hasPrefix("manifest.")
      if !hls { item?.preferredForwardBufferDuration = 1 }
      quickStartItem = hls ? nil : item
    } else {`);
  bytt('  private func rebuildPlaylist(startingAt index: Int) {', `  private func isDirectYouTube(_ url: URL) -> Bool {
    url.scheme == "https" && (url.host ?? "").hasSuffix(".googlevideo.com")
  }

  private func directItem(_ url: URL, headers: [String: String]?) -> AVPlayerItem {
    AVPlayerItem(asset: AVURLAsset(url: url, options: headers.map { ["AVURLAssetHTTPHeaderFieldsKey": $0] }))
  }

  private func prepareNext() {
    let index = currentTrackIndex + 1
    guard loopMode != .single, validIndex(index), playerItems.indices.contains(index), playerItems[index] == nil,
          ref.currentItem?.isPlaybackLikelyToKeepUp == true, let url = sources[index].uri else { return }
    let name = url.lastPathComponent
    let folder = url.deletingLastPathComponent().path
    let youtube = name.hasPrefix("youtube:") || folder.hasSuffix("/api/yt/stream")
    let library = (url.scheme == "https" || url.scheme == "http") &&
      (youtube || folder.hasSuffix("/api/stream")) && !name.hasPrefix("bok:")
    // Via serveren: gi telefonen tid til å finne sin egen adresse først.
    guard isDirectYouTube(url) || (library && (!youtube || currentTime > 10)) else { return }
    let item: AVPlayerItem
    if library {
      var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
      parts?.fragment = nil
      item = AVPlayerItem(url: parts?.url ?? url)
    } else {
      item = directItem(url, headers: sources[index].headers)
    }
    item.preferredForwardBufferDuration = 15
    playerItems[index] = item
    ref.insert(item, after: ref.currentItem)
  }

  private func dropPrepared() {
    for index in playerItems.indices where index > currentTrackIndex {
      if let item = playerItems[index] {
        ref.remove(item)
        playerItems[index] = nil
      }
    }
  }

  /** Bruker sangen som er gjort klar. Gir false når den mangler eller feilet. */
  private func startPrepared(_ index: Int) -> Bool {
    guard index == currentTrackIndex + 1, playerItems.indices.contains(index), let item = playerItems[index],
          item.status != .failed, ref.items().count == 2, ref.items().last === item else { return false }
    item.preferredForwardBufferDuration = 0
    let hls = ((item.asset as? AVURLAsset)?.url.host ?? "").hasPrefix("manifest.")
    quickStartItem = item.isPlaybackLikelyToKeepUp || hls ? nil : item
    ref.advanceToNextItem()
    // Slipp lyden til sangen som er ferdig. Går du tilbake, åpnes den på nytt.
    if playerItems.indices.contains(index - 1) { playerItems[index - 1] = nil }
    return true
  }

  private func rebuildPlaylist(startingAt index: Int) {`);
  bytt(`    let wasPlaying = isPlaying || ref.rate > 0 || ref.timeControlStatus == .waitingToPlayAtSpecifiedRate
    rebuildPlaylist(startingAt: index)`, `    let wasPlaying = isPlaying || ref.rate > 0 || ref.timeControlStatus == .waitingToPlayAtSpecifiedRate
    if !startPrepared(index) {
      rebuildPlaylist(startingAt: index)
    }`);
  bytt(`    if ref.currentItem != nil && index > currentTrackIndex {
      sources.insert(source, at: index)`, `    if ref.currentItem != nil && index > currentTrackIndex {
      dropPrepared()
      sources.insert(source, at: index)`);
  bytt(`    } else if index < playerItems.count {
      if let item = playerItems[index] {
        ref.remove(item)
      }`, `    } else if index < playerItems.count {
      dropPrepared()`);
  bytt(`  func setLoopMode(_ mode: LoopMode) {
    loopMode = mode`, `  func setLoopMode(_ mode: LoopMode) {
    loopMode = mode
    if mode == .single { dropPrepared() }`);
  bytt(`      self.updateStatus(with: ["currentTime": self.currentTime])
    }
  }`, `      if self.isPlaying, self.currentTime > 1 { self.prepareNext() }
      self.updateStatus(with: ["currentTime": self.currentTime])
    }
  }`);
  return source;
}

// Karaoke på telefonen: et filter i lydstrømmen til sangen som spilles. Virker ikke på HLS, så appen gir en vanlig fil da.
function patchVokal(source) {
  if (source.includes('func setVocal(')) return source;
  const bytt = (before, after) => {
    if (source.split(before).length !== 2) throw Error('Kontroller karaoke i expo-audio: ' + before);
    source = source.replace(before, () => after);
  };
  bytt('import AVFoundation\n', 'import AVFoundation\nimport Accelerate\nimport MediaToolbox\n');
  bytt('  private weak var quickStartItem: AVPlayerItem?', `  private weak var vocalItem: AVPlayerItem?
  private var vocalFilter: VocalFilter?
  private var pendingVocal: (item: AVPlayerItem, level: Float)?
  private weak var quickStartItem: AVPlayerItem?`);
  bytt('  private func isDirectYouTube(_ url: URL) -> Bool {', `  /// 1 er originalen. Gjelder bare sangen som spilles nå. false: sangen er ikke i stereo, eller lyden kan ikke filtreres.
  func setVocal(_ level: Double) -> Bool {
    guard let item = ref.currentItem else { return false }
    let level = Float(min(1, max(0, level)))
    if let vocalFilter, vocalItem === item {
      vocalFilter.level = level
      return true
    }
    pendingVocal = nil
    guard level < 1 else { return true }
    guard item.status == .readyToPlay else {
      pendingVocal = (item, level)
      return item.status != .failed
    }
    guard let track = item.tracks.compactMap({ $0.assetTrack }).first(where: { $0.mediaType == .audio }),
          let format = track.formatDescriptions.first,
          let stream = CMAudioFormatDescriptionGetStreamBasicDescription(format as! CMAudioFormatDescription),
          stream.pointee.mChannelsPerFrame == 2,
          let filter = VocalFilter(), let mix = filter.mix(for: track) else { return false }
    filter.level = level
    item.audioMix = mix
    vocalFilter = filter
    vocalItem = item
    return true
  }

  private func isDirectYouTube(_ url: URL) -> Bool {`);
  bytt('          self.updateStatus(with: ["isLoaded": true])', `          if let pending = self.pendingVocal {
            self.pendingVocal = nil
            if pending.item === self.ref.currentItem { _ = self.setVocal(Double(pending.level)) }
          }
          self.updateStatus(with: ["isLoaded": true])`);
  return source.trimEnd() + '\n\n' + fs.readFileSync(path.join(__dirname, 'ios/Vokalfilter.swift'), 'utf8');
}

// Én overføring til Swift og bare ett AVPlayerItem, også ved start midt i en stor kø.
function patch(source) {
  source = patchErrors(source);
  if (!source.includes('private weak var quickStartItem:')) {
    const patchStart = (before, after) => {
      if (source.split(before).length !== 2) throw Error('Kontroller sangstart i expo-audio: ' + before);
      source = source.replace(before, after);
    };
    patchStart('  private var previousTrackIndex = 0', `  private weak var quickStartItem: AVPlayerItem?
  private var previousTrackIndex = 0`);
    patchStart('    guard let item = AudioUtils.createAVPlayerItem(from: sources[index]) else {',
      `    let source = sources[index]
    let item: AVPlayerItem?
    if let url = source.uri, source.headers == nil,
       url.scheme == "https" || url.scheme == "http",
       url.deletingLastPathComponent().path.hasSuffix("/api/stream"),
       !url.lastPathComponent.hasPrefix("bok:"), !url.lastPathComponent.hasPrefix("youtube:") {
      // Vanlige sanger trenger ikke vente på at varighet og sporliste er lastet.
      item = AVPlayerItem(url: url)
      quickStartItem = item
    } else {
      item = AudioUtils.createAVPlayerItem(from: source)
      quickStartItem = nil
    }
    guard let item else {`);
    patchStart('    ref.automaticallyWaitsToMinimizeStalling = true\n    ref.rate = rate',
      `    let quickStart = quickStartItem != nil && quickStartItem === ref.currentItem && currentTime == 0
    ref.automaticallyWaitsToMinimizeStalling = !quickStart
    ref.rate = rate`);
    patchStart('      self.updateStatus(with: ["currentTime": time.seconds])',
      `      // Vent på faktisk fremdrift. Status kan bli playing før første lyd.
      if let item = self.quickStartItem, item === self.ref.currentItem, item.currentTime().seconds > 0 {
        self.quickStartItem = nil
        self.ref.automaticallyWaitsToMinimizeStalling = true
      }
      self.updateStatus(with: ["currentTime": self.currentTime])`);
  }
  // Oppgrader også en tidligere patchet installasjon.
  if (!source.includes('url.fragment == "skjold-mp3"')) {
    const marker = '      item = AVPlayerItem(url: url)';
    const progress = '        self.quickStartItem = nil';
    if (source.split(marker).length !== 2 || source.split(progress).length !== 2) {
      throw Error('Kontroller MP3-start i expo-audio');
    }
    source = source.replace(marker, `      if url.fragment == "skjold-mp3",
         var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) {
        parts.fragment = nil
        let stream = parts.url ?? url
        if #available(iOS 17.0, tvOS 17.0, macOS 14.0, *) {
          let asset = AVURLAsset(url: stream, options: [AVURLAssetOverrideMIMETypeKey: "audio/mpeg"])
          item = AVPlayerItem(asset: asset)
        } else {
          item = AVPlayerItem(url: stream)
        }
        // Be om en kort startbuffer. Vanlig bufring overtar etter første fremdrift.
        item?.preferredForwardBufferDuration = 0.5
      } else {
        item = AVPlayerItem(url: url)
      }`).replace(progress, `        if item.preferredForwardBufferDuration > 0 {
          item.preferredForwardBufferDuration = 0
        }
` + progress);
  }
  // Bare direkte valgt MP3 har hurtigstart. Købytte og nye forsøk bruker vanlig bufring.
  if (!source.includes('quickStartItem = url.fragment')) {
    const marker = '      quickStartItem = item';
    if (source.split(marker).length !== 2) throw Error('Kontroller bufring i expo-audio');
    source = source.replace(marker, '      quickStartItem = url.fragment == "skjold-mp3" ? item : nil');
  }
  if (!source.includes('itemErrorCode')) {
    const marker = '    updateStatus(with: ["currentIndex": index, "playing": false, "error": ["code": "item_failed"]])';
    if (!source.includes(marker)) throw Error('Kontroller feilmelding i expo-audio');
    source = source.replace(marker, `    let itemErrorCode = (ref.currentItem?.error as NSError?)?.code ?? 0
    updateStatus(with: ["currentIndex": index, "playing": false, "error": ["code": "item_failed", "message": "AVPlayer " + String(itemErrorCode)]])`);
  }
  // En strøm kan bryte etter readyToPlay uten at status går til failed.
  if (!source.includes('AVPlayerItemFailedToPlayToEndTime')) {
    const marker = '  private func setupPublisher() {';
    if (!source.includes(marker)) throw Error('Mangler setupPublisher i expo-audio');
    source = source.replace(marker, `  private weak var reportedFailure: AVPlayerItem?

  private func setupPublisher() {
    NotificationCenter.default.publisher(for: .AVPlayerItemFailedToPlayToEndTime)
      .receive(on: DispatchQueue.main)
      .sink { [weak self] note in
        guard let self, let item = note.object as? AVPlayerItem,
              item === self.ref.currentItem,
              let index = self.playerItems.firstIndex(where: { $0 === item }) else { return }
        self.reportFailedItem(index)
      }
      .store(in: &cancellables)

    NotificationCenter.default.publisher(for: .AVPlayerItemPlaybackStalled)
      .receive(on: DispatchQueue.main)
      .sink { [weak self] note in
        guard let self, let item = note.object as? AVPlayerItem,
              item === self.ref.currentItem, self.ref.timeControlStatus != .paused,
              item.isPlaybackBufferEmpty else { return }
        self.ref.automaticallyWaitsToMinimizeStalling = true
        self.updateStatus(with: ["isBuffering": true, "playing": false])
      }
      .store(in: &cancellables)
`).replace('  private func reportFailedItem(_ index: Int) {', `  private func reportFailedItem(_ index: Int) {
    if let item = ref.currentItem {
      guard reportedFailure !== item else { return }
      reportedFailure = item
    }`);
  }
  source = patchNyttForsok(patchVokal(patchHlsStart(patchYtStart(source))));
  if (source.includes('func replaceTracks(')) return source;
  const marker = '  func add(source: AudioSource) {';
  if (!source.includes(marker)) throw Error('Mangler add i expo-audio');
  return source.replace(marker, `  func replaceTracks(_ tracks: [AudioSource], startingAt index: Int) {
    guard tracks.indices.contains(index) else { return }
    ref.pause()
    ref.removeAllItems()
    sources = tracks
    previousTrackIndex = index
    rebuildPlaylist(startingAt: index)
  }

` + marker);
}

function patchModule(source) {
  source = patchReplace(source);
  if (source.includes('Function("setVocal")')) return source;
  const marker = '      Function("replaceTracks") {';
  return source.replace(marker, `      Function("setVocal") { (playlist: AudioPlaylist, level: Double) -> Bool in
        playlist.setVocal(level)
      }

` + marker);
}

function patchReplace(source) {
  if (source.includes('Function("replaceTracks")')) return source;
  const marker = '      Function("add") { (playlist, source: AudioSource) in';
  if (!source.includes(marker)) throw Error('Mangler AudioPlaylist.add i expo-audio');
  return source.replace(marker, `      Function("replaceTracks") { (playlist: AudioPlaylist, tracks: [AudioSource], index: Int) in
        playlist.replaceTracks(tracks, startingAt: index)
      }

` + marker);
}

if (require.main === module) {
  const dir = path.join(path.dirname(require.resolve('expo-audio/package.json')), 'ios');
  for (const [name, apply] of [['AudioPlaylist.swift', patch], ['AudioModule.swift', patchModule]]) {
    const file = path.join(dir, name);
    const source = fs.readFileSync(file, 'utf8');
    const next = apply(source);
    if (source !== next) fs.writeFileSync(file, next);
  }
}
module.exports = { patch, patchModule };
