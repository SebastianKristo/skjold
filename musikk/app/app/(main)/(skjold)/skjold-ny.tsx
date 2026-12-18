import { Hoyttaler } from '../../../src/skjold/Hoyttaler';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Bunn, Veiviser, Skyvalg, Kabel, Veivalg, Feltgruppe as Seksjon, Neste as Button } from '../../../src/skjold/Veiviser';
import { router, useLocalSearchParams } from 'expo-router';
import * as IntentLauncher from 'expo-intent-launcher';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Chip, T } from '../../../src/components/ui';
import { Pressable } from '../../../src/components/Trykk';
import { success, warn } from '../../../src/haptics';
import { produktNavn } from '../../../src/cast/lanLogikk';
import { colors, fonts, radius } from '../../../src/theme';
import { LAN_SOK, enhet, huskEnhet, sokEtterEnheter } from '../../../src/skjold/enheter';
import {
  normVert, OPPSETT_PASSORD, OPPSETT_VERT, ROM_FORSLAG, erSattOpp, forrigeSteg, nesteSteg, rensNavn, riktigEnhet, tolkQr,
  type EnhetStatus, type Funnet, type OppsettSteg,
} from '../../../src/skjold/logikk';
import { Produktbilde } from '../../../src/skjold/Produktbilde';
import { useQuery } from '../../../src/hooks';
import { finnPaNettet } from '../../../src/cast/lan';
import { skjoldModell, modeller, type Modell } from '../../../src/skjold/modell';
import { skjoldStil } from '../../../src/skjold/ui';
import { WifiValg } from '../../../src/skjold/WifiValg';
import { Programvare } from '../../../src/skjold/Programvare';

type Kandidat = { vert: string; status: EnhetStatus; sattOpp: boolean };

