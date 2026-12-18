import { Hoyttaler } from '../../../src/skjold/Hoyttaler';
import { Pressable } from '../../../src/components/Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { Oppsettmeny, Innstillinger } from '../../../src/skjold/Oppsett';
import { Kildevalg } from '../../../src/skjold/Kildevalg';
import { Utstyrsvalg } from '../../../src/skjold/Utstyrsvalg';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Switch, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
  settBand, spillerNa, velgForvalg, type EqProfil,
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

  if (!vert) return <Screen title="Skjold" back><ErrorView message="Ugyldig adresse." /></Screen>;
  if (!st) {
    return (
      <Screen title="Skjold" back>
        {feil ? <ErrorView message={`${feil} Er telefonen på samme nett som enheten?`} onRetry={() => void hent()} /> : <Loading />}
      </Screen>
    );
  }

  const settVolum = (v: number) => {
    holdVolum.current = Date.now() + 1500;
    setSt((s) => (s ? { ...s, volum: v } : s));
    void send('/api/volume', { volume: v });
  };

  return (
    <Screen title={st.navn} back onRefresh={() => void hent()}>
      <LinearGradient colors={[colors.surface2, colors.surface]} style={s.panel}>
        <View style={{ alignItems: 'center' }}>
          {produktIkon(st.produkt) === 'speaker' ? <Hoyttaler bredde={192} aktiv={st.pa} /> :
            <Icon name={produktIkon(st.produkt)} size={76} color={colors.gold} />}
          <T size={13} color={colors.textDim}>{produktNavn(st.produkt)} · {st.pa ? st.demp ? 'Dempet' : kildeNavn(st.kilde) : 'Standby'}</T>
        </View>
      <View style={{ marginHorizontal: 20, marginTop: 8 }}>
        <VolumLinje verdi={st.volum} onSlipp={settVolum} deaktivert={!st.pa} />
      </View>

      {/* Spilles nå */}
      <View style={s.topp}>
        <View style={s.bilde}>
          {st.omslag ? <Image source={{ uri: st.omslag }} style={StyleSheet.absoluteFill} /> : <Icon name={produktIkon(st.produkt)} size={40} color={colors.gold} />}
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <StatusPrikk pa={!feil} />
            <T size={12} style={{ fontFamily: fonts.mono, color: colors.textFaint, flexShrink: 1 }}>{vert}</T>
          </View>
          <T size={18} weight="semibold" numberOfLines={2}>{st.tittel || (st.pa ? kildeNavn(st.kilde) : 'Standby')}</T>
          <T size={14} color={colors.textDim} numberOfLines={1}>{st.artist || spillerNa(st)}</T>
        </View>
      </View>
      {st.starterPaNytt ? <T size={13} color={colors.gold} style={{ marginHorizontal: 20 }}>Enheten starter på nytt …</T> : null}
      {feil ? <T size={13} style={[skjoldStil.feil, { marginHorizontal: 20 }]}>{feil}</T> : null}

      <View style={s.kontroller}>
        <IconButton icon="prev" label="Forrige" size={26} onPress={() => void send('/api/transport', { action: 'previous' })} />
        <View style={s.spill}>
          <IconButton icon={st.spiller ? 'pause' : 'play'} label={st.spiller ? 'Pause' : 'Spill'} size={30} color={colors.bgDeep} onPress={() => { tap(); void send('/api/transport', { action: 'playpause' }); }} />
        </View>
        <IconButton icon="next" label="Neste" size={26} onPress={() => void send('/api/transport', { action: 'next' })} />
      </View>
      </LinearGradient>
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

      <Oppsettmeny key={vert} rader={[
        { navn: 'Lyd og kilder', ikon: 'waves', info: 'Volum, Bluetooth, equalizer og tale', innhold: <>
          <Innstillinger tittel="Volum" felt={st.panel.lyd} send={send} />
          <Kildevalg valg={st.valg} send={send} />
          <Lyd vert={vert} kilde={EQ_FOR_KILDE[st.kilde] ?? 'air'} />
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
  );
}

/** EQ per kilde (fem bånd, ±12 dB), forvalg, loudness og høyttalertest. */
function Lyd({ vert, kilde: kildeNa }: { vert: string; kilde: string }) {
  const [innst, setInnst] = useState<unknown>(null);
  const [kilde, setKilde] = useState(kildeNa);
  const [profil, setProfil] = useState<EqProfil | null>(null);
  const venter = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { void enhet.hent(vert, '/api/settings').then(setInnst).catch(() => setInnst({})); }, [vert]);
  useEffect(() => { if (innst) setProfil(eqProfil(innst, kilde)); }, [innst, kilde]);

  const endre = (ny: EqProfil) => {
    setProfil(ny);
    // Send når du slutter å trykke, ikke for hvert trykk.
    if (venter.current) clearTimeout(venter.current);
    venter.current = setTimeout(() => {
      const kropp = eqKropp(kilde, ny);
      void enhet.send(vert, '/api/settings', kropp)
        .then(() => setInnst((gml: unknown) => {
          const o = (gml && typeof gml === 'object' ? gml : {}) as Record<string, unknown>;
          const s0 = (o.settings && typeof o.settings === 'object' ? o.settings : o) as Record<string, unknown>;
          const eq = { ...((s0.eq as Record<string, unknown>) ?? {}), ...kropp.eq };
          return o.settings ? { ...o, settings: { ...s0, eq } } : { ...o, eq };
        }))
        .catch((e) => toast((e as Error).message));
    }, 400);
  };

  return (
    <Seksjon tittel="Lyd" hoyre={<T size={12} color={colors.textDim}>{profil ? forvalgNavn(profil.preset) : ''}</T>}>
      <View style={skjoldStil.rad}>
        {EQ_KILDER.map(([k, navn]) => <Chip key={k} label={navn} active={kilde === k} onPress={() => setKilde(k)} />)}
      </View>
      {!profil ? <Loading /> : (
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
  panel: { marginHorizontal: 16, paddingVertical: 18, borderRadius: 30, gap: 8, borderWidth: 1, borderColor: colors.line },
  topp: { flexDirection: 'row', gap: 16, alignItems: 'center', marginHorizontal: 16, marginTop: 8 },
  bilde: { width: 60, height: 60, borderRadius: radius.lg, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  kontroller: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28, marginTop: 4 },
  spill: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  band: { height: 128, width: '100%', alignItems: 'center' },
  bandLinje: { width: 9, height: 128, borderRadius: 5, backgroundColor: colors.surface3 },
  bandMidt: { position: 'absolute', top: 64, left: -6, width: 21, height: 1, backgroundColor: colors.textDim },
  bandFyll: { position: 'absolute', bottom: 0, width: 9, borderRadius: 5, backgroundColor: colors.gold },
  knott: { position: 'absolute', left: -5, width: 19, height: 14, borderRadius: 7, backgroundColor: colors.text },
});
