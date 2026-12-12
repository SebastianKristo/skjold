import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../src/api';
import { useSidebarLayout } from '../../../src/components/layout';
import { Button, Card, Field, Header, Page, Section, T, Toggle } from '../../../src/components/ui';
import type { KobleInfo } from '../../../src/core/types';
import { ErDetDeg, hentGodkjenn, useGodkjenn } from '../../../src/godkjenn';
import { loginWithSkjold } from '../../../src/skjoldLogin';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';
import { SkjoldLoginKnapp } from '../../../src/components/SkjoldLoginKnapp';

/** «Godkjenn innlogging»: det som venter på Skjold-kontoen, og «Skriv inn kode» for å koble til en server. */
export default function Godkjenn() {
  const wide = useSidebarLayout();
  const s = useGodkjenn();
  useEffect(() => { void hentGodkjenn(); }, []);
  const nyInnlogging = async () => {
    try { if ((await loginWithSkjold(api.serverUrl)) === 'ok') void hentGodkjenn(); } catch (e) { toast(e instanceof Error ? e.message : 'Innloggingen virket ikke'); }
  };
  return (
    <View style={{ flex: 1 }}>
      <Header title="Godkjenn innlogging" back={!wide} />
      <Page maxWidth={640}>
        <T size={14} color={colors.dim} style={{ lineHeight: 21, marginBottom: 6 }}>
          Når du logger inn på Skjold-kontoen på en ny enhet, spør vi her: «Er det deg?». Trykk tallet som vises på den nye enheten.
        </T>
        {s?.trengerNyInnlogging ? (
          <Card style={{ padding: 16, gap: 12 }}>
            <T size={15} weight="semibold">{s.tilgjengelig ? 'Logg inn med Skjold på nytt for å godkjenne fra denne enheten.' : '«Logg inn med Skjold» er ikke satt opp på serveren.'}</T>
            <T size={13} color={colors.dim}>Godkjenning krever at du logget inn i Skjold Drive med Skjold-kontoen, etter at serveren fikk støtte for det.</T>
            {s.tilgjengelig ? <SkjoldLoginKnapp onPress={() => void nyInnlogging()} /> : null}
          </Card>
        ) : (
          <Section title="Venter på svar">
            {!s ? <Card style={{ padding: 16 }}><T color={colors.dim}>Henter …</T></Card>
              : s.ventende.length ? s.ventende.map((f) => <Card key={f.rid} style={{ padding: 18, marginBottom: 10 }}><ErDetDeg f={f} compact /></Card>)
              : <Card style={{ padding: 16 }}><T color={colors.dim}>Ingen venter nå.</T></Card>}
          </Section>
        )}
        {s && !s.trengerNyInnlogging ? <SkrivKode /> : null}
      </Page>
    </View>
  );
}

const rens = (x: string) => {
  const t = x.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return t.length > 4 ? `${t.slice(0, 4)}-${t.slice(4)}` : t;
};

/** Koden en server viser (f.eks. Skjold Media under Innstillinger). Samme som /koble i Skjold Cloud. */
function SkrivKode() {
  const [kode, setKode] = useState('');
  const [info, setInfo] = useState<KobleInfo | null>(null);
  const [fjern, setFjern] = useState(true);
  const [opptatt, setOpptatt] = useState(false);
  const sjekk = async () => {
    setOpptatt(true);
    try { setInfo(await api.client.kobleInfo(kode)); } catch (e) { toast(e instanceof Error ? e.message : 'Noe gikk galt'); }
    setOpptatt(false);
  };
  const svar = async (ja: boolean) => {
    if (!info) return;
    setOpptatt(true);
    try {
      const r = await api.client.koble(info.kode, ja, info.fjerntilgang && !fjern ? false : undefined);
      toast(r.status === 'koblet' ? `«${r.navn}» er koblet til` : `«${r.navn}» ble ikke koblet til`);
      setInfo(null);
      setKode('');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Noe gikk galt');
    }
    setOpptatt(false);
  };
  return (
    <Section title="Skriv inn kode">
      <Card style={{ padding: 16, gap: 12 }}>
        {!info ? (
          <>
            <T size={13.5} color={colors.dim}>Koble en server til Skjold-kontoen med koden den viser.</T>
            <Field icon="qr" value={kode} onChangeText={(v) => setKode(rens(v))} placeholder="XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} maxLength={9}
              returnKeyType="go" onSubmitEditing={() => kode.length === 9 && void sjekk()} accessibilityLabel="Kode" />
            <Button title="Fortsett" disabled={kode.length !== 9} loading={opptatt} onPress={() => void sjekk()} />
          </>
        ) : (
          <>
            <T size={16} weight="semibold">Koble «{info.navn}» til kontoen din?</T>
            <T size={13} color={colors.dim}>{info.type}{info.versjon ? ` ${info.versjon}` : ''}{info.fra ? ` · ba om koden fra ${info.fra}` : ''}</T>
            {info.adresser.map((a) => <T key={a} size={12.5} mono color={colors.dim}>{a}</T>)}
            <T size={12.5} color={colors.dim}>Serveren får en egen nøkkel{info.innlogging ? ', du kan logge inn på den med Skjold-kontoen,' : ''} og vises i Skjold Cloud. Koble bare til servere du kjenner.</T>
            {info.fjerntilgang ? <Toggle value={fjern} onChange={setFjern} label="Slå på fjerntilgang" /> : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Avvis" variant="secondary" disabled={opptatt} onPress={() => void svar(false)} style={{ flex: 1 }} />
              <Button title="Koble til" loading={opptatt} onPress={() => void svar(true)} style={{ flex: 1 }} />
            </View>
          </>
        )}
      </Card>
    </Section>
  );
}
