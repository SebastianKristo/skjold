import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Animated, BackHandler, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from './Trykk';
import { KURVE_INN, KURVE_UT, NATIVE, reduserBevegelse, SKALA_FRA, VARIGHET } from '../bevegelse';
import { Haptics } from '../haptikk';
import { colors, fonts, radius } from '../theme';
import { useToast } from '../store';
import { Icon, type IconName } from './Icon';
import { Button, T } from './ui';
import { KodeSkjema, type KodeOppsett, type KodeSvar } from './LaastMappeArk';

// Egne dialoger (bekreft, skriv inn, velg) som ser like ut på iPhone, Android og web.
//
// Vertene (DialogHost, ToastHost) ligger i rotoppsettet. Bildevisningen er en egen modal skjerm på iOS
// (transparentModal i react-native-screens). Da kan ikke rotens <Modal> vises: iOS nekter å legge en ny
// visning over en som alt viser en modal, og løftet venter for alltid (Avbryt og Ferdig i redigeringen
// gjorde ingenting). En skjerm som er modal, legger derfor inn sine egne `lokal`-verter. Mens en lokal vert
// finnes, viser roten ingenting, og dialogen tegnes som et lag i skjermen, uten <Modal>.

type Choice = { value: string; label: string; icon?: IconName; subtitle?: string };
type Req =
  | { kind: 'confirm'; materialIcon?: 'delete'; title: string; text?: string; ok: string; cancel?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'prompt'; materialIcon?: 'add_photo_alternate'; title: string; text?: string; ok: string; placeholder?: string; initial?: string; secure?: boolean; numeric?: boolean; resolve: (v: string | null) => void }
  | { kind: 'choose'; title: string; text?: string; choices: Choice[]; resolve: (v: string | null) => void }
  | { kind: 'kode'; oppsett: KodeOppsett; resolve: (v: KodeSvar | null) => void };

let current: Req | null = null;
const ls = new Set<() => void>();
const set = (r: Req | null) => { current = r; ls.forEach((l) => l()); };

// De lokale vertene som er montert, per slag. Den siste som er montert, viser innholdet.
type Slag = 'dialog' | 'toast';
let lokale: Record<Slag, number[]> = { dialog: [], toast: [] };
let nesteLokal = 1;
const lokalLs = new Set<() => void>();
const lokalAbonner = (l: () => void) => { lokalLs.add(l); return () => { lokalLs.delete(l); }; };
const lokalNa = () => lokale;
const lokalVarsle = () => lokalLs.forEach((l) => l());

/** Registrer en lokal vert. Gir sann når denne verten (og ikke roten eller en annen) skal vise innholdet. */
function useVert(slag: Slag, lokal: boolean): boolean {
  const id = useRef(0);
  if (lokal && !id.current) id.current = nesteLokal++;
  useEffect(() => {
    if (!lokal) return;
    const min = id.current;
    lokale = { ...lokale, [slag]: [...lokale[slag], min] };
    lokalVarsle();
    return () => { lokale = { ...lokale, [slag]: lokale[slag].filter((x) => x !== min) }; lokalVarsle(); };
  }, [slag, lokal]);
  const liste = useSyncExternalStore(lokalAbonner, lokalNa, lokalNa)[slag];
  return lokal ? liste[liste.length - 1] === id.current : liste.length === 0;
}

/** Lag i skjermen (i stedet for <Modal>): tones inn, og tilbakeknappen på Android lukker. */
function Lag({ children, onLukk }: { children: ReactNode; onLukk: () => void }) {
  const inn = useRef(new Animated.Value(0)).current;
  const lukk = useRef(onLukk);
  lukk.current = onLukk;
  useEffect(() => {
    Animated.timing(inn, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { lukk.current(); return true; });
    return () => sub.remove();
  }, [inn]);
  return <Animated.View style={[StyleSheet.absoluteFill, st.lag, { opacity: inn }]}>{children}</Animated.View>;
}

/** Er en dialog åpen? (Tastene i visningen skal ikke gjøre noe bak den.) */
export function dialogApen() { return current !== null; }

export function confirm(title: string, text?: string, opts: { materialIcon?: 'delete'; ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => set({ kind: 'confirm', materialIcon: opts.materialIcon, title, text, ok: opts.ok ?? 'OK', cancel: opts.cancel, danger: opts.danger, resolve }));
}

