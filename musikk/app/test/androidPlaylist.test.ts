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

test('Android erstatter hele køen på valgt spor uten å starte første spor eller legge til én og én', () => {
  const dir = 'node_modules/expo-audio/android/src/main/java/expo/modules/audio/';
  const module = plugin.patchModule(readFileSync(dir + 'AudioModule.kt', 'utf8'));
  assert.equal(plugin.patchModule(module), module);
  assert.throws(() => plugin.patchModule(''), /expo-audio/);
  assert.match(module, /Function\("replaceTracks"\)[\s\S]*?runOnMain \{\s+playlist.isPaused = false\s+playlist.replaceTracks\(tracks, index\)/);
  const playlist = plugin.patchPlaylist(readFileSync(dir + 'AudioPlaylist.kt', 'utf8'));
  const replace = playlist.split('fun replaceTracks(')[1].split('fun add(')[0];
  assert.match(replace, /require\(index in tracks.indices\)/);
  assert.match(replace, /tracks.map \{ requireNotNull\(createMediaItemForSource/);
  assert.match(replace, /sources = tracks.toMutableList\(\)\s+ref.setMediaItems\(items, index, 0L\)/);
  assert.doesNotMatch(replace, /addMediaItem|clearMediaItems|seekTo/);
});

test('Gradle bygger den tilpassede lydmodulen fra kilde på Android', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.ok(pkg.expo.autolinking.android.buildFromSource.includes('expo-audio'));
});
