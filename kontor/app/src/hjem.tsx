import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Pressable } from './components/Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassView } from 'expo-glass-effect';
import { FilRad, Kort } from './komponenter';
import { når } from './hooks';
import { slagFor, type Slag } from './logikk/filtyper';
import { getJson, setJson } from './storage';
import { harGlass, Ikon, T, type Ikonnavn } from './ui';
import { colors, fonts, themed, WIDE } from './theme';
import { HOVEDSLAG, VARIANT } from './variant';
import type { Entry } from './drive';

// Delene av startskjermen: den fargede toppflaten med de store knappene, arket med «Nylige» og filene som sider
// (rutenett) eller rader (liste). Egen Skjold-utforming: fargen er programmets, sidene i vifte er fra merket.

/** «12 kB», «1,4 MB». */
export function størrelse(n: number | null | undefined): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  const e = ['kB', 'MB', 'GB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < e.length - 1) { v /= 1024; i++; }
  return `${v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)} ${e[i]}`;
}

/** Lysere eller mørkere utgave av en farge (#rrggbb), for toningen i toppflaten. */
export function nyanse(hex: string, mengde: number): string {
  const n = parseInt(hex.slice(1), 16);
  const k = (c: number) => Math.round(mengde >= 0 ? c + (255 - c) * mengde : c * (1 + mengde));
  const r = k((n >> 16) & 255), g = k((n >> 8) & 255), b = k(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Toppflaten: programmets farge med tre sider i vifte (som i merket) bak tittelen. */
export function Toppflate({ children, høyde }: { children: ReactNode; høyde: number }) {
  const f = VARIANT.farge;
  return (
    <View style={{ minHeight: høyde, overflow: 'hidden' }}>
      <LinearGradient colors={[nyanse(f, 0.42), f, nyanse(f, -0.38)]} locations={[0, 0.5, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {[[-14, 0.07, 150], [-3, 0.1, 70], [10, 0.15, -10]].map(([grader, synlig, høyre], i) => (
          <View key={i} style={{ position: 'absolute', right: høyre, top: høyde * 0.06 + i * 14, width: 180, height: 250, borderRadius: 24,
            backgroundColor: `rgba(255,255,255,${synlig})`, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', transform: [{ rotate: `${grader}deg` }] }} />
        ))}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.18)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: høyde * 0.45 }} />
      </View>
      {children}
    </View>
  );
}

/** Stor knapp i glass på toppflaten («Velg en mal», «Begynn å skrive»). */
export function StorKnapp({ tittel, ikon, onPress }: { tittel: string; ikon: Ikonnavn; onPress: () => void }) {
  const innhold = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 60 }}>
      <Ikon navn={ikon} size={20} color="#fff" strek={2} />
      <T size={18} weight="bold" color="#fff" style={{ letterSpacing: -0.2 }}>{tittel}</T>
    </View>
  );
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={tittel}
      style={(p) => [{ borderRadius: 30, overflow: 'hidden' }, p.pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }]}>
      {harGlass ? (
        <GlassView glassEffectStyle="regular" isInteractive tintColor="rgba(255,255,255,0.12)" colorScheme="light" style={{ borderRadius: 30 }}>{innhold}</GlassView>
      ) : (
        <View style={{ borderRadius: 30, backgroundColor: 'rgba(255,255,255,0.2)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.38)' }}>{innhold}</View>
      )}
    </Pressable>
  );
}

/** Teksten på den andre store knappen: «Begynn å skrive», «Nytt regneark», «Ny presentasjon». */
export const begynnTekst = (slag: Slag = HOVEDSLAG) => (slag === 'dokument' ? 'Begynn å skrive' : slag === 'regneark' ? 'Nytt regneark' : 'Ny presentasjon');

