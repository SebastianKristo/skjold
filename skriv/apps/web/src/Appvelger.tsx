import React, { useEffect, useRef } from 'react';
import { api, isDesktop } from './api';
import { lagAppvelgerKnapp, type AppvelgerSvar } from './skjold-appvelger.js';

// Appvelgeren («Skjold-tjenestene»): rutenettknappen ved profilbildet. Samme velger som i Drive og de andre
// Skjold-programmene (skjold-appvelger.js). Listen kommer fra serveren (GET /api/apps).
// I malene: <sk-appvelger />. Web åpner tjenesten i samme fane; appene (Tauri og Capacitor) i nettleseren.
const tema = () => (document.querySelector('[data-theme]')?.getAttribute('data-theme') === 'dark' ? 'mork' : 'lys');

export function Appvelger() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const knapp = lagAppvelgerKnapp({
      klasse: 'skriv-appvelger',
      tema,
      hent: () => api<AppvelgerSvar>('GET', '/api/apps'),
      åpne: (a) => {
        if (a.her || !a.url) return;
        if (isDesktop()) window.open(a.url, '_blank');
        else location.assign(a.url);
      },
    });
    ref.current?.append(knapp);
    return () => {
      knapp.lukk();
      knapp.remove();
    };
  }, []);
  return <span ref={ref} style={{ display: 'contents' }} />;
}
