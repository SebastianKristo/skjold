import { useEffect, useRef } from 'react';
import { api, openExternal } from './api.js';
import { lagAppvelgerKnapp, åpneSkjoldApp } from './skjold-appvelger.js';

// Appvelgeren («Skjold-tjenestene»): rutenettknappen øverst til høyre. Samme velger som i Drive og de andre
// Skjold-programmene (skjold-appvelger.js). Listen kommer fra serveren (GET /api/apps).
// Web åpner tjenesten i samme fane. På iPhone, iPad og Android (Capacitor) åpnes Skjold-appen hvis den er installert,
// ellers nettsiden (åpneSkjoldApp). Mac-appen (Electron) åpner tjenesten i nettleseren.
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
      åpne: a => { if (a.her) return; åpneSkjoldApp(a, url => (iApp() ? openExternal(url) : location.assign(url))); },
      fot: 'Logg inn på Skjold Notat-serveren og koble den til Skjold Cloud for å åpne de andre tjenestene herfra.',
    });
    ref.current?.append(knapp);
    return () => { knapp.lukk(); knapp.remove(); };
  }, []);
  return <span ref={ref} style={{ display: 'contents' }} />;
}
