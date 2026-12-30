import { lagStil, useFarger } from '../../../src/tema';
import { bliMed, forlat } from '../../../modules/klang-lan';
import { Sokepuls } from '../../../src/skjold/Sokepuls';
import { Hoyttaler } from '../../../src/skjold/Hoyttaler';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Bunn, Veiviser, Skyvalg, Kabel, Veivalg, Feltgruppe as Seksjon, Neste as Button } from '../../../src/skjold/Veiviser';
import { router, useLocalSearchParams } from 'expo-router';
import * as IntentLauncher from 'expo-intent-launcher';
import { Screen } from '../../../src/components/Screen';
import { showMenu } from '../../../src/components/Menu';
import { Icon } from '../../../src/components/Icon';
import { Chip, T } from '../../../src/components/ui';
import { Pressable } from '../../../src/components/Trykk';
import { success, warn } from '../../../src/haptics';
import { produktNavn } from '../../../src/cast/lanLogikk';
import { fonts, radius } from '../../../src/theme';
import { LAN_SOK, enhet, huskEnhet, sokEtterEnheter } from '../../../src/skjold/enheter';
import {
  sjekkOppsett, normVert, OPPSETT_PASSORD, OPPSETT_VERT, ROM_FORSLAG, erSattOpp, forrigeSteg, nesteSteg, rensNavn, riktigEnhet, tolkQr,
  type EnhetStatus, type Funnet, type OppsettSteg, type Qr,
} from '../../../src/skjold/logikk';
import { QrSkanner } from '../../../src/skjold/QrSkanner';
import { Produktbilde } from '../../../src/skjold/Produktbilde';
import { useQuery } from '../../../src/hooks';
import { finnPaNettet } from '../../../src/cast/lan';
import { skjoldModell, modeller, type Modell } from '../../../src/skjold/modell';
import { useSkjoldStil } from '../../../src/skjold/ui';
import { BluetoothOppsett } from '../../../src/skjold/BluetoothOppsett';
import { WifiValg } from '../../../src/skjold/WifiValg';
import { Programvare } from '../../../src/skjold/Programvare';

type Vei = 'nett' | 'ny' | 'adresse' | 'qr';
type Kandidat = { vert: string; status: EnhetStatus; sattOpp: boolean };

