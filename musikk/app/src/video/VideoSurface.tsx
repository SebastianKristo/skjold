import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';

// iPhone/iPad/Android: AVPlayer/ExoPlayer med systemets kontroller, fullskjerm (snu til liggende) og bilde-i-bilde.
export function VideoSurface({ uri, kind, startSec, onTime, onError, headers }: { uri: string; kind: 'hls' | 'mp4'; startSec: number; headers?: Record<string, string>; onTime: (sec: number) => void; onError?: (msg: string) => void }) {
  const p = useVideoPlayer({ uri, contentType: kind === 'hls' ? 'hls' : 'progressive', ...(headers ? { headers } : {}) }, (pl) => {
    pl.timeUpdateEventInterval = 1;
    if (startSec > 3) pl.currentTime = startSec;
    pl.play();
  });
  useEffect(() => {
    const sub = p.addListener('timeUpdate', (e) => onTime(e.currentTime));
    const st = p.addListener('statusChange', (e) => { if (e.status === 'error') onError?.(e.error?.message ?? 'Videoen kunne ikke spilles'); });
    return () => { sub.remove(); st.remove(); };
  }, [p, onTime, onError]);
  return <VideoView player={p} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls fullscreenOptions={{ enable: true, orientation: "landscape" }} allowsPictureInPicture startsPictureInPictureAutomatically />;
}
