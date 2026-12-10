import { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '../../../src/api';
import { confirm, prompt } from '../../../src/components/Dialog';
import { Qr } from '../../../src/components/Qr';
import { AssetImage } from '../../../src/components/Thumb';
import { Button, Card, Chip, Empty, ErrorView, Header, IconButton, Loading, Page, Section, T, Toggle } from '../../../src/components/ui';
import { ago } from '../../../src/format';
import { useQuery } from '../../../src/hooks';
import { skjermsparerAdresse, type Skjermsparer } from '../../../src/minnerLogikk';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';

const INTERVALL = [10, 15, 30, 60];

/**
 * «På denne dagen» som skjermsparer på Skjold-enhetene og TV-en. Hver enhet har sin egen adresse med nøkkel, og egne
 * valg: album, personer og om private album skal skjules. Se bilder/docs/KONTRAKT.md («Minner og deling»).
 */
export default function Skjermsparere() {
  const q = useQuery(() => api.skjermsparere(), []);
  const albums = useQuery(() => api.albums(), []);
  const people = useQuery(() => api.people(), []);
  // Adressen med nøkkel vises bare rett etter at den er laget (serveren lagrer den ikke).
  const [nye, setNye] = useState<Record<string, string>>({});

  const lag = async () => {
    const navn = await prompt('Ny skjermsparer', { text: 'Gi enheten et navn, f.eks. «Stua» eller «TV-en».', placeholder: 'Stua', ok: 'Lag' });
    if (navn === null) return;
    try {
      const r = await api.lagSkjermsparer({ name: navn.trim() || 'Skjermsparer' });
      if (r.side) setNye((n) => ({ ...n, [r.id]: r.side! }));
      q.reload();
    } catch (e) { toast((e as Error).message); }
  };

  const egneAlbum = (albums.data ?? []).filter((a) => (a.role ?? 'owner') === 'owner');
  const navngitte = (people.data ?? []).filter((p) => p.name?.trim() && !p.isHidden);

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Skjermsparer" right={<IconButton icon="plus" label="Ny skjermsparer" onPress={() => void lag()} />} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : (
        <Page maxWidth={760}>
          <T size={14} color={colors.dim} style={{ lineHeight: 21, marginBottom: 6 }}>
            «På denne dagen» viser bilder fra samme dag tidligere år på Skjold-enhetene og TV-en, med tekst som «For 3 år siden · Hytta».
            Er det få bilder fra dagen, vises favoritter og nylige bilder.
          </T>
          {!q.data?.length ? (
            <Empty icon="slideshow" title="Ingen skjermsparere ennå" text="Lag en for hver enhet eller TV som skal vise minnene.">
              <Button title="Lag skjermsparer" icon="plus" onPress={() => void lag()} />
            </Empty>
          ) : q.data.map((sp) => (
            <Enhet key={sp.id} sp={sp} side={nye[sp.id]} album={egneAlbum} personer={navngitte}
              onSide={(side) => setNye((n) => ({ ...n, [sp.id]: side }))} onEndret={q.reload} />
          ))}
          {egneAlbum.length ? (
            <Section title="Private album">
              <Card style={{ padding: 16, gap: 10 }}>
                <T size={13} color={colors.dim}>Bilder i et privat album vises aldri på skjermspareren når «Skjul private album» er på.</T>
                <View style={st.chips}>
                  {egneAlbum.map((a) => (
                    <Chip key={a.id} label={a.name} active={a.isPrivate} onPress={() => void api.settAlbumPrivat(a.id, !a.isPrivate).then(albums.reload, (e: Error) => toast(e.message))} />
                  ))}
                </View>
              </Card>
            </Section>
          ) : null}
        </Page>
      )}
    </View>
  );
}

