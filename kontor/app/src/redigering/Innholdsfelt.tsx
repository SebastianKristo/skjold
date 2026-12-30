import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { Pressable } from '../components/Trykk';
import { colors, currentScheme, fonts } from '../theme';
import { T } from '../ui';
import { Glass } from './glass';
import { RIkon } from './ikoner';

export const INNHOLDSFELT_HØYDE = 48;

/**
 * Innholdsfeltet i Skjold Regneark, rett over formatlinja: adressen til cellen (A1), fx og innholdet eller formelen
 * der. Trykk i feltet for å skrive; ↵ eller haken skriver det inn i cellen (motorens egen formellinje gjør det samme).
 * Adressen og innholdet kommer fra motoren gjennom broen; uten den er feltet tomt, men skriver likevel inn.
 */
export function Innholdsfelt({ celle, onSend, maksBredde }: {
  celle: { adresse: string; innhold: string } | null;
  onSend: (tekst: string) => void;
  maksBredde: number;
}) {
  const felt = useRef<ComponentRef<typeof TextInput>>(null);
  const [tekst, setTekst] = useState(celle?.innhold ?? '');
  const [skriver, setSkriver] = useState(false);
  // Ny celle eller nytt innhold fra motoren: vis det (ikke mens du skriver i feltet).
  useEffect(() => { if (!skriver) setTekst(celle?.innhold ?? ''); }, [celle?.adresse, celle?.innhold, skriver]);
  const send = () => {
    onSend(tekst);
    setSkriver(false);
    felt.current?.blur();
  };
  return (
    <Glass tett={Platform.OS === 'ios'} interaktiv rund={24} style={{ height: INNHOLDSFELT_HØYDE, maxWidth: maksBredde, width: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 4, gap: 8 }}>
      <View style={{ minWidth: 46, height: 34, paddingHorizontal: 10, borderRadius: 17, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <T size={13.5} mono weight="semibold" color={colors.accent} accessibilityLabel={celle?.adresse ? `Celle ${celle.adresse}` : 'Cellen'}>{celle?.adresse || '—'}</T>
      </View>
      <RIkon navn="funksjon" size={20} color={colors.dim} />
      <TextInput ref={felt} value={tekst} onChangeText={setTekst} onFocus={() => setSkriver(true)} onBlur={() => setSkriver(false)}
        placeholder="Innhold eller formel" placeholderTextColor={colors.faint} returnKeyType="done" onSubmitEditing={send} blurOnSubmit
        autoCorrect={false} autoCapitalize="none" keyboardAppearance={currentScheme()} accessibilityLabel="Innholdet i cellen"
        style={{ flex: 1, height: '100%', fontFamily: fonts.mono, fontSize: 15, color: colors.text }} />
      {skriver ? (
        <Pressable onPress={send} accessibilityRole="button" accessibilityLabel="Skriv inn i cellen" hitSlop={6}
          style={(s) => [{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.8 }]}>
          <RIkon navn="ferdig" size={20} color="#141415" strek={2.4} />
        </Pressable>
      ) : null}
    </Glass>
  );
}
