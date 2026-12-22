import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Modal, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useEventListener } from 'expo';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { api } from '../api';
import { gestureTick } from '../haptikk';
import { shareAssets } from '../actions';
import { FJAER, NATIVE, KURVE_INN } from '../bevegelse';
import { bla, minneDrag } from '../minneSpill';
import { shortDate } from '../format';
import { setViewerList } from '../store';
import type { Memory } from '../types';
import { useServerImage } from './Thumb';
import { DelArkVert } from './DelArk';
import { DelFremdrift } from './DelFremdrift';
import { LinearGradientFallback } from './Gradient';
import { GlassKnapp, TekstKapsel } from './visning/Kontroller';
import { T } from './ui';

function Film({ id, pause, stille, slutt, fram }: { id: string; pause: boolean; stille: boolean; slutt: () => void; fram: Animated.Value }) {
  const src = api.source(api.fileUrl(id, 'video'));
  const spiller = useVideoPlayer({ uri: src.uri, headers: src.headers }, p => {
    p.muted = true;
    p.timeUpdateEventInterval = 0.1;
  });
  useEffect(() => { spiller.muted = stille; }, [spiller, stille]);
  useEffect(() => { if (pause) spiller.pause(); else spiller.play(); }, [spiller, pause]);
  useEventListener(spiller, 'playToEnd', slutt);
  useEventListener(spiller, 'timeUpdate', ({ currentTime }) => {
    if (spiller.duration > 0) fram.setValue(Math.min(1, currentTime / spiller.duration));
  });
  return <VideoView player={spiller} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" surfaceType={Platform.OS === 'android' ? 'textureView' : undefined} />;
}