export default function LeggTilSkjold() {
  const { igjen } = useLocalSearchParams<{ igjen?: string }>();
  const omvalg = normVert(igjen ?? '');
  const [steg, setSteg] = useState<OppsettSteg>('finn');
  const [nett, velgNett] = useState<'wifi' | 'kabel'>();
  const [oppdaterer, settOppdaterer] = useState(false);
  const [lagrer, settLagrer] = useState(false);
  const [lagrefeil, settLagrefeil] = useState('');
  const [vert, setVert] = useState('');
  const [status, setStatus] = useState<EnhetStatus | null>(null);
  const [viaOppsettNett, setViaOppsettNett] = useState(false);
  const [ventHjem, setVentHjem] = useState<string | null>(null);

  const koble = async (v: string, oppsettNett: boolean): Promise<string | null> => {
    try {
      const st = await enhet.status(v, 5000);
      const ferdig = !oppsettNett && erSattOpp(await enhet.hent(v, '/api/settings').catch(() => ({})));
      setVert(v);
      setStatus(st);
      setViaOppsettNett(oppsettNett);
      success();
      if (ferdig && v !== omvalg) {
        await huskEnhet(v, st);
        router.replace(`/skjold-enhet?vert=${encodeURIComponent(v)}` as never);
        return null;
      }
      setSteg('wifi');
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
    const f = forrigeSteg(steg);
    if (ventHjem) { setVentHjem(null); return; }
    if (steg === 'wifi' && nett) { velgNett(undefined); return; }
    if (!f || (omvalg && f === 'finn')) { router.back(); return; }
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
    <Veiviser steg={steg} tilbake={steg === 'klar' ? () => ferdig(true) : tilbake}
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
      {steg === 'finn' && !starter && !omvalg ? <Finn koble={koble} /> : null}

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
        <Kabel vert={vert} oppsett={viaOppsettNett} vent={() => setVentHjem('Ethernet')} neste={neste} />}
      {steg === 'wifi' && !ventHjem && nett === 'wifi' ? (
        <>
          <Tittel tittel="Koble til Wi-Fi" tekst={viaOppsettNett ? 'Velg hjemmenettet. Enheten slår av oppsett-nettet og kobler til.' : `${status?.navn ?? 'Enheten'} er allerede på nettet. Velg et annet nett, eller behold det den har.`} />
          <Seksjon tittel="Nett enheten ser">
            <WifiValg vert={vert} onKoblet={({ ssid, venter }) => {
              if (viaOppsettNett || venter) setVentHjem(ssid);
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

      {steg === 'navn' ? <NavnSteg vert={vert} start={status?.navn ?? ''} onLagret={(n) => { setStatus((x) => (x ? { ...x, navn: n } : x)); neste(); }} /> : null}

      {steg === 'sky' && <>
        <Tittel tittel="Skjold Cloud" tekst="Del enheten med familien og styr musikken når du er borte." />
        <Skyvalg vert={vert} id={status?.id ?? ''} videre={neste} />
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
  return (
    <View style={{ marginHorizontal: 20, marginTop: 10, gap: 8 }}>
      <T accessibilityRole="header" size={31} weight="bold" style={{ textAlign: 'center', letterSpacing: -1 }}>{tittel}</T>
      <T size={16} color={colors.textDim} style={{ lineHeight: 24, textAlign: 'center' }}>{tekst}</T>
    </View>
  );
}

/** Steg 1: enheter på nettet, adresse/QR-tekst, eller oppsett-nettet for en enhet uten nett. */
function Finn({ koble }: { koble: (vert: string, oppsettNett: boolean) => Promise<string | null> }) {
  const [modell, velgModell] = useState<Modell>();
  const [vei, settVei] = useState<'nett' | 'ny' | 'adresse'>('nett');
  const lyrion = useQuery(finnPaNettet, [], LAN_SOK && vei === 'nett');
  const radioer = lyrion.data?.filter(o => o.connected && o.kind === 'skjold' && skjoldModell(o.product) === 'rost') ?? [];
  const [kandidater, setKandidater] = useState<Kandidat[] | null>(null);
  const [tekst, setTekst] = useState('');
  const [feil, setFeil] = useState('');
  const [opptatt, setOpptatt] = useState(false);
  const [hotspot, setHotspot] = useState<{ ssid?: string; passord: string } | null>(null);

  const let_ = async () => {
    setKandidater(null);
    const funnet = await sokEtterEnheter(3000);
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

  const fraTekst = () => {
    const q = tolkQr(tekst);
    if (!q) { setFeil('Skriv en adresse, for eksempel 192.0.2.20, eller lim inn teksten fra QR-koden.'); return; }
    if (q.type === 'wifi') { settVei('ny'); setHotspot({ ssid: q.ssid, passord: q.passord }); setFeil(''); return; }
    void proev(q.vert, false);
  };

  return (
    <>
      {vei === 'adresse' && modell ? <View style={{ alignItems: 'center', marginTop: 16, gap: 8 }}>
        <Produktbilde produkt={modell} bredde={252} hoyde={144} />
        <T weight="bold">{produktNavn(modell)}</T>
        <Button title="Bytt modell" variant="ghost" onPress={() => velgModell(undefined)} />
      </View> : <Tittel tittel="Finn enheten din" tekst="Koble til strømmen og velg enheten når den vises nedenfor." />}
      <View style={[skjoldStil.rad, { marginHorizontal: 16, marginTop: 24, justifyContent: 'center' }]}>
        {([['nett', 'Automatisk'], ['ny', 'Nytt nett'], ['adresse', 'Manuelt']] as const).map(([id, label]) =>
          <Chip key={id} label={label} active={vei === id} onPress={() => { settVei(id); setFeil(''); }} />)}
      </View>
      {vei === 'nett' && <>
      <Seksjon tittel="På dette nettet" hoyre={kandidater ? <Pressable onPress={() => { lyrion.reload(); void let_(); }} hitSlop={8}><T size={13} color={colors.gold}>Let på nytt</T></Pressable> : null}>
        {!kandidater ? (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <ActivityIndicator color={colors.gold} />
            <T size={13} color={colors.textDim}>Leter etter Skjold-enheter …</T>
          </View>
        ) : !kandidater.length && !radioer.length && !lyrion.loading ? (
          <T size={13} color={colors.textDim}>Ingen enheter funnet. Sjekk at dere er på samme nett, eller velg «Nytt nett».</T>
        ) : kandidater.map((k) => (
          <Pressable key={k.vert} onPress={() => void proev(k.vert, false)} disabled={opptatt} style={s.kandidat} accessibilityRole="button" accessibilityLabel={`${k.status.navn}, ${k.sattOpp ? 'åpne' : 'sett opp'}`}>
            <Produktbilde produkt={k.status.produkt} bredde={92} hoyde={64} />
            <View style={{ flex: 1 }}>
              <T size={15} weight="semibold">{k.status.navn}</T>
              <T size={11} style={{ fontFamily: fonts.mono, color: colors.textFaint }}>{produktNavn(k.status.produkt)}{k.sattOpp ? ' · satt opp' : ' · ny'}</T>
            </View>
            <T size={13} color={colors.gold}>{k.sattOpp ? 'Åpne' : 'Sett opp'}</T>
          </Pressable>
        ))}
        {radioer.map(o => <Pressable key={o.id} style={s.kandidat} accessibilityRole="button"
          onPress={() => router.dismissTo('/skjold' as never)}>
          <Produktbilde produkt="rost" bredde={92} hoyde={64} />
          <View style={{ flex: 1 }}><T weight="semibold">{o.name}</T>
            <T size={13} color={colors.textDim}>Skjold Røst · Lyrion</T></View>
          <T color={colors.gold} size={13}>Vis i oversikten</T>
        </Pressable>)}
      </Seksjon>

      </>}
      {vei === 'ny' && <Seksjon tittel="Koble til oppsett-nettet">
        <T size={14} style={{ lineHeight: 21 }}>
          En ny enhet lager sitt eget nett, «{hotspot?.ssid ?? 'Skjold-oppsett-…'}». Navnet står på skjermen til enheten.
        </T>
        <View style={{ gap: 4 }}>
          <T size={13} color={colors.textDim}>1. Åpne Wi-Fi-innstillingene på telefonen.</T>
          <T size={13} color={colors.textDim}>2. Koble til «{hotspot?.ssid ?? 'Skjold-oppsett-…'}» med passordet {hotspot?.passord || OPPSETT_PASSORD}.</T>
          <T size={13} color={colors.textDim}>3. Kom tilbake hit og trykk «Jeg er koblet til».</T>
        </View>
        {Platform.OS === 'android' ? (
          <Button title="Åpne Wi-Fi-innstillinger" variant="secondary" icon="settings" onPress={() => void IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.WIFI_SETTINGS).catch(() => undefined)} />
        ) : null}
        <Button title="Jeg er koblet til" onPress={() => void proev(OPPSETT_VERT, true)} loading={opptatt} />
      </Seksjon>}

      {vei === 'adresse' && !modell && <Seksjon tittel="Velg modell">
        {modeller.map(m => <Pressable key={m} accessibilityRole="button" onPress={() => velgModell(m)}
          style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface2, padding: 12, borderRadius: 18 }}>
          <View style={{ flex: 1 }}>
            <T weight="semibold">{produktNavn(m)}</T>
            {m === 'generisk' && <T size={12} color={colors.textDim}>Kun programvare</T>}
          </View>
          <Produktbilde produkt={m} bredde={120} hoyde={72} />
        </Pressable>)}
      </Seksjon>}
      {vei === 'adresse' && modell === 'rost' && <Seksjon tittel="Koble Røst til Lyrion">
        <T>Når skjermen viser RECOVERY, kobler du til Wi-Fi-nettet Skjold-Rost. Velg hjemmenettet på oppsettsiden og trykk «Exit Recovery».</T>
        <T>Gå tilbake til hjemmenettet. Når Lyrion finner radioen, vises den under «Andre høyttalere».</T>
        <Button title="Søk igjen" onPress={() => { settVei('nett'); void let_(); }} />
      </Seksjon>}
      {vei === 'adresse' && modell !== 'rost' && <Seksjon tittel="Adresse eller QR-kode">
        <T size={13} color={colors.textDim}>Skriv adressen eller lim inn QR-teksten. Enheten bekrefter modellen ved tilkobling.</T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={tekst} onChangeText={setTekst} onSubmitEditing={fraTekst} placeholder="192.0.2.20" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} keyboardType={Platform.OS === 'ios' ? 'url' : 'default'} keyboardAppearance="dark" style={[skjoldStil.input, { flex: 1 }]} accessibilityLabel="Adressen til enheten" />
          <Button title="Koble til" variant="secondary" onPress={fraTekst} disabled={!tekst.trim() || opptatt} />
        </View>
      </Seksjon>}
      {feil ? <T size={13} style={[skjoldStil.feil, { marginHorizontal: 20, marginTop: 12 }]}>{feil}</T> : null}
    </>
  );
}

/** Etter Wi-Fi fra oppsett-nettet: telefonen må tilbake på hjemmenettet. Vi leter til enheten dukker opp der. */
function VentPaHjemmenett({ ssid, kabel, id, onFunnet }: { ssid: string; kabel: boolean; id?: string; onFunnet: (vert: string, st: EnhetStatus) => void }) {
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
        const funnet = await sokEtterEnheter(3000);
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
      <Tittel tittel="Bytt tilbake til hjemmenettet" tekst={kabel ? 'Koble telefonen til hjemmenettet. Vi leter etter enheten som du koblet til med kabel.' : `Enheten kobler seg til «${ssid}». Åpne Wi-Fi-innstillingene og koble telefonen til samme nett. Appen finner enheten av seg selv.`} />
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
  const [navn, setNavn] = useState(ROM_FORSLAG.includes(start) ? start : '');
  const [eget, setEget] = useState(false);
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
      <Tittel tittel="Velg rom" tekst="Navnet vises i appene, i AirPlay og på skjermen. Det kan endres senere." />
      <View style={[skjoldStil.rad, { marginHorizontal: 16, marginTop: 24, justifyContent: 'center' }]}>
        {ROM_FORSLAG.map((r) => <Chip key={r} label={r} active={!eget && navn === r} onPress={() => { setEget(false); setNavn(r); }} />)}
        <Chip label="Eget navn" active={eget} onPress={() => { setEget(true); if (ROM_FORSLAG.includes(navn)) setNavn(''); }} />
      </View>
      {eget ? (
        <View style={{ marginHorizontal: 16, marginTop: 12, gap: 6 }}>
          <TextInput value={navn} onChangeText={setNavn} maxLength={20} autoFocus placeholder="For eksempel Hytta" placeholderTextColor={colors.textFaint} keyboardAppearance="dark" style={skjoldStil.input} accessibilityLabel="Eget navn" />
          <T size={12} color={colors.textDim}>Maks 20 tegn.</T>
        </View>
      ) : null}
      {feil ? <T size={13} style={[skjoldStil.feil, { marginHorizontal: 20, marginTop: 12 }]}>{feil}</T> : null}
      <Bunn><Button title="Fortsett" onPress={() => void lagre()} loading={lagrer} disabled={!rensNavn(navn)} /></Bunn>
    </>
  );
}

const s = StyleSheet.create({



  kandidat: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  test: { flexDirection: 'row', gap: 12, marginHorizontal: 16, marginTop: 16 },
  testKnapp: { flex: 1, minHeight: 150, paddingVertical: 10, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.line },
});
