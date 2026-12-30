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
import { Icon } from '../components/Icon';
import { remoteOut } from '../cast/remote';
import type { Output, OutputStatus } from '../types';
import { Produktbilde, romfarge } from './Produktbilde';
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
    if (!o.id.startsWith('sky:')) return <View style={{ padding: 12, gap: 10 }}>
      <T size={12} color={colors.textDim}>{o.kind === 'chromecast' ? 'Google Cast' : o.kind === 'dlna' ? 'UPnP / DLNA' : 'Lyrion'} · {o.lan ? 'Dette nettet' : o.server?.navn || 'Server'}</T>
      {!av && !kobler && synlig && (aktiv || o.kind !== 'chromecast') && <Spillerstyring o={o} aktiv={aktiv} />}
      {!av && !kobler && o.lan && o.kind === 'skjold' && <TaOver enhet={o} />}
      <Button title={av || kobler ? status : aktiv ? 'Koble fra' : 'Spill på ' + o.name}
        variant={aktiv ? 'secondary' : 'primary'} disabled={av || !!kobler || venter} onPress={velg} />
    </View>;
    return <View key={o.id} style={{ padding: 14, gap: 8, borderRadius: 22, backgroundColor: romfarge(o.kind === 'skjold' ? o.product : undefined),
      borderWidth: 1, borderColor: aktiv || o.playing ? colors.teal + '55' : colors.line }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: vis }} onPress={() => aapne(vis ? '' : o.id)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <T weight="bold" size={18}>{o.name}</T>
            {!!(o.model || o.product) && <T size={13} color={colors.textDim}>{o.kind === 'skjold' ? produktNavn(o.product) : o.model}</T>}
            <T size={12} color={aktiv || o.playing ? colors.teal : colors.textDim}>
              {o.id.startsWith('sky:') ? (aktiv || av ? status : 'Tilgjengelig via Skjold Cloud')
                : (o.kind === 'dlna' ? 'UPnP / DLNA' : 'Lyrion') + ' · ' + (o.lan ? 'Dette nettet' : o.server?.navn || 'Server')}
            </T>
          </View>
          {!vis && <Produktbilde navn={o.name} type={o.kind === 'skjold' ? undefined : o.kind} produkt={o.kind === 'skjold' ? o.product : o.model} bredde={104} hoyde={76} />}
          <Icon name={vis ? 'chevronUp' : 'chevronDown'} size={18} />
        </Pressable>
        {!av && !kobler && o.lan && o.kind === 'skjold' && <TaOver enhet={o} />}
      </View>
      {vis && <Produktbilde navn={o.name} type={o.kind === 'skjold' ? undefined : o.kind} produkt={o.kind === 'skjold' ? o.product : o.model} bredde={270} hoyde={156} />}
      {!av && !kobler && synlig && (vis || aktiv) && <Spillerstyring o={o} aktiv={aktiv} />}
      <Pressable accessibilityRole="button" disabled={av || !!kobler}
      accessibilityState={{ selected: aktiv, disabled: av || !!kobler }}
      accessibilityLabel={(aktiv ? 'Koble fra ' : 'Spill på ') + o.name + ', ' + status}
      onPress={velg}
        style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 20, backgroundColor: colors.surface2 }}>
        <T size={14} weight="semibold" color={av ? colors.textDim : colors.gold}>
          {kobler && aktiv ? status : aktiv ? 'Koble fra' : av ? status : o.playing ? 'Spiller · Velg som utgang' : 'Velg som utgang'}
        </T>
      </Pressable>
    </View>;
  };
  return <View style={{ margin: 16, gap: 10 }}>
    {sky.length > 0 && <>
      <T weight="bold" size={20}>Skjold Cloud</T>
      {sky.map(kort)}
    </>}
    <Hoyttalere liste={andre} valgt={valgt} kort={kort} aktivLyd={aktivLyd} />
    {!andre.length && !direkte.url && <T color={colors.textDim} size={14}>{server.loading || lokal.loading ? 'Ser etter høyttalere …' :
      server.error ? 'Kunne ikke hente høyttalere fra serveren.' : 'Fant ingen høyttalere.'}</T>}
    {!!castFeil && <T color={colors.danger}>{castFeil}</T>}
    {feil && <T size={13}>{feil}</T>}
    {LAN_SOK && (!!direkte.url || (!!lokal.data && !andre.some(o => o.connected && o.kind === 'squeezebox'))) &&
      <LyrionPaNettet sok={direkte} />}
  </View>;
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
      <VolumLinje verdi={Math.max(0, Math.min(100, status.volume))} rom={o.name}
        onSlipp={v => void send('volume', v)} />
      <Avspilling spiller={status.playing} varighet={status.durationSec} posisjon={status.positionSec}
        spol={pos => void send('seek', pos)}
        send={a => void send(a === 'playpause' ? status.playing ? 'pause' : 'play' : a)} />
    </>}
    {feil ? <T color={colors.danger}>{feil}</T> : !status && <T color={colors.textDim}>Henter status …</T>}
  </View>;
}
