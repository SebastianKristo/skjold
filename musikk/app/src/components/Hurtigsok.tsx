// Forslag mens du skriver i søket: ferdige søk, og artister, album og sanger fra YouTube Music.
// Telefonen spør YouTube Music selv for hver bokstav, så svaret kommer på en brøkdel av et sekund.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { bildeKilde } from '../bildeKilde';
import { lagStil, useFarger } from '../tema';
import { lagYtForslag, type Forslag, type Forslagstreff } from '../ytForslag';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

const hent = lagYtForslag();
/** Kort pause, så en rask skriver ikke sender et kall per bokstav. */
const VENT_MS = 90;

/** Forslagene for teksten. Forrige svar blir stående mens du skriver videre, så lista ikke blinker. */
export function useYtForslag(tekst: string, paa: boolean): Forslag | null {
  const [svar, setSvar] = useState<Forslag | null>(null);
  useEffect(() => {
    if (!paa || !tekst) return setSvar(null);
    const stopp = new AbortController();
    const ur = setTimeout(() => {
      // Feil (uten nett, eller YouTube sier nei): søket under virker som før.
      hent(tekst, stopp.signal).then((f) => { if (!stopp.signal.aborted) setSvar(f); }).catch(() => undefined);
    }, VENT_MS);
    return () => { clearTimeout(ur); stopp.abort(); };
  }, [tekst, paa]);
  return svar;
}

const SLAG = { artist: 'Artist', album: 'Album', sang: 'Sang' } as const;

export function Hurtigsok({ forslag, tekst, velgSok, fyll, velg }: {
  forslag: Forslag; tekst: string;
  /** Søk på forslaget. */ velgSok: (q: string) => void;
  /** Legg forslaget i feltet og skriv videre. */ fyll: (q: string) => void;
  velg: (t: Forslagstreff) => void;
}) {
  const colors = useFarger();
  const s = useStil();
  const skrevet = tekst.trim().toLocaleLowerCase('nb');
  const sok = forslag.sok.filter((q) => q.toLocaleLowerCase('nb') !== skrevet).slice(0, 4);
  if (!sok.length && !forslag.treff.length) return null;
  return (
    <View style={s.boks}>
      {sok.map((q) => {
        // Det du har skrevet vises svakt, og resten tydelig, så du ser hva forslaget legger til.
        const felles = q.toLocaleLowerCase('nb').startsWith(skrevet) ? tekst.trim().length : 0;
        return (
          <View key={q} style={s.rad}>
            <Pressable onPress={() => velgSok(q)} style={s.hoved} accessibilityRole="button" accessibilityLabel={`Søk etter ${q}`}>
              <View style={s.ikon}><Icon name="search" size={19} color={colors.textDim} /></View>
              <T size={16} numberOfLines={1} style={{ flex: 1 }}>
                <T size={16} color={colors.textDim}>{q.slice(0, felles)}</T>
                <T size={16} weight="bold">{q.slice(felles)}</T>
              </T>
            </Pressable>
            <Pressable onPress={() => fyll(q)} hitSlop={8} style={s.fyll} accessibilityRole="button" accessibilityLabel={`Skriv videre på ${q}`}>
              <View style={{ transform: [{ rotate: '45deg' }] }}><Icon name="tilbakePil" size={18} color={colors.textDim} /></View>
            </Pressable>
          </View>
        );
      })}
      {forslag.treff.slice(0, 5).map((t) => (
        <Pressable key={`${t.slag}:${t.id}`} onPress={() => velg(t)} style={({ pressed }) => [s.rad, s.hoved, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={`${SLAG[t.slag]}: ${t.tittel}`}>
          {t.bilde
            ? <Image source={bildeKilde(t.bilde, 120)} cachePolicy="memory-disk" style={[s.bilde, t.slag === 'artist' && { borderRadius: 22 }]} />
            : <View style={[s.bilde, s.ikon, { backgroundColor: colors.surface }, t.slag === 'artist' && { borderRadius: 22 }]}><Icon name={t.slag === 'artist' ? 'person' : 'disc'} size={20} color={colors.textDim} /></View>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={15} weight="bold" numberOfLines={1}>{t.tittel}</T>
            <T size={13} color={colors.textDim} numberOfLines={1}>{[SLAG[t.slag], t.under].filter(Boolean).join(' • ')}</T>
          </View>
          {t.slag === 'sang' ? <Icon name="play" size={16} color={colors.textDim} /> : <Icon name="chevronRight" size={18} color={colors.textDim} />}
        </Pressable>
      ))}
    </View>
  );
}

const useStil = lagStil(() => StyleSheet.create({
  boks: { paddingTop: 6, paddingBottom: 4 },
  rad: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 16 },
  hoved: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48 },
  ikon: { width: 44, alignItems: 'center', justifyContent: 'center' },
  fyll: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  bilde: { width: 44, height: 44, borderRadius: 6 },
}));
