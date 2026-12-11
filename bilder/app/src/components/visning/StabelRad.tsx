import { memo, useEffect, useRef } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Pressable } from '../Trykk';
import type { Asset } from '../../types';
import { Glass } from '../Glass';
import { StabelIkon } from '../StabelIkon';
import { AssetImage } from '../Thumb';
import { T } from '../ui';
import { colors } from '../../theme';
import { stabelTall } from '../../stablerLogikk';

// Stabelraden i visningen: en glasskapsel under datokapselen med stabel-ikonet, antallet og små miniatyrer av bildene i
// stabelen. Trykk på en miniatyr viser det bildet på samme plass (bla mellom dem). Forsidebildet har en gull prikk.
// Handlingene (velg som forsidebilde, ta ut, løs opp, behold bare dette) ligger under «…» → Stabel.

const R = 34;
const GAP = 4;

export const StabelRad = memo(function StabelRad({ bilder, aktivId, forsideId, maksBredde, onVelg }: {
  bilder: Asset[]; aktivId: string | undefined; forsideId: string | null; maksBredde: number; onVelg: (a: Asset) => void;
}) {
  const ref = useRef<FlatList<Asset>>(null);
  const i = Math.max(0, bilder.findIndex((a) => a.id === aktivId));
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollToOffset({ offset: Math.max(0, i * (R + GAP) - maksBredde / 3), animated: true }), 0);
    return () => clearTimeout(t);
  }, [i, maksBredde]);
  if (bilder.length < 2) return null;
  return (
    <Glass interactive radius={(R + 12) / 2} klipp={false} style={{ maxWidth: maksBredde }}>
      <View style={s.rad}>
        <View style={s.hode} accessibilityLabel={`Stabel med ${bilder.length} bilder. Bilde ${i + 1} vises.`}>
          <StabelIkon size={15} />
          <T size={12} weight="semibold" mono color="#fff">{stabelTall(bilder.length)}</T>
        </View>
        <FlatList ref={ref} data={bilder} horizontal showsHorizontalScrollIndicator={false} keyExtractor={(a) => a.id} extraData={`${aktivId}-${forsideId}`}
          contentContainerStyle={{ gap: GAP, paddingRight: 6 }} style={{ flexGrow: 0, flexShrink: 1 }}
          renderItem={({ item: a, index: n }) => (
            <Pressable onPress={() => onVelg(a)} accessibilityRole="button" accessibilityLabel={`Vis bilde ${n + 1} av ${bilder.length}${a.id === forsideId ? ' (forsidebildet)' : ''}`}
              accessibilityState={{ selected: a.id === aktivId }} style={[s.rute, a.id === aktivId && s.aktiv]}>
              <AssetImage id={a.id} thumbhash={a.thumbhash} />
              {a.id !== aktivId ? <View pointerEvents="none" style={s.demp} /> : null}
              {a.id === forsideId ? <View pointerEvents="none" style={s.forside} /> : null}
            </Pressable>
          )}
        />
      </View>
    </Glass>
  );
});

const s = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', height: R + 12, paddingLeft: 12, paddingRight: 6, gap: 8 },
  hode: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rute: { width: R, height: R, borderRadius: 7, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' },
  aktiv: { borderWidth: 2, borderColor: '#fff' },
  demp: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.28)' },
  forside: { position: 'absolute', right: 3, bottom: 3, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.gold, borderWidth: 1, borderColor: 'rgba(0,0,0,0.5)' },
});
