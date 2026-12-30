import { lagStil, useFarger } from '../tema';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, LayoutAnimation, PanResponder, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { fraSpiller } from '../nav';
import { menuProps } from './media';
import { formatDuration } from '../hooks';
import { player, usePlayerValue } from '../player';
import { scrollTick, dragStart } from '../haptics';
import type { Track } from '../types';
import { DUR, FJAER, fart, fjaer, gummi, reduceMotion } from '../motion';
import { Sveip } from './Bevegelse';
import { Icon } from './Icon';
import { Cover, T } from './ui';

// «Neste i kø» i spilleren: trykk for å hoppe dit, hold for sangmenyen, dra i håndtaket for å sortere, sveip mot venstre for å fjerne.
// Raden du drar følger fingeren 1:1 (med motstand forbi endene), naboene glir unna med fjær, og den legger seg
// på plass med farten fra fingeren. Spiller en annen enhet (Lyrion), har den sin egen kø: da vises bare lista.

const RAD = 58;

export function Ko({ fra, spor, onScrollLock }: { fra: number; spor: Track[]; onScrollLock?: (laast: boolean) => void }) {
  const s = useStil();
  const colors = useFarger();
  const kanEndre = usePlayerValue(() => player.canEditQueue());
  const n = spor.length;
  // Faste nøkler (sangen, og hvilken gang den står i køen): radene beholder omslaget når de flyttes.
  const sett = new Map<string, number>();
  const keys = spor.map((x) => { const c = (sett.get(x.id) ?? 0) + 1; sett.set(x.id, c); return `${x.id}#${c}`; });

  // Én verdi per rad for hvor mye den er skjøvet unna, og én for raden som dras.
  const skyv = useRef(new Map<string, Animated.Value>()).current;
  const verdi = (k: string) => { let v = skyv.get(k); if (!v) { v = new Animated.Value(0); skyv.set(k, v); } return v; };
  const dra = useRef(new Animated.Value(0)).current;
  const løft = useRef(new Animated.Value(0)).current;
  const [aktiv, setAktiv] = useState<number | null>(null);
  const st = useRef({ aktiv: -1, maal: -1, n, keys });
  st.current.n = n;
  st.current.keys = keys;

  // Etter at køen er endret står radene på sine nye plasser: nullstill forskyvningene før neste tegning.
  const sig = `${fra}:${keys.join('|')}`;
  useLayoutEffect(() => {
    // Byttet sangen mens du dro? Da avbrytes flyttingen (plassene stemmer ikke lenger).
    st.current.aktiv = -1;
    skyv.forEach((v) => v.setValue(0));
    dra.setValue(0);
    løft.setValue(0);
    setAktiv(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const flytt = (maal: number) => {
    const { aktiv: a, keys: ks } = st.current;
    ks.forEach((k, j) => {
      if (j === a) return;
      const til = a < j && j <= maal ? -RAD : maal <= j && j < a ? RAD : 0;
      fjaer(verdi(k), til, 0, FJAER.slipp).start();
    });
  };

  const lagPan = (i: number) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        st.current.aktiv = i;
        st.current.maal = i;
        dragStart();
        onScrollLock?.(true);
        setAktiv(i);
        dra.setValue(0);
        fjaer(løft, 1, 0, FJAER.trykk).start();
      },
      onPanResponderMove: (_e, g) => {
        const a = st.current.aktiv;
        const min = -a * RAD;
        const max = (st.current.n - 1 - a) * RAD;
        // 1:1 innenfor lista, motstand forbi endene.
        dra.setValue(g.dy < min ? min + gummi(g.dy - min, 40) : g.dy > max ? max + gummi(g.dy - max, 40) : g.dy);
        const maal = Math.max(0, Math.min(st.current.n - 1, Math.round((a * RAD + g.dy) / RAD)));
        if (maal !== st.current.maal) {
          st.current.maal = maal;
          scrollTick();
          flytt(maal);
        }
      },
      onPanResponderRelease: (_e, g) => slipp(g.vy),
      onPanResponderTerminate: () => slipp(0),
    });

  const slipp = (vy: number) => {
    const { aktiv: a, maal } = st.current;
    onScrollLock?.(false);
    fjaer(løft, 0, 0, FJAER.trykk).start();
    if (a < 0) return;
    fjaer(dra, (maal - a) * RAD, fart(vy), FJAER.slipp).start(() => {
      st.current.aktiv = -1;
      if (maal !== a) player.moveUpcoming(fra + a, fra + maal);
      else setAktiv(null);
    });
  };

  // PanResponder per rad, laget på nytt bare når køen endres.
  const pans = useMemo(() => spor.map((_, i) => lagPan(i)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sig]);

  if (!n) return <T color={`rgba(${colors.blekk},0.65)`}>Ingenting mer i køen.</T>;

  return (
    <View>
      {spor.map((x, i) => {
        const k = keys[i];
        const erAktiv = aktiv === i;
        const flyttY = erAktiv ? dra : verdi(k);
        const rad = (
          <Pressable onPress={() => player.skipTo(fra + i)} {...menuProps(x, fraSpiller)} style={s.rad}
            accessibilityHint="Hold inne for sangmenyen" accessibilityRole="button" accessibilityLabel={`Spill ${x.title}`}>
            <Cover coverId={x.coverId} seed={x.albumId ?? x.id} size={44} rounded={6} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="semibold" numberOfLines={1}>{x.title}</T>
              <T size={13} color={`rgba(${colors.blekk},0.65)`} numberOfLines={1}>{x.artist}</T>
            </View>
            <T size={12} color={`rgba(${colors.blekk},0.6)`}>{formatDuration(x.durationMs)}</T>
            {kanEndre && n > 1 ? (
              <View {...pans[i]?.panHandlers} hitSlop={10} style={s.hank} accessibilityLabel={`Flytt ${x.title}`} accessibilityHint="Hold og dra for å flytte i køen">
                <Icon name="list" size={20} color={`rgba(${colors.blekk},0.55)`} />
              </View>
            ) : null}
          </Pressable>
        );
        return (
          <Animated.View
            key={k}
            style={[
              erAktiv && { zIndex: 10, elevation: 8 },
              {
                transform: [
                  { translateY: flyttY },
                  ...(erAktiv && !reduceMotion() ? [{ scale: løft.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }] : []),
                ],
              },
            ]}
          >
            {erAktiv ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.loftet, { opacity: løft }]} /> : null}
            <Sveip
              av={!kanEndre || aktiv !== null}
              venstre={{
                ikon: 'trash', tekst: 'Fjern', farge: colors.danger, bort: true,
                gjør: () => {
                  // Raden under glir jevnt opp på plassen (web har ikke LayoutAnimation).
                  if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(DUR.middels, 'easeInEaseOut', 'opacity'));
                  player.removeUpcoming(fra + i);
                },
              }}
            >
              {rad}
            </Sveip>
          </Animated.View>
        );
      })}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, height: RAD },
  hank: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  loftet: { backgroundColor: `rgba(${colors.blekk},0.08)`, borderRadius: 10, marginHorizontal: -8, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
}));
