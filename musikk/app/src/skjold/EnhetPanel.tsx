import { direkteVolum } from './direkteVolum';
import { Lydvalg, kildeIkon } from './Lydvalg';
import { EqBand } from './EqBand';
import { SpillerRull } from './SpillerRull';
import { Produktbilde } from './Produktbilde';
import { Avspilling } from './Avspilling';
import { Pressable } from '../components/Trykk';
import { Oppsettmeny, Innstillinger } from './Oppsett';
import { Kildevalg } from './Kildevalg';
import { Rommaaling } from './Rommaaling';
import { Utstyrsvalg } from './Utstyrsvalg';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../components/Glass';
import { Screen } from '../components/Screen';
import { Icon, type IconName } from '../components/Icon';
import { showMenu } from '../components/Menu';
import { Button, Chip, ErrorView, IconButton, Loading, T } from '../components/ui';
import { toast } from '../toast';
import { select, success, tap, warn } from '../haptics';
import { produktNavn } from '../cast/lanLogikk';
import { colors, fonts, radius } from '../theme';
import { enhet, glemEnhet, huskEnhet, huskede } from './enheter';
import {
  EQ_BAND, EQ_FORVALG, EQ_KILDER, ROM_FORSLAG, eqKropp, eqProfil, kildeNavn, rensNavn,
  settBand, velgForvalg, type EqProfil,
} from './logikk';
import { Linje, Seksjon, StatusPrikk, VolumLinje, produktIkon, skjoldStil } from './ui';
import { WifiValg } from './WifiValg';
import { TouchLys, Radiofavoritter } from './Enhetsvalg';
import { Programvare } from './Programvare';

// Én Skjold-enhet: spilles nå, volum, kilde, lyd (EQ, romkorreksjon, høyttalerprofil), navn, Wi-Fi, programvare og
// omstart. Samme kall som Skjold-appen (V4Sound, V4RoomEQ, V4Speakers, V4Settings, DeviceUpdateView).

/** Inngangen på enheten → nøkkelen for EQ-en til den kilden. */
const EQ_FOR_KILDE: Record<string, string> = { airplay: 'air', bt: 'bt', radio: 'radio', aux: 'aux', aux2: 'aux', usb: 'usb' };

