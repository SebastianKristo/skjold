import { lagStil, useFarger } from '../tema';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, BackHandler, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../components/Icon';
import { Pressable } from '../components/Trykk';
import { Chip, IconButton, T } from '../components/ui';
import { colors, radius } from '../theme';
import { useSkjoldStil } from '../skjold/ui';
import { FlytendeFaner } from '../components/FlytendeFaner';
import { Rom } from './Rom';

const spor = [
  { navn: 'Morgengry', artist: 'Nordlys', lyd: require('../../assets/demo/0.m4a'), farge: colors.accent },
  { navn: 'Sommerregn', artist: 'Lysløypa', lyd: require('../../assets/demo/1.m4a'), farge: colors.teal },
  { navn: 'Nattog', artist: 'Nordlys', lyd: require('../../assets/demo/2.m4a'), farge: colors.violet },
  { navn: 'Ved havet', artist: 'Lydlandskap · Episode 1', lyd: require('../../assets/demo/hav.m4a'), farge: colors.blue },
];
const episode = spor.length - 1;
const tekster = [
  ['Lys gjennom gardinen', 'En stripe over gulvet', 'Hele byen våkner', 'Mens vi står her stille'],
  ['En sky over taket', 'En dråpe på din hånd', 'Vi løper gjennom gaten', 'Og lar det regne litt til'],
  ['Vinduer som speiler oss', 'Et lys ved neste spor', 'Natten følger skinnene', 'Vi våkner langt mot nord'],
  ['Bølgene kommer inn', 'Vind langs stranden', 'Dønninger i det fjerne', 'Tilbake til stillheten'],
];
const sider = ['Hjem', 'Bibliotek', 'Media', 'Skjold', 'Søk'] as const;
const ikon = ['home', 'library', 'mic', 'speaker', 'search'] as const;
const tid = (sek: number) => Math.floor(sek / 60) + ':' + String(Math.floor(sek % 60)).padStart(2, '0');

