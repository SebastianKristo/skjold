import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../../src/components/Trykk';
import { Miniatyr, størrelse } from '../../src/hjem';
import { søk, åpne } from '../../src/kontor';
import { når, useHent } from '../../src/hooks';
import { slagFor } from '../../src/logikk/filtyper';
import { Glass, RundGlass } from '../../src/redigering/glass';
import { Feil, Ikon, Laster, T } from '../../src/ui';
import { colors, currentScheme, fonts, WIDE } from '../../src/theme';

/**
 * Søk (den runde knappen til høyre for fanelinja på iPhone): søkefelt i glass øverst med X, og treffene som et
 * rutenett med miniatyr, navn, dato og størrelse. Uten søkeord vises det du sist åpnet. Søket går i dine og delte filer.
 */
export default function Søk() {
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tekst, setTekst] = useState('');
  const [q, setQ] = useState('');
  const [feil, setFeil] = useState('');
  // Vent litt mens du skriver, så hvert tastetrykk ikke blir et søk.
  useEffect(() => {
    const t = setTimeout(() => setQ(tekst), 250);
    return () => clearTimeout(t);
  }, [tekst]);
  const r = useHent(() => søk(q), [q]);
  const kant = width >= WIDE ? 32 : 18;
  const innhold = Math.min(width, 1100) - kant * 2;
  const kol = Math.max(3, Math.floor(innhold / 150));
  const celle = Math.floor((innhold - (kol - 1) * 12) / kol);
  const filer = r.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingTop: inn.top + 8, paddingHorizontal: kant, flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <Glass interaktiv rund={26} style={{ flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
          <Ikon navn="søk" size={20} color={colors.dim} strek={2} />
          <TextInput value={tekst} onChangeText={setTekst} autoFocus placeholder="Søk" placeholderTextColor={colors.faint} returnKeyType="search"
            keyboardAppearance={currentScheme()} autoCorrect={false} accessibilityLabel="Søk i filene" selectionColor={colors.accent}
            style={{ flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 17, color: colors.text }} />
        </Glass>
        <RundGlass ikon="lukk" etikett={tekst ? 'Tøm søket' : 'Lukk søket'} size={52} strek={2.2}
          onPress={() => { if (tekst) setTekst(''); else router.navigate('/'); }} />
      </View>
      <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: kant, paddingTop: 22, paddingBottom: inn.bottom + 120, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <Feil tekst={feil || r.feil} />
        {!q ? <T size={13} mono color={colors.dim} style={{ marginBottom: 14, letterSpacing: 1 }}>NYLIG ÅPNET</T> : null}
        {r.laster && !r.data ? <View style={{ height: 200 }}><Laster /></View> : !filer.length ? (
          <T size={15} color={colors.dim} style={{ textAlign: 'center', paddingVertical: 30 }}>{q ? `Ingen treff på «${q}».` : 'Ingenting åpnet ennå.'}</T>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 26 }}>
            {filer.map((f) => {
              const pres = slagFor(f.name) === 'presentasjon';
              const side = pres ? celle : Math.round(celle * 0.72);
              return (
                <Pressable key={f.id} onPress={() => { setFeil(''); void åpne(f).catch((e: Error) => setFeil(e.message)); }} accessibilityRole="button" accessibilityLabel={f.name}
                  style={(p) => [{ width: celle, alignItems: 'center', gap: 3 }, p.pressed && { opacity: 0.7, transform: [{ scale: 0.97 }] }]}>
                  <View style={{ height: celle * 0.72 * 297 / 210, justifyContent: 'flex-end', marginBottom: 8 }}>
                    <Miniatyr fil={f} bredde={side} />
                  </View>
                  <T size={15} weight="semibold" numberOfLines={1} style={{ maxWidth: celle, textAlign: 'center' }}>{f.name.replace(/\.[^.]+$/, '')}</T>
                  <T size={13} color={colors.dim} numberOfLines={1}>{når(f.mtime)}</T>
                  <T size={12.5} mono color={colors.dim} numberOfLines={1}>{størrelse(f.size)}</T>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
