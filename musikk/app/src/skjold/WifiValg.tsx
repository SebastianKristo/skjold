import { useFarger } from '../tema';
import { QrSkanner } from './QrSkanner';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Switch, TextInput, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { Icon } from '../components/Icon';
import { Button, T } from '../components/ui';
import { success, warn } from '../haptics';
import { enhet } from './enheter';
import { tolkWifi, wifiFeil, type Nett } from './logikk';
import { useSkjoldStil } from './ui';

// Velg Wi-Fi for en Skjold-enhet: enheten leter selv (GET /api/wifi, nmcli) og kobler til (POST /api/wifi).
// Brukes i oppsettet og på enhetssiden, som WifiStep og WifiSettingsView i Skjold-appen.

export function WifiValg({ vert, onKoblet, sendBluetooth, knapp = 'Koble til' }: { knapp?: string } & (
  | { sendBluetooth: (ssid: string, passord: string) => Promise<void>; vert?: never; onKoblet?: never }
  | { vert: string; sendBluetooth?: never; onKoblet: (r: { ssid: string; venter: boolean }) => void }
)) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [nett, setNett] = useState<Nett[] | null>(null);
  const [laster, setLaster] = useState(!sendBluetooth);
  const [feil, setFeil] = useState('');
  const [valgt, setValgt] = useState<string | null>(null);
  const [manuelt, setManuelt] = useState(!!sendBluetooth);
  const [ssid, setSsid] = useState('');
  const [passord, setPassord] = useState('');
  const [apent, setApent] = useState(false);
  const [skann, settSkann] = useState(false);
  const [kobler, setKobler] = useState(false);

  const last = () => {
    if (sendBluetooth) return;
    setLaster(true);
    setFeil('');
    // Skanningen tar tid på enheten (opptil 20 s).
    enhet.hent(vert, '/api/wifi', 25_000)
      .then((j) => { const n = tolkWifi(j); setNett(n); if (!n.length) setManuelt(true); })
      .catch((e) => { setNett([]); setManuelt(true); setFeil((e as Error).message); })
      .finally(() => setLaster(false));
  };
  useEffect(last, [vert]);

  const valgtNett = nett?.find((n) => n.ssid === valgt);
  const navn = manuelt ? ssid.trim() : valgt ?? '';
  const erApent = manuelt ? apent : valgtNett?.sikkerhet === 'open';

  const koble = async () => {
    const f = wifiFeil(navn, passord, erApent);
    if (f) { setFeil(f); warn(); return; }
    setKobler(true);
    setFeil('');
    try {
      if (sendBluetooth) {
        await sendBluetooth(navn, erApent ? '' : passord);
        setPassord('');
        return;
      }
      const r = (await enhet.send(vert, '/api/wifi', { ssid: navn, hidden: manuelt && !nett?.some(n => n.ssid === navn), ...(erApent ? {} : { psk: passord }) }, 50_000)) as { pending?: boolean } | null;
      success();
      onKoblet({ ssid: navn, venter: Boolean(r?.pending) });
    } catch (e) {
      warn();
      setFeil(`Fikk ikke koblet til ${navn}. ${(e as Error).message}`);
    } finally {
      setKobler(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      {Platform.OS !== 'web' && <Button title={skann ? 'Avbryt skanning' : 'Skann Wi-Fi-koden på ruteren'} variant="secondary" disabled={kobler} onPress={() => settSkann(!skann)} />}
      {skann && <QrSkanner hjem funnet={q => {
        if (q.type !== 'wifi') return;
        settSkann(false);
        setFeil('');
        setSsid(q.ssid);
        setPassord(q.passord);
        setApent(!q.passord);
        setValgt(null);
        setManuelt(true);
      }} />}
      {laster ? (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <ActivityIndicator color={colors.gold} />
          <T size={13} color={colors.textDim}>Enheten leter etter nett …</T>
        </View>
      ) : null}
      {nett?.map((n) => {
        const erValgt = !manuelt && valgt === n.ssid;
        return (
          <Pressable key={n.ssid} onPress={() => { setValgt(n.ssid); setManuelt(false); setPassord(''); settSkann(false); }} accessibilityRole="radio" accessibilityState={{ selected: erValgt }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <Icon name={n.sikkerhet === 'open' ? 'globe' : 'lock'} size={16} color={colors.textDim} />
            <T size={15} style={{ flex: 1 }} numberOfLines={1}>{n.ssid}{n.aktiv ? '  · i bruk' : ''}</T>
            <T size={12} color={colors.textFaint}>{n.signal} %</T>
            {erValgt ? <Icon name="check" size={18} color={colors.gold} /> : null}
          </Pressable>
        );
      })}
      {!sendBluetooth && <Pressable onPress={() => setManuelt(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }} accessibilityRole="radio" accessibilityState={{ selected: manuelt }}>
        <Icon name="plus" size={16} color={colors.textDim} />
        <T size={15} style={{ flex: 1 }} color={manuelt ? colors.gold : colors.text}>Annet nett …</T>
      </Pressable>}
      {manuelt ? (
        <>
          <T size={12} color={colors.textDim}>Skriv navnet hvis nettet er skjult eller ikke står i lista. Enhetene bruker 2,4 GHz.</T>
          <TextInput editable={!kobler} value={ssid} onChangeText={setSsid} placeholder="Navnet på nettet (SSID)" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardAppearance={colors.lys ? 'light' : 'dark'} style={skjoldStil.input} accessibilityLabel="Navnet på nettet" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T size={14} style={{ flex: 1 }}>Åpent nett uten passord</T>
            <Switch disabled={kobler} value={apent} onValueChange={setApent} trackColor={{ true: colors.gold }} />
          </View>
        </>
      ) : null}
      {!erApent && (manuelt || valgt) ? (
        <TextInput editable={!kobler} value={passord} onChangeText={setPassord} placeholder="Passord" placeholderTextColor={colors.textFaint} secureTextEntry autoCapitalize="none" autoCorrect={false} keyboardAppearance={colors.lys ? 'light' : 'dark'} style={skjoldStil.input} accessibilityLabel="Passordet til nettet" />
      ) : null}
      {feil ? <T size={13} style={skjoldStil.feil}>{feil}</T> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {!sendBluetooth && <Button title="Let på nytt" variant="secondary" icon="refresh" onPress={last} disabled={laster || kobler} style={{ flex: 1 }} />}
        <Button title={kobler ? 'Kobler til …' : knapp} onPress={() => void koble()} loading={kobler} disabled={kobler || !navn || laster || skann} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
