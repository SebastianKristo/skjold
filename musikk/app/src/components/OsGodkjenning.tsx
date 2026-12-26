// Prøve (OS-020): et spørsmål fra Skjold OS besvares i appen med tre tall, en godkjenn-knapp eller et ord.
// - Av til brukeren slår det på under Innstillinger → Feilsøking. Prøven logger ingen inn.
// - Spør bare når appen er framme. Ingen varsler, og ingenting i bakgrunnen.
// - Ett svar per spørsmål. «Nei, avvis» er alltid med. Å lukke arket svarer ikke; da går spørsmålet ut av seg selv.
// Nettverket ligger i innloggingslaget (osSporsmal, osSvar), reglene i src/osGodkjenn.ts.
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { success, tap, warn, warning } from '../haptics';
import { InnloggingFeil, innlogging } from '../innlogging';
import { DUR, FJAER, NATIVE, inn, useReduceMotion } from '../motion';
import { sekunderIgjen, tidTekst, ventetid, type OsSporsmal, type OsUtfall } from '../osGodkjenn';
import { useOsGodkjenning } from '../osGodkjennValg';
import { colors, fonts, radius } from '../theme';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { Button, T } from './ui';

const RESULTAT: Record<OsUtfall, { ikon: IconName; farge: string; tittel: string; tekst: string }> = {
  approved: { ikon: 'check', farge: colors.ok, tittel: 'Godkjent', tekst: 'Svaret er sendt til Skjold.' },
  denied: { ikon: 'close', farge: colors.danger, tittel: 'Avslått', tekst: 'Forespørselen er avslått.' },
  wrong: { ikon: 'close', farge: colors.danger, tittel: 'Feil svar', tekst: 'Svaret stemte ikke. Start på nytt på nettsiden.' },
  expired: { ikon: 'history', farge: colors.gold, tittel: 'Tiden er ute', tekst: 'Forespørselen gjelder ikke lenger.' },
};

/** Ligger i roten når noen er logget inn. Tegner ingenting før et spørsmål venter. */
export function OsGodkjenning() {
  const paa = useOsGodkjenning();
  return paa && innlogging.kanSvareOs() ? <Vakt /> : null;
}

function Vakt() {
  const [q, setQ] = useState<OsSporsmal | null>(null);
  const sett = useRef(new Set<string>());
  const aapent = q !== null;

  useEffect(() => {
    if (aapent) return;
    let slutt = false, feil = 0, runde = 0;
    let ur: ReturnType<typeof setTimeout> | undefined;
    const spor = async (min: number) => {
      const framme = () => !slutt && min === runde && AppState.currentState === 'active';
      if (!framme()) return;
      try {
        const ny = await innlogging.osSporsmal();
        feil = 0;
        if (!framme()) return;
        if (ny && !sett.current.has(ny.id)) {
          sett.current.add(ny.id);
          warning();
          setQ(ny);
          return;
        }
      } catch (e) {
        // Tilgangen gjelder ikke, eller Skjold OS har ikke prøven: vent til appen åpnes igjen.
        if (e instanceof InnloggingFeil && e.kode === 'ingen-tilgang') return;
        feil++;
      }
      if (framme()) ur = setTimeout(() => void spor(min), ventetid(feil));
    };
    const start = () => { clearTimeout(ur); feil = 0; void spor(++runde); };
    start();
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') start(); else { runde++; clearTimeout(ur); } });
    return () => { slutt = true; clearTimeout(ur); app.remove(); };
  }, [aapent]);

  return q ? <OsSporsmalArk key={q.id} q={q} svar={(ja, verdi) => innlogging.osSvar(q.id, ja, verdi)} lukk={() => setQ(null)} /> : null;
}