export default function LeggTilSkjold() {
  const skjoldStil = useSkjoldStil();
  const s = useStil();
  const colors = useFarger();
  const { igjen } = useLocalSearchParams<{ igjen?: string }>();
  const omvalg = normVert(igjen ?? '');
  const [steg, setSteg] = useState<OppsettSteg>('finn');
  const [modell, velgModell] = useState<Modell>();
  const [vei, settVei] = useState<Vei>('nett');
  const [romnavn, settRomnavn] = useState('');
  const [nett, velgNett] = useState<'wifi' | 'kabel'>();
  const [oppdaterer, settOppdaterer] = useState(false);
  const [lagrer, settLagrer] = useState(false);
  const [lagrefeil, settLagrefeil] = useState('');
  const [vert, setVert] = useState('');
  const [status, setStatus] = useState<EnhetStatus | null>(null);
  const [viaOppsettNett, setViaOppsettNett] = useState(false);
  const [ventHjem, setVentHjem] = useState<string | null>(null);

  useEffect(() => () => { void forlat(); }, []);
  const koble = async (v: string, oppsettNett: boolean, forventet?: string): Promise<string | null> => {
    settStartfeil('');
    try {
      const st = await enhet.status(v, 5000);
      if (forventet && !sjekkOppsett(st.id, forventet)) return 'Enheten svarer med en annen kode. Kontroller koden og prøv igjen.';
      if (oppsettNett) velgNett('wifi');
      const ferdig = !oppsettNett && erSattOpp(await enhet.hent(v, '/api/settings').catch(() => ({})));
      setVert(v);
      setStatus(st);
      setViaOppsettNett(oppsettNett);
      success();
      if (ferdig && v !== omvalg) {
        const apne = async (navn?: string) => {
          try {
            if (navn) {
              const fersk = await enhet.status(v);
              if (st.id && fersk.id !== st.id) throw Error('Enheten på adressen har endret seg.');
              await enhet.send(v, '/api/settings', { nameCustom: navn });
            }
            await huskEnhet(v, navn ? { ...st, navn } : st);
            router.replace(`/skjold-enhet?vert=${encodeURIComponent(v)}` as never);
          } catch (e) { settStartfeil((e as Error).message); }
        };
        const navn = rensNavn(romnavn);
        if (modell && navn && navn !== st.navn) {
          showMenu({ title: `Endre rom for ${produktNavn(st.produkt)}?`,
            subtitle: `Enheten er allerede satt opp som «${st.navn}».`,
            actions: [
              { text: `Endre til «${navn}»`, onPress: () => void apne(navn) },
              { text: 'Behold dagens navn', onPress: () => void apne() },
            ] });
        } else await apne();
        return null;
      }
      setSteg(oppsettNett || omvalg ? 'wifi' : 'navn');
      return null;
    } catch {
      warn();
      return oppsettNett
        ? 'Fant ikke enheten. Er telefonen koblet til «Skjold-oppsett»-nettet?'
        : 'Fant ikke en Skjold-enhet på den adressen.';
    }
  };

  const [startfeil, settStartfeil] = useState('');
  const [starter, settStarter] = useState(false);
  const tilbake = () => {
    if (steg === 'finn' && vei === 'ny') { settVei(modell ? 'adresse' : 'nett'); return; }
    if (steg === 'finn' && (modell || vei !== 'nett')) { settVei('nett'); velgModell(undefined); settRomnavn(''); return; }
    const f = forrigeSteg(steg);
    if (ventHjem) { setVentHjem(null); return; }
    if (steg === 'wifi' && nett) { velgNett(undefined); return; }
    if (!f || (omvalg && f === 'finn')) { router.back(); return; }
    if (f === 'finn' && viaOppsettNett) { void forlat(); setViaOppsettNett(false); }
    setSteg(f);
  };
  const neste = () => { const n = nesteSteg(steg); if (n) setSteg(n); };

  const fullfor = async () => {
    if (lagrer || !status) return;
    settLagrer(true);
    settLagrefeil('');
    try {
      const fersk = await enhet.status(vert);
      if (status.id && fersk.id !== status.id) throw Error();
      await enhet.send(vert, '/api/settings', { setupDone: true });
      await huskEnhet(vert, fersk);
      setStatus(fersk);
      success();
      setSteg('klar');
    } catch { settLagrefeil('Kunne ikke fullføre oppsettet. Vent til enheten er på nett og prøv igjen.'); }
    finally { settLagrer(false); }
  };
  const ferdig = (rom = false) => {
    if (rom) { router.dismissTo('/skjold' as never); return; }
    if (vert === omvalg && router.canGoBack()) { router.back(); return; }
    router.replace(`/skjold-enhet?vert=${encodeURIComponent(vert)}` as never);
  };

  if (!LAN_SOK) {
    return (
      <Screen title="Legg til Skjold-enhet" back>
        <T size={14} color={colors.textDim} style={{ margin: 20, lineHeight: 21 }}>
          Oppsettet trenger appen på iPhone, iPad, Android eller Mac, siden en nettleser ikke kan finne enheter på hjemmenettet.
        </T>
      </Screen>
    );
  }

  return (
    <Veiviser steg={steg}
        overskrift={steg === 'finn' && !omvalg ? vei === 'ny' ? 'Nytt nett' : modell ? 'Oppsett' : vei === 'qr' ? 'QR-kode' : vei === 'adresse' ? 'Manuelt' : 'Legg til enhet' : undefined}
        tilbake={steg === 'klar' ? () => ferdig(true) : tilbake}
        lukk={() => router.canGoBack() ? router.back() : router.dismissTo('/skjold' as never)}>
      {omvalg && steg === 'finn' && <Seksjon tittel="Gjenta oppsett">
        <T>Gå gjennom nettverk, rom og lyd på {omvalg}. Du beholder innstillingene du ikke endrer.</T>
        <Button title="Start oppsett" loading={starter} onPress={async () => {
          settStarter(true);
          settStartfeil((await koble(omvalg, false)) ?? '');
          settStarter(false);
        }} />
      </Seksjon>}
      {startfeil ? <T style={[skjoldStil.feil, { margin: 20 }]}>{startfeil}</T> : null}
      {steg === 'finn' && !starter && !omvalg ? <Finn koble={koble} vei={vei} settVei={settVei} modell={modell}
        velgModell={velgModell} romnavn={romnavn} settRomnavn={settRomnavn} /> : null}

      {steg === 'wifi' && !ventHjem && !nett && <>
        <Produktbilde produkt={status?.produkt} bredde={220} hoyde={132} />
        <Tittel tittel="Koble til nettet" tekst="Hvordan vil du koble enheten til hjemmenettet?" />
        <View style={{ padding: 16, gap: 10 }}>
          <Veivalg ikon="radio" navn="Wi-Fi" tekst="Velg et trådløst nettverk." velg={() => velgNett('wifi')} />
          <Veivalg ikon="server" navn="Ethernet" tekst="Bruk nettverkskabel og hopp over Wi-Fi." velg={() => velgNett('kabel')} />
        </View>
        {!viaOppsettNett && <Bunn><Button title="Behold dagens nettverk" variant="ghost" onPress={neste} /></Bunn>}
      </>}
      {steg === 'wifi' && !ventHjem && nett === 'kabel' &&
        <Kabel vert={vert} oppsett={viaOppsettNett} vent={() => { void forlat(); setVentHjem('Ethernet'); }} neste={neste} />}
      {steg === 'wifi' && !ventHjem && nett === 'wifi' ? (
        <>
          <Tittel tittel="Koble til Wi-Fi" tekst={viaOppsettNett ? 'Velg hjemmenettet. Enheten slår av oppsett-nettet og kobler til.' : `${status?.navn ?? 'Enheten'} er allerede på nettet. Velg et annet nett, eller behold det den har.`} />
          {viaOppsettNett && status?.id && <View style={{ marginHorizontal: 20, alignItems: 'center', gap: 8 }}>
            <Produktbilde produkt={status.produkt} bredde={190} hoyde={105} />
            <T size={14} weight="semibold">{produktNavn(status.produkt)} · {status.id.replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase()}</T>
            <T size={13} color={colors.textDim}>Kontroller at koden stemmer med enheten før du deler Wi-Fi.</T>
          </View>}
          <Seksjon tittel="Nett enheten ser">
            <WifiValg vert={vert} onKoblet={({ ssid, venter }) => {
              if (viaOppsettNett || venter) { void forlat(); setVentHjem(ssid); }
              else neste();
            }} />
          </Seksjon>
          {!viaOppsettNett ? <View style={{ margin: 16 }}><Button title="Behold nettet" variant="ghost" onPress={neste} /></View> : null}
        </>
      ) : null}

      {steg === 'wifi' && ventHjem ? (
        <VentPaHjemmenett ssid={ventHjem} kabel={nett === 'kabel'} id={status?.id} onFunnet={(v, funnet) => {
          setVentHjem(null);
          setViaOppsettNett(false);
          setVert(v);
          setStatus(funnet);
          setSteg('navn');
        }} />
      ) : null}

      {steg === 'navn' ? <NavnSteg vert={vert} start={rensNavn(romnavn) || status?.navn || ''} onLagret={(n) => { setStatus((x) => (x ? { ...x, navn: n } : x)); neste(); }} /> : null}

      {steg === 'sky' && <>
        <Tittel tittel="Skjold Cloud" tekst="Del enheten med familien og styr musikken når du er borte." />
        <Skyvalg ny={!omvalg} vert={vert} id={status?.id ?? ''} videre={neste} />
      </>}
      {steg === 'test' ? (
        <>
          <Tittel tittel="Sjekk lyden" tekst="Senk volumet først. Trykk på én høyttaler om gangen og sjekk at tonen kommer fra riktig side." />
          <View style={s.test}>
            {([['L', 'Venstre'], ['R', 'Høyre']] as const).map(([k, navn]) => (
              <Pressable key={k} style={s.testKnapp} accessibilityRole="button" accessibilityLabel={`Spill tone i ${navn.toLowerCase()}`}
                onPress={() => void enhet.send(vert, '/api/test', { channel: k }, 12_000).catch(() => warn())}>
                <Hoyttaler bredde={112} />
                <T size={13} color={colors.textDim}>{navn}</T>
              </Pressable>
            ))}
          </View>
          <Bunn><Button title="Fortsett" onPress={neste} /></Bunn>
        </>
      ) : null}

      {steg === 'programvare' ? (
        <>
          <View style={{ padding: 16 }}>
            <Programvare vert={vert} navn={status?.navn} modell={produktNavn(status?.produkt)} vedAktiv={settOppdaterer} />
          </View>
          {lagrefeil ? <T style={[skjoldStil.feil, { margin: 18 }]}>{lagrefeil}</T> : null}
          <Bunn><Button title="Fullfør oppsett" disabled={oppdaterer} loading={lagrer} onPress={fullfor} /></Bunn>
        </>
      ) : null}
      {steg === 'klar' && <>
        <Tittel tittel={status?.navn || 'Enheten er klar'} tekst="Oppsettet er fullført. For å spille i flere rom velger du Sone på rommet som skal styre musikken." />
        <Bunn>
          <Button title="Vis rom og soner" onPress={() => ferdig(true)} />
          <Button title="Åpne enheten" variant="ghost" onPress={() => ferdig()} />
        </Bunn>
      </>}
    </Veiviser>
  );
}