function Enhet({ sp, side, album, personer, onSide, onEndret }: {
  sp: Skjermsparer;
  side?: string;
  album: { id: string; name: string }[];
  personer: { id: string; name?: string | null }[];
  onSide: (side: string) => void;
  onEndret: () => void;
}) {
  const bilder = useQuery(() => api.skjermsparerBilder(sp.id), [sp.id, sp.albumIds.join(), sp.personIds.join(), sp.skjulPrivate]);
  const endre = async (patch: Parameters<typeof api.endreSkjermsparer>[1]) => {
    try { await api.endreSkjermsparer(sp.id, patch); onEndret(); } catch (e) { toast((e as Error).message); }
  };
  const bytt = (liste: string[], id: string) => (liste.includes(id) ? liste.filter((x) => x !== id) : [...liste, id]);
  const nyNokkel = async () => {
    if (side === undefined && !(await confirm('Lage ny adresse?', 'Den gamle adressen slutter å virke. Enheten må få den nye.', { ok: 'Lag ny' }))) return;
    try { const r = await api.nySkjermsparerNokkel(sp.id); if (r.side) onSide(r.side); } catch (e) { toast((e as Error).message); }
  };
  const slett = async () => {
    if (!(await confirm(`Slette «${sp.navn}»?`, 'Enheten slutter å vise bilder.', { ok: 'Slett', danger: true }))) return;
    try { await api.slettSkjermsparer(sp.id); onEndret(); } catch (e) { toast((e as Error).message); }
  };
  const adresse = side ? skjermsparerAdresse(api.serverUrl, side) : null;
  const kopier = async () => {
    if (!adresse) return;
    try {
      if (Platform.OS === 'web') await navigator.clipboard.writeText(adresse);
      else {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const Clip = require('expo-clipboard') as typeof import('expo-clipboard');
        await Clip.setStringAsync(adresse);
      }
      toast('Adressen er kopiert');
    } catch { toast('Kunne ikke kopiere adressen.'); }
  };

  return (
    <Section title={sp.navn} action="Slett" onAction={() => void slett()}>
      <Card style={{ padding: 16, gap: 14 }}>
        {bilder.data?.length ? (
          <View style={{ gap: 8 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {bilder.data.slice(0, 12).map((b) => (
                <View key={b.id} style={st.forhånd} accessibilityLabel={b.tekst}><AssetImage id={b.id} /></View>
              ))}
            </ScrollView>
            <T size={13} color={colors.dim}>{bilder.data[0].tekst || 'Minner'} · {bilder.data.length} bilder i dag</T>
          </View>
        ) : <T size={13} color={colors.dim}>{bilder.loading ? 'Henter …' : 'Ingen bilder passer valgene.'}</T>}

        <View style={{ gap: 8 }}>
          <T size={13} weight="semibold">Album</T>
          {album.length ? (
            <View style={st.chips}>
              {album.map((a) => <Chip key={a.id} label={a.name} active={sp.albumIds.includes(a.id)} onPress={() => void endre({ album_ids: bytt(sp.albumIds, a.id) })} />)}
            </View>
          ) : <T size={12.5} color={colors.faint}>Ingen album.</T>}
          <T size={13} weight="semibold" style={{ marginTop: 4 }}>Personer</T>
          {personer.length ? (
            <View style={st.chips}>
              {personer.map((p) => <Chip key={p.id} label={p.name!} active={sp.personIds.includes(p.id)} onPress={() => void endre({ person_ids: bytt(sp.personIds, p.id) })} />)}
            </View>
          ) : <T size={12.5} color={colors.faint}>Gi personene navn under Personer for å velge dem her.</T>}
          <T size={12} color={colors.faint}>Ingen valgt: hele biblioteket. Ellers bilder i albumene eller med personene.</T>
        </View>

        <View style={st.rad}>
          <T size={14} style={{ flex: 1 }}>Skjul private album</T>
          <Toggle value={sp.skjulPrivate} onChange={(v) => void endre({ skjul_private: v })} label="Skjul private album" />
        </View>
        <View style={{ gap: 8 }}>
          <T size={13} weight="semibold">Bytt bilde hvert</T>
          <View style={st.chips}>
            {INTERVALL.map((s) => <Chip key={s} label={s < 60 ? `${s} s` : '1 min'} active={sp.intervallS === s} onPress={() => void endre({ intervall_s: s })} />)}
          </View>
        </View>

        {adresse ? (
          <View style={st.adresse}>
            <Qr value={adresse} size={150} />
            <View style={{ flex: 1, minWidth: 200, gap: 8 }}>
              <T size={13} weight="semibold">Åpne denne adressen på TV-en eller enheten</T>
              <T size={12} mono color={colors.dim} selectable numberOfLines={4}>{adresse}</T>
              <T size={12} color={colors.faint}>Adressen vises bare nå. Den inneholder nøkkelen, så del den bare med enhetene.</T>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Button small title="Kopier" icon="copy" variant="secondary" onPress={() => void kopier()} />
                <Button small title="Åpne" icon="slideshow" variant="secondary" onPress={() => void Linking.openURL(adresse)} />
              </View>
            </View>
          </View>
        ) : (
          <View style={st.rad}>
            <T size={12.5} color={colors.dim} style={{ flex: 1 }}>{sp.sistSett ? `Sist hentet ${ago(sp.sistSett)}` : 'Ikke tatt i bruk ennå'}</T>
            <Button small title="Vis adresse" icon="qr" variant="secondary" onPress={() => void nyNokkel()} />
          </View>
        )}
      </Card>
    </Section>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  forhånd: { width: 92, height: 92, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.card2 },
  adresse: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start', padding: 12, borderRadius: 14, backgroundColor: colors.card2 },
});
