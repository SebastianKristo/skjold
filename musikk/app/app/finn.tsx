import { useEffect } from 'react';
import { router } from 'expo-router';

// skjoldklang://finn: tilbake fra Skjold Cloud når den har funnet serveren («Logg inn med Skjold» uten adresse).
// Svaret leses i src/api.ts (finnMedSkjold). Kommer appen hit av seg selv (f.eks. på Android), går den tilbake til
// innloggingen, som fortsetter derfra.
export default function Finn() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/login');
  }, []);
  return null;
}
