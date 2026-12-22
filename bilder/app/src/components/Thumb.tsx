import Animated from 'react-native-reanimated';
import { memo, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from './Trykk';
import { Image } from 'expo-image';
import { api } from '../api';
import { duration } from '../format';
import { lokalFeilet } from '../lokal';
import { androidOppsett } from './layout';
import { colors, uttrykk as u } from '../theme';
import type { Asset } from '../types';
import { Icon } from './Icon';
import { LiveBadge } from './LiveIcon';
import { StabelMerke } from './StabelIkon';
import { harStabel, stabelEtikett } from '../stablerLogikk';
import { T } from './ui';

/**
 * Kilden til et bilde fra serveren, med reserve: lastes det ikke fra adressen på hjemmenettet (du har gått
 * hjemmefra, eller telefonen når ikke serveren der), prøves serveradressen, og den lokale adressen sjekkes på nytt.
 * Uten dette ble bildet stående som den uskarpe plassholderen (thumbhash).
 */
export function useServerImage(uri: string) {
  const [feilet, setFeilet] = useState<string | null>(null);
  const reserve = feilet === uri ? api.viaServer(uri) : null;
  const onError = () => {
    if (feilet === uri || !api.viaServer(uri)) return;
    setFeilet(uri);
    lokalFeilet();
  };
  // Samme kildeobjekt så lenge adressen er den samme, så bildet ikke settes på nytt når ruten tegnes igjen.
  const src = reserve ?? uri;
  const token = api.token;
  const source = useMemo(() => api.source(src), [src, token]); // eslint-disable-line react-hooks/exhaustive-deps
  return { source, onError };
}

/** Bilde fra serveren med thumbhash som plassholder mens det lastes. */
export function AssetImage({ id, direkte, kind = 'thumb', thumbhash, style, fit = 'cover' }: { id: string; direkte?: boolean; kind?: 'thumb' | 'preview'; thumbhash?: string | null; style?: StyleProp<ViewStyle>; fit?: 'cover' | 'contain' }) {
  const img = useServerImage(api.fileUrl(id, kind));
  // Forhåndsvisningen viser miniatyren mens den lastes (den ligger alt i bufferen fra rutenettet eller filmstripen),
  // så bildet bytter med en gang når du blar eller skrubber. Ellers thumbhash.
  const token = api.token;
  const miniatyr = useMemo(() => (kind === 'preview' ? api.source(api.fileUrl(id, 'thumb')) : null), [id, kind, token]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Image
      source={img.source}
      onError={img.onError}
      placeholder={miniatyr ?? (thumbhash ? { thumbhash } : undefined)}
      placeholderContentFit={fit}
      contentFit={fit}
      transition={direkte ? 0 : kind === 'thumb' ? 70 : 200}
      recyclingKey={`${id}-${kind}`}
      cachePolicy="memory-disk"
      style={[{ width: '100%', height: '100%' }, style as object]}
      accessibilityIgnoresInvertColors
    />
  );
}

/** En rute i rutenettet: bildet, videotid, LIVE-merke eller stabelmerke (antall ⧉), favoritt og avkrysning når du velger flere. */
export const Thumb = memo(function Thumb({ asset, size, selecting, selected, onPress, onLongPress, gap = 2, stor }: {
  asset: Asset; size: number; selecting?: boolean; selected?: boolean; onPress?: (a: Asset) => void; onLongPress?: (a: Asset) => void; gap?: number;
  /** Stor rute (utvalgt bilde på nettbrett): hent forhåndsvisningen, så bildet blir skarpt. */
  stor?: boolean;
}) {
  return (
    <Pressable
      onPress={() => onPress?.(asset)}
      onLongPress={() => onLongPress?.(asset)}
      // I velg-modus holder et kort hold før du drar for å velge flere (vanlig rulling virker fortsatt).
      delayLongPress={selecting ? 200 : 320}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${asset.type === 'video' ? 'Video' : harStabel(asset) ? stabelEtikett(asset.stackCount) : asset.live ? 'Levende bilde' : 'Bilde'} ${asset.fileName ?? ''}`}
      accessibilityState={{ selected }}
      style={(st) => [{ width: size, height: size, padding: gap / 2 }, selected && Platform.OS === 'web' && {borderRadius:10,backgroundColor:'#683b30'}, (st as { hovered?: boolean }).hovered && !selecting && { opacity: 0.88 }]}
    >
      <Animated.View style={[s.inner, {
        transitionProperty: ['transform', 'borderRadius'], transitionDuration: selected ? 155 : 185,
        transitionTimingFunction: 'ease-out', transform: [{ scale: selected ? Platform.OS === 'web' ? 1 - 6 / size : 0.89 : 1 }],
        borderRadius: Platform.OS === 'web' ? 8 : selected ? Math.min(size * 0.14, 22) : 0,
      }]}>
        <AssetImage direkte={!stor} id={asset.id} thumbhash={asset.thumbhash} kind={stor ? 'preview' : 'thumb'} />
        {asset.type === 'video' ? (
          <View style={s.video}>
            <T size={11} weight="semibold" mono style={s.shadow}>{duration(asset.durationMs) || 'Video'}</T>
            <Icon name="play" size={12} color="#fff" fill="#fff" />
          </View>
        ) : harStabel(asset) ? <StabelMerke antall={asset.stackCount ?? 0} /> : asset.live ? <LiveBadge /> : null}
        {Platform.OS !== 'web' && asset.isFavorite && !selecting ? (
          <View style={s.fav}><Icon name="heart" size={14} color="#fff" fill="#fff" strokeWidth={1.4} /></View>
        ) : null}
      </Animated.View>
      {selecting ? (
          <View style={[s.check, selected && (androidOppsett || Platform.OS === 'web' ? s.korall : s.checkOn)]}>
            {selected ? <Icon name="check" size={14} color={androidOppsett ? u.paKorall : '#142c50'} strokeWidth={2.6} /> : null}
          </View>
        ) : null}

    </Pressable>
  );
});

const s = StyleSheet.create({
  inner: { flex: 1, backgroundColor: colors.card2, overflow: 'hidden' },
  video: { position: 'absolute', top: 5, right: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3, color: '#fff' },
  fav: { position: 'absolute', left: 6, bottom: 6 },
  check: { position: 'absolute', top: 6, left: 6, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.25)', alignItems: 'center', justifyContent: 'center' },
  korall: { backgroundColor: u.korall, borderColor: u.korall },
  checkOn: { backgroundColor: '#a8c7fa', borderColor: '#a8c7fa' },
});