export function MinneSpiller({ liste, start, lukk, album = false }: { album?: boolean; liste: Memory[]; start: number; lukk: () => void }) {
  const [pos, sett] = useState({ minne: start, bilde: 0 });
  const [pause, stopp] = useState(false);
  const [stille, demp] = useState(true);
  const [drar, dra] = useState(false);
  const [klar, lastet] = useState('');
  const { width, height } = useWindowDimensions();
  const kant = useSafeAreaInsets();
  const y = useRef(new Animated.Value(0)).current;
  const fram = useRef(new Animated.Value(0)).current;
  const tid = useRef(0);
  const aktiv = useRef(pos);
  aktiv.current = pos;
  const m = liste[pos.minne];
  const a = m.assets[pos.bilde];
  const img = useServerImage(api.fileUrl(a.id, 'preview'));
  const tittel = m.yearsAgo ? 'For ' + (m.yearsAgo === 1 ? 'ett år' : m.yearsAgo + ' år') + ' siden' : m.title;
  const video = a.type === 'video';
  const web = Platform.OS === 'web';
  const [overview, setOverview] = useState(false);
  const next = liste[pos.minne + 1];
  const vent = pause || drar || overview;
  const bytt = (steg: 1 | -1, hel = false) => {
    const ny = bla(liste.map(x => x.assets.length), pos, steg, hel);
    if (!ny) return lukk();
    if (ny.minne !== pos.minne || hel) {
      y.setValue(steg * height + (hel ? sisteDrag.current : 0));
      Animated.timing(y, { toValue: 0, duration: 265, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
    }
    sisteDrag.current = 0;
    tid.current = 0;
    fram.setValue(0);
    stopp(false);
    sett(ny);
  };
  const neste = useRef(() => {});
  neste.current = () => bytt(1);
  useEffect(() => {
    if (vent || video || klar !== a.id) return;
    const startTid = Date.now();
    const anim = Animated.timing(fram, { toValue: 1, duration: Math.max(0, 5000 - tid.current), easing: Easing.linear, useNativeDriver: NATIVE });
    anim.start(({ finished }) => { if (finished) neste.current(); });
    return () => {
      anim.stop();
      if (aktiv.current === pos) tid.current += Date.now() - startTid;
    };
  }, [vent, video, klar, a.id, fram, pos]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', x => { if (x !== 'active') stopp(true); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const tast = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') bytt(1);
      else if (e.key === 'ArrowLeft') bytt(-1);
      else if (e.key === 'ArrowUp') bytt(1, true);
      else if (e.key === 'ArrowDown') bytt(-1, true);
      else if (e.key === ' ') stopp(p => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', tast);
    return () => window.removeEventListener('keydown', tast);
  });
  const sisteDrag = useRef(0);
  const retur = () => {
    dra(false);
    sisteDrag.current = 0;
    Animated.spring(y, { toValue: 0, ...FJAER, useNativeDriver: NATIVE }).start();
  };
  const handlinger = useRef({ bytt, lukk });
  handlinger.current = { bytt, lukk };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > Math.max(8, Math.abs(g.dx)),
    onPanResponderGrant: () => dra(true),
    onPanResponderMove: (_, g) => {
      if (!minneDrag(sisteDrag.current, 0, height) && minneDrag(g.dy, 0, height)) gestureTick();
      sisteDrag.current = g.dy;
      y.setValue(g.dy);
    },
    onPanResponderTerminate: retur,
    onPanResponderRelease: (_, g) => {
      const steg = minneDrag(g.dy, g.vy, height);
      if (!steg) return retur();
      if (!minneDrag(sisteDrag.current, 0, height)) gestureTick();
      if (steg < 0 && !pos.minne) return handlinger.current.lukk();
      dra(false);
      handlinger.current.bytt(steg, true);
    },
  }), [height, pos.minne, y]);
  const vis = (alle: boolean) => {
    lukk();
    if (album && alle) return;
    setViewerList(m.assets);
    router.push((alle ? '/minne/' + pos.minne : '/bilde/' + encodeURIComponent(a.id)) as never);
  };
  const fyll = !web && a.width && a.height && Math.abs(Math.log(a.width / a.height * height / width)) < 0.45;
  const antall = Math.min(m.assets.length, Math.max(1, Math.floor(width / 8)));
  const fra = Math.max(0, Math.min(pos.bilde - Math.floor(antall / 2), m.assets.length - antall));
  return <Modal transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={lukk}>
    <View style={{ flex: 1, backgroundColor: web ? '#131314' : '#000' }}>
      {web && next?.assets.length && width > 850 ? <Pressable onPress={()=>bytt(1,true)} accessibilityRole="button" accessibilityLabel="Neste minne"
        style={{position:'absolute',right:0,top:'18%',height:'58%',width:'12%',borderRadius:18,overflow:'hidden',justifyContent:'flex-end'}}>
        <Image source={api.source(api.fileUrl(next.assets[0].id,'preview'))} style={StyleSheet.absoluteFill} contentFit="cover"/>
        <T color="white" style={{padding:12,backgroundColor:'#0008'}}>Neste · {next.title}</T>
      </Pressable> : null}
      {!web && [-1, 1].map(retning => {
        const nabo = liste[pos.minne + retning]?.assets[0];
        if (!nabo) return null;
        const source = api.source(api.fileUrl(nabo.id, 'preview'));
        return <Animated.View key={retning} pointerEvents="none" style={[StyleSheet.absoluteFill, {
          transform: [{ translateY: Animated.add(y, retning * height) }], overflow: 'hidden', borderRadius: 24,
        }]}>
          <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={64} />
          <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" />
        </Animated.View>;
      })}
      <Animated.View {...pan.panHandlers} style={[{ flex: 1, transform: [{ translateY: y }], overflow: 'hidden', borderRadius: drar ? 24 : 0 }, web && {backgroundColor:'#000',marginHorizontal:width>850?'14%':8,marginTop:20,borderRadius:20}]}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {!web && !fyll && <Image source={img.source} style={StyleSheet.absoluteFill} blurRadius={64} contentFit="cover" />}
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: fram.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }] }]}>
          <Image key={pos.minne} source={img.source} style={StyleSheet.absoluteFill} contentFit={fyll ? 'cover' : 'contain'} transition={160}
            onLoad={() => lastet(a.id)} onError={() => { img.onError(); lastet(a.id); }} />
          </Animated.View>
          {video && <Film key={a.id} id={a.id} pause={vent} stille={stille} slutt={() => bytt(1)} fram={fram} />}
          <LinearGradientFallback style={[StyleSheet.absoluteFill, { top: '60%' }]} />
          <LinearGradientFallback style={[StyleSheet.absoluteFill, { bottom: '70%' }]} from="#0009" to="transparent" />
        </View>
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {['Forrige bilde',pause ? 'Spill av' : 'Pause','Neste bilde'].map((label, i) =>
            <Pressable key={i} accessibilityRole="button" accessibilityLabel={label} style={{ flex: i === 1 ? 2 : 1 }}
              onPress={() => i === 1 ? stopp(!pause) : bytt(i === 0 ? -1 : 1)} onLongPress={() => stopp(true)} />)}
        </View>
        <View style={{ paddingTop: kant.top + 8, paddingHorizontal: 16 }} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', gap: 3, marginBottom: 10 }} pointerEvents="none">
            {m.assets.slice(fra, fra + antall).map((_, j) => <View key={j} style={{ flex: 1, height: 3, backgroundColor: '#ffffff50', borderRadius: 3 }}>
              <Animated.View style={{ flex: 1, backgroundColor: 'white', transformOrigin: 'left', transform: [{ scaleX: j + fra === pos.bilde ? fram : j + fra < pos.bilde ? 1 : 0 }] }} />
            </View>)}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <GlassKnapp icon="close" label="Lukk minnet" onPress={lukk} />
            {(web || pause) && <View style={{ alignItems: 'center', flex: 1 }}>
              <T color="#fff" weight="bold" numberOfLines={1}>{tittel}</T>
              <T color="#fff" size={12}>{pause ? 'Pause · ' : ''}{shortDate(a.takenAt)}</T>
            </View>}
            <GlassKnapp icon={pause ? 'play' : 'pause'} label={pause ? 'Fortsett' : 'Pause'} onPress={() => stopp(!pause)} />
          </View>
        </View>
        <View style={{ flex: 1 }} pointerEvents="none" />
        {!web && !pause && pos.bilde === 0 && <T size={30} weight="bold" color="#fff" style={{ margin: 20, marginBottom: 60 }} numberOfLines={2}>{tittel}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: kant.bottom + 10 }}>
          <TekstKapsel tekst={pause ? 'Vis alle' : 'Vis bilde'} onPress={() => vis(pause)} />
          <View style={{ flex: 1 }} />
          {video && <TekstKapsel tekst={stille ? 'Lyd på' : 'Lyd av'} onPress={() => demp(!stille)} />}
          <GlassKnapp icon="share" label="Del" onPress={() => { stopp(true); shareAssets([a.id]); }} />
          <GlassKnapp icon="grid" label="Alle bilder i minnet" onPress={() => vis(true)} />
        </View>
      </Animated.View>
      {web && <>
        <button aria-expanded={overview} title={overview?'Skjul bilder':'Vis bilder'} style={{background:'white',color:'#222',border:0,borderRadius:24,width:42,height:42,alignSelf:'center',margin:10,fontSize:24,cursor:'pointer'}} onClick={()=>setOverview(!overview)}>{overview?'⌃':'⌄'}</button>
        {overview && <div style={{display:'flex',gap:8,margin:'0 10% 18px',overflowX:'auto'}}>
          {m.assets.map((item,i)=><button key={item.id} aria-label={'Vis bilde '+(i+1)} style={{position:'relative',flex:'0 0 124px',height:112,border:i===pos.bilde?'2px solid #ffb49f':'none',borderRadius:14,overflow:'hidden',cursor:'pointer',background:'#242424'}}
            onClick={()=>{tid.current=0;fram.setValue(0);sett({...pos,bilde:i});setOverview(false);}}>
            <Image source={api.source(api.fileUrl(item.id,'thumb'))} style={StyleSheet.absoluteFill} contentFit="cover"/>
          </button>)}
        </div>}
      </>}
      <DelArkVert lokal /><DelFremdrift lokal />
    </View>
  </Modal>;
}
