import { lagStil, useFarger } from '../../../src/tema';
import { DEFAULT_LOGO } from '../../../src/logos';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { canChangeIcon, chooseIcon, currentIcon } from '../../../src/appIcon';
import { LOGOS } from '../../../src/logos';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Logo, T } from '../../../src/components/ui';
import { BRAND_WORD } from '../../../src/brand';

export default function IconPicker() {
  const s = useStil();
  const colors = useFarger();
  const [cur, setCur] = useState(DEFAULT_LOGO);
  const [err, setErr] = useState('');
  useEffect(() => {
    currentIcon().then(setCur);
  }, []);
  const def = LOGOS.find((l) => l.id === cur);

  const pick = async (id: string) => {
    setErr('');
    setCur(id);
    try {
      await chooseIcon(id);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Screen title="App-ikon" back>
      <LinearGradient colors={['#2A1640', '#07060A', '#3A1424']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.preview}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <View style={s.previewIcon}>
            <Logo id={cur} size={52} />
          </View>
          <T size={12} color="#FAFAFA">{BRAND_WORD}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T size={12} color="#BDBDBD">Slik ser det ut på hjemskjermen</T>
          <T weight="bold" size={19} color="#FAFAFA">{def?.name}</T>
          <T size={13} color="#BDBDBD">{def?.group}</T>
        </View>
      </LinearGradient>
      {!canChangeIcon ? <T size={13} color={colors.textDim} style={{ paddingHorizontal: 16, paddingTop: 12 }}>Ikonet byttes i iPhone-, iPad- og Android-appen. Her i nettleseren lagres bare valget.</T> : null}
      {err ? <T size={13} color={colors.danger} style={{ paddingHorizontal: 16, paddingTop: 12 }}>{err}</T> : null}
      <View style={s.grid}>
        {LOGOS.map((l) => {
          const sel = l.id === cur;
          return (
            <Pressable key={l.id} onPress={() => pick(l.id)} style={s.cell} accessibilityRole="radio" accessibilityState={{ selected: sel }} accessibilityLabel={l.name}>
              <View style={[s.tile, sel && { borderColor: colors.accent, borderWidth: 2 }]}>
                <Logo id={l.id} size={54} />
                {sel ? (
                  <View style={s.check}>
                    <Icon name="check" size={12} color={colors.bgDeep} strokeWidth={4} />
                  </View>
                ) : null}
              </View>
              <T size={12} weight={sel ? 'bold' : 'medium'} numberOfLines={1}>{l.name}</T>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  preview: { marginHorizontal: 16, borderRadius: 20, height: 132, flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 20 },
  previewIcon: { width: 72, height: 72, borderRadius: 17, backgroundColor: '#0E0C13', borderWidth: 1, borderColor: `rgba(${colors.blekk},.14)`, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10, paddingTop: 20, rowGap: 16 },
  cell: { width: 112, alignItems: 'center', gap: 6 },
  tile: { width: 76, height: 76, borderRadius: 19, backgroundColor: '#0E0C13', borderWidth: 1, borderColor: '#221E2B', alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', right: -6, bottom: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.accent, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
}));
