import { api } from '../api';
import { lagStil, useFarger } from '../tema';
import { Alert, Platform, StyleSheet, Switch, View } from 'react-native';
import { Pressable } from './Trykk';
import Svg, { Circle } from 'react-native-svg';
import { Icon } from './Icon';
import { OFFLINE_SUPPORTED, QUALITIES, formatBytes, useOffline, type CollectionKind } from '../offline';
import { Chip, T } from './ui';
import type { Album, Playlist, Track } from '../types';

function confirm(title: string, message: string, ok: string, onOk: () => void) {
  if (Platform.OS === 'web') return onOk();
  Alert.alert(title, message, [{ text: 'Avbryt', style: 'cancel' }, { text: ok, style: 'destructive', onPress: onOk }]);
}

/** Ring som fylles mens noe lastes ned (Spotify-stil), med pil inni. */
export function ProgressRing({ value, size = 26, done }: { value: number; size?: number; done?: boolean }) {
  const colors = useFarger();
  const r = size / 2 - 1.5;
  const c = 2 * Math.PI * r;
  if (done) {
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="download" size={size * 0.58} color={colors.bgDeep} />
      </View>
    );
  }
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={`rgba(${colors.blekk},0.25)`} strokeWidth={2} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r} stroke={colors.teal} strokeWidth={2} fill="none"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - Math.max(0.03, value))} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <Icon name="download" size={size * 0.5} color={colors.teal} />
    </View>
  );
}

/** Last ned / fjern et album eller en spilleliste for offline-lytting. Vises bare i mobilappen. */
export function OfflineButton({ kind, info, tracks, size = 26 }: { kind: CollectionKind; info?: Album | Playlist; tracks?: Track[]; size?: number }) {
  const colors = useFarger();
  const off = useOffline();
  if (!OFFLINE_SUPPORTED || !info || !tracks?.length) return null;
  const st = off.collectionStatus(kind, info.id);
  const done = Boolean(st && st.total > 0 && st.done === st.total);
  const onPress = () => {
    if (!st) return off.saveCollection(kind, info, tracks);
    if (st.failed && !done) return off.retryFailed();
    confirm('Fjerne nedlastingen?', 'Du kan ikke spille dette uten nett lenger.', 'Fjern', () => off.removeCollection(kind, info.id));
  };
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={st ? (done ? 'Fjern nedlasting' : 'Laster ned') : 'Last ned'}>
      {st ? <ProgressRing value={st.progress} size={size} done={done} /> : (
        <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: `rgba(${colors.blekk},0.8)`, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="download" size={size * 0.55} color={`rgba(${colors.blekk},0.9)`} />
        </View>
      )}
    </Pressable>
  );
}

/** Liten grønn pil ved sanger som ligger på telefonen. */
export function DownloadedMark({ trackId }: { trackId: string }) {
  const colors = useFarger();
  const off = useOffline();
  if (!OFFLINE_SUPPORTED) return null;
  const st = off.trackStatus(trackId);
  if (st === 'done') {
    return (
      <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: colors.teal, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="download" size={10} color={colors.bgDeep} />
      </View>
    );
  }
  if (st === 'downloading') return <ProgressRing value={0.5} size={14} />;
  return null;
}

/**
 * Plassbruk og kvalitetsvalg for nedlastinger: hvor mye som ligger på telefonen, hvor mye som er ledig,
 * og hvilken kvalitet nye nedlastinger får (mindre filer = mer musikk på telefonen).
 */
