import { useState, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { api } from '../../api';
import { bytes, duration, longDate, time } from '../../format';
import { toast } from '../../store';
import type { AssetDetail } from '../../types';
import { MiniMap } from '../MiniMap';
import { AssetImage } from '../Thumb';
import { Pressable } from '../Trykk';
import { lukkerTekst, megapiksler, opplastetFra } from './infoTekst';

type Props = {
  detail: AssetDetail;
  onEndreDato?: () => void;
  onEndreSted?: () => void;
  onTags?: () => void;
  beskrivelse: ReactNode;
  children: ReactNode;
};

export function TelefonInfo({ detail: d, onEndreDato, onEndreSted, onTags, beskrivelse, children }: Props) {
  const [visKamera, settVisKamera] = useState(true);
  const e = d.exif;
  const eier = d.isOwner !== false;
  const fil = d.fileName || (d.type === 'video' ? 'Video' : 'Bilde');
  const format = (fil.match(/\.([a-z0-9]{2,6})$/i)?.[1] || d.mimeType?.split('/')[1])?.toUpperCase();
  const kamera = [e.make, e.model].filter(Boolean).join(' ');
  const sted = [d.city, d.country].filter(Boolean).join(', ');
  const pos = d.lat != null && d.lon != null;
  const apneKart = () => void Linking.openURL(`https://maps.apple.com/?ll=${d.lat},${d.lon}&q=${encodeURIComponent(sted || 'Bildested')}`)
    .catch(() => toast('Kunne ikke åpne Kart.'));
  const data = [
    d.type === 'video' ? duration(d.durationMs) : megapiksler(d.width, d.height),
    d.width && d.height ? `${d.width} × ${d.height}` : null,
    d.hdr ? 'HDR' : null, bytes(e.fileSize ?? d.fileSize),
  ].filter(Boolean).join(' · ');
  const felt = [
    e.iso ? `ISO ${e.iso}` : null, e.focalLength ? `${e.focalLength} mm` : null,
    e.ev != null ? `${e.ev} EV` : null, e.aperture ? `ƒ${e.aperture}` : null, lukkerTekst(e.shutter),
  ].filter(Boolean);
  const motiv = [...new Set([...d.objects.map(o => o.label), ...d.tags.map(t => t.name)].filter(Boolean))];
  const egne = d.tags.filter(t => !t.source || t.source === 'user').map(t => t.name);
  function endreStikkord() {
    const start = egne.join(', ');
    Alert.prompt('Stikkord', 'Skill stikkordene med komma.', [
      { text: 'Avbryt', style: 'cancel' },
      { text: 'Lagre', onPress: async svar => {
        if (typeof svar !== 'string' || svar === start) return;
        try {
          await api.setTags(d.id, [...new Set(svar.split(',').map(v => v.trim()).filter(Boolean))]);
          onTags?.();
          toast('Stikkord lagret.');
        } catch { toast('Kunne ikke lagre stikkordene.'); }
      } },
    ], 'plain-text', start);
  }
  function sok() {
    // Lukk den transparente bildevisningen før søkefanen vises.
    if (!motiv.length) return router.dismissTo('/utforsk');
    const vis = (valg: string) => router.dismissTo(`/ting/${encodeURIComponent(valg)}` as never);
    if (motiv.length === 1) return vis(motiv[0]);
    ActionSheetIOS.showActionSheetWithOptions({
      title: 'Søk i bildene dine', options: [...motiv, 'Avbryt'], cancelButtonIndex: motiv.length,
    }, i => { if (motiv[i]) vis(motiv[i]); });
  }
  return (
    <View style={s.innhold}>
        <View style={s.rad}>
          {eier && <Pressable style={[s.kort, s.rad, s.fyll, s.snarvei]} accessibilityRole="button" onPress={endreStikkord}>
            <View style={s.ikon}><SymbolView name="tag" size={22} weight="semibold" tintColor="#fff" /></View>
            <Text style={[s.tekst, s.fyll]}>Stikkord</Text>
          </Pressable>}
          <Pressable style={[s.kort, s.rad, s.fyll, s.snarvei]} accessibilityRole="button" onPress={sok}>
            <View style={s.ikon}><SymbolView name="photo.badge.magnifyingglass" size={24} weight="semibold" tintColor="#fff" /></View>
            <Text style={[s.tekst, s.fyll]}>Bildesøk</Text>
          </Pressable>
        </View>
        {beskrivelse}
        <Animated.View layout={LinearTransition.duration(210)} style={s.kort}>
          <View style={s.luft}>
            <View style={s.rad}>
              <Text style={[s.tekst, s.fyll]}>{longDate(d.takenAt)} · {time(d.takenAt)}</Text>
              {eier && onEndreDato && <Pressable onPress={onEndreDato} hitSlop={10} accessibilityRole="button" accessibilityLabel="Juster dato og tid"><Text style={s.lenke}>Juster</Text></Pressable>}
            </View>
            <View style={s.rad}>
              <SymbolView name="icloud" size={19} tintColor="#aaaab1" />
              <Text selectable style={[s.dim, s.fyll]}>{fil}</Text>
              {format && <Text style={s.format}>{format}</Text>}
            </View>
          </View>
          {kamera || e.lens || data || felt.length || e.timezone ? <>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: visKamera }} onPress={() => settVisKamera(v => !v)} style={[s.rad, s.luft, s.deler]}>
              <SymbolView name="camera.aperture" size={20} tintColor="#b9b9bf" />
              <Text style={[s.tekst, s.fyll]}>{kamera || 'Filinformasjon'}</Text>
              <SymbolView name={visKamera ? 'chevron.up' : 'chevron.down'} size={15} weight="bold" tintColor="#b9b9bf" />
            </Pressable>
            {visKamera && <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
              {e.lens || data || e.timezone ? <View style={[s.luft, s.deler]}>
                {e.lens && <Text style={s.dim}>{e.lens}</Text>}
                {data && <Text style={s.dim}>{data}</Text>}
                {e.timezone && <Text style={s.dim}>{e.timezone}</Text>}
              </View> : null}
              {felt.length > 0 && <View style={[s.tallRad, s.deler]}>
                {felt.map((v, i) => <Text key={i} style={[s.tall, i > 0 && s.skille]}>{v}</Text>)}
              </View>}
            </Animated.View>}
          </> : null}
        </Animated.View>
        <Animated.View layout={LinearTransition.duration(210)} style={{ gap: 16 }}>
          {(pos || sted || eier) && (
            <View style={s.kort}>
              {pos && (
                <Pressable accessibilityRole="button" accessibilityLabel="Åpne i Kart" onPress={apneKart}>
                  <MiniMap lat={d.lat!} lon={d.lon!} height={156} zoom={14} framed={false} hidePin />
                  <View pointerEvents="none" style={s.markor}>
                    <View style={s.bilde}><AssetImage id={d.id} thumbhash={d.thumbhash} /></View>
                    <View style={s.spiss} />
                  </View>
                </Pressable>
              )}
              <View style={[s.rad, s.luft, { gap: 16 }]}>
                {pos ? <Pressable style={s.fyll} accessibilityRole="link" accessibilityLabel="Vis i bildekartet" onPress={() => router.navigate('/kart' as never)}>
                  <Text style={s.lenke}>{sted || `${d.lat!.toFixed(4)}, ${d.lon!.toFixed(4)}`}  ›</Text>
                </Pressable> : <Text style={[s.tekst, s.fyll]}>{sted || 'Uten sted'}</Text>}
                {pos && <Pressable accessibilityRole="link" onPress={apneKart} hitSlop={6}><Text style={s.lenke}>Åpne i Kart</Text></Pressable>}
                {eier && onEndreSted && <Pressable accessibilityRole="button" accessibilityLabel="Juster sted" onPress={onEndreSted} hitSlop={10}><Text style={s.lenke}>{pos || sted ? 'Juster' : 'Legg til sted'}</Text></Pressable>}
              </View>
            </View>
          )}
          {d.source || d.deviceId ? <Text style={s.dim}>{opplastetFra(d.source, d.deviceId)}</Text> : null}
          {children}
        </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  snarvei: { minHeight: 64, padding: 12, gap: 7 },
  ikon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#2c2c2e', alignItems: 'center', justifyContent: 'center' },
  innhold: { gap: 16 },
  kort: { borderRadius: 24, borderCurve: 'continuous', backgroundColor: '#1d1d1f', overflow: 'hidden' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  luft: { paddingHorizontal: 16, paddingVertical: 13, gap: 6 },
  fyll: { flex: 1, minWidth: 0 },
  tekst: { color: '#fff', fontSize: 15, fontWeight: '600' },
  lenke: { color: '#299bff', fontSize: 15, fontWeight: '600' },
  dim: { color: '#aaaab1', fontSize: 14, fontWeight: '500' },
  format: { color: '#fff', fontSize: 12, fontWeight: '600', backgroundColor: '#303033', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  deler: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#414144' },
  tallRad: { paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-evenly', flexWrap: 'wrap', rowGap: 8 },
  tall: { flexGrow: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: '#aaaab1', paddingHorizontal: 6 },
  skille: { borderLeftWidth: StyleSheet.hairlineWidth, borderColor: '#414144' },
  markor: { position: 'absolute', top: 22, alignSelf: 'center', alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 5, shadowOffset: { width: 0, height: 3 } },
  bilde: { height: 50, width: 50, borderRadius: 9, borderWidth: 3, borderColor: '#eee', overflow: 'hidden', backgroundColor: '#222' },
  spiss: { borderTopWidth: 7, borderTopColor: '#eee', borderLeftWidth: 7, borderRightWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
});
