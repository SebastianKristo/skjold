import { TaOver } from './TaOver';
import { isLan } from '../cast/lanLogikk';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { remoteOut } from '../cast/remote';
import { Glass } from '../components/Glass';
import { Icon } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { Cover, Toppknapp, IconButton, T } from '../components/ui';
import { player, usePlayerValue } from '../player';
import { colors, fonts } from '../theme';
import type { Output, OutputStatus } from '../types';
import { Avspilling, type Transport } from './Avspilling';
import { direkteVolum } from './direkteVolum';
import { spillerModell } from './modell';
import { Produktbilde } from './Produktbilde';
import { VolumLinje } from './ui';

const navn = { sbRadio: 'Squeezebox Radio', sbTouch: 'Squeezebox Touch', sbBoom: 'Squeezebox Boom' };

export function Squeezebox({ o, aktiv, synlig, sperret, beskjed, velg, tilkoblingsfeil }: {
  o: Output; aktiv: boolean; synlig: boolean; sperret: boolean; beskjed: string; velg: () => void; tilkoblingsfeil?: string | null;
}) {
  const [aapen, vis] = useState(false);
  const [status, settStatus] = useState<OutputStatus>();
  const [feil, settFeil] = useState('');
  const [nr, hent] = useState(0);
  const [venter, vent] = useState<number>();
  const sist = useRef<number | undefined>(undefined);
  const { width, height } = useWindowDimensions();
  const spor = usePlayerValue(s => aktiv ? s.queue[s.index] : undefined);
  const spiller = usePlayerValue(s => spor ? s.playing : status?.playing ?? o.playing);
  const volum = usePlayerValue(s => spor ? Math.round(s.volume * 100) : status?.volume);
  const tid = usePlayerValue(s => spor && aapen ? s.positionSec : status?.positionSec);
  const lengde = usePlayerValue(s => spor ? s.durationSec : status?.durationSec);
  const styrt = !!spor;
  const modell = spillerModell(o.kind, o.model, o.name);
  const produkt = modell === 'sbRadio' || modell === 'sbTouch' || modell === 'sbBoom' ? navn[modell] : o.model || 'Squeezebox';
  const tittel = spor?.title || status?.title;
  const artist = spor?.artist || status?.artist;
  const klar = !sperret && (styrt || !!status);
  const tekst = sperret ? beskjed : feil ? 'Sjekk tilkoblingen' : !klar ? 'Henter status …' : spiller ? 'Spiller' : tittel ? 'Pauset' : 'Stille';

  // Lokal og serveroppdaget Lyrion bruker samme styring. Lesing skal aldri starte en ny kø.
  useEffect(() => {
    if (!synlig || sperret || styrt) { settStatus(undefined); settFeil(''); return; }
    let stopp = false;
    let timer: ReturnType<typeof setTimeout>;
    async function les() {
      try {
        const svar = await remoteOut.status(o.id);
        if (!stopp) { settStatus(svar); settFeil(''); }
      } catch {
        if (!stopp) { settStatus(undefined); settFeil('Får ikke kontakt med Lyrion.'); }
      }
      if (!stopp) timer = setTimeout(les, aapen ? 2000 : 6000);
    }
    void les();
    return () => { stopp = true; clearTimeout(timer); };
  }, [o.id, synlig, sperret, styrt, nr, aapen]);

  const direkte = useMemo(() => direkteVolum(async v => {
    await remoteOut.control(o.id, 'volume', v);
    settStatus(s => s && { ...s, volume: v });
  }, e => {
    vent(undefined);
    if (e) settFeil('Kunne ikke endre volumet.');
    hent(n => n + 1);
  }), [o.id]);
  useEffect(() => {
    if (!synlig || sperret || styrt) { direkte.stopp(); vent(undefined); }
    return direkte.stopp;
  }, [direkte, synlig, sperret, styrt]);

  function juster(v: number, slipp = false) {
    if (styrt) player.setVolume(v / 100);
    else { vent(v); direkte.endre(v, slipp); }
  }
  function send(a: Transport | 'seek', pos = 0) {
    if (styrt) {
      if (a === 'seek') player.seek(pos);
      else if (a === 'playpause') player.toggle();
      else player[a]();
      return;
    }
    void remoteOut.control(o.id, a === 'playpause' ? spiller ? 'pause' : 'play' : a, a === 'seek' ? pos : undefined)
      .then(() => hent(n => n + 1), () => settFeil('Lyrion kunne ikke utføre handlingen.'));
  }
  const v = Math.max(0, Math.min(100, venter ?? volum ?? 0));
  const linje = (stor: boolean) => <VolumLinje verdi={v} rom={stor ? undefined : o.name}
    onEndre={verdi => juster(verdi)} onSlipp={verdi => juster(verdi, true)}
    onAvbryt={() => { direkte.stopp(); vent(undefined); hent(n => n + 1); }}
    demping={stor ? { aktiv: !v, bytt: () => {
      if (v) sist.current = v;
      juster(v ? 0 : sist.current ?? 5, true);
    } } : undefined} />;

  return <View style={[s.kort, (aktiv || spiller) && { borderColor: colors.teal + '55' }]}>
    <View style={s.rad}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Åpne ' + o.name + ', ' + produkt}
        onPress={() => vis(true)} style={[s.rad, { flex: 1 }]}>
        <View style={{ flex: 1, gap: 5 }}>
          <View style={[s.rad, { gap: 4 }]}>
            <T size={19} weight="bold" numberOfLines={2} style={{ flexShrink: 1 }}>{o.name}</T>
            <Icon name="chevronRight" size={15} color={colors.textDim} />
          </View>
          <T size={13} color={colors.textDim}>{produkt}</T>
          <T size={12} color={spiller || aktiv ? colors.teal : colors.textDim} style={{ fontFamily: fonts.mono }}>Lyrion · {tekst}</T>
        </View>
        <Produktbilde navn={o.name} type={o.kind} produkt={o.model} bredde={Math.min(width * 0.25, 115)} hoyde={80} />
      </Pressable>
      {klar && spiller && isLan(o.id) && <TaOver enhet={o} tittel={tittel} artist={artist} tid={tid} coverId={spor?.coverId} />}
      {klar && <IconButton icon={spiller ? 'pause' : 'play'} label={(spiller ? 'Pause i ' : 'Spill i ') + o.name}
        color={colors.bg} style={s.spill} size={22} onPress={() => send('playpause')} />}
    </View>
    {klar && linje(false)}
    {aapen && <Modal visible animationType="slide" onRequestClose={() => vis(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <ScrollView contentContainerStyle={s.side}>
          <View style={s.rad}>
            <Glass interactive radius={22} style={{ width: 44, height: 44 }}>
              <Toppknapp icon="back" label="Tilbake" onPress={() => vis(false)} />
            </Glass>
            <T size={23} weight="bold" style={{ flex: 1 }}>{o.name}</T>
          </View>
          <Produktbilde navn={o.name} type={o.kind} produkt={o.model} bredde={Math.min(width * 0.72, 400)} hoyde={Math.min(height * 0.28, 310)} />
          <View style={{ alignItems: 'center', gap: 6 }}>
            <T size={21} weight="bold">{produkt}</T>
            <T size={14} color={colors.textDim}>Lyrion · {spiller && klar && !feil ? 'Spiller nå' : tekst}</T>
          </View>
          {klar && <>
            {linje(true)}
            <LinearGradient colors={['#1C2637', '#222225']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.musikk}>
              <View style={s.rad}>
                {spor?.coverId ? <Cover coverId={spor.coverId} size={46} /> :
                  <View style={s.omslag}>
                    {[60, 44, 28, 12].map(d => <View key={d} style={{ position: 'absolute', width: d, height: d,
                      borderRadius: d / 2, borderWidth: 3, borderColor: '#537FE7', bottom: -d / 2, left: 28 - d / 2 }} />)}
                  </View>}
                <View style={{ flex: 1 }}>
                  <T weight="bold" numberOfLines={2}>{tittel || tekst}</T>
                  <T size={14} color={colors.textDim} numberOfLines={1}>{artist || 'Lyrion'}</T>
                </View>
              </View>
              <Avspilling tidUnder spiller={spiller} varighet={lengde} posisjon={tid} spol={pos => send('seek', pos)} send={send} />
            </LinearGradient>
          </>}
          <View style={[s.rad, s.kobling]}>
            <Icon name="radio" color={colors.gold} size={20} />
            <T size={14} weight="semibold" style={{ flex: 1 }}>Tilkobling</T>
            <T size={13} color={colors.textDim} style={{ flexShrink: 1 }}>{o.lan ? 'Lyrion · Dette nettet' : o.server?.navn || 'Lyrion'}</T>
          </View>
          {(feil || tilkoblingsfeil) ? <T accessibilityRole="alert" color={colors.danger}>{feil || tilkoblingsfeil}</T> : null}
          <Pressable accessibilityRole="button" disabled={sperret} onPress={velg} style={s.velg}>
            <T weight="semibold" color={sperret ? colors.textDim : colors.gold}>{sperret ? beskjed : aktiv ? 'Koble fra' : 'Velg som utgang'}</T>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </View>;
}

const s = StyleSheet.create({
  kort: { borderWidth: 1, borderColor: colors.line, borderRadius: 24, backgroundColor: colors.surface, padding: 14, paddingBottom: 8, gap: 5 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  spill: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.text },
  side: { width: '100%', maxWidth: 540, alignSelf: 'center', padding: 16, gap: 18 },
  omslag: { width: 46, height: 46, borderRadius: 10, overflow: 'hidden', backgroundColor: '#122655' },
  musikk: { borderRadius: 23, padding: 16, gap: 6 },
  kobling: { padding: 16, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface2 },
  velg: { alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 24, backgroundColor: colors.surface },
});
