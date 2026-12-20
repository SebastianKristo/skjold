import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../scripts/withAndroidPlaylist.cjs';

test('Android beholder kø og posisjon ved nytt forsøk, også etter flere prebuild', () => {
  const src = readFileSync(new URL('../node_modules/expo-audio/android/src/main/java/expo/modules/audio/AudioPlaylist.kt', import.meta.url), 'utf8');
  const patched = plugin.patchPlaylist(src);
  assert.equal(plugin.patchPlaylist(patched), patched);
  assert.match(patched, /setWakeMode\(androidx.media3.common.C.WAKE_MODE_NETWORK\)/);
  assert.match(patched, /DefaultLoadErrorHandlingPolicy\(10\)/);
  assert.match(patched, /override fun play\(\) \{\s+if \(ref.playbackState == Player.STATE_IDLE && ref.mediaItemCount > 0\) \{\s+ref.prepare\(\)\s+\}\s+ref.play\(\)/);
  assert.throws(() => plugin.patchPlaylist(''), /expo-audio/);
});
