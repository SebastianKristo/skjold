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
