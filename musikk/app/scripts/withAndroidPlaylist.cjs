// expo-audio 58.0.12 only prepares its Android playlist when it is created.
// Keep the existing MediaSession, queue, position and audio focus path on retry.
const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

function patchPlaylist(source) {
  const replacements = [
    ['.setHandleAudioBecomingNoisy(true)', `.setHandleAudioBecomingNoisy(true)
    .setWakeMode(androidx.media3.common.C.WAKE_MODE_NETWORK)`],
    ['DefaultMediaSourceFactory(context).setDataSourceFactory(dataSourceFactory)', `DefaultMediaSourceFactory(context)
      .setDataSourceFactory(dataSourceFactory)
      .setLoadErrorHandlingPolicy(androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy(10))`],
    ['  override fun onPlayerError(error: PlaybackException) {', `  override fun play() {
    if (ref.playbackState == Player.STATE_IDLE && ref.mediaItemCount > 0) {
      ref.prepare()
    }
    ref.play()
  }

  override fun onPlayerError(error: PlaybackException) {`],
  ];
  for (const [before, after] of replacements) {
    if (source.includes(after)) continue;
    if (source.split(before).length !== 2) throw new Error('Kontroller Android-avspilling etter endring i expo-audio: ' + before);
    source = source.replace(before, after);
  }
  return source;
}

module.exports = config => withDangerousMod(config, ['android', async mod => {
  const root = mod.modRequest.projectRoot;
  const pkg = require.resolve('expo-audio/package.json', { paths: [root] });
  const file = path.join(path.dirname(pkg), 'android/src/main/java/expo/modules/audio/AudioPlaylist.kt');
  const source = fs.readFileSync(file, 'utf8');
  const updated = patchPlaylist(source);
  if (source !== updated) fs.writeFileSync(file, updated);
  return mod;
}]);
module.exports.patchPlaylist = patchPlaylist;
