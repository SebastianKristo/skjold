import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../src/api';
import { Wordmark } from '../src/components/Brand';
import { Button, Field, Kicker, Loading, T } from '../src/components/ui';
import { lagreNyttPassord, sjekkNøkkel, type Nøkkelinfo } from '../src/glemt';
import { colors, radius } from '../src/theme';

/**
 * /tilbakestill?t=…: lenken fra e-posten «Tilbakestill passordet». Nytt passord to ganger, så til innloggingen.
 * På web er serveren den siden er åpnet fra. I appen (skjoldbilder://tilbakestill?t=…) er det serveren appen bruker.
 */
export default function Tilbakestill() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ t?: string }>();
  const [t] = useState(() => String(params.t ?? ''));
  const url = api.serverUrl || api.defaultUrl();
  const [info, setInfo] = useState<Nøkkelinfo | null>(null);
  const [lenkeFeil, setLenkeFeil] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ferdig, setFerdig] = useState(false);

  useEffect(() => {
    // Nøkkelen skal ikke ligge igjen i adressefeltet eller historikken.
    if (Platform.OS === 'web' && typeof history !== 'undefined') history.replaceState(null, '', '/tilbakestill');
    if (!t) { setLenkeFeil('Lenken er ugyldig. Be om en ny.'); return; }
    if (!url) { setLenkeFeil('Ingen server er valgt i appen. Åpne lenken i nettleseren i stedet.'); return; }
    sjekkNøkkel(url, t).then(setInfo).catch((e) => setLenkeFeil((e as Error).message));
  }, [t, url]);

  const lagre = async () => {
    setError('');
    if (pw.length < 8) { setError('Passordet må ha minst 8 tegn.'); return; }
    if (pw !== pw2) { setError('Passordene er ikke like.'); return; }
    setBusy(true);
    try { await lagreNyttPassord(url, t, pw); setFerdig(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const tilInnlogging = async () => {
    // Alle øktene er logget ut på serveren; glem den lokale også.
    if (api.loggedIn) await api.logout().catch(() => undefined);
    router.replace('/login');
  };

  let innhold: React.ReactNode;
  if (ferdig) {
    innhold = (
      <View style={{ gap: 14 }}>
        <T weight="semibold" size={26} style={{ letterSpacing: -0.6 }}>Passordet er endret</T>
        <T size={14} color={colors.dim} style={{ lineHeight: 20 }}>Alle enhetene dine er logget ut. Logg inn med det nye passordet.</T>
        <Button title="Gå til innlogging" onPress={tilInnlogging} />
      </View>
    );
  } else if (lenkeFeil) {
    innhold = (
      <View style={{ gap: 14 }}>
        <T weight="semibold" size={26} style={{ letterSpacing: -0.6 }}>Lenken virker ikke</T>
        <T size={14} color={colors.danger}>{lenkeFeil}</T>
        <Button title="Gå til innlogging" onPress={tilInnlogging} />
      </View>
    );
  } else if (!info) {
    innhold = <View style={{ height: 200 }}><Loading label="Sjekker lenken …" /></View>;
  } else {
    innhold = (
      <View style={{ gap: 14 }}>
        <View>
          <Kicker color={colors.accent}>Skjold Bilder</Kicker>
          <T weight="semibold" size={26} style={{ letterSpacing: -0.6, marginTop: 4 }}>{info.harPassord ? 'Lag nytt passord' : 'Lag et passord'}</T>
          <T size={14} color={colors.dim} style={{ marginTop: 6 }}>For <T size={14} mono>{info.epost}</T>. Minst 8 tegn.</T>
        </View>
        <Field label="Nytt passord" icon="lock" value={pw} onChangeText={setPw} placeholder="Minst 8 tegn" secureTextEntry autoComplete="new-password" textContentType="newPassword" autoFocus />
        <Field label="Gjenta passordet" icon="lock" value={pw2} onChangeText={setPw2} placeholder="Samme en gang til" secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={lagre} />
        {error ? <T size={13} color={colors.danger}>{error}</T> : null}
        <Button title="Lagre passordet" onPress={lagre} loading={busy} disabled={!pw || !pw2} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, gap: 28, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        <Wordmark size={24} />
        <View style={{ width: Math.min(width - 32, 460), backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 22 }}>{innhold}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
