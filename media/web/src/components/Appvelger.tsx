import { useEffect, useRef } from 'react';
import { request } from '../api/client';
import { lagAppvelgerKnapp, type AppvelgerSvar } from '../skjold/skjold-appvelger.js';

/**
 * Appvelgeren («Skjold-tjenestene»): rutenettknappen i toppfeltet. Samme velger som i Drive og de andre
 * Skjold-programmene (src/skjold/skjold-appvelger.js). Listen kommer fra GET /api/apps.
 */
export function Appvelger() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const knapp = lagAppvelgerKnapp({ klasse: 'topbar__icon', tema: 'mork', hent: () => request<AppvelgerSvar>('/api/apps') });
    ref.current?.append(knapp);
    return () => {
      knapp.lukk();
      knapp.remove();
    };
  }, []);
  return <span ref={ref} className="topbar__appvelger" />;
}
