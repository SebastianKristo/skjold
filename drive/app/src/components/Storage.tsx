import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { STORAGE_PARTS, sumTypes } from '../core/color';
import { formatBytes } from '../core/format';
import type { HomeData } from '../core/types';
import { colors, radius } from '../theme';
import { Kicker, T } from './ui';

// Lagringsoversikten: stor tall, stablet stolpe per type og forklaring. Brukes på Hjem og under Meg.

export type StorageData = HomeData['storage'];

/** Andel brukt (0–1): av kvoten, eller av brukt + ledig på disken når det ikke er kvote. */
export function usedShare(s: StorageData): number {
  const total = s.quota_bytes ?? (s.free_bytes != null ? s.used_bytes + s.free_bytes : 0);
  return total > 0 ? Math.min(1, s.used_bytes / total) : 0;
}

export function StackedBar({ s, height = 12 }: { s: StorageData; height?: number }) {
  const total = s.quota_bytes ?? (s.free_bytes != null ? s.used_bytes + s.free_bytes : Math.max(s.used_bytes, 1));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: colors.card3, overflow: 'hidden', flexDirection: 'row', gap: 2 }} accessible accessibilityLabel={`Brukt ${formatBytes(s.used_bytes)}`}>
      {STORAGE_PARTS.map((p) => {
        const b = sumTypes(s.by_type, p.types).bytes;
        if (!b) return null;
        return <View key={p.key} style={{ width: `${Math.max(1.2, (b / total) * 100)}%`, backgroundColor: p.color, borderRadius: 2 }} />;
      })}
    </View>
  );
}

/** Det store lagringskortet på Hjem: korall-glød, stort tall, stolpe og forklaring. */
export function StorageCard({ s, compact }: { s: StorageData; compact?: boolean }) {
  const pct = Math.round(usedShare(s) * 100);
  return (
    <View style={{ borderRadius: radius.xxl, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }}>
      <LinearGradient colors={['rgba(224,112,90,0.34)', 'rgba(176,74,154,0.10)', 'rgba(0,0,0,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <View style={{ padding: compact ? 16 : 20, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Kicker color={colors.dim}>Lagring</Kicker>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              <T size={compact ? 26 : 32} weight="bold" style={{ letterSpacing: -1 }}>{formatBytes(s.used_bytes)}</T>
              <T size={14} color={colors.dim}>{s.quota_bytes ? `av ${formatBytes(s.quota_bytes)}` : s.free_bytes != null ? `· ${formatBytes(s.free_bytes)} ledig` : 'brukt'}</T>
            </View>
          </View>
          <View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, backgroundColor: colors.accent, justifyContent: 'center' }}>
            <T size={13} weight="semibold" color={colors.onAccent}>{pct} %</T>
          </View>
        </View>
        <StackedBar s={s} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
          {STORAGE_PARTS.map((p) => {
            const b = sumTypes(s.by_type, p.types).bytes;
            return (
              <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: p.color }} />
                <T size={12} color={colors.dim}>{p.name}</T>
                <T size={12} mono>{formatBytes(b)}</T>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}
