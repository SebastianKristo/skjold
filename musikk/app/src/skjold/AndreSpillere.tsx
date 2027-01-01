import { useFarger } from '../tema';
import { finnCast, velgCast } from '../cast/chromecast';
import { Hoyttalere } from './Hoyttalere';
import { TaOver } from './TaOver';
import { LyrionPaNettet, useLyrionPaNettet } from '../cast/LyrionPaNettet';
import { useFocusEffect } from 'expo-router';
import { useState, useCallback, useEffect } from 'react';
import { AppState, View } from 'react-native';
import { api } from '../api';
import { finnPaNettet, LAN_SOK } from '../cast/lan';
import type { EnhetRad } from './enheter';
import { skjoldModell } from './modell';
import { delOpp, produktNavn, spillerAv } from '../cast/lanLogikk';
import { showMenu } from '../components/Menu';
import { toast } from '../toast';
import { remoteOut } from '../cast/remote';
import type { Output, OutputStatus } from '../types';
import { spillerstatus } from './spillerstatus';
import { Enhetskort, Overskrift, useRomstil } from './Enhetskort';
import { Produktbilde } from './Produktbilde';
import { Squeezebox } from './Squeezebox';
import { Avspilling } from './Avspilling';
import { VolumLinje } from './ui';
import { Pressable } from '../components/Trykk';
import { Button, T } from '../components/ui';
import { useQuery } from '../hooks';
import { player, usePlayerValue } from '../player';

export function useUtganger() {
  const [synlig, settSynlig] = useState(false);
  useFocusEffect(useCallback(() => {
    settSynlig(true);
    return () => settSynlig(false);
  }, []));
  const server = useQuery(() => api.outputs(), [], synlig && api.loggedIn);
  const oppdater = synlig && api.loggedIn && !server.loading;
  useEffect(() => {
    if (!oppdater) return;
    const timer = setTimeout(server.reload, 10000);
    return () => clearTimeout(timer);
  }, [oppdater, server.reload]);
  return { ...server, synlig };
}

