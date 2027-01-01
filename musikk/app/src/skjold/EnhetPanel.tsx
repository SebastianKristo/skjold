import { lagStil, useFarger } from '../tema';
import { TaOverRom } from './TaOver';
import { direkteVolum } from './direkteVolum';
import { Lydvalg, kildeIkon } from './Lydvalg';
import { Bryter, Equalizer, Innganger } from './Lydkontroller';
import { SpillerRull } from './SpillerRull';
import { Produktbilde } from './Produktbilde';
import { Avspilling } from './Avspilling';
import { Pressable } from '../components/Trykk';
import { Oppsettmeny, Innstillinger } from './Oppsett';
import { Kildevalg } from './Kildevalg';
import { Rommaaling } from './Rommaaling';
import { Utstyrsvalg } from './Utstyrsvalg';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Screen } from '../components/Screen';
import { Icon } from '../components/Icon';
import { showMenu } from '../components/Menu';
import { Button, Chip, ErrorView, IconButton, Toppknapp, Loading, T } from '../components/ui';
import { toast } from '../toast';
import { success, tap, warn } from '../haptics';
import { produktNavn } from '../cast/lanLogikk';
import { fonts, radius } from '../theme';
import { KontaktFeil, enhet, glemEnhet, huskEnhet, huskede } from './enheter';
import {
  EQ_FORVALG, ROM_FORSLAG, eqKropp, eqProfil, kildeNavn, rensNavn,
  velgForvalg, type EqProfil, type Husket,
} from './logikk';
import { Linje, Seksjon, StatusPrikk, VolumLinje, produktIkon, useSkjoldStil } from './ui';
import { WifiValg } from './WifiValg';
import { TouchLys, Radiofavoritter } from './Enhetsvalg';
import { Programvare } from './Programvare';

// Én Skjold-enhet: spilles nå, volum, kilde, lyd (EQ, romkorreksjon, høyttalerprofil), navn, Wi-Fi, programvare og
// omstart. Samme kall som Skjold-appen (V4Sound, V4RoomEQ, V4Speakers, V4Settings, DeviceUpdateView).

/** Inngangen på enheten → nøkkelen for EQ-en til den kilden. */
const EQ_FOR_KILDE: Record<string, string> = { airplay: 'air', bt: 'bt', radio: 'radio', aux: 'aux', aux2: 'aux', usb: 'usb' };