export function OfflineStorage() {
  const st = useStStil();
  const colors = useFarger();
  const off = useOffline();
  if (!OFFLINE_SUPPORTED) return null;
  const u = off.usage();
  const smart = off.smartStatus();
  const { venter } = off.nedlastinger();
  const q = off.quality();
  const total = u.bytes + u.free;
  const share = total > 0 ? Math.max(u.bytes ? 0.01 : 0, u.bytes / total) : 0;
  return (
    <View style={st.box}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T weight="extrabold" size={26} style={{ letterSpacing: -0.6 }}>{formatBytes(u.bytes)}</T>
        <T size={13} color={colors.textDim}>brukt · {u.count} sanger{venter ? ` · ${venter} i kø` : ''}</T>
      </View>
      <View style={st.bar}>
        <View style={[st.barFill, { width: `${share * 100}%` }]} />
      </View>
      <T size={12} color={colors.textFaint}>{formatBytes(u.free)} ledig på telefonen</T>

      <View style={st.smart}>
        <View style={st.rad}>
          <Icon name="sparkle" color={colors.teal} size={20} />
          <T weight="bold" size={16} style={{ flex: 1 }}>Smarte nedlastinger</T>
          <Switch accessibilityLabel="Smarte nedlastinger" trackColor={{ true: colors.teal }}
            value={Boolean(smart.periode)} onValueChange={on => off.settSmart(on ? 7 : undefined)} />
        </View>
        <T size={13} color={colors.textDim}>Nedlastede spillelister og smarte nedlastinger oppdateres på Wi-Fi, også i bakgrunnen når enheten tillater det.</T>
        <T size={13} color={colors.textDim}>Slå på for å lagre ekstra sanger du spiller ofte og nylig. Bare det smarte utvalget byttes ut.</T>
        {smart.periode && <>
          <View style={st.rad}>
            {([7, 30] as const).map(d => <Chip key={d} label={d === 7 ? 'Siste uke' : 'Siste 30 dager'}
              active={smart.periode === d} onPress={() => off.settSmart(d, smart.antall)} />)}
          </View>
          <T weight="semibold" size={13}>Maks antall sanger · {smart.klare} lagret</T>
          <View style={st.rad}>
            {[15, 30, 60, 100].map(n => <Chip key={n} label={String(n)} active={smart.antall === n}
              onPress={() => off.settSmart(smart.periode, n)} />)}
          </View>
        </>}
        <View style={st.rad}>
          <T size={12} color={colors.textDim} style={{ flex: 1 }}>{smart.melding}</T>
          <Pressable disabled={smart.synker} accessibilityRole="button" onPress={off.synkNa} style={{ paddingVertical: 13 }}>
            <T size={13} weight="semibold" color={colors.teal}>Oppdater nå</T>
          </Pressable>
        </View>
      </View>
      <T size={12} weight="semibold" color={colors.textDim} style={{ marginTop: 14, letterSpacing: 0.8 }}>KVALITET PÅ NYE NEDLASTINGER</T>
      <View style={{ gap: 8, marginTop: 8 }}>
        {QUALITIES.map((o) => {
          const on = o.kbps === q;
          return (
            <Pressable key={o.kbps} onPress={() => off.setQuality(o.kbps)} style={[st.opt, on && st.optOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
              <View style={[st.radio, on && st.radioOn]}>{on ? <View style={st.radioDot} /> : null}</View>
              <View style={{ flex: 1 }}>
                <T weight="bold" size={15}>{o.label}</T>
                <T size={12} color={colors.textDim}>{o.hint}</T>
              </View>
              <T size={12} color={on ? colors.teal : colors.textFaint}>ca. {Math.round(o.mbPerMin * 45)} MB per album</T>
            </Pressable>
          );
        })}
      </View>
      <T size={12} color={colors.textFaint} style={{ marginTop: 8, lineHeight: 17 }}>
        Gjelder det du laster ned fra nå av. Vil du krympe noe du allerede har, fjern nedlastingen og last den ned på nytt.
      </T>
    </View>
  );
}

const useStStil = lagStil(colors => StyleSheet.create({
  smart: { marginTop: 10, paddingTop: 14, gap: 10, borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth },
  rad: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  box: { marginHorizontal: 16, padding: 16, borderRadius: 18, backgroundColor: colors.surface, gap: 6 },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.surface3, overflow: 'hidden', marginTop: 4 },
  barFill: { height: '100%', borderRadius: 4, backgroundColor: colors.teal },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line },
  optOn: { borderColor: colors.teal, backgroundColor: 'rgba(61,214,198,0.08)' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.textFaint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.teal },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.teal },
}));
