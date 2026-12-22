import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useRef } from 'react';
import { FlatList, Platform, Pressable as RNPressable, StyleSheet, View } from 'react-native';
import Animated, { runOnJS, scrollTo, useDerivedValue, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { Pressable as Trykk } from '../Trykk';
import type { Asset } from '../../types';
import { colors } from '../../theme';
import { Haptics } from '../../haptikk';
import { AssetImage } from '../Thumb';
import { aktivBredde, naermeste, stripeStart, stripeAvstand, stripeSkift } from './filmstripeLogikk';

// Filmstripen nederst i visningen, som karusellen i Apple Bilder (se docs/bevegelser.md):
// - Miniatyrene glir under en fast midtmarkør. Den i midten er bredere med hvit kant; naboene er smale ruter.
// - Drar du i stripen, bytter det store bildet til miniatyren i midten med en gang («skrubbing»). Bladingen
//   flyttes fra UI-tråden (scrollTo), og bildet viser miniatyren til du stopper; da lastes den skarpe versjonen.
// - Slipper du med fart, fortsetter stripen med treghet og snapper til nærmeste miniatyr (snapToInterval, native).
// - Sveiper du i det store bildet, ruller stripen med i samme bildeframe (visningen styrer den via scrollTo).
// - Trykk på en miniatyr hopper dit. Et lett tikk hver gang midten passerer en ny miniatyr.
// Stripen er en virtualisert liste med fast bredde per rute, så den tåler tusenvis av bilder.

export const W = 30;
export const H = 40;
export const GAP = 2;
export const STEG = W + GAP;
export const IPAD_STEG = 23;
/** Hvor mye bredere miniatyren i midten er. */
export const EKSTRA = 14;

/** Hvem som styrer bladingen akkurat nå: ingen, det store bildet (sveip), eller stripen (skrubbing). */
export const KILDE_INGEN = 0;
export const KILDE_BILDE = 1;
export const KILDE_STRIPE = 2;

/** Delte verdier mellom visningen og stripen (UI-tråden). */
export interface StripeSynk {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  stripe: AnimatedRef<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  blading: AnimatedRef<any>;
  /** Bredden på en side i bladingen. */
  side: SharedValue<number>;
  kilde: SharedValue<number>;
  /** Rulleposisjonen i stripen. */
  x: SharedValue<number>;
  /** Er stripen på skjermen (ellers rulles den ikke)? */
  montert: SharedValue<boolean>;
}

const ipad = Platform.OS === 'ios' && Platform.isPad;
const Pressable = ipad ? RNPressable : Trykk;
const Rute = memo(function Rute({ a, i, x, steg, onVelg }: { a: Asset; steg: number; i: number; x: SharedValue<number>; onVelg: (i: number) => void }) {
  // Utenfor de to midtrutene er utsnitt, kant og forskyvning konstante.
  const avstand = useDerivedValue(() => stripeAvstand(i, x.value / steg));
  const ramme = useAnimatedStyle(() => {
    const t = 1 - Math.abs(avstand.value);
    return { width: aktivBredde(t, steg - GAP, EKSTRA), left: -(EKSTRA * t) / 2,
      transform: [{ translateX: stripeSkift(0, avstand.value, EKSTRA) }] };
  });
  const kant = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, (0.5 - Math.abs(avstand.value)) * 4)) }));
  const demp = useAnimatedStyle(() => ({ opacity: Math.abs(avstand.value) }));
  return (
    <View style={[s.plass, { width: steg }]}>
      <Animated.View style={[s.rute, steg === IPAD_STEG && { top: 5, height: 30, borderRadius: 3 }, ramme]}>
        <Pressable onPress={() => onVelg(i)} accessibilityRole="button" accessibilityLabel="Vis bildet" style={StyleSheet.absoluteFill}>
          <AssetImage direkte id={a.id} thumbhash={a.thumbhash} style={{ width: '100%', height: '100%' }} />
        </Pressable>
        <Animated.View pointerEvents="none" style={[s.demp, demp]} />
        <Animated.View pointerEvents="none" style={[s.kant, steg === IPAD_STEG && { borderWidth: 0.75 }, kant]} />
      </Animated.View>
    </View>
  );
});

function tikk() {
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => undefined);
}

