import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { api } from '../../../../src/api';
import { Icon } from '../../../../src/components/Icon';
import { Qr } from '../../../../src/components/Qr';
import { Button, Card, Field, Header, Kicker, Loading, Page, T } from '../../../../src/components/ui';
import { useInterval } from '../../../../src/hooks';
import { toast } from '../../../../src/store';
import { colors, fonts } from '../../../../src/theme';
import type { CloudPair } from '../../../../src/types';

/**
 * Skjold Cloud. To måter å koble til:
 * - Med nøkkel: lim inn koblingsnøkkelen fra Skjold Cloud (eller sett SKJOLD_CLOUD_KEY). Serveren kobler seg til selv.
 * - Med kode: serveren ber Skjold-hjem om en kode, og du godkjenner på /koble (eller skanner QR-koden).
 * Begge gir «Logg inn med Skjold», en flis i Skjold Cloud og eventuelt en Skjold-adresse.
 */
const TUNNEL: Record<string, string> = {
  running: 'Tunnelen kjører',
  restarting: 'Tunnelen startes på nytt',
  missing: 'cloudflared mangler på serveren',
  off: 'Ingen tunnel',
};

function when(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function CloudPairing() {
  const [p, setP] = useState<CloudPair | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => api.cloudPairStatus().then((x) => { setP(x); setErr(null); }).catch((e: Error) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  const waiting = p?.status === 'pending' || p?.autoState === 'pairing' || p?.autoState === 'waiting';
  useInterval(load, waiting ? 3000 : null);

  const start = async () => {
    setBusy(true);
    try { setP(await api.cloudPairStart()); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  const saveKey = async () => {
    if (!key.trim()) return;
    setSaving(true);
    try {
      const r = await api.cloudSetKey(key.trim());
      setP(r);
      setKey('');
      toast(r.status === 'paired' ? 'Koblet til Skjold Cloud' : r.autoState === 'invalid_key' ? 'Skjold Cloud godtok ikke nøkkelen' : r.message ?? 'Nøkkelen er lagret');
    } catch (e) { toast((e as Error).message); } finally { setSaving(false); }
  };

  const disconnect = async () => {
    try { setP(await api.cloudDisconnect()); toast('Koblet fra Skjold Cloud'); } catch (e) { toast((e as Error).message); }
  };

  const link = p?.verificationUriComplete ?? p?.verificationUri ?? null;
  const paired = p?.status === 'paired';

  const keyCard = (
    <Card style={{ padding: 20, gap: 12 }}>
      <Kicker>Koblingsnøkkel</Kicker>
      <T size={14} color={colors.dim} style={{ lineHeight: 20 }}>
        {paired
          ? 'Serveren er koblet. En ny nøkkel brukes bare hvis du kobler fra og vil koble til igjen.'
          : 'Lag en koblingsnøkkel i Skjold Cloud og lim den inn her. Da kobler serveren seg til av seg selv. Du kan også sette SKJOLD_CLOUD_KEY.'}
      </T>
      {p?.envKey ? <T size={12} color={colors.faint}>SKJOLD_CLOUD_KEY er satt på serveren.</T> : null}
      {p?.keySaved ? <T size={12} color={colors.faint}>En nøkkel er lagret fra appen.</T> : null}
      <Field
        placeholder="skk_…"
        value={key}
        onChangeText={setKey}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        icon="lock"
        onSubmitEditing={() => void saveKey()}
      />
      <Button title="Lagre nøkkelen" icon="cloud" onPress={() => void saveKey()} loading={saving} disabled={!key.trim()} variant={paired ? 'secondary' : 'primary'} />
    </Card>
  );

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Skjold Cloud" />
      <Page maxWidth={640}>
        {!p && !err ? <Loading /> : (
          <View style={{ gap: 16 }}>
            <Card style={{ padding: 22, gap: 14, alignItems: 'center' }}>
              {paired ? (
                <>
                  <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(127,201,143,0.15)', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="check" size={28} color={colors.ok} strokeWidth={2.4} />
                  </View>
                  <T weight="semibold" size={18}>{p.auto ? 'Koblet automatisk' : 'Koblet til Skjold Cloud'}</T>
                  <T size={14} color={colors.dim} style={{ textAlign: 'center', lineHeight: 20 }}>
                    «Logg inn med Skjold» er slått på, og serveren vises i Skjold Cloud.
                  </T>
                  <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 4 }}>
                    {p.account?.email ? <InfoLine label="Konto" value={p.account.name ? `${p.account.name} (${p.account.email})` : p.account.email} /> : null}
                    <InfoLine label="Adresse" value={p.remoteUrl ?? (p.remoteError ? `Ingen (${p.remoteError})` : 'Ingen Skjold-adresse')} link={p.remoteUrl ?? undefined} />
                    {p.remoteUrl ? <InfoLine label="Tunnel" value={TUNNEL[p.tunnel ?? 'off'] ?? p.tunnel ?? ''} warn={p.tunnel !== 'running'} /> : null}
                    {p.pairedAt ? <InfoLine label="Koblet" value={when(p.pairedAt)} /> : null}
                    {p.lastSyncAt ? <InfoLine label="Brukere synket" value={when(p.lastSyncAt)} /> : null}
                  </View>
                  <Button title="Koble fra" variant="secondary" small icon="close" onPress={() => void disconnect()} />
                </>
              ) : p?.status === 'pending' && p.userCode ? (
                <>
                  <T weight="semibold" size={18}>Godkjenn i Skjold Cloud</T>
                  <T size={14} color={colors.dim} style={{ textAlign: 'center', lineHeight: 20 }}>Skann koden med telefonen, eller åpne {p.verificationUri?.replace(/^https?:\/\//, '') ?? 'koble-siden'} og skriv inn koden.</T>
                  {link ? <Qr value={link} size={200} /> : null}
                  <T style={{ fontFamily: fonts.monoMedium, fontSize: 30, letterSpacing: 4, color: colors.accent }} selectable>{p.userCode}</T>
                  {link ? (
                    <Pressable onPress={() => void Linking.openURL(link)} accessibilityRole="link">
                      <T size={13} color={colors.accent}>Åpne koble-siden</T>
                    </Pressable>
                  ) : null}
                  <T size={12} color={colors.faint}>Venter på godkjenning …</T>
                </>
              ) : (
                <>
                  <Icon name="cloud" size={36} color={colors.accent} />
                  <T weight="semibold" size={18}>Koble til Skjold Cloud</T>
                  <T size={14} color={colors.dim} style={{ textAlign: 'center', lineHeight: 20 }}>
                    Da kan du og de du deler med logge inn med Skjold-kontoen, og serveren dukker opp i Skjold Cloud.
                  </T>
                  {p?.autoState === 'pairing' ? <T size={13} color={colors.dim}>Kobler til …</T> : null}
                  {p?.message ? <T size={13} color={p.autoState === 'waiting' ? colors.dim : colors.danger} style={{ textAlign: 'center' }}>{p.message}</T> : null}
                  {p?.status === 'expired' || p?.status === 'denied' ? <T size={13} color={colors.danger}>{p.status === 'expired' ? 'Koden gikk ut. Lag en ny.' : 'Koblingen ble avvist.'}</T> : null}
                  {err ? <T size={13} color={colors.danger}>{err}</T> : null}
                  <Button title="Koble til med kode" icon="qr" variant="secondary" onPress={start} loading={busy} />
                </>
              )}
            </Card>
            {keyCard}
          </View>
        )}
      </Page>
    </View>
  );
}

function InfoLine({ label, value, link, warn }: { label: string; value: string; link?: string; warn?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'baseline' }}>
      <T mono size={11} color={colors.faint} style={{ width: 110, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</T>
      {link ? (
        <Pressable onPress={() => void Linking.openURL(link)} style={{ flex: 1 }} accessibilityRole="link">
          <T size={14} color={colors.accent} selectable>{value}</T>
        </Pressable>
      ) : (
        <T size={14} color={warn ? colors.danger : colors.text} style={{ flex: 1 }} selectable>{value}</T>
      )}
    </View>
  );
}
