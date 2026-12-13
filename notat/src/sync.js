import { useEffect, useRef, useState } from 'react';
import { lagSynk } from './synk.mjs';

const AKEY = 'marg:auth';
const loadAuth = () => { try { return JSON.parse(localStorage.getItem(AKEY)) || {}; } catch { return {}; } };
const saveAuth = a => { try { localStorage.setItem(AKEY, JSON.stringify(a)); } catch { /* ignore */ } };
const lager = { les: k => localStorage.getItem(k), skriv: (k, v) => v ? localStorage.setItem(k, v) : localStorage.removeItem(k) };

// klargjor: oppgraderer data fra serveren (nye felt, blokk-id-er), som data fra enheten ved oppstart.
// Selve synken (køen, sammenslåingen og «usendt») ligger i synk.mjs.
export function useSync(data, setData, klargjor = d => d) {
  const [auth, setAuthS] = useState(loadAuth);
  const [status, setStatus] = useState(auth.token ? 'kobler til' : 'lokal');
  // Det siste (ikke en gammel kopi fra da en tidtaker eller et intervall ble laget)
  const dataRef = useRef(data), authRef = useRef(auth), klarRef = useRef(klargjor), first = useRef(true);
  dataRef.current = data; klarRef.current = klargjor;
  const base = data.server.replace(/\/$/, '');
  const baseRef = useRef(base); baseRef.current = base;
  const setAuth = a => { authRef.current = a; setAuthS(a); saveAuth(a); };
  const api = (path, opt = {}) => fetch(baseRef.current + path, { ...opt, headers: { 'Content-Type': 'application/json', ...(authRef.current.token ? { Authorization: 'Bearer ' + authRef.current.token } : {}), ...opt.headers } });

  const synk = useRef(null);
  if (!synk.current) synk.current = lagSynk({
    api, lager, data: () => dataRef.current, auth: () => authRef.current, settAuth: setAuth, status: setStatus,
    settData: f => setData(x => { const n = f(x); dataRef.current = n; return n; }), klargjor: d => klarRef.current(d)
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
    s.endring(data);
  }, [data]);
  useEffect(() => () => s.stopp(), []);

  const login = async (email, password, register, code) => {
    const r = await fetch(base + (register ? '/api/register' : '/api/login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Fikk ikke kontakt med serveren'), { needTotp: !!j.need_totp });
    s.nyInnlogging(); setAuth({ token: j.token, email, version: 0 });
  };
  const useToken = (token, email) => { s.nyInnlogging(); setAuth({ token, email, version: 0 }); };
  const logout = () => { api('/api/logout', { method: 'POST' }).catch(() => {}); setAuth({}); setStatus('lokal'); };

  return { auth, status, login, logout, useToken, authHeader: auth.token ? { Authorization: 'Bearer ' + auth.token } : {} };
}