/** Selve arket. Eget, så det kan vises uten nettverk. */
export function OsSporsmalArk({ q, svar, lukk }: { q: OsSporsmal; svar: (ja: boolean, verdi?: string) => Promise<OsUtfall>; lukk: () => void }) {
  const kant = useSafeAreaInsets();
  const rolig = useReduceMotion();
  const vis = useRef(new Animated.Value(0)).current;
  const sendt = useRef(false);
  const [sek, setSek] = useState(() => sekunderIgjen(q));
  const [opptatt, setOpptatt] = useState(false);
  const [utfall, setUtfall] = useState<OsUtfall | null>(null);
  const [feil, setFeil] = useState('');
  const [ord, setOrd] = useState('');

  useEffect(() => {
    if (rolig) inn(vis, 1, DUR.kort).start();
    else Animated.spring(vis, { ...FJAER.ark, toValue: 1, useNativeDriver: NATIVE }).start();
  }, [vis, rolig]);

  useEffect(() => {
    if (utfall) return;
    const id = setInterval(() => {
      const igjen = sekunderIgjen(q);
      setSek(igjen);
      if (!igjen && !sendt.current) setUtfall('expired');
    }, 1000);
    return () => clearInterval(id);
  }, [q, utfall]);

  const send = async (ja: boolean, verdi = '') => {
    if (sendt.current || utfall) return;
    sendt.current = true;
    setOpptatt(true);
    setFeil('');
    try {
      const u = await svar(ja, verdi);
      if (u === 'approved') success(); else warn();
      setUtfall(u);
    } catch (e) {
      if (e instanceof InnloggingFeil && e.kode === 'ingen-tilgang') setFeil('Skjold godtar ikke denne enheten. Logg inn på nytt.');
      else setFeil('Fikk ikke bekreftet svaret. Sjekk nettet og prøv igjen.');
      sendt.current = false;
    } finally { setOpptatt(false); }
  };
  const vekk = () => { if (!sendt.current || utfall) { tap(); lukk(); } };

  const r = utfall ? RESULTAT[utfall] : null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={vekk} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)', opacity: vis }]} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.plass}>
        <Animated.View accessibilityViewIsModal
          style={[s.ark, { paddingBottom: Math.max(20, kant.bottom + 8), opacity: rolig ? vis : 1, transform: rolig ? [] : [{ translateY: vis.interpolate({ inputRange: [0, 1], outputRange: [480, 0] }) }] }]}>
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 18 }}>
            <View style={s.topp}>
              <View style={s.merke}><T size={12} weight="semibold" color={colors.gold}>Prøve</T></View>
              <View style={{ flex: 1 }} />
              {!utfall ? <T size={14} weight="semibold" color={sek <= 15 ? colors.danger : colors.textDim} accessibilityLabel={`${sek} sekunder igjen`} style={{ fontVariant: ['tabular-nums'] }}>{tidTekst(sek)}</T> : null}
              <Pressable onPress={vekk} disabled={opptatt} accessibilityRole="button" accessibilityLabel="Lukk uten å svare" hitSlop={6} style={s.lukk}>
                <Icon name="close" size={18} color={colors.text} />
              </Pressable>
            </View>
            {r ? (
              <View style={{ alignItems: 'center', gap: 12, paddingVertical: 12 }} accessibilityLiveRegion="polite">
                <View style={[s.stempel, { borderColor: r.farge }]}><Icon name={r.ikon} size={32} color={r.farge} /></View>
                <T size={24} weight="bold" accessibilityRole="header">{r.tittel}</T>
                <T size={15} color={colors.textDim} style={{ textAlign: 'center' }}>{r.tekst}</T>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                <T size={26} weight="bold" accessibilityRole="header">
                  {q.slag === 'number' ? 'Hvilket tall ser du?' : q.slag === 'word' ? 'Skriv ordet du ser' : 'Er det deg?'}
                </T>
                <T size={15} color={colors.textDim} style={{ lineHeight: 22 }}>
                  {q.slag === 'approve' ? 'Godkjenn bare hvis du selv startet dette i Skjold.' : `${q.slag === 'number' ? 'Tallet' : 'Ordet'} står på nettsiden der du startet. Svar bare hvis det var deg.`}
                </T>
                <View style={s.sted}>
                  <Icon name="lock" size={18} color={colors.gold} />
                  <View style={{ flex: 1 }}>
                    <T size={12} color={colors.textDim}>Forespørselen kommer fra</T>
                    <T size={15} weight="semibold">{q.sted || 'Ukjent sted'}</T>
                  </View>
                </View>
              </View>
            )}
            {r ? <Button title="Ferdig" onPress={vekk} /> : (
              <>
                {q.slag === 'number' ? (
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    {q.valg.map((n) => (
                      <Pressable key={n} disabled={opptatt} onPress={() => void send(true, n)} accessibilityRole="button" accessibilityLabel={`Velg ${n}`}
                        style={({ pressed }) => [s.tall, pressed && { backgroundColor: colors.surface3 }, opptatt && { opacity: 0.5 }]}>
                        <T size={30} weight="bold">{n}</T>
                      </Pressable>
                    ))}
                  </View>
                ) : q.slag === 'word' ? (
                  <View style={{ gap: 12 }}>
                    <TextInput value={ord} onChangeText={setOrd} editable={!opptatt} maxLength={40} autoFocus autoCapitalize="none" autoCorrect={false} spellCheck={false}
                      accessibilityLabel="Ordet på nettsiden" placeholder="Ordet på nettsiden" placeholderTextColor={colors.textFaint} returnKeyType="done"
                      onSubmitEditing={() => { if (ord.trim()) void send(true, ord.trim()); }} style={s.felt} />
                    <Button title="Send ordet" disabled={opptatt || !ord.trim()} onPress={() => void send(true, ord.trim())} />
                  </View>
                ) : <Button title="Ja, godkjenn" disabled={opptatt} onPress={() => void send(true)} />}
                <Pressable disabled={opptatt} onPress={() => void send(false)} accessibilityRole="button" style={({ pressed }) => [s.nei, (pressed || opptatt) && { opacity: 0.6 }]}>
                  <T size={16} weight="semibold" color={colors.onDangerSurface}>Nei, avvis</T>
                </Pressable>
                <T size={13} color={feil ? colors.danger : colors.textFaint} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
                  {feil || (opptatt ? 'Sender svaret …' : 'Dette er en prøve. Ingen blir logget inn.')}
                </T>
              </>
            )}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  plass: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  ark: { width: '100%', maxWidth: 520, maxHeight: '92%', backgroundColor: colors.surface, borderTopLeftRadius: 32, borderTopRightRadius: 32, padding: 20 },
  topp: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  merke: { borderRadius: radius.pill, borderWidth: 1, borderColor: colors.gold, paddingHorizontal: 10, paddingVertical: 4 },
  lukk: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  sted: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface2, borderRadius: radius.lg, padding: 14, marginTop: 8 },
  tall: { flex: 1, minHeight: 84, borderRadius: radius.xl, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  felt: { minHeight: 56, borderRadius: radius.lg, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16, color: colors.text, fontFamily: fonts.semibold, fontSize: 18 },
  nei: { minHeight: 52, borderRadius: radius.pill, backgroundColor: colors.dangerSurface, alignItems: 'center', justifyContent: 'center' },
  stempel: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
