// Synk av arbeidsområdet mot serveren (PUT/GET /api/workspace), uten React, så det kan testes (test/synk.test.mjs).
//
// Reglene, så ingenting du skriver går tapt:
// - Hver endring får et løpenummer (endret). Serveren har fått alt til og med «sendt». Er endret > sendt, er det noe usendt.
// - Bare én PUT om gangen. Kommer en endring mens en PUT er på vei, sendes en ny PUT med det siste når den første er ferdig.
//   (Før ble den siste endringen hoppet over, og «usendt» ble nullstilt av PUT-en som allerede var på vei.)
// - Data fra serveren slås sammen med det siste du har skrevet (ikke med en gammel kopi), og erstatter aldri noe usendt.
// - «Usendt» huskes på enheten (marg:usynket), så det sendes neste gang appen starter, også om appen ble lukket først.
// - Når appen legges bort (iPhone: hjem-knappen, appbytteren), sendes det usendte med en gang.
// - Henting og lagring går aldri samtidig. Før kunne en henting som startet før en lagring, svare etter den. Da fikk
//   appen en eldre versjon tilbake, neste lagring fikk 409, og en eldre kopi ble slått sammen med det du skrev.

const strip = ({ server, ...d }) => d;
const uniq = a => [...new Set(a)];
// Per side vinner den sist endrede versjonen (p.t); ved likt tidspunkt vinner serveren.
export const mergePages = (l = {}, r = {}) => { const o = { ...l }; for (const [id, p] of Object.entries(r)) if (!o[id] || (p.t || 0) >= (o[id].t || 0)) o[id] = p; return o; };
export const merge = (local, remote = {}) => ({ ...local, pages: mergePages(local.pages, remote.pages), rows: local.rows || remote.rows || [], recent: uniq([...(local.recent || []), ...(remote.recent || [])]), priv: uniq([...(local.priv || []), ...(remote.priv || [])]) });

// Data fra serveren når ingenting er usendt: serverens kopi, men en side du har endret senere enn serverens kopi
// (tekst en eldre app-versjon ikke fikk sendt), beholdes. Gir [data, beholdt].
export const tilServer = (lokal = {}, remote = {}) => {
  const pages = { ...(remote.pages || {}) }; let beholdt = 0;
  for (const [id, p] of Object.entries(lokal.pages || {})) if (p && pages[id] && (p.t || 0) > (pages[id].t || 0)) { pages[id] = p; beholdt++; }
  return [{ ...remote, pages }, beholdt];
};

export const USYNKET = 'marg:usynket';
export const VENT_MS = 1200;
const byteLengde = tekst => new TextEncoder().encode(tekst).byteLength;

