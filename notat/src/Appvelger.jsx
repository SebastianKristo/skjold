import { useEffect, useRef } from 'react';
import { api, openExternal } from './api.js';
import { lagAppvelgerKnapp } from './skjold-appvelger.js';

// Appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre. Samme velger som i Drive og de andre
// Skjold-programmene (skjold-appvelger.js). Listen kommer fra serveren (GET /api/apps).
// Web åpner tjenesten i samme fane; appene (Capacitor og Electron) åpner den i nettleseren.
const iApp = () => !!window.Capacitor?.isNativePlatform?.() || /Electron/.test(navigator.userAgent);
const tema = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'light' ? 'lys' : t === 'dark' ? 'mork' : 'auto';
};

export default function Appvelger() {
  const ref = useRef(null);
  useEffect(() => {
    const knapp = lagAppvelgerKnapp({
      klasse: 'nodrag notat-appvelger',
      tema,
      hent: () => api('/api/apps'),
      åpne: a => { if (a.her) return; if (iApp()) openExternal(a.url); else location.assign(a.url); },
      fot: 'Logg inn på Skjold Notat-serveren og koble den til Skjold Cloud for å åpne de andre tjenestene herfra.',
    });
    ref.current?.append(knapp);
    return () => { knapp.lukk(); knapp.remove(); };
  }, []);
  return <span ref={ref} style={{ display: 'contents' }} />;
}
