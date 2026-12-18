import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Glass } from '../components/Glass';
import { Pressable } from '../components/Trykk';
import { Icon, type IconName } from '../components/Icon';
import { T } from '../components/ui';
import { colors, fonts } from '../theme';
import { SKJOLD_CLOUD } from '../finnTjeneste';
import { enhet } from './enheter';
import { gyldigKode, kabelStatus, OPPSETT_STEG, skyStatus, stegNummer, type OppsettSteg } from './logikk';
import { skjoldStil } from './ui';

const trinn = { finn: 'Finn enhet', wifi: 'Nettverk', navn: 'Rom', sky: 'Skjold Cloud', test: 'Lyd', programvare: 'Oppdatering', klar: 'Ferdig' };
const symbol: Partial<Record<OppsettSteg, IconName>> = {
  wifi: 'radio', navn: 'home', sky: 'cloud', test: 'waves', programvare: 'download', klar: 'check',
};

export function Veiviser({ steg, tilbake, lukk, children }: {
  steg: OppsettSteg; tilbake: () => void; lukk: () => void; children: ReactNode;
}) {
  const nr = stegNummer(steg);
  return <View style={s.side}>
    <View style={s.nav}>
      <Glass interactive radius={24}>
        <Pressable style={s.pil} accessibilityRole="button" accessibilityLabel="Tilbake" onPress={tilbake}>
          <Icon name="back" size={23} />
        </Pressable>
      </Glass>
      <View style={{ flex: 1, alignItems: 'center', gap: 7 }}>
        <T weight="semibold" size={14}>{trinn[steg]}</T>
        <View accessibilityRole="progressbar" accessibilityLabel="Oppsett" accessibilityValue={{ min: 1, now: nr, max: OPPSETT_STEG.length }} style={s.prikker}>
          {OPPSETT_STEG.map((id, i) => <View key={id} style={{ height: 5, width: id === steg ? 21 : 5, borderRadius: 3, backgroundColor: i < nr ? colors.gold : colors.line }} />)}
        </View>
      </View>
      <Glass interactive radius={24}>
        <Pressable style={s.pil} accessibilityRole="button" accessibilityLabel="Lukk oppsett" onPress={lukk}>
          <Icon name="close" size={19} />
        </Pressable>
      </Glass>
    </View>
    <View style={s.ark}>
      <View accessible={false} style={{ alignItems: 'center', marginBottom: 4 }}>
        {steg === 'finn' ? <Svg width={240} height={125} viewBox="0 0 240 125">
          {[39,50,61].map(r => <Circle key={r} cx={120} cy={62} r={r} fill="none" stroke={colors.gold} strokeOpacity={0.17} />)}
          <Rect x={21} y={46} width={198} height={59} rx={14} fill={colors.bgDeep} />
          <Rect x={21} y={34} width={198} height={62} rx={14} fill={colors.surface3} stroke={colors.textFaint} strokeWidth={0.7} />
          <Rect x={24} y={39} width={192} height={56} rx={12} fill={colors.surface2} />
          <Rect x={37} y={51} width={97} height={31} rx={5} fill={colors.bgDeep} />
          {[4,9,15,6,12,20,10,5,11,7,3,7,5,3].map((h,i) => <Path key={i} d={'M'+(46+i*6)+' '+(66-h/2)+'v'+h} stroke={i < 9 ? colors.gold : colors.accent} strokeWidth={3} strokeLinecap="round" />)}
          <Circle cx={181} cy={66} r={21} fill={colors.bg} stroke={colors.gold} />
          <Circle cx={181} cy={65} r={17} fill={colors.surface3} />
          <Path d="M181 49v7" stroke={colors.text} strokeWidth={2} strokeLinecap="round" />
        </Svg> : <View style={s.symbol}><Icon name={symbol[steg]!} size={38} color={colors.gold} /></View>}
      </View>
      {children}
    </View>
  </View>;
}

