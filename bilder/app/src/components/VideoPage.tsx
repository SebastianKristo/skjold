import { useEffect } from 'react';
import { View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api } from '../api';
import type { Asset } from '../types';
import { AssetImage } from './Thumb';

/** En video i visningen. Den spiller bare når den er den som vises. */
export function VideoPage({ asset, width, height, active }: { asset: Asset; width: number; height: number; active: boolean }) {
  const src = api.source(api.fileUrl(asset.id, 'video'));
  const player = useVideoPlayer({ uri: src.uri, headers: src.headers }, (p) => { p.loop = false; });
  useEffect(() => {
    if (active) player.play(); else player.pause();
  }, [active, player]);
  return (
    <View style={{ width, height, backgroundColor: '#000' }}>
      <View style={{ position: 'absolute', inset: 0 } as never}>
        <AssetImage id={asset.id} kind="preview" thumbhash={asset.thumbhash} fit="contain" />
      </View>
      <VideoView player={player} style={{ width, height }} contentFit="contain" nativeControls allowsPictureInPicture />
    </View>
  );
}
