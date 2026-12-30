import { lagStil, useFarger } from '../tema';
import { åpneSpiller } from '../nav';
import { SveipbarMini } from './SveipbarMini';
import { useMainWidth } from './Shell';
import { Marquee } from './Marquee';
import { select, success, tap, thud } from '../haptics';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { player, usePlayer } from '../player';
import { Glass } from './Glass';
import { Icon, type IconName } from './Icon';
import { trackMenu } from './media';
import { Cover, T } from './ui';
import { useTomromTrykk } from '../tomrom';

// iPad (som Apple Music): en mørk, klar glasskapsel midt nederst med kontrollene til venstre,
// sangen i midten og meny, sangtekst og kø til høyre.

function Btn({ icon, label, onPress, size = 22, color: valgtFarge }: { icon: IconName; label: string; onPress: () => void; size?: number; color?: string }) {
  const s = useStil();
  const colors = useFarger();
  const color = valgtFarge === undefined ? colors.text : valgtFarge;
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [s.btn, pressed && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function PadMiniPlayer() {
  const s = useStil();
  const colors = useFarger();
  const st = usePlayer();
  const t = st.queue[st.index];
  const insets = useSafeAreaInsets();
  const width = useMainWidth();
  // Trykk på tom plass i kapselen (mellom knappene og ved kantene) åpner spilleren, som et trykk på sangen.
  const tomrom = useTomromTrykk(() => åpneSpiller(), 'Åpne spilleren');
  if (!t) return null;
  const w = Math.min(Math.max(width * 0.58, 600), 820, width - 40);
  const dim = `rgba(${colors.blekk},0.45)`;
  return (
    <View pointerEvents="box-none" style={[s.wrap, { bottom: Math.max(insets.bottom, 12) + 8 }]}>
      <SveipbarMini key={t.id} style={{ width: w }}>{avbryt => (
        <Glass interactive radius={30} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(22,22,26,0.78)'} style={[s.bar, { width: w }]}>
          <View {...tomrom} style={s.row}>
            <Btn icon="shuffle" label="Tilfeldig" size={19} color={st.shuffle ? colors.accent : dim} onPress={() => { tap(); void player.toggleShuffle(); }} />
            <Btn icon="prev" label="Forrige" size={26} onPress={() => { tap(); void player.previous(); }} />
            <Btn icon={st.playing ? 'pause' : 'play'} label={st.playing ? 'Pause' : 'Spill av'} size={30} onPress={() => { tap(); void player.toggle(); }} />
            <Btn icon="next" label="Neste" size={26} onPress={() => { tap(); void player.next(); }} />
            <Btn icon="repeat" label="Gjenta" size={19} color={st.repeat !== 'none' ? colors.accent : dim} onPress={() => { tap(); void player.cycleRepeat(); }} />
            <Pressable onPress={avbryt ?? (() => åpneSpiller())} style={s.song} accessibilityRole="button" accessibilityLabel={avbryt ? 'Avbryt fjerning' : `Åpne spiller: ${t.title}`}>
              <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={42} rounded={6} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Marquee weight="semibold" size={15}>{t.title}</Marquee>
                <T size={14} color={`rgba(${colors.blekk},0.6)`} numberOfLines={1}>{t.artist}</T>
              </View>
            </Pressable>
            <Btn icon="more" label="Flere valg" onPress={() => trackMenu(t)} />
            {t.podcast ? null : <Btn icon="lyrics" label="Sangtekst" onPress={() => åpneSpiller('lyrics')} />}
            <Btn icon="queue" label="Kø" onPress={() => åpneSpiller('queue')} />
          </View>
        </Glass>)}
      </SveipbarMini>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: { height: 62, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.14)` },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 2 },
  btn: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  song: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 12 },
}));