/** En fil tegnet som en side: dokument (linjer), regneark (rutenett) eller presentasjon (16:9 med tittel). */
export function FilSide({ slag, bredde }: { slag: Slag; bredde: number }) {
  const pres = slag === 'presentasjon';
  const h = pres ? bredde * 9 / 16 : bredde * 297 / 210;
  const strek = 'rgba(20,20,21,0.13)';
  const farge = VARIANT.slag.length === 1 ? VARIANT.farge : ({ dokument: '#7a8cff', regneark: '#5fb3a1', presentasjon: '#d9a441' } as const)[slag];
  return (
    <View style={{ width: bredde, height: h, borderRadius: 8, backgroundColor: '#fff', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.18)',
      shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
      {slag === 'dokument' ? (
        <View style={{ padding: bredde * 0.12, gap: bredde * 0.045 }}>
          <View style={{ height: bredde * 0.05, width: '55%', borderRadius: 2, backgroundColor: farge, opacity: 0.85 }} />
          <View style={{ height: bredde * 0.03 }} />
          {[1, 0.92, 0.97, 0.7, 0, 1, 0.88, 0.95, 0.6, 0, 0.94, 0.8].map((b, i) => (
            <View key={i} style={{ height: b ? Math.max(1.5, bredde * 0.018) : bredde * 0.02, width: `${b * 100}%` as `${number}%`, borderRadius: 1, backgroundColor: b ? strek : 'transparent' }} />
          ))}
        </View>
      ) : slag === 'regneark' ? (
        <View style={{ flex: 1 }}>
          <View style={{ height: h * 0.07, backgroundColor: farge, opacity: 0.85 }} />
          {Array.from({ length: 14 }).map((_, r) => (
            <View key={r} style={{ flexDirection: 'row', height: h * 0.065, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: strek }}>
              {Array.from({ length: 4 }).map((__, c) => (
                <View key={c} style={{ flex: c === 0 ? 1.4 : 1, borderRightWidth: StyleSheet.hairlineWidth, borderColor: strek, justifyContent: 'center', paddingHorizontal: 3 }}>
                  {(r + c) % 3 !== 2 && r < 11 ? <View style={{ height: 1.5, width: c === 0 ? '70%' : '45%', alignSelf: c === 0 ? 'flex-start' : 'flex-end', backgroundColor: 'rgba(20,20,21,0.22)' }} /> : null}
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : (
        <View style={{ flex: 1, padding: bredde * 0.07, justifyContent: 'center', gap: bredde * 0.03 }}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bredde * 0.035, backgroundColor: farge }} />
          <View style={{ height: bredde * 0.06, width: '62%', borderRadius: 2, backgroundColor: 'rgba(20,20,21,0.75)' }} />
          <View style={{ height: bredde * 0.03, width: '40%', borderRadius: 2, backgroundColor: farge, opacity: 0.8 }} />
        </View>
      )}
    </View>
  );
}

export type Visning = 'rutenett' | 'liste';
const VISNING_NØKKEL = 'kontor.visning';

/** Rutenett eller liste, huskes mellom gangene. */
export function useVisning(): [Visning, (v: Visning) => void] {
  const [v, setV] = useState<Visning>('rutenett');
  useEffect(() => { void getJson<Visning>(VISNING_NØKKEL, 'rutenett').then((x) => setV(x === 'liste' ? 'liste' : 'rutenett')); }, []);
  return [v, (x) => { setV(x); void setJson(VISNING_NØKKEL, x); }];
}

/** Små ikonknapper i én kapsel (bytt visning, søk), som i arket på startskjermen. */
export function Verktøykapsel({ knapper }: { knapper: { ikon: Ikonnavn; etikett: string; aktiv?: boolean; onPress: () => void }[] }) {
  const s = S();
  return (
    <View style={s.kapsel}>
      {knapper.map((k) => (
        <Pressable key={k.etikett} onPress={k.onPress} accessibilityRole="button" accessibilityLabel={k.etikett} accessibilityState={{ selected: k.aktiv }} hitSlop={4}
          style={(p) => [s.kapselKnapp, k.aktiv && { backgroundColor: colors.accentSoft }, p.pressed && { opacity: 0.6 }]}>
          <Ikon navn={k.ikon} size={20} color={k.aktiv ? colors.accent : colors.text} />
        </Pressable>
      ))}
    </View>
  );
}

/** Søkefeltet som kommer fram under overskriften. */
export function Søkefelt({ verdi, onEndre }: { verdi: string; onEndre: (v: string) => void }) {
  const s = S();
  return (
    <View style={s.søk}>
      <Ikon navn="søk" size={18} color={colors.dim} />
      <TextInput value={verdi} onChangeText={onEndre} autoFocus placeholder="Søk i navnene" placeholderTextColor={colors.faint} returnKeyType="search"
        style={{ flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, height: '100%' }} />
      {verdi ? <Pressable onPress={() => onEndre('')} accessibilityLabel="Tøm søket" hitSlop={8}><Ikon navn="lukk" size={16} color={colors.dim} /></Pressable> : null}
    </View>
  );
}

/** Filene som sider i et rutenett (navn, dato og størrelse under), eller som rader. */
export function Filer({ filer, visning, under, dato, onÅpne, tom }: {
  filer: Entry[]; visning: Visning; under: (f: Entry) => string; dato: (f: Entry) => number | null | undefined; onÅpne: (f: Entry) => void; tom: string;
}) {
  const { width } = useWindowDimensions();
  if (!filer.length) return <T size={14} color={colors.dim} style={{ paddingVertical: 18, textAlign: 'center' }}>{tom}</T>;
  if (visning === 'liste') {
    return (
      <Kort>
        {filer.map((f, i, a) => <FilRad key={f.id} navn={f.name} under={under(f)} høyre={når(dato(f))} sist={i === a.length - 1} onPress={() => onÅpne(f)} />)}
      </Kort>
    );
  }
  const innhold = Math.min(width, 1100) - (width >= WIDE ? 64 : 36);
  const bareP = VARIANT.slag.length === 1 && VARIANT.slag[0] === 'presentasjon';
  const kol = Math.max(bareP ? 2 : 3, Math.floor(innhold / (bareP ? 220 : 150)));
  const celle = Math.floor((innhold - (kol - 1) * 14) / kol);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 22 }}>
      {filer.map((f) => {
        const slag = slagFor(f.name);
        const side = slag === 'presentasjon' && !bareP ? celle : Math.round(celle * (bareP ? 1 : 0.78));
        return (
          <Pressable key={f.id} onPress={() => onÅpne(f)} accessibilityRole="button" accessibilityLabel={f.name}
            style={(p) => [{ width: celle, alignItems: 'center', gap: 4 }, p.pressed && { opacity: 0.7, transform: [{ scale: 0.97 }] }]}>
            <View style={{ height: bareP ? celle * 9 / 16 : celle * 0.78 * 297 / 210, justifyContent: 'flex-end', marginBottom: 6 }}>
              <FilSide slag={slag} bredde={side} />
            </View>
            <T size={14} weight="semibold" numberOfLines={1} style={{ maxWidth: celle, textAlign: 'center' }}>{f.name.replace(/\.[^.]+$/, '')}</T>
            <T size={12} color={colors.accent} numberOfLines={1}>{når(dato(f))}</T>
            <T size={11.5} mono color={colors.dim} numberOfLines={1}>{størrelse(f.size) || under(f)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  kapsel: { flexDirection: 'row', alignItems: 'center', gap: 2, padding: 4, borderRadius: 24, backgroundColor: colors.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
  kapselKnapp: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  søk: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, marginBottom: 16, backgroundColor: colors.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
}));

