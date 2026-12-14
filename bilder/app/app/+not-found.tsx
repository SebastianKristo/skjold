import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { api } from '../src/api';
import { Wordmark } from '../src/components/Brand';
import { Icon } from '../src/components/Icon';
import { Button, T } from '../src/components/ui';
import { colors, radius, space } from '../src/theme';

/**
 * Siden for adresser appen ikke kjenner (i stedet for Expo Routers engelske «Unmatched Route»).
 * Virker også uten innlogging, så en feilskrevet lenke viser en forklaring på norsk.
 */
export default function FinnesIkke() {
  const sti = usePathname();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = 'Finner ikke siden – Skjold Bilder';
  }, []);

  return (
    <View style={st.side}>
      <Stack.Screen options={{ title: 'Finner ikke siden' }} />
      <View style={st.innhold}>
        <Wordmark size={18} />
        <View style={st.kort}>
          <View style={st.ring}><Icon name="search" size={24} color={colors.gold} /></View>
          <T mono size={11} color={colors.gold} style={{ letterSpacing: 1.6 }}>404</T>
          <T size={24} weight="bold">Finner ikke siden</T>
          <T color={colors.dim} style={{ lineHeight: 21 }}>
            Adressen finnes ikke i Skjold Bilder. Kanskje lenken er skrevet feil, eller siden er flyttet.
          </T>
          {sti ? <T mono size={12} color={colors.faint} selectable numberOfLines={2}>{sti}</T> : null}
          <Button
            title={api.loggedIn ? 'Til bildene' : 'Til innloggingen'}
            icon={api.loggedIn ? 'photos' : 'person'}
            onPress={() => router.replace(api.loggedIn ? '/' : '/login')}
          />
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  side: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: space.md },
  innhold: { width: '100%', maxWidth: 460, gap: space.lg },
  kort: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: radius.xl, padding: space.lg, gap: 12 },
  ring: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.goldSoft, marginBottom: 4 },
});
