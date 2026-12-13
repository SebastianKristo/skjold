import { useState } from 'react';
import { TonInn } from './bevegelse';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from './components/Trykk';
import { api } from './api';
import { Aktivitetsfeed, AnbefaltKort, FaneKapsel, FilValg, RundKnapp, Seksjonstopp, StortKort, TomTilstand, useStolpe } from './bred';
import { Glød } from './hjem';
import { deltMedMeg, favoritter, nylige, status, åpne, type NyligFil } from './kontor';
import { lagreFraDrive } from './lokal';
import { når, useHent } from './hooks';
import { GlassGruppe, GlassSegment } from './redigering/glass';
import { Feil, Initialer, Laster, T } from './ui';
import { colors } from './theme';
import { ETT_PROGRAM, VARIANT } from './variant';
import { anbefalte, hvorfor, HVORFOR_TEKST, kortKolonner, plassering, sistÅpnet, sorter, SORTERING_TEKST, STOLPE_BREDDE, type Sortering } from './logikk/bred';
import type { Entry } from './drive';

type Utvalg = 'nylige' | 'favoritter' | 'delt';
const UTVALG: { id: Utvalg; tittel: string; ikon: 'klokke' | 'stjerne' | 'delt' }[] = [
  { id: 'nylige', tittel: 'Nylige', ikon: 'klokke' },
  { id: 'favoritter', tittel: 'Favoritter', ikon: 'stjerne' },
  { id: 'delt', tittel: 'Delt', ikon: 'delt' },
];

/** «dokumenter», «regneark», «presentasjoner» (eller «filer» i Skjold Kontor). */
const flertall = () => (!ETT_PROGRAM ? 'filer' : VARIANT.ord === 'Dokument' ? 'dokumenter' : VARIANT.ord === 'Regneark' ? 'regneark' : 'presentasjoner');

/**
 * Hjem i det brede oppsettet (iPad): stor tittel, glassvelgeren Nylige / Favoritter / Delt i midten og varselknappen til
 * høyre. Nylige har «Anbefalt» (tre kort) og de store kortene i to kolonner. Favoritter og Delt har overskrift,
 * sortering og en tom tilstand. Er sidestolpen skjult, ligger fanene i en kapsel over velgeren, og profilbildet står
 * ved tittelen.
 */
