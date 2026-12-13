import { useState } from 'react';
import { Skjelett } from '../../src/bevegelse';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api';
import { Filer, Glød, StorTittel, useVisning, Verktøykapsel } from '../../src/hjem';
import { deltMedMeg, favoritter, maler, nylige, status, åpne } from '../../src/kontor';
import { useHent } from '../../src/hooks';
import { HjemBred } from '../../src/hjemBred';
import { GlassSegment } from '../../src/redigering/glass';
import { Feil, SYSTEMFANER, T } from '../../src/ui';
import { FANELUFT } from '../../src/komponenter';
import { colors, WIDE } from '../../src/theme';
import { ETT_PROGRAM, HOVEDSLAG, VARIANT } from '../../src/variant';

type Utvalg = 'nylige' | 'favoritter' | 'delt';

const UTVALG: { id: Utvalg; tittel: string; ikon: 'klokke' | 'stjerne' | 'delt' }[] = [
  { id: 'nylige', tittel: 'Nylige', ikon: 'klokke' },
  { id: 'favoritter', tittel: 'Favoritter', ikon: 'stjerne' },
  { id: 'delt', tittel: 'Delt', ikon: 'delt' },
];

/** «Dokumentene», «Regnearkene», «Presentasjonene» (eller «Filene» i Skjold Kontor). */
const flertall = () => (!ETT_PROGRAM ? 'Filene' : VARIANT.ord === 'Dokument' ? 'Dokumentene' : VARIANT.ord === 'Regneark' ? 'Regnearkene' : 'Presentasjonene');

/**
 * Hjem (startskjermen): stor tittel med profilbildet til venstre, en segmentert glassvelger (Nylige, Favoritter og
 * Delt) og lista under. Nylige: det du sist åpnet i Kontor. Favoritter: filene du har stjernemerket i Drive. Delt: det
 * andre har delt med deg. Nytt lages i «Ny»-fanen, og Søk er sin egen fane.
 */
export default function Hjem() {
  const { width } = useWindowDimensions();
  // iPad og brede vinduer: sidestolpe, toppfelt med velgeren i midten og store kort (src/hjemBred.tsx). iPhone med
  // systemets fanelinje beholder telefonoppsettet også på tvers.
  return width >= WIDE && !SYSTEMFANER ? <HjemBred /> : <HjemTelefon />;
}

/** Hjem på telefonen (og i smale vinduer). */
function HjemTelefon() {
  const inn = useSafeAreaInsets();
  const k = useHent(status);
  const [utvalg, setUtvalg] = useState<Utvalg>('nylige');
  const l = useHent(() => (utvalg === 'nylige' ? nylige() : utvalg === 'favoritter' ? favoritter() : deltMedMeg()), [utvalg]);
  useHent(() => maler(HOVEDSLAG)); // malene er klare når du går til «Ny»
  const [visning, setVisning] = useVisning();
  const [feil, setFeil] = useState('');
  const side = 18;
  const filer = (l.data ?? []).slice(0, 60);
  const tom = utvalg === 'nylige' ? `${flertall()} du åpner, kommer her.`
    : utvalg === 'favoritter' ? 'Stjernemerk filer i Skjold Drive, så kommer de her.'
      : 'Ingen har delt noe med deg ennå.';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Glød høyde={inn.top + 300} />
      <ScrollView style={{ flex: 1 }} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => { void k.last(); void l.last(); }} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingTop: inn.top + 8, paddingBottom: inn.bottom + FANELUFT, paddingHorizontal: side, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <StorTittel tittel="Hjem" />
        <View style={{ marginTop: 18, maxWidth: 560 }}>
          <GlassSegment valg={UTVALG} verdi={utvalg} onEndre={setUtvalg} />
        </View>
        {k.data && !k.data.aktiv ? (
          <View style={{ marginTop: 18, padding: 16, borderRadius: 18, backgroundColor: colors.accentSoft, gap: 6 }}>
            <T size={15} weight="semibold">Skjold Kontor er ikke satt opp på serveren</T>
            <T size={13.5} color={colors.dim}>Be den som har satt opp Skjold Drive om å koble til Skjold Kontor (Administrasjon → Skjold Kontor).</T>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 12 }}>
          <T size={20} weight="bold" accessibilityRole="header" style={{ letterSpacing: -0.4 }}>{UTVALG.find((u) => u.id === utvalg)!.tittel}</T>
          <Verktøykapsel knapper={[
            { ikon: visning === 'rutenett' ? 'liste' : 'rutenett', etikett: visning === 'rutenett' ? 'Vis som liste' : 'Vis som sider', onPress: () => setVisning(visning === 'rutenett' ? 'liste' : 'rutenett') },
          ]} />
        </View>
        <Feil tekst={feil || k.feil || l.feil} />
        {l.laster && !l.data ? <Skjelett /> : (
          <Filer filer={filer} visning={visning}
            dato={(f) => (utvalg === 'delt' ? f.shared_at ?? f.mtime : (f as { apnet_at?: number | null }).apnet_at ?? f.mtime)}
            under={(f) => (utvalg === 'delt' || f.owner ? `${f.owner?.name ?? 'Noen'} delte dette` : f.path.split('/').slice(1, -1).join(' › ') || 'Min Drive')}
            onÅpne={(f) => { setFeil(''); void åpne(f).catch((e: Error) => setFeil(e.message)); }}
            tom={api.loggedIn ? tom : ''} />
        )}
      </ScrollView>
    </View>
  );
}