export function EnhetPanel({ vert, panel = false }: { vert: string; panel?: boolean }) {
  const [st, setSt] = useState<Awaited<ReturnType<typeof enhet.detaljer>> | null>(null);
  const [feil, setFeil] = useState('');
  // Volum mens du drar: ikke la statusen hoppe tilbake før enheten har tatt det.
  const volumVersjon = useRef(0);
  const volumVenter = useRef(false);

  const hent = useCallback(async () => {
    if (!vert) return;
    try {
      const versjon = volumVersjon.current;
      const s = await enhet.detaljer(vert);
      setSt((gml) => ((volumVenter.current || versjon !== volumVersjon.current) && gml ? { ...s, volum: gml.volum } : s));
      setFeil('');
    } catch (e) {
      setFeil((e as Error).message);
    }
  }, [vert]);

  const volum = useMemo(() => direkteVolum(
    v => enhet.send(vert, '/api/volume', { volume: v }, 2000),
    feil => {
      volumVenter.current = false;
      volumVersjon.current++;
      if (feil) { warn(); toast('Kunne ikke bekrefte volumet.'); }
      void hent();
    },
  ), [hent, vert]);
  useEffect(() => () => { volum.stopp(); volumVenter.current = false; }, [volum]);

  useFocusEffect(useCallback(() => {
    void hent();
    const id = setInterval(() => void hent(), 3000);
    return () => clearInterval(id);
  }, [hent]));

  // Husk enheten når du har åpnet den (den står da i lista selv om mDNS ikke svarer).
  useEffect(() => { if (!panel && st && vert) void huskede().then((h) => { if (!h.some((x) => x.vert === vert)) void huskEnhet(vert, st); }); }, [Boolean(st), vert, panel]);

  const send = async (sti: string, body: unknown = {}, ok?: string) => {
    try {
      await enhet.send(vert, sti, body);
      if (ok) toast(ok);
      void hent();
      return true;
    } catch (e) {
      warn();
      toast((e as Error).message);
      return false;
    }
  };

  const [romVersjon, oppdaterRom] = useState(0);
  const [justererEq, settJustererEq] = useState(false);
  const lyd = useLyd(vert, st?.kilde ? EQ_FOR_KILDE[st.kilde] : undefined);
  const insets = useSafeAreaInsets();
  const { top, bottom } = panel ? { top: 0, bottom: 0 } : insets;
  const [hoyde, settHoyde] = useState(0);
  const [utvidet, visMer] = useState(false);
  if (!vert || !st) {
    const status = !vert ? <ErrorView message="Ugyldig adresse." /> : feil
      ? <ErrorView message={feil + ' Er du på samme nett som enheten?'} onRetry={() => void hent()} />
      : <Loading />;
    return panel ? status : <Screen title="Skjold" back>{status}</Screen>;
  }

  const lyst = !panel && st.pa && !!(st.spiller || st.tittel);
  const blekk = lyst ? colors.bgDeep : colors.text;
  const sekundar = lyst ? '#42372C' : colors.textDim;
  const settVolum = (v: number) => {
    volumVenter.current = true;
    setSt((s) => (s ? { ...s, volum: v } : s));
    volum.endre(v, true);
  };

  const innhold = (
    <>
      <View style={[s.innhold, { minHeight: Math.max(0, hoyde - top) }]}>
        <View style={s.rad}>
          <Enhetsknapp>
            {panel ? <IconButton icon="speaker" label="Åpne enhet i fullskjerm"
              onPress={() => router.push(('/skjold-enhet?vert=' + encodeURIComponent(vert)) as never)} />
              : <IconButton icon="back" label="Tilbake"
              onPress={() => router.canGoBack() ? router.back() : router.replace('/skjold')} />}
          </Enhetsknapp>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T size={18} weight="bold" numberOfLines={2}>{st.navn}</T>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <StatusPrikk pa={!feil} />
              <T size={12} color={colors.textDim}>{produktNavn(st.produkt)}{!st.pa ? ' · Standby' : st.demp ? ' · Dempet' : panel ? ' · ' + kildeNavn(st.kilde) : ''}</T>
            </View>
          </View>
          <Enhetsknapp power>
            <IconButton icon="power" label={st.pa ? 'Slå av' : 'Slå på'} color={st.pa ? colors.gold : colors.textDim}
              onPress={() => void send('/api/power', { on: !st.pa })} />
          </Enhetsknapp>
        </View>
        {lyd.aktivProfil && <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 9, paddingHorizontal: 16, paddingVertical: 12 }}>
          {EQ_FORVALG.map(([navn], i) => {
            const valgt = lyd.aktivProfil?.preset === i;
            return <Pressable key={navn} accessibilityRole="button" accessibilityState={{ selected: valgt }}
              style={[s.profil, valgt && { backgroundColor: '#FFF4D8', borderColor: '#FFF4D8' }]}
              onPress={() => lyd.aktivProfil && lyd.endre(velgForvalg(lyd.aktivProfil, i), EQ_FOR_KILDE[st.kilde])}>
              <T weight="semibold" size={13} color={valgt ? colors.bg : colors.text}>{navn}</T>
            </Pressable>;
          })}
        </ScrollView>}
        <View style={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8 }}>
          <Produktbilde produkt={st.produkt} bredde={panel ? 480 : 340} hoyde={panel ? Math.min(186, Math.max(108, hoyde - 540)) : Math.min(184, Math.max(100, hoyde - top - bottom - 590))} />
        </View>
        <View style={[s.panel, { paddingBottom: Math.max(8, bottom) }]}>
          <VolumLinje verdi={st.volum} onEndre={v => volum.endre(v)}
            onAvbryt={() => { volum.stopp(); volumVenter.current = false; void hent(); }}
            onSlipp={settVolum} deaktivert={!st.pa}
            demping={{ aktiv: st.demp, bytt: () => void send('/api/mute', { mute: !st.demp }) }} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Lydvalg tittel="Velg kilde" info={st.navn} aktiv={st.kilde} valg={st.kilder.map(k => ({
              id: k, navn: kildeNavn(k), ikon: kildeIkon(k), velg: () => void send('/api/input', { input: k }),
            }))}>
              <View style={s.mellom}>
                <View style={s.ikon}><Icon name={kildeIkon(st.kilde)} color={colors.bg} /></View>
                <Icon name="chevronDown" size={18} />
              </View>
              <View style={s.valgtekst}>
                <T weight="semibold" size={14} numberOfLines={2} style={{ flexShrink: 1 }}>{kildeNavn(st.kilde)}</T>
                <T size={12} color={colors.textDim}>Kilde</T>
              </View>
            </Lydvalg>
            <View style={s.valg}>
              <View style={s.mellom}>
                <View style={s.ikon}><Icon name={st.natt !== undefined ? 'moon' : 'mute'} color={colors.bg} /></View>
                {st.natt !== undefined ?
                  <Switch accessibilityLabel="Nattmodus" value={st.natt} onValueChange={on => void send('/api/night', { on })} /> :
                  <Switch accessibilityLabel="Demp lyden" value={st.demp} onValueChange={mute => void send('/api/mute', { mute })} />}
              </View>
              <View style={s.valgtekst}>
                <T weight="semibold" size={14} style={{ flexShrink: 1 }}>{st.natt !== undefined ? 'Nattmodus' : 'Demp lyden'}</T>
                <T size={12} color={colors.textDim}>{(st.natt ?? st.demp) ? 'På' : 'Av'}</T>
              </View>
            </View>
          </View>
          <View style={[s.spiller, panel && { backgroundColor: '#283348' }, lyst && { backgroundColor: '#F6D590' }]}>
            {lyst && !!st.omslag && <Image accessible={false} pointerEvents="none" source={{ uri: st.omslag }}
              blurRadius={40} style={[StyleSheet.absoluteFill, { opacity: 0.26 }]} />}
            <View style={s.topp}>
              <View style={s.bilde}>
                {st.omslag ? <Image source={{ uri: st.omslag }} style={StyleSheet.absoluteFill} /> : <Icon name={produktIkon(st.produkt)} size={40} color={colors.gold} />}
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <T size={17} color={blekk} weight="bold" numberOfLines={2}>{st.pa ? st.tittel || kildeNavn(st.kilde) : 'Standby'}</T>
                <T size={14} color={sekundar} numberOfLines={1}>{!st.pa ? produktNavn(st.produkt) : st.artist || (st.tittel ? kildeNavn(st.kilde) : st.spiller ? 'Spiller' : 'Stille')}</T>
              </View>
              <IconButton icon="more" label="Flere avspillingsvalg" color={blekk} onPress={() => showMenu({
                title: st.navn,
                actions: [
                  { text: st.demp ? 'Slå på lyden' : 'Demp lyden', onPress: () => void send('/api/mute', { mute: !st.demp }) },
                  ...(st.natt !== undefined ? [{ text: st.natt ? 'Slå av nattmodus' : 'Slå på nattmodus', onPress: () => void send('/api/night', { on: !st.natt }) }] : []),
                ],
              })} />
            </View>
            {st.starterPaNytt ? <T size={13} color={lyst ? blekk : colors.gold} style={{ marginHorizontal: 20 }}>Enheten starter på nytt …</T> : null}
            {feil ? <T size={13} style={[skjoldStil.feil, { marginHorizontal: 20 }]}>{feil}</T> : null}

            <Avspilling lyst={lyst} spiller={st.spiller} posisjon={st.posisjon} varighet={st.varighet} direkte={st.pa && st.spiller && st.kilde === 'radio'}
              spol={st.kanSpole ? pos => void send('/api/seek', { pos }) : undefined}
              send={action => { tap(); void send('/api/transport', { action }); }} />
          </View>
          <Pressable style={s.utvid} accessibilityRole="button" accessibilityState={{ expanded: utvidet }} onPress={() => visMer(!utvidet)}>
            <Icon name="settings" size={18} /><T weight="semibold" size={14}>{panel ? 'Lyd og oppsett' : 'Kilder og brytere'}</T>
            <Icon name={utvidet ? 'chevronUp' : 'chevronDown'} size={16} color={colors.gold} />
          </Pressable>
        </View>
      </View>
      {utvidet && <>
      {!!st.kilder.length && <Seksjon tittel="Kilde">
        <View style={skjoldStil.rad}>
          {st.kilder.map(k => {
            const valgt = st.kilde === k;
            const farge = valgt ? colors.bgDeep : colors.text;
            return <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: valgt }}
              style={[s.inngang, valgt && s.valgtInngang]}
              onPress={() => { select(); void send('/api/input', { input: k }); }}>
              <Icon name={kildeIkon(k)} size={19} color={farge} />
              <T size={13} weight="semibold" color={farge} style={{ flex: 1 }}>{kildeNavn(k)}</T>
              {valgt && <Icon name="check" size={16} color={farge} />}
            </Pressable>;
          })}
        </View>
      </Seksjon>}
      <Seksjon tittel="Brytere">
        <View>
          <Bryter ikon="power" tittel="Påslått" under={st.pa ? 'Spiller når enheten mottar lyd' : 'Standby'}
            verdi={st.pa} sett={on => void send('/api/power', { on })} />
          <Bryter skille ikon="mute" tittel="Demp lyden" verdi={st.demp} sett={mute => void send('/api/mute', { mute })} />
          {st.rele !== undefined && <Bryter skille ikon="speaker" tittel="Høyttalerrelé" under="Slå av høyttalerne uten å slå av enheten"
            verdi={st.rele} sett={on => void send('/api/speaker_relay', { on })} />}
          {st.natt !== undefined && <Bryter skille ikon="moon" tittel="Nattmodus"
            verdi={st.natt} sett={on => void send('/api/night', { on })} />}
        </View>
        {st.usb !== undefined && <Linje tittel="USB-bryter">
          <View style={skjoldStil.rad}>{st.navnUsb.map((navn, i) => <Chip key={i} label={navn} active={st.usb === i+1}
            onPress={() => void send('/api/usbsw', { pc: i+1 })} />)}</View>
        </Linje>}
        <T selectable size={11} color={colors.textFaint} style={{ fontFamily: fonts.mono }}>{vert}</T>
      </Seksjon>
      </>}
      <Lyd vert={vert} lyd={lyd} justerer={settJustererEq} />
      <Oppsettmeny key={vert} rader={[
        { navn: 'Lyd og kilder', ikon: 'waves', info: 'Volum, Bluetooth og tale', innhold: <>
          <Innstillinger tittel="Volum" felt={st.panel.lyd} send={send} />
          <Kildevalg valg={st.valg} send={send} />
        </> },
        ...(st.panel.skjerm.length || st.panel.strom.length || st.produkt.toLowerCase() === 'touch' ? [{
          navn: st.produkt === 'touch' ? 'Skjold Touch' : st.panel.skjerm.length ? 'Skjerm og strøm' : 'Strøm',
          ikon: 'moon' as const, info: st.produkt === 'touch' ? 'Rolle, startside, lys og standby' : 'Visning og oppvåkning',
          innhold: <>
            <Innstillinger tittel={st.produkt === 'touch' ? 'Touch' : 'Skjerm og lys'} felt={st.panel.skjerm} send={send} />
            <Innstillinger tittel="Strøm" felt={st.panel.strom} send={send} />
            {st.produkt.toLowerCase() === 'touch' && <TouchLys vert={vert} />}
          </>,
        }] : []),
        { navn: 'Rom og høyttalere', ikon: 'speaker', info: 'Måling, testlyd, surround og programtillegg', innhold: <>
          <Rommaaling key={vert} vert={vert} lagret={() => oppdaterRom(v => v + 1)} />
          <Hoyttalerprofil key={'h'+romVersjon} vert={vert} />
          <Romkorreksjon key={'r'+romVersjon} vert={vert} />
          <Utstyrsvalg versjon={romVersjon} vert={vert} />
        </> },
        { navn: 'Radio', ikon: 'radio', info: 'Kanaler og favoritter', innhold: <Radiofavoritter vert={vert} /> },
        { navn: 'Enhet og nettverk', ikon: 'settings', info: 'Navn, Wi-Fi, oppdatering og nytt oppsett', innhold: <>
          <Navn vert={vert} navn={st.navn} onLagret={(n) => { setSt((x) => (x ? { ...x, navn: n } : x)); void huskEnhet(vert, { ...st, navn: n }); }} />
          <WifiSeksjon vert={vert} />
          <Seksjon tittel="Programvare">
            <Programvare vert={vert} navn={st.navn} modell={produktNavn(st.produkt)} />
          </Seksjon>
          <Seksjon tittel="Enheten">
            <Button title="Kjør oppsett på nytt" icon="settings" variant="secondary"
              onPress={() => router.push(`/skjold-ny?igjen=${encodeURIComponent(vert)}` as never)} />
            <Button title="Start på nytt" icon="refresh" variant="secondary" onPress={() => showMenu({
              title: `Starte ${st.navn} på nytt?`,
              subtitle: 'Musikken stopper. Enheten er tilbake etter et minutt.',
              actions: [{ text: 'Start på nytt', icon: 'refresh', destructive: true, onPress: () => void send('/api/reboot', {}, 'Starter på nytt …') }],
            })} />
            <Button title="Glem enheten" icon="trash" variant="ghost" onPress={() => showMenu({
              title: `Glemme ${st.navn}?`,
              subtitle: 'Den forsvinner fra lista til appen finner den på nettet igjen. Ingenting endres på enheten.',
              actions: [{ text: 'Glem', icon: 'trash', destructive: true, onPress: () => { void glemEnhet(vert); if (!panel) router.back(); } }],
            })} />
          </Seksjon>
        </> },
      ]} />
      {!panel && <View style={{ height: 32 }} />}
    </>
  );
  return (
    <View style={{ flex: 1 }} onLayout={e => settHoyde(e.nativeEvent.layout.height)}>
      {panel ? (
        <SpillerRull scrollEnabled={!justererEq} contentInsetAdjustmentBehavior="never">
          {innhold}
        </SpillerRull>
      ) : (
        <Screen hideHeader scrollEnabled={!justererEq} rulleflate={SpillerRull} onRefresh={() => void hent()}>
          {innhold}
        </Screen>
      )}
    </View>
  );
}

