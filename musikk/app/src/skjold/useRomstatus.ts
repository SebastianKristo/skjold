import { useCallback, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { enhet, type EnhetRad } from './enheter';
import { tolkStatus, type EnhetStatus } from './logikk';
import { romstrom, sammeKort, statusmelding } from './romstatus';

function folg(vert: string, vis: (s: EnhetStatus) => void) {
  const strom = romstrom(() => enhet.status(vert, 2200), vis);
  let ws: WebSocket | undefined;
  let sist = 0, proevIgjen = 0;
  function koble() {
    if (Platform.OS === 'web' || ws || Date.now() < proevIgjen) return;
    proevIgjen = Date.now() + 15000;
    try {
      const kanal = new WebSocket('ws://' + vert + '/api/ws');
      ws = kanal;
      kanal.onmessage = e => {
        if (ws !== kanal || typeof e.data !== 'string') return;
        try {
          const s = statusmelding(JSON.parse(e.data));
          if (s) { sist = Date.now(); strom.motta(tolkStatus(s, vert)); }
        } catch { /* Ignorer meldinger fra annen fastvare. */ }
      };
      kanal.onclose = () => { if (ws === kanal) { ws = undefined; sist = 0; } };
      kanal.onerror = () => { if (ws === kanal) kanal.close(); };
    } catch { /* Bruk vanlig statuskall når WebSocket ikke er tilgjengelig. */ }
  }
  koble();
  void strom.les();
  const id = setInterval(() => {
    koble();
    // Stille forbindelse eller eldre fastvare. Hvert rom oppdateres uavhengig.
    if (Date.now() - sist > 1800) void strom.les();
  }, 1200);
  return {
    svar(data: unknown) {
      const s = statusmelding(data);
      if (s) strom.motta(tolkStatus(s, vert));
      else void strom.les();
    },
    stopp() {
      strom.stopp();
      clearInterval(id);
      const kanal = ws;
      ws = undefined;
      kanal?.close();
    },
  };
}

export function useRomstatus(rader: EnhetRad[]) {
  const [live, sett] = useState<Record<string, EnhetStatus>>({});
  const kanaler = useRef(new Map<string, ReturnType<typeof folg>>());
  const adresser = JSON.stringify(rader.filter(r => r.status).map(r => r.vert).sort());
  useFocusEffect(useCallback(() => {
    const stopp = () => {
      kanaler.current.forEach(k => k.stopp());
      kanaler.current.clear();
    };
    function start() {
      stopp();
      sett({});
      for (const vert of new Set<string>(JSON.parse(adresser))) {
        kanaler.current.set(vert, folg(vert, st => {
          sett(gammel => sammeKort(gammel[vert], st) ? gammel : { ...gammel, [vert]: st });
        }));
      }
    }
    if (AppState.currentState !== 'background') start();
    const lytter = AppState.addEventListener('change', tilstand => {
      if (tilstand === 'active') start();
      else if (tilstand === 'background') stopp();
    });
    return () => { lytter.remove(); stopp(); };
  }, [adresser]));

  const send = useCallback(async (vert: string, sti: string, body: unknown, ms?: number) => {
    const kanal = kanaler.current.get(vert);
    const data = await enhet.send(vert, sti, body, ms);
    if (kanal && kanaler.current.get(vert) === kanal) kanal.svar(data);
    return data;
  }, []);
  const rom = rader.map(r => {
    const st = live[r.vert];
    if (!r.status || !st || (r.status.id && r.status.id !== st.id)) return r;
    return { ...r, status: st, navn: st.navn };
  });
  return { rom, send };
}
