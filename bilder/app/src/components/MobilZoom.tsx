import { memo, useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { flytt, gestvalg, grep, hel, klyp, maks, type Utsnitt } from '../bildezoom';
import { fitSize, IPAD_RADIUS } from '../sveip';
import { AssetImage } from './Thumb';
import type { ZoomProps } from './ZoomImage';

type Props = ZoomProps & {
  blading: ReturnType<typeof Gesture.Native>;
  lukking: ReturnType<typeof Gesture.Pan>;
};

export const MobilZoom = memo(function MobilZoom({
  asset, width, height, fyll, avrund, onZoom, onTap, overlay, onHoldStart, onHoldEnd,
  zoom, aktiv, lav, blading, lukking,
}: Props) {
  const { w, h } = fitSize(asset, width, height, fyll);
  const flate = { width, height, w, h };
  const redusert = useReducedMotion();
  const bilde = useSharedValue(hel);
  const forrige = useSharedValue({ x: 0, y: 0, d: 0 });
  const eier = useSharedValue(false);
  const zoomet = useSharedValue(false);
  const callbacks = useRef({ onZoom, onTap, onHoldStart, onHoldEnd, aktiv });
  callbacks.current = { onZoom, onTap, onHoldStart, onHoldEnd, aktiv };
  const meld = useCallback((verdi: boolean) => {
    if (callbacks.current.aktiv) callbacks.current.onZoom?.(verdi);
  }, []);
  const trykk = useCallback(() => callbacks.current.onTap?.(), []);
  const hold = useCallback((start: boolean) => {
    if (start) callbacks.current.onHoldStart?.();
    else callbacks.current.onHoldEnd?.();
  }, []);

  useEffect(() => {
    bilde.value = hel;
    eier.value = false;
    zoomet.value = false;
    meld(false);
  }, [asset.id, width, height, aktiv, bilde, eier, zoomet, meld]);

  function land(u: Utsnitt) {
    'worklet';
    bilde.value = redusert ? u : withSpring(u, { stiffness: 340, damping: 34, mass: .9, overshootClamping: true });
    const inn = u.s > 1;
    if (zoomet.value !== inn) {
      zoomet.value = inn;
      runOnJS(meld)(inn);
    }
  }

  const sist = useRef(zoom?.n);
  useEffect(() => {
    if (!zoom || sist.current === zoom.n) return;
    sist.current = zoom.n;
    if (!aktiv) return;
    const u = bilde.value;
    const s = zoom.steg === 'veksle' ? (zoomet.value ? 1 : 2)
      : zoom.steg === 'inn' ? Math.min(maks, u.s * 1.5) : Math.max(1, u.s / 1.5);
    const midt = { x: width / 2, y: height / 2, d: 0 };
    land(s === 1 ? hel : flytt(u, flate, midt, midt, s));
  }, [zoom, aktiv, width, height]);

  // Blading og dra-for-å-lukke venter bare til første tydelige enfingerbevegelse.
  // Etter finger nummer to eier vi hele gesten, også under 1× og etter første løft.
  const dra = Gesture.Manual().blocksExternalGesture(blading, lukking)
    .onTouchesDown((e, m) => {
      if (!e.allTouches.length) return;
      forrige.value = grep(e.allTouches);
      if (!eier.value && e.allTouches.length >= 2) {
        cancelAnimation(bilde);
        eier.value = true;
        m.activate();
      }
    })
    .onTouchesMove((e, m) => {
      if (!e.allTouches.length) return;
      const fra = forrige.value, til = grep(e.allTouches);
      const valg = gestvalg(eier.value, e.allTouches.length, zoomet.value || bilde.value.s > 1.01,
        Math.hypot(til.x - fra.x, til.y - fra.y));
      if (valg === 'sveip') m.fail();
      if (valg !== 'zoom') return;
      if (!eier.value) {
        cancelAnimation(bilde);
        eier.value = true;
        m.activate();
      }
      const u = bilde.value;
      const s = klyp(u.s, fra.d, til.d, redusert);
      bilde.value = flytt(u, flate, fra, til, s);
      forrige.value = til;
    })
    .onTouchesUp((e, m) => {
      const igjen = e.allTouches.filter(t => !e.changedTouches.some(l => l.id === t.id));
      if (igjen.length) forrige.value = grep(igjen);
      else if (eier.value) m.end();
      else m.fail();
    })
    .onTouchesCancelled((_e, m) => m.fail())
    .onFinalize(() => {
      if (!eier.value) return;
      eier.value = false;
      const u = bilde.value;
      const punkt = forrige.value;
      land(u.s < 1.035 ? hel : flytt(u, flate, punkt, punkt, Math.min(maks, u.s)));
    });

  const ettTrykk = () => Gesture.Tap().onTouchesDown((e, m) => {
    if (e.allTouches.length > 1) m.fail();
  });
  const dobbel = ettTrykk().numberOfTaps(2).maxDelay(260).maxDistance(12)
    .onEnd((e, ok) => {
      'worklet';
      if (!ok) return;
      const p = { x: e.x, y: e.y, d: 0 };
      land(zoomet.value ? hel : flytt(bilde.value, flate, p, p, 2.5));
    });
  const enkel = ettTrykk().maxDuration(280).maxDistance(12)
    .onEnd((_e, ok) => { 'worklet'; if (ok) runOnJS(trykk)(); });
  const levende = Gesture.LongPress().enabled(!!onHoldStart).minDuration(320)
    .onStart(() => { if (!zoomet.value) runOnJS(hold)(true); })
    .onEnd(() => runOnJS(hold)(false));

  const stil = useAnimatedStyle(() => {
    const { x, y, s } = bilde.value;
    return { transform: [{ translateX: x }, { translateY: y }, { scale: s }],
      borderRadius: avrund && w < width - 2 && s <= 1 ? IPAD_RADIUS : 0 };
  });
  const lag = useAnimatedStyle(() => ({ opacity: bilde.value.s > 1.01 ? 0 : 1 }));
  return (
    <GestureDetector gesture={Gesture.Simultaneous(dra, Gesture.Exclusive(dobbel, enkel), levende)}>
      <View style={{ width, height, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[{ width: w, height: h, overflow: 'hidden' }, stil]}>
          <AssetImage id={asset.id} kind={lav ? 'thumb' : 'preview'} thumbhash={asset.thumbhash} fit="contain" />
          {overlay && <Animated.View pointerEvents="none" style={[{ position: 'absolute', inset: 0 }, lag]}>{overlay}</Animated.View>}
        </Animated.View>
      </View>
    </GestureDetector>
  );
});
