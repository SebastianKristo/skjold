import { lagStil, useFarger } from '../tema';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { KanalLogo, kanalMeny } from './Radio';
import { OutputButton } from './Outputs';
import { OpptakPanel } from './Opptak';
import { T } from './ui';
import { api } from '../api';
import { useQuery } from '../hooks';
import { player, usePlayerValue } from '../player';
import { useSpillesNa, velgRom } from '../radio';
import { fonts, placeholderColor } from '../theme';
import type { RadioKanal } from '../radioTypes';

const SOV = [15, 30, 60];

/** Spilleren for radio: stor logo, DIREKTE-merke, «spilles nå», rom og sovetimer. Ingen tidslinje. */
export function RadioSpiller({ k, onClose }: { k: RadioKanal; onClose: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const playing = usePlayerValue((s) => s.playing);
  const buffering = usePlayerValue((s) => s.buffering);
  const output = usePlayerValue((s) => s.output);
  const sleepAt = usePlayerValue((s) => s.sleepAt);
  const na = useSpillesNa(k);
  const fav = useQuery(() => api.radioFavoritter(), [k.id]);
  const favoritter = fav.data?.favoritter ?? [];
  const plass = favoritter.find((f) => f.kanal?.id === k.id)?.plass;
  const size = Math.min(width - 96, height * 0.36, 360);
  const farge = placeholderColor(k.id);
  const sovMin = typeof sleepAt === 'number' ? Math.max(1, Math.round((sleepAt - Date.now()) / 60_000)) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={[`${farge}66`, colors.bg]} locations={[0, 0.7]} style={StyleSheet.absoluteFill} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32, paddingHorizontal: 24, gap: 18 }}>
        <View style={s.topp}>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Lukk spilleren">
            <Icon name="chevronDown" size={28} />
          </Pressable>
          <T size={12} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1.5 }}>RADIO</T>
          <Pressable onPress={() => kanalMeny(k, favoritter, fav.reload)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Valg for ${k.navn}`}>
            <Icon name="more" size={24} />
          </Pressable>
        </View>

        <View style={{ alignItems: 'center', marginTop: 12 }}>
          <View>
            <KanalLogo k={k} size={size} rounded={28} />
            <View style={s.live}>
              <View style={s.prikk} />
              <T size={11} weight="bold" color={colors.text} style={{ fontFamily: fonts.mono }}>DIREKTE</T>
            </View>
            {plass ? <View style={s.nr}><T size={13} color={colors.bg} style={{ fontFamily: fonts.mono }}>{plass}</T></View> : null}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <T weight="extrabold" size={28} numberOfLines={2} style={{ letterSpacing: -0.6 }}>{k.navn}</T>
          {na?.raw ? (
            <T size={16} color={colors.text} numberOfLines={2}>
              <T size={16} color={colors.textDim}>Nå: </T>{na.artist ? `${na.artist} – ${na.tittel}` : na.raw}
            </T>
          ) : (
            <T size={15} color={colors.textDim} numberOfLines={1}>{[k.sjangre.slice(0, 2).join(', '), k.land].filter(Boolean).join(' · ') || 'Direktesendt'}</T>
          )}
        </View>

        <View style={s.kontroller}>
          <Pressable onPress={() => void player.toggle()} style={s.spill} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Spill'}>
            <Icon name={playing ? 'pause' : 'play'} size={32} color={colors.bgDeep} />
          </Pressable>
          {buffering ? <T size={13} color={colors.textDim}>Kobler til …</T> : null}
        </View>

        {api.lokal ? null : <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1 }}>SPILLER I</T>
            <OutputButton size={20} />
          </View>
          <View style={s.brikker}>
            <Pressable onPress={() => void velgRom(k)} style={[s.brikke, s.aktiv]} accessibilityRole="button" accessibilityLabel="Bytt rom">
              <Icon name={output ? 'speaker' : 'phone'} size={16} color={colors.bg} />
              <T size={13} weight="semibold" color={colors.bg}>{output?.name ?? 'Denne enheten'}</T>
            </Pressable>
            <Pressable onPress={() => void velgRom(k)} style={s.brikke} accessibilityRole="button">
              <T size={13} weight="semibold">Velg rom …</T>
            </Pressable>
          </View>
        </View>}

        {api.lokal ? null : <OpptakPanel k={k} />}

        <View style={{ gap: 10 }}>
          <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono, letterSpacing: 1 }}>SOVETIMER</T>
          <View style={s.brikker}>
            {SOV.map((m) => (
              <Pressable key={m} onPress={() => player.setSleepTimer(m)} style={s.brikke} accessibilityRole="button">
                <Icon name="moon" size={15} />
                <T size={13} weight="semibold">Sov om {m} min</T>
              </Pressable>
            ))}
            {sovMin ? (
              <Pressable onPress={() => player.setSleepTimer(null)} style={[s.brikke, s.aktiv]} accessibilityRole="button" accessibilityLabel="Slå av sovetimeren">
                <T size={13} weight="semibold" color={colors.bg}>Stopper om {sovMin} min · Av</T>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  topp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 },
  live: { position: 'absolute', left: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: colors.bg + 'BF' },
  prikk: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  nr: { position: 'absolute', top: 12, left: 12, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  kontroller: { flexDirection: 'row', alignItems: 'center', gap: 16, justifyContent: 'center', minHeight: 80 },
  spill: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  brikker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  brikke: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: colors.surface2 },
  aktiv: { backgroundColor: colors.text },
}));
