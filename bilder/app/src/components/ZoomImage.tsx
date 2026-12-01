import { memo, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, View, type GestureResponderEvent } from 'react-native';
import { sveipRetning, type SveipHandlere } from '../sveip';
import type { Asset } from '../types';
import { AssetImage } from './Thumb';

// Ett bilde i visningen: knipe for å zoome (1–5×), dra når det er zoomet, dobbelttrykk for å zoome
// inn og ut. Uten zoom slipper den sveipet videre til bladingen. På web: rullehjul og dobbeltklikk.
// Knapper og taster kan også zoome (`zoom`): veksle mellom 1× og 2×, eller ett steg inn eller ut.
// Trykk og hold (med én finger, eller musa på web) gir onHoldStart/onHoldEnd: levende bilder spiller da bevegelsen.
// Dra opp eller ned med én finger (ikke zoomet, ikke under et hold) går til `sveip`: visningen lukkes eller
// infopanelet åpnes. Retningen bestemmes først når fingeren har flyttet seg tydelig mer loddrett enn til siden.

const MAX = 5;
const HOLD_MS = 320;

function touchInfo(e: GestureResponderEvent) {
  const t = e.nativeEvent.touches ?? [];
  if (t.length >= 2) {
    return { n: 2, d: Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY), x: (t[0].pageX + t[1].pageX) / 2, y: (t[0].pageY + t[1].pageY) / 2 };
  }
  return { n: t.length, d: 0, x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
}

/** Hvor stort bildet blir når det skal passe inn i flaten (contain). */
export function fitSize(a: Asset, w: number, h: number) {
  const aw = a.width ?? 0, ah = a.height ?? 0;
  if (!aw || !ah) return { w, h };
  const r = Math.min(w / aw, h / ah);
  return { w: aw * r, h: ah * r };
}

/** En zoom fra en knapp eller en tast. `n` øker for hver ny kommando; bare bildet som vises (`aktiv`), lytter. */
export type ZoomKommando = { n: number; steg: 'veksle' | 'inn' | 'ut' };

