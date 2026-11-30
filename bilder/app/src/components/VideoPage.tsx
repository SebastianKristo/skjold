import { useEffect, useMemo, useRef } from 'react';
import { PanResponder, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api } from '../api';
import { sveipRetning, type SveipHandlere } from '../sveip';
import type { Asset } from '../types';
import { AssetImage } from './Thumb';

/** Avstanden fra kantene der videokontrollene (spol, knapper) ligger: der starter ikke sveipet opp/ned. */
const KONTROLL_TOPP = 100;
const KONTROLL_BUNN = 160;

/**
 * En video i visningen. Den spiller bare når den er den som vises.
 * Dra opp eller ned midt på videoen går til `sveip` (lukk / info); spolelinja og knappene nederst og øverst får være i fred.
 */
export function VideoPage({ asset, width, height, active, sveip }: { asset: Asset; width: number; height: number; active: boolean; sveip?: SveipHandlere }) {
  const src = api.source(api.fileUrl(asset.id, 'video'));
  const player = useVideoPlayer({ uri: src.uri, headers: src.headers }, (p) => { p.loop = false; });
  useEffect(() => {
    if (active) player.play(); else player.pause();
  }, [active, player]);
  const sveipRef = useRef(sveip);
  sveipRef.current = sveip;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Boolean(sveipRef.current) && g.numberActiveTouches === 1
      && g.y0 > KONTROLL_TOPP && g.y0 < height - KONTROLL_BUNN && sveipRetning(g.dx, g.dy) !== null,
    onPanResponderGrant: (_e, g) => { sveipRef.current?.start(g.dy > 0 ? 'ned' : 'opp'); sveipRef.current?.move(g.dx, g.dy); },
    onPanResponderMove: (_e, g) => sveipRef.current?.move(g.dx, g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_e, g) => sveipRef.current?.end(g.dx, g.dy, g.vy),
    onPanResponderTerminate: () => sveipRef.current?.cancel(),
  }), [height]);
  return (
    <View style={{ width, height, backgroundColor: '#000' }} {...pan.panHandlers}>
      <View style={{ position: 'absolute', inset: 0 } as never}>
        <AssetImage id={asset.id} kind="preview" thumbhash={asset.thumbhash} fit="contain" />
      </View>
      <VideoView player={player} style={{ width, height }} contentFit="contain" nativeControls allowsPictureInPicture />
    </View>
  );
}
