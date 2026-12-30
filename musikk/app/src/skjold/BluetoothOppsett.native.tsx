import { useFarger } from '../tema';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, PermissionsAndroid, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BleManager, State, type Device } from 'react-native-ble-plx';
import { fromByteArray, toByteArray } from 'base64-js';
import { Button, T } from '../components/ui';
import { Icon } from '../components/Icon';
import { WifiValg } from './WifiValg';
import { felt, settWifi, tjeneste, wifiPakke } from './improv';
import type { BluetoothProps } from './BluetoothOppsett';

async function tilgang(spor: boolean) {
  if (Platform.OS !== 'android') return true;
  const p = PermissionsAndroid.PERMISSIONS;
  const krav = Platform.Version >= 31 ? [p.BLUETOOTH_SCAN, p.BLUETOOTH_CONNECT] : [p.ACCESS_FINE_LOCATION];
  if (!spor) return (await Promise.all(krav.map(k => PermissionsAndroid.check(k)))).every(Boolean);
  const svar = await PermissionsAndroid.requestMultiple(krav);
  return krav.every(k => svar[k] === PermissionsAndroid.RESULTS.GRANTED);
}

const navn = (d: Device) => d.localName || d.name || 'Ukjent enhet';
const vent = () => new Promise(r => setTimeout(r, 1200));

export function BluetoothOppsett({ filter, opptatt, fortsett, sok }: BluetoothProps) {
  const colors = useFarger();
  const [aktiv, settAktiv] = useState(AppState.currentState === 'active');
  const [runde, settRunde] = useState(0);
  const [melding, settMelding] = useState('');
  const [funn, settFunn] = useState<Device[]>([]);
  const [valgt, velg] = useState<Device>();
  const [ferdig, settFerdig] = useState('');
  const manager = useRef<BleManager | null>(null);
  const jobb = useRef(0);
  const forespurt = useRef(-1);

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => settAktiv(s === 'active'));
    return () => {
      sub.remove();
      jobb.current++;
      void manager.current?.destroy().catch(() => {});
      manager.current = null;
    };
  }, []);

  useEffect(() => {
    if (!aktiv || valgt || opptatt) return;
    let stopp = false;
    let sub: { remove(): void } | undefined;
    const feil = () => { if (!stopp) settMelding('Kunne ikke søke med Bluetooth. Sjekk tillatelsene.'); };
    settFunn([]);
    settMelding('');
    // Tillatelsesdialogen kan selv sende Android-appen i bakgrunnen.
    const spor = forespurt.current !== runde;
    forespurt.current = runde;
    void tilgang(spor).then(ok => {
      if (stopp) return;
      if (!ok) return feil();
      const ble = manager.current ??= new BleManager();
      sub = ble.onStateChange(s => {
        if (stopp) return;
        if (s !== State.PoweredOn) {
          settFunn([]);
          settMelding(s === State.PoweredOff ? 'Slå på Bluetooth for å finne nye enheter.' : 'Gi appen tilgang til Bluetooth for å søke.');
          return;
        }
        settMelding('');
        void ble.startDeviceScan([tjeneste], null, (e, d) => {
          if (stopp) return;
          if (e || !d) return feil();
          settFunn(l => l.some(x => x.id === d.id) ? l : [...l, d]);
        }).catch(feil);
      }, true);
    }).catch(feil);
    return () => {
      stopp = true;
      sub?.remove();
      void manager.current?.stopDeviceScan().catch(() => {});
    };
  }, [aktiv, valgt, opptatt, runde]);

  function lukk() {
    jobb.current++;
    if (valgt && !ferdig) void valgt.cancelConnection().catch(() => {});
    velg(undefined);
    settFerdig('');
    sok();
  }

  async function send(ssid: string, passord: string) {
    if (!valgt) return;
    const pakke = wifiPakke(ssid, passord);
    const id = ++jobb.current;
    const sjekk = () => { if (id !== jobb.current) throw Error('Avbrutt.'); };
    const brudd = () => { throw Error('Mistet Bluetooth-kontakten. Sjekk at enheten er i paringsmodus.'); };
    let vert;
    try {
      const d = await valgt.connect({ timeout: 12000, requestMTU: 185 }).catch(brudd);
      sjekk();
      await d.discoverAllServicesAndCharacteristics().catch(brudd);
      vert = await settWifi(pakke, async nr => {
        sjekk();
        const c = await d.readCharacteristicForService(tjeneste, felt(nr)).catch(brudd);
        return toByteArray(c.value ?? '');
      }, async b => {
        sjekk();
        await d.writeCharacteristicWithResponseForService(tjeneste, felt(3), fromByteArray(b)).catch(brudd);
      });
    } finally {
      if (id === jobb.current) await valgt.cancelConnection().catch(() => {});
    }
    if (id !== jobb.current) return;
    settFerdig('Wi-Fi er tilkoblet. Finner enheten på nett …');
    if (vert) {
      for (let i = 0; i < 3; i++) {
        await vent();
        if (id !== jobb.current || !(await fortsett(vert))) return;
      }
    }
    settFerdig('Enheten er koblet til Wi-Fi. Sjekk at mobilen er på samme nett og søk på nytt.');
  }

  return <View style={{ gap: 10, padding: 16, backgroundColor: colors.surface2, borderRadius: 20 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <Icon name="bluetooth" size={18} color={colors.gold} />
      <T weight="semibold">Bluetooth i nærheten</T>
    </View>
    <T size={13} color={colors.textDim}>{melding || 'Sett enheten i paringsmodus. På Skjold Touch velger du Wi-Fi → Bluetooth → Start Bluetooth.'}</T>
    {melding ? <Button title="Åpne innstillinger" variant="secondary" onPress={() => void Linking.openSettings()} /> : null}
    {funn.filter(d => navn(d).toLowerCase().includes(filter.trim().toLowerCase())).map(d =>
      <Button key={d.id} title={navn(d) + ' · Sett opp Wi-Fi'} disabled={opptatt} onPress={() => velg(d)} />)}
    {melding ? <Button title="Prøv igjen" variant="secondary" onPress={() => settRunde(r => r + 1)} /> : null}
    {valgt && <Modal animationType="slide" onRequestClose={lukk}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, gap: 18 }}>
          <T weight="bold" size={25}>{navn(valgt)}</T>
          {ferdig ? <T>{ferdig}</T> : <>
            <T color={colors.textDim}>Kontroller at dette er din enhet før du sender passordet. Enheten kan ikke identifiseres sikkert, og passordet kan sendes ukryptert. Mobilen blir på samme nett.</T>
            <WifiValg sendBluetooth={send} knapp="Send via Bluetooth" />
          </>}
          <Button title={ferdig ? 'Tilbake til søk' : 'Lukk'} variant="secondary" onPress={lukk} />
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </View>;
}
