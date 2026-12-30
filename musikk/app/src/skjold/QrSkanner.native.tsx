import { useFarger } from '../tema';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Button, T } from '../components/ui';
import { skannetEnhet, tolkQr, erOppsettNett, type Qr } from './logikk';

export function QrSkanner({ funnet, hjem }: { hjem?: boolean; funnet: (qr: Qr) => void }) {
  const colors = useFarger();
  const [tilgang, beOm, sjekk] = useCameraPermissions();
  const [synlig, settSynlig] = useState(false);
  const [aktiv, settAktiv] = useState(AppState.currentState === 'active');
  const [feil, settFeil] = useState('');
  const lest = useRef(false);

  useFocusEffect(useCallback(() => {
    settSynlig(true);
    return () => settSynlig(false);
  }, []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', status => {
      settAktiv(status === 'active');
      if (status === 'active') void sjekk();
    });
    return () => sub.remove();
  }, [sjekk]);

  if (!tilgang?.granted) return <>
    <T color={colors.textDim}>Kameraet brukes til å lese QR-koden. Du kan også skrive inn opplysningene manuelt.</T>
    <Button title={tilgang?.canAskAgain === false ? 'Åpne innstillinger' : 'Gi kameratilgang'}
      onPress={async () => {
        try {
          if (tilgang?.canAskAgain === false) await Linking.openSettings();
          else await beOm();
        } catch { settFeil('Kunne ikke åpne kameraet. Sjekk kameratilgangen i innstillingene.'); }
      }} />
    {!!feil && <T color={colors.danger}>{feil}</T>}
  </>;
  if (feil) return <>
    <T>{feil}</T>
    <Button title="Skann på nytt" onPress={() => { lest.current = false; settFeil(''); }} />
  </>;
  return <>
    <T color={colors.textDim}>{hjem ? 'Skann Wi-Fi-koden på ruteren. Kontroller nettverksnavnet før du kobler til.' : 'Hold kameraet mot QR-koden på enheten. Kontroller navnet før du fortsetter.'}</T>
    <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', aspectRatio: 1, overflow: 'hidden', borderRadius: 24 }}>
      {synlig && aktiv && <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onMountError={() => settFeil('Kunne ikke starte kameraet. Prøv igjen eller velg Manuelt.')}
        onBarcodeScanned={({ data }) => {
          if (lest.current) return;
          lest.current = true;
          if (hjem) {
            const nett = data.length <= 1024 ? tolkQr(data) : null;
            if (nett?.type === 'wifi' && !erOppsettNett(nett.ssid)) funnet(nett);
            else settFeil('Skann Wi-Fi-koden til hjemmenettet.');
            return;
          }
          const qr = skannetEnhet(data);
          if (qr) funnet(qr);
          else settFeil('Koden inneholder ikke en enhetsadresse eller et Skjold-oppsettnett.');
        }} />}
    </View>
  </>;
}
