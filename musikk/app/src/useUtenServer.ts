import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { api } from './api';
import { manglerServer } from './utenServer';
import type { Query } from './hooks';

export function useUtenServer(home: Query<unknown>) {
  const { loading, errorStatus, error, reload } = home;
  const harInnhold = home.data !== undefined;
  const [lokal, settLokal] = useState(false);
  useEffect(() => {
    if (!loading) {
      settLokal(manglerServer(errorStatus));
      return;
    }
    // Forrige innhold vises alt: et tregt svar skal ikke bytte ut siden mens du bruker den.
    if (harInnhold) return;
    // Ikke vent på hele tidsfristen ved treg oppstart. Det opprinnelige kallet får fullføre.
    const id = setTimeout(() => settLokal(true), 6000);
    return () => clearTimeout(id);
  }, [loading, errorStatus, harInnhold]);

  const vis = loading ? lokal : manglerServer(errorStatus);
  useFocusEffect(useCallback(() => {
    if (loading || api.demo || api.lokal || (error && !vis)) return;
    let aktiv = true;
    // En reserve kan svare på helsesjekken før den kan levere biblioteket.
    // Bare et vellykket svar på Hjem skal ta oss ut av lokal visning.
    const sjekk = async () => {
      if (AppState.currentState !== 'active') return;
      if (vis || (!(await api.health()) && aktiv)) reload();
    };
    const id = setInterval(sjekk, vis ? 20000 : 45000);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void sjekk(); });
    return () => { aktiv = false; clearInterval(id); sub.remove(); };
  }, [loading, error, vis, reload]));
  return vis;
}