export const ZoomImage = memo(function ZoomImage({ asset, width, height, onZoom, onTap, overlay, onHoldStart, onHoldEnd, sveip, zoom, aktiv }: {
  asset: Asset; width: number; height: number; onZoom?: (zoomed: boolean) => void; onTap?: () => void; overlay?: ReactNode;
  onHoldStart?: () => void; onHoldEnd?: () => void; sveip?: SveipHandlere; zoom?: ZoomKommando; aktiv?: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const st = useRef({ scale: 1, tx: 0, ty: 0, baseScale: 1, baseTx: 0, baseTy: 0, startD: 0, startX: 0, startY: 0, n: 0, t0: 0, moved: false, lastTap: 0, mode: 'none' as 'none' | 'ned' | 'opp' });
  const sveipRef = useRef(sveip);
  sveipRef.current = sveip;
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const holding = useRef(false);
  const hold = useRef({ onHoldStart, onHoldEnd });
  hold.current = { onHoldStart, onHoldEnd };
  const endHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = undefined;
    if (holding.current) {
      holding.current = false;
      hold.current.onHoldEnd?.();
    }
  };
  const [zoomed, setZoomed] = useState(false);
  const fit = fitSize(asset, width, height);
  const ref = useRef<ComponentRef<typeof View>>(null);

  const clamp = (s: number, x: number, y: number) => {
    const mx = Math.max(0, (fit.w * s - width) / 2);
    const my = Math.max(0, (fit.h * s - height) / 2);
    return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };

  const apply = (s: number, x: number, y: number, animate = false) => {
    const c = clamp(s, x, y);
    st.current.scale = s; st.current.tx = c.x; st.current.ty = c.y;
    if (animate) {
      Animated.parallel([
        Animated.spring(scale, { toValue: s, useNativeDriver: false, friction: 9 }),
        Animated.spring(tx, { toValue: c.x, useNativeDriver: false, friction: 9 }),
        Animated.spring(ty, { toValue: c.y, useNativeDriver: false, friction: 9 }),
      ]).start();
    } else { scale.setValue(s); tx.setValue(c.x); ty.setValue(c.y); }
    const z = s > 1.01;
    setZoomed((old) => { if (old !== z) onZoom?.(z); return z; });
  };

  const toggleZoom = (px?: number, py?: number) => {
    if (st.current.scale > 1.01) apply(1, 0, 0, true);
    else {
      // Zoom inn mot punktet du trykket på.
      const s = 2.5;
      const x = px !== undefined ? -(px - width / 2) * (s - 1) : 0;
      const y = py !== undefined ? -(py - height / 2) * (s - 1) : 0;
      apply(s, x, y, true);
    }
  };

  // Tilbake til 1× når bildet byttes eller flaten endrer størrelse.
  useEffect(() => { apply(1, 0, 0); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [asset.id, width, height]);
  useEffect(() => () => { if (holdTimer.current) clearTimeout(holdTimer.current); }, []);

  // Zoom fra verktøyraden eller tastene + og −. Midtpunktet blir stående der det er.
  const sistZoom = useRef(zoom?.n ?? 0);
  useEffect(() => {
    if (!zoom || zoom.n === sistZoom.current) return;
    sistZoom.current = zoom.n;
    if (!aktiv) return;
    const c = st.current;
    const s = zoom.steg === 'veksle' ? (c.scale > 1.01 ? 1 : 2)
      : zoom.steg === 'inn' ? Math.min(MAX, c.scale * 1.5)
      : Math.max(1, c.scale / 1.5);
    const k = s / c.scale;
    apply(s, s <= 1.01 ? 0 : c.tx * k, s <= 1.01 ? 0 : c.ty * k, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom?.n]);

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (e) => (e.nativeEvent.touches?.length ?? 0) >= 2 || st.current.scale > 1.01,
    // Bladingen får ta over et vannrett sveip, men ikke et som er på vei opp eller ned (eller allerede er det).
    onPanResponderTerminationRequest: (_e, g) => st.current.scale <= 1.01 && st.current.n < 2 && st.current.mode === 'none' && Math.abs(g.dy) <= Math.abs(g.dx),
    onPanResponderGrant: (e) => {
      const t = touchInfo(e);
      Object.assign(st.current, { baseScale: st.current.scale, baseTx: st.current.tx, baseTy: st.current.ty, startD: t.d, startX: t.x, startY: t.y, n: t.n, t0: Date.now(), moved: false, mode: 'none' });
      // Trykk og hold (én finger, ikke zoomet).
      endHold();
      if (hold.current.onHoldStart && t.n <= 1 && st.current.scale <= 1.01) {
        holdTimer.current = setTimeout(() => {
          holdTimer.current = undefined;
          if (st.current.moved || st.current.n > 1) return;
          holding.current = true;
          hold.current.onHoldStart?.();
        }, HOLD_MS);
      }
    },
    onPanResponderMove: (e, g) => {
      const t = touchInfo(e);
      const c = st.current;
      // Under et sveip opp/ned følger bildet fingeren (en finger til underveis gjør ingenting).
      if (c.mode !== 'none') { sveipRef.current?.move(g.dx, g.dy); return; }
      if (t.n !== c.n) {
        // Antall fingre endret seg: start måling på nytt herfra.
        Object.assign(c, { baseScale: c.scale, baseTx: c.tx, baseTy: c.ty, startD: t.d, startX: t.x, startY: t.y, n: t.n });
        return;
      }
      const dx = t.x - c.startX, dy = t.y - c.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) c.moved = true;
      // Flytter du fingeren før holdet slår inn, er det ikke et hold. Under et hold tåles litt bevegelse.
      if (!holding.current && c.moved && holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = undefined; }
      if (t.n >= 2) endHold();
      if (t.n === 1 && c.scale <= 1.01 && !holding.current && sveipRef.current) {
        const r = sveipRetning(dx, dy);
        if (r) {
          c.mode = r;
          endHold();
          sveipRef.current.start(r);
          sveipRef.current.move(g.dx, g.dy);
          return;
        }
      }
      if (t.n >= 2 && c.startD > 0) {
        const s = Math.max(1, Math.min(MAX, (c.baseScale * t.d) / c.startD));
        apply(s, c.baseTx + dx, c.baseTy + dy);
      } else if (c.scale > 1.01) {
        apply(c.scale, c.baseTx + dx, c.baseTy + dy);
      }
    },
    onPanResponderTerminate: () => {
      endHold();
      st.current.n = 0;
      if (st.current.mode !== 'none') { st.current.mode = 'none'; sveipRef.current?.cancel(); }
    },
    onPanResponderRelease: (e, g) => {
      const c = st.current;
      if (c.mode !== 'none') {
        c.mode = 'none';
        c.n = 0;
        sveipRef.current?.end(g.dx, g.dy, g.vy);
        return;
      }
      if (holding.current) {
        // Slutten på et hold er ikke et trykk.
        endHold();
        c.n = 0;
        return;
      }
      endHold();
      if (c.scale < 1.05) apply(1, 0, 0, true);
      if (!c.moved && Date.now() - c.t0 < 280) {
        const now = Date.now();
        if (now - c.lastTap < 300) {
          if (tapTimer.current) clearTimeout(tapTimer.current);
          c.lastTap = 0;
          toggleZoom(e.nativeEvent.locationX, e.nativeEvent.locationY);
        } else {
          c.lastTap = now;
          tapTimer.current = setTimeout(() => onTap?.(), 280);
        }
      }
      c.n = 0;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [width, height, fit.w, fit.h, onTap]);

  // Web: rullehjul zoomer.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = ref.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const s = Math.max(1, Math.min(MAX, st.current.scale * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
      apply(s, st.current.tx, st.current.ty);
    };
    // Hold med musa eller fingeren: ikke dra bildet ut av siden eller vis lenkemenyen.
    const stop = (ev: Event) => { if (hold.current.onHoldStart) ev.preventDefault(); };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('dragstart', stop);
    el.addEventListener('contextmenu', stop);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('dragstart', stop);
      el.removeEventListener('contextmenu', stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  return (
    <View ref={ref} style={{ width, height, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }} {...pan.panHandlers}>
      <Animated.View style={{ width: fit.w, height: fit.h, transform: [{ translateX: tx }, { translateY: ty }, { scale }] }}>
        <AssetImage id={asset.id} kind="preview" thumbhash={asset.thumbhash} fit="contain" />
        {!zoomed ? overlay : null}
      </Animated.View>
    </View>
  );
});