export function AndreSpillere({ oppdatert, server, sky }: {
  oppdatert?: EnhetRad[]; server: ReturnType<typeof useUtganger>; sky: Output[];
}) {
  const colors = useFarger();
  const s = useRomstil();
  const [cast, settCast] = useState<Output[]>([]);
  const [castFeil, settCastFeil] = useState('');
  const [venter, settVenter] = useState(false);
  const utgang = usePlayerValue(s => s.output);
  const aktivLyd = usePlayerValue(s => s.playing);
  useEffect(() => {
    if (!server.synlig || !api.loggedIn) return;
    return finnCast(settCast);
  }, [server.synlig, api.loggedIn]);
  const [aapen, aapne] = useState('');
  const { synlig } = server;
  const lokal = useQuery(finnPaNettet, [oppdatert], synlig && LAN_SOK);
  useEffect(() => {
    if (!synlig) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') { server.reload(); lokal.reload(); }
    });
    return () => sub.remove();
  }, [synlig, server.reload, lokal.reload]);
  const direkte = useLyrionPaNettet(synlig && LAN_SOK, lokal.data);
  const valgt = usePlayerValue(s => s.output?.id);
  const kobler = usePlayerValue(s => s.connecting);
  const feil = usePlayerValue(s => s.connectError);
  const delt = delOpp(api.loggedIn ? server.data?.outputs ?? [] : [], direkte.liste);
  const andre = [...delt.lokale, ...delt.hjemme].filter(o => {
    if (o.kind === 'squeezebox' || o.kind === 'dlna') return true;
    const id = spillerAv(o.id);
    return o.kind === 'skjold' && skjoldModell(o.product) === 'rost' && !!id &&
      !oppdatert?.some(r => r.status?.lyrionSpiller?.toLowerCase() === id);
  });
  if (api.loggedIn) {
    for (const enhet of cast) if (!andre.some(o => o.id === enhet.id)) andre.push(enhet);
    if (utgang?.kind === 'chromecast' && !andre.some(o => o.id === utgang.id)) andre.push(utgang);
  }
  if (!andre.length && !api.loggedIn && !LAN_SOK) return null;
  const kort = (o: Output) => {
    const aktiv = valgt === o.id;
    const av = !aktiv && (!o.connected || o.tilgjengelig === false || !api.loggedIn);
    const status = aktiv ? kobler ? 'Kobler til …' : 'Valgt' : !api.loggedIn ? 'Logg inn for å spille' : av ? 'Frakoblet' : o.playing ? 'Spiller' : 'Velg';
    const velg = () => {
      settCastFeil('');
      if (aktiv) void player.cancelOutput();
      else if (o.kind === 'chromecast') {
        settVenter(true);
        void velgCast(o.id).catch(() => settCastFeil('Kunne ikke koble til. Prøv Google Cast nedenfor.')).finally(() => settVenter(false));
      } else void player.setOutput(o);
    };
    if (o.kind === 'squeezebox') return <Squeezebox key={o.id} o={o} aktiv={aktiv} synlig={synlig}
      sperret={av || !!kobler} beskjed={kobler ? 'Kobler til …' : status} velg={velg} tilkoblingsfeil={feil} />;
    const vis = aapen === o.id;
    if (!o.id.startsWith('sky:')) return <View style={{ paddingBottom: 14, gap: 10 }}>
      <T size={12} color={colors.textDim}>{o.kind === 'chromecast' ? 'Google Cast' : o.kind === 'dlna' ? 'UPnP / DLNA' : 'Lyrion'} · {o.lan ? 'Dette nettet' : o.server?.navn || 'Server'}</T>
      {!av && !kobler && synlig && (aktiv || o.kind !== 'chromecast') && <Spillerstyring o={o} aktiv={aktiv} />}
      {!av && !kobler && sonosRom(o) && <Sonosvalg enhet={o} liste={andre} aktiv={aktiv} />}
      {!av && !kobler && o.lan && o.kind === 'skjold' && <TaOver enhet={o} />}
      <Button title={av || kobler ? status : aktiv ? 'Koble fra' : 'Spill på ' + o.name}
        variant={aktiv ? 'secondary' : 'primary'} disabled={av || !!kobler || venter} onPress={velg} />
    </View>;
    return <Enhetskort key={o.id} navn={o.name}
      modell={o.kind === 'skjold' ? produktNavn(o.product) : o.model || 'Skjold Cloud'}
      status={av || (aktiv && kobler) ? status : spillerstatus(o, aktiv, aktivLyd).status}
      spiller={aktiv ? aktivLyd : o.playing && !av} valgt={aktiv} utilgjengelig={av} utvidet={vis}
      apne={() => aapne(vis ? '' : o.id)} type={o.kind === 'skjold' ? undefined : o.kind}
      produkt={o.kind === 'skjold' ? o.product : o.model}
      handling={!av && !kobler && o.lan && o.kind === 'skjold' && <TaOver enhet={o} />}>
      <View style={{ gap: 10, paddingBottom: 14 }}>
        {vis && <Produktbilde navn={o.name} type={o.kind === 'skjold' ? undefined : o.kind} produkt={o.kind === 'skjold' ? o.product : o.model} bredde={270} hoyde={156} />}
        {!av && !kobler && synlig && (vis || aktiv) && <Spillerstyring o={o} aktiv={aktiv} />}
        <Pressable accessibilityRole="button" disabled={av || !!kobler}
          accessibilityState={{ selected: aktiv, disabled: av || !!kobler }}
          accessibilityLabel={(aktiv ? 'Koble fra ' : 'Spill på ') + o.name + ', ' + status}
          style={s.knapp} onPress={velg}>
          <T size={14} weight="semibold" color={av ? colors.textDim : colors.teal}>
            {kobler && aktiv ? status : aktiv ? 'Koble fra' : av ? status : o.playing ? 'Spiller · Velg som utgang' : 'Velg som utgang'}
          </T>
        </Pressable>
      </View>
    </Enhetskort>;
  };
  return <>
    {sky.length > 0 && <View style={s.liste}>
      <Overskrift tittel="Skjold Cloud" info={`${sky.filter(o => o.connected && o.tilgjengelig !== false).length} av ${sky.length} på nett`} />
      {sky.map(kort)}
    </View>}
    <View style={s.liste}>
    <Hoyttalere liste={andre} valgt={valgt} kort={kort} aktivLyd={aktivLyd} />
    {!andre.length && !direkte.url && <T color={colors.textDim} size={14}>{server.loading || lokal.loading ? 'Ser etter høyttalere …' :
      server.error ? 'Kunne ikke hente høyttalere fra serveren.' : 'Fant ingen høyttalere.'}</T>}
    {!!castFeil && <T color={colors.danger}>{castFeil}</T>}
    {feil && <T size={13}>{feil}</T>}
    {LAN_SOK && (!!direkte.url || (!!lokal.data && !andre.some(o => o.connected && o.kind === 'squeezebox'))) &&
      <LyrionPaNettet sok={direkte} />}
    </View>
  </>;
}

