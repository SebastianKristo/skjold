import { mp3Start } from '../src/mp3Start.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../scripts/withIOSPlaylist.cjs';

test('iOS melder feil på rett spor før automatisk købytte, også ved gjentatt installasjon', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.equal(plugin.patch(swift), swift);
  assert.throws(() => plugin.patch(''), /expo-audio/);
  assert.match(swift, /ref.pause\(\)\s+let itemError = [^\n]+\s+let itemErrorCode = [\s\S]*?updateStatus\(with: \["currentIndex": index, "playing": false, "error"/);
  // Første feil før lyden kom: ett nytt forsøk i spilleren, uten hurtigstart, før appen får beskjed.
  assert.match(swift, /if retryPlain\(index\) \{ return \}\s+ref.pause\(\)/);
  assert.match(swift, /func retryPlain[\s\S]*hasSuffix\("\/api\/stream"\)[\s\S]*timeIntervalSince\(last.at\) < 30 \{ return false \}[\s\S]*quickStartItem = nil[\s\S]*replaceCurrentItem\(with: item\)/);
  assert.match(swift, /reportFailedItem\(previous\)\s+return[\s\S]*self.emitTrackChanged/);
  assert.match(swift, /reportFailedItem\(self.currentTrackIndex\)/);
});

test('iOS åpner kun valgt strøm og godtar sangslutt kun fra aktivt spor', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.equal(swift.split('advanceToNextItem').length, 2); // bare til sangen som er gjort klar
  assert.doesNotMatch(swift, /\.advance\b|for i in index\.\.</);
  assert.match(swift, /func next\(\)[\s\S]*skipTo\(index: currentTrackIndex \+ 1\)/);
  assert.match(swift, /item === self.ref.currentItem, item.status == .readyToPlay/);
  assert.match(swift, /guard item.currentTime\(\).seconds > 0 else/);
  assert.match(swift, /!isLastTrack && self.loopMode != .single[\s\S]*skipTo\(index: finishedIndex \+ 1\)/);
});

test('iOS setter hele køen én gang og oppretter bare valgt strøm', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  const module = plugin.patchModule(readFileSync('node_modules/expo-audio/ios/AudioModule.swift', 'utf8'));
  assert.equal(plugin.patchModule(module), module);
  assert.match(module, /Function\("replaceTracks"\)[\s\S]*?playlist.replaceTracks\(tracks, startingAt: index\)/);
  const replace = swift.split('func replaceTracks(')[1].split('func add(')[0];
  assert.match(replace, /guard tracks.indices.contains\(index\)[\s\S]*sources = tracks[\s\S]*rebuildPlaylist\(startingAt: index\)/);
  assert.doesNotMatch(replace, /updateStatus|add\(source:|startingAt: 0/);
});

test('iOS starter bibliotekstrømmer tidlig og gjenoppretter vanlig bufring ved fremdrift på riktig sang', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.match(swift, /source.headers == nil,[\s\S]*hasSuffix\("\/api\/stream"\)[\s\S]*!url.lastPathComponent.hasPrefix\("bok:"\)[\s\S]*!url.lastPathComponent.hasPrefix\("youtube:"\)/);
  assert.match(swift, /item = AVPlayerItem\(url: url\)\s+\}\s+quickStartItem = url\.fragment == "skjold-mp3" \? item : nil[\s\S]*AudioUtils.createAVPlayerItem\(from: source\)\s+quickStartItem = nil/);
  assert.match(swift, /quickStartItem === ref.currentItem && currentTime == 0\s+ref.automaticallyWaitsToMinimizeStalling = !quickStart/);
  const observer = swift.split('private func registerTimeObserver()')[1].split('var volume')[0];
  assert.match(observer, /item === self.ref.currentItem, item.currentTime\(\).seconds > 0[\s\S]*self.ref.automaticallyWaitsToMinimizeStalling = true/);
  assert.doesNotMatch(observer, /\.play\(|\.rate =/);
});


