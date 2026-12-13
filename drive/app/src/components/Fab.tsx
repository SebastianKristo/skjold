import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { newFolder, newProject, scanDocument } from '../actions';
import { KURVE_INN, KURVE_UT, LISTE, NATIVE, VARIGHET } from '../bevegelse';
import { hentKontor, kontorNå, nyIKontor, SLAG } from '../kontor';
import { toast } from '../store';
import { colors, themed, tint } from '../theme';
import { enqueue, pickFiles, pickPhotos, takePhoto } from '../uploads';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

// Android: flytende knapper nederst til høyre (Material 3-mønsteret), over fanelinja.
// - Stor «+» (avrundet kvadrat): åpner «Ny»-menyen. Bakgrunnen dimmes, + blir til × (sirkel), og kapselknappene
//   glir inn over, høyrejustert.
// - Liten kameraknapp over: ta bilde og last det opp i mappen du står i.
// Handlingene er de samme som i «+»-arket (AddSheet.tsx); ingen nye kall mot serveren.

type Item = { key: string; icon: IconName; label: string; run: () => Promise<unknown> };

const FAB = 60;
const MINI = 44;

function items(dir: string): Item[] {
  return [
    // Kontor øverst (lengst fra tommelen), så det vanligste nederst, nærmest knappen.
    ...kontorNå().ny.map((slag) => ({ key: slag, icon: SLAG[slag].ikon, label: SLAG[slag].navn, run: () => nyIKontor(slag, dir) })),
    { key: 'prosjekt', icon: 'project', label: 'Prosjekt', run: async () => { const p = await newProject(); if (p) router.push({ pathname: '/prosjekt', params: { id: p.id } }); } },
    { key: 'bilder', icon: 'image', label: 'Bilder og video', run: async () => enqueue(dir, await pickPhotos()) },
    { key: 'skann', icon: 'scan', label: 'Skann', run: () => scanDocument(dir) },
    { key: 'last-opp', icon: 'upload', label: 'Last opp', run: async () => enqueue(dir, await pickFiles()) },
    { key: 'mappe', icon: 'folderPlus', label: 'Mappe', run: () => newFolder(dir) },
  ];
}

/** FAB-ene og «Ny»-menyen. `bottom` er avstanden fra skjermkanten til toppen av fanelinja. */
export function Fab({ dir, bottom }: { dir: string; bottom: number }) {
  const s = S();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Item[]>([]);
  const t = useRef(new Animated.Value(0)).current; // 0 = lukket, 1 = åpen (transform og opasitet)
  const r = useRef(new Animated.Value(0)).current; // samme, for hjørnene (kan ikke gå på den native driveren)

  const animate = (to: 0 | 1, done?: () => void) => {
    // Inn: 220 ms som bremser ned. Ut: 160 ms som skyter fart (bevegelse.ts).
    const cfg = { toValue: to, duration: to ? VARIGHET.middels : VARIGHET.middelsUt, easing: to ? KURVE_INN : KURVE_UT };
    Animated.parallel([
      Animated.timing(t, { ...cfg, useNativeDriver: NATIVE }),
      Animated.timing(r, { ...cfg, useNativeDriver: false }),
    ]).start(() => done?.());
  };

  const show = () => {
    setList(items(dir));
    setOpen(true);
    animate(1);
    // Oppdater Kontor-statusen i bakgrunnen (svaret huskes i 10 minutter).
    void hentKontor().then(() => setList(items(dir))).catch(() => undefined);
  };
  const hide = (then?: () => void) => animate(0, () => { setOpen(false); then?.(); });

  // Tilbake-knappen på Android lukker menyen først.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { hide(); return true; });
    return () => sub.remove();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (fn: () => Promise<unknown>) => () => hide(() => { fn().catch((x: Error) => toast(x.message)); });
  const photo = () => { takePhoto().then((p) => enqueue(dir, p)).catch((x: Error) => toast(x.message)); };

  const plusTurn = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] });
  const corner = r.interpolate({ inputRange: [0, 1], outputRange: [18, FAB / 2] });
  const miniOut = t.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <>
      {open ? (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay, opacity: t }]}>
          <Pressable trykk={false} haptikk={false} style={StyleSheet.absoluteFill} onPress={() => hide()} accessibilityRole="button" accessibilityLabel="Lukk menyen" />
        </Animated.View>
      ) : null}

      <View pointerEvents="box-none" style={[s.stack, { bottom: bottom + 16 }]}>
        {open ? (
          <View pointerEvents="box-none" style={s.menu} accessibilityRole="menu">
            {list.map((x, i) => {
              // Nederste knapp kommer først, så de vokser oppover fra +.
              const steg = (list.length - 1 - i) * 0.08;
              const inn = t.interpolate({ inputRange: [Math.min(steg, 0.5), 1], outputRange: [0, 1], extrapolate: 'clamp' });
              return (
                <Animated.View key={x.key} style={{ opacity: inn, transform: [{ translateY: inn.interpolate({ inputRange: [0, 1], outputRange: [LISTE.fra, 0] }) }, { scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
                  <Pressable onPress={run(x.run)} style={s.item} accessibilityRole="menuitem" accessibilityLabel={x.label}>
                    <Icon name={x.icon} size={20} color={colors.gold} strokeWidth={2} />
                    <T size={14.5} weight="semibold">{x.label}</T>
                  </Pressable>
                </Animated.View>
              );
            })}
          </View>
        ) : null}

        {/* Kameraknappen viker for menyen. */}
        <Animated.View pointerEvents={open ? 'none' : 'auto'} style={{ opacity: miniOut, transform: [{ scale: miniOut.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }}>
          <Pressable onPress={photo} style={s.mini} accessibilityRole="button" accessibilityLabel="Ta bilde og last opp">
            <Icon name="camera" size={22} color={colors.gold} strokeWidth={2} />
          </Pressable>
        </Animated.View>

        <Animated.View style={[s.fab, { borderRadius: corner }]}>
          <Pressable
            onPress={() => (open ? hide() : show())}
            style={s.fabHit}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={open ? 'Lukk' : 'Ny: mappe, last opp, skann eller dokument'}
          >
            <Animated.View style={{ transform: [{ rotate: plusTurn }] }}>
              <Icon name="plus" size={28} color={colors.onAccent} strokeWidth={2.4} />
            </Animated.View>
          </Pressable>
        </Animated.View>
      </View>
    </>
  );
}

const S = themed(() => StyleSheet.create({
  stack: { position: 'absolute', right: 16, alignItems: 'flex-end', gap: 14 },
  menu: { alignItems: 'flex-end', gap: 10 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingLeft: 16, paddingRight: 20, borderRadius: 24,
    backgroundColor: colors.card2, borderWidth: 1, borderColor: tint(colors.gold, 0.22),
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3,
  },
  mini: {
    width: MINI, height: MINI, borderRadius: 14, marginRight: (FAB - MINI) / 2, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.lineStrong,
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  fab: {
    width: FAB, height: FAB, backgroundColor: colors.goldDeep, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  fabHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
}));
