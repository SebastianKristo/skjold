import { useEffect, useRef, useState } from 'react';
import { lagSynk, USYNKET } from './synk.mjs';

import { flushSync } from 'react-dom';
import { AUTH, kontoId, lesOmråde, sammeØkt } from './kontolager.mjs';

// klargjor: oppgraderer data fra serveren (nye felt, blokk-id-er), som data fra enheten ved oppstart.
// Selve synken (køen, sammenslåingen og «usendt») ligger i synk.mjs.
export function useSync(data, setData, økt, bytt, varsle, klargjor = d => d) {
  const [auth, setAuthS] = useState(økt.auth);
  const [status, setStatus] = useState(auth.token ? 'kobler til' : 'lokal');
  // Det siste (ikke en gammel kopi fra da en tidtaker eller et intervall ble laget)
  const dataRef = useRef(data), authRef = useRef(auth), klarRef = useRef(klargjor), first = useRef(true);
  dataRef.current = data; klarRef.current = klargjor;
  const base = data.server.replace(/\/$/, '');
  const baseRef = useRef(base); baseRef.current = base;
  const aktiv = useRef(true);
  const avslutt = (server = baseRef.current) => {
    if (!aktiv.current) return;
    aktiv.current = false;
    synk.current.stopp();
    try {
      if (sammeØkt(localStorage, authRef.current.token)) localStorage.removeItem(AUTH);
    } catch { varsle(); }
    authRef.current = {};
    bytt({ auth: {}, server });
  };
  const setAuth = a => {
    if (!aktiv.current) return;
    if (!a.token) return avslutt();
    authRef.current = a;
    setAuthS(a);
    try {
      if (sammeØkt(localStorage, a.token)) localStorage.setItem(AUTH, JSON.stringify(a));
    } catch { varsle(); }
  };
  const lager = {
    les: k => auth.token ? localStorage.getItem(økt.nøkkel(k)) : null,
    skriv: (k, v) => {
      if (!aktiv.current || !auth.token) return;
      try {
        if (v) localStorage.setItem(økt.nøkkel(k), v);
        else localStorage.removeItem(økt.nøkkel(k));
      } catch { varsle(); }
    }
  };
  const api = (path, opt = {}) => fetch(baseRef.current + path, { ...opt, headers: { 'Content-Type': 'application/json', ...(authRef.current.token ? { Authorization: 'Bearer ' + authRef.current.token } : {}), ...opt.headers } });

  const synk = useRef(null);
  if (!synk.current) synk.current = lagSynk({
    api, lager, data: () => dataRef.current, auth: () => authRef.current, settAuth: setAuth, status: setStatus,
    // En ny PUT etter sammenslåing må lese de ferdig oppdaterte sidene.
    settData: f => flushSync(() => setData(f)), klargjor: d => klarRef.current(d)
  });
  const s = synk.current;

  useEffect(() => {
    if (!auth.token) return;
    s.pull();
    const i = setInterval(() => s.tikk(), 30000);
    // iPhone/iPad/Android: når appen legges bort sendes det usendte med en gang, og når den kommer frem igjen hentes det nye
    const synlig = () => { if (document.visibilityState === 'hidden') s.send(); else s.tikk(); };
    const borte = () => s.send();
    document.addEventListener('visibilitychange', synlig); window.addEventListener('pagehide', borte);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', synlig); window.removeEventListener('pagehide', borte); };
  }, [auth.token, base]);
  useEffect(() => {
    if (first.current) { first.current = false; return; }   // data fra enheten ved oppstart er ingen endring
    if (auth.token) s.endring(data);
  }, [data]);
  useEffect(() => {
    const endret = e => {
      if (auth.token && (e.key === AUTH || e.key === null) && !sammeØkt(localStorage, auth.token)) avslutt();
    };
    window.addEventListener('storage', endret);
    return () => { aktiv.current = false; s.stopp(); window.removeEventListener('storage', endret); };
  }, []);

  const login = async (email, password, register, code) => {
    const r = await fetch(base + (register ? '/api/register' : '/api/login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Fikk ikke kontakt med serveren'), { needTotp: !!j.need_totp });
    await useToken(j.token, j.email || email, base);
  };
  const useToken = async (token, email, server = baseRef.current) => {
    const hent = async path => {
      const r = await fetch(server + path, { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('Kunne ikke hente kontoen og notatene. Prøv igjen.');
      return r.json();
    };
    const person = await hent('/api/me');
    const ny = { token, email: person.email || email, konto: kontoId(server, person), server, version: 0 };
    let område;
    try { område = lesOmråde(localStorage, ny); }
    catch { throw new Error('Kan ikke åpne lokale notater. Kopien er beholdt.'); }
    // Unngå å vise eller sende eksempelsider over et eksisterende arbeidsområde.
    if (!område.data) {
      const w = await hent('/api/workspace');
      if (w.data) { område.data = w.data; ny.version = w.version; }
    }
    if (!aktiv.current) return;
    // Lagre versjonen først når kopien på enheten er oppdatert.
    try { localStorage.setItem(AUTH, JSON.stringify({ ...ny, version: 0 })); }
    catch { throw new Error('Kunne ikke lagre innloggingen. Sjekk ledig plass på enheten.'); }
    aktiv.current = false;
    bytt({ ...område, auth: ny, server });
  };
  const logout = (byttServer = false) => {
    api('/api/logout', { method: 'POST' }).catch(() => {});
    avslutt(byttServer === true ? '' : baseRef.current);
  };

  const prøvLagring = () => {
    try {
      if (!aktiv.current || !sammeØkt(localStorage, auth.token)) return false;
      localStorage.setItem(AUTH, JSON.stringify(authRef.current));
      const k = økt.nøkkel(USYNKET);
      if (s.usendt()) localStorage.setItem(k, '1');
      else localStorage.removeItem(k);
      return true;
    } catch { return false; }
  };
  return { auth, status, login, logout, useToken, prøvLagring, authHeader: auth.token ? { Authorization: 'Bearer ' + auth.token } : {} };
}