export function HjemBred() {
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [stolpe, settStolpe] = useStolpe();
  const k = useHent(status);
  const [utvalg, setUtvalg] = useState<Utvalg>('nylige');
  // Lista huskes med hvilket utvalg den hører til, så den forrige ikke vises under ny overskrift mens den nye hentes.
  const l = useHent(async () => ({ u: utvalg, filer: await (utvalg === 'nylige' ? nylige() : utvalg === 'favoritter' ? favoritter() : deltMedMeg()) as Entry[] }), [utvalg]);
  const [sortering, setSortering] = useState<Sortering>('dato');
  const [feed, setFeed] = useState(false);
  const [mer, setMer] = useState<Entry | null>(null);
  const [feil, setFeil] = useState('');
  const kant = 24;
  const innhold = Math.min(width - (stolpe ? STOLPE_BREDDE : 0), 1600) - kant * 2;
  const kol = kortKolonner(innhold);
  const gap = Math.max(24, Math.round(innhold * 0.05));
  const kortBredde = Math.floor((innhold - (kol - 1) * gap) / kol);
  const delt = utvalg === 'delt';
  const dato = (f: Entry) => (delt ? f.shared_at ?? f.mtime : sistÅpnet(f as NyligFil));
  // Feilet hentingen (for eksempel utløpt økt), vises ikke den forrige lista under den nye overskriften.
  const riktig = l.data?.u === utvalg ? l.data.filer : null;
  const data = l.feil ? [] : riktig ?? [];
  const filer = sorter(data, sortering, dato).slice(0, 60);
  const anbefalt = utvalg === 'nylige' ? anbefalte(data) : [];
  const meg = api.user?.name || api.user?.username || '';
  const åpneFil = (f: Entry) => { setFeil(''); void åpne(f).catch((e: Error) => setFeil(e.message)); };
  const byttSortering = () => setSortering(sortering === 'dato' ? 'navn' : 'dato');

  const velger = <View style={{ width: 440 }}><GlassSegment valg={UTVALG} verdi={utvalg} onEndre={setUtvalg} /></View>;
  const topp = (
    <View style={{ paddingTop: inn.top + 8, paddingHorizontal: kant }}>
      {/* Velgeren (eller fanekapselen) og varselknappen er glass i samme GlassGruppe, så glasset tegnes samlet. */}
      <GlassGruppe spacing={12} style={{ height: 60, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        {!stolpe ? (
          <Pressable onPress={() => router.push('/meg')} accessibilityRole="button" accessibilityLabel={`Konto${meg ? `: ${meg}` : ''}`} hitSlop={4}
            style={(p) => [p.pressed && { opacity: 0.8 }]}>
            <Initialer navn={meg || '?'} size={46} />
          </Pressable>
        ) : null}
        <T size={36} weight="extrabold" accessibilityRole="header" numberOfLines={1} style={{ letterSpacing: -1.2 }}>Hjem</T>
        <View style={{ flex: 1 }} />
        <RundKnapp ikon="bjelle" etikett="Aktivitetsfeed" onPress={() => setFeed(true)} />
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 2, alignItems: 'center' }}>
          {stolpe ? velger : <FaneKapsel onVisStolpe={() => settStolpe(true)} />}
        </View>
      </GlassGruppe>
      {!stolpe ? <View style={{ alignItems: 'center', marginTop: 12 }}>{velger}</View> : null}
    </View>
  );

  const tom = utvalg === 'nylige'
    ? <TomTilstand ikon="klokke" tekst={`Ingen nylige ${flertall()} ennå.`} under={`${flertall()[0]!.toUpperCase()}${flertall().slice(1)} du åpner, kommer her.`} />
    : utvalg === 'favoritter'
      ? <TomTilstand ikon="stjerne" tekst="Favorittene dine vises her." under="Stjernemerk filer i Skjold Drive, så kommer de her." />
      : <TomTilstand ikon="personPluss" tekst={`Ingen delte ${flertall()} er tilgjengelige.`} under="Det andre deler med deg i Skjold Drive, kommer her." />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Glød høyde={inn.top + 320} />
      {topp}
      <ScrollView style={{ flex: 1 }} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void k.last(); void l.last(); }} tintColor={colors.accent} />}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: kant, paddingTop: 18, paddingBottom: inn.bottom + 120, maxWidth: 1600, width: '100%', alignSelf: 'center' }}>
        {k.data && !k.data.aktiv ? (
          <View style={{ marginBottom: 18, padding: 16, borderRadius: 18, backgroundColor: colors.accentSoft, gap: 6 }}>
            <T size={15} weight="semibold">Skjold Kontor er ikke satt opp på serveren</T>
            <T size={13.5} color={colors.dim}>Be den som har satt opp Skjold Drive om å koble til Skjold Kontor (Administrasjon → Skjold Kontor).</T>
          </View>
        ) : null}
        <Feil tekst={feil || (api.utløpt ? '' : k.feil || l.feil)} />
        {anbefalt.length ? (
          <View style={{ marginBottom: 30 }}>
            <Seksjonstopp tittel="Anbefalt" stor />
            <View style={{ flexDirection: 'row', gap: 18, marginTop: 10 }}>
              {[0, 1, 2].map((i) => {
                const f = anbefalt[i];
                if (!f) return <View key={i} style={{ flex: 1 }} />;
                const g = hvorfor(f);
                return <AnbefaltKort key={f.id} fil={f} grunn={HVORFOR_TEKST[g]} ikon={g === 'redigerte' ? 'blyant' : 'klokke'} onÅpne={() => åpneFil(f)} onMer={() => setMer(f)} />;
              })}
            </View>
          </View>
        ) : null}
        <Seksjonstopp tittel={utvalg === 'nylige' ? 'Nylige' : utvalg === 'favoritter' ? 'Favoritter' : 'Delt med meg'}
          sortering={filer.length > 1 ? SORTERING_TEKST[sortering] : undefined} onSorter={byttSortering} />
        {!riktig && !l.feil ? <View style={{ height: 260 }}><Laster /></View> : !filer.length ? tom : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: 28, marginTop: 14, justifyContent: kol > 1 ? 'center' : 'flex-start' }}>
            {filer.map((f, i) => (
              <TonInn key={f.id} i={i}><StortKort fil={f} bredde={kortBredde}
                hvem={delt || f.owner ? f.owner?.name || 'Noen' : meg}
                topp={delt || f.owner ? `${f.owner?.name || 'Noen'} delte dette` : utvalg === 'favoritter' ? 'Favoritt' : 'Du åpnet nylig dette'}
                dato={når(dato(f))} plass={plassering(f, delt || Boolean(f.owner))} onÅpne={() => åpneFil(f)} /></TonInn>
            ))}
          </View>
        )}
      </ScrollView>
      <Aktivitetsfeed åpen={feed} onLukk={() => setFeed(false)} />
      <FilValg fil={mer} onLukk={() => setMer(null)} valg={mer ? [
        { tekst: 'Åpne', ikon: 'blyant', onPress: () => åpneFil(mer) },
        { tekst: 'Lagre en kopi på enheten', ikon: 'last', onPress: () => { void lagreFraDrive(mer.id, mer.name).catch((e: Error) => setFeil(e.message)); } },
      ] : []} />
    </View>
  );
}
