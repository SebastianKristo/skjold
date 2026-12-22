import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../scripts/withIOSPlaylist.cjs';

test('iOS melder feil på rett spor før automatisk købytte, også ved gjentatt installasjon', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.equal(plugin.patch(swift), swift);
  assert.throws(() => plugin.patch(''), /expo-audio/);
  assert.match(swift, /ref.pause\(\)\s+updateStatus\(with: \["currentIndex": index, "playing": false, "error"/);
  assert.match(swift, /reportFailedItem\(previous\)\s+return[\s\S]*self.emitTrackChanged/);
  assert.match(swift, /reportFailedItem\(self.currentTrackIndex\)/);
});

test('iOS åpner kun valgt strøm og godtar sangslutt kun fra aktivt spor', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.doesNotMatch(swift, /advanceToNextItem|\.advance\b|for i in index\.\.</);
  assert.match(swift, /func next\(\)[\s\S]*skipTo\(index: currentTrackIndex \+ 1\)/);
  assert.match(swift, /item === self.ref.currentItem, item.status == .readyToPlay/);
  assert.match(swift, /guard item.currentTime\(\).seconds > 0 else/);
  assert.match(swift, /!isLastTrack && self.loopMode != .single[\s\S]*skipTo\(index: finishedIndex \+ 1\)/);
});
