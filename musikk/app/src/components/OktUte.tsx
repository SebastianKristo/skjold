// Bak Skjold OS: økten er utløpt mens noe ikke er lagret. Siden under står urørt til brukeren velger.
import { useFarger } from '../tema';
import { useSyncExternalStore } from 'react';
import { Modal, View } from 'react-native';
import { okt, tilStart } from '../skjoldOs';
import { Button, T } from './ui';

export function OktUte() {
  const colors = useFarger();
  const ute = useSyncExternalStore(okt.folg, okt.ute, okt.ute);
  if (!ute) return null;
  return (
    <Modal transparent visible animationType="fade">
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <View style={{ width: '100%', maxWidth: 420, backgroundColor: colors.surface2, borderRadius: 20, padding: 22, gap: 12 }}>
          <T weight="bold" size={20} accessibilityRole="header">Du er logget ut av Skjold</T>
          <T color={colors.textDim} style={{ lineHeight: 21, marginBottom: 6 }}>
            Innloggingen er utløpt. Logg inn i en ny fane og kom tilbake hit, så beholder du det du har skrevet.
          </T>
          <Button title="Logg inn i ny fane" onPress={() => { window.open('/', '_blank'); }} />
          <Button title="Gå videre uten å lagre" variant="secondary" onPress={tilStart} />
        </View>
      </View>
    </Modal>
  );
}
