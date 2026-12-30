import { lagStil, useFarger } from '../tema';
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { fonts } from '../theme';
import { Pressable } from './Trykk';
import { Icon, type IconName } from './Icon';
import { T } from './ui';

type Side = { id: string; label: string; icon: IconName; tint: string; content: ReactNode };
const grupper = [
  ['Bibliotek', 'kilder', 'spillelister', 'tekster', 'boker', 'podkastradio', 'podme', 'youtube', 'smart'],
  ['Avspilling', 'enheter', 'offline', 'lyttekart', 'watch'],
  ['System', 'appen', 'server', 'cloud', 'reserve'],
];
const hint: Record<string, string> = {
  konto: 'Administrer profilen din, innlogging og sikkerhet.',
  kilder: 'Koble til musikkbibliotekene dine og velg hvilken versjon av en låt som skal spilles.',
  spillelister: 'Velg hvordan spillelister synkroniseres mellom kildene.',
  tekster: 'Velg hvordan sangtekster hentes og lagres.',
  boker: 'Administrer lydbøker, e-bøker og Audiobookshelf.',
  podkastradio: 'Administrer lagring av podkaster og radioopptak.',
  podme: 'Koble til Podme for å lytte til podkastene dine.',
  youtube: 'Tilpass søk, strømming og nedlasting med Yubal.',
  smart: 'Tilpass automatisk nedlasting av musikk du liker.',
  enheter: 'Finn høyttalere og administrer Lyrion, UPnP og DLNA.',
  offline: 'Se hva som er lagret på denne enheten.',
  lyttekart: 'Tilpass steder, lyttehistorikk og værbaserte anbefalinger.',
  appen: 'Velg appikon, tilpass radio og se Recap og nyheter.',
  server: 'Se informasjon om musikkserveren og tilgjengelige oppdateringer.',
  cloud: 'Administrer tilkoblingen til Skjold Cloud og innlogging.',
  reserve: 'Hold musikkserverne dine synkronisert.',
};

export function WebInnstillinger({ sider, aktiv, velg, profil, navn, rolle, kilder, antall }: {
  sider: Side[]; aktiv: string; velg: (id: string) => void; profil: ReactNode;
  navn: string; rolle: string; kilder: string; antall?: number;
}) {
  const s = useStil();
  const colors = useFarger();
  const [sok, settSok] = useState('');
  const q = sok.trim().toLowerCase();
  const side = sider.find(p => p.id === aktiv) ?? sider[0];
  const treff = sider.filter(p => [p.label, hint[p.id], p.id === 'kilder' ? kilder + ' duplikater kvalitet kildeprioritet' : '',
    p.id === 'konto' ? navn + ' passord passnøkler tofaktor' : ''].join(' ').toLowerCase().includes(q));
  const andre = treff.filter(p => p.id !== 'konto' && !grupper.some(g => g.includes(p.id)));
  return <View style={s.layout}>
    <ScrollView style={s.meny} contentContainerStyle={{ padding: 16, paddingBottom: 44 }}>
      <T weight="bold" size={21} style={{ marginVertical: 8, letterSpacing: -0.7 }}>Innstillinger</T>
      <View style={s.sok}>
        <Icon name="search" size={16} color={colors.textDim} />
        <TextInput value={sok} onChangeText={settSok} placeholder="Søk i innstillinger" accessibilityLabel="Søk i innstillinger"
          placeholderTextColor={colors.textFaint} style={s.input} onSubmitEditing={() => { if (treff.length === 1) velg(treff[0].id); }} />
        {sok ? <Pressable onPress={() => settSok('')} accessibilityRole="button" accessibilityLabel="Tøm søk" hitSlop={6}><Icon name="close" size={16} /></Pressable> : null}
      </View>
      {treff.some(p => p.id === 'konto') && <Pressable accessibilityRole="button" accessibilityState={{ selected: side.id === 'konto' }}
        onPress={() => velg('konto')} style={st => [s.rad, s.profil, (st as { hovered?: boolean }).hovered && s.over, side.id === 'konto' && s.valgt]}>
        {profil}
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="semibold" size={14} numberOfLines={1}>{navn}</T>
          <T size={12} color={colors.textDim}>Konto · {rolle}</T>
        </View>
        <Icon name="chevronRight" size={15} color={colors.textDim} />
      </Pressable>}
      {[...grupper, ['Annet', ...andre.map(p => p.id)]].map(([tittel, ...ider]) => {
        const liste = ider.flatMap(id => treff.filter(p => p.id === id));
        if (!liste.length) return null;
        return <View key={tittel} style={{ gap: 3 }}>
          <T weight="mono" size={11} color={colors.textFaint} style={s.gruppe}>{tittel.toUpperCase()}</T>
          {liste.map(p => {
            const valgt = p.id === side.id;
            return <Pressable key={p.id} accessibilityRole="button" accessibilityState={{ selected: valgt }}
              style={st => [s.rad, (st as { hovered?: boolean }).hovered && s.over, valgt && s.valgt]} onPress={() => velg(p.id)}>
              <View style={[s.ikon, { backgroundColor: valgt ? colors.accent : p.tint + '24' }]}>
                <Icon name={p.icon} size={17} color={valgt ? colors.bgDeep : p.tint === '#5A5A66' || p.tint === '#6B6B78' ? colors.textDim : p.tint} />
              </View>
              <T size={13} weight={valgt ? 'bold' : 'medium'} style={{ flex: 1 }}>{p.label}</T>
              {p.id === 'kilder' && antall != null && <T size={12} weight="mono" color={colors.textDim}>{antall} på</T>}
            </Pressable>;
          })}
        </View>;
      })}
      {!treff.length && <T color={colors.textDim} size={14} accessibilityLiveRegion="polite">Ingen innstillinger funnet.</T>}
    </ScrollView>
    <ScrollView key={side.id} style={{ flex: 1 }} contentContainerStyle={s.innhold}>
      <View style={s.topp}>
        <T accessibilityRole="header" weight="extrabold" size={30} style={{ letterSpacing: -1 }}>{side.label}</T>
        {hint[side.id] && <T size={14} color={colors.textDim} style={{ lineHeight: 21 }}>{hint[side.id]}</T>}
      </View>
      {side.content}
    </ScrollView>
  </View>;
}

