import Svg, { Rect } from 'react-native-svg';
import { router, usePathname, type Href } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { api } from '../api';
import { foldBredde } from '../core/material';
import { useGodkjenn } from '../godkjenn';
import { colors, currentScheme, fonts } from '../theme';
import { addMenu } from './AddSheet';
import { AppvelgerKnapp, type AppvelgerSvar } from './Appvelger';
import { DriveMark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { Pressable } from './Trykk';
import { T } from './ui';

const hentApper = () => api.client.req<AppvelgerSvar>('/api/apps');


export function FoldTopp() {
  const natt = currentScheme() === 'dark';
  const venter = useGodkjenn()?.ventende.length ?? 0;
  const bakgrunn = colors.card2;
  return (
    <View style={[s.topp, { borderBottomColor: natt ? '#49494b' : colors.lineStrong }]}>
      <Pressable onPress={() => router.navigate('/')} accessibilityRole="button" accessibilityLabel="Skjold Drive, til Hjem" style={s.merke}>
        <DriveMark size={28} />
        <T weight="bold" size={20} numberOfLines={1} style={{ letterSpacing: -0.7, flexShrink: 1 }}>
          Skjold <T weight="extrabold" size={20} color={natt ? '#e77b64' : colors.accent}>Drive</T>
        </T>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={venter ? `${venter} innlogginger venter på godkjenning` : 'Aktivitet'}
        style={s.knapp} onPress={() => router.navigate(venter ? '/godkjenn' : '/aktivitet')}>
        <Icon name="bell" size={24} />
        {venter > 0 && <View style={[s.prikk, { borderColor: bakgrunn }]} />}
      </Pressable>
      <AppvelgerKnapp hent={hentApper} skrift={fonts} farge={colors.text} størrelse={48} />
      <Pressable style={s.knapp} accessibilityRole="button" accessibilityLabel="Meg" onPress={() => router.navigate('/meg')}>
        <MeAvatar size={40} background={bakgrunn} />
      </Pressable>
    </View>
  );
}

type Sted = { sti: string; ikon: IconName; navn: string; under?: string[] };
const hoved: Sted[] = [
  { sti: '/', ikon: 'home', navn: 'Hjem' },
  { sti: '/filer', ikon: 'folder', navn: 'Filer', under: ['/disk'] },
  { sti: '/delt', ikon: 'users', navn: 'Delt' },
];
const snarveier: Sted[] = [
  { sti: '/sok', ikon: 'search', navn: 'Søk' },
  { sti: '/stjernemerket', ikon: 'star', navn: 'Favoritter' },
  { sti: '/nylige', ikon: 'clock', navn: 'Nylige' },
  { sti: '/papirkurv', ikon: 'trash', navn: 'Papirkurv' },
  { sti: '/prosjekter', ikon: 'project', navn: 'Prosjekter', under: ['/prosjekt'] },
];

export function FoldMeny({ bunn }: { bunn: number }) {
  const path = usePathname();
  const natt = currentScheme() === 'dark';
  const rad = ({ sti, ikon, navn, under }: Sted) => {
    const valgt = sti === path || !!under?.includes(path);
    const farge = valgt ? colors.accentText : colors.dim;
    return (
      <Pressable key={sti} onPress={() => router.navigate(sti as Href)} accessibilityRole="tab"
        accessibilityState={{ selected: valgt }} accessibilityLabel={navn} style={s.rad}>
        <View style={s.pille}>
          {valgt && (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <Svg width={60} height={32} accessible={false}>
                <Rect width={60} height={32} rx={16} ry={16} fill={colors.accentSoft} />
              </Svg>
            </View>
          )}
          <View style={{ zIndex: 1 }}><Icon name={ikon} size={22} color={farge} strokeWidth={valgt ? 2.2 : 1.8} /></View>
        </View>
        <T size={12.5} weight="semibold" color={farge} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>{navn}</T>
      </Pressable>
    );
  };
  return (
    <ScrollView style={s.skinne} contentContainerStyle={[s.liste, { paddingBottom: bunn + 12 }]}
      showsVerticalScrollIndicator={false} accessibilityRole="tablist">
      {hoved.map(rad)}
      <View style={[s.skille, { backgroundColor: natt ? '#626264' : colors.lineStrong }]} />
      {snarveier.map(rad)}
    </ScrollView>
  );
}

export function FoldNy({ dir }: { dir: string }) {
  return (
    <Pressable style={[s.ny, { backgroundColor: colors.accent }]} accessibilityRole="button"
      accessibilityLabel="Ny" onPress={() => addMenu(dir)}>
      <Icon name="plus" color={colors.onAccent} size={21} />
      <T size={14} weight="semibold" color={colors.onAccent}>Ny</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  topp: { height: 64, flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  merke: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1, marginRight: 'auto', minHeight: 48 },
  knapp: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center' },
  prikk: { position: 'absolute', right: 9, top: 9, width: 12, height: 12, borderRadius: 6, borderWidth: 2, backgroundColor: '#e0705a' },
  skinne: { width: foldBredde, flexGrow: 0, flexShrink: 0 },
  liste: { paddingTop: 12, alignItems: 'center', gap: 6 },
  rad: { width: '100%', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 3 },
  pille: { width: 60, height: 32, alignItems: 'center', justifyContent: 'center' },
  skille: { width: 28, height: 1, marginVertical: 10 },
  ny: { minHeight: 44, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18 },
});
