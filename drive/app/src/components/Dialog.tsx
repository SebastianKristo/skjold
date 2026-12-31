import { MenuBadge } from './MenuBadge';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Haptics } from '../haptikk';
import { KURVE_INN, KURVE_UT, NATIVE, reduserBevegelse, SKALA_FRA, VARIGHET } from '../bevegelse';
import { Pressable } from './Trykk';
import { material, colors, currentScheme, fonts, radius, themed } from '../theme';
import { useToast } from '../store';
import { Icon, type IconName } from './Icon';
import { Button, T } from './ui';

// Egne dialoger (bekreft, skriv inn, velg) som ser like ut på iPhone, Android og web.

type Choice = { value: string; label: string; icon?: IconName; subtitle?: string; color?: string };
type Req =
  | { kind: 'confirm'; title: string; text?: string; ok: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'prompt'; title: string; text?: string; ok: string; placeholder?: string; initial?: string; resolve: (v: string | null) => void }
  | { kind: 'choose'; title: string; text?: string; choices: Choice[]; resolve: (v: string | null) => void };

let current: Req | null = null;
const ls = new Set<() => void>();
const queue: Req[] = [];
const set = (r: Req | null) => {
  if (r && current) { queue.push(r); return; }
  current = r ?? queue.shift() ?? null;
  ls.forEach(l => l());
};

export function confirm(title: string, text?: string, opts: { ok?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => set({ kind: 'confirm', title, text, ok: opts.ok ?? 'OK', danger: opts.danger, resolve }));
}

export function prompt(title: string, opts: { text?: string; ok?: string; placeholder?: string; initial?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'prompt', title, text: opts.text, ok: opts.ok ?? 'Lagre', placeholder: opts.placeholder, initial: opts.initial, resolve }));
}

export function choose(title: string, choices: Choice[], text?: string): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'choose', title, text, choices, resolve }));
}

export function DialogHost() {
  const st = ST_();
  const req = useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => current);
  const [value, setValue] = useState('');
  const inn = useRef(new Animated.Value(0)).current;
  useEffect(() => { if (req?.kind === 'prompt') setValue(req.initial ?? ''); }, [req]);
  // Boksen vokser fra 0,96 og toner inn (220 ms) mens bakgrunnen toner (Modal «fade»).
  useEffect(() => {
    if (!req) return;
    // Advarsel når noe kan slettes.
    if (req.kind === 'confirm' && req.danger) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    inn.setValue(0);
    Animated.timing(inn, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, [req, inn]);
  if (!req) return null;
  const boks = { opacity: inn, transform: [{ scale: reduserBevegelse() ? 1 : inn.interpolate({ inputRange: [0, 1], outputRange: [SKALA_FRA, 1] }) }] };
  const close = (v: unknown) => {
    if (current !== req) return;
    set(null);
    (req.resolve as (x: unknown) => void)(v);
  };
  const cancelValue = req.kind === 'confirm' ? false : null;
  return (
    <Modal transparent visible animationType={reduserBevegelse() ? 'none' : 'fade'} onRequestClose={() => close(cancelValue)} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(cancelValue)} accessibilityLabel="Lukk" />
        <Animated.View style={[st.box, boks]} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <MenuBadge size={42} icon={req.kind === 'prompt' ? 'edit' : req.kind === 'choose' ? 'list' : 'info'} danger={req.kind === 'confirm' && req.danger} />
            <T weight="semibold" size={19} style={{ flex: 1, letterSpacing: -0.5 }}>{req.title}</T>
          </View>
          {req.text ? <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20 }}>{req.text}</T> : null}
          {req.kind === 'prompt' ? (
            <TextInput
              value={value}
              onChangeText={setValue}
              autoFocus
              placeholder={req.placeholder}
              placeholderTextColor={colors.faint}
              keyboardAppearance={currentScheme()}
              onSubmitEditing={() => value.trim() && close(value.trim())}
              returnKeyType="done" selectTextOnFocus style={st.input}
              accessibilityLabel={req.title}
            />
          ) : null}
          {req.kind === 'choose' ? (
            <View style={{ marginTop: 14, borderRadius: radius.lg, backgroundColor: colors.card2 }}>
              {req.choices.map((c) => (
                <Pressable key={c.value} onPress={() => close(c.value)} style={(p) => [st.choice, ((p as { hovered?: boolean }).hovered || p.pressed) && { backgroundColor: colors.card3 }]} accessibilityRole="button">
                  {c.icon ? <MenuBadge icon={c.icon} color={c.color} size={32} /> : null}
                  <View style={{ flex: 1 }}>
                    <T size={15}>{c.label}</T>
                    {c.subtitle ? <T size={12} color={colors.dim}>{c.subtitle}</T> : null}
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}
          </ScrollView>
          <View style={st.buttons}>
            <Button title="Avbryt" variant="secondary" small onPress={() => close(cancelValue)} />
            {req.kind === 'confirm' ? <Button title={req.ok} variant={req.danger ? 'danger' : 'primary'} small onPress={() => close(true)} /> : null}
            {req.kind === 'prompt' ? <Button title={req.ok} small disabled={!value.trim()} onPress={() => close(value.trim())} /> : null}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Beskjeden nederst: glir 8 pt opp og toner inn (220 ms), og toner ut (160 ms) i stedet for å blinke bort. */
export function ToastHost() {
  const st = ST_();
  const t = useToast();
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
  if (!vist) return null;
  const y = reduserBevegelse() ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return (
    <View pointerEvents="none" style={st.toastWrap}>
      <Animated.View style={[st.toast, { opacity: v, transform: [{ translateY: y }] }]} accessibilityLiveRegion="polite"><T size={14} weight="medium">{vist.text}</T></Animated.View>
    </View>
  );
}

const ST_ = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 440, maxHeight: '94%', backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 20 },
  input: { marginTop: 14, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accentDeep, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  buttons: { flexWrap: 'wrap', flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  choice: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 10, borderRadius: radius.md },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 110, alignItems: 'center' },
  toast: { backgroundColor: colors.card3, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 11, borderWidth: 1, borderColor: colors.lineStrong, maxWidth: '90%' },
}));
