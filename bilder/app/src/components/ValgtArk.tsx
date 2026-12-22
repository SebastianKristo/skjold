import Animated, { FadeInDown } from 'react-native-reanimated';
import { Children, useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, useWindowDimensions, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { Haptics } from '../haptikk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as A from '../actions';
import { api } from '../api';
import { plural } from '../format';
import { FlereValg } from './FlereValg';
import { choose } from './Dialog';
import { select, toast } from '../store';
import { colors } from '../theme';
import type { Album } from '../types';
import { Glass } from './Glass';
import { Icon, type IconName } from './Icon';
import { AssetImage } from './Thumb';
import { T } from './ui';
import type { SelAction } from './SelectionBar';

// Arket nederst mens du har valgt bilder på telefon: én rad med de viktigste handlingene (runde knapper med tekst
// under) og «Legg i album» med albumene dine som omslag – ett trykk legger bildene i albumet. Resten ligger under «Mer».

const RAD: IconName[] = ['share', 'heart', 'download', 'trash'];
const kjenn = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined); };

const android = Platform.OS === 'android';

function Menyflate({ children, bunn }: { children: ReactNode; bunn: number }) {
  const { height } = useWindowDimensions();
  const style = [s.ark, { paddingBottom: bunn + 10 }];
  if (android) return <ScrollView style={[s.androidArk, { maxHeight: height * 0.59 }]} contentContainerStyle={style}>{children}</ScrollView>;
  return <Glass strong radius={30} style={style}>{children}</Glass>;
}

function Handlinger({ children }: { children: ReactNode }) {
  if (android) return (
    <View style={{ marginHorizontal: 16, gap: 4, borderRadius: 24, overflow: 'hidden' }}>
      {Children.toArray(children).reduce<ReactNode[][]>((rows, child, i) => {
        if (i % 3 === 0) rows.push([]);
        rows[rows.length - 1].push(child);
        return rows;
      }, []).map((row, i) => <View key={i} style={{ flexDirection: 'row', gap: 4 }}>{row}</View>)}
    </View>
  );
  return <View style={s.rad}>{children}</View>;
}

