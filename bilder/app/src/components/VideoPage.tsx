import { colors } from '../theme';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { api } from '../api';
import type { Asset } from '../types';
import { AssetImage } from './Thumb';

/** Avstanden fra kantene der videokontrollene (spol, knapper) ligger: der starter ikke sveipet opp/ned. */
export const KONTROLL_TOPP = 100;
export const KONTROLL_BUNN = 160;

/**
 * En video i visningen. Den spiller bare når den er den som vises.
 * Dra opp eller ned midt på videoen lukker visningen eller åpner info. Det tar visningen seg av (gesture-handler
 * på UI-tråden, se app/bilde/[id].tsx); spolelinja og knappene nederst og øverst får være i fred.
 */
type Side = { asset: Asset; width: number; height: number; active: boolean; lav: boolean };

export function VideoPage({ asset, width, height, active, lav }: Side) {
  // Nabosidene trenger bare stillbildet. Behold avspillingsposisjonen når vi blar én side tilbake.
  const [startet, setStartet] = useState(active);
  useEffect(() => { if (active) setStartet(true); }, [active]);
  return (
    <View style={{ width, height, backgroundColor: colors.bg }}>
      <View style={{ position: 'absolute', inset: 0 } as never}>
        <AssetImage id={asset.id} kind={lav ? 'thumb' : 'preview'} thumbhash={asset.thumbhash} fit="contain" />
      </View>
      {(active || startet) && <Spiller asset={asset} width={width} height={height} active={active} />}
    </View>
  );
}

function Spiller({ asset, width, height, active }: Omit<Side, 'lav'>) {
  const src = api.source(api.fileUrl(asset.id, 'video'));
  const player = useVideoPlayer({ uri: src.uri, headers: src.headers }, (p) => { p.loop = false; });
  useEffect(() => {
    if (active) player.play(); else player.pause();
  }, [active, player]);
  return <VideoView player={player} surfaceType={Platform.OS === 'android' ? 'textureView' : undefined} style={{ width, height }} contentFit="contain" nativeControls allowsPictureInPicture />;
}
