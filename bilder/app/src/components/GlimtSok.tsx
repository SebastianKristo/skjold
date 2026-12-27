import { type ComponentRef, memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import Animated, { FadeInDown, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { api } from '../api';
import { duration } from '../format';
import { glimtKilde, glimtSti, glimtTreff, type GlimtTreff, type GlimtType } from '../glimtSok';
import { useApiVersion } from '../hooks';
import { setViewerList } from '../store';
import { colors, fonts } from '../theme';
import { Icon } from './Icon';
import { AssetImage } from './Thumb';
import { Pressable } from './Trykk';
import { T } from './ui';

function Kule({ size }: { size: number }) {
  const id = 'glimt' + useId().replace(/[^a-zA-Z0-9]/g, '');
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <Defs><RadialGradient id={id} cx="34%" cy="24%" rx="74%" ry="76%">
      <Stop offset="0" stopColor="#fffefa" /><Stop offset=".16" stopColor="#ffe9ab" />
      <Stop offset=".46" stopColor="#ffac73" /><Stop offset=".74" stopColor="#f47169" />
      <Stop offset="1" stopColor="#a14a65" />
    </RadialGradient></Defs>
    <Circle cx={50} cy={50} r={49} fill={'url(#' + id + ')'} />
    <Path d="M6 69C24 13 73 74 95 32C81 76 30 32 13 82Z" fill="#fff" opacity={0.55} />
  </Svg>;
}

export function GlimtKnapp({ tekst, forbered }: { tekst: string; forbered?: () => void }) {
  // Panelet blir stående i ruten mens den tones ut, og bygges på nytt neste gang det åpnes.
  const [start, settStart] = useState<{ tekst: string; sesjon: string; nr: number }>();
  const [synlig, visRute] = useState(false);
  const rolig = useReducedMotion();
  const sesjon = useApiVersion() + api.serverUrl;
  useEffect(() => { settStart(s => s?.sesjon === sesjon ? s : undefined); }, [sesjon]);
  const lukk = useCallback(() => visRute(false), []);
  const aapne = () => { forbered?.(); settStart(s => ({ tekst: tekst.slice(0, 200), sesjon, nr: (s?.nr ?? 0) + 1 })); visRute(true); };
  if (api.demo) return null;
  return <>
    {Platform.OS === 'web' ?
      <button type="button" title="Søk med Glimt" aria-label="Søk med Glimt"
        style={{ display: 'grid', placeItems: 'center', padding: 0, width: 40, height: 40, minHeight: 40, flexShrink: 0, background: 'transparent' }}
        onClick={e => { e.preventDefault(); e.stopPropagation(); aapne(); }}><Kule size={26} /></button> :
      <Pressable accessibilityRole="button" accessibilityLabel="Søk med Glimt" onPress={aapne}
        style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Kule size={26} /></Pressable>}
    {start?.sesjon === sesjon && api.loggedIn && <Modal transparent visible={synlig} animationType={rolig ? 'none' : 'fade'} onRequestClose={lukk} statusBarTranslucent>
      <GlimtSok key={start.nr} start={start.tekst} lukk={lukk} />
    </Modal>}
  </>;
}

const valg = [[undefined, 'Alle'], ['image', 'Bilder'], ['video', 'Videoer']] as const;
const forslag = ['I fjor sommer', 'Fjell', 'Solnedgang'];
const web = Platform.OS === 'web';

const GlimtSok = memo(function GlimtSok({ start, lukk }: { start: string; lukk: () => void }) {
  const { width, height } = useWindowDimensions();
  const [tekst, skriv] = useState(start);
  const [type, velgType] = useState<GlimtType>();
  const [venter, vent] = useState(false);
  const [mer, visMer] = useState(false);
  const [melding, meld] = useState('');
  const [treff, vis] = useState<GlimtTreff[]>([]);
  const nr = useRef(0);
  const brukGlimt = useRef(true);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const rolig = useReducedMotion();
  const kolonner = width < 420 ? 3 : width < 620 ? 4 : 5;
  const side = Math.floor((Math.min(width - 24, 760) - 34 - (kolonner - 1) * 7) / kolonner);
  useEffect(() => {
    const app = AppState.addEventListener('change', tilstand => { if (tilstand === 'background') lukk(); });
    return () => { nr.current++; app.remove(); };
  }, [lukk]);

  function endre(q: string) {
    nr.current++;
    skriv(q); vis([]); meld(''); vent(false); visMer(false);
  }

  async function sok(q: string, filter: GlimtType, tolk = true) {
    q = q.trim();
    endre(q);
    if (!q) { input.current?.focus(); return; }
    if (q.split(/\s+/).length > 24) { meld('Bruk høyst 24 søkeord.'); return; }
    Keyboard.dismiss();
    brukGlimt.current = tolk;
    const kall = nr.current;
    vent(true);
    try {
      const svar = await api.req('/api/glimt/sok', { method: 'POST', body: { q, type: filter, tolk } });
      if (kall !== nr.current) return;
      if (!Array.isArray(svar?.items)) throw Error();
      const bilder = glimtTreff(svar.items);
      vis(bilder);
      const kilde = glimtKilde(svar);
      meld(bilder.length ? kilde : kilde + ' · Ingen treff. Prøv et annet sted eller år.');
    } catch {
      if (kall === nr.current) meld('Fikk ikke søkt. Sjekk at Bilder-serveren er oppdatert og tilgjengelig.');
    } finally { if (kall === nr.current) vent(false); }
  }

  function aapne(a: GlimtTreff) {
    setViewerList(treff);
    lukk();
    router.push(glimtSti(a) as never);
  }

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.bak}>
    <Pressable accessibilityLabel="Lukk Glimt" onPress={lukk} style={StyleSheet.absoluteFill} />
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {web || Platform.OS === 'ios' ? <BlurView tint="dark" intensity={48} style={StyleSheet.absoluteFill} /> : null}
      <LinearGradient colors={['#29172f66', '#9c4d334d', '#101016a8']} style={StyleSheet.absoluteFill} />
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, width: Math.min(width, 784) }}
      contentContainerStyle={{ alignItems: 'center', paddingVertical: 18 }}>
      <Animated.View entering={rolig ? undefined : ZoomIn.duration(320)} style={{ alignItems: 'center', marginBottom: 14, gap: 5 }}>
        <Kule size={height < 550 ? 36 : width < 500 ? 54 : 76} />
        <T weight="semibold" size={14} color="#fff">Glimt</T>
      </Animated.View>
      <Animated.View entering={rolig ? undefined : FadeInDown.duration(300).delay(40)}>
      <LinearGradient colors={['#443330fa', '#201d20fc', '#18181afa']} style={[s.kort, { width: Math.min(width - 24, 760) }]}>
        <View style={s.felt}>
          <Icon name="sparkle" size={20} color={colors.accentLight} />
          <TextInput ref={input} autoFocus value={tekst} onChangeText={endre} maxLength={200} returnKeyType="search"
            onSubmitEditing={() => sok(tekst, type)} keyboardAppearance="dark" accessibilityLabel="Spør Glimt"
            placeholder="Hva leter du etter?" placeholderTextColor="#e2d0c9" style={s.input} />
          {!!tekst && <Pressable accessibilityRole="button" accessibilityLabel="Tøm søket" onPress={() => { endre(''); input.current?.focus(); }} hitSlop={6}>
            <Icon name="close" size={17} color="#f7e6df" /></Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="Send til Glimt" disabled={venter} onPress={() => sok(tekst, type)} style={s.send}>
            {venter ? <ActivityIndicator color="#4b2117" /> : <Icon name="search" size={20} color="#4b2117" />}
          </Pressable>
        </View>
        <View style={s.rad}>
          {valg.map(([id, navn]) => <Pressable key={navn} accessibilityRole="button" accessibilityState={{ selected: type === id }}
            onPress={() => { velgType(id); if (melding || venter) void sok(tekst, id, brukGlimt.current); }}
            style={[s.brikke, id === type && { backgroundColor: colors.accentLight }]}>
            <T size={13} weight="semibold" color={id === type ? '#462018' : '#fff'}>{navn}</T></Pressable>)}
          <Pressable accessibilityLabel="Lukk" accessibilityRole="button" onPress={lukk} style={{ marginLeft: 'auto', padding: 8 }}>
            <Icon name="close" size={19} color="#fff" /></Pressable>
        </View>
        <T size={13} numberOfLines={3} color="#efded6" accessibilityLiveRegion="polite">
          {venter ? 'Søker i biblioteket …' : melding || 'Glimt får søketeksten når du sender. Bildene blir i Bilder.'}
        </T>
        {!melding && !venter && <View style={s.rad}>
          {forslag.map(f => <Pressable key={f} accessibilityRole="button" style={s.brikke} onPress={() => { endre(f); input.current?.focus(); }}>
            <T size={12} color="#fff">{f}</T></Pressable>)}
        </View>}
        {treff.length > 0 && <>
          <View style={s.rad}>
            <T weight="semibold" color="#fff">{treff.length === 20 ? 'Topp 20' : treff.length + ' treff'}</T>
            {treff.length > kolonner && <Pressable accessibilityRole="button" onPress={() => visMer(!mer)} style={{ marginLeft: 'auto', padding: 6 }}>
              <T color={colors.accentLight} size={14}>{mer ? 'Vis færre' : 'Vis flere'}</T></Pressable>}
          </View>
          <View style={s.rad}>
            {treff.slice(0, mer ? 20 : kolonner).map(a => <Pressable key={a.id} accessibilityRole="imagebutton"
              accessibilityLabel={[a.fileName, a.sub, a.hvorfor].filter(Boolean).join(', ')} onPress={() => aapne(a)}
              style={{ width: side, height: side, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card }}>
              <AssetImage id={a.id} />
              {a.type === 'video' && <View style={s.tid}><T size={11} color="#fff">▶ {a.treffMs != null ? duration(a.treffMs) || '0:00' : duration(a.durationMs)}</T></View>}
            </Pressable>)}
          </View>
          <T size={13} color="#f6e8e2" numberOfLines={2}>{[treff[0].fileName, treff[0].sub].filter(Boolean).join(' · ')}</T>
          {!!treff[0].utdrag && <T size={13} numberOfLines={2} color="#dfcbc4">{treff[0].utdrag}</T>}
        </>}
        {!!tekst.trim() && !venter && <Pressable accessibilityRole="button" onPress={() => sok(tekst, type, false)} style={{ alignSelf: 'flex-start', paddingVertical: 6 }}>
          <T size={13} color={colors.accentLight}>Søk uten Glimt</T></Pressable>}
      </LinearGradient>
      </Animated.View>
    </ScrollView>
  </KeyboardAvoidingView>;
});

const s = StyleSheet.create({
  bak: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#130e18a8', paddingVertical: 28 },
  kort: { borderRadius: 30, padding: 16, borderWidth: 1, borderColor: '#ffffff38', gap: 13 },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#ffffff17', borderRadius: 30, padding: 7, paddingLeft: 14 },
  input: { flex: 1, minWidth: 0, fontSize: 16, fontFamily: fonts.medium, color: '#fff', height: 40, paddingVertical: 0 },
  send: { width: 40, height: 40, borderRadius: 24, backgroundColor: colors.accentLight, alignItems: 'center', justifyContent: 'center' },
  rad: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  brikke: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 24, backgroundColor: '#ffffff16' },
  tid: { position: 'absolute', bottom: 6, right: 6, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 3, backgroundColor: '#000b' },
});
