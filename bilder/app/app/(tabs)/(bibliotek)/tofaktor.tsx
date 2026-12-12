import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, Card, Field, Header, Page, Section, T } from '../../../src/components/ui';
import { confirm, prompt } from '../../../src/components/Dialog';
import { Qr } from '../../../src/components/Qr';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';
import { grupper, nyeReservekoder, slaaAvTofaktor, slaaPaaTofaktor, startTofaktor, tofaktorStatus } from '../../../src/tofaktor';

/**
 * Tofaktor med kode: innlogging med e-post og passord ber i tillegg om en kode fra en autentiseringsapp (f.eks.
 * Passord-appen på iPhone, 1Password eller Google Authenticator). Oppsett med QR-kode, og reservekoder.
 */
export default function Tofaktor() {
  const st = useQuery(() => tofaktorStatus(), []);
  const [oppsett, setOppsett] = useState<{ secret: string; uri: string } | null>(null);
  const [kode, setKode] = useState('');
  const [koder, setKoder] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  /** Kode fra appen, eller passordet hvis brukeren heller vil det. */
  const bevis = async (hva: string): Promise<{ code: string } | { password: string } | null> => {
    const v = await prompt(hva, { text: 'Skriv koden fra autentiseringsappen, en reservekode eller passordet ditt.', ok: 'Fortsett', placeholder: 'Kode eller passord', secure: true });
    if (!v) return null;
    return /^\d{6}$/.test(v.replace(/\s/g, '')) || /^[a-z0-9]{4}-?[a-z0-9]{4}$/i.test(v.trim()) ? { code: v } : { password: v };
  };

  const start = async () => {
    const pw = await prompt('Skriv passordet ditt', { text: 'For å slå på tofaktor.', ok: 'Fortsett', placeholder: 'Passord', secure: true });
    if (!pw) return;
    try { setOppsett(await startTofaktor(pw)); setKode(''); } catch (e) { toast((e as Error).message); }
  };

  const bekreft = async () => {
    setBusy(true);
    try {
      setKoder(await slaaPaaTofaktor(kode));
      setOppsett(null);
      st.reload();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  const av = async () => {
    if (!(await confirm('Slå av tofaktor?', 'Da holder det med passordet for å logge inn.', { ok: 'Slå av', danger: true }))) return;
    const b = await bevis('Slå av tofaktor');
    if (!b) return;
    try { await slaaAvTofaktor(b); setKoder(null); toast('Tofaktor er av'); st.reload(); } catch (e) { toast((e as Error).message); }
  };

  const nye = async () => {
    const b = await bevis('Nye reservekoder');
    if (!b) return;
    try { setKoder(await nyeReservekoder(b)); st.reload(); } catch (e) { toast((e as Error).message); }
  };

  const kopier = async (s: string, hva: string) => {
    try { await Clipboard.setStringAsync(s); toast(`${hva} er kopiert`); } catch { /* ikke tilgjengelig */ }
  };

  const s = st.data;
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Tofaktor" />
      <Page maxWidth={640}>
        <T size={14} color={colors.dim} style={{ lineHeight: 21, marginBottom: 6 }}>
          Når tofaktor er på, ber innloggingen med e-post og passord også om en kode fra en autentiseringsapp på telefonen.
          «Logg inn med Skjold» har sin egen tofaktor i Skjold Cloud.
        </T>

        {koder ? (
          <Section title="Reservekoder">
            <Card style={{ padding: 16, gap: 10 }}>
              <T size={14} style={{ lineHeight: 20 }}>Ta vare på disse. Hver kode virker én gang, hvis du mister telefonen. De vises bare nå.</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {koder.map((k) => <T key={k} mono size={15} selectable style={{ width: 110 }}>{k}</T>)}
              </View>
              <Button title="Kopier kodene" icon="copy" variant="secondary" small onPress={() => void kopier(koder.join('\n'), 'Reservekodene')} />
            </Card>
          </Section>
        ) : null}

        {!s ? (
          <Card style={{ padding: 16 }}><T color={colors.dim}>{st.error ?? 'Henter …'}</T></Card>
        ) : !s.hasPassword ? (
          <Card style={{ padding: 16 }}><T color={colors.dim}>Du logger inn med Skjold. Tofaktor styres i Skjold Cloud.</T></Card>
        ) : s.enabled ? (
          <Section title="På">
            <Card style={{ padding: 16, gap: 12 }}>
              <T size={15} weight="semibold">Tofaktor er på</T>
              <T size={13} color={colors.dim}>{s.recoveryLeft} reservekoder igjen.</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Button title="Nye reservekoder" icon="refresh" variant="secondary" small onPress={() => void nye()} />
                <Button title="Slå av" icon="close" variant="danger" small onPress={() => void av()} />
              </View>
            </Card>
          </Section>
        ) : oppsett ? (
          <Section title="Skann QR-koden">
            <Card style={{ padding: 16, gap: 14, alignItems: 'center' }}>
              <Qr value={oppsett.uri} size={200} />
              <T size={13} color={colors.dim} style={{ textAlign: 'center' }}>Eller skriv inn nøkkelen:</T>
              <T mono size={15} selectable style={{ textAlign: 'center' }}>{grupper(oppsett.secret)}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                <Button title="Kopier nøkkelen" icon="copy" variant="secondary" small onPress={() => void kopier(oppsett.secret, 'Nøkkelen')} />
                {Platform.OS !== 'web' ? <Button title="Åpne i autentiseringsappen" icon="lock" variant="secondary" small onPress={() => void Linking.openURL(oppsett.uri).catch(() => toast('Fant ingen app som kan åpne den'))} /> : null}
              </View>
              <View style={{ alignSelf: 'stretch' }}>
                <Field label="Koden fra appen" icon="lock" value={kode} onChangeText={setKode} placeholder="123456" keyboardType="number-pad"
                  autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={7} onSubmitEditing={() => void bekreft()} />
              </View>
              <Button title="Slå på tofaktor" icon="lock" loading={busy} disabled={kode.replace(/\s/g, '').length !== 6} onPress={() => void bekreft()} style={{ alignSelf: 'stretch' }} />
            </Card>
          </Section>
        ) : (
          <Section title="Av">
            <Card style={{ padding: 16, gap: 12 }}>
              <T size={14} style={{ lineHeight: 20 }}>Du trenger en autentiseringsapp. Passord-appen på iPhone og Mac kan lage koder selv.</T>
              <Button title="Slå på tofaktor" icon="lock" onPress={() => void start()} />
            </Card>
          </Section>
        )}
      </Page>
    </View>
  );
}
