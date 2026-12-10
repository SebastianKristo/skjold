import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { Button, Card, Chip, Field, Header, Page, Section, T } from '../../../src/components/ui';
import { useQuery } from '../../../src/hooks';
import { FORMATER, MALER, fotobokFeil, fotobokFilnavn, type FotobokFormat, type FotobokMal, type FotobokValg } from '../../../src/minnerLogikk';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';

/**
 * Fotobok som PDF: velg et album eller et tidsrom, en mal (enkel, kollasj, ett bilde per side), tittel og format.
 * Serveren lager PDF-en. På web lastes den ned; på telefonen åpnes delingsarket (Lagre i Filer, skriv ut, send).
 * `/fotobok?album=<id>` velger albumet på forhånd.
 */
export default function Fotobok() {
  const params = useLocalSearchParams<{ album?: string }>();
  const albums = useQuery(() => api.albums(), []);
  const iÅr = new Date().getFullYear();
  const [valg, setValg] = useState<FotobokValg>({
    kilde: 'album',
    albumId: params.album ?? null,
    fra: `${iÅr - 1}-01-01`,
    til: `${iÅr - 1}-12-31`,
    mal: 'enkel',
    format: 'a4',
    tittel: '',
  });
  const [opptatt, setOpptatt] = useState(false);
  const sett = (p: Partial<FotobokValg>) => setValg((v) => ({ ...v, ...p }));
  const feil = fotobokFeil(valg);
  const albumNavn = albums.data?.find((a) => a.id === valg.albumId)?.name;

  const lag = async () => {
    if (feil) return;
    const url = api.fotobokUrl(valg);
    const navn = fotobokFilnavn(valg.tittel || (valg.kilde === 'album' ? albumNavn : 'Fotobok'));
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = url;
      a.download = navn;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('Fotoboka lages og lastes ned …');
      return;
    }
    setOpptatt(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const FS = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Sharing = require('expo-sharing') as typeof import('expo-sharing');
      toast('Lager fotoboka …');
      // FOREGROUND: bakgrunnsøkten i expo-file-system krasjer på iOS 27 (se backup/engine.ts).
      const res = await FS.downloadAsync(url, `${FS.cacheDirectory}${navn}`, { headers: api.authHeaders, sessionType: FS.FileSystemSessionType.FOREGROUND });
      if (res.status >= 400) {
        let melding = `Serveren svarte ${res.status}.`;
        try { melding = (JSON.parse(await FS.readAsStringAsync(res.uri)) as { error?: string }).error ?? melding; } catch { /* ikke JSON */ }
        throw new Error(melding);
      }
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(res.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Fotobok' });
      else toast('Fotoboka er lagret');
    } catch (e) { toast((e as Error).message || 'Kunne ikke lage fotoboka.'); }
    setOpptatt(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Fotobok" />
      <Page maxWidth={720}>
        <T size={14} color={colors.dim} style={{ lineHeight: 21, marginBottom: 6 }}>
          Lag en PDF av et album eller et tidsrom, klar til å skrive ut eller sende til trykkeriet. Forside med tittel, og høyst 300 bilder.
        </T>
        <Section title="Bilder">
          <Card style={{ padding: 16, gap: 12 }}>
            <View style={st.chips}>
              <Chip label="Fra et album" active={valg.kilde === 'album'} onPress={() => sett({ kilde: 'album' })} />
              <Chip label="Fra et tidsrom" active={valg.kilde === 'tidsrom'} onPress={() => sett({ kilde: 'tidsrom' })} />
            </View>
            {valg.kilde === 'album' ? (
              albums.data?.length ? (
                <View style={st.chips}>
                  {albums.data.map((a) => <Chip key={a.id} label={`${a.name} · ${a.count}`} active={valg.albumId === a.id} onPress={() => sett({ albumId: a.id })} />)}
                </View>
              ) : <T size={12.5} color={colors.faint}>{albums.loading ? 'Henter …' : 'Ingen album ennå.'}</T>
            ) : (
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <View style={{ flex: 1, minWidth: 150 }}><Field label="Fra" icon="calendar" value={valg.fra} onChangeText={(v) => sett({ fra: v })} placeholder="ÅÅÅÅ-MM-DD" autoCorrect={false} /></View>
                <View style={{ flex: 1, minWidth: 150 }}><Field label="Til" icon="calendar" value={valg.til} onChangeText={(v) => sett({ til: v })} placeholder="ÅÅÅÅ-MM-DD" autoCorrect={false} /></View>
              </View>
            )}
          </Card>
        </Section>
        <Section title="Mal">
          <Card style={{ padding: 16, gap: 10 }}>
            <View style={st.maler}>
              {MALER.map((m) => <Mal key={m.id} id={m.id} navn={m.navn} om={m.om} valgt={valg.mal === m.id} onPress={() => sett({ mal: m.id })} format={valg.format} />)}
            </View>
            <View style={st.chips}>
              {FORMATER.map((f) => <Chip key={f.id} label={f.navn} active={valg.format === f.id} onPress={() => sett({ format: f.id as FotobokFormat })} />)}
            </View>
          </Card>
        </Section>
        <Section title="Forside">
          <Card style={{ padding: 16, gap: 12 }}>
            <Field icon="edit" value={valg.tittel} onChangeText={(v) => sett({ tittel: v })} placeholder={valg.kilde === 'album' ? albumNavn ?? 'Tittel' : 'Tittel (ellers tidsrommet)'} maxLength={120} accessibilityLabel="Tittel" />
          </Card>
        </Section>
        {feil ? <T size={13} color={colors.dim} style={{ marginTop: 12 }}>{feil}</T> : null}
        <Button title={Platform.OS === 'web' ? 'Last ned PDF' : 'Lag PDF'} icon={Platform.OS === 'web' ? 'download' : 'share'} loading={opptatt} disabled={Boolean(feil)} onPress={() => void lag()} style={{ marginTop: 16 }} />
      </Page>
    </View>
  );
}

/** Et lite bilde av malen: rutene slik de blir på siden. */
function Mal({ id, navn, om, valgt, onPress, format }: { id: FotobokMal; navn: string; om: string; valgt: boolean; onPress: () => void; format: FotobokFormat }) {
  const ruter = id === 'kollasj' ? (format === 'a4' ? 6 : 4) : id === 'enkel' && format === 'a4' ? 2 : 1;
  const høyde = format === 'a4' ? 84 : 60;
  return (
    <View style={{ width: 150, gap: 6 }}>
      <Chip label={navn} active={valgt} onPress={onPress} />
      <View style={[st.side, { height: høyde }, valgt && { borderColor: colors.accent }]} accessibilityLabel={`${navn}: ${om}`}>
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
          {Array.from({ length: ruter }, (_, i) => (
            <View key={i} style={{ width: ruter >= 4 ? '47%' : '100%', flexGrow: 1, backgroundColor: valgt ? colors.accentSoft : colors.card3, borderRadius: 2 }} />
          ))}
        </View>
      </View>
      <T size={11.5} color={colors.faint}>{om}</T>
    </View>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  maler: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  side: { width: 60, padding: 5, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card2 },
});
