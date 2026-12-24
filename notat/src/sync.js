import { useEffect, useRef, useState } from 'react';
import { lagSynk, USYNKET } from './synk.mjs';

import { lyttTilSynk, synkKall } from './oppdater.mjs';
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
  function credentials(a){
    if(!a.token)return {};
    return a.token.startsWith('studio:')?window.studioDevice.headers(baseRef.current):{Authorization:'Bearer '+a.token};
  }
  const api = (path, opt = {}) => fetch(baseRef.current + path, { ...opt, credentials:'omit', redirect:'error', headers: { 'Content-Type': 'application/json', ...credentials(authRef.current), ...opt.headers } });

  const synk = useRef(null);
  if (!synk.current) synk.current = lagSynk({
    api: (sti, valg) => synkKall(api, sti, valg), lager, data: () => dataRef.current, auth: () => authRef.current, settAuth: setAuth, status: setStatus,
    // En ny PUT etter sammenslåing må lese de ferdig oppdaterte sidene.
    settData: f => flushSync(() => setData(f)), klargjor: d => klarRef.current(d)
  });
  const s = synk.current;

  const lesFelt = () => flushSync(() => document.activeElement?.dispatchEvent(new Event('notat-lagre')));
  const oppdater = () => {
    lesFelt();
    return s.oppdater();
  };
  useEffect(() => {
    if (!auth.token) return;
    s.pull();
    let slutt = false, håndtak, sist = 0;
    const frem = () => {
      if (slutt || Date.now() - sist < 300) return;
      sist = Date.now();
      oppdater();
      window.dispatchEvent(new Event('notat-oppdater-delte'));
    };
    const bort = () => {
      if (slutt) return;
      sist = 0;
      lesFelt();
      s.send();
      window.dispatchEvent(new Event('notat-lagre-delte'));
    };
    const fjern = lyttTilSynk(window, document, frem, bort);
    if (window.Capacitor?.isNativePlatform?.()) {
      import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', ({ isActive }) => isActive ? frem() : bort()))
        .then(h => { if (slutt) h.remove(); else håndtak = h; }).catch(() => {});
    }
    const i = setInterval(() => {
      if (!document.hidden) { lesFelt(); s.tikk(); }
    }, 15000);
    return () => { slutt = true; fjern(); håndtak?.remove(); clearInterval(i); };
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
    catch { throw Object.assign(new Error('Kan ikke åpne lokale notater. Kopien er beholdt.'), { kode: 'lagring-feilet' }); }
    // Unngå å vise eller sende eksempelsider over et eksisterende arbeidsområde.
    if (!område.data) {
      const w = await hent('/api/workspace');
      if (w.data) { område.data = w.data; ny.version = w.version; }
    }
    if (!aktiv.current) return;
    // Lagre versjonen først når kopien på enheten er oppdatert.
    try { localStorage.setItem(AUTH, JSON.stringify({ ...ny, version: 0 })); }
    catch { throw Object.assign(new Error('Kunne ikke lagre innloggingen. Sjekk ledig plass på enheten.'), { kode: 'lagring-feilet' }); }
    aktiv.current = false;
    bytt({ ...område, auth: ny, server });
  };
  const logout = (byttServer = false) => {
    if(authRef.current.token?.startsWith('studio:'))window.studioDevice.logout();
    else api('/api/logout', { method: 'POST' }).catch(() => {});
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
  return { auth, status, oppdater, login, logout, useToken, prøvLagring, authHeader: credentials(auth) };
}
