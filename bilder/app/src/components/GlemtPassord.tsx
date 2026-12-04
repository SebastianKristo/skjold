import { useState } from 'react';
import { View } from 'react-native';
import { Pressable } from './Trykk';
import { sendGlemt } from '../glemt';
import { colors } from '../theme';
import { Button, Field, T } from './ui';

/**
 * Under innloggingsskjemaet. Kan serveren sende e-post (`tilgjengelig`), åpner «Glemt passordet?» et lite skjema;
 * ellers vises den gamle teksten. Lenken i e-posten åpner web-siden /tilbakestill (eller appen med skjoldbilder://).
 */
export function GlemtPassord({ url, tilgjengelig, start }: { url: string; tilgjengelig: boolean; start: string }) {
  const [åpen, setÅpen] = useState(false);
  const [hvem, setHvem] = useState(start);
  const [busy, setBusy] = useState(false);
  const [sendt, setSendt] = useState(false);
  const [error, setError] = useState('');

  if (!tilgjengelig) return <T size={12.5} color={colors.faint} style={{ textAlign: 'center' }}>Glemt passordet? Spør administratoren av serveren.</T>;
  if (!åpen) {
    return (
      <Pressable onPress={() => { setHvem(start); setÅpen(true); }} accessibilityRole="button" style={{ alignSelf: 'center', paddingVertical: 4 }}>
        <T size={13} weight="semibold" color={colors.accent}>Glemt passordet?</T>
      </Pressable>
    );
  }
  const send = async () => {
    setError('');
    setBusy(true);
    try { await sendGlemt(url, hvem); setSendt(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const lukk = () => { setÅpen(false); setSendt(false); setError(''); };
  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg }}>
      {sendt ? (
        <>
          <T weight="semibold" size={15}>Sjekk e-posten din</T>
          <T size={13} color={colors.dim} style={{ lineHeight: 19 }}>Vi har sendt en e-post hvis kontoen finnes. Lenken virker i 30 minutter. Finner du den ikke, se i søppelposten eller spør administratoren av serveren.</T>
          <Button title="Tilbake til innlogging" variant="secondary" small onPress={lukk} />
        </>
      ) : (
        <>
          <T weight="semibold" size={15}>Glemt passordet?</T>
          <T size={13} color={colors.dim} style={{ lineHeight: 19 }}>Skriv e-postadressen din. Vi sender en lenke for å lage nytt passord.</T>
          <Field label="E-post" icon="mail" value={hvem} onChangeText={setHvem} placeholder="deg@eksempel.no" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" textContentType="username" returnKeyType="send" onSubmitEditing={send} />
          {error ? <T size={13} color={colors.danger}>{error}</T> : null}
          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
            <Button title="Avbryt" variant="ghost" small onPress={lukk} />
            <Button title="Send lenke" small onPress={send} loading={busy} disabled={!hvem.trim()} />
          </View>
        </>
      )}
    </View>
  );
}
