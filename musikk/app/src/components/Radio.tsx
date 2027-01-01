import { lagStil, useFarger } from '../tema';
import { bekreft } from '../prov';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { showMenu, type MenuAction } from './Menu';
import { SearchField } from './SearchField';
import { Button, ErrorView, Loading, SectionHeader, T } from './ui';
import { api } from '../api';
import { useDebounced, useQuery, useSvar } from '../hooks';
import { kanalForkortelse, playRadio, useRadioNa, velgRom } from '../radio';
import { toast } from '../toast';
import { go, åpneSpiller } from '../nav';
import { fonts, placeholderColor } from '../theme';
import type { RadioFavoritt, RadioKanal } from '../radioTypes';

const android = Platform.OS === 'android';

/** Logoen til en kanal: bildet fra katalogen når det finnes, ellers en farget flis med kortnavnet. */
export function KanalLogo({ k, size, rounded = 12 }: { k: RadioKanal; size: number; rounded?: number }) {
  const [feil, setFeil] = useState(false);
  const bilde = k.bilde?.startsWith('https:') && !feil ? k.bilde : null;
  const kort = kanalForkortelse(k.navn);
  return (
    <View style={{ width: size, height: size, borderRadius: rounded, backgroundColor: placeholderColor(k.id), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {bilde ? (
        <Image source={{ uri: bilde }} style={{ width: '100%', height: '100%', backgroundColor: '#fff' }} contentFit="contain" onError={() => setFeil(true)} />
      ) : (
        <T weight="extrabold" size={Math.round(size * (kort.length > 2 ? 0.3 : 0.38))} numberOfLines={1}>{kort}</T>
      )}
    </View>
  );
}

const SJANGRE: { label: string; q: { sjanger?: string; land?: string } | 'norske' | 'topp' | 'egne' }[] = [
  { label: 'Norske', q: 'norske' },
  { label: 'Topp i verden', q: 'topp' },
  { label: 'Nyheter', q: { sjanger: 'news' } },
  { label: 'Pop', q: { sjanger: 'pop' } },
  { label: 'Rock', q: { sjanger: 'rock' } },
  { label: 'Jazz', q: { sjanger: 'jazz' } },
  { label: 'Klassisk', q: { sjanger: 'classical' } },
  { label: 'Dans', q: { sjanger: 'dance' } },
  { label: 'Egne', q: 'egne' },
];

/** Undertekst i lista: sjanger og format, f.eks. «pop · MP3 128». */
const undertekst = (k: RadioKanal) =>
  [k.sjangre.slice(0, 2).join(', '), [k.kodek, k.bitrate || null].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || (k.egen ? 'Egen kanal' : k.land ?? '');

/** Spill kanalen og åpne spilleren. */
export function spillOgVis(k: RadioKanal) {
  playRadio(k);
  åpneSpiller();
}

/** Menyen for en kanal: spill, velg rom, favoritt 1–4 og slett (egne kanaler). */
export function kanalMeny(k: RadioKanal, favoritter: RadioFavoritt[], etter: () => void, ekstra: MenuAction[] = []) {
  const på = favoritter.find((f) => f.kanal?.id === k.id)?.plass;
  showMenu({
    title: k.navn,
    subtitle: undertekst(k),
    coverId: k.bilde?.startsWith('https:') ? k.bilde : null,
    seed: k.id,
    // Samme ark som sangmenyen på alle plattformer, med de to vanligste valgene som store fliser øverst.
    quickStyle: 'tiles',
    quick: [
      { text: 'Spill', icon: 'play', onPress: () => spillOgVis(k) },
      ...(api.lokal ? [] : [{ text: 'Spill i rom', icon: 'speaker' as const, onPress: () => void velgRom(k) }]),
    ],
    actions: [
      ...ekstra,
      ...[1, 2, 3, 4].map((plass) => {
        const der = favoritter.find((f) => f.plass === plass)?.kanal;
        return {
          text: på === plass ? `Fjern fra favoritt ${plass}` : `Legg på favoritt ${plass}`,
          icon: 'star' as const,
          detail: der && der.id !== k.id ? `Erstatter ${der.navn}` : undefined,
          active: på === plass,
          onPress: () => {
            api.radioSettFavoritt(plass, på === plass ? null : k).then(etter).catch((e: Error) => toast(e.message));
          },
        };
      }),
      ...(k.egen
        ? [{ text: 'Slett kanalen', icon: 'trash' as const, destructive: true, keepOpen: true, onPress: () => bekreft({ title: `Slett ${k.navn}?`, text: 'Slett kanalen', onPress: () => { api.radioSlettKanal(k.id).then(etter).catch((e: Error) => toast(e.message)); } }) }]
        : []),
    ],
  });
}

/** Én kanal i en liste: logo, navn, sjanger og format, og DIREKTE-merket. */
export function KanalRad({ k, onPress, onMenu, aktiv }: { k: RadioKanal; onPress: () => void; onMenu: () => void; aktiv?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  return (
    <Pressable onPress={onPress} onLongPress={onMenu} style={({ pressed }) => [s.rad, pressed && { backgroundColor: colors.surface }]} accessibilityRole="button" accessibilityLabel={`Spill ${k.navn}`}>
      <KanalLogo k={k} size={48} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" size={15} numberOfLines={1} color={aktiv ? colors.accent : colors.text}>{k.navn}</T>
        <T size={13} color={colors.textDim} numberOfLines={1}>{undertekst(k)}</T>
      </View>
      <View style={s.direkte}><T size={10} color={colors.accent} style={{ fontFamily: fonts.mono }}>DIREKTE</T></View>
      <Pressable onPress={onMenu} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Valg for ${k.navn}`}>
        <Icon name="more" size={20} color={colors.textDim} />
      </Pressable>
    </Pressable>
  );
}

/** Radio i Media-fanen: favoritt 1–4, søk, sjangre, norske kanaler og egne kanaler. */
export function RadioView({ inputRef }: { inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null> }) {
  const s = useStil();
  const colors = useFarger();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 300);
  const [valg, setValg] = useState(0);
  const [ny, setNy] = useState(false);
  const [navn, setNavn] = useState('');
  const [url, setUrl] = useState('');
  const [lagrer, setLagrer] = useState(false);
  const na = useRadioNa();
  const fav = useQuery(() => api.radioFavoritter(), []);
  const egne = useQuery(() => api.radioEgne(), []);
  const sjanger = SJANGRE[valg]!;
  const liste = useSvar(`${dq}|${valg}`, () => {
    if (dq) return api.radioSok({ q: dq });
    if (sjanger.q === 'norske') return api.radioNorske();
    if (sjanger.q === 'topp') return api.radioTopp();
    if (sjanger.q === 'egne') return api.radioEgne();
    return api.radioSok(sjanger.q);
  }, [], true, false);
  const favoritter = fav.data?.favoritter ?? [1, 2, 3, 4].map((plass) => ({ plass, kanal: null }));
  const oppdater = () => { fav.reload(); egne.reload(); if (sjanger.q === 'egne') liste.reload(); };
  const meny = (k: RadioKanal) => kanalMeny(k, favoritter, oppdater);

  const leggTil = async () => {
    setLagrer(true);
    try {
      const r = await api.radioNyKanal({ navn: navn.trim(), url: url.trim() });
      setNavn('');
      setUrl('');
      setNy(false);
      oppdater();
      toast(`La til ${r.kanal.navn}`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setLagrer(false);
    }
  };

  const tittel = dq ? `Treff for «${dq}»` : sjanger.q === 'norske' ? 'Norske kanaler' : sjanger.q === 'egne' ? 'Egne kanaler' : sjanger.label;

  return (
    <View style={{ gap: 4 }}>
      <View style={[s.topp, android && { gap: 4 }]}>
        <View style={{ flex: 1 }}>
          <SearchField material height={android ? 52 : 48} inputRef={inputRef} value={q} onChangeText={setQ} placeholder={android ? 'Søk etter kanal eller by' : 'Søk etter kanal, by eller sjanger'} autoCapitalize="none" onCancel={!android && q ? () => setQ('') : undefined} />
        </View>
        <Pressable onPress={() => setNy((v) => !v)} style={[s.pluss, android && s.androidPluss]} accessibilityRole="button" accessibilityState={{ expanded: ny }} accessibilityLabel={ny ? 'Lukk skjema' : 'Legg til egen kanal'}>
          <Icon name={ny ? 'close' : 'plus'} size={android ? 25 : 20} color={android ? '#390B05' : colors.text} />
        </Pressable>
      </View>

      {ny ? (
        <View style={s.skjema}>
          <T weight="bold" size={15}>Legg til egen strøm</T>
          <T size={13} color={colors.textDim}>Lim inn en adresse (MP3, AAC eller HLS). Spillelister (.pls og .m3u) slås opp.</T>
          <TextInput value={navn} onChangeText={setNavn} placeholder="Navn, f.eks. Hytteradioen" placeholderTextColor={colors.textFaint} style={s.felt} />
          <TextInput value={url} onChangeText={setUrl} placeholder="https://radio.eksempel.no/strom.mp3" placeholderTextColor={colors.textFaint} style={s.felt} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Button title="Legg til" onPress={() => void leggTil()} loading={lagrer} disabled={!navn.trim() || !/^https?:\/\//i.test(url.trim())} />
        </View>
      ) : null}

      {!dq ? (
        <>
          <View style={s.favTopp}>
            <T weight="bold" size={19}>Favoritter</T>
            <T size={11} color={colors.textDim} style={{ fontFamily: fonts.mono }}>KNAPP 1–4 PÅ RØST</T>
          </View>
          <View style={s.favRad}>
            {favoritter.map((f) => (
              <Pressable
                key={f.plass}
                style={{ flex: 1, gap: 6 }}
                onPress={() => (f.kanal ? spillOgVis(f.kanal) : toast(`Hold fingeren på en kanal og velg «Legg på favoritt ${f.plass}».`))}
                onLongPress={() => (f.kanal ? meny(f.kanal) : undefined)}
                accessibilityRole="button"
                accessibilityLabel={f.kanal ? `Favoritt ${f.plass}: ${f.kanal.navn}` : `Favoritt ${f.plass}: velg kanal`}
              >
                <View style={[s.favFlis, !f.kanal && s.favTom]}>
                  {f.kanal ? <View style={StyleSheet.absoluteFill}><FavLogo k={f.kanal} /></View> : <Icon name="plus" size={20} color={colors.textFaint} />}
                  <View style={s.nr}><T size={11} color={colors.bg} style={{ fontFamily: fonts.mono }}>{f.plass}</T></View>
                </View>
                <T size={12} color={f.kanal ? colors.textDim : colors.textFaint} numberOfLines={1}>{f.kanal?.navn ?? 'Velg kanal'}</T>
              </Pressable>
            ))}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
            {SJANGRE.map((g, i) => (
              <Pressable key={g.label} onPress={() => setValg(i)} style={[s.chip, valg === i && { backgroundColor: colors.text }]} accessibilityRole="button" accessibilityState={{ selected: valg === i }}>
                <T size={13} weight="semibold" color={valg === i ? colors.bg : colors.text}>{g.label}</T>
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : null}

      <SectionHeader title={tittel} />
      {liste.loading && !liste.data ? <Loading /> : null}
      {liste.error ? <ErrorView message={liste.error} onRetry={liste.reload} /> : null}
      {liste.data?.kanaler.map((k) => (
        <KanalRad key={k.id} k={k} aktiv={na?.id === k.id} onPress={() => spillOgVis(k)} onMenu={() => meny(k)} />
      ))}
      {liste.data && !liste.data.kanaler.length && !liste.loading ? (
        <T color={colors.textDim} style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          {sjanger.q === 'egne' && !dq ? 'Ingen egne kanaler ennå. Trykk + for å legge til en strøm.' : 'Fant ingen kanaler.'}
        </T>
      ) : null}
      {!dq && sjanger.q !== 'egne' && egne.data?.kanaler.length ? (
        <>
          <SectionHeader title="Egne kanaler" />
          {egne.data.kanaler.map((k) => <KanalRad key={k.id} k={k} aktiv={na?.id === k.id} onPress={() => spillOgVis(k)} onMenu={() => meny(k)} />)}
        </>
      ) : null}
      {api.lokal ? null : <Pressable onPress={() => go('/opptak')} style={({ pressed }) => [s.rad, { marginTop: 12 }, pressed && { backgroundColor: colors.surface }]} accessibilityRole="link">
        <View style={[s.opptakIkon]}><Icon name="mic" size={22} color={colors.accent} /></View>
        <View style={{ flex: 1 }}>
          <T weight="semibold" size={15}>Opptak</T>
          <T size={13} color={colors.textDim}>Sanger tatt opp fra radio, etter kategori. Bare for privat bruk.</T>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Pressable>}
      <T size={12} color={colors.textFaint} style={{ paddingHorizontal: 16, paddingTop: 16 }}>Kanalkatalog: Radio Browser (åpen katalog).</T>
    </View>
  );
}

function FavLogo({ k }: { k: RadioKanal }) {
  const [w, setW] = useState(0);
  return <View style={{ flex: 1 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>{w ? <KanalLogo k={k} size={w} rounded={14} /> : null}</View>;
}

const useStil = lagStil(colors => StyleSheet.create({
  topp: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  androidPluss: { width: 52, height: 52, backgroundColor: colors.accent, borderRadius: 26, borderTopLeftRadius: 12, borderBottomLeftRadius: 12 },
  pluss: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  skjema: { marginHorizontal: 16, marginBottom: 8, padding: 14, gap: 10, borderRadius: 16, backgroundColor: colors.surface },
  felt: { height: 44, borderRadius: 12, paddingHorizontal: 12, backgroundColor: colors.surface2, color: colors.text, fontFamily: fonts.regular, fontSize: 15 },
  favTopp: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  favRad: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  favFlis: { aspectRatio: 1, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  favTom: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.line },
  nr: { position: 'absolute', top: 6, left: 6, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: 8, paddingHorizontal: 16, paddingTop: 16 },
  chip: { paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: colors.surface2, justifyContent: 'center' },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  opptakIkon: { width: 48, height: 48, borderRadius: 12, backgroundColor: 'rgba(255,107,90,0.14)', alignItems: 'center', justifyContent: 'center' },
  direkte: { borderWidth: 1, borderColor: colors.accent, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
}));
