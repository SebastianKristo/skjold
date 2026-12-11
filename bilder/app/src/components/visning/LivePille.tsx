import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../Trykk';
import { colors } from '../../theme';
import { Glass } from '../Glass';
import { LiveIcon } from '../LiveIcon';
import { T } from '../ui';

// Den lille «Live»-pillen under datokapselen på levende bilder. Hold den inne: videodelen spilles så lenge du holder.
// Et kort trykk slår automatisk avspilling av og på (huskes på enheten). Gull mens bevegelsen spilles.

export function LivePille({ auto, spiller, onAuto, onHoldStart, onHoldSlutt }: {
  auto: boolean; spiller: boolean; onAuto: () => void; onHoldStart: () => void; onHoldSlutt: () => void;
}) {
  const holder = useRef(false);
  const fg = spiller ? colors.gold : auto ? '#fff' : 'rgba(242,242,238,0.62)';
  return (
    <Pressable
      onPress={() => { if (!holder.current) onAuto(); }}
      onLongPress={() => { holder.current = true; onHoldStart(); }}
      onPressOut={() => { if (holder.current) { onHoldSlutt(); setTimeout(() => { holder.current = false; }, 0); } }}
      delayLongPress={160}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Levende bilde. Hold for å spille av, trykk for å slå automatisk avspilling av eller på"
      accessibilityState={{ checked: auto }}
    >
      <Glass interactive radius={13} klipp={false} style={s.pille}>
        <View style={s.inne}>
          <LiveIcon size={14} color={fg} off={!auto} />
          <T size={11} weight="semibold" color={fg} style={{ letterSpacing: 1.2 }}>LIVE</T>
        </View>
      </Glass>
    </Pressable>
  );
}

const s = StyleSheet.create({
  pille: { height: 26 },
  inne: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingLeft: 8, paddingRight: 10 },
});