/** EQ per kilde (fem bånd, ±12 dB), forvalg, loudness og høyttalertest. */
function useLyd(vert: string, aktiv?: string) {
  const [innst, setInnst] = useState<unknown>();
  const [kilde, setKilde] = useState(aktiv ?? 'air');
  const [feil, setFeil] = useState('');
  const [forsok, last] = useState(0);
  const vent = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => { if (aktiv) setKilde(aktiv); }, [aktiv]);
  useEffect(() => {
    if (!vert) return;
    let her = true;
    setInnst(undefined);
    setFeil('');
    void enhet.hent(vert, '/api/settings').then(data => { if (her) setInnst(data); })
      .catch(e => { if (her) setFeil((e as Error).message); });
    return () => { her = false; };
  }, [vert, forsok]);
  const profil = innst ? eqProfil(innst, kilde) : null;
  const aktivProfil = innst && aktiv ? eqProfil(innst, aktiv) : null;
  const endre = (ny: EqProfil, inngang = kilde) => {
    const kropp = eqKropp(inngang, ny);
    setInnst((gml: unknown) => {
      const o = (gml ?? {}) as Record<string, unknown>;
      const s0 = (o.settings ?? o) as Record<string, unknown>;
      const eq = { ...((s0.eq as Record<string, unknown>) ?? {}), ...kropp.eq };
      return o.settings ? { ...o, settings: { ...s0, eq } } : { ...o, eq };
    });
    // Et raskt kildebytte skal ikke avbryte lagringen for den forrige inngangen.
    const id = vert + '/' + inngang;
    clearTimeout(vent.current.get(id));
    vent.current.set(id, setTimeout(() => {
      vent.current.delete(id);
      void enhet.send(vert, '/api/settings', kropp).catch(e => {
        toast((e as Error).message);
        last(n => n + 1);
      });
    }, 400));
  };
  return { aktivProfil, profil, kilde, setKilde, endre, feil, proev: () => last(n => n + 1) };
}

