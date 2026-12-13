import { useEffect, useState, type ReactNode } from 'react';
import { TonInn } from './bevegelse';
import { StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Pressable } from './components/Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { api } from './api';
import { FilRad, Kort } from './komponenter';
import { når } from './hooks';
import { slagFor, type Slag } from './logikk/filtyper';
import { getJson, setJson } from './storage';
import { Ikon, Initialer, T, type Ikonnavn } from './ui';
import { colors, fonts, themed, WIDE } from './theme';
import { VARIANT } from './variant';
import type { Entry } from './drive';

// Delene av fanene: den store tittelen med profilbildet, gløden øverst, miniatyrene og filene som sider (rutenett)
// eller rader (liste). Egen Skjold-utforming: gløden har programmets farge.

/** «12 kB», «1,4 MB». */
export function størrelse(n: number | null | undefined): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  const e = ['kB', 'MB', 'GB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < e.length - 1) { v /= 1024; i++; }
  return `${v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v)} ${e[i]}`;
}

/** Svak glød øverst i programmets farge, bak den store tittelen (Hjem, Ny og Søk). */
export function Glød({ høyde }: { høyde: number }) {
  return (
    <LinearGradient pointerEvents="none" colors={[`${VARIANT.farge}59`, `${VARIANT.farge}14`, 'transparent']} locations={[0, 0.55, 1]}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, height: høyde }} />
  );
}

/** Den store tittelen med profilbildet til venstre (åpner kontoen), som i skriveprogrammene på iOS 26. */
export function StorTittel({ tittel, høyre }: { tittel: string; høyre?: ReactNode }) {
  const navn = api.user?.name || api.user?.username || '';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 }}>
      <Pressable onPress={() => router.push('/meg')} accessibilityRole="button" accessibilityLabel={`Konto${navn ? `: ${navn}` : ''}`} hitSlop={4}
        style={(p) => [{ borderRadius: 26, padding: 2, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.22)' }, p.pressed && { opacity: 0.8 }]}>
        <Initialer navn={navn || '?'} size={44} />
      </Pressable>
      <T size={40} weight="extrabold" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ flex: 1, letterSpacing: -1.4 }}>{tittel}</T>
      {høyre}
    </View>
  );
}

/** Miniatyren av første side fra Drive, med en tegnet side som reserve (og mens den lastes). */
export function Miniatyr({ fil, bredde }: { fil: Entry; bredde: number }) {
  const slag = slagFor(fil.name);
  const [feil, setFeil] = useState(false);
  const pres = slag === 'presentasjon';
  const h = pres ? bredde * 9 / 16 : bredde * 297 / 210;
  const kilde = api.serverUrl && !feil ? { uri: api.client.thumbUrl({ id: fil.id }, 256), headers: api.client.authHeaders } : null;
  return (
    <View style={{ width: bredde, height: h }}>
      <FilSide slag={slag} bredde={bredde} />
      {kilde ? (
        <Image source={kilde} onError={() => setFeil(true)} contentFit="cover" contentPosition="top" transition={120} accessibilityIgnoresInvertColors
          style={{ position: 'absolute', left: 0, top: 0, width: bredde, height: h, borderRadius: 8 }} />
      ) : null}
    </View>
  );
}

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

/** Liste eller rutenett, huskes mellom gangene. Lista er standard (som Nylige i skriveprogrammene). */
export function useVisning(): [Visning, (v: Visning) => void] {
  const [v, setV] = useState<Visning>('liste');
  useEffect(() => { void getJson<Visning>(VISNING_NØKKEL, 'liste').then((x) => setV(x === 'rutenett' ? 'rutenett' : 'liste')); }, []);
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
        {filer.map((f, i, a) => (
          <TonInn key={f.id} i={i}><FilRad navn={f.name} under={under(f)} høyre={når(dato(f))} sist={i === a.length - 1} onPress={() => onÅpne(f)} /></TonInn>
        ))}
      </Kort>
    );
  }
  const innhold = Math.min(width, 1100) - (width >= WIDE ? 64 : 36);
  const bareP = VARIANT.slag.length === 1 && VARIANT.slag[0] === 'presentasjon';
  const kol = Math.max(bareP ? 2 : 3, Math.floor(innhold / (bareP ? 220 : 150)));
  const celle = Math.floor((innhold - (kol - 1) * 14) / kol);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 22 }}>
      {filer.map((f, i) => {
        const slag = slagFor(f.name);
        const side = slag === 'presentasjon' && !bareP ? celle : Math.round(celle * (bareP ? 1 : 0.78));
        return (
          <TonInn key={f.id} i={i}>
          <Pressable onPress={() => onÅpne(f)} accessibilityRole="button" accessibilityLabel={f.name}
            style={(p) => [{ width: celle, alignItems: 'center', gap: 4 }, p.pressed && { opacity: 0.7 }]}>
            <View style={{ height: bareP ? celle * 9 / 16 : celle * 0.78 * 297 / 210, justifyContent: 'flex-end', marginBottom: 6 }}>
              <Miniatyr fil={f} bredde={side} />
            </View>
            <T size={14} weight="semibold" numberOfLines={1} style={{ maxWidth: celle, textAlign: 'center' }}>{f.name.replace(/\.[^.]+$/, '')}</T>
            <T size={12} color={colors.accent} numberOfLines={1}>{når(dato(f))}</T>
            <T size={11.5} mono color={colors.dim} numberOfLines={1}>{størrelse(f.size) || under(f)}</T>
          </Pressable>
          </TonInn>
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

