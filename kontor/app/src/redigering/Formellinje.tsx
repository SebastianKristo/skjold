import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { TextInput, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { colors, currentScheme, fonts } from '../theme';
import { T } from '../ui';
import { RIkon } from './ikoner';

/** Høyden på formellinja (lukket). Samme som innholdsfeltet, så formatlinja står på samme sted. */
export const FORMELLINJE_HØYDE = 48;

/**
 * Formellinja i Skjold Regneark på iPhone, over kapselen nederst: «fx» til venstre og et avrundet felt («Skriv tekst
 * eller formel her») med ⌃ til høyre, som gjør feltet høyere for lange formler. Mens du skriver i feltet, står linja
 * over formatlinja og tastaturet, med adressen til cellen og en hake som skriver det inn (motorens egen formellinje
 * gjør det samme, .uno:EnterString). Adressen og innholdet kommer fra motoren gjennom broen.
 */
export function Formellinje({ celle, onSend, onSkriver }: {
  celle: { adresse: string; innhold: string } | null;
  onSend: (tekst: string) => void;
  /** Feltet har fått eller mistet fokus. */
  onSkriver?: (skriver: boolean) => void;
}) {
  const felt = useRef<ComponentRef<typeof TextInput>>(null);
  const [tekst, setTekst] = useState(celle?.innhold ?? '');
  const [skriver, setSkriver] = useState(false);
  const [stor, setStor] = useState(false);
  // Ny celle eller nytt innhold fra motoren: vis det (ikke mens du skriver i feltet).
  useEffect(() => { if (!skriver) setTekst(celle?.innhold ?? ''); }, [celle?.adresse, celle?.innhold, skriver]);
  const fokus = (på: boolean) => { setSkriver(på); onSkriver?.(på); };
  const send = () => {
    onSend(tekst);
    fokus(false);
    felt.current?.blur();
  };
  const mørk = currentScheme() === 'dark';
  const høyde = stor ? 96 : 38;
  return (
    <View style={{ minHeight: FORMELLINJE_HØYDE, flexDirection: 'row', alignItems: stor ? 'flex-start' : 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 5 }}>
      {skriver && celle?.adresse ? (
        <View style={{ minWidth: 40, height: 30, paddingHorizontal: 8, borderRadius: 15, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center', marginTop: stor ? 4 : 0 }}>
          <T size={13} mono weight="semibold" color={colors.accent} accessibilityLabel={`Celle ${celle.adresse}`}>{celle.adresse}</T>
        </View>
      ) : (
        <T size={16} mono color={colors.dim} style={{ width: 24, textAlign: 'center', marginTop: stor ? 9 : 0 }} accessibilityLabel={celle?.adresse ? `Formel i ${celle.adresse}` : 'Formel'}>fx</T>
      )}
      <View style={{ flex: 1, minHeight: høyde, borderRadius: 19, backgroundColor: mørk ? '#1f1f22' : '#ffffff', borderWidth: mørk ? 0 : 1, borderColor: colors.line,
        flexDirection: 'row', alignItems: stor ? 'flex-start' : 'center', paddingLeft: 14, paddingRight: 4 }}>
        <TextInput ref={felt} value={tekst} onChangeText={setTekst} onFocus={() => fokus(true)} onBlur={() => fokus(false)} multiline={stor}
          placeholder="Skriv tekst eller formel her" placeholderTextColor={colors.faint} returnKeyType="done" onSubmitEditing={send} blurOnSubmit
          autoCorrect={false} autoCapitalize="none" keyboardAppearance={currentScheme()} accessibilityLabel="Innholdet i cellen"
          style={{ flex: 1, height: høyde, paddingVertical: stor ? 9 : 0, fontFamily: fonts.mono, fontSize: 15, color: colors.text, textAlignVertical: stor ? 'top' : 'center' }} />
        {skriver ? (
          <Pressable onPress={send} accessibilityRole="button" accessibilityLabel="Skriv inn i cellen" hitSlop={6}
            style={(s) => [{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginTop: stor ? 4 : 0 }, s.pressed && { opacity: 0.8 }]}>
            <RIkon navn="ferdig" size={17} color="#141415" strek={2.4} />
          </Pressable>
        ) : null}
        <Pressable onPress={() => setStor(!stor)} accessibilityRole="button" accessibilityLabel={stor ? 'Mindre formelfelt' : 'Større formelfelt'} hitSlop={6}
          style={(s) => [{ width: 32, height: 30, alignItems: 'center', justifyContent: 'center', marginTop: stor ? 4 : 0 }, s.pressed && { opacity: 0.6 }]}>
          <RIkon navn={stor ? 'neste' : 'forrige'} size={18} color={colors.dim} strek={2.2} />
        </Pressable>
      </View>
    </View>
  );
}
