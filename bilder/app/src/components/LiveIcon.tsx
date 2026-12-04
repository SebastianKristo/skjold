import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../theme';
import { Glass } from './Glass';
import { T } from './ui';

/**
 * Merket for levende bilder, tegnet selv i Skjold-stil: en fylt kjerne, en hel ring og en ytre ring av korte
 * streker med runde ender (12 streker, som en urskive). `off` legger en skråstrek over (automatisk avspilling av).
 */
export function LiveIcon({ size = 18, color = '#fff', off = false, strokeWidth = 1.7 }: { size?: number; color?: string; off?: boolean; strokeWidth?: number }) {
  // Omkretsen til den ytre ringen (r = 9.6) delt i 12 like deler: 3 for streken og resten mellomrom.
  const c = 2 * Math.PI * 9.6;
  const dash = c / 12;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityIgnoresInvertColors>
      <Circle cx={12} cy={12} r={2.5} fill={color} />
      <Circle cx={12} cy={12} r={5.6} stroke={color} strokeWidth={strokeWidth} fill="none" />
      <Circle cx={12} cy={12} r={9.6} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeDasharray={`${dash * 0.32} ${dash * 0.68}`} fill="none" transform="rotate(-90 12 12)" />
      {off ? <Path d="M4.5 4.5 19.5 19.5" stroke={color} strokeWidth={strokeWidth + 0.3} strokeLinecap="round" /> : null}
    </Svg>
  );
}

/** Det lille merket i rutenettet (øverst til høyre, der videoene har tiden). */
export function LiveBadge({ size = 15 }: { size?: number }) {
  return (
    <View style={s.badge} accessibilityLabel="Levende bilde">
      <LiveIcon size={size} color="#fff" strokeWidth={2} />
    </View>
  );
}

/**
 * LIVE-knappen øverst til venstre i visningen. Trykk slår automatisk avspilling av og på.
 * Gull mens bevegelsen spilles; skråstrek og dempet tekst når den er av.
 */
export function LiveButton({ on, playing, onPress }: { on: boolean; playing: boolean; onPress: () => void }) {
  const fg = playing ? colors.gold : on ? '#fff' : 'rgba(242,242,238,0.62)';
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel="Spill av levende bilde automatisk"
      accessibilityState={{ checked: on }}
      style={(st) => [st.pressed && { opacity: 0.7 }]}
    >
      <Glass radius={999} interactive style={s.button}>
        <View style={s.buttonInner}>
          <LiveIcon size={16} color={fg} off={!on} />
          <T size={11.5} weight="semibold" color={fg} style={s.label}>LIVE</T>
        </View>
      </Glass>
    </Pressable>
  );
}

const s = StyleSheet.create({
  badge: { position: 'absolute', top: 5, right: 5, width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.32)' },
  button: { height: 30 },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingLeft: 9, paddingRight: 11 },
  label: { letterSpacing: 1.4 },
});
