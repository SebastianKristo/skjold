import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { formatBytes } from '../core/format';
import { cancelUpload, clearFinished, useUploads } from '../uploads';
import { colors, radius, themed } from '../theme';
import { Icon } from './Icon';
import { useBottomInset } from './layout';
import { Progress, T } from './ui';

/** Fremdriften for opplastinger, nederst på skjermen. Kan foldes sammen. */
export function UploadPanel() {
  const s = S();
  const items = useUploads();
  const bottom = useBottomInset();
  const [open, setOpen] = useState(true);
  if (!items.length) return null;
  const active = items.filter((x) => x.status === 'laster' || x.status === 'venter');
  const failed = items.filter((x) => x.status === 'feil');
  const total = items.reduce((n, x) => n + (x.size || 0), 0);
  const sent = items.reduce((n, x) => n + (x.status === 'ferdig' ? x.size : x.sent), 0);
  const title = active.length ? `Laster opp ${active.length} ${active.length === 1 ? 'fil' : 'filer'}` : failed.length ? `${failed.length} feilet` : 'Opplastingen er ferdig';
  return (
    <View style={[s.wrap, { bottom: bottom + 90 }]} pointerEvents="box-none">
      <View style={s.panel}>
        <Pressable onPress={() => setOpen((o) => !o)} style={s.head} accessibilityRole="button" accessibilityLabel={title}>
          <Icon name={active.length ? 'upload' : failed.length ? 'info' : 'check'} size={18} color={failed.length && !active.length ? colors.danger : colors.accent} />
          <View style={{ flex: 1 }}>
            <T size={14} weight="semibold">{title}</T>
            {active.length ? <T size={11.5} mono color={colors.dim}>{formatBytes(sent)} av {formatBytes(total)}</T> : null}
          </View>
          {!active.length ? (
            <Pressable onPress={clearFinished} hitSlop={8} accessibilityRole="button" accessibilityLabel="Lukk"><Icon name="close" size={18} color={colors.dim} /></Pressable>
          ) : <Icon name={open ? 'chevronDown' : 'chevronLeft'} size={18} color={colors.dim} />}
        </Pressable>
        {active.length ? <Progress value={total ? sent / total : 0} style={{ marginHorizontal: 14, marginBottom: open ? 6 : 12 }} /> : null}
        {open ? items.slice(-6).map((x) => (
          <View key={x.id} style={s.item}>
            <T size={13} numberOfLines={1} style={{ flex: 1 }}>{x.name}</T>
            {x.status === 'laster' ? <T size={11.5} mono color={colors.dim}>{x.size ? Math.round((x.sent / x.size) * 100) : 0} %</T> : null}
            {x.status === 'venter' ? <T size={11.5} color={colors.dim}>venter</T> : null}
            {x.status === 'ferdig' ? <Icon name="check" size={16} color={colors.ok} /> : null}
            {x.status === 'avbrutt' ? <T size={11.5} color={colors.dim}>avbrutt</T> : null}
            {x.status === 'feil' ? <T size={11.5} color={colors.danger} numberOfLines={1} style={{ maxWidth: 160 }}>{x.error ?? 'feil'}</T> : null}
            {x.status === 'laster' || x.status === 'venter' ? (
              <Pressable onPress={() => cancelUpload(x.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Avbryt ${x.name}`}><Icon name="close" size={15} color={colors.dim} /></Pressable>
            ) : null}
          </View>
        )) : null}
      </View>
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, alignItems: 'flex-end' },
  panel: { width: '100%', maxWidth: 380, backgroundColor: colors.card2, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.lineStrong, paddingBottom: 6, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 6 },
}));
