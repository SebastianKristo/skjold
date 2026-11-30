import { View } from 'react-native';
import { api } from '../api';
import { formatBytes, usageFraction } from '../core/format';
import { useApiVersion } from '../hooks';
import { colors } from '../theme';
import { T } from './ui';

/** Lagringsmåleren: brukt av kvoten (fra /api/me), med Skjold-gradienten i stolpen. */
export function StorageMeter({ compact }: { compact?: boolean }) {
  useApiVersion();
  const u = api.user;
  if (!u) return null;
  const f = usageFraction(u.used_bytes, u.quota_bytes);
  const pct = f === null ? null : Math.round(f * 100);
  const color = f !== null && f > 0.9 ? colors.danger : colors.accent;
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`Lagring: ${formatBytes(u.used_bytes)} brukt${u.quota_bytes ? ` av ${formatBytes(u.quota_bytes)}` : ''}`}>
      <View style={{ height: compact ? 4 : 6, borderRadius: 3, backgroundColor: colors.card3, overflow: 'hidden', flexDirection: 'row' }}>
        <View style={{ width: `${f === null ? 0 : Math.max(2, f * 100)}%`, backgroundColor: color, borderRadius: 3 }} />
      </View>
      <T size={compact ? 11.5 : 12.5} color={colors.dim} mono>
        {formatBytes(u.used_bytes)}{u.quota_bytes ? ` av ${formatBytes(u.quota_bytes)}` : ' brukt'}{pct !== null ? ` · ${pct} %` : ''}
      </T>
    </View>
  );
}
