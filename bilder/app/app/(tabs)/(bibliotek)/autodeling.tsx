import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api } from '../../../src/api';
import { choose, confirm } from '../../../src/components/Dialog';
import { FaceAvatar } from '../../../src/components/SkjoldRing';
import { Button, Card, Chip, Empty, ErrorView, Field, Header, IconButton, Loading, Page, Section, T, Toggle } from '../../../src/components/ui';
import { useQuery } from '../../../src/hooks';
import { listeTekst, regelUndertekst, type Delingsregel } from '../../../src/minnerLogikk';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';

/**
 * Automatisk deling: «Del alle bilder av <personer> med <brukere/delt album>», f.eks. barna med besteforeldrene.
 * Nye bilder som passer, legges i albumet av serveren i bakgrunnen. Regler kan settes på pause og angres.
 */
export default function Autodeling() {
  const q = useQuery(() => api.delingsregler(), []);
  const [ny, setNy] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <Header back title="Automatisk deling" right={<IconButton icon="plus" label="Ny regel" onPress={() => setNy(true)} />} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : (
        <Page maxWidth={760}>
          <T size={14} color={colors.dim} style={{ lineHeight: 21, marginBottom: 6 }}>
            Del alle bilder av noen med andre, uten å gjøre det for hånd. Ansiktsgjenkjenningen finner personene, og nye bilder
            legges i et delt album av seg selv.
          </T>
          {ny ? <NyRegel onFerdig={() => { setNy(false); q.reload(); }} /> : null}
          {!q.data?.length && !ny ? (
            <Empty icon="people" title="Ingen regler ennå" text="F.eks. «Del alle bilder av barna med besteforeldrene».">
              <Button title="Lag regel" icon="plus" onPress={() => setNy(true)} />
            </Empty>
          ) : q.data?.map((r) => <Regel key={r.id} r={r} onEndret={q.reload} />)}
        </Page>
      )}
    </View>
  );
}