test('MP3-hint gjelder bare merkede strømmer og bevarer hele adressen', () => {
  const url = 'https://musikk.eksempel.no/api/stream/a%3Ab?t=a%2Bb';
  for (const codec of ['MP3', 'mp3', 'audio/mpeg']) {
    assert.equal(mp3Start(url, codec), url + '#skjold-mp3');
  }
  for (const codec of ['aac', 'flac', undefined]) assert.equal(mp3Start(url, codec), url);
  for (const uri of ['file:///spor.mp3', url + '#del']) assert.equal(mp3Start(uri, 'mp3'), uri);
});

test('iOS fjerner hintet og bruker kort MP3-buffer bare frem til første fremdrift', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.match(swift, /url.fragment == "skjold-mp3"[\s\S]*parts.fragment = nil[\s\S]*AVURLAssetOverrideMIMETypeKey: "audio\/mpeg"[\s\S]*preferredForwardBufferDuration = 0\.5/);
  assert.match(swift, /item === self.ref.currentItem, item.currentTime\(\).seconds > 0[\s\S]*item.preferredForwardBufferDuration = 0\s/);
});

test('iOS lytter etter strømbrudd bare for gjeldende element og skiller bufring fra feil', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  assert.match(swift, /AVPlayerItemFailedToPlayToEndTime[\s\S]*?item === self.ref.currentItem[\s\S]*?self.reportFailedItem\(index\)/);
  assert.match(swift, /AVPlayerItemPlaybackStalled[\s\S]*?timeControlStatus != .paused[\s\S]*?isBuffering": true/);
  assert.equal(plugin.patch(swift), swift);
});

test('YouTube starter på første lyd, og neste sang er klar før den trengs', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  const del = (navn: string) => swift.split(`func ${navn}`)[1]!.split(/\n {2}(?:private )?func /)[0]!;
  assert.match(del('rebuildPlaylist('), /isDirectYouTube\(url\) \{\s+item = directItem\(url, headers: source.headers\)[\s\S]*quickStartItem = hls \? nil : item/);
  // HLS hurtigstartes ikke: da blir lyden stående stille på 0 sekunder.
  assert.match(del('startPrepared('), /isPlaybackLikelyToKeepUp \|\| hls \? nil : item/);
  // Bare én ferdig sang, aldri lydbøker, og aldri mens én sang gjentas.
  assert.match(del('prepareNext()'), /loopMode != \.single[\s\S]*playerItems\[index\] == nil[\s\S]*isPlaybackLikelyToKeepUp[\s\S]*!name.hasPrefix\("bok:"\)/);
  assert.match(del('startPrepared('), /item.status != .failed, ref.items\(\).count == 2[\s\S]*ref.advanceToNextItem\(\)/);
  assert.match(del('skipTo('), /if !startPrepared\(index\) \{\s+rebuildPlaylist/);
  // Køen kan endres mens sangen ligger klar.
  assert.match(del('insert('), /index > currentTrackIndex \{\s+dropPrepared\(\)/);
  assert.match(del('remove('), /index < playerItems.count \{\s+dropPrepared\(\)/);
});

test('iPhone demper vokalen selv, bare på sangen som spilles', () => {
  const swift = plugin.patch(readFileSync('node_modules/expo-audio/ios/AudioPlaylist.swift', 'utf8'));
  const module = plugin.patchModule(readFileSync('node_modules/expo-audio/ios/AudioModule.swift', 'utf8'));
  assert.equal(module.split('Function("setVocal")').length, 2);
  assert.equal(swift.split('private final class VocalFilter').length, 2);
  const sett = swift.split('func setVocal(')[1]!.split('private func isDirectYouTube')[0]!;
  assert.match(sett, /vocalItem === item[\s\S]*mChannelsPerFrame == 2[\s\S]*item.audioMix = mix/);
  // Ny sang har et nytt spor uten filter. En forsinket «klar» fra forrige sang skal ikke dempe den nye.
  assert.match(swift, /pending.item === self.ref.currentItem/);
  assert.match(swift, /import Accelerate\nimport MediaToolbox/);
});