// api(path, opt) → fetch-svar. data() → det appen viser nå. settData(f) → som React sin setData (f får forrige verdi).
// auth() / settAuth(a) → { token, email, version }. status(s): 'lagrer', 'synket', 'frakoblet', 'logget ut'.
// lager: { les(k), skriv(k, v) } (localStorage). klargjor: oppgraderer data fra serveren.
export function lagSynk({ api, data, settData, auth, settAuth, status = () => {}, lager, klargjor = d => d, vent = VENT_MS, tid = { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: t => clearTimeout(t) } }) {
  let stoppet = false, endret = 0, sendt = 0, opptatt = false, henter = false, igjen = false, timer = null, fraServer = null;
  // Fokus og manuell oppdatering kan komme midt i en lagring. Vent på
  // svaret før vi henter, og del én ventende henting mellom alle som spør.
  let ventende = null, frigjør = null, sisteOk = false;
  const ledig = () => {
    if (stoppet || (!opptatt && !henter)) { frigjør?.(); frigjør = null; }
  };
  const merkUsendt = on => { try { lager?.skriv(USYNKET, on ? '1' : ''); } catch { /* full lagring */ } };
  // Usendt fra forrige gang appen var åpen
  try { if (lager?.les(USYNKET) === '1') endret = 1; } catch { /* ingen lagring */ }
  const usendt = () => endret > sendt;
  const nyVersjon = v => settAuth({ ...auth(), version: v });
  // Data fra serveren som skal vises. Merket, så det ikke regnes som en endring du har gjort.
  const vis = f => settData(x => { const n = { ...f(x), server: x.server }; fraServer = n; return n; });

  const push = async ({ holdIgang = false } = {}) => {
    if (stoppet || !auth().token) return;
    if (opptatt || henter) { igjen = true; return; }
    tid.clearTimeout(timer); timer = null;
    opptatt = true; igjen = false;
    const nr = endret;
    try {
      let d = data();
      const body = v => JSON.stringify({ baseVersion: v, data: strip(d) });
      let b = body(auth().version || 0);
      // keepalive: PUT-en fullføres selv om appen legges bort (bare for små forespørsler, grensen er 64 kB)
      const put = b => api('/api/workspace', { method: 'PUT', body: b, ...(holdIgang && byteLengde(b) < 60000 ? { keepalive: true } : {}) });
      let r = await put(b); if (stoppet) return;
      if (r.status === 409) {
        // Noen andre (en annen enhet) har lagret i mellomtiden: slå sammen med det siste du har skrevet
        const remote = await r.json(); if (stoppet) return;
        const rd = klargjor(remote.data || { pages: {} });
        d = merge(data(), rd);
        vis(x => merge(x, rd));
        b = body(remote.version); r = await put(b); if (stoppet) return;
      }
      if (r.status === 401) { settAuth({}); status('logget ut'); return; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const { version } = await r.json(); if (stoppet) return;
      sisteOk = true;
      nyVersjon(version);
      if (nr > sendt) sendt = nr;
      if (usendt()) { status('lagrer'); igjen = true; } else { merkUsendt(false); status('synket'); }
    } catch {
      sisteOk = false;
      if (!stoppet) status('frakoblet');
      igjen = false;   // prøves igjen ved neste endring, hvert 15. sekund og når appen kommer frem igjen
    } finally {
      opptatt = false;
      ledig();
      if (!stoppet && igjen) { igjen = false; planlegg(0); }
    }
  };

  const planlegg = (ms = vent) => { tid.clearTimeout(timer); timer = tid.setTimeout(() => { timer = null; push(); }, ms); };

  const pull = async () => {
    if (stoppet || !auth().token || opptatt || henter) return;
    henter = true;
    try { return await hent(); } finally {
      henter = false;
      ledig();
      if (!stoppet && igjen && !opptatt) { igjen = false; planlegg(0); }
    }
  };
  // Lagringen som hentingen ber om, starter først når hentingen er ferdig
  const etterHent = () => { henter = false; return push(); };
  const hent = async () => {
    const nr = endret;
    try {
      const r = await api('/api/workspace'); if (stoppet) return;
      if (r.status === 401) { settAuth({}); status('logget ut'); return; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const w = await r.json(); if (stoppet) return;
      if (!w.data) { endret++; return etterHent(); }
      if (w.version !== auth().version) {
        const rd = klargjor(w.data);
        if (usendt() || endret !== nr) {
          // Du har skrevet noe som ikke er sendt: behold det, og send det sammenslåtte
          vis(x => merge(x, rd));
          nyVersjon(w.version);
          endret++; return etterHent();
        }
        const beholdt = tilServer(data(), rd)[1];
        // Slås sammen med det appen viser nå (x), ikke med en kopi som kan være eldre
        vis(x => tilServer(x, rd)[0]);
        nyVersjon(w.version);
        if (beholdt) { endret++; merkUsendt(true); return etterHent(); }
      }
      // Usendt fra før (f.eks. fra forrige gang appen var åpen): send det nå. Det gjelder også tekst en eldre
      // app-versjon ikke fikk sendt (siden på enheten er nyere enn serverens kopi, uten at noe er merket usendt).
      else if (!usendt() && tilServer(data(), klargjor(w.data))[1]) { endret++; merkUsendt(true); }
      if (usendt()) return etterHent();
      sisteOk = true;
      status('synket');
    } catch { sisteOk = false; if (!stoppet) status('frakoblet'); }
  };

  const oppdater = () => {
    if (ventende) return ventende;
    ventende = (async () => {
      while (!stoppet && (opptatt || henter)) await new Promise(ok => { frigjør = ok; });
      if (stoppet || !auth().token) return false;
      sisteOk = false;
      await pull();
      return !stoppet && sisteOk && !usendt();
    })().finally(() => { ventende = null; });
    return ventende;
  };

  return {
    // Kalles når data er endret (useEffect på data). Endringer som kom fra serveren, regnes ikke.
    endring(d) {
      if (d === fraServer) { fraServer = null; return; }
      endret++; merkUsendt(true);
      if (!auth().token) return;
      status('lagrer'); planlegg();
    },
    // Hvert 15. sekund: send det usendte, ellers hent det nye
    tikk() { if (opptatt || henter) return; return usendt() ? push() : pull(); },
    // Appen legges bort eller lukkes: send med en gang
    send() { if (usendt()) return push({ holdIgang: true }); },
    pull, push, oppdater,
    usendt,
    stopp() { stoppet = true; ledig(); tid.clearTimeout(timer); timer = null; }
  };
}
