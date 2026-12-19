import { Produktbilde } from '../../../src/skjold/Produktbilde';
import { Avspilling } from '../../../src/skjold/Avspilling';
import { Pressable } from '../../../src/components/Trykk';
import { Oppsettmeny, Innstillinger } from '../../../src/skjold/Oppsett';
import { Kildevalg } from '../../../src/skjold/Kildevalg';
import { Utstyrsvalg } from '../../../src/skjold/Utstyrsvalg';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../../../src/components/Glass';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { showMenu } from '../../../src/components/Menu';
import { Button, Chip, ErrorView, IconButton, Loading, T } from '../../../src/components/ui';
import { toast } from '../../../src/toast';
import { success, tap, warn } from '../../../src/haptics';
import { produktNavn } from '../../../src/cast/lanLogikk';
import { colors, fonts, radius } from '../../../src/theme';
import { enhet, glemEnhet, huskEnhet, huskede } from '../../../src/skjold/enheter';
import {
  EQ_BAND, EQ_FORVALG, EQ_KILDER, EQ_MAKS, ROM_FORSLAG, eqKropp, eqProfil, forvalgNavn, kildeNavn, normVert, rensNavn,
  settBand, velgForvalg, type EqProfil,
} from '../../../src/skjold/logikk';
import { Linje, Seksjon, StatusPrikk, VolumLinje, produktIkon, skjoldStil } from '../../../src/skjold/ui';
import { WifiValg } from '../../../src/skjold/WifiValg';
import { TouchLys, Radiofavoritter } from '../../../src/skjold/Enhetsvalg';
import { Programvare } from '../../../src/skjold/Programvare';

// Én Skjold-enhet: spilles nå, volum, kilde, lyd (EQ, romkorreksjon, høyttalerprofil), navn, Wi-Fi, programvare og
// omstart. Samme kall som Skjold-appen (V4Sound, V4RoomEQ, V4Speakers, V4Settings, DeviceUpdateView).

/** Inngangen på enheten → nøkkelen for EQ-en til den kilden. */
const EQ_FOR_KILDE: Record<string, string> = { airplay: 'air', bt: 'bt', radio: 'radio', aux: 'aux', aux2: 'aux', usb: 'usb' };

