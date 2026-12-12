import { useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { api } from '../../api';
import { rescanOffline } from '../../adminImmich';
import { byteTekst, tall, type Oversikt } from '../../adminLogikk';
import { toast } from '../../store';
import { colors } from '../../theme';
import { confirm } from '../Dialog';
import { Button, T } from '../ui';
import { Fakta, Seksjon } from './deler';

/** Lagring i Administrasjon: tallene for hele serveren og små handlinger for vedlikehold. */
export function Lagring({ data, style, onEndret }: { data: Oversikt | undefined; style?: StyleProp<ViewStyle>; onEndret?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const a = data?.assets;

  const kjor = async (id: string, tittel: string, tekst: string, fn: () => Promise<unknown>, ferdig: string) => {
    if (!(await confirm(tittel, tekst, { ok: 'Kjør' }))) return;
    setBusy(id);
    try { await fn(); toast(ferdig); onEndret?.(); } catch (e) { toast((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <Seksjon tittel="Lagring" style={style}
      hjelp="Papirkurven tømmes av seg selv for bilder som har ligget der i 30 dager. Hver bruker har sin egen papirkurv. Det brukerne sletter for godt, ligger noen dager i sikkerhetsbufferen, der du kan legge det tilbake. Bilder fra bibliotekene ligger i mapper du har lagt til, og tar ikke plass i Skjold Bilder.">
      {data ? (
        <Fakta rader={[
          ['Bilder', a ? `${tall(a.images)} bilder · ${tall(a.videos)} videoer` : '–'],
          ['Lastet opp', <T key="b" size={13} mono>{a ? byteTekst(a.bytes) : '–'}</T>],
          ['Papirkurv', a ? `${tall(a.trashed)} ${a.trashed === 1 ? 'fil' : 'filer'}` : '–'],
          ...(a?.library ? [['Fra biblioteker', `${tall(a.library)} filer`] as [string, string]] : []),
          ...(a?.offline ? [['Mangler på disken', <T key="o" size={13} color={colors.danger}>{tall(a.offline)} {a.offline === 1 ? 'fil' : 'filer'}</T>] as [string, ReactNode]] : []),
          ['Disken', data.disk ? <T key="d" size={13}><T size={13} mono>{byteTekst(data.disk.free)}</T> ledig av <T size={13} mono>{byteTekst(data.disk.total)}</T></T> : '–'],
        ]} />
      ) : null}
      <View style={{ height: 1, backgroundColor: colors.line, marginVertical: 16 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button title="Papirkurven" icon="trash" small variant="secondary" onPress={() => router.push('/papirkurv' as never)} />
        <Button title="Sikkerhetsbuffer" icon="restore" small variant="secondary" onPress={() => router.push('/admin/slettet' as never)} />
        <Button title="Miniatyrer på nytt" icon="image" small variant="ghost" loading={busy === 'thumb'}
          onPress={() => void kjor('thumb', 'Lage alle miniatyrene på nytt?', 'Alle bildene og videoene får nye miniatyrer. Det kan ta lang tid.', () => api.runJob('thumbnail', 'all'), 'Miniatyrene lages på nytt')} />
        <Button title="Metadata på nytt" icon="info" small variant="ghost" loading={busy === 'meta'}
          onPress={() => void kjor('meta', 'Lese metadata på nytt?', 'Dato, sted og kamera leses fra filene igjen.', () => api.runJob('metadata', 'all'), 'Metadata leses på nytt')} />
        <Button title="Grupper personer på nytt" icon="people" small variant="ghost" loading={busy === 'pers'}
          onPress={() => void kjor('pers', 'Gruppere personene på nytt?', 'Ansiktene samles til personer på nytt. Navnene blir værende.', () => api.runJob('face-cluster', 'all'), 'Personene grupperes på nytt')} />
        {a?.offline ? (
          <Button title="Let etter manglende filer" icon="search" small variant="ghost" loading={busy === 'off'}
            onPress={() => void kjor('off', 'Lete etter filene igjen?', 'Serveren ser etter filene som mangler, også der Immich-mappa er montert.', () => rescanOffline(), 'Leter etter filene')} />
        ) : null}
      </View>
      {data?.version ? <T size={11.5} mono color={colors.faint} style={{ marginTop: 16 }}>Skjold Bilder {data.version} · bygger på Immich (AGPL-3.0)</T> : null}
    </Seksjon>
  );
}