// Åpning skal ikke flytte køen. Bruk samme styringsvei som Cast til brukeren velger utgang.
function Spillerstyring({ o, aktiv }: { o: Output; aktiv: boolean }) {
  const colors = useFarger();
  const [status, settStatus] = useState<OutputStatus>();
  const [feil, settFeil] = useState('');
  const [ny, oppdater] = useState(0);
  const spor = usePlayerValue(s => aktiv ? s.queue[s.index] : undefined);
  const styrt = !!spor;
  const spiller = usePlayerValue(s => styrt && s.playing);
  const volum = usePlayerValue(s => styrt ? s.volume : 0);
  const varighet = usePlayerValue(s => styrt ? s.durationSec : 0);
  const tid = usePlayerValue(s => styrt ? s.positionSec : 0);
  useEffect(() => {
    if (styrt) { settStatus(undefined); settFeil(''); return; }
    let ferdig = false;
    let timer: ReturnType<typeof setTimeout>;
    async function hent() {
      try {
        const svar = await remoteOut.status(o.id);
        if (!ferdig) { settStatus(svar); settFeil(''); }
      } catch (e) {
        if (!ferdig) { settStatus(undefined); settFeil((e as Error).message); }
      }
      if (!ferdig) timer = setTimeout(hent, 4000);
    }
    void hent();
    return () => { ferdig = true; clearTimeout(timer); };
  }, [o.id, ny, styrt]);

  if (spor) return <View style={{ gap: 6 }}>
    <VolumLinje verdi={Math.round(volum * 100)} rom={o.name} onSlipp={v => player.setVolume(v / 100)} />
    <T numberOfLines={2} weight="semibold">{spor.title} · {spor.artist}</T>
    <Avspilling spiller={spiller} varighet={varighet} posisjon={tid} spol={pos => player.seek(pos)}
      send={a => a === 'playpause' ? player.toggle() : player[a]()} />
  </View>;
  const send = async (handling: string, verdi?: number) => {
    try {
      await remoteOut.control(o.id, handling, verdi);
      oppdater(v => v + 1);
    } catch (e) { settFeil((e as Error).message); }
  };
  return <View style={{ gap: 6 }}>
    {status && <>
      {!!status.title && <T numberOfLines={2} weight="semibold">{[status.title, status.artist].filter(Boolean).join(' · ')}</T>}
      <VolumLinje verdi={Math.max(0, Math.min(100, status.volume))} rom={o.name}
        onSlipp={v => void send('volume', v)} />
      <Avspilling spiller={status.playing} varighet={status.durationSec} posisjon={status.positionSec}
        spol={pos => void send('seek', pos)}
        send={a => void send(a === 'playpause' ? status.playing ? 'pause' : 'play' : a)} />
    </>}
    {feil ? <T color={colors.danger}>{feil}</T> : !status && <T color={colors.textDim}>Henter status …</T>}
  </View>;
}

function sonosRom(o: Output) {
  if (o.kind !== 'dlna') return;
  return /^(RINCON_[a-z0-9]+)(?:_MR)?$/i.exec(o.udn || o.id.replace(/^dlna:/, ''))?.[1];
}

function Sonosvalg({ enhet, liste, aktiv }: { enhet: Output; liste: Output[]; aktiv: boolean }) {
  const [venter, settVenter] = useState(false);
  const andre = liste.filter(o => !!o.lan === !!enhet.lan && o.connected && sonosRom(o) && sonosRom(o) !== sonosRom(enhet));
  const send = async (handling: string, verdi?: number) => {
    settVenter(true);
    try {
      await remoteOut.control(enhet.id, handling, verdi);
      toast('Sonos · ' + enhet.name + ' er oppdatert');
    } catch (e) { toast(e instanceof Error ? e.message : 'Kunne ikke styre Sonos.'); }
    finally { settVenter(false); }
  };
  const tone = (navn: string, handling: string) => showMenu({
    title: navn, subtitle: enhet.name,
    actions: Array.from({ length: 21 }, (_, i) => ({
      text: i === 10 ? '0 · Nøytral' : (i < 10 ? '+' : '') + (10 - i),
      onPress: () => void send(handling, 10 - i),
    })),
  });
  const lyd = () => showMenu({
    title: 'Lydinnstillinger', subtitle: enhet.name,
    actions: [
      { text: 'Bass', keepOpen: true, onPress: () => tone('Bass', 'sonos:bass') },
      { text: 'Diskant', keepOpen: true, onPress: () => tone('Diskant', 'sonos:treble') },
      { text: 'Slå på loudness', onPress: () => void send('sonos:loudness', 1) },
      { text: 'Slå av loudness', onPress: () => void send('sonos:loudness', 0) },
    ],
  });
  const meny = () => showMenu({
    title: enhet.name, subtitle: aktiv ? 'Koble fra før du bytter gruppe' : 'Sonos',
    quickStyle: 'tiles',
    quick: [
      { text: 'Lyd', icon: 'sliders', keepOpen: true, onPress: lyd },
      { text: 'Demp', icon: 'volume', onPress: () => void send('mute', 1) },
      { text: 'Lyd på', icon: 'speaker', onPress: () => void send('mute', 0) },
    ],
    actions: aktiv ? [] : [
      ...andre.map(o => ({ text: 'Spill sammen med ' + o.name, onPress: () => void send('sonos:join:' + sonosRom(o)) })),
      { text: 'Forlat gruppen', onPress: () => void send('sonos:leave') },
    ],
  });
  return <Button title="Sonos-valg" variant="secondary" disabled={venter} onPress={meny} />;
}
