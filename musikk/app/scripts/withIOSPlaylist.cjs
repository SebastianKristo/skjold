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
