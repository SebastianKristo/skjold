import { lagStil, useFarger } from '../../../src/tema';
import { bekreft, prov } from '../../../src/prov';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable } from '../../../src/components/Trykk';
import { api } from '../../../src/api';
import { useQuery } from '../../../src/hooks';
import { huskLyttekart, nettverksnokkel } from '../../../src/lyttested';
import { player } from '../../../src/player';
import { toast } from '../../../src/toast';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { showMenu, type MenuAction } from '../../../src/components/Menu';
import { Button, Card, Chip, Cover, ErrorView, Loading, T } from '../../../src/components/ui';
import { fonts, radius } from '../../../src/theme';
import type { ListenPlace, PlaceSummary, Track, UnknownPlace } from '../../../src/types';

// «Hva du hørte hvor»: lyttekartet. Av til du slår det på. Stedene lager du selv («Hytta», «Hjemme»),
// og appen kjenner dem igjen på rommet (Skjold-enheten/Lyrion-spilleren) eller wifi-nettverket.
// Ingen GPS, og ingenting deles med andre. Alt kan slettes her.

type Periode = 'aar' | '30d' | 'alt';
type Navngi = { tittel: string; forslag?: string; lagre: (navn: string) => Promise<unknown> };

const tid = (min: number) => (min >= 600 ? `${Math.round(min / 60)} t` : min >= 60 ? `${Math.floor(min / 60)} t ${min % 60} min` : `${min} min`);

