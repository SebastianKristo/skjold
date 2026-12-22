import { useState } from 'react';
import { choose } from '../../../../src/components/Dialog';
import { colors } from '../../../../src/theme';
import { Platform, TextInput, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { ipadOppsettMulig, useFold, useMarg, useSidebarLayout, useSidepanelPlass } from '../../../../src/components/layout';
import { FaceAvatar } from '../../../../src/components/SkjoldRing';
import { PersonCircle } from '../../../../src/components/Tiles';
import { Chip, IconButton, Empty, ErrorView, Header, Loading, Page } from '../../../../src/components/ui';
import { plural } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';

/** Personer: alle ansiktene serveren har kjent igjen. Trykk for å gi navn, slå sammen eller skjule. */
export default function People() {
  const q = useQuery(() => api.people(), []);
  // ?skjulte=1 (fra Innstillinger → Personvern) viser de skjulte personene.
  const { skjulte } = useLocalSearchParams<{ skjulte?: string }>();
  const [hidden, setHidden] = useState(skjulte === '1');
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const marg = useMarg();
  // Bredden innenfor margen (samme som overskriften). iPad: sidepanelet sier selv hvor mye plass det tar.
  // Web og Android: den faste sidemenyen (300) og kortet rundt innholdet.
  const ipad = ipadOppsettMulig && sidebar;
  const avail = Math.min((plass || ipadOppsettMulig ? width - plass : sidebar ? width - 310 : width) - 2 * marg, ipad || Platform.OS === 'web' ? width : 1100);
  const fold = useFold();
  const ios = Platform.OS === 'ios' && !sidebar;
  const [uten, bytt] = useState(false);
  const [tekst, skriv] = useState('');
  const size = ios ? Math.floor((avail - 16) / 3) : fold ? 84 : avail < 400 ? 84 : 104;
  const cols = ios ? 3 : fold ? Math.max(4, Math.floor(avail / 128)) : Math.max(3, Math.floor(avail / (size + 22)));
  // Ansiktet er `size` bredt i en rute som er 8 bredere. Raden trekkes 4 ut på hver side, så det første og siste
  // ansiktet står kant i kant med margen, og luften mellom rutene fordeles likt.
  const rute = size + 8;
  const mellom = cols > 1 ? Math.max(0, Math.floor((avail + 8 - cols * rute) / (cols - 1))) : 0;
  const alle = (q.data ?? []).filter((p) => Boolean(p.isHidden) === hidden);
  const synlige = (q.data ?? []).filter(p => !p.isHidden);
  const named = synlige.filter(p => p.name).length;
  const list = !fold ? alle : alle.filter(p => (hidden || (tekst.trim() ? !!p.name : !!p.name !== uten)) && (p.name || '').toLowerCase().includes(tekst.trim().toLowerCase()));
  const meny = async () => {
    const svar = await choose('Personer', [{ label: hidden ? 'Vis alle personer' : 'Vis skjulte personer', value: 'skjulte', icon: 'eyeOff' }]);
    if (svar) setHidden(!hidden);
  };

  if (Platform.OS === 'web') return <section className="m3 bside">
    <div className="line"><h1>{hidden ? 'Skjulte personer' : 'Personer'}</h1>
      <button title={hidden ? 'Vis personer' : 'Skjulte personer'} onClick={() => setHidden(!hidden)}><i>{hidden ? 'visibility' : 'visibility_off'}</i></button>
    </div>
    {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !list.length ?
      <p>{hidden ? 'Ingen skjulte personer' : 'Ingen personer ennå'}</p> :
      <div className="people">{list.map(p => <button key={p.id} onClick={() => router.push(`/personer/${encodeURIComponent(p.id)}` as never)}>
        <FaceAvatar personId={p.id} size={120} />{p.name || 'Uten navn'}
      </button>)}</div>}
  </section>;
  return (
    <View style={{ flex: 1 }}>
      {ios ? <Header sentrert back title={hidden ? 'Skjulte personer' : 'Personer'} right={<IconButton icon="more" label="Flere valg" onPress={meny} />} /> : fold ? <>
        <Header back title="Personer" />
        <View style={{ paddingHorizontal: marg, gap: 12, paddingBottom: 18 }}>
          <TextInput value={tekst} onChangeText={skriv} placeholder="Søk etter personer" placeholderTextColor={colors.dim} style={{ backgroundColor: colors.card2, borderRadius: 28, height: 50, paddingHorizontal: 20, color: colors.text }} />
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {['Med navn · ' + named, 'Uten navn · ' + (synlige.length - named), 'Skjulte'].map((label, j) =>
              <Chip key={j} tonal label={label} active={hidden ? j === 2 : j === Number(uten)} onPress={() => { skriv(''); setHidden(j === 2); bytt(j === 1); }} />)}
          </View>
        </View>
      </> : <Header back title="Personer" kicker={q.data ? `${plural(named, 'med navn', 'med navn')} · ${list.length - named} uten` : undefined} right={<Chip label="Skjulte" icon="eyeOff" active={hidden} onPress={() => setHidden((v) => !v)} onClear={() => setHidden(false)} />} />}
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !list.length ? (
        <Empty icon="people" title={fold && tekst ? "Ingen treff" : hidden ? 'Ingen skjulte personer' : 'Ingen personer ennå'} text={hidden ? undefined : 'Når serveren har funnet ansikter i bildene, samles de her.'} />
      ) : (
        <Page maxWidth={ipad ? width : 1132}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, columnGap: mellom, marginHorizontal: -4, justifyContent: 'flex-start' }}>
            {list.map((p) => (
              <View key={p.id} style={{ width: rute, alignItems: 'center' }}>
                <PersonCircle enkel={ios} person={p} size={size} onPress={() => router.push(`/personer/${encodeURIComponent(p.id)}` as never)} />
              </View>
            ))}
          </View>
        </Page>
      )}
    </View>
  );
}
