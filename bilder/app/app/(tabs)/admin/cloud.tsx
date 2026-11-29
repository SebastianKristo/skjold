import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { api } from '../../../src/api';
import { Icon } from '../../../src/components/Icon';
import { Qr } from '../../../src/components/Qr';
import { Button, Card, Header, Loading, Page, T } from '../../../src/components/ui';
import { useInterval } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { colors, fonts } from '../../../src/theme';
import type { CloudPair } from '../../../src/types';

/**
 * Koble serveren til Skjold Cloud med en kode (som innlogging på TV): serveren ber Skjold-hjem om en kode,
 * du godkjenner på /koble (eller skanner QR-koden), og serveren får sin egen innloggingsapp
 * («Logg inn med Skjold») og en flis i Skjold Cloud.
 */
export default function CloudPairing() {
  const [p, setP] = useState<CloudPair | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = () => api.cloudPairStatus().then((x) => { setP(x); setErr(null); }).catch((e: Error) => setErr(e.message));
  useEffect(() => { void load(); }, []);
  useInterval(load, p?.status === 'pending' ? 3000 : null);

  const start = async () => {
    setBusy(true);
    try { setP(await api.cloudPairStart()); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  const link = p?.verificationUriComplete ?? p?.verificationUri ?? null;

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Skjold Cloud" />
      <Page maxWidth={640}>
        {!p && !err ? <Loading /> : (
          <Card style={{ padding: 22, gap: 16, alignItems: 'center' }}>
            {p?.status === 'paired' ? (
              <>
                <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(127,201,143,0.15)', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="check" size={28} color={colors.ok} strokeWidth={2.4} />
                </View>
                <T weight="semibold" size={18}>Koblet til Skjold Cloud</T>
                <T size={14} color={colors.dim} style={{ textAlign: 'center' }}>
                  {p.account?.email ? `Eier: ${p.account.name ? `${p.account.name} (${p.account.email})` : p.account.email}. ` : ''}«Logg inn med Skjold» er slått på, og serveren vises i Skjold Cloud.
                </T>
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
                  Da kan du og de du deler med logge inn med Skjold-kontoen, og serveren dukker opp i Skjold Cloud. Ingen nøkler å kopiere.
                </T>
                {p?.status === 'expired' || p?.status === 'denied' ? <T size={13} color={colors.danger}>{p.status === 'expired' ? 'Koden gikk ut. Lag en ny.' : 'Koblingen ble avvist.'}</T> : null}
                {err ? <T size={13} color={colors.danger}>{err}</T> : null}
                <Button title="Lag en kode" icon="qr" onPress={start} loading={busy} />
              </>
            )}
          </Card>
        )}
      </Page>
    </View>
  );
}