export default function Steder() {
  const s = useStil();
  const colors = useFarger();
  const [periode, setPeriode] = useState<Periode>('aar');
  const q = useQuery(() => api.listenMap(periode), [periode]);
  const [nett, setNett] = useState<string | null>(null);
  const [navngi, setNavngi] = useState<Navngi | null>(null);
  const [navn, setNavn] = useState('');
  useEffect(() => { void nettverksnokkel().then(setNett); }, []);
  const d = q.data;
  useEffect(() => { if (d) huskLyttekart(d.pa); }, [d?.pa]);

  const slaPa = (pa: boolean) => api.setListenMap(pa).then((r) => { huskLyttekart(r.pa); q.reload(); }).catch((e) => toast((e as Error).message));
  const apneNavngi = (n: Navngi) => { setNavn(n.forslag ?? ''); setNavngi(n); };
  const fullfor = async () => {
    if (!navngi || !navn.trim()) return;
    try {
      await navngi.lagre(navn.trim());
      setNavngi(null);
      q.reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const steder = d?.steder ?? [];
  const stedHer = nett ? steder.find((s) => s.nett.includes(nett)) : undefined;

  /** Legg et rom eller nettverk til et sted (eller et nytt sted). */
  const plasser = (u: { rom?: string; nett?: string; etikett: string }) => showMenu({
    title: `Hvor er ${u.etikett}?`,
    subtitle: 'Det du har hørt der, kommer med',
    actions: [
      ...steder.map((s): MenuAction => ({
        text: s.navn, icon: 'mapPin',
        onPress: () => void prov(api.updatePlace(s.id, { rom: u.rom ? [...s.rom, u.rom] : s.rom, nett: u.nett ? [...s.nett, u.nett] : s.nett }).then(q.reload)),
      })),
      { text: 'Nytt sted …', icon: 'plus', onPress: () => apneNavngi({ tittel: 'Gi stedet et navn', forslag: u.rom ? u.etikett : '', lagre: (n) => api.addPlace({ navn: n, rom: u.rom ? [u.rom] : [], nett: u.nett ? [u.nett] : [] }) }) },
    ],
  });

  const leggTilRom = async (s: ListenPlace) => {
    const out = await api.outputs().catch(() => null);
    const rom = (out?.outputs ?? []).filter((o) => o.id.startsWith('lms:'));
    if (!rom.length) return toast('Fant ingen rom. Skjold-enhetene og høyttalerne settes opp under Skjold Cast og høyttalere.');
    showMenu({
      title: `Rom på ${s.navn}`,
      subtitle: 'Det som spilles i disse rommene, hører til stedet',
      actions: rom.map((o) => ({
        text: o.name, icon: 'speaker', active: s.rom.includes(o.id),
        onPress: () => void prov(api.updatePlace(s.id, { rom: s.rom.includes(o.id) ? s.rom.filter((x) => x !== o.id) : [...s.rom, o.id] }).then(q.reload)),
      })),
    });
  };

  const stedMeny = (s: ListenPlace) => showMenu({
    title: s.navn,
    subtitle: `${s.rom.length} rom · ${s.nett.length} nettverk`,
    actions: [
      { text: 'Gi nytt navn', icon: 'settings', onPress: () => apneNavngi({ tittel: 'Nytt navn', forslag: s.navn, lagre: (n) => api.updatePlace(s.id, { navn: n }) }) },
      { text: 'Velg rom', icon: 'speaker', onPress: () => void leggTilRom(s) },
      ...(nett && !s.nett.includes(nett) ? [{ text: 'Legg til nettverket du er på nå', icon: 'globe' as const, onPress: () => void prov(api.updatePlace(s.id, { nett: [...s.nett, nett] }).then(q.reload)) }] : []),
      ...(s.nett.length ? [{ text: 'Glem nettverkene', icon: 'close' as const, onPress: () => void prov(api.updatePlace(s.id, { nett: [] }).then(q.reload)) }] : []),
      { text: 'Slett stedet', icon: 'trash', destructive: true, keepOpen: true, onPress: () => bekreft({ title: `Slett ${s.navn}?`, text: 'Slett stedet', onPress: () => void prov(api.deletePlace(s.id).then(q.reload)) }) },
    ],
  });

  const slett = () => showMenu({
    title: 'Slett stedshistorikken?',
    subtitle: 'Avspillingene, Recap og anbefalingene beholdes. Bare stedet de ble spilt på, fjernes.',
    actions: [
      { text: 'Slett hvor du hørte hva', icon: 'trash', destructive: true, onPress: () => void prov(api.clearListenMap().then((r) => { toast(`Slettet sted for ${r.slettet} avspillinger`); q.reload(); })) },
      { text: 'Slett alt, også stedene', icon: 'trash', destructive: true, onPress: () => void prov(api.clearListenMap(true).then(() => { toast('Lyttekartet er tømt'); q.reload(); })) },
    ],
  });

  return (
    <Screen title="Hva du hørte hvor" back onRefresh={q.reload} refreshing={false}>
      {q.loading && !d ? <Loading /> : null}
      {q.error && !d ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
      {d ? (
        <>
          <LinearGradient colors={['#1E5A4C', '#171327']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.hero}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={s.heroIcon}><Icon name="mapPin" size={22} color="#fff" /></View>
              <T weight="extrabold" size={20} style={{ flex: 1, letterSpacing: -0.4 }}>Lyttekart</T>
              <Switch value={d.pa} onValueChange={(v) => void slaPa(v)} trackColor={{ true: colors.ok, false: colors.surface3 }} accessibilityLabel="Lagre hvor jeg hører musikk" />
            </View>
            <T size={13} color={`rgba(${colors.blekk},0.82)`} style={{ lineHeight: 19, marginTop: 10 }}>
              {d.pa
                ? 'På. Med hver sang lagres rommet den spilte i og en kode for wifi-nettverket ditt. Aldri GPS, aldri selve adressen eller wifi-navnet. Bare du ser det, og du kan slette det når du vil.'
                : 'Av. Slår du det på, lagres rommet sangen spilte i og en kode for wifi-nettverket ditt, så du kan se hva du hører hvor. Ingen GPS. Bare du ser det, og alt kan slettes.'}
            </T>
          </LinearGradient>

          {navngi ? (
            <Card style={{ marginHorizontal: 16, marginTop: 12, padding: 14, gap: 10 }}>
              <T weight="bold">{navngi.tittel}</T>
              <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} autoFocus value={navn} onChangeText={setNavn} onSubmitEditing={() => void fullfor()} placeholder="Hytta, Hjemme, Kontoret …" placeholderTextColor={colors.textFaint} style={s.input} accessibilityLabel="Navn på stedet" />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Avbryt" variant="secondary" onPress={() => setNavngi(null)} style={{ flex: 1 }} />
                <Button title="Lagre" onPress={() => void fullfor()} disabled={!navn.trim()} style={{ flex: 1 }} />
              </View>
            </Card>
          ) : null}

          {d.pa && nett && !stedHer && !navngi ? (
            <Pressable onPress={() => plasser({ nett, etikett: 'nettverket du er på nå' })} style={s.here} accessibilityRole="button">
              <Icon name="globe" size={20} color={colors.teal} />
              <View style={{ flex: 1 }}>
                <T weight="bold">Hvor er du nå?</T>
                <T size={13} color={colors.textDim}>Gi wifi-nettverket du er på et sted, så kjenner appen det igjen neste gang.</T>
              </View>
              <Icon name="chevronRight" size={18} color={colors.textDim} />
            </Pressable>
          ) : null}
          {d.pa && stedHer ? <T size={13} color={colors.textDim} style={{ paddingHorizontal: 20, paddingTop: 12 }}>Du er på {stedHer.navn} nå.</T> : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            <Chip label="I år" active={periode === 'aar'} onPress={() => setPeriode('aar')} />
            <Chip label="Siste 30 dager" active={periode === '30d'} onPress={() => setPeriode('30d')} />
            <Chip label="Totalt" active={periode === 'alt'} onPress={() => setPeriode('alt')} />
          </ScrollView>

          {d.kart.steder.map((p) => {
            const sted = steder.find((x) => x.id === p.id);
            return <StedKort key={p.id} p={p} onMeny={sted ? () => stedMeny(sted) : undefined} />;
          })}
          {steder.filter((x) => !d.kart.steder.some((p) => p.id === x.id)).map((x) => (
            <Pressable key={x.id} onPress={() => stedMeny(x)} style={s.tomt} accessibilityRole="button">
              <Icon name="mapPin" size={18} color={colors.textDim} />
              <View style={{ flex: 1 }}>
                <T weight="semibold">{x.navn}</T>
                <T size={12} color={colors.textDim}>Ingenting hørt her {d.periode}{!x.rom.length && !x.nett.length ? ' · velg rom eller nettverk' : ''}</T>
              </View>
              <Icon name="more" size={18} color={colors.textDim} />
            </Pressable>
          ))}

          {d.kart.ukjente.length ? (
            <>
              <T size={12} weight="semibold" color={colors.textDim} style={s.group}>UTEN STED ENNÅ</T>
              <Card style={{ marginHorizontal: 16 }}>
                {d.kart.ukjente.map((u, i) => <UkjentRad key={`${u.art}:${u.nokkel}`} u={u} first={i === 0} onPress={() => u.art !== 'posisjon' && plasser({ rom: u.art === 'rom' ? u.nokkel : undefined, nett: u.art === 'nett' ? u.nokkel : undefined, etikett: u.art === 'rom' ? u.etikett : 'dette nettverket' })} />)}
              </Card>
            </>
          ) : null}

          {!d.kart.steder.length && !d.kart.ukjente.length ? (
            <T color={colors.textDim} style={{ padding: 20, lineHeight: 21 }}>
              {d.pa ? `Ingenting å vise ${d.periode} ennå. Spill noe, så dukker rommene og nettverkene opp her.` : 'Slå på lyttekartet for å se hva du hører hvor.'}
            </T>
          ) : null}

          <View style={{ padding: 16, gap: 10 }}>
            <Button title="Nytt sted" variant="secondary" icon="plus" onPress={() => apneNavngi({ tittel: 'Gi stedet et navn', lagre: (n) => api.addPlace({ navn: n, nett: d.pa && nett && !stedHer ? [nett] : [] }) })} />
            <Button title="Slett stedshistorikken" variant="ghost" icon="trash" onPress={slett} />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function StedKort({ p, onMeny }: { p: PlaceSummary; onMeny?: () => void }) {
  const s = useStil();
  const colors = useFarger();
  // Toppsangene som spillbare sanger (id-en sier hvilken kilde de ligger i).
  const sanger: Track[] = p.toppSanger.map((x) => ({ id: x.trackId, sourceId: x.trackId.split(':')[0], title: x.title, artist: x.artist, coverId: x.coverId ?? undefined }) as Track);
  const maks = Math.max(1, ...p.toppArtister.map((a) => a.minutter));
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 14, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T weight="extrabold" size={22} style={{ letterSpacing: -0.5 }}>{p.navn}</T>
          <T size={13} color={colors.textDim} style={{ marginTop: 2 }}>{p.oppsummering.slice(p.navn.length + 2)}</T>
        </View>
        <View style={s.badge}><T size={13} style={{ fontFamily: fonts.mono }}>{tid(p.minutter)}</T></View>
        {onMeny ? (
          <Pressable onPress={onMeny} hitSlop={10} style={s.more} accessibilityRole="button" accessibilityLabel={`Valg for ${p.navn}`}>
            <Icon name="more" size={18} color={colors.textDim} />
          </Pressable>
        ) : null}
      </View>
      {p.toppArtister.slice(0, 3).map((a) => (
        <View key={a.navn} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T size={14} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>{a.navn}</T>
            <T size={12} color={colors.textDim} style={{ fontFamily: fonts.mono }}>{tid(a.minutter)}</T>
          </View>
          <View style={s.bar}><View style={[s.barFill, { width: `${Math.max(4, (a.minutter / maks) * 100)}%` }]} /></View>
        </View>
      ))}
      {sanger.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {sanger.map((t, i) => (
            <Pressable key={`${t.id}-${i}`} onPress={() => player.playList(sanger, i)} style={{ width: 96 }} accessibilityRole="button" accessibilityLabel={`Spill ${t.title} av ${t.artist}`}>
              <Cover coverId={t.coverId} seed={t.id} size={96} rounded={8} />
              <T size={12} weight="semibold" numberOfLines={1} style={{ marginTop: 6 }}>{t.title}</T>
              <T size={11} color={colors.textDim} numberOfLines={1}>{p.toppSanger[i].avspillinger} × · {t.artist}</T>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </Card>
  );
}

function UkjentRad({ u, first, onPress }: { u: UnknownPlace; first: boolean; onPress: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const ikon = u.art === 'rom' ? 'speaker' : u.art === 'nett' ? 'globe' : 'mapPin';
  return (
    <Pressable onPress={onPress} disabled={u.art === 'posisjon'} style={[s.ukjent, !first && s.divider]} accessibilityRole="button" accessibilityLabel={`Gi ${u.etikett} et sted`}>
      <Icon name={ikon} size={20} color={colors.textDim} />
      <View style={{ flex: 1 }}>
        <T weight="semibold" numberOfLines={1}>{u.etikett}</T>
        <T size={12} color={colors.textDim} numberOfLines={1}>{tid(u.minutter)}{u.toppArtist ? ` · mest ${u.toppArtist}` : ''}</T>
      </View>
      {u.art !== 'posisjon' ? <T size={13} weight="semibold" color={colors.accent}>Gi sted</T> : null}
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  hero: { marginHorizontal: 16, marginTop: 8, padding: 16, borderRadius: 16 },
  heroIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: `rgba(${colors.blekk},0.14)`, alignItems: 'center', justifyContent: 'center' },
  here: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 14, backgroundColor: 'rgba(61,214,198,0.10)', borderWidth: 1, borderColor: 'rgba(61,214,198,0.35)' },
  chips: { paddingHorizontal: 16, gap: 8, paddingTop: 16 },
  group: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 8, letterSpacing: 0.8 },
  tomt: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 10, padding: 14, borderRadius: 14, backgroundColor: colors.surface },
  ukjent: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 56 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  badge: { paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: colors.surface3, justifyContent: 'center' },
  more: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.surface3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3, backgroundColor: colors.teal },
  input: { height: 46, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
}));
