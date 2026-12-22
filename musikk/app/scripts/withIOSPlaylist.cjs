// Expo Audio 58 melder bare readyToPlay. AVQueuePlayer kan gå videre
// fra en mislykket strøm før observatøren av status får sett feilen.
const fs = require('node:fs');
const path = require('node:path');

function patch(source) {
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
  return source;
}

if (require.main === module) {
  const file = path.join(path.dirname(require.resolve('expo-audio/package.json')), 'ios/AudioPlaylist.swift');
  const source = fs.readFileSync(file, 'utf8');
  const next = patch(source);
  if (source !== next) fs.writeFileSync(file, next);
}
module.exports = { patch };
