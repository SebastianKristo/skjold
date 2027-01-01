import { lagStil, useFarger } from '../tema';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { Button, ErrorView, Loading, T } from '../components/ui';
import { select } from '../haptics';
import { radius } from '../theme';
import { EqBand } from './EqBand';
import { Lydvalg, kildeIkon } from './Lydvalg';
import { EQ_BAND, EQ_FORVALG, EQ_KILDER, kildeNavn, settBand, velgForvalg, type EqProfil } from './logikk';
import { Linje, Seksjon, useSkjoldStil } from './ui';

export function Innganger({ kilder, kilde, velg }: { kilder: string[]; kilde: string; velg: (id: string) => void }) {
  const skjoldStil = useSkjoldStil();
  const s = useStil();
  const colors = useFarger();
  if (!kilder.length) return null;
  return (
    <Seksjon tittel="Kilde">
      <View style={skjoldStil.rad}>
        {kilder.map(k => {
          const valgt = kilde === k;
          const farge = valgt ? '#0B0B0C' : colors.text;
          return <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: valgt }}
            style={[s.inngang, valgt && s.valgtInngang]}
            onPress={() => { select(); velg(k); }}>
            <Icon name={kildeIkon(k)} size={19} color={farge} />
            <T size={13} weight="semibold" color={farge} style={{ flex: 1 }}>{kildeNavn(k)}</T>
            {valgt && <Icon name="check" size={16} color={farge} />}
          </Pressable>;
        })}
      </View>
    </Seksjon>
  );
}

export function Bryter({ ikon, tittel, under, verdi, sett, skille }: {
  ikon: IconName; tittel: string; under?: string; verdi: boolean; sett: (on: boolean) => void; skille?: boolean;
}) {
  const s = useStil();
  const colors = useFarger();
  return <View style={s.bryter}>
    <View style={[s.symbol, verdi && { backgroundColor: colors.gold + '1C' }]}>
      <Icon name={ikon} size={18} color={verdi ? colors.gold : colors.textDim} />
    </View>
    <View style={[s.bryterFelt, skille && s.strek]}>
      <Linje tittel={tittel} under={under}>
        <Switch accessibilityLabel={tittel} accessibilityHint={under} value={verdi} onValueChange={sett} trackColor={{ true: colors.gold }} />
      </Linje>
    </View>
  </View>;
}

export function Equalizer({ lyd, justerer, test }: {
  test?: () => void;
  justerer: (aktiv: boolean) => void;
  lyd: { profil: EqProfil | null; kilde: string; setKilde: (k: string) => void; endre: (p: EqProfil) => void; feil?: string; proev?: () => void };
}) {
  const s = useStil();
  const colors = useFarger();
  const { profil, kilde, setKilde, endre } = lyd;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 16, padding: 16, borderRadius: 22, gap: 10, backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T weight="bold" size={20} style={{ flex: 1 }}>Lydprofil</T>
        <T size={11} color={colors.textDim}>±12 dB</T>
        <Lydvalg kompakt tittel="Inngang" info="Velg hvilken inngang du vil justere." aktiv={kilde}
          valg={EQ_KILDER.map(([k, navn]) => ({ id: k, navn, ikon: kildeIkon(k), velg: () => setKilde(k) }))} />
      </View>
      {profil && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {EQ_FORVALG.map(([navn], i) => <Pressable key={navn} accessibilityRole="button"
          accessibilityState={{ selected: profil.preset === i }} onPress={() => endre(velgForvalg(profil, i))}
          style={[s.profil, profil.preset === i && { backgroundColor: colors.gold }]}>
          <T size={13} weight="semibold" color={profil.preset === i ? colors.bgDeep : colors.text}>{navn}</T>
        </Pressable>)}
      </ScrollView>}
      {lyd.feil ? <ErrorView message={lyd.feil} onRetry={lyd.proev} /> : !profil ? <Loading /> : (
        <View>
          {EQ_BAND.map((b, i) => <EqBand justerer={justerer} key={kilde + b.hz} {...b} verdi={profil.eq[i] ?? 0}
              sett={db => endre(settBand(profil, i, db))} />)}
        </View>
      )}
      {/* Demoen har stereotesten her. På enheten ligger den under Lyd og kilder. */}
      {test && <>
        {profil && <Bryter ikon="waves" tittel="Loudness" under="Mer bass og diskant på lavt volum"
          verdi={profil.loud} sett={loud => endre({ ...profil, loud })} />}
        <Button title="Test høyttalerne" variant="secondary" icon="speaker" onPress={test} />
      </>}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  inngang: { flexGrow: 1, flexBasis: '46%', minWidth: 118, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8,
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface2, borderRadius: radius.lg },
  valgtInngang: { backgroundColor: '#FFF0CC' },
  bryter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bryterFelt: { flex: 1, paddingVertical: 6 },
  symbol: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surface2 },
  strek: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  profil: { paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', backgroundColor: colors.surface2, borderRadius: radius.pill },
}));
