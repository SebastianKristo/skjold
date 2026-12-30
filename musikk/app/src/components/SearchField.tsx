import { lagStil, useFarger } from '../tema';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from './Trykk';
import { fonts } from '../theme';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { LinearGradient } from 'expo-linear-gradient';
import { ExpoSpeechRecognitionModule as Native } from 'expo-speech-recognition';
import { toast } from '../toast';
import { player } from '../player';

// Søkefeltet som i Apple Music (iOS 26): en mørk glasskapsel med forstørrelsesglass, hint og
// mikrofon inni, og en rund ✕-knapp ved siden av når du søker.

type SpeechRec = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void; stop: () => void };
const Speech: (new () => SpeechRec) | undefined =
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? ((window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition)
    : undefined;

/**
 * Tale til tekst med enhetens innebygde talegjenkjenning (norsk): systemets på iPhone, iPad, Mac og Android,
 * nettleserens på web. Teksten skrives inn mens du snakker, og søket sendes når du er ferdig.
 */
export function useDictation(onChangeText: (t: string) => void, onSubmit?: () => void, onUnavailable?: () => void) {
  const [listening, setListening] = useState(false);
  const rec = useRef<SpeechRec | null>(null);
  useEffect(() => () => rec.current?.stop(), []);

  const subs = useRef<{ remove(): void }[]>([]);
  useEffect(() => () => subs.current.forEach((x) => x.remove()), []);

  /** iPhone, iPad og Android: systemets egen talegjenkjenning (norsk), teksten skrives inn mens du snakker. */
  const dictateNative = async () => {
    if (listening) return Native.stop();
    try {
      const perm = await Native.requestPermissionsAsync();
      if (!perm.granted) return toast('Gi Skjold Musikk tilgang til mikrofon og talegjenkjenning i Innstillinger for å søke med stemmen.');
      if (!Native.isRecognitionAvailable()) return toast('Talegjenkjenning er ikke tilgjengelig på denne enheten.');
      subs.current.forEach((x) => x.remove());
      const done = () => {
        setListening(false);
        subs.current.forEach((x) => x.remove());
        subs.current = [];
        // Mikrofonen endrer lydøkta: ta tilbake avspillingen og låseskjermen.
        void player.refreshLockScreen();
      };
      subs.current = [
        Native.addListener('result', (e) => {
          const text = e.results[0]?.transcript ?? '';
          if (text) onChangeText(text);
          if (e.isFinal) onSubmit?.();
        }),
        Native.addListener('end', done),
        Native.addListener('error', (e) => {
          if (e.error !== 'no-speech' && e.error !== 'aborted') toast(`Fikk ikke hørt deg: ${e.message || e.error}`);
          done();
        }),
      ];
      setListening(true);
      Native.start({ lang: 'nb-NO', interimResults: true, continuous: false, addsPunctuation: false });
    } catch (e) {
      setListening(false);
      toast(`Mikrofonen virker ikke: ${(e as Error).message}`);
    }
  };

  const dictate = () => {
    if (Platform.OS !== 'web') return void dictateNative();
    // Nettleseren: talegjenkjenning der den finnes, ellers bare fokus i feltet.
    if (!Speech) return onUnavailable?.();
    if (listening) return rec.current?.stop();
    const r = new Speech();
    r.lang = 'nb-NO';
    r.interimResults = true;
    r.onresult = (e) => onChangeText(Array.from(e.results).map((x) => x[0].transcript).join(''));
    r.onend = () => { setListening(false); onSubmit?.(); };
    rec.current = r;
    setListening(true);
    r.start();
  };
  return { listening, dictate };
}

export function SearchField({
  inputRef, value, onChangeText, placeholder, onSubmit, onFocus, onBlur, onCancel, autoFocus, autoCapitalize = 'sentences', height = 48, ring = false, onRecognize, onBack, material = false,
}: {
  /** Hovedsøket på mobil har tilbakepil og egen knapp for sanggjenkjenning. */
  onBack?: () => void;
  material?: boolean;
  value: string; onChangeText: (t: string) => void; placeholder: string; onSubmit?: () => void; onFocus?: () => void; onBlur?: () => void;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  /** Vis rund ✕ ved siden av feltet (avslutt søket). */ onCancel?: () => void; autoFocus?: boolean; autoCapitalize?: 'none' | 'sentences'; height?: number;
  /** Tynn stripe i Skjold-fargene rundt (som det store søkefeltet på Søk-siden). */ ring?: boolean;
  /** «Hvilken sang er dette?»: viser lydbølge-knappen ved mikrofonen. */ onRecognize?: () => void;
}) {
  const s = useStil();
  const colors = useFarger();
  const iphone = Platform.OS === 'ios' && !Platform.isPad;
  const egetInput = useRef<ComponentRef<typeof TextInput>>(null);
  const input = inputRef ?? egetInput;
  const { listening, dictate } = useDictation(onChangeText, onSubmit, () => input.current?.focus());

  const expressive = material && Platform.OS === 'android';
  const mobilFarge = colors.lys ? colors.surface2 : iphone ? '#222222' : '#191919';
  const felt = (
    <View style={[s.field, { height }, onBack && { paddingHorizontal: 0, gap: 0 }]}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Tilbake" style={[s.x, { width: 46, height }]}
          onPress={() => { if (listening) dictate(); onBack(); }}>
          <Icon name={iphone ? 'back' : 'tilbakePil'} size={23} color={colors.text} strokeWidth={2.2} />
        </Pressable>
      ) : <Icon name="search" size={ring ? 22 : expressive ? 21 : 19} color={ring ? colors.accent : expressive && !colors.lys ? '#FFB4A8' : colors.text} strokeWidth={ring || expressive ? 2.4 : 2.6} />}
      <TextInput
        ref={input}
        keyboardAppearance={colors.lys ? 'light' : 'dark'}
        value={value}
        onChangeText={onChangeText}
        autoFocus={autoFocus}
        onFocus={onFocus}
        onBlur={onBlur}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.lys ? colors.textFaint : onBack ? '#AAAAAA' : expressive ? '#BDB5B3' : `rgba(${colors.blekk},0.45)`}
        selectionColor={iphone && onBack ? colors.text : colors.accent}
        style={[s.input, onBack && { fontSize: 16, paddingVertical: 0 }, expressive && { fontSize: 15, paddingVertical: 0 }]}
        returnKeyType="search"
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        accessibilityLabel={placeholder}
      />
      {value && !(onBack && listening) ? (
        <Pressable onPress={() => { onChangeText(''); input.current?.focus(); }} style={onBack ? [s.x, { width: 46, height }] : undefined} hitSlop={onBack ? 0 : 10} accessibilityRole="button" accessibilityLabel="Tøm søket">
          <View style={s.clear}><Icon name="close" size={11} color={colors.lys ? colors.bgDeep : '#1a1a1e'} strokeWidth={3.2} /></View>
        </Pressable>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          {onRecognize && !onBack ? (
            <Pressable onPress={onRecognize} hitSlop={8} accessibilityRole="button" accessibilityLabel="Hvilken sang er dette?">
              <Icon name="waves" size={20} color={colors.text} strokeWidth={2.2} />
            </Pressable>
          ) : null}
          <Pressable onPress={dictate} style={onBack ? [s.x, { width: 46, height }] : undefined} hitSlop={onBack ? 0 : 8} accessibilityRole="button" accessibilityLabel={listening ? 'Stopp' : 'Søk med stemmen'}>
            <Icon name="mic" size={20} color={listening ? colors.accent : colors.text} strokeWidth={2.2} />
          </Pressable>
        </View>
      )}
    </View>
  );
  return (
    <View style={[s.row, onBack && { gap: iphone ? 8 : 4 }]}>
      {ring ? (
        <LinearGradient colors={['#FFC247', '#FF6B5A', '#E8457C', '#9B5CF6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, borderRadius: height / 2 + 2, padding: 1.5 }}>
          <Glass interactive radius={height / 2} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(40,40,40,0.55)'} style={{ height, backgroundColor: colors.bg }}>
            {felt}
          </Glass>
        </LinearGradient>
      ) : onBack ? (
        <View style={{ flex: 1, height, borderRadius: height / 2, backgroundColor: mobilFarge }}>{felt}</View>
      ) : expressive ? (
        <View style={{ flex: 1, height, borderRadius: height / 2, backgroundColor: colors.lys ? colors.surface2 : '#292525' }}>{felt}</View>
      ) : (
        <Glass interactive radius={height / 2} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(40,40,40,0.55)'} style={{ flex: 1, height }}>
          {felt}
        </Glass>
      )}
      {onBack && onRecognize ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Hvilken sang er dette?"
          onPress={() => { if (listening) dictate(); input.current?.blur(); onRecognize(); }}
          style={({ pressed }) => [s.x, { width: height, height, flexDirection: 'row', gap: 3,
            backgroundColor: pressed ? (colors.lys ? colors.surface3 : '#393939') : mobilFarge, borderRadius: pressed && !iphone ? 12 : height / 2 }]}>
          {[5, 13, 19, 8].map(h => (
            <View key={h} style={{ height: h, width: 2, borderRadius: 1, backgroundColor: colors.text }} />
          ))}
        </Pressable>
      ) : null}
      {onCancel ? (
        <Glass interactive radius={height / 2} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(40,40,40,0.55)'} style={{ width: height, height }}>
          <Pressable onPress={onCancel} style={[s.x, { height, width: height }]} accessibilityRole="button" accessibilityLabel="Avslutt søket">
            <Icon name="close" size={iphone ? 24 : 20} color={colors.text} strokeWidth={iphone ? 3.4 : 2.8} />
          </Pressable>
        </Glass>
      ) : null}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.semibold, fontSize: 17, outlineStyle: 'none' } as never,
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: `rgba(${colors.blekk},0.55)`, alignItems: 'center', justifyContent: 'center' },
  x: { alignItems: 'center', justifyContent: 'center' },
}));