const useStil = lagStil(colors => StyleSheet.create({
  layout: { flexDirection: 'row', flex: 1, backgroundColor: colors.bgDeep },
  meny: { width: '29%', minWidth: 222, maxWidth: 282, flexGrow: 0, backgroundColor: colors.bg, borderRightWidth: 1, borderColor: colors.surface2 },
  sok: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: colors.surface2, paddingHorizontal: 11, marginVertical: 14, borderRadius: 12 },
  input: { flex: 1, minWidth: 0, height: 40, fontFamily: fonts.regular, fontSize: 13, color: colors.text },
  rad: { flexDirection: 'row', alignItems: 'center', minHeight: 42, paddingHorizontal: 9, paddingVertical: 6, gap: 10, borderRadius: 12 },
  over: { backgroundColor: colors.surface2 },
  valgt: { backgroundColor: colors.lys ? colors.faneValgt : '#492B28' },
  profil: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, paddingVertical: 12 },
  ikon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  gruppe: { marginTop: 22, marginBottom: 6, marginLeft: 9, letterSpacing: 1.4 },
  innhold: { alignSelf: 'center', width: '100%', maxWidth: 950, paddingHorizontal: '3%', paddingTop: 32, paddingBottom: 88, gap: 4 },
  topp: { marginHorizontal: 16, gap: 6, marginBottom: 20 },
}));

type Prioritet = 'quality' | 'priority';
export function Duplikatvalg({ verdi, lagre }: { verdi?: Prioritet; lagre: (valg: Prioritet) => Promise<unknown> }) {
  const s = useStil();
  const d = useDStil();
  const colors = useFarger();
  const [venter, settVenter] = useState(false);
  const [feil, settFeil] = useState(false);
  async function endre(valg: Prioritet) {
    settFeil(false);
    settVenter(true);
    try { await lagre(valg); } catch { settFeil(true); } finally { settVenter(false); }
  }
  return <View style={{ marginHorizontal: 16, marginTop: 26, gap: 12 }}>
    <T weight="bold" size={18}>Når flere kilder har samme låt</T>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {(['quality', 'priority'] as const).map(valg => {
        const valgt = verdi === valg;
        const kvalitet = valg === 'quality';
        const farge = valgt ? colors.accent : colors.textDim;
        return <Pressable key={valg} accessibilityRole="button" accessibilityState={{ selected: valgt }}
          disabled={venter || valgt} onPress={() => void endre(valg)}
          style={st => [d.kort, st.pressed && s.over, valgt && d.valgt]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 38 }}>
            {kvalitet ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              {[9, 17, 12, 27, 35, 21, 14, 23, 31, 19, 9, 14, 6].map((height, i) =>
                <View key={i} style={{ height, backgroundColor: farge, width: 4, borderRadius: 2 }} />)}
            </View> : <View style={{ gap: 5 }}>
              {[76, 57, 38].map((width, i) => <View key={width} style={{ width, height: 6, backgroundColor: farge, borderRadius: 3, opacity: 1 - i * 0.26 }} />)}
            </View>}
            <View style={[d.ring, valgt && { backgroundColor: farge, borderColor: farge }]}>
              {valgt && <Icon name="check" size={15} color={colors.bgDeep} />}
            </View>
          </View>
          <T weight="bold">{kvalitet ? 'Beste kvalitet' : 'Kildeprioritet'}</T>
          <T color={colors.textDim} size={13} style={{ lineHeight: 20 }}>{kvalitet ? 'Spill versjonen med høyest lydkvalitet.' : 'Bruk kilden med høyest prioritet.'}</T>
        </Pressable>;
      })}
    </View>
    {feil && <T accessibilityRole="alert" color={colors.danger}>Kunne ikke lagre valget. Prøv igjen.</T>}
  </View>;
}
const useDStil = lagStil(colors => StyleSheet.create({
  kort: { flexGrow: 1, flexBasis: 215, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 20, gap: 10 },
  valgt: { borderColor: colors.accent, backgroundColor: colors.lys ? colors.faneValgt : '#291B19' },
  ring: { width: 21, height: 21, borderRadius: 11, borderWidth: 1, borderColor: colors.textFaint, alignItems: 'center', justifyContent: 'center' },
}));
