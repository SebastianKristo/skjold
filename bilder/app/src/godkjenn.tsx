import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from './components/Trykk';
import { GlassView } from 'expo-glass-effect';
import { Haptics } from './haptikk';
import { api } from './api';
import { hasLiquidGlass } from './components/Glass';
import { Icon } from './components/Icon';
import { Button, T } from './components/ui';
import { nesteSporring, nyeForesporsler, type GodkjennStatus, type Ventende } from './godkjennLogikk';
import { toast } from './store';
import { colors } from './theme';

/** En liten tilstand som skjermene kan lytte på. */
function createStore<V>(initial: V) {
  let value = initial;
  const ls = new Set<() => void>();
  return {
    get: () => value,
    set: (v: V | ((old: V) => V)) => { value = typeof v === 'function' ? (v as (old: V) => V)(value) : v; ls.forEach((l) => l()); },
    subscribe: (l: () => void) => { ls.add(l); return () => { ls.delete(l); }; },
  };
}
const useStore = <V,>(s: ReturnType<typeof createStore<V>>): V => useSyncExternalStore(s.subscribe, s.get, s.get);

// «Er det deg?»: når Skjold-kontoen logges inn på en ny enhet, kan appen godkjenne det (som /konto i Skjold Cloud).
// Appen spør serveren (GET /api/skjold/godkjenn) mens den er åpen og i forgrunnen: hvert 4. sekund mens noe venter,
// ellers hvert 12. sekund. Serveren spør Skjold Cloud med tokenet fra «Logg inn med Skjold».
// Mens appen er i bakgrunnen spør den ikke (ingen varsler i bakgrunnen ennå).

const status = createStore<GodkjennStatus | null>(null);
const besvart = createStore<string[]>([]);
export const useGodkjenn = () => useStore(status);

const haptikk = (f: () => Promise<void>) => { if (Platform.OS === 'ios' || Platform.OS === 'android') f().catch(() => undefined); };

/** Spør én gang nå (f.eks. etter et svar, eller når Innstillinger åpnes). */
export async function hentGodkjenn(): Promise<GodkjennStatus | null> {
  if (!api.loggedIn) return null;
  try {
    const s = await api.godkjenn();
    if (nyeForesporsler(status.get(), s, besvart.get()).length) haptikk(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
    status.set(s);
    return s;
  } catch {
    return status.get();
  }
}

/** Start spørringen. Gjelder så lenge appen er innlogget; stopper i bakgrunnen og starter igjen i forgrunnen. */
export function useGodkjennPoll(on: boolean) {
  useEffect(() => {
    if (!on) { status.set(null); return; }
    let id: ReturnType<typeof setTimeout> | undefined;
    let aktiv = AppState.currentState === 'active' || AppState.currentState == null;
    let slutt = false;
    const tikk = async () => {
      if (slutt || !aktiv) return;
      const s = await hentGodkjenn();
      if (slutt || !aktiv) return;
      id = setTimeout(() => void tikk(), nesteSporring(s));
    };
    void tikk();
    const sub = AppState.addEventListener('change', (st) => {
      const før = aktiv;
      aktiv = st === 'active';
      if (id) clearTimeout(id);
      if (aktiv && !før) void tikk();
    });
    return () => { slutt = true; if (id) clearTimeout(id); sub.remove(); };
  }, [on]);
}

/** Svar på en forespørsel. Riktig tall godkjenner; feil tall og «Nei» avviser. */
export async function svarGodkjenn(f: Ventende, svar: number | 'avvis'): Promise<void> {
  besvart.set((l) => [...l.slice(-20), f.rid]);
  haptikk(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
  try {
    const r = await api.godkjennSvar(f.rid, svar);
    haptikk(() => Haptics.notificationAsync(r === 'godkjent' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error));
    toast(r === 'godkjent' ? 'Innloggingen er godkjent' : 'Innloggingen ble avvist');
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Noe gikk galt');
  }
  void hentGodkjenn();
}

const klokke = (t: number) => new Date(t * 1000).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });

/** Innholdet i «Er det deg?»: hvem, hvor, når, tre store tall og «Nei, det er ikke meg». */
export function ErDetDeg({ f, compact }: { f: Ventende; compact?: boolean }) {
  const [opptatt, setOpptatt] = useState(false);
  const trykk = async (s: number | 'avvis') => { setOpptatt(true); await svarGodkjenn(f, s); setOpptatt(false); };
  const d = compact ? 64 : 78;
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      {!compact ? (
        <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft }}>
          <Icon name="lock" size={26} color={colors.accent} />
        </View>
      ) : null}
      {!compact ? <T size={24} weight="bold" style={{ textAlign: 'center' }}>Er det deg?</T> : null}
      <T size={14.5} color={colors.text} style={{ textAlign: 'center' }}>Noen prøver å logge inn på Skjold-kontoen din.</T>
      <T size={12.5} mono color={colors.dim} style={{ textAlign: 'center' }}>{f.navn}{f.sted ? ` · ${f.sted}` : ''} · {klokke(f.t)}</T>
      <T size={14} color={colors.dim} style={{ textAlign: 'center', marginTop: 2 }}>Trykk tallet som vises på den andre skjermen.</T>
      <View style={{ flexDirection: 'row', gap: 14, marginVertical: 8 }}>
        {f.valg.map((x) => (
          <Pressable key={x} disabled={opptatt} onPress={() => void trykk(x)} accessibilityRole="button" accessibilityLabel={`Tallet ${x}`}
            style={(p) => [{ width: d, height: d, borderRadius: d / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.lineStrong },
              p.pressed && { transform: [{ scale: 0.94 }], borderColor: colors.accent }, opptatt && { opacity: 0.5 }]}>
            <T size={compact ? 24 : 28} mono weight="medium">{x}</T>
          </Pressable>
        ))}
      </View>
      <Button title="Nei, det er ikke meg" variant="danger" disabled={opptatt} onPress={() => void trykk('avvis')} />
      <T size={11.5} color={colors.faint} style={{ textAlign: 'center' }}>Trykker du feil tall, avvises innloggingen.</T>
    </View>
  );
}

/** Vinduet som dukker opp over alt når en ny enhet ber om å få logge inn. Liquid Glass på iOS 26. */
export function GodkjennHost() {
  const s = useGodkjenn();
  const ferdig = useStore(besvart);
  const f = s?.ventende.find((x) => !ferdig.includes(x.rid));
  if (!f) return null;
  const innhold = <ErDetDeg key={f.rid} f={f} />;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={() => besvart.set((l) => [...l, f.rid])} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
      <View style={st.slor} accessibilityViewIsModal>
        {hasLiquidGlass ? (
          <GlassView glassEffectStyle="regular" colorScheme="dark" style={st.kort}>{innhold}</GlassView>
        ) : (
          <View style={[st.kort, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }]}>{innhold}</View>
        )}
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  slor: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  kort: { width: '100%', maxWidth: 400, borderRadius: 30, paddingVertical: 30, paddingHorizontal: 22, overflow: 'hidden' },
});