export function Feltgruppe({ tittel, hoyre, children }: { tittel: string; hoyre?: ReactNode; children: ReactNode }) {
  return <View style={s.gruppe}>
    <View style={[s.rad, { justifyContent: 'space-between' }]}>
      <T weight="semibold" size={14}>{tittel}</T>{hoyre}
    </View>
    {children}
  </View>;
}

export function Neste({ title, onPress, loading, disabled, variant }: {
  title: string; onPress: () => void; loading?: boolean; disabled?: boolean;
  variant?: 'secondary' | 'ghost'; icon?: IconName;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled || loading} onPress={onPress}
    style={[s.knapp, { backgroundColor: variant === 'ghost' ? 'transparent' : variant ? colors.surface3 : colors.text, opacity: disabled ? 0.5 : 1 }]}>
    {loading ? <ActivityIndicator color={variant ? colors.text : colors.bg} /> :
      <T size={16} weight="semibold" style={{ textAlign: 'center' }} color={variant ? colors.text : colors.bg}>{title}</T>}
  </Pressable>;
}

export function Veivalg({ ikon, navn, tekst, velg }: { ikon: IconName; navn: string; tekst: string; velg: () => void }) {
  return <Pressable style={[s.rad, s.valg]} onPress={velg} accessibilityRole="button">
    <Icon name={ikon} color={colors.gold} size={24} />
    <View style={{ flex: 1, gap: 4 }}>
      <T weight="semibold" size={16}>{navn}</T>
      <T color={colors.textDim} size={13}>{tekst}</T>
    </View>
    <Icon name="chevronRight" size={18} />
  </Pressable>;
}

export function Kabel({ vert, oppsett, vent, neste }: { vert: string; oppsett: boolean; vent: () => void; neste: () => void }) {
  const [info, vis] = useState<ReturnType<typeof kabelStatus>>();
  const [feil, settFeil] = useState('');
  const [venter, settVenter] = useState(false);
  useEffect(() => {
    void enhet.hent(vert, '/api/oppsett').then(data => vis(kabelStatus(data))).catch(() => vis('ukjent'));
  }, [vert]);
  const fortsett = async () => {
    settVenter(true);
    try {
      if (!oppsett) {
        await enhet.status(vert);
        neste();
        return;
      }
      // Oppsett-nettet forsvinner når enheten bytter til kabel. Vent på gjenfinning.
      if (info === 'venter') await enhet.send(vert, '/api/oppsett', { kabel: true }, 12000).catch(() => undefined);
      vent();
    } catch { settFeil('Sjekk kabelen og kontroller at telefonen er på samme nett.'); }
    finally { settVenter(false); }
  };
  return <Feltgruppe tittel="Bruk Ethernet">
    <T color={colors.textDim}>Sett en nettverkskabel mellom enheten og ruteren. Vent til porten lyser. Koble telefonen til det samme hjemmenettet.</T>
    {info === 'utenPort' ? <T>Enheten finner ingen Ethernet-port. Gå tilbake og velg Wi-Fi.</T> : <>
      <T size={14}>{info === 'koblet' ? 'Enheten bekrefter Ethernet.' : 'Appen sjekker at enheten svarer på nettet. Lagrede Wi-Fi-nett beholdes.'}</T>
      {feil ? <T color={colors.danger}>{feil}</T> : null}
      <Neste title="Jeg har koblet til kabelen" loading={venter || !info} onPress={fortsett} />
    </>}
  </Feltgruppe>;
}

