import { Platform, StyleSheet } from 'react-native';
import { Pressable } from './Trykk';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { colors, currentScheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconButton } from './ui';

// Glass for de få egne knappene i navigasjonslaget (knappene øverst på Hjem og i Filer).
// Fanelinja på iOS er systemets egen (NativeTabs) og tegner Liquid Glass selv.
// Apple: bruk glass sparsomt, bare på kontroller som ligger over innholdet, aldri på selve innholdet.

let liquid = false;
try {
  liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();
} catch {
  liquid = false;
}

/** Sant når enheten har ekte Liquid Glass (iOS 26 og nyere). */
export const hasLiquidGlass = liquid;

/** Rund knapp øverst: interaktivt Liquid Glass på iOS 26, ellers dagens knapp med kort og kant. */
export function GlassIconButton({ icon, label, onPress, color = colors.text }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive colorScheme={currentScheme()} style={s.round}>
        <Pressable onPress={onPress} style={s.inner} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}>
          <Icon name={icon} size={21} color={color} />
        </Pressable>
      </GlassView>
    );
  }
  return <IconButton icon={icon} label={label} color={color} onPress={onPress} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }} />;
}

const s = StyleSheet.create({
  round: { width: 42, height: 42, borderRadius: 21, overflow: 'hidden' },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
