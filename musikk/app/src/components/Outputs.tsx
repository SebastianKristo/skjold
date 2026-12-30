import { lagStil, useFarger } from '../tema';
import { SkjoldCastIcon } from './SkjoldCastIcon';
import { Platform, StyleSheet } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { player, usePlayerValue } from '../player';
import { Icon } from './Icon';
import { T } from './ui';
import { AirPlayButton, AIRPLAY_AVAILABLE } from '../../modules/klang-airplay';
import { ChromecastButton } from './ChromecastButton';

const PRODUCT: Record<string, string> = { s1: 'Skjold S1', node: 'Skjold Node', core: 'Skjold Core', touch: 'Skjold Touch', rost: 'Skjold Røst', hub: 'Skjold Hub' };

const thisDevice = Platform.OS === 'ios' ? (Platform.isPad ? 'Denne iPaden' : 'Denne iPhonen') : Platform.OS === 'web' ? 'Denne nettleseren' : 'Denne telefonen';

/** Skjold Cast-arket: denne enheten, eller en Skjold/Squeezebox via Lyrion, med volum og «Koble fra». */
export function showOutputs() {
  router.push('/cast');
}

/** Knapp som åpner «Spill på», uthevet når musikken spiller på en annen enhet. */
export function OutputButton({ size = 22, color: valgtFarge }: { size?: number; color?: string }) {
  const colors = useFarger();
  const color = valgtFarge === undefined ? colors.text : valgtFarge;
  const out = usePlayerValue((s) => s.output);
  const connecting = usePlayerValue((s) => Boolean(s.connecting));
  return (
    <Pressable onPress={showOutputs} hitSlop={10} accessibilityRole="button" accessibilityLabel={out ? `Spiller på ${out.name}` : 'Spill på Skjold'}>
      <SkjoldCastIcon state={connecting ? 'connecting' : out ? 'connected' : 'off'} size={size + 2} color={color} />
    </Pressable>
  );
}

/** AirPlay og Chromecast (iPhone/iPad), eller bare Chromecast (Android), ved siden av enhetsknappen. */
export function AirPlay({ size = 26 }: { size?: number }) {
  const colors = useFarger();
  if (Platform.OS === 'android' || !AIRPLAY_AVAILABLE) return <ChromecastButton size={size} />;
  return (
    <>
      <AirPlayButton style={{ width: size + 8, height: size + 8 }} tint="#FFFFFF" activeTint={colors.teal} />
      <ChromecastButton size={size - 2} />
    </>
  );
}

/** Stripe i spilleren når musikken går på en annen enhet (som Spotify Connect). */
export function OutputBanner() {
  const s = useStil();
  const colors = useFarger();
  const out = usePlayerValue((st) => st.output);
  const connecting = usePlayerValue((st) => Boolean(st.connecting));
  if (!out) return null;
  return (
    <Pressable onPress={showOutputs} style={s.banner} accessibilityRole="button">
      <SkjoldCastIcon state={connecting ? 'connecting' : 'off'} size={18} color={colors.bgDeep} />
      <T size={13} weight="bold" color={colors.bgDeep} numberOfLines={1} style={{ flex: 1 }}>{connecting ? `Kobler til ${out.name} …` : `Spiller på ${out.name}`}</T>
      <Pressable onPress={() => void player.cancelOutput()} hitSlop={10} accessibilityRole="button" accessibilityLabel={connecting ? 'Avbryt' : 'Koble fra'} style={s.bannerX}>
        <Icon name="close" size={14} color={colors.bgDeep} />
      </Pressable>
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  bannerX: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.12)' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.teal, marginTop: 12 },
}));