function Bryter({ ikon, tittel, under, verdi, sett, skille }: {
  ikon: IconName; tittel: string; under?: string; verdi: boolean; sett: (on: boolean) => void; skille?: boolean;
}) {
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

function Lyd({ vert, lyd, justerer }: { justerer: (aktiv: boolean) => void; vert: string; lyd: ReturnType<typeof useLyd> }) {
  const { profil, kilde, setKilde, endre } = lyd;
  return (
    <Seksjon tittel="Equalizer" hoyre={<T size={12} weight="medium" color={colors.gold} style={s.omrade}>±12 dB</T>}>
      <View style={skjoldStil.rad}>
        <Lydvalg tittel="Inngang" info="Velg hvilken inngang du vil justere." aktiv={kilde}
          valg={EQ_KILDER.map(([k, navn]) => ({ id: k, navn, ikon: kildeIkon(k), velg: () => setKilde(k) }))} />
        {profil && <Lydvalg tittel="Lydprofil" aktiv={String(profil.preset)}
          valg={EQ_FORVALG.map(([navn], i) => ({ id: String(i), navn, velg: () => endre(velgForvalg(profil, i)) }))} />}
      </View>
      {lyd.feil ? <ErrorView message={lyd.feil} onRetry={lyd.proev} /> : !profil ? <Loading /> : (
        <>
          <View style={{ flexDirection: 'row', paddingTop: 4, marginHorizontal: -6 }}>
            {EQ_BAND.map((b, i) => <EqBand justerer={justerer} key={kilde + b.hz} {...b} verdi={profil.eq[i] ?? 0}
              sett={db => endre(settBand(profil, i, db))} />)}
          </View>
          <View style={s.strek}>
            <Bryter ikon="waves" tittel="Loudness" under="Mer bass og diskant på lavt volum"
              verdi={profil.loud} sett={loud => endre({ ...profil, loud })} />
          </View>
        </>
      )}
      <Button title="Test høyttalerne" variant="secondary" icon="speaker" onPress={async () => {
        // 440 Hz i venstre, så høyre (POST /api/test).
        try {
          await enhet.send(vert, '/api/test', { channel: 'L' }, 12_000);
          await new Promise((r) => setTimeout(r, 300));
          await enhet.send(vert, '/api/test', { channel: 'R' }, 12_000);
        } catch (e) { toast((e as Error).message); }
      }} />
    </Seksjon>
  );
}

type Plugin = { id: string; enabled?: boolean; cfg?: { filters?: unknown[] } };

/** Romkorreksjon (pluginen «roomeq»): vis og slå av/på. */
function Romkorreksjon({ vert }: { vert: string }) {
  const [rq, setRq] = useState<Plugin | null | undefined>(undefined);
  const last = () => void enhet.hent(vert, '/api/plugins')
    .then((j) => setRq(((j as { plugins?: Plugin[] })?.plugins ?? []).find((p) => p.id === 'roomeq') ?? null))
    .catch(() => setRq(null));
  useEffect(last, [vert]);
  if (rq === undefined || rq === null) return null;
  const filtre = rq.cfg?.filters?.length ?? 0;
  return (
    <Seksjon tittel="Romkorreksjon">
      <Linje tittel="Romkorreksjon" under={filtre ? `${filtre} filtre målt for rommet` : 'Ikke målt ennå. Velg Rom under Måling og testlyd.'}>
        <Switch
          value={Boolean(rq.enabled)}
          disabled={!filtre && !rq.enabled}
          onValueChange={(enabled) => void enhet.send(vert, '/api/plugins/roomeq', { enabled }).then(() => { success(); last(); }).catch((e) => toast((e as Error).message))}
          trackColor={{ true: colors.gold }}
        />
      </Linje>
    </Seksjon>
  );
}

type Hoyttalere = { enabled?: boolean; active_filters?: unknown[]; profile?: { brand?: string; model?: string; certified?: boolean } };
type Treff = { id: string; merke?: string; modell?: string; antall?: number; sertifisert?: boolean };

/** Høyttalerprofil: delte profiler fra Skjold Cloud (søk og ta i bruk), og av/på. */
function Hoyttalerprofil({ vert }: { vert: string }) {
  const [h, setH] = useState<Hoyttalere | null | undefined>(undefined);
  const [sok, setSok] = useState('');
  const [treff, setTreff] = useState<Treff[] | null>(null);
  const [melding, setMelding] = useState('');
  useEffect(() => { void enhet.hent(vert, '/api/speakers').then((j) => setH(j as Hoyttalere)).catch(() => setH(null)); }, [vert]);
  if (!h) return null;
  const navn = [h.profile?.brand, h.profile?.model].filter(Boolean).join(' ');

  const finn = async () => {
    if (!sok.trim()) return;
    setMelding('Søker …');
    try {
      const j = (await enhet.hent(vert, `/api/speakers/search?q=${encodeURIComponent(sok.trim())}`, 10_000)) as { results?: Treff[]; offline?: boolean };
      const r = j?.results ?? [];
      setTreff(r);
      setMelding(!r.length ? 'Ingen treff. Lag en egen profil under Måling og testlyd.' : j?.offline ? 'Uten nett: viser bare profiler brukt før.' : '');
    } catch (e) {
      setMelding((e as Error).message);
    }
  };
  const bruk = async (id: string) => {
    try {
      setH((await enhet.send(vert, '/api/speakers', { use: id }, 12_000)) as Hoyttalere);
      success();
      setTreff(null);
      setMelding('Profilen er i bruk.');
    } catch {
      setMelding('Fikk ikke hentet profilen.');
    }
  };

  return (
    <Seksjon tittel="Høyttalerprofil">
      <T size={13} color={colors.textDim}>Retter høyttalernes egen frekvensgang. Romkorreksjonen tar seg av bassen i rommet.</T>
      {navn ? (
        <Linje tittel={navn} under={`${h.profile?.certified ? 'Skjold Sertifisert · ' : ''}${h.active_filters?.length ?? 0} filtre`}>
          <Switch value={Boolean(h.enabled)} onValueChange={(enabled) => void enhet.send(vert, '/api/speakers', { enabled }).then((j) => setH(j as Hoyttalere)).catch((e) => toast((e as Error).message))} trackColor={{ true: colors.gold }} />
        </Linje>
      ) : <T size={14}>Ingen profil valgt.</T>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={sok} onChangeText={setSok} onSubmitEditing={() => void finn()} placeholder="Merke eller modell" placeholderTextColor={colors.textFaint} keyboardAppearance="dark" returnKeyType="search" style={[skjoldStil.input, { flex: 1 }]} accessibilityLabel="Søk etter høyttaler" />
        <Button title="Søk" variant="secondary" onPress={() => void finn()} />
      </View>
      {treff?.map((t) => (
        <Linje key={t.id} tittel={`${t.merke ?? ''} ${t.modell ?? ''}`.trim() || t.id} under={`${t.sertifisert ? 'Skjold Sertifisert · ' : ''}brukt av ${t.antall ?? 1}`}>
          <Button title="Bruk" variant="ghost" onPress={() => void bruk(t.id)} />
        </Linje>
      ))}
      {melding ? <T size={13} color={colors.textDim}>{melding}</T> : null}
    </Seksjon>
  );
}

/** Navnet enheten har i appene, i AirPlay og på skjermen (nameCustom i /api/settings). */
function Navn({ vert, navn, onLagret }: { vert: string; navn: string; onLagret: (n: string) => void }) {
  const [ny, setNy] = useState(navn);
  const [lagrer, setLagrer] = useState(false);
  useEffect(() => setNy(navn), [navn]);
  const lagre = async (n: string) => {
    const r = rensNavn(n);
    if (!r) return;
    setLagrer(true);
    try {
      await enhet.send(vert, '/api/settings', { nameCustom: r });
      success();
      onLagret(r);
      toast('Navnet er lagret');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setLagrer(false);
    }
  };
  return (
    <Seksjon tittel="Navn og rom">
      <View style={skjoldStil.rad}>
        {ROM_FORSLAG.map((r) => <Chip key={r} label={r} active={navn === r} onPress={() => { setNy(r); void lagre(r); }} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={ny} onChangeText={setNy} maxLength={32} placeholder="For eksempel Hytta" placeholderTextColor={colors.textFaint} keyboardAppearance="dark" style={[skjoldStil.input, { flex: 1 }]} accessibilityLabel="Navnet på enheten" />
        <Button title="Lagre" onPress={() => void lagre(ny)} loading={lagrer} disabled={!rensNavn(ny) || rensNavn(ny) === navn} />
      </View>
    </Seksjon>
  );
}

/** Bytt Wi-Fi på enheten (som WifiSettingsView i Skjold-appen). Åpnes på trykk, siden skanningen tar tid. */
function WifiSeksjon({ vert }: { vert: string }) {
  const [apen, setApen] = useState(false);
  return (
    <Seksjon tittel="Wi-Fi">
      {apen ? (
        <WifiValg vert={vert} knapp="Bytt nett" onKoblet={({ ssid }) => {
          setApen(false);
          toast(`Enheten kobler til ${ssid}. Er det et annet nett enn telefonen er på, forsvinner den fra lista.`, 5000);
        }} />
      ) : (
        <Button title="Bytt Wi-Fi-nett" icon="globe" variant="secondary" onPress={() => setApen(true)} />
      )}
    </Seksjon>
  );
}

function Enhetsknapp({ power, children }: { power?: boolean; children: React.ReactNode }) {
  if (Platform.OS !== 'android') return <Glass interactive radius={22} style={s.sirkel}>{children}</Glass>;
  return <View style={[s.sirkel, { width: 50, alignItems: 'center', justifyContent: 'center',
    borderRadius: power ? 15 : 22, backgroundColor: power ? '#594131' : '#2e2c30' }]}>{children}</View>;
}

const s = StyleSheet.create({
  inngang: { flexGrow: 1, flexBasis: '46%', minWidth: 118, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8,
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface2, borderRadius: radius.lg },
  valgtInngang: { backgroundColor: '#FFF0CC' },
  bryter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bryterFelt: { flex: 1, paddingVertical: 6 },
  symbol: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.surface2 },
  strek: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  omrade: { paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.gold + '14', borderRadius: radius.pill, overflow: 'hidden' },
  innhold: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 4 },
  sirkel: { width: 44, height: 44 },
  profil: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 24, borderWidth: 1, borderColor: colors.textFaint },
  panel: { paddingHorizontal: 16, paddingTop: 8, borderTopLeftRadius: 30, borderTopRightRadius: 30, gap: 12, backgroundColor: colors.surface },
  mellom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  ikon: { backgroundColor: colors.text, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  valgtekst: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.text + '24', paddingTop: 10, gap: 4 },
  valg: { flex: 1, backgroundColor: colors.surface3, padding: 13, borderRadius: 22, gap: 12 },
  spiller: { backgroundColor: colors.surface2, padding: 14, borderRadius: 26, gap: 8, overflow: 'hidden' },
  utvid: { minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  topp: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  bilde: { width: 48, height: 48, borderRadius: radius.lg, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