export default function SkjoldEnhet() {
  const p = useLocalSearchParams<{ vert?: string }>();
  const vert = normVert(String(p.vert ?? '')) ?? '';
  const [st, setSt] = useState<Awaited<ReturnType<typeof enhet.detaljer>> | null>(null);
  const [feil, setFeil] = useState('');
  // Volum mens du drar: ikke la statusen hoppe tilbake før enheten har tatt det.
  const holdVolum = useRef(0);

  const hent = useCallback(async () => {
    if (!vert) return;
    try {
      const s = await enhet.detaljer(vert);
      setSt((gml) => (Date.now() < holdVolum.current && gml ? { ...s, volum: gml.volum } : s));
      setFeil('');
    } catch (e) {
      setFeil((e as Error).message);
    }
  }, [vert]);

  useFocusEffect(useCallback(() => {
    void hent();
    const id = setInterval(() => void hent(), 3000);
    return () => clearInterval(id);
  }, [hent]));

  // Husk enheten når du har åpnet den (den står da i lista selv om mDNS ikke svarer).
  useEffect(() => { if (st && vert) void huskede().then((h) => { if (!h.some((x) => x.vert === vert)) void huskEnhet(vert, st); }); }, [Boolean(st), vert]);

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

  const lyd = useLyd(vert, st?.kilde ? EQ_FOR_KILDE[st.kilde] : undefined);
  const { top, bottom } = useSafeAreaInsets();
  const [hoyde, settHoyde] = useState(0);
  const [utvidet, visMer] = useState(false);
  if (!vert) return <Screen title="Skjold" back><ErrorView message="Ugyldig adresse." /></Screen>;
  if (!st) {
    return (
      <Screen title="Skjold" back>
        {feil ? <ErrorView message={`${feil} Er telefonen på samme nett som enheten?`} onRetry={() => void hent()} /> : <Loading />}
      </Screen>
    );
  }

  const lyst = st.pa && !!(st.spiller || st.tittel);
  const blekk = lyst ? colors.bgDeep : colors.text;
  const sekundar = lyst ? '#42372C' : colors.textDim;
  const settVolum = (v: number) => {
    holdVolum.current = Date.now() + 1500;
    setSt((s) => (s ? { ...s, volum: v } : s));
    void send('/api/volume', { volume: v });
  };

  return (
    <View style={{ flex: 1 }} onLayout={e => settHoyde(e.nativeEvent.layout.height)}>
    <Screen hideHeader onRefresh={() => void hent()}>
      <View style={[s.innhold, { minHeight: Math.max(0, hoyde - top) }]}>
        <View style={s.rad}>
          <Glass interactive radius={22} style={s.sirkel}>
            <IconButton icon="back" label="Tilbake"
              onPress={() => router.canGoBack() ? router.back() : router.replace('/skjold')} />
          </Glass>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <T size={18} weight="bold" numberOfLines={2}>{st.navn}</T>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <StatusPrikk pa={!feil} />
              <T size={12} color={colors.textDim}>{produktNavn(st.produkt)}{!st.pa ? ' · Standby' : st.demp ? ' · Dempet' : ''}</T>
            </View>
          </View>
          <Glass interactive radius={22} style={s.sirkel}>
            <IconButton icon="power" label={st.pa ? 'Slå av' : 'Slå på'} color={st.pa ? colors.gold : colors.textDim}
              onPress={() => void send('/api/power', { on: !st.pa })} />
          </Glass>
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
          <Produktbilde produkt={st.produkt} bredde={340} hoyde={Math.min(184, Math.max(100, hoyde - top - bottom - 590))} />
        </View>
        <View style={[s.panel, { paddingBottom: Math.max(8, bottom) }]}>
          <VolumLinje verdi={st.volum} onSlipp={settVolum} deaktivert={!st.pa}
            demping={{ aktiv: st.demp, bytt: () => void send('/api/mute', { mute: !st.demp }) }} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Pressable style={s.valg} accessibilityRole="button" disabled={!st.kilder.length}
              onPress={() => showMenu({ title: 'Velg kilde', actions: st.kilder.map(k => ({
                text: kildeNavn(k), onPress: () => void send('/api/input', { input: k }),
              })) })}>
              <View style={s.mellom}>
                <View style={s.ikon}><Icon name={st.kilde === 'airplay' ? 'airplay' : st.kilde === 'radio' ? 'radio' : 'devices'} color={colors.bg} /></View>
                <Icon name="chevronDown" size={18} />
              </View>
              <View style={s.valgtekst}>
                <T weight="semibold" size={14} numberOfLines={2} style={{ flexShrink: 1 }}>{kildeNavn(st.kilde)}</T>
                <T size={12} color={colors.textDim}>Kilde</T>
              </View>
            </Pressable>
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
          <View style={[s.spiller, lyst && { backgroundColor: '#F6D590' }]}>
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
            <Icon name="settings" size={18} /><T weight="semibold" size={14}>Kilder og brytere</T>
            <Icon name={utvidet ? 'chevronUp' : 'chevronDown'} size={16} color={colors.gold} />
          </Pressable>
        </View>
      </View>
      {utvidet && <>
      <T size={12} color={colors.textDim} style={{ marginHorizontal: 20, fontFamily: fonts.mono }}>{vert}</T>
      <Seksjon tittel="Kilde">
        <Linje tittel="Påslått" under={st.pa ? 'Enheten spiller når noe sendes til den' : 'Standby'}>
          <Switch value={st.pa} onValueChange={(on) => void send('/api/power', { on })} trackColor={{ true: colors.gold }} />
        </Linje>
        <Linje tittel="Demp lyden">
          <Switch accessibilityLabel="Demp lyden" value={st.demp} onValueChange={mute => void send('/api/mute', { mute })} />
        </Linje>
        {st.rele !== undefined && <Linje tittel="Høyttalerrelé" under="Slå av høyttalerne uten å slå av enheten">
          <Switch accessibilityLabel="Høyttalerrelé" value={st.rele} onValueChange={on => void send('/api/speaker_relay', { on })} />
        </Linje>}
        {st.natt !== undefined && <Linje tittel="Nattmodus">
          <Switch accessibilityLabel="Nattmodus" value={st.natt} onValueChange={on => void send('/api/night', { on })} />
        </Linje>}
        {st.usb !== undefined && <Linje tittel="USB-bryter">
          <View style={skjoldStil.rad}>{st.navnUsb.map((navn, i) => <Chip key={i} label={navn} active={st.usb === i+1}
            onPress={() => void send('/api/usbsw', { pc: i+1 })} />)}</View>
        </Linje>}
        {st.kilder.length ? (
          <View style={skjoldStil.rad}>
            {st.kilder.map((k) => <Chip key={k} label={kildeNavn(k)} active={st.kilde === k} onPress={() => void send('/api/input', { input: k })} />)}
          </View>
        ) : null}
      </Seksjon>

      </>}
      <Lyd vert={vert} lyd={lyd} />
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
        { navn: 'Rom og høyttalere', ikon: 'speaker', info: 'Surround, romkorreksjon og programtillegg', innhold: <>
          <Hoyttalerprofil vert={vert} />
          <Romkorreksjon vert={vert} />
          <Utstyrsvalg vert={vert} />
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
              actions: [{ text: 'Glem', icon: 'trash', destructive: true, onPress: () => { void glemEnhet(vert); router.back(); } }],
            })} />
          </Seksjon>
        </> },
      ]} />
      <View style={{ height: 32 }} />
    </Screen>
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

