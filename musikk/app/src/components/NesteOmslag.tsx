import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { usePlayerValue } from '../player';
import { api } from '../api';
import { offline } from '../offline';
import { nesteOmslag } from '../omslagsminne';
import { tomOmslag, varmOmslag } from '../omslagslast';

export function NesteOmslag() {
  const [synlig, settSynlig] = useState(AppState.currentState !== 'background');
  const id = usePlayerValue(nesteOmslag);
  const spiller = usePlayerValue(s => s.playing && !s.buffering);
  const { token, serverUrl, loggedIn, demo } = api;
  useEffect(() => {
    const varsel = AppState.addEventListener('memoryWarning', tomOmslag);
    const tilstand = AppState.addEventListener('change', s => {
      settSynlig(s !== 'background');
      if (s === 'background') tomOmslag();
    });
    // Nettleseren har ikke varsel om lite minne, og gir ingen lytter tilbake.
    return () => { varsel?.remove(); tilstand.remove(); tomOmslag(); };
  }, [token, serverUrl, loggedIn, demo]);
  useEffect(() => {
    if (!synlig || !id || !spiller || !loggedIn) return;
    // Unngå å hente hele køen når brukeren hopper raskt mellom sanger.
    const timer = setTimeout(() => {
      if (AppState.currentState === 'background' || api.token !== token) return;
      const lokal = offline.localCover(id);
      const stor = lokal ?? api.coverUrl(id, 600);
      const liten = lokal ?? api.coverUrl(id, 300);
      if (stor) void varmOmslag(stor);
      if (liten && liten !== stor) void varmOmslag(liten);
    }, 350);
    return () => clearTimeout(timer);
  }, [synlig, id, spiller, token, serverUrl, loggedIn, demo]);
  return null;
}