export function Skyvalg({ vert, id, videre }: { vert: string; id: string; videre: () => void }) {
  const [info, vis] = useState<ReturnType<typeof skyStatus>>();
  const [demo, settDemo] = useState(false);
  const [kode, skriv] = useState('');
  const [feil, settFeil] = useState('');
  const [kobler, settKobler] = useState(false);
  const les = async () => {
    const data = await enhet.hent(vert, '/api/sky');
    settDemo((data as {demo?: boolean} | null)?.demo === true);
    const status = skyStatus(data);
    vis(status);
    return status;
  };
  useEffect(() => { void les().catch(() => vis(null)); }, [vert]);
  const koble = async () => {
    if (!gyldigKode(kode) || kobler) return;
    settKobler(true);
    settFeil('');
    try {
      if (!id || (await enhet.status(vert)).id !== id) {
        settFeil('Kunne ikke bekrefte enheten. Finn den på nytt.');
        return;
      }
      const na = await les();
      if (!na || na.koblet) return;
      const svar = skyStatus(await enhet.send(vert, '/api/sky', { kode }, 22000));
      if (!svar?.koblet) throw Error();
      vis(svar);
    } catch {
      const status = await les().catch(() => null);
      if (!status?.koblet) settFeil('Enheten bekreftet ikke tilkoblingen. Sjekk nettet og prøv med en ny kode.');
    } finally { skriv(''); settKobler(false); }
  };
  return <View style={{ padding: 18, gap: 14 }}>
    {info === undefined ? <ActivityIndicator color={colors.gold} /> :
      info?.koblet ? <>
        <T weight="semibold">Koblet til {info.sted || 'Skjold-hjem'}</T>
        <T color={colors.textDim}>{info.tilkoblet ? 'Enheten har kontakt med skyen.' : 'Enheten er lagt til. Venter på kontakt med skyen.'}</T>
      </> : !info || !id ? <T color={colors.textDim}>Kan ikke bekrefte skystøtte på enheten. Du kan fortsette lokalt og sjekke programvaren senere.</T> : <>
        {demo ? <T color={colors.textDim}>Prøv med DEMO01 i simulatoren. Bruk bare denne prøvekoden.</T> : <>
        <T color={colors.textDim} size={14}>Åpne Skjold-hjem. Under Innstillinger → Steder velger du hjemmet og «Legg til enhet». Skriv koden her innen ti minutter.</T>
        <Neste title="Åpne Skjold-hjem" variant="secondary" disabled={kobler} onPress={() => void Linking.openURL(SKJOLD_CLOUD + '/lyd/').catch(() => settFeil('Kunne ikke åpne Skjold-hjem.'))} />
        </>}
        <TextInput value={kode} editable={!kobler} onChangeText={v => skriv(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          accessibilityLabel="Koblingskode" placeholder="6 tegn" placeholderTextColor={colors.textFaint}
          style={[skjoldStil.input, { textAlign: 'center', fontFamily: fonts.mono, letterSpacing: 4 }]}
          autoCapitalize="characters" autoCorrect={false} keyboardAppearance="dark" maxLength={6} />
        <Neste title="Koble til Skjold Cloud" disabled={!gyldigKode(kode)} loading={kobler} onPress={koble} />
      </>}
    {feil ? <T accessibilityRole="alert" color={colors.danger}>{feil}</T> : null}
    <Neste title={info?.koblet ? 'Fortsett' : 'Fortsett lokalt'} variant={info?.koblet ? undefined : 'ghost'} disabled={kobler} onPress={videre} />
  </View>;
}

const s = StyleSheet.create({
  side: { width: '100%', maxWidth: 570, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 16 },
  nav: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 4 },
  pil: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  prikker: { flexDirection: 'row', gap: 5 },
  ark: { backgroundColor: colors.surface, borderRadius: 30, paddingTop: 16, paddingBottom: 8, borderWidth: 1, borderColor: colors.line },
  symbol: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.gold + '10', borderWidth: 1, borderColor: colors.gold + '44', alignItems: 'center', justifyContent: 'center' },
  gruppe: { marginHorizontal: 18, marginVertical: 14, gap: 12 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  valg: { backgroundColor: colors.surface2, borderRadius: 18, padding: 16 },
  knapp: { minHeight: 52, borderRadius: 27, padding: 12, alignItems: 'center', justifyContent: 'center' },
});