/** `secure`: skjult tekst (passord, PIN). `numeric`: talltastatur. */
export function prompt(title: string, opts: { materialIcon?: 'add_photo_alternate'; text?: string; ok?: string; placeholder?: string; initial?: string; secure?: boolean; numeric?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'prompt', materialIcon: opts.materialIcon, title, text: opts.text, ok: opts.ok ?? 'Lagre', placeholder: opts.placeholder, initial: opts.initial, secure: opts.secure, numeric: opts.numeric, resolve }));
}

export function choose(title: string, choices: Choice[], text?: string): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'choose', title, text, choices, resolve }));
}

/** Arket for låste mapper (lås opp, ny mappe, endre koden). Se LaastMappeArk.tsx. Gir svaret, eller null ved Avbryt. */
export function kodeArk(oppsett: KodeOppsett): Promise<KodeSvar | null> {
  return new Promise((resolve) => set({ kind: 'kode', oppsett, resolve }));
}

const abonner = (l: () => void) => { ls.add(l); return () => { ls.delete(l); }; };
const naa = () => current;

/** `lokal`: vert inne i en modal skjerm (se øverst). Tegnes som et lag over skjermen, ikke som <Modal>. */
export function DialogHost({ lokal = false }: { lokal?: boolean } = {}) {
  const req = useSyncExternalStore(abonner, naa, naa);
  const min = useVert('dialog', lokal);
  const [value, setValue] = useState('');
  const inn = useRef(new Animated.Value(0)).current;
  useEffect(() => { if (req?.kind === 'prompt') setValue(req.initial ?? ''); }, [req]);
  // Boksen vokser fra 0,96 og toner inn (220 ms) mens bakgrunnen toner. Advarsel når noe kan slettes.
  useEffect(() => {
    if (!req || !min) return;
    if (req.kind === 'confirm' && req.danger) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    inn.setValue(0);
    Animated.timing(inn, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, [req, min, inn]);
  if (!req || !min) return null;
  const boks = { opacity: inn, transform: [{ scale: reduserBevegelse() ? 1 : inn.interpolate({ inputRange: [0, 1], outputRange: [SKALA_FRA, 1] }) }] };
  const close = (v: unknown) => {
    set(null);
    (req.resolve as (x: unknown) => void)(v);
  };
  const material = Platform.OS === 'android' && (req.kind === 'prompt' || req.kind === 'confirm') ? req.materialIcon : undefined;
  const tom = req.kind === 'prompt' && !value.trim();
  const cancelValue = req.kind === 'confirm' ? false : null;
  const innhold = (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close(cancelValue)} accessibilityLabel="Lukk" />
      <Animated.View style={[st.box, material && st.material, boks]} accessibilityViewIsModal>
        {req.kind === 'kode' ? (
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: '100%' }}>
            <KodeSkjema oppsett={req.oppsett} onFerdig={(v) => close(v)} onAvbryt={() => close(null)} />
          </ScrollView>
        ) : (<>
        {material && <View style={{ marginBottom: 14 }}><SymbolView name={{ android: material }} size={30} tintColor="#ffb4a3" /></View>}
        <T weight="semibold" size={material ? 20 : 18}>{req.title}</T>
        {req.text ? (
          <ScrollView style={{ flexShrink: 1, marginTop: 6 }} keyboardShouldPersistTaps="handled">
            <T selectable size={14} color={material ? "#ded7d8" : colors.dim} style={{ lineHeight: 20 }}>{req.text}</T>
          </ScrollView>
        ) : null}
        {req.kind === 'prompt' ? (
          <TextInput
            value={value}
            onChangeText={setValue}
            autoFocus
            placeholder={req.placeholder}
            placeholderTextColor={material ? '#cbc3c4' : colors.faint}
            keyboardAppearance="dark"
            secureTextEntry={req.secure}
            keyboardType={req.numeric ? 'number-pad' : 'default'}
            autoCapitalize={req.secure ? 'none' : undefined}
            autoCorrect={req.secure ? false : undefined}
            onSubmitEditing={() => value.trim() && close(value.trim())}
            style={[st.input, material && { borderRadius: 14, borderColor: '#ffb4a3', borderWidth: 2 }]}
            accessibilityLabel={req.title}
          />
        ) : null}
        {req.kind === 'choose' ? (
          <ScrollView style={{ maxHeight: 380, marginTop: 12 }}>
            {req.choices.map((c) => (
              <Pressable key={c.value} onPress={() => close(c.value)} style={(p) => [st.choice, ((p as { hovered?: boolean }).hovered || p.pressed) && { backgroundColor: colors.card3 }]} accessibilityRole="button">
                {c.icon ? <Icon name={c.icon} size={18} color={colors.accent} /> : null}
                <View style={{ flex: 1 }}>
                  <T size={15}>{c.label}</T>
                  {c.subtitle ? <T size={12} color={colors.dim}>{c.subtitle}</T> : null}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {material && req.kind !== 'choose' ? (
          <View style={[st.buttons, { flexWrap: 'wrap', gap: 8 }]}>
            <Pressable accessibilityRole="button" style={st.valg} onPress={() => close(cancelValue)}>
              <T weight="semibold" size={14} color="#fff">Avbryt</T>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={tom} accessibilityState={{ disabled: tom }}
              style={[st.valg, { backgroundColor: tom ? '#484447' : material === 'delete' ? '#ffb4ab' : '#ffb4a3' }]}
              onPress={() => close(req.kind === 'confirm' ? true : value.trim())}>
              <T weight="semibold" size={14} color={tom ? '#afa9aa' : '#561e10'}>{req.ok}</T>
            </Pressable>
          </View>
        ) : <View style={st.buttons}>
          <Button title={req.kind === 'confirm' && req.cancel ? req.cancel : 'Avbryt'} variant="ghost" small onPress={() => close(cancelValue)} />
          {req.kind === 'confirm' ? <Button title={req.ok} variant={req.danger ? 'danger' : 'primary'} small onPress={() => close(true)} /> : null}
          {req.kind === 'prompt' ? <Button title={req.ok} small disabled={!value.trim()} onPress={() => close(value.trim())} /> : null}
        </View>}
        </>)}
      </Animated.View>
    </KeyboardAvoidingView>
  );
  if (lokal) return <Lag onLukk={() => close(cancelValue)}>{innhold}</Lag>;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => close(cancelValue)} supportedOrientations={['portrait', 'landscape']}>
      {innhold}
    </Modal>
  );
}

/** `lokal`: vert inne i en modal skjerm, så meldingen synes over den (se øverst). */
// Meldingen glir 8 pt opp og toner inn (220 ms), og toner ut (160 ms) i stedet for å blinke bort.
export function ToastHost({ lokal = false }: { lokal?: boolean } = {}) {
  const t = useToast();
  const min = useVert('toast', lokal);
  const v = useRef(new Animated.Value(0)).current;
  const [vist, setVist] = useState(t);
  if (t && t !== vist) setVist(t);
  useEffect(() => {
    if (t) {
      Animated.timing(v, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
      return;
    }
    Animated.timing(v, { toValue: 0, duration: VARIGHET.middelsUt, easing: KURVE_UT, useNativeDriver: NATIVE }).start(({ finished }) => { if (finished) setVist(null); });
  }, [t, v]);
  if (!vist || !min) return null;
  const y = reduserBevegelse() ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return (
    <View pointerEvents="none" style={[st.toastWrap, lokal && st.lag]}>
      <Animated.View style={[st.toast, { opacity: v, transform: [{ translateY: y }] }]} accessibilityLiveRegion="polite"><T size={14} weight="medium">{vist.text}</T></Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  lag: { zIndex: 1000, elevation: 1000 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { maxHeight: '90%', width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 20 },
  input: { marginTop: 14, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accentDeep, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  material: { borderRadius: 30, backgroundColor: '#322f32', borderWidth: 0 },
  valg: { maxWidth: '100%', paddingHorizontal: 16, paddingVertical: 10, minHeight: 48, justifyContent: 'center', backgroundColor: '#484447', borderRadius: 28 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 10, borderRadius: radius.md },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 110, alignItems: 'center' },
  toast: { backgroundColor: colors.card3, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 11, borderWidth: 1, borderColor: colors.lineStrong, maxWidth: '90%' },
});
