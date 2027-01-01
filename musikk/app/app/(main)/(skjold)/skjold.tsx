import { useFarger } from '../../../src/tema';
import { useFaneTopp } from '../../../src/faneTopp';
import { Rom } from '../../../src/demo/Rom';
import { useMainWidth } from '../../../src/components/Shell';
import { TopActions } from '../../../src/components/TopBar';
import { usePlayerValue } from '../../../src/player';
import { NATIVE_TABS } from '../../../src/nav';
import { panelRom } from '../../../src/brettLayout';
import { EnhetPanel } from '../../../src/skjold/EnhetPanel';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AndreSpillere, useUtganger } from '../../../src/skjold/AndreSpillere';
import { getItem, setItem } from '../../../src/storage';
import { festetRom, veksleFeste } from '../../../src/skjold/romvalg';
import { Romoversikt } from '../../../src/skjold/Romoversikt';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Glass } from '../../../src/components/Glass';
import { Screen } from '../../../src/components/Screen';
import { Button, Toppknapp, T } from '../../../src/components/ui';
import { api } from '../../../src/api';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/toast';
import { fordelRom, slaSammen } from '../../../src/skjold/logikk';
import { LAN_SOK, huskede, enhetsliste, useHuskedeEndret, type EnhetRad } from '../../../src/skjold/enheter';

// Skjold-fanen: Skjold-enhetene på nettet (og de appen husker), med status, og rommene som spiller sammen.
// Erstatter etter hvert den egne Skjold-appen. Enhetene styres direkte på port 8765, som i Skjold-appen.

const FESTET = 'skjold.festedeRom';

export default function SkjoldFane() {
  if (api.demo) return <DemoRom />;
  return <MineRom />;
}
function DemoRom() {
  const ref = useFaneTopp();
  return <ScrollView ref={ref} contentContainerStyle={{padding:24,paddingBottom:160}}><Rom justerer={()=>{}} /></ScrollView>;
}
function MineRom() {
  const colors = useFarger();
  const [festet, settFestet] = useState<string[] | null>(null);
  const [lagrer, settLagrer] = useState(false);
  useEffect(() => {
    void getItem(FESTET).then(raw => settFestet(festetRom(raw))).catch(() => toast('Kunne ikke hente festede rom.'));
  }, []);
  const fest = async (id: string) => {
    if (!festet || lagrer) return;
    settLagrer(true);
    try {
      const neste = veksleFeste(festet, id);
      await setItem(FESTET, JSON.stringify(neste));
      settFestet(neste);
    } catch { toast('Kunne ikke lagre festede rom.'); }
    finally { settLagrer(false); }
  };
  const endret = useHuskedeEndret();
  const server = useUtganger();
  const lagret = useQuery(huskede, [endret], LAN_SOK);
  const q = useQuery(() => enhetsliste(), [endret], LAN_SOK);
  // Hent status på nytt når fanen vises, og hvert 10. sekund mens den er åpen.
  useFocusEffect(useCallback(() => {
    if (!LAN_SOK) return;
    const id = setInterval(q.reload, 10_000);
    return () => clearInterval(id);
  }, [q.reload]));

  // Spinneren bare når du drar ned selv, ikke ved den automatiske oppdateringen.
  const [trakk, setTrakk] = useState(false);
  useEffect(() => { if (!q.loading) setTrakk(false); }, [q.loading]);
  const leggTil = () => router.push('/skjold-ny' as never);

  const rang = (r: EnhetRad) => r.id && festet?.includes(r.id) ? festet.indexOf(r.id) : Infinity;
  const { lokale: rader, viaSky } = useMemo(() => {
    const lokale: EnhetRad[] = q.data ?? slaSammen([], lagret.data ?? []).map(r => ({ ...r, kobler: q.loading }));
    return fordelRom([...lokale].sort((a, b) => rang(a) - rang(b)), api.loggedIn ? server.data?.outputs ?? [] : []);
  }, [q.data, q.loading, lagret.data, festet, server.data, api.loggedIn]);
  const [valgt, velg] = useState('');
  const rom = panelRom(useMainWidth(), NATIVE_TABS && Platform.OS === 'ios' && Platform.isPad && api.loggedIn, rader, valgt);
  useEffect(() => { if (rom) velg(rom.vert); }, [rom?.vert]);
  const oppdater = () => {
    if (LAN_SOK) { setTrakk(true); q.reload(); }
    server.reload();
  };
  const topp = <View style={s.topp}>
    <T accessibilityRole="header" weight="extrabold" size={30} style={{ flex: 1, letterSpacing: -0.9 }}>{rom ? 'Enheter' : 'Skjold'}</T>
    <Toppknapp glass icon="refresh" size={22} label="Oppdater enheter" onPress={oppdater} />
    {LAN_SOK && <Toppknapp glass icon="plus" size={26} label="Legg til Skjold-enhet" onPress={leggTil} />}
  </View>;
  if (!LAN_SOK) return <Screen hideHeader>{topp}<AndreSpillere server={server} sky={viaSky} /></Screen>;
  const liste = (
    <>
      {topp}
      {!api.loggedIn ? (
        <View style={s.info}>
          <T size={14} color={colors.textDim}>Lokal styring på dette nettet. Logg inn for å åpne musikkbiblioteket.</T>
          <Button title="Til innlogging" variant="secondary" onPress={() => router.dismissTo('/login')} />
        </View>
      ) : null}
      {!rader.length && !viaSky.length && (!q.data && q.loading || !server.data && server.loading) ? (
        <View style={s.info}>
          <T weight="bold" size={20}>Rom og soner</T>
          <T size={14} color={colors.textDim}>Ser etter Skjold-enheter …</T>
        </View>
      ) : null}
      {q.data && !rader.length && !viaSky.length && !(server.loading && !server.data) ? (
        <View style={s.info}>
          <T weight="bold" size={20}>Fant ingen Skjold-enheter</T>
          <T size={14} color={colors.textDim} style={{ lineHeight: 21 }}>
            Telefonen må være på samme nett som enhetene. Trykk på pluss øverst for å sette opp en ny enhet.
          </T>
        </View>
      ) : null}
      {rader.length > 0 && <Romoversikt valgtVert={rom?.vert} onVelg={rom ? r => velg(r.vert) : undefined} rader={rader} festet={festet} fest={fest} oppdater={q.reload} />}
      <AndreSpillere oppdatert={q.data} server={server} sky={viaSky} />
    </>
  );
  if (!rom) return <Screen hideHeader onRefresh={oppdater} refreshing={trakk}>{liste}</Screen>;
  return <Romliste vert={rom.vert} oppdater={oppdater} trakk={trakk}>{liste}</Romliste>;
}

