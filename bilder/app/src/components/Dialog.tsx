import { useEffect, useState, useSyncExternalStore } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { colors, fonts, radius } from '../theme';
import { useToast } from '../store';
import { Icon, type IconName } from './Icon';
import { Button, T } from './ui';

// Egne dialoger (bekreft, skriv inn, velg) som ser like ut på iPhone, Android og web.

type Choice = { value: string; label: string; icon?: IconName; subtitle?: string };
type Req =
  | { kind: 'confirm'; title: string; text?: string; ok: string; cancel?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'prompt'; title: string; text?: string; ok: string; placeholder?: string; initial?: string; secure?: boolean; numeric?: boolean; resolve: (v: string | null) => void }
  | { kind: 'choose'; title: string; text?: string; choices: Choice[]; resolve: (v: string | null) => void };

let current: Req | null = null;
const ls = new Set<() => void>();
const set = (r: Req | null) => { current = r; ls.forEach((l) => l()); };

/** Er en dialog åpen? (Tastene i visningen skal ikke gjøre noe bak den.) */
export function dialogApen() { return current !== null; }

export function confirm(title: string, text?: string, opts: { ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => set({ kind: 'confirm', title, text, ok: opts.ok ?? 'OK', cancel: opts.cancel, danger: opts.danger, resolve }));
}

/** `secure`: skjult tekst (passord, PIN). `numeric`: talltastatur. */
export function prompt(title: string, opts: { text?: string; ok?: string; placeholder?: string; initial?: string; secure?: boolean; numeric?: boolean } = {}): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'prompt', title, text: opts.text, ok: opts.ok ?? 'Lagre', placeholder: opts.placeholder, initial: opts.initial, secure: opts.secure, numeric: opts.numeric, resolve }));
}

export function choose(title: string, choices: Choice[], text?: string): Promise<string | null> {
  return new Promise((resolve) => set({ kind: 'choose', title, text, choices, resolve }));
}

export function DialogHost() {
  const req = useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => current);
  const [value, setValue] = useState('');
  useEffect(() => { if (req?.kind === 'prompt') setValue(req.initial ?? ''); }, [req]);
  if (!req) return null;
  const close = (v: unknown) => {
    set(null);
    (req.resolve as (x: unknown) => void)(v);
  };
  const cancelValue = req.kind === 'confirm' ? false : null;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => close(cancelValue)} supportedOrientations={['portrait', 'landscape']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(cancelValue)} accessibilityLabel="Lukk" />
        <View style={st.box} accessibilityViewIsModal>
          <T weight="semibold" size={18}>{req.title}</T>
          {req.text ? <T size={14} color={colors.dim} style={{ marginTop: 6, lineHeight: 20 }}>{req.text}</T> : null}
          {req.kind === 'prompt' ? (
            <TextInput
              value={value}
              onChangeText={setValue}
              autoFocus
              placeholder={req.placeholder}
              placeholderTextColor={colors.faint}
              keyboardAppearance="dark"
              secureTextEntry={req.secure}
              keyboardType={req.numeric ? 'number-pad' : 'default'}
              autoCapitalize={req.secure ? 'none' : undefined}
              autoCorrect={req.secure ? false : undefined}
              onSubmitEditing={() => value.trim() && close(value.trim())}
              style={st.input}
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
          <View style={st.buttons}>
            <Button title={req.kind === 'confirm' && req.cancel ? req.cancel : 'Avbryt'} variant="ghost" small onPress={() => close(cancelValue)} />
            {req.kind === 'confirm' ? <Button title={req.ok} variant={req.danger ? 'danger' : 'primary'} small onPress={() => close(true)} /> : null}
            {req.kind === 'prompt' ? <Button title={req.ok} small disabled={!value.trim()} onPress={() => close(value.trim())} /> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function ToastHost() {
  const t = useToast();
  if (!t) return null;
  return (
    <View pointerEvents="none" style={st.toastWrap}>
      <View style={st.toast}><T size={14} weight="medium">{t.text}</T></View>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: 20 },
  input: { marginTop: 14, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accentDeep, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 10, borderRadius: radius.md },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 110, alignItems: 'center' },
  toast: { backgroundColor: colors.card3, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 11, borderWidth: 1, borderColor: colors.lineStrong, maxWidth: '90%' },
});