function Lyd({ vert, lyd }: { vert: string; lyd: ReturnType<typeof useLyd> }) {
  const { profil, kilde, setKilde, endre } = lyd;
  return (
    <Seksjon tittel="Equalizer" hoyre={<T size={12} color={colors.textDim}>{profil ? forvalgNavn(profil.preset) : ''}</T>}>
      <View style={skjoldStil.rad}>
        {EQ_KILDER.map(([k, navn]) => <Chip key={k} label={navn} active={kilde === k} onPress={() => setKilde(k)} />)}
      </View>
      {lyd.feil ? <ErrorView message={lyd.feil} onRetry={lyd.proev} /> : !profil ? <Loading /> : (
        <>
          <View style={skjoldStil.rad}>
            {EQ_FORVALG.map(([navn], i) => <Chip key={navn} label={navn} active={profil.preset === i} onPress={() => endre(velgForvalg(profil, i))} />)}
          </View>
          <View style={{ flexDirection: 'row', paddingVertical: 10 }}>
            {EQ_BAND.map((b, i) => {
              const v = profil.eq[i] ?? 0;
              const sett = (db: number) => endre(settBand(profil, i, db));
              return <View key={b.hz} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <T size={12} color={v ? colors.gold : colors.textDim} style={{ fontFamily: fonts.mono }}>{v > 0 ? '+' : ''}{v} dB</T>
                <IconButton icon="chevronUp" size={18} label={'Mer ' + b.navn} onPress={() => sett(v + 1)} />
                <Pressable trykk={false} style={s.band} accessibilityRole="adjustable" accessibilityLabel={b.navn + ', ' + b.hz}
                  accessibilityValue={{ min: -EQ_MAKS, max: EQ_MAKS, now: v, text: v + ' dB' }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={e => sett(v + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
                  onPress={e => sett(Math.round((1 - e.nativeEvent.locationY / 64) * EQ_MAKS))}>
                  <View pointerEvents="none" style={s.bandLinje}>
                    <View style={[s.bandFyll, { height: (1 + v / EQ_MAKS) * 64 }]} />
                    <View style={s.bandMidt} />
                    <View style={[s.knott, { bottom: (1 + v / EQ_MAKS) * 64 - 7 }]} />
                  </View>
                </Pressable>
                <IconButton icon="chevronDown" size={18} label={'Mindre ' + b.navn} onPress={() => sett(v - 1)} />
                <T size={11} weight="semibold">{b.hz}</T>
                <T size={10} color={colors.textDim} style={{ textAlign: 'center' }}>{b.navn}</T>
              </View>;
            })}
          </View>
          <Linje tittel="Loudness" under="Mer bass og diskant på lavt volum">
            <Switch value={profil.loud} onValueChange={(loud) => endre({ ...profil, loud })} trackColor={{ true: colors.gold }} />
          </Linje>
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

/** Romkorreksjon (pluginen «roomeq»): vis og slå av/på. Selve målingen gjøres i Skjold-appen eller på enheten foreløpig. */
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
      <Linje tittel="Romkorreksjon" under={filtre ? `${filtre} filtre målt for rommet` : 'Ikke målt ennå. Mål rommet med mikrofonen i Skjold-appen.'}>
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
      setMelding(!r.length ? 'Ingen treff. Mål høyttalerne i Skjold-appen og del profilen.' : j?.offline ? 'Uten nett: viser bare profiler brukt før.' : '');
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

const s = StyleSheet.create({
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
  band: { height: 128, width: '100%', alignItems: 'center' },
  bandLinje: { width: 9, height: 128, borderRadius: 5, backgroundColor: colors.surface3 },
  bandMidt: { position: 'absolute', top: 64, left: -6, width: 21, height: 1, backgroundColor: colors.textDim },
  bandFyll: { position: 'absolute', bottom: 0, width: 9, borderRadius: 5, backgroundColor: colors.gold },
  knott: { position: 'absolute', left: -5, width: 19, height: 14, borderRadius: 7, backgroundColor: colors.text },
});