export function ValgtArk({ ids, actions }: { ids: string[]; actions: SelAction[] }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const side = android ? Math.min(108, Math.floor((width - 52) / 3)) : 108;
  const kort = [s.albumKort, { width: side }];
  const omslag = [s.omslag, { width: side, height: side }];
  const [album, setAlbum] = useState<Album[] | null>(null);
  const [viserMer, visMer] = useState(false);
  const [opptatt, setOpptatt] = useState<string | null>(null);
  const harAlbum = actions.some((a) => a.icon === 'album');
  useEffect(() => {
    if (!harAlbum) return;
    let aktiv = true;
    // Bare album du kan legge bilder i: dine egne og de du kan redigere.
    api.albums().then((l) => { if (aktiv) setAlbum(l.filter((a) => !a.role || a.role === 'owner' || a.role === 'editor')); }).catch(() => { if (aktiv) setAlbum([]); });
    return () => { aktiv = false; };
  }, [harAlbum]);

  const tom = ids.length === 0;
  const kjør = async (a: SelAction) => { kjenn(); setOpptatt(a.label); try { await a.run(ids); } finally { setOpptatt(null); } };
  // Raden: de viktigste i fast rekkefølge, så «Lag album». Alt annet (arkiver, flytt til mappe …) under «Mer».
  const iRaden = RAD.map((ik) => actions.find((a) => a.icon === ik)).filter(Boolean) as SelAction[];
  const resten = actions.filter((a) => !iRaden.includes(a) && a.icon !== 'album');
  const knapper: SelAction[] = [
    ...iRaden.slice(0, 2),
    ...(harAlbum ? [{ icon: 'plus' as IconName, label: 'Lag album', run: async (x: string[]) => { await A.createAlbum(x); select.clear(); } }] : []),
    ...iRaden.slice(2),
    ...(resten.length ? [{
      icon: 'more' as IconName, label: 'Mer', run: async (x: string[]) => {
        if (android) { visMer(true); return; }
        const v = await choose('Flere valg', resten.map((a) => ({ value: a.label, label: a.label, icon: a.icon })));
        const a = resten.find((r) => r.label === v);
        if (a) await a.run(x);
      },
    }] : []),
  ];

  const leggI = async (a: Album) => {
    kjenn();
    setOpptatt(a.id);
    try {
      await api.addToAlbum(a.id, ids);
      toast(`La ${plural(ids.length, 'bilde', 'bilder')} i «${a.name}»`);
      select.clear();
    } catch (e) { toast((e as Error).message); } finally { setOpptatt(null); }
  };
  const nytt = async () => { kjenn(); await A.createAlbum(ids); select.clear(); };

  return (
    <Animated.View entering={FadeInDown.duration(190)} pointerEvents="box-none" style={s.plass}>
      {viserMer && <FlereValg actions={resten} lukk={() => visMer(false)} velg={a => {
        visMer(false);
        void kjør(a);
      }} />}
      <Menyflate bunn={insets.bottom}>
        <View style={s.grep} />
        <Handlinger>
          {knapper.map((a) => (
            <Pressable key={a.label} disabled={tom || opptatt !== null} onPress={() => void kjør(a)} accessibilityRole="button" accessibilityLabel={a.label}
              style={(p) => [s.knapp, android && { flex: 1, minWidth: 0, minHeight: 62, justifyContent: 'center', backgroundColor: a.danger ? '#572d2c' : a.icon === 'share' ? '#ffb4a3' : '#383639', borderRadius: 5 }, (tom || (opptatt !== null && opptatt !== a.label)) && { opacity: 0.4 }, p.pressed && { transform: [{ scale: 0.94 }] }]}>
              <View style={[s.sirkel, android && { backgroundColor: 'transparent', height: 23 }, !android && a.danger && { backgroundColor: 'rgba(231,115,95,0.16)' }]}>
                <Icon name={a.icon} size={22} color={android && a.icon === 'share' ? '#531a0c' : a.danger ? (android ? '#ff9c89' : colors.danger) : colors.text} fill={a.fill} />
              </View>
              <T size={android ? 11.5 : 12} adjustsFontSizeToFit={android} weight="medium" color={android && a.icon === 'share' ? '#531a0c' : a.danger ? (android ? '#ff9c89' : colors.danger) : colors.text} numberOfLines={1}>{a.label}</T>
            </Pressable>
          ))}
        </Handlinger>

        {harAlbum ? (
          <View style={[s.albumDel, android && { paddingTop: 0, borderTopWidth: 0 }]}>
            <View style={s.albumTopp}>
              <T size={17} weight="semibold">Legg i album</T>
              <Pressable onPress={() => { kjenn(); void A.addToAlbum(ids).then((ok) => { if (ok) select.clear(); }); }} hitSlop={8} accessibilityRole="button" disabled={tom}>
                <T size={14} weight="semibold" color={colors.accent}>Se alle</T>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.albumListe} keyboardShouldPersistTaps="handled">
              <Pressable onPress={() => void nytt()} disabled={tom} accessibilityRole="button" accessibilityLabel="Nytt album" style={(p) => [kort, p.pressed && { transform: [{ scale: 0.96 }] }]}>
                <View style={[omslag, android ? { backgroundColor: '#57332c' } : s.nyttOmslag]}><Icon name="plus" size={28} color={android ? '#ffc7bb' : colors.dim} /></View>
                <T size={13} weight="medium" numberOfLines={1}>Nytt album</T>
              </Pressable>
              {(album ?? []).map((a) => (
                <Pressable key={a.id} onPress={() => void leggI(a)} disabled={tom || opptatt !== null} accessibilityRole="button" accessibilityLabel={`Legg i ${a.name}`}
                  style={(p) => [kort, opptatt !== null && opptatt !== a.id && { opacity: 0.5 }, p.pressed && { transform: [{ scale: 0.96 }] }]}>
                  <View style={omslag}>
                    {a.coverAssetId ? <AssetImage id={a.coverAssetId} style={StyleSheet.absoluteFill} /> : <Icon name="album" size={26} color={colors.faint} />}
                    {opptatt === a.id ? <View style={s.legger}><Icon name="check" size={26} color="#fff" /></View> : null}
                  </View>
                  <T size={13} weight="medium" numberOfLines={1}>{a.name}</T>
                  <T size={android ? 12 : 11.5} color={android ? colors.silver : colors.dim} numberOfLines={1}>{plural(a.count, 'bilde', 'bilder')}</T>
                </Pressable>
              ))}
              {album === null ? [0, 1, 2].map((i) => <View key={i} style={kort}><View style={[omslag, { opacity: 0.5 }]} /></View>) : null}
            </ScrollView>
          </View>
        ) : null}
      </Menyflate>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  plass: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 30, paddingHorizontal: android ? 0 : 8 },
  androidArk: {
    backgroundColor: '#282629', borderTopLeftRadius: 30, borderTopRightRadius: 30,
    elevation: 12, overflow: 'hidden',
  },
  ark: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingTop: 8 },
  grep: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.28)', marginBottom: 10 },
  rad: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 6 },
  knapp: { alignItems: 'center', gap: 6, minWidth: 58, paddingVertical: 4 },
  sirkel: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.10)' },
  albumDel: { marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)', paddingTop: 14 },
  albumTopp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, marginBottom: 10 },
  albumListe: { paddingHorizontal: 14, gap: 12 },
  albumKort: { width: 108, gap: 3 },
  omslag: { width: 108, height: 108, borderRadius: 16, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  nyttOmslag: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.25)', backgroundColor: 'transparent' },
  legger: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
});
