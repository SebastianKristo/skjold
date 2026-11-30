import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet } from 'react-native';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api } from '../api';

/**
 * Bevegelsen i et levende bilde, lagt over stillbildet i visningen (samme størrelse som bildet: `width` × `height`).
 * Lydløs, uten kontroller. Videoen er usynlig til den faktisk spiller og har tegnet første bilde, og tones inn og ut,
 * så det aldri blir et svart blink: stillbildet under er plakaten.
 */
export function LiveVideo({ assetId, width, height, play, loop, onEnd }: { assetId: string; width: number; height: number; play: boolean; loop: boolean; onEnd: () => void }) {
  const src = api.source(api.fileUrl(assetId, 'video'));
  const player = useVideoPlayer({ uri: src.uri, headers: src.headers }, (p) => {
    p.muted = true;
    p.loop = false;
  });
  const opacity = useRef(new Animated.Value(0)).current;
  const [frame, setFrame] = useState(false);
  const [running, setRunning] = useState(false);
  const want = useRef(play);
  want.current = play;

  useEffect(() => { player.loop = loop; }, [loop, player]);

  // Start fra begynnelsen når den skal spille; tone ut og stopp når den ikke skal.
  useEffect(() => {
    if (play) {
      try { player.currentTime = 0; } catch { /* ikke lastet ennå */ }
      player.play();
    } else {
      Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
        if (finished && !want.current) player.pause();
      });
    }
  }, [play, player, opacity]);

  useEventListener(player, 'playingChange', ({ isPlaying }) => setRunning(isPlaying));
  useEventListener(player, 'playToEnd', () => {
    if (!player.loop) onEnd();
  });

  // Tone inn først når den spiller og første bilde er tegnet.
  useEffect(() => {
    if (play && running && frame) {
      Animated.timing(opacity, { toValue: 1, duration: 180, delay: Platform.OS === 'web' ? 40 : 0, useNativeDriver: Platform.OS !== 'web' }).start();
    }
  }, [play, running, frame, opacity]);

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      <VideoView
        player={player}
        style={{ width, height }}
        contentFit="contain"
        nativeControls={false}
        allowsPictureInPicture={false}
        onFirstFrameRender={() => setFrame(true)}
        // Android: ingen svart «lukker» før første bilde, og TextureView så gjennomsiktigheten virker.
        useExoShutter={false}
        surfaceType="textureView"
      />
    </Animated.View>
  );
}
