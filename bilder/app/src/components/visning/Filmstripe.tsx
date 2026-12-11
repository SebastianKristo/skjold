import { memo, useCallback, useEffect, useRef } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Pressable } from '../Trykk';
import type { Asset } from '../../types';
import { colors } from '../../theme';
import { AssetImage } from '../Thumb';

// Filmstripen nederst i visningen: små miniatyrer av nabobildene. Den ruller, og trykk bytter bilde.
// Bildet som vises, står i midten og er litt bredere med en lys kant.
// memo: visningen tegnes på nytt når et sveip starter, og da skal ikke stripen tegnes om.

const W = 30;
const H = 40;
const GAP = 2;
const STEG = W + GAP;

const Rute = memo(function Rute({ a, aktiv, onPress }: { a: Asset; aktiv: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Vis bildet" style={[s.rute, aktiv && s.aktiv]}>
      <AssetImage id={a.id} thumbhash={a.thumbhash} style={{ width: '100%', height: '100%' }} />
      {!aktiv ? <View pointerEvents="none" style={s.demp} /> : null}
    </Pressable>
  );
});

export const Filmstripe = memo(function Filmstripe({ list, index, bredde, onVelg }: { list: Asset[]; index: number; bredde: number; onVelg: (i: number) => void }) {
  const ref = useRef<FlatList<Asset>>(null);
  const forste = useRef(true);

  // Hold bildet som vises, i midten.
  useEffect(() => {
    if (!list.length) return;
    const t = setTimeout(() => {
      ref.current?.scrollToOffset({ offset: Math.max(0, index * STEG), animated: !forste.current });
      forste.current = false;
    }, 0);
    return () => clearTimeout(t);
  }, [index, list.length, bredde]);

  const render = useCallback(({ item, index: i }: { item: Asset; index: number }) => (
    <Rute a={item} aktiv={i === index} onPress={() => onVelg(i)} />
  ), [index, onVelg]);

  if (list.length < 2) return null;
  const kant = Math.max(0, bredde / 2 - W / 2);
  // Siste rute har også en marg: trekk den fra til høyre, så alle kan stå i midten.
  return (
    <FlatList
      ref={ref}
      data={list}
      horizontal
      keyExtractor={(a) => a.id}
      renderItem={render}
      extraData={index}
      showsHorizontalScrollIndicator={false}
      getItemLayout={(_, i) => ({ length: STEG, offset: STEG * i, index: i })}
      contentContainerStyle={{ paddingLeft: kant, paddingRight: kant - GAP, alignItems: 'center' }}
      initialNumToRender={Math.ceil(bredde / STEG) + 4}
      initialScrollIndex={list.length ? Math.min(index, list.length - 1) : undefined}
      windowSize={5}
      style={{ height: H + 6, flexGrow: 0 }}
    />
  );
});

const s = StyleSheet.create({
  rute: { width: W, height: H, marginRight: GAP, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.card },
  aktiv: { borderWidth: 1.5, borderColor: '#fff', transform: [{ scale: 1.08 }], zIndex: 1 },
  demp: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.18)' },
});