function Romliste({ vert, oppdater, trakk, children }: { vert: string; oppdater: () => void; trakk: boolean; children: React.ReactNode }) {
  const ref = useFaneTopp();
  return <Romkolonner vert={vert}>
    <View style={{ flex: 46, minWidth: 0 }}>
      <ScrollView ref={ref} contentInsetAdjustmentBehavior="never"
        refreshControl={<RefreshControl refreshing={trakk} onRefresh={oppdater} />}>
        {children}
      </ScrollView>
    </View>
  </Romkolonner>;
}

function Romkolonner({ vert, children }: { vert: string; children: React.ReactNode }) {
  const colors = useFarger();
  const { bottom } = useSafeAreaInsets();
  const mini = usePlayerValue(s => s.queue.length > 0);
  return (
    <View style={{ flex: 1, flexDirection: 'row', paddingTop: 10, paddingRight: 20, paddingBottom: bottom + (mini ? 82 : 10) }}>
      <Stack.Screen options={{
        headerShown: true, headerTransparent: false, headerLargeTitle: false, title: '',
        headerStyle: { backgroundColor: colors.bg },
        unstable_headerLeftItems: () => [
          { type: 'custom', element: <T size={22} weight="bold">Skjold</T>, hidesSharedBackground: true },
        ],
        unstable_headerRightItems: () => [{ type: 'custom', hidesSharedBackground: true,
          element: <Glass interactive radius={22} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(28,28,28,0.55)'} style={{ height: 44, paddingHorizontal: 12, justifyContent: 'center' }}>
            <TopActions />
          </Glass> }],
      }} />
      {children}
      <View style={{ flex: 54, minWidth: 0, borderRadius: 30, overflow: 'hidden', backgroundColor: colors.surface,
        borderWidth: 1, borderColor: colors.line, paddingTop: 12 }}>
        <EnhetPanel key={vert} vert={vert} panel />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  topp: { width: '100%', maxWidth: 760, paddingHorizontal: 16, gap: 8, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', marginTop: 6, },
  info: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 16, marginTop: 20, gap: 8 },
});