function Regel({ r, onEndret }: { r: Delingsregel; onEndret: () => void }) {
  const [opptatt, setOpptatt] = useState(false);
  const gjor = async (fn: () => Promise<unknown>) => {
    setOpptatt(true);
    try { await fn(); onEndret(); } catch (e) { toast((e as Error).message); }
    setOpptatt(false);
  };
  const angre = async () => {
    if (!(await confirm('Angre delingen?', `De ${r.delt} bildene regelen har delt, tas ut av «${r.album?.navn ?? 'albumet'}». Bilder du har lagt inn selv, blir liggende. Regelen settes på pause.`, { ok: 'Angre', danger: true }))) return;
    await gjor(async () => toast(`${await api.angreDelingsregel(r.id)} bilder tatt ut`));
  };
  const slett = async () => {
    const svar = await choose(`Slette «${r.navn}»?`, [
      { value: 'behold', label: 'Slett regelen, behold albumet', icon: 'album' },
      { value: 'angre', label: 'Slett regelen og ta ut bildene', icon: 'trash', subtitle: 'Bilder du har lagt inn selv, blir liggende' },
    ]);
    if (!svar) return;
    await gjor(() => api.slettDelingsregel(r.id, svar === 'angre'));
  };
  return (
    <Card style={{ padding: 16, gap: 12, marginTop: 14 }}>
      <View style={st.rad}>
        <View style={st.ansikter}>
          {r.personer.slice(0, 3).map((p, i) => <View key={p.id} style={{ marginLeft: i ? -10 : 0 }}><FaceAvatar personId={p.id} size={38} /></View>)}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={15.5} weight="semibold" numberOfLines={2}>{r.navn}</T>
          <T size={12.5} color={colors.dim} numberOfLines={2} style={{ marginTop: 2 }}>{regelUndertekst(r)}</T>
        </View>
        <Toggle value={!r.pauset} onChange={(v) => void gjor(() => api.endreDelingsregel(r.id, { pauset: !v }))} label={r.pauset ? 'Sett regelen i gang' : 'Sett regelen på pause'} />
      </View>
      {r.krav === 'alle' && r.personer.length > 1 ? <T size={12} color={colors.faint}>Bare bilder der {listeTekst(r.personer.map((p) => p.navn))} er med sammen.</T> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button small title="Angre" icon="restore" variant="secondary" disabled={opptatt || !r.delt} onPress={() => void angre()} />
        <Button small title="Slett" icon="trash" variant="secondary" disabled={opptatt} onPress={() => void slett()} />
      </View>
    </Card>
  );
}

function NyRegel({ onFerdig }: { onFerdig: () => void }) {
  const people = useQuery(() => api.people(), []);
  const brukere = useQuery(() => api.brukere(), []);
  const albums = useQuery(() => api.albums(), []);
  const [personer, setPersoner] = useState<string[]>([]);
  const [krav, setKrav] = useState<'noen' | 'alle'>('noen');
  const [mottakere, setMottakere] = useState<string[]>([]);
  const [albumId, setAlbumId] = useState<string | null>(null);
  const [albumNavn, setAlbumNavn] = useState('');
  const [eldre, setEldre] = useState(true);
  const [opptatt, setOpptatt] = useState(false);
  const bytt = (l: string[], id: string) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]);
  const navngitte = (people.data ?? []).filter((p) => p.name?.trim() && !p.isHidden);
  const egneAlbum = (albums.data ?? []).filter((a) => (a.role ?? 'owner') === 'owner');

  const lag = async () => {
    setOpptatt(true);
    try {
      const r = await api.lagDelingsregel({
        person_ids: personer, krav, mottakere, ta_med_eldre: eldre,
        ...(albumId ? { album_id: albumId } : { album_navn: albumNavn.trim() || undefined }),
      });
      toast(r.lagtTil ? `${r.lagtTil} bilder er delt` : 'Regelen er laget');
      onFerdig();
    } catch (e) { toast((e as Error).message); }
    setOpptatt(false);
  };

  return (
    <Section title="Ny regel" action="Avbryt" onAction={onFerdig}>
      <Card style={{ padding: 16, gap: 14 }}>
        <View style={{ gap: 8 }}>
          <T size={13} weight="semibold">Del alle bilder av</T>
          {navngitte.length ? (
            <View style={st.chips}>
              {navngitte.map((p) => <Chip key={p.id} label={p.name!} active={personer.includes(p.id)} onPress={() => setPersoner(bytt(personer, p.id))} />)}
            </View>
          ) : <T size={12.5} color={colors.faint}>{people.loading ? 'Henter …' : 'Gi personene navn under Personer først.'}</T>}
          {personer.length > 1 ? (
            <View style={st.chips}>
              <Chip label="Noen av dem" active={krav === 'noen'} onPress={() => setKrav('noen')} />
              <Chip label="Alle sammen" active={krav === 'alle'} onPress={() => setKrav('alle')} />
            </View>
          ) : null}
        </View>
        <View style={{ gap: 8 }}>
          <T size={13} weight="semibold">med</T>
          {brukere.data?.length ? (
            <View style={st.chips}>
              {brukere.data.map((u) => <Chip key={u.id} label={u.name || u.email} active={mottakere.includes(u.id)} onPress={() => setMottakere(bytt(mottakere, u.id))} />)}
            </View>
          ) : <T size={12.5} color={colors.faint}>{brukere.loading ? 'Henter …' : 'Ingen andre brukere på serveren. Bildene samles i albumet.'}</T>}
        </View>
        <View style={{ gap: 8 }}>
          <T size={13} weight="semibold">i albumet</T>
          <View style={st.chips}>
            <Chip label="Nytt album" active={!albumId} onPress={() => setAlbumId(null)} />
            {egneAlbum.map((a) => <Chip key={a.id} label={a.name} active={albumId === a.id} onPress={() => setAlbumId(a.id)} />)}
          </View>
          {!albumId ? <Field icon="album" value={albumNavn} onChangeText={setAlbumNavn} placeholder="Navn på albumet (valgfritt)" accessibilityLabel="Navn på albumet" /> : null}
        </View>
        <View style={st.rad}>
          <T size={14} style={{ flex: 1 }}>Ta med bildene som finnes fra før</T>
          <Toggle value={eldre} onChange={setEldre} label="Ta med bildene som finnes fra før" />
        </View>
        <Button title="Lag regel" icon="share" loading={opptatt} disabled={!personer.length} onPress={() => void lag()} />
      </Card>
    </Section>
  );
}

const st = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ansikter: { flexDirection: 'row' },
});
