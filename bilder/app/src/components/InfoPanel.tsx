import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '../api';
import { bytes, longDate, time } from '../format';
import { kartTilgjengelig } from '../kart';
import { colors } from '../theme';
import type { AssetDetail } from '../types';
import { FaceAvatar } from './SkjoldRing';
import { Icon, type IconName } from './Icon';
import { MiniMap } from './MiniMap';
import { IconButton, Kicker, Loading, T } from './ui';

// Infopanelet i visningen: dato, sted på et lite kart, kamera og objektiv, personer, ting, album og stikkord.

function Line({ icon, title, sub, mono }: { icon: IconName; title: string; sub?: string | null; mono?: boolean }) {
  return (
    <View style={s.line}>
      <Icon name={icon} size={19} color={colors.dim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14.5} weight="medium">{title}</T>
        {sub ? <T size={12.5} color={colors.dim} mono={mono} style={{ marginTop: 2 }}>{sub}</T> : null}
      </View>
    </View>
  );
}

function shutterText(v?: string | null) {
  if (!v) return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0 && n < 1) return `1/${Math.round(1 / n)} s`;
  return /s$/.test(v) ? v : `${v} s`;
}

export function InfoPanel({ detail, loading, onClose, showFaces, onToggleFaces }: { detail: AssetDetail | null; loading: boolean; onClose: () => void; showFaces: boolean; onToggleFaces: () => void }) {
  if (!detail) {
    return <View style={s.panel}>{loading ? <Loading /> : <T color={colors.dim} style={{ padding: 20 }}>Fant ikke informasjon om bildet.</T>}</View>;
  }
  const e = detail.exif;
  const camera = [e.make, e.model].filter(Boolean).join(' ');
  const settings = [
    e.aperture ? `ƒ/${String(e.aperture).replace('.', ',')}` : null,
    shutterText(e.shutter),
    e.focalLength ? `${Math.round(e.focalLength)} mm` : null,
    e.iso ? `ISO ${e.iso}` : null,
  ].filter(Boolean).join('  ·  ');
  const people = detail.faces.filter((f) => f.personId);
  const uniquePeople = [...new Map(people.map((f) => [f.personId, f])).values()];
  const place = [detail.city, detail.country].filter(Boolean).join(', ');

  return (
    <View style={s.panel}>
      <View style={s.head}>
        <T weight="semibold" size={17} style={{ flex: 1 }}>Info</T>
        <IconButton icon="close" label="Lukk info" onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 40, gap: 4 }}>
        {detail.description ? <T size={15} style={{ marginBottom: 8, lineHeight: 21 }}>{detail.description}</T> : null}
        <Line icon="calendar" title={longDate(detail.takenAt)} sub={`kl. ${time(detail.takenAt)}${e.timezone ? `  ·  ${e.timezone}` : ''}`} />
        {place || (detail.lat != null && detail.lon != null) ? <Line icon="pin" title={place || 'Ukjent sted'} sub={detail.lat != null && detail.lon != null ? `${detail.lat.toFixed(4)}, ${detail.lon.toFixed(4)}` : null} mono /> : null}
        {/* Uten kart (Android uten Google Maps-nøkkel) står koordinatene i linja over. */}
        {kartTilgjengelig && detail.lat != null && detail.lon != null ? (
          <Pressable onPress={() => router.navigate('/kart' as never)} accessibilityRole="button" accessibilityLabel="Åpne kartet" style={{ marginTop: 4, marginBottom: 8 }}>
            <MiniMap lat={detail.lat} lon={detail.lon} />
          </Pressable>
        ) : null}
        {camera ? <Line icon="camera" title={camera} sub={settings || null} mono /> : null}
        {e.lens ? <Line icon="lens" title={e.lens} /> : null}
        <Line
          icon="file"
          title={detail.fileName ?? (detail.type === 'video' ? 'Video' : 'Bilde')}
          sub={[detail.width && detail.height ? `${detail.width} × ${detail.height}` : null, bytes(e.fileSize) || null].filter(Boolean).join('  ·  ') || null}
          mono
        />

        {uniquePeople.length || detail.faces.length ? (
          <View style={s.block}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Kicker style={{ flex: 1 }}>Personer</Kicker>
              <Pressable onPress={onToggleFaces} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: showFaces }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={showFaces ? 'eye' : 'eyeOff'} size={16} color={colors.dim} />
                <T size={12} color={colors.dim}>{showFaces ? 'Skjul ansikter' : 'Vis ansikter'}</T>
              </Pressable>
            </View>
            <View style={s.people}>
              {uniquePeople.map((f) => (
                <Pressable key={f.personId!} onPress={() => router.navigate(`/personer/${encodeURIComponent(f.personId!)}` as never)} style={s.person} accessibilityRole="link">
                  <FaceAvatar personId={f.personId!} size={64} background={colors.card} />
                  <T size={12} numberOfLines={1} style={{ textAlign: 'center' }} color={f.personName ? colors.text : colors.dim}>{f.personName || 'Uten navn'}</T>
                </Pressable>
              ))}
              {detail.faces.length > uniquePeople.length ? (
                <T size={12} color={colors.dim} style={{ alignSelf: 'center' }}>+{detail.faces.length - uniquePeople.length} ukjent</T>
              ) : null}
            </View>
          </View>
        ) : null}

        {detail.objects.length ? (
          <View style={s.block}>
            <Kicker>Ting</Kicker>
            <View style={s.chips}>
              {[...new Set(detail.objects.map((o) => o.label))].map((l) => (
                <Pressable key={l} onPress={() => router.navigate(`/ting/${encodeURIComponent(l)}` as never)} style={s.chip} accessibilityRole="link">
                  <T size={13}>{l}</T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {detail.tags.length ? (
          <View style={s.block}>
            <Kicker>Stikkord</Kicker>
            <View style={s.chips}>
              {detail.tags.map((t) => (
                <Pressable key={t.name} onPress={() => router.navigate(`/ting/${encodeURIComponent(t.name)}` as never)} style={[s.chip, { borderColor: 'rgba(224,112,90,0.45)' }]} accessibilityRole="link">
                  <T size={13} color={colors.accent}>#{t.name}</T>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {detail.albums.length ? (
          <View style={s.block}>
            <Kicker>Album</Kicker>
            {detail.albums.map((a) => (
              <Pressable key={a.id} onPress={() => router.navigate(`/album/${encodeURIComponent(a.id)}` as never)} style={s.albumRow} accessibilityRole="link">
                <Icon name="album" size={18} color={colors.accent} />
                <T size={14} style={{ flex: 1 }}>{a.name}</T>
                <Icon name="chevronRight" size={16} color={colors.faint} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.card },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 8, height: 56 },
  line: { flexDirection: 'row', gap: 14, paddingVertical: 10 },
  block: { marginTop: 14, gap: 10 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  person: { width: 68, alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', backgroundColor: colors.bg },
  albumRow: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.bg },
});