function Omslag({ id, stor }: { id: number; stor?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  return <LinearGradient colors={[spor[id].farge, colors.bgDeep]} start={{x:0,y:0}} end={{x:0.9,y:1}}
    style={[s.omslag, stor && s.stor]}>
    <Icon name="disc" size={stor ? 96 : 26} color={colors.text} />
  </LinearGradient>;
}

// Hele økten lever i denne komponenten. Ingen token, serveradresse eller vanlig spillerøkt endres.
export function Demo({ avslutt }: { avslutt: () => void }) {
  const skjoldStil = useSkjoldStil();
  const s = useStil();
  const colors = useFarger();
  const { top, bottom } = useSafeAreaInsets();
  const [side, bytt] = useState<typeof sider[number]>('Hjem');
  const [id, velg] = useState(0);
  const [stor, vis] = useState(false);
  const [sok, skriv] = useState('');
  const [favoritter, merk] = useState([0]);
  const [liste, leggTil] = useState([1, 2]);
  const [filter, velgFilter] = useState('Alle');
  const [justerer, settJusterer] = useState(false);
  const [antall, tell] = useState(spor.map(() => 0));
  const [tekst, visTekst] = useState(false);
  const [hastighet, settFart] = useState(1);
  const [gjenta, settGjenta] = useState(false);
  const spiller = useAudioPlayer(spor[0].lyd);
  const status = useAudioPlayerStatus(spiller);
  const valgt = spor[id];
  const bredde = useRef(1);
  const rull = useRef<ComponentRef<typeof ScrollView>>(null);
  const spill = (ny: number) => {
    if (ny !== id) spiller.replace(spor[ny].lyd);
    else void spiller.seekTo(0);
    spiller.setPlaybackRate(ny === episode ? hastighet : 1);
    velg(ny);
    spiller.play();
    tell(a => a.map((v, i) => i === ny ? v + 1 : v));
  };
  const pause = () => status.playing ? spiller.pause() : status.currentTime > 0 && status.currentTime < status.duration ? spiller.play() : spill(id);
  const neste = (steg: number) => {
    const ko = side === 'Bibliotek' && filter !== 'Alle' && treff.includes(id) ? treff : spor.slice(0, episode).map((_, i) => i);
    spill(ko[(ko.indexOf(id) + steg + ko.length) % ko.length]);
  };
  useEffect(() => {
    if (!status.didJustFinish) return;
    if (gjenta) spill(id);
    else if (id !== episode) neste(1);
  }, [status.didJustFinish]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stor) vis(false); else avslutt();
      return true;
    });
    return () => sub.remove();
  }, [stor, avslutt]);
  const byttFane = (navn: typeof sider[number]) => {
    bytt(navn);
    rull.current?.scrollTo({ y: 0, animated: false });
  };
  const treff = spor.map((_, i) => i).filter(i => {
    if (side === 'Søk') return (spor[i].navn + ' ' + spor[i].artist).toLowerCase().includes(sok.trim().toLowerCase());
    if (side === 'Media') return i === episode;
    if (side === 'Hjem') return i !== episode;
    if (side !== 'Bibliotek') return true;
    return filter === 'Favoritter' ? favoritter.includes(i) : filter === 'Min spilleliste' ? liste.includes(i) : true;
  });
  const veksle = (a: number[], i: number) => a.includes(i) ? a.filter(n => n !== i) : [...a, i];
  const knapp = <IconButton icon={status.playing ? 'pause' : 'play'} label={status.playing ? 'Pause' : 'Spill'} onPress={pause}
    style={stor ? s.spill : undefined} color={stor ? colors.bg : colors.text} />;
  return <View style={[s.rot, { paddingTop: top + 6, paddingBottom: bottom + 6 }]}>
    <View style={s.rad}>
      {stor && <IconButton icon="chevronDown" label="Minimer" onPress={() => vis(false)} />}
      <T weight="bold" size={18} style={s.fleks}>Musikk <T color={colors.accent} weight="bold">Demo</T></T>
      <Pressable onPress={avslutt} accessibilityRole="button" style={s.avslutt}><T weight="semibold" size={13}>Avslutt demo</T></Pressable>
    </View>
    <ScrollView ref={rull} style={stor ? s.skjult : s.fleks} keyboardShouldPersistTaps="handled" scrollEnabled={!justerer}
      contentContainerStyle={{ paddingBottom: 24 }}>
      <T size={26} weight="bold" style={s.tittel}>{side === 'Hjem' ? 'Utforsk Musikk' : side}</T>
      <View style={side === 'Skjold' ? undefined : s.skjult}><Rom justerer={settJusterer} /></View>
      {side !== 'Skjold' && <View style={s.innhold}>
        {side === 'Hjem' && <>
          <T color={colors.textDim} size={14}>Spill de lokale sporene, lag en spilleliste eller prøv en simulert høyttaler under Skjold. Valgene slettes når du avslutter.</T>
          <View style={s.rad}>{spor.slice(0, episode).map((t, i) => <Pressable key={i} style={s.fleks} accessibilityRole="button"
            onPress={() => { spill(i); vis(true); }}>
            <LinearGradient colors={[t.farge, colors.bgDeep]} style={s.flis}>
              <Icon name="disc" size={36} /><T weight="semibold" size={12}>{t.navn}</T>
            </LinearGradient>
          </Pressable>)}</View>
          <T size={19} weight="bold">Alle spor</T>
        </>}
        {side === 'Bibliotek' && <View style={skjoldStil.rad}>
          {['Alle', 'Favoritter', 'Min spilleliste'].map(f => <Chip key={f} label={f} active={filter === f} onPress={() => velgFilter(f)} />)}
        </View>}
        {side === 'Søk' && <TextInput autoFocus style={[skjoldStil.input, { backgroundColor: colors.surface2 }]}
          placeholder="Søk etter spor eller artist" placeholderTextColor={colors.textFaint} value={sok} onChangeText={skriv} />}
        {side === 'Media' && <>
          <T weight="bold" size={21}>Din Recap</T>
          <T color={colors.textDim}>Avspillinger i denne demoen</T>
          {spor.map((t,i) => <View key={i} style={s.rad}>
            <T size={13}>{t.navn}</T><View style={s.fleks}><View style={{ width: `${100 * antall[i] / Math.max(1, ...antall)}%`, height: 8, borderRadius: 4, backgroundColor: t.farge }} /></View><T>{antall[i]}</T>
          </View>)}
          <T weight="bold" size={19}>Podkast</T>
          <T size={13} color={colors.textDim}>Et minutts lydbilde med bølger og vind. Prøv kapittelinndeling, spoling og avspillingshastighet.</T>
        </>}
        {!treff.length && <T color={colors.textDim}>{side === 'Søk' ? 'Ingen treff' : 'Legg til spor fra Hjem med stjernen eller plusstegnet.'}</T>}
        {treff.map(i => <View key={i} style={s.rad}>
          <Pressable style={[s.rad, s.fleks]} accessibilityRole="button" onPress={() => { spill(i); vis(true); }}>
            <Omslag id={i} />
            <View style={s.fleks}><T weight="semibold" color={id === i ? colors.accent : colors.text}>{spor[i].navn}</T>
              <T size={12} color={colors.textDim}>{spor[i].artist}</T></View>
          </Pressable>
          <IconButton icon="star" label={(favoritter.includes(i) ? 'Fjern fra favoritter ' : 'Favoritt ') + spor[i].navn}
            color={favoritter.includes(i) ? colors.gold : colors.textDim} onPress={() => merk(veksle(favoritter, i))} />
          <IconButton icon={liste.includes(i) ? 'check' : 'plus'} label={(liste.includes(i) ? 'Fjern fra ' : 'Legg til i ') + 'Min spilleliste, ' + spor[i].navn}
            onPress={() => leggTil(veksle(liste, i))} />
        </View>)}
      </View>}
    </ScrollView>
    {stor ? <ScrollView contentContainerStyle={s.innhold}>
      <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause' : 'Spill'} onPress={pause}><Omslag stor id={id} /></Pressable>
      <T size={26} weight="bold">{valgt.navn}</T><T color={colors.textDim}>{valgt.artist}</T>
      <Pressable accessibilityRole="adjustable" accessibilityLabel="Spol" accessibilityActions={[{name:'increment'}, {name:'decrement'}]}
        onAccessibilityAction={e => void spiller.seekTo(Math.max(0, Math.min(status.duration, status.currentTime + (e.nativeEvent.actionName === 'increment' ? 5 : -5))))}
        onLayout={e => { bredde.current = Math.max(1, e.nativeEvent.layout.width); }}
        onPress={e => void spiller.seekTo(Math.max(0, Math.min(1, e.nativeEvent.locationX / bredde.current)) * status.duration)}
        style={{ paddingVertical: 18 }}>
        <View pointerEvents="none" style={s.spor}><View style={{ height: 6, backgroundColor: colors.text, width: `${100*status.currentTime/(status.duration || 1)}%` }} /></View>
      </Pressable>
      <View style={s.rad}><T style={s.fleks}>{tid(status.currentTime)}</T><T>{tid(status.duration)}</T></View>
      <View style={[s.rad, { justifyContent: 'space-between' }]}>
        <IconButton icon="repeat" label="Gjenta" color={gjenta ? colors.accent : colors.text} onPress={() => settGjenta(!gjenta)} />
        {id === episode ? <IconButton icon="back15" label="Tilbake 15 sekunder" onPress={() => void spiller.seekTo(Math.max(0, status.currentTime - 15))} />
          : <IconButton icon="prev" label="Forrige" onPress={() => neste(-1)} />}
        {knapp}
        {id === episode ? <IconButton icon="fwd30" label="Frem 30 sekunder" onPress={() => void spiller.seekTo(Math.min(status.duration, status.currentTime + 30))} />
          : <IconButton icon="next" label="Neste" onPress={() => neste(1)} />}
        <IconButton icon="star" label="Favoritt" color={favoritter.includes(id) ? colors.gold : colors.text} onPress={() => merk(veksle(favoritter,id))} />
      </View>
      <View style={skjoldStil.rad}>
        <Chip label={id === episode ? 'Kapitler' : 'Tekst'} active={tekst} onPress={() => visTekst(!tekst)} />
        {id === episode && [1, 1.25, 1.5, 2].map(f => <Chip key={f} label={f + '×'} active={hastighet === f}
          onPress={() => { spiller.setPlaybackRate(f); settFart(f); }} />)}
      </View>
      {tekst && tekster[id].map((linje, i) => <Pressable key={i} accessibilityRole="button"
        style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => void spiller.seekTo(status.duration * i / 4)}>
        <T weight="bold" size={18} color={Math.floor(4 * status.currentTime / (status.duration || 1)) === i ? colors.accent : colors.textDim}>
          {id === episode ? tid(status.duration * i / 4) + '  ' : ''}{linje}
        </T>
      </Pressable>)}
    </ScrollView> : <>
      <View style={[s.rad,s.mini,{ backgroundColor: valgt.farge + '30' }]}>
        <Pressable style={[s.rad,s.fleks]} accessibilityRole="button" onPress={() => vis(true)}><Omslag id={id} /><T weight="semibold">{valgt.navn}</T></Pressable>
        {knapp}<IconButton icon="next" label="Neste" onPress={() => neste(1)} />
      </View>
      {Platform.OS === 'android' ? <View style={{ marginTop: 10 }}>
        <FlytendeFaner faner={sider.map((label, i) => ({ label, icon: ikon[i] }))} aktiv={sider.indexOf(side)} velg={i => byttFane(sider[i])} />
      </View> : <View style={{ flexDirection:'row' }}>{sider.map((navn,i) => {
        const farge = navn === side ? colors.accent : colors.textDim;
        return <Pressable key={navn} style={s.fane} accessibilityRole="tab" accessibilityState={{ selected: navn === side }}
          onPress={() => byttFane(navn)}>
          <Icon name={ikon[i]} color={farge} size={23} /><T size={10} weight="semibold" color={farge}>{navn}</T>
        </Pressable>;
      })}</View>}
    </>}
  </View>;
}

const useStil = lagStil(colors => StyleSheet.create({
  rot: { flex: 1, backgroundColor: colors.bg, width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 10 },
  fleks: { flex: 1, minWidth: 0 },
  skjult: { display: 'none' },
  rad: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  avslutt: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: colors.surface2, borderRadius: radius.pill },
  tittel: { marginHorizontal: 8, marginVertical: 16 },
  innhold: { gap: 14, paddingHorizontal: 8, paddingVertical: 8 },
  omslag: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stor: { width: '100%', maxWidth: 380, height: 'auto', aspectRatio: 1, borderRadius: 22, alignSelf: 'center' },
  flis: { aspectRatio: 1, borderRadius: radius.lg, padding: 8, justifyContent: 'space-between' },
  mini: { borderRadius: radius.lg, padding: 8 },
  fane: { flex: 1, minHeight: 54, gap: 4, alignItems: 'center', justifyContent: 'center' },
  spill: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.text },
  spor: { height: 6, backgroundColor: colors.surface3, borderRadius: 3, overflow: 'hidden' },
}));