export function EnhetPanel({ vert, panel = false }: { vert: string; panel?: boolean }) {
  const skjoldStil = useSkjoldStil();
  const s = useStil();
  const colors = useFarger();
  const [st, setSt] = useState<Awaited<ReturnType<typeof enhet.detaljer>> | null>(null);
  const [feil, setFeil] = useState<Error | null>(null);
  const [sjekker, settSjekker] = useState(false);
  const [lagret, settLagret] = useState<Husket>();
  const nesteId = useRef(0);
  const henter = useRef(0);
  useEffect(() => {
    void huskede().then(liste => settLagret(liste.find(x => x.vert === vert)));
  }, [vert]);
  // Volum mens du drar: ikke la statusen hoppe tilbake før enheten har tatt det.
  const volumVersjon = useRef(0);
  const volumVenter = useRef(false);

  const hent = useCallback(async () => {
    if (!vert) return;
    // Et eldre svar må ikke overskrive status etter en ny kommando eller gjenoppkobling.
    const foresporsel = ++nesteId.current;
    henter.current = foresporsel;
    try {
      const versjon = volumVersjon.current;
      const s = await enhet.detaljer(vert);
      if (foresporsel !== henter.current) return;
      setSt((gml) => ((volumVenter.current || versjon !== volumVersjon.current) && gml ? { ...s, volum: gml.volum } : s));
      setFeil(null);
    } catch (e) {
      if (foresporsel !== henter.current) return;
      setFeil(e instanceof Error ? e : new Error('Kunne ikke hente enhetsstatus.'));
    } finally {
      if (foresporsel === henter.current) {
        henter.current = 0;
        settSjekker(false);
      }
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
    const id = setInterval(() => { if (!henter.current) void hent(); }, 3000);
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
  useEffect(() => { if (!utvidet) settJustererEq(false); }, [utvidet]);
  const tilbake = panel
    ? <Toppknapp glass icon="speaker" label="Åpne enhet i fullskjerm"
        onPress={() => router.push(('/skjold-enhet?vert=' + encodeURIComponent(vert)) as never)} />
    : <Toppknapp glass icon="back" label="Tilbake"
        onPress={() => router.canGoBack() ? router.back() : router.replace('/skjold')} />;
  if (vert && feil) {
    const frakoblet = feil instanceof KontaktFeil;
    const produkt = st?.produkt || lagret?.produkt;
    const navn = st?.navn || lagret?.navn || produktNavn(produkt);
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.bg }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: top + 8, paddingBottom: bottom + 16 }}>
        <View style={[s.innhold, { flexGrow: 1 }]}>
          <View style={s.rad}>
            {utvidet ? <Toppknapp glass icon="back" label="Tilbake til spilleren" onPress={() => visMer(false)} /> : tilbake}
            <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
              <T weight="bold" size={18} numberOfLines={2}>{navn}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold }} />
                <T size={13} color={colors.gold}>{frakoblet ? 'Frakoblet' : 'Status utilgjengelig'}</T>
              </View>
            </View>
            <View style={s.avKnapp}><Icon name="power" color={colors.textFaint} /></View>
          </View>
          <View style={{ flexGrow: 1, justifyContent: 'center', padding: 20, opacity: 0.7 }}>
            <Produktbilde produkt={produkt || 'generic'} bredde={panel ? 480 : 340} hoyde={170} />
          </View>
          <View style={[s.panel, { borderRadius: 30, marginHorizontal: 12, padding: 16, paddingTop: 20 }]}>
            <T size={15} color={colors.textDim} style={{ textAlign: 'center' }}>
              {frakoblet ? 'Sjekk at enheten er på og koblet til samme nett som deg.' : feil.message}
            </T>
            <Pressable accessibilityRole="button" disabled={sjekker} accessibilityState={{ busy: sjekker }}
              onPress={() => { settSjekker(true); if (!henter.current) void hent(); }}
              style={({ pressed }) => [s.proev, pressed && { opacity: 0.75 }]}>
              <Icon name="refresh" size={18} color={colors.bg} />
              <T weight="bold" size={15} color={colors.bg}>{sjekker ? 'Sjekker forbindelsen …' : 'Prøv igjen'}</T>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 12, opacity: 0.55 }}>
              {(['volume', 'waves'] as const).map(ikon => (
                <View key={ikon} style={s.valg} accessible accessibilityState={{ disabled: true }}>
                  <Icon name={ikon} size={22} />
                  <View style={s.valgtekst}>
                    <T size={14} weight="semibold">{ikon === 'volume' ? 'Volum' : 'Kilde'}</T>
                    <T color={colors.textDim}>—</T>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    );
  }
  if (!vert || !st) {
    const status = !vert ? <ErrorView message="Ugyldig adresse." /> : <Loading />;
    return panel ? status : <Screen title="Skjold" back>{status}</Screen>;
  }

  const blekk = colors.text;
  const sekundar = colors.textDim;
  const settVolum = (v: number) => {
    volumVenter.current = true;
    setSt((s) => (s ? { ...s, volum: v } : s));
    volum.endre(v, true);
  };

  const innhold = (
    <>
      <View style={[s.innhold, { minHeight: utvidet ? 0 : Math.max(0, hoyde - top) }]}>
        <View style={s.rad}>
          {utvidet ? <Toppknapp glass icon="back" label="Tilbake til spilleren" onPress={() => visMer(false)} /> : tilbake}
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T size={18} weight="bold" numberOfLines={2}>{utvidet ? 'Lyd og oppsett' : st.navn}</T>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <StatusPrikk pa />
              <T size={12} color={colors.textDim}>{utvidet ? st.navn + ' · ' : ''}{produktNavn(st.produkt)}{!st.pa ? ' · Standby' : st.demp ? ' · Dempet' : panel ? ' · ' + kildeNavn(st.kilde) : ''}</T>
            </View>
          </View>
          <Toppknapp glass icon="power" label={st.pa ? 'Slå av' : 'Slå på'} color={st.pa ? colors.gold : colors.textDim}
            onPress={() => void send('/api/power', { on: !st.pa })} />
        </View>
        {!utvidet && <>
          {lyd.aktivProfil && <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 9, paddingHorizontal: 16, paddingVertical: 12 }}>
            {EQ_FORVALG.map(([navn], i) => {
              const valgt = lyd.aktivProfil?.preset === i;
              return <Pressable key={navn} accessibilityRole="button" accessibilityState={{ selected: valgt }}
                style={[s.profil, valgt && { backgroundColor: '#FFF4D8', borderColor: '#FFF4D8' }]}
                onPress={() => lyd.aktivProfil && lyd.endre(velgForvalg(lyd.aktivProfil, i), EQ_FOR_KILDE[st.kilde])}>
                <T weight="semibold" size={13} color={valgt ? '#111111' : colors.text}>{navn}</T>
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
                  <View style={s.ikon}><Icon name={kildeIkon(st.kilde)} size={20} color={colors.gold} /></View>
                  <Icon name="chevronDown" size={18} />
                </View>
                <View style={s.valgtekst}>
                  <T weight="semibold" size={14} numberOfLines={2} style={{ flexShrink: 1 }}>{kildeNavn(st.kilde)}</T>
                  <T size={12} color={colors.textDim}>Kilde</T>
                </View>
              </Lydvalg>
              <View style={s.valg}>
                <View style={s.mellom}>
                  <View style={s.ikon}><Icon name={st.natt !== undefined ? 'moon' : 'mute'} size={20} color={colors.gold} /></View>
                  {st.natt !== undefined ?
                    <Switch trackColor={{ true: colors.gold }} accessibilityLabel="Nattmodus" value={st.natt} onValueChange={on => void send('/api/night', { on })} /> :
                    <Switch trackColor={{ true: colors.gold }} accessibilityLabel="Demp lyden" value={st.demp} onValueChange={mute => void send('/api/mute', { mute })} />}
                </View>
                <View style={s.valgtekst}>
                  <T weight="semibold" size={14} style={{ flexShrink: 1 }}>{st.natt !== undefined ? 'Nattmodus' : 'Demp lyden'}</T>
                  <T size={12} color={colors.textDim}>{(st.natt ?? st.demp) ? 'På' : 'Av'}</T>
                </View>
              </View>
            </View>
            <View style={s.spiller}>
              <View style={s.topp}>
                <View style={s.bilde}>
                  {st.omslag ? <Image source={{ uri: st.omslag }} style={StyleSheet.absoluteFill} /> : <Icon name={produktIkon(st.produkt)} size={40} color={colors.gold} />}
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <T size={17} color={blekk} weight="bold" numberOfLines={2}>{st.pa ? st.tittel || kildeNavn(st.kilde) : 'Standby'}</T>
                  <T size={14} color={sekundar} numberOfLines={1}>{!st.pa ? produktNavn(st.produkt) : st.artist || (st.tittel ? kildeNavn(st.kilde) : st.spiller ? 'Spiller' : 'Stille')}</T>
                </View>
                <TaOverRom st={st} vert={vert} farge={blekk} />
                <IconButton icon="more" label="Flere avspillingsvalg" color={blekk} onPress={() => showMenu({
                  title: st.navn,
                  actions: [
                    { text: st.demp ? 'Slå på lyden' : 'Demp lyden', onPress: () => void send('/api/mute', { mute: !st.demp }) },
                    ...(st.natt !== undefined ? [{ text: st.natt ? 'Slå av nattmodus' : 'Slå på nattmodus', onPress: () => void send('/api/night', { on: !st.natt }) }] : []),
                  ],
                })} />
              </View>
              {st.starterPaNytt ? <T size={13} color={colors.gold} style={{ marginHorizontal: 20 }}>Enheten starter på nytt …</T> : null}

              <Avspilling lyst={colors.lys} spiller={st.spiller} posisjon={st.posisjon} varighet={st.varighet} direkte={st.pa && st.spiller && st.kilde === 'radio'}
                spol={st.kanSpole ? pos => void send('/api/seek', { pos }) : undefined}
                send={action => { tap(); void send('/api/transport', { action }); }} />
            </View>
            <Pressable style={s.utvid} accessibilityRole="button" onPress={() => visMer(true)}>
              <Icon name="settings" size={18} color={colors.gold} /><T weight="semibold" size={14}>Lyd og oppsett</T>
              <Icon name="chevronRight" size={16} color={colors.gold} />
            </Pressable>
          </View>
        </>}
        <View style={{ display: utvidet ? 'flex' : 'none' }}>
          {utvidet && <Equalizer lyd={lyd} justerer={settJustererEq} />}
          <Oppsettmeny key={vert} rader={[
            { navn: 'Lyd og kilder', ikon: 'waves', info: 'Volum, brytere og høyttalertest', innhold: <>
              <Seksjon tittel="Lyd">
                {lyd.profil && <Bryter ikon="waves" tittel="Loudness" under="Mer bass og diskant på lavt volum"
                  verdi={lyd.profil.loud} sett={loud => lyd.profil && lyd.endre({ ...lyd.profil, loud })} />}
                <Button title="Test høyttalerne" variant="secondary" icon="speaker" onPress={async () => {
                  // 440 Hz i venstre, så høyre (POST /api/test).
                  try {
                    await enhet.send(vert, '/api/test', { channel: 'L' }, 12_000);
                    await new Promise((r) => setTimeout(r, 300));
                    await enhet.send(vert, '/api/test', { channel: 'R' }, 12_000);
                  } catch (e) { toast((e as Error).message); }
                }} />
              </Seksjon>
              <Innganger kilder={st.kilder} kilde={st.kilde} velg={input => void send('/api/input', { input })} />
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
        <View style={{ height: 32 }} />
        </View>
      </View>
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

type Plugin = { id: string; enabled?: boolean; cfg?: { filters?: unknown[] } };

/** Romkorreksjon (pluginen «roomeq»): vis og slå av/på. */
function Romkorreksjon({ vert }: { vert: string }) {
  const colors = useFarger();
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
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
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
        <TextInput value={sok} onChangeText={setSok} onSubmitEditing={() => void finn()} placeholder="Merke eller modell" placeholderTextColor={colors.textFaint} keyboardAppearance={colors.lys ? 'light' : 'dark'} returnKeyType="search" style={[skjoldStil.input, { flex: 1 }]} accessibilityLabel="Søk etter høyttaler" />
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
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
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
        <TextInput value={ny} onChangeText={setNy} maxLength={32} placeholder="For eksempel Hytta" placeholderTextColor={colors.textFaint} keyboardAppearance={colors.lys ? 'light' : 'dark'} style={[skjoldStil.input, { flex: 1 }]} accessibilityLabel="Navnet på enheten" />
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

const useStil = lagStil(colors => StyleSheet.create({
  avKnapp: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  proev: { minHeight: 48, borderRadius: 24, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: colors.gold },
  innhold: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 4 },
  profil: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  panel: { paddingHorizontal: 16, paddingTop: 8, borderTopLeftRadius: 30, borderTopRightRadius: 30, gap: 12, backgroundColor: colors.surface },
  mellom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  ikon: { flexShrink: 0, backgroundColor: colors.surface2, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  valgtekst: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.text + '24', paddingTop: 10, gap: 4 },
  valg: { flex: 1, backgroundColor: colors.surface3, padding: 13, borderRadius: 22, gap: 12 },
  spiller: { backgroundColor: colors.surface2, padding: 14, borderRadius: 26, gap: 8, overflow: 'hidden' },
  utvid: { minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  topp: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  bilde: { width: 48, height: 48, borderRadius: radius.lg, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
}));
