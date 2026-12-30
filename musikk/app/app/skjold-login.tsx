import { useFarger } from '../src/tema';
import { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SKJOLD_APP_RETURN, api } from '../src/api';
import { Loading } from '../src/components/ui';
import { toast } from '../src/toast';

// Den dype lenken skjoldklang://skjold-login?skjold=<engangskode> etter «Logg inn med Skjold», eller
// ?code=…&state=… når appen gikk rett til Skjold Cloud (Android). Vanligvis tar nettleser-økten (expo-web-browser) imot lenken selv. På Android kan den i stedet åpne appen her,
// og da fullføres innloggingen på denne skjermen. Har den alt blitt fullført, går vi bare videre.
const KEYS = ['skjold', 'skjold_error', 'code', 'state', 'error', 'error_description'] as const;

export default function SkjoldLoginScreen() {
  const colors = useFarger();
  const q = useLocalSearchParams<Record<(typeof KEYS)[number], string | undefined>>();
  useEffect(() => {
    const params = new URLSearchParams();
    for (const k of KEYS) if (typeof q[k] === 'string' && q[k]) params.set(k, q[k]!);
    api
      .finishSkjoldLogin(`${SKJOLD_APP_RETURN}?${params}`)
      .catch((e: Error) => toast(e.message))
      .finally(() => {
        if (router.canGoBack()) router.back();
        else router.replace(api.loggedIn ? '/' : '/login');
      });
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Loading />
    </View>
  );
}
