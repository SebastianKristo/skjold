import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useSharedValue, useAnimatedScrollHandler } from 'react-native-reanimated';
import { router } from 'expo-router';
import { bytes, shortDate, time, duration } from '../../format';
import { skalApneInfo } from '../../sveip';
import type { AssetDetail } from '../../types';
import { T } from '../ui';
import { Icon } from '../Icon';
import { Pressable } from '../Trykk';
import { MiniMap } from '../MiniMap';
import { AndroidTekst } from './AndroidTekst';
import { eksponering, megapiksler, opplastetFra } from './infoTekst';

const aksent = '#ffb4a3';
export function AndroidInfo({ detail: d, onClose, onEndreDato, onEndreSted, beskrivelse, children }: {
  detail: AssetDetail; onClose: () => void; onEndreDato?: () => void; onEndreSted?: () => void; beskrivelse: ReactNode; children: ReactNode;
}) {
  const [mer, vis] = useState(false);
  const e = d.exif;
  const eier = d.isOwner !== false;
  const sted = [d.city, d.country].filter(Boolean).join(', ');
  const koordinater = d.lat != null && d.lon != null;
  const maal = [d.type === 'image' && megapiksler(d.width, d.height), d.width && d.height && d.width + ' × ' + d.height,
    d.durationMs && duration(d.durationMs), d.hdr && 'HDR'].filter(Boolean);
  const topp = useSharedValue(true);
  const bunn = useSharedValue(true);
  const opp = useSharedValue(false);
  const ned = useSharedValue(false);
  const rull = useAnimatedScrollHandler(ev => {
    topp.value = ev.contentOffset.y <= 1;
    bunn.value = ev.contentOffset.y + ev.layoutMeasurement.height >= ev.contentSize.height - 1;
  });
  const gest = useMemo(() => {
    const sveip = Gesture.Pan().maxPointers(1).activeOffsetY([-10,10]).failOffsetX([-16,16])
      .onTouchesDown(ev => {
        const grep = ev.allTouches[0]?.y < 40;
        opp.value = grep || bunn.value;
        ned.value = grep || topp.value;
      })
      .onEnd((ev, ok) => {
        if (ok && ((opp.value && skalApneInfo(ev.translationY, ev.velocityY / 1000)) ||
          (ned.value && skalApneInfo(-ev.translationY, -ev.velocityY / 1000)))) runOnJS(onClose)();
      });
    return Gesture.Simultaneous(sveip, Gesture.Native());
  }, [topp, bunn, opp, ned, onClose]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
  const [h, hoyde] = useState(0);
  const [innhold, settInnhold] = useState(0);
  useEffect(() => { bunn.value = innhold <= h + 1; }, [innhold,h,bunn]);
  return (
    <GestureDetector gesture={gest}>
      <Animated.ScrollView onScroll={rull} scrollEventThrottle={16} keyboardShouldPersistTaps="handled"
        onLayout={ev => hoyde(ev.nativeEvent.layout.height)}
        onContentSizeChange={(_, y) => settInnhold(y)}
        contentContainerStyle={s.innhold} overScrollMode="never">
        <Pressable style={s.grep} accessibilityRole="button" accessibilityLabel="Lukk info" onPress={onClose}>
          <View style={s.strek} />
        </Pressable>
        <Pressable disabled={!eier || !onEndreDato} onPress={onEndreDato} style={s.rad} accessibilityRole="button">
          <T style={{flex:1}} weight="semibold">{shortDate(d.takenAt)}  ·  {time(d.takenAt)}</T>
          {eier && onEndreDato && <Icon name="edit" size={21} />}
        </Pressable>
        {beskrivelse}
        {d.type === 'image' && <>
          <T style={s.tittel} weight="semibold">Søk i bildet</T>
          <AndroidTekst id={d.id} />
        </>}
        <T style={s.tittel} weight="semibold">Detaljer</T>
        <View style={s.gruppe}>
          <View style={[s.rad, s.kort]}>
            <Icon name="cloud" size={22} />
            <View style={{flex:1, gap:4}}>
              <T weight="semibold" size={14}>{['På serveren', bytes(e.fileSize)].filter(Boolean).join(' · ')}</T>
              <T color="#c9c5c7" size={13}>{opplastetFra(d.source,d.deviceId)}</T>
            </View>
          </View>
          <Pressable onPress={() => vis(!mer)} accessibilityRole="button" accessibilityState={{expanded:mer}} style={[s.rad,s.kort]}>
            <Icon name={d.type === 'video' ? 'video' : 'camera'} size={22} />
            <View style={{flex:1,gap:7}}>
              <T weight="semibold" size={14} selectable={false}>{d.fileName || (d.type === 'video' ? 'Video' : 'Bilde')}</T>
              {maal.length > 0 && <View style={s.maal}>{maal.map(m => <T key={String(m)} size={12} style={s.brikk}>{m}</T>)}</View>}
              {mer && <T size={13} color="#d4d0d2" selectable>{[[e.make,e.model].filter(Boolean).join(' '),e.lens,eksponering(e,' · '),d.mimeType,e.timezone,
                koordinater && d.lat!.toFixed(5) + ', ' + d.lon!.toFixed(5)].filter(Boolean).join('\n') || 'Ingen flere detaljer'}</T>}
            </View>
            <Icon name={mer ? 'chevronUp' : 'chevronDown'} size={20} />
          </Pressable>
        </View>
        {koordinater && <Pressable style={{marginTop:16}} accessibilityRole="button" accessibilityLabel="Åpne kartet" onPress={() => router.navigate('/kart' as never)}>
          <MiniMap lat={d.lat!} lon={d.lon!} />
        </Pressable>}
        {(eier || sted || koordinater) ? <Pressable style={s.rad} disabled={!eier} onPress={onEndreSted}>
          <Icon name="pin" color={aksent} size={22} />
          <T color={aksent} weight="semibold" style={{flex:1}}>{sted || (koordinater ? 'Plassering' : 'Legg til sted')}</T>
          {eier && (sted || koordinater) ? <Icon name="edit" color={aksent} size={19} /> : null}
        </Pressable> : null}
        {children}
      </Animated.ScrollView>
    </GestureDetector>
  );
}
const s = StyleSheet.create({
  innhold:{paddingHorizontal:16,paddingBottom:28},
  grep:{alignItems:'center',justifyContent:'center',height:40},
  strek:{height:4,width:32,borderRadius:2,backgroundColor:'#77747a'},
  rad:{flexDirection:'row',alignItems:'center',gap:12,minHeight:48},
  kort:{backgroundColor:'#2b292c',padding:15,borderRadius:5},
  gruppe:{borderRadius:24,overflow:'hidden',gap:3},
  tittel:{marginTop:22,marginBottom:12},
  maal:{flexDirection:'row',flexWrap:'wrap',gap:6},
  brikk:{backgroundColor:'#403d40',paddingHorizontal:8,paddingVertical:4,borderRadius:9},
});
