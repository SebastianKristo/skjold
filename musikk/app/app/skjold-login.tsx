import { useEffect } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SKJOLD_APP_RETURN, api } from '../src/api';
import { Loading } from '../src/components/ui';
import { colors } from '../src/theme';
import { toast } from '../src/toast';

// Den dype lenken skjoldklang://skjold-login?skjold=<engangskode> etter «Logg inn med Skjold».
// Vanligvis tar nettleser-økten (expo-web-browser) imot lenken selv. På Android kan den i stedet åpne appen her,
// og da fullføres innloggingen på denne skjermen. Har den alt blitt fullført, går vi bare videre.
export default function SkjoldLoginScreen() {
  const q = useLocalSearchParams<{ skjold?: string; skjold_error?: string }>();
  useEffect(() => {
    const params = new URLSearchParams();
    if (q.skjold) params.set('skjold', q.skjold);
    if (q.skjold_error) params.set('skjold_error', q.skjold_error);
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