export const Filmstripe = memo(function Filmstripe({ list, index, bredde, steg = STEG, onVelg, synk, onSkrubb, onSkrubbSlutt }: {
  list: Asset[]; steg?: number; index: number; bredde: number; onVelg: (i: number) => void;
  synk: StripeSynk;
  /** Midten står på et nytt bilde mens du drar i stripen (bladingen er alt flyttet). */
  onSkrubb: (i: number) => void;
  /** Stripen har stoppet: last det skarpe bildet. */
  onSkrubbSlutt: () => void;
}) {
  const { stripe, blading, side, kilde, x, montert } = synk;
  const start = useRef(stripeStart(index, bredde, steg, list.length)).current;
  const forskyvning = useRef({ x: start.offset, y: 0 }).current;
  const sist = useSharedValue(index);
  const antall = useSharedValue(list.length);
  useEffect(() => { antall.value = list.length; }, [antall, list.length]);
  const sluttTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    montert.value = true;
    return () => { montert.value = false; clearTimeout(sluttTimer.current); };
  }, [montert]);

  // Bildet ble byttet på annen måte (piler, taster, trykk, sletting): legg stripen på plass. Under et sveip
  // eller en skrubbing står den allerede riktig.
  useEffect(() => {
    if (!list.length || kilde.value !== KILDE_INGEN) return;
    sist.value = index;
    if (naermeste(x.value, steg, list.length) === index) return;
    stripe.current?.scrollToOffset({ offset: index * steg, animated: true });
  }, [index, list.length, bredde, steg, kilde, sist, stripe, x]);

  const slutt = useCallback(() => {
    clearTimeout(sluttTimer.current);
    kilde.value = KILDE_INGEN;
    onSkrubbSlutt();
  }, [kilde, onSkrubbSlutt]);
  // Uten fart kommer det ingen «momentum»-hendelse: avslutt litt etter at fingeren slipper.
  const kanskjeSlutt = useCallback(() => {
    clearTimeout(sluttTimer.current);
    sluttTimer.current = setTimeout(slutt, 160);
  }, [slutt]);
  const ikkeSlutt = useCallback(() => clearTimeout(sluttTimer.current), []);
  const skrubb = useCallback((i: number) => { tikk(); onSkrubb(i); }, [onSkrubb]);

  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      kilde.value = KILDE_STRIPE;
      runOnJS(ikkeSlutt)();
    },
    onScroll: (e) => {
      if (kilde.value === KILDE_BILDE) return;
      x.value = e.contentOffset.x;
      if (kilde.value !== KILDE_STRIPE) return;
      const i = naermeste(e.contentOffset.x, steg, antall.value);
      if (i === sist.value) return;
      sist.value = i;
      if (side.value > 0) scrollTo(blading, i * side.value, 0, false);
      runOnJS(skrubb)(i);
    },
    onEndDrag: () => { if (kilde.value === KILDE_STRIPE) runOnJS(kanskjeSlutt)(); },
    onMomentumBegin: () => { if (kilde.value === KILDE_STRIPE) runOnJS(ikkeSlutt)(); },
    onMomentumEnd: () => { if (kilde.value === KILDE_STRIPE) runOnJS(slutt)(); },
  }, [steg, skrubb, slutt, kanskjeSlutt, ikkeSlutt]);

  const render = useCallback(({ item, index: i }: { item: Asset; index: number }) => (
    <Rute a={item} i={i} x={x} steg={steg} onVelg={onVelg} />
  ), [onVelg, x, steg]);

  if (list.length < 2) return null;
  const kant = Math.max(0, bredde / 2 - (steg - GAP) / 2);
  return (
    <View style={{ height: H + 6, justifyContent: 'center' }}>
      <Animated.FlatList
        ref={stripe as AnimatedRef<FlatList<Asset>>}
        data={list}
        horizontal
        keyExtractor={(a) => a.id}
        renderItem={render}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: steg, offset: steg * i + (ipad ? kant : 0), index: i })}
        // Siste rute har også en marg: trekk den fra til høyre, så alle kan stå i midten.
        contentContainerStyle={{ paddingLeft: kant, paddingRight: kant - GAP, alignItems: 'center' }}
        snapToInterval={steg}
        decelerationRate="normal"
        initialNumToRender={ipad ? start.antall : Math.ceil(bredde / steg) + 4}
        contentOffset={ipad ? forskyvning : undefined}
        initialScrollIndex={ipad ? start.start : Math.min(index, list.length - 1)}
        windowSize={ipad ? 3 : 5}
        maxToRenderPerBatch={ipad ? 8 : 20}
        style={{ height: H + 6, flexGrow: 0, overflow: Platform.OS === 'web' ? 'scroll' : 'visible' }}
      />
      {steg === IPAD_STEG ? (
        <LinearGradient pointerEvents="none" colors={['#000', 'transparent', 'transparent', '#000']}
          locations={[0, 0.08, 0.92, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      ) : <View pointerEvents="none" style={[s.merke, { left: bredde / 2 - 1 }]} />}
    </View>
  );
});

const s = StyleSheet.create({
  plass: { height: H, paddingRight: GAP, overflow: 'visible' },
  rute: { position: 'absolute', top: 0, height: H, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.card },
  demp: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.18)' },
  kant: { ...StyleSheet.absoluteFill, borderRadius: 4, borderWidth: 1.5, borderColor: Platform.OS === 'android' ? '#ff9b86' : '#fff' },
  merke: { position: 'absolute', bottom: 0, width: 2, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.7)' },
});
