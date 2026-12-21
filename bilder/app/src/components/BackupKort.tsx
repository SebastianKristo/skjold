import { Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useBackupStatus } from '../backup/engine';
import { statusTekst } from '../backup/nett';
import { ago, count } from '../format';
import { colors } from '../theme';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

/** Samme bekreftede antall i Bibliotek og Innstillinger, også når neste fil sendes. */
export function BackupKort() {
  const b = useBackupStatus();
  const web = Platform.OS === 'web';
  const harTall = !web && b.enabled && b.total > 0;
  const feil = b.state === 'error';
  const farge = feil ? colors.gold : colors.mint;
  const andel = Math.max(0, Math.min(1, b.total ? b.backedUp / b.total : 0));
  const tekst = web ? 'Velg bilder fra datamaskinen' : feil ? 'Sjekk backup' : !b.enabled ? 'Slå på automatisk backup'
    : b.state === 'waiting' ? statusTekst(b) : harTall ? `${count(b.backedUp)} av ${count(b.total)} bekreftet` : statusTekst(b);
  if (Platform.OS === 'android') return (
    <Pressable accessibilityRole="link" onPress={() => router.navigate('/backup' as never)}
      style={[s.rad, { padding: 16, borderRadius: 24, backgroundColor: feil ? '#473527' : '#203b34' }]}>
      <Icon name={feil ? 'info' : 'backup'} size={24} color={farge} />
      <View style={{ flex: 1, gap: 3 }}>
        <T weight="semibold" color={farge}>Backup</T>
        <T size={12}>{tekst}</T>
      </View>
      {harTall && <T weight="semibold" color={farge}>{Math.floor(andel * 100)} %</T>}
      <Icon name="chevronRight" size={18} />
    </Pressable>
  );
  return (
    <Pressable onPress={() => router.navigate('/backup' as never)} accessibilityRole="link" style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}>
      <LinearGradient colors={[colors.teal, colors.slate]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.kort}>
        <View style={s.rad}>
          <Icon name={web ? 'upload' : feil ? 'info' : 'backup'} size={28} color={farge} />
          <View style={{ flex: 1, gap: 3 }}>
            <T size={16} weight="semibold">{web ? 'Last opp' : 'Backup'}</T>
            <T size={13} color={colors.silver}>{tekst}</T>
          </View>
          {harTall ? <T size={17} weight="medium" color={farge}>{Math.floor(andel * 100)} %</T> : null}
          <Icon name="chevronRight" size={16} color={colors.silver} />
        </View>
        {harTall ? <View style={s.spor}><View style={{ width: `${andel * 100}%`, height: 5, borderRadius: 3, backgroundColor: farge }} /></View> : null}
        {harTall && b.state !== 'waiting' && !feil ? (
          <T size={12} color={colors.silver}>{b.remaining ? `${count(b.remaining)} igjen` : 'Alt er tatt vare på'}{b.lastRun && b.state !== 'running' && b.state !== 'checking' ? ` · Sist kjørt ${ago(b.lastRun)}` : ''}</T>
        ) : null}
      </LinearGradient>
    </Pressable>
  );
}

const s = StyleSheet.create({
  kort: { borderRadius: 22, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.pine },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spor: { height: 5, backgroundColor: colors.pine, borderRadius: 3 },
});