function Tittel({ tittel, tekst }: { tittel: string; tekst: string }) {
  const colors = useFarger();
  return (
    <View style={{ marginHorizontal: 20, marginTop: 10, gap: 8 }}>
      <T accessibilityRole="header" size={31} weight="bold" style={{ textAlign: 'center', letterSpacing: -1 }}>{tittel}</T>
      <T size={16} color={colors.textDim} style={{ lineHeight: 24, textAlign: 'center' }}>{tekst}</T>
    </View>
  );
}

/** Steg 1: enheter på nettet, adresse/QR-tekst, eller oppsett-nettet for en enhet uten nett. */
function Finn({ koble, vei, settVei, modell, velgModell, romnavn, settRomnavn }: {
  koble: (vert: string, oppsettNett: boolean, forventet?: string) => Promise<string | null>;
  vei: Vei; settVei: (v: Vei) => void; modell?: Modell; velgModell: (m?: Modell) => void;
  romnavn: string; settRomnavn: (n: string) => void;
}) {
  const skjoldStil = useSkjoldStil();
  const s = useStil();
  const colors = useFarger();
  const lyrion = useQuery(finnPaNettet, [], LAN_SOK && vei === 'nett');
  const radioer = lyrion.data?.filter(o => o.connected && o.kind === 'skjold' && skjoldModell(o.product) === 'rost') ?? [];
  const [kandidater, setKandidater] = useState<Kandidat[] | null>(null);
  const [skann, settSkann] = useState<Qr>();
  const [tekst, setTekst] = useState('');
  const [feil, setFeil] = useState('');
  const [opptatt, setOpptatt] = useState(false);
  const [hotspot, setHotspot] = useState<{ ssid?: string; passord: string } | null>(null);

  const let_ = async () => {
    setKandidater(null);
    const funnet = await sokEtterEnheter(3000).catch(() => []);
    const ut = await Promise.all(funnet.map(async (f) => {
      try {
        const st = await enhet.status(f.vert);
        const sattOpp = erSattOpp(await enhet.hent(f.vert, '/api/settings').catch(() => ({})));
        return { vert: f.vert, status: st, sattOpp };
      } catch {
        return null;
      }
    }));
    // Nye enheter først.
    setKandidater(ut.filter((x): x is Kandidat => Boolean(x)).sort((a, b) => Number(a.sattOpp) - Number(b.sattOpp)));
  };
  useEffect(() => { void let_(); }, []);

  const proev = async (v: string, oppsettNett: boolean) => {
    setOpptatt(true);
    setFeil('');
    const f = await koble(v, oppsettNett);
    setOpptatt(false);
    if (f) setFeil(f);
  };

  const [kode, settKode] = useState('');
  const aktiv = useRef(true);
  useEffect(() => { aktiv.current = true; return () => { aktiv.current = false; }; }, []);
  const par = async (ssid: string, passord: string) => {
    if (opptatt) return;
    setOpptatt(true);
    setFeil('');
    try {
      await bliMed(ssid, passord);
      // Telefonen kan trenge noen sekunder på å få IP-adresse etter godkjenning.
      for (let i = 0; i < 8 && aktiv.current; i++) {
        const st = await enhet.status(OPPSETT_VERT, 1400).catch(() => null);
        if (st) {
          if (!aktiv.current) return;
          const info = await enhet.hent(OPPSETT_VERT, '/api/oppsett') as { active?: boolean; ssid?: string };
          if (!info?.active || !info.ssid || !sjekkOppsett(st.id, info.ssid) ||
              (ssid !== 'Skjold-oppsett-' && ssid !== info.ssid)) throw Error('Sjekk oppsettkoden på enheten.');
          if (modell && skjoldModell(st.produkt) && skjoldModell(st.produkt) !== modell)
            throw Error('Fant en annen modell. Skann koden på riktig enhet.');
          if (!aktiv.current) return;
          const feil = await koble(OPPSETT_VERT, true, info.ssid);
          if (feil) throw Error(feil);
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 750));
      }
      throw Error('Enheten svarer ikke. Sjekk at den står i oppsettmodus.');
    } catch (e) {
      await forlat();
      if (aktiv.current) setFeil((e as Error).message || 'Koble til manuelt og prøv igjen.');
    } finally { if (aktiv.current) setOpptatt(false); }
  };

  const fraTekst = () => {
    const q = tolkQr(tekst);
    if (!q) { setFeil('Skriv en adresse, for eksempel 192.0.2.20, eller lim inn teksten fra QR-koden.'); return; }
    if (q.type === 'wifi') { settVei('ny'); setHotspot({ ssid: q.ssid, passord: q.passord }); setFeil(''); return; }
    void proev(q.vert, false);
  };

  const [filter, settFilter] = useState('');
  const alle = [
    ...(kandidater ?? []).map(k => ({ id: k.vert, produkt: k.status.produkt, navn: k.status.navn,
      ny: !k.sattOpp, velg: () => void proev(k.vert, false) })),
    ...radioer.map(o => ({ id: o.id, produkt: 'rost', navn: o.name, ny: false,
      velg: () => router.dismissTo('/skjold' as never) })),
  ];
  const leter = !kandidater || (lyrion.loading && !alle.length);
  const funn = alle.filter(k => (k.navn + ' ' + produktNavn(k.produkt)).toLowerCase().includes(filter.trim().toLowerCase()));

  return (
    <>
      {vei === 'qr' && <View style={s.finn}>
        <T size={20} weight="extrabold">{skann ? 'Kontroller QR-koden' : 'Skann QR-kode'}</T>
        {!skann ? <QrSkanner funnet={settSkann} /> : <>
          <T>{skann.type === 'wifi' ? skann.ssid : skann.vert}</T>
          <T color={colors.textDim}>Fortsett bare hvis koden tilhører enheten din.</T>
          <Button title={skann.type === 'wifi' ? 'Koble til enheten' : 'Fortsett'} loading={opptatt} onPress={() => {
            if (skann.type === 'wifi') { setHotspot(skann); void par(skann.ssid, skann.passord); }
            else void proev(skann.vert, false);
          }} />
          {skann.type === 'wifi' && <Button title="Koble til manuelt" variant="ghost" disabled={opptatt} onPress={() => { setHotspot(skann); settVei('ny'); setFeil(''); }} />}
          <Button title="Skann på nytt" variant="ghost" disabled={opptatt} onPress={() => { settSkann(undefined); setFeil(''); }} />
        </>}
      </View>}
      {vei === 'nett' && <View style={s.finn}>
        <View style={[s.sok, Platform.OS === 'android' && { borderRadius: 26, minHeight: 50, backgroundColor: colors.lys ? colors.surface2 : '#2b292a' }]}>
          <Icon name="search" color={colors.textDim} size={19} />
          <TextInput value={filter} onChangeText={settFilter} accessibilityLabel="Søk etter rom eller modell"
            placeholder="Søk etter rom eller modell" placeholderTextColor={colors.textFaint} autoCorrect={false}
            style={{ flex: 1, minHeight: 46, color: colors.text, fontSize: 15, fontFamily: fonts.regular }} />
          {filter ? <Pressable onPress={() => settFilter('')} accessibilityRole="button" accessibilityLabel="Tøm søk" hitSlop={10}>
            <Icon name="close" size={18} />
          </Pressable> : null}
        </View>
        <BluetoothOppsett filter={filter} opptatt={opptatt} fortsett={v => koble(v, false)} sok={let_} />
        {leter ? <View style={{ alignItems: 'center', gap: Platform.OS === 'ios' ? 12 : 20, paddingVertical: Platform.OS === 'ios' ? 8 : 22 }}>
          <Sokepuls />
          <T weight="bold" size={23} accessibilityLiveRegion="polite">Søker etter enheter …</T>
          <T size={14} color={colors.textDim}>La enheten stå på mens vi søker på Wi-Fi.</T>
        </View> : <>
          {!funn.length && <View style={{ alignItems: 'center', gap: 12, paddingVertical: 16 }}>
            <Icon name="search" size={40} color={colors.gold} />
            <T weight="bold" size={22}>{filter ? 'Ingen treff' : 'Ingen enheter på Wi-Fi'}</T>
            <T size={14} color={colors.textDim}>{filter ? 'Prøv et annet rom eller modellnavn.' : 'Velg modellen din for å starte paring.'}</T>
          </View>}
          {funn.map((k, i) => i === 0 ?
          <View key={k.id} style={{ gap: 7 }}>
            <Produktbilde produkt={k.produkt} bredde={310} hoyde={184} />
            <T weight="semibold" size={12} color={colors.teal}>●  {k.ny ? 'FUNNET I NÆRHETEN' : 'PÅ DETTE NETTET'}</T>
            <T weight="extrabold" size={28}>{produktNavn(k.produkt)}</T>
            <T size={14} color={colors.textDim}>{k.navn} · {k.ny ? 'Klar for oppsett' : 'Allerede lagt til på nettet'}</T>
            <Pressable accessibilityRole="button" disabled={opptatt} style={s.gull} onPress={k.velg}>
              <T color={colors.bg} weight="bold">{opptatt ? 'Kobler til …' : k.ny ? 'Sett opp ' + produktNavn(k.produkt) : 'Åpne ' + k.navn}</T>
            </Pressable>
          </View> :
          <Pressable key={k.id} onPress={k.velg} disabled={opptatt} style={s.kandidat} accessibilityRole="button">
            <Produktbilde produkt={k.produkt} bredde={88} hoyde={64} />
            <View style={{ flex: 1 }}><T weight="semibold">{k.navn}</T>
              <T size={13} color={colors.textDim}>{produktNavn(k.produkt)}</T></View>
            <T color={colors.gold} size={13}>{k.ny ? 'Sett opp' : k.produkt === 'rost' ? 'Vis' : 'Åpne'}</T>
          </Pressable>)}
        </>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T weight="bold" style={{ flex: 1 }}>{funn.length ? 'Velg en annen modell' : 'Velg modell manuelt'}</T>
          <Pressable accessibilityRole="button" disabled={opptatt || leter} style={s.lenke}
            onPress={() => { setFeil(''); settFilter(''); lyrion.reload(); void let_(); }}>
            <T size={13} color={leter ? colors.textDim : colors.gold}>↻  Søk igjen</T>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {modeller.map(m => <Pressable key={m} accessibilityRole="button" disabled={opptatt}
            onPress={() => { velgModell(m); setHotspot(null); setFeil(''); settVei(m === 'rost' ? 'adresse' : 'ny'); }}
            style={{ width: 103, padding: 8, gap: 5, alignItems: 'center', backgroundColor: colors.surface2, borderRadius: 18 }}>
            <Produktbilde produkt={m} bredde={86} hoyde={60} />
            <T size={13} weight="semibold">{produktNavn(m).replace('Skjold ', '')}</T>
          </Pressable>)}
        </ScrollView>
        <View style={{ backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: 15 }}>
          {([['qr','grid','Skann QR-kode'],['adresse','settings','Finner du ikke enheten?']] as const).map(([v,ikon,t],i) =>
            <Pressable key={v} accessibilityRole="button" disabled={opptatt}
              style={[s.kandidat,{borderTopWidth:i ? StyleSheet.hairlineWidth : 0,borderColor:colors.line}]}
              onPress={() => { settVei(v); settSkann(undefined); setFeil(''); }}>
              <Icon name={ikon} color={colors.gold} size={19} />
              <T style={{ flex: 1 }} weight="medium" size={14}>{t}</T>
              <Icon name="chevronRight" size={16} color={colors.textDim} />
            </Pressable>)}
        </View>
      </View>}
      {vei === 'ny' && <View style={s.finn}>
        <Produktbilde produkt={modell ?? 's1'} bredde={285} hoyde={168} />
        <T color={colors.gold} weight="semibold" size={13}>{produktNavn(modell)} · Wi-Fi</T>
        <T weight="extrabold" size={26}>Gjør klar for paring</T>
        <T size={15}>{modell === 's1' ? 'Åpne Wi-Fi på S1 og velg «Med telefonen (QR)». Vent til koden vises.' : 'Slå på enheten. Uten et kjent nett eller en nettverkskabel starter den sitt eget oppsettsnett.'}</T>
        {!hotspot && <Button title="Skann QR-kode" disabled={opptatt} variant="secondary" onPress={() => { settSkann(undefined); settVei('qr'); }} />}
        {!hotspot && <>
          <T size={14} color={colors.textDim}>Søk i nærheten. Hvis du har flere enheter, skriv de fire siste tegnene i «Skjold-oppsett-…».</T>
          <TextInput value={kode} onChangeText={v => settKode(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            editable={!opptatt} maxLength={4} autoCapitalize="characters" autoCorrect={false} placeholder="AB12"
            accessibilityLabel="Oppsettkode" placeholderTextColor={colors.textFaint} style={s.felt} />
        </>}
        <Button title={hotspot || kode ? 'Koble til enheten' : 'Finn oppsettnett i nærheten'} disabled={!hotspot && !!kode && kode.length !== 4} loading={opptatt}
          onPress={() => void par(hotspot?.ssid ?? 'Skjold-oppsett-' + kode, hotspot?.passord || OPPSETT_PASSORD)} />
        <T weight="semibold">Manuell tilkobling</T>
        <View style={{ gap: 4 }}>
          <T size={13} color={colors.textDim}>1. Åpne Wi-Fi-innstillingene på telefonen.</T>
          <T size={13} color={colors.textDim}>2. Koble til «{hotspot?.ssid ?? 'Skjold-oppsett-…'}» med passordet {hotspot?.passord || OPPSETT_PASSORD}.</T>
          <T size={13} color={colors.textDim}>3. Bli på nettet selv uten internett. Kom tilbake hit og trykk «Jeg er koblet til».</T>
        </View>
        {Platform.OS === 'android' ? (
          <Button title="Åpne Wi-Fi-innstillinger" disabled={opptatt} variant="secondary" icon="settings" onPress={() => void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.WIFI_SETTINGS).catch(() => undefined)} />
        ) : null}
        <Button title="Jeg er koblet til" onPress={() => void proev(OPPSETT_VERT, true)} loading={opptatt} />
        <Button title="Enheten er allerede på nett" disabled={opptatt} variant="ghost" onPress={() => { velgModell(undefined); settVei('nett'); void let_(); }} />
      </View>}

      {vei === 'adresse' && !modell && <View style={s.finn}>
        <T size={20} weight="extrabold">Velg modell</T>
        <T size={15} color={colors.textDim}>Hvilken enhet vil du legge til?</T>
        {modeller.map(m => <Pressable key={m} accessibilityRole="button" onPress={() => { velgModell(m); setFeil(''); }}
          style={s.modellkort}>
          <View style={{ flex: 1, gap: 8 }}>
            <T size={17} weight="bold">{produktNavn(m)}</T>
            <T size={13} color={colors.textDim}>{m === 'generisk' ? 'Kun programvare' : 'Velg modell'} ›</T>
          </View>
          <View style={{ width: '51%' }}><Produktbilde produkt={m} bredde={180} hoyde={116} /></View>
        </Pressable>)}
      </View>}
      {vei === 'adresse' && modell && <View style={s.finn}>
        <View style={s.stortKort}>
          <Produktbilde produkt={modell} bredde={288} hoyde={194} />
          <T size={21} weight="extrabold">{produktNavn(modell)}</T>
          <T size={13} style={{ fontFamily: fonts.mono }} color={colors.textDim}>Valgt manuelt</T>
        </View>
        {modell !== 'rost' && <>
          <T weight="semibold" size={14}>Rom</T>
          <TextInput value={romnavn} onChangeText={settRomnavn} accessibilityLabel="Rom" maxLength={20}
            placeholder="For eksempel Arbeidsrom" placeholderTextColor={colors.textFaint} style={s.felt} />
        </>}
      </View>}
      {vei === 'adresse' && modell === 'rost' && <Seksjon tittel="Koble Røst til Lyrion">
        <T>Når skjermen viser RECOVERY, kobler du til Wi-Fi-nettet Skjold-Rost. Velg hjemmenettet på oppsettsiden og trykk «Exit Recovery».</T>
        <T>Gå tilbake til hjemmenettet. Når Lyrion finner radioen, vises den under «Andre høyttalere».</T>
        <Button title="Søk igjen" onPress={() => { velgModell(undefined); settVei('nett'); lyrion.reload(); void let_(); }} />
      </Seksjon>}
      {vei === 'adresse' && modell !== 'rost' && <View style={s.finn}>
        {modell && <BluetoothOppsett filter="" opptatt={opptatt} fortsett={v => koble(v, false)} sok={let_} />}
        <T weight="semibold" size={14}>Adresse eller QR-tekst</T>
        <TextInput value={tekst} onChangeText={setTekst} onSubmitEditing={fraTekst} placeholder="For eksempel 192.0.2.20"
          placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardType={Platform.OS === 'ios' ? 'url' : 'default'}
          keyboardAppearance={colors.lys ? 'light' : 'dark'} style={s.felt} accessibilityLabel="Adressen til enheten" />
        <Pressable accessibilityRole="button" style={[s.gull, (!tekst.trim() || opptatt) && { opacity: 0.6 }]}
          onPress={fraTekst} disabled={!tekst.trim() || opptatt}>
          <T color={colors.bg} weight="bold">{opptatt ? 'Kobler til …' : 'Legg til enhet'}</T>
        </Pressable>
      </View>}
      {vei === 'adresse' && modell !== 'rost' && <Pressable accessibilityRole="button" disabled={opptatt}
        style={s.lenke} onPress={() => { setFeil(''); setHotspot(null); settVei('ny'); }}>
        <T color={colors.gold}>Gjør klar for paring</T>
      </Pressable>}
      {feil ? <T size={13} style={[skjoldStil.feil, { marginHorizontal: 20, marginTop: 12 }]}>{feil}</T> : null}
    </>
  );
}

/** Etter Wi-Fi fra oppsett-nettet: telefonen må tilbake på hjemmenettet. Vi leter til enheten dukker opp der. */
function VentPaHjemmenett({ ssid, kabel, id, onFunnet }: { ssid: string; kabel: boolean; id?: string; onFunnet: (vert: string, st: EnhetStatus) => void }) {
  const skjoldStil = useSkjoldStil();
  const s = useStil();
  const colors = useFarger();
  const [forsok, setForsok] = useState(0);
  const [andre, setAndre] = useState<Funnet[]>([]);
  const ferdig = useRef(false);
  const [feil, settFeil] = useState('');
  const sjekk = async (f: Funnet, aktiv: () => boolean) => {
    const st = await enhet.status(f.vert).catch(() => null);
    if (!aktiv() || ferdig.current) return;
    if (!st || !riktigEnhet(id, st.id, f.vert)) {
      settFeil('Kunne ikke bekrefte enheten på det nye nettet.');
      return;
    }
    ferdig.current = true;
    onFunnet(f.vert, st);
  };
  useEffect(() => {
    let levende = true;
    const runde = async () => {
      while (levende && !ferdig.current) {
        const funnet = await sokEtterEnheter(3000).catch(() => []);
        // Samme id som på oppsett-nettet. Uten id (eldre enheter) velger du selv blant dem appen finner.
        const treff = funnet.find((f) => id && f.id === id);
        if (treff && levende) await sjekk(treff, () => levende);
        if (levende) { setAndre(funnet.filter(f => riktigEnhet(id, f.id, f.vert))); setForsok((n) => n + 1); }
        await new Promise((r) => setTimeout(r, 3000));
      }
    };
    void runde();
    return () => { levende = false; };
  }, [id]);
  return (
    <>
      <Tittel tittel="Finner enheten på nytt" tekst={kabel ? 'Koble telefonen til hjemmenettet. Vi leter etter enheten som du koblet til med kabel.' : `Enheten kobler seg til «${ssid}». Appen leter automatisk. Hvis det tar tid, sjekk at mobilen er på samme nett.`} />
      <View style={{ margin: 20, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <ActivityIndicator color={colors.gold} />
        <T size={13} color={colors.textDim}>Leter etter enheten{forsok ? ` (${forsok})` : ''} …</T>
      </View>
      {feil ? <T style={[skjoldStil.feil, { margin: 16 }]}>{feil}</T> : null}
      {andre.length ? (
        <Seksjon tittel="Er det en av disse?">
          {andre.map((f) => (
            <Pressable key={f.vert} onPress={() => void sjekk(f, () => true)} style={s.kandidat} accessibilityRole="button">
              <Produktbilde produkt={f.produkt} bredde={70} hoyde={50} />
              <T size={15} style={{ flex: 1 }}>{f.navn}</T>
              <T size={13} color={colors.gold}>Velg</T>
            </Pressable>
          ))}
        </Seksjon>
      ) : null}
      {Platform.OS === 'android' ? (
        <View style={{ marginHorizontal: 16, marginTop: 16 }}>
          <Button title="Åpne Wi-Fi-innstillinger" variant="secondary" icon="settings" onPress={() => void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.WIFI_SETTINGS).catch(() => undefined)} />
        </View>
      ) : null}
      <T size={13} color={colors.textDim} style={{ marginHorizontal: 20, marginTop: 16, lineHeight: 20 }}>
        {kabel ? 'Sjekk kabelen og ruteren hvis enheten ikke dukker opp.' : 'Hvis oppsett-nettet kommer tilbake, koble til igjen og sjekk Wi-Fi-passordet.'}
      </T>
    </>
  );
}

function NavnSteg({ vert, start, onLagret }: { vert: string; start: string; onLagret: (n: string) => void }) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [navn, setNavn] = useState(start.slice(0, 20));
  const [eget, setEget] = useState(!!start && !ROM_FORSLAG.includes(start));
  const [lagrer, setLagrer] = useState(false);
  const [feil, setFeil] = useState('');
  const lagre = async () => {
    const n = rensNavn(navn);
    if (!n) return;
    setLagrer(true);
    try {
      await enhet.send(vert, '/api/settings', { nameCustom: n });
      success();
      onLagret(n);
    } catch (e) {
      setFeil((e as Error).message);
    } finally {
      setLagrer(false);
    }
  };
  return (
    <>
      <Tittel tittel="Hvor står enheten?" tekst="Navnet vises i appene, i AirPlay og på skjermen. Det kan endres senere." />
      <View style={[skjoldStil.rad, { marginHorizontal: 16, marginTop: 24, justifyContent: 'center' }]}>
        {ROM_FORSLAG.map((r) => <Chip key={r} label={r} active={!eget && navn === r} onPress={() => { setEget(false); setNavn(r); }} />)}
        <Chip label="Eget navn" active={eget} onPress={() => { setEget(true); if (ROM_FORSLAG.includes(navn)) setNavn(''); }} />
      </View>
      {eget ? (
        <View style={{ marginHorizontal: 16, marginTop: 12, gap: 6 }}>
          <TextInput value={navn} onChangeText={setNavn} maxLength={20} autoFocus placeholder="For eksempel Hytta" placeholderTextColor={colors.textFaint} keyboardAppearance={colors.lys ? 'light' : 'dark'} style={skjoldStil.input} accessibilityLabel="Eget navn" />
          <T size={12} color={colors.textDim}>Maks 20 tegn.</T>
        </View>
      ) : null}
      {feil ? <T size={13} style={[skjoldStil.feil, { marginHorizontal: 20, marginTop: 12 }]}>{feil}</T> : null}
      <Bunn><Button title={rensNavn(navn) ? "Velg " + rensNavn(navn) : "Fortsett"} onPress={() => void lagre()} loading={lagrer} disabled={!rensNavn(navn)} /></Bunn>
    </>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  sok: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10, borderRadius: 14, backgroundColor: colors.surface2, marginBottom: 8 },
  finn: { marginHorizontal: 18, marginTop: 12, gap: 12 },
  stortKort: { backgroundColor: colors.surface2, borderRadius: 26, padding: 18, gap: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.line },
  modellkort: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface2, padding: 12, paddingLeft: 16, borderRadius: 22, borderWidth: 1, borderColor: colors.line },
  gull: { alignSelf: 'stretch', backgroundColor: colors.gold, borderRadius: 24, minHeight: 48, marginTop: 8, justifyContent: 'center', alignItems: 'center' },
  lenke: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  felt: { ...useSkjoldStil.forTema(colors).input, backgroundColor: colors.surface3, minHeight: 50, borderRadius: 14 },
  kandidat: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  test: { flexDirection: 'row', gap: 12, marginHorizontal: 16, marginTop: 16 },
  testKnapp: { flex: 1, minHeight: 150, paddingVertical: 10, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.line },
}));
