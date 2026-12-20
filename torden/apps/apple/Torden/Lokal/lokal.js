// Skjold Torden · værlaget i appen når den brukes uten innlogging.
//
// Appen kjører de samme modulene som Torden-serveren (torden/src: hent, kilder, met, varsel, vaer, vaerappen, steder …)
// i JavaScriptCore, og svarer på de samme /api-rutene med den samme JSON-en. Dermed er appen lik med og uten server.
// Kallene går rett fra telefonen til MET Norway og Open-Meteo, med Tordens User-Agent, cache etter Expires,
// If-Modified-Since og høyst fire desimaler (src/hent.js). Stedene og valgene lagres på telefonen.
//
// Verten (TordenLokal.swift, eller torden/test/lokal.test.js i Node) gir objektet __vert:
//   hent(id, url, hoderJson, tidMs)   nettkall; svarer med __hentet(id, status, hoderJson, kropp) eller __hentFeil(id, melding)
//   vent(id, ms)                      tidtaker; svarer med __vekk(id)
//   kilde(navn)                       teksten i en modul (f.eks. «vaer»)
//   les(nøkkel) / skriv(nøkkel, json) små data (stedene, valgene)
//   cacheLes(url) / cacheSkriv(url, json)  cachen for kildene
//   svar(id, status, json)            svaret på __rute: statuskoden og JSON-kroppen
//   logg(tekst), versjon
'use strict';

(function () {
  const g = globalThis;
  const V = g.__vert;

  // ── det Node har og JavaScriptCore mangler ────────────────────────────────
  g.process = g.process || { env: {} };
  let løpenr = 0;
  const venter = new Map();
  g.setTimeout = (f, ms) => { const id = ++løpenr; venter.set(id, f); V.vent(id, Math.max(0, Number(ms) || 0)); return id };
  g.clearTimeout = id => { venter.delete(id) };
  g.__vekk = id => { const f = venter.get(id); venter.delete(id); if (f) f() };
  if (!g.AbortSignal) g.AbortSignal = {};
  g.AbortSignal.timeout = ms => ({ tidMs: ms });

  const nett = new Map();
  g.fetch = (url, o = {}) => new Promise((ok, nei) => {
    const id = ++løpenr;
    nett.set(id, { ok, nei });
    V.hent(id, String(url), JSON.stringify(o.headers || {}), (o.signal && o.signal.tidMs) || 12000);
  });
  g.__hentet = (id, status, hoderJson, kropp) => {
    const p = nett.get(id); nett.delete(id);
    if (!p) return;
    let h = {};
    try { h = JSON.parse(hoderJson || '{}') } catch (e) { /* ingen hoder */ }
    const hoder = {};
    for (const [k, v] of Object.entries(h)) hoder[k.toLowerCase()] = String(v);
    p.ok({ status, ok: status >= 200 && status < 300, headers: { get: k => hoder[String(k).toLowerCase()] ?? null },
      text: async () => String(kropp ?? ''), json: async () => JSON.parse(String(kropp ?? '')) });
  };
  g.__hentFeil = (id, melding) => { const p = nett.get(id); nett.delete(id); if (p) p.nei(new Error(String(melding || 'Nettfeil'))) };

  // ── modulene (CommonJS, som i Node) ───────────────────────────────────────
  const moduler = {};
  const kreve = navn => {
    const n = String(navn).replace(/^\.\//, '').replace(/\.js$/, '');
    if (moduler[n]) return moduler[n].exports;
    const tekst = V.kilde(n);
    if (!tekst) throw new Error(`Fant ikke modulen ${n}.`);
    const module = { exports: {} };
    moduler[n] = module;
    new Function('module', 'exports', 'require', tekst)(module, module.exports, kreve);
    return module.exports;
  };
  g.require = kreve;

  const { lagHenter, rund4 } = kreve('hent');
  const { lagKilder, KREDITERING } = kreve('kilder');
  const { lagSteder, rensSted, stedId } = kreve('steder');
  const { lagVær } = kreve('vaer');
  const { lagVaerappen } = kreve('vaerappen');
  const { lagBad } = kreve('bad');

  class HttpFeil extends Error { constructor(status, melding) { super(melding); this.status = status } }
  const log = t => { try { V.logg(String(t)) } catch (e) { /* ingen logg */ } };
  const nå = () => Date.now();

  // ── lagringen: samme grensesnitt som src/db.js, men for én bruker på telefonen ──
  const les = (k, d) => { try { const v = V.les(k); return v ? JSON.parse(v) : d } catch (e) { return d } };
  const skriv = (k, v) => V.skriv(k, JSON.stringify(v));
  const stedUt = r => r && ({ id: r.id, navn: r.eget_navn || r.navn, stedsnavn: r.navn, egetNavn: r.eget_navn || null, beskrivelse: r.beskrivelse, land: r.land,
    lat: r.lat, lon: r.lon, hoyde: r.hoyde, tz: r.tz, rekke: r.rekke, favoritt: true });
  const rader = () => les('steder', []).slice().sort((a, b) => a.rekke - b.rekke || a.lagt_til - b.lagt_til);
  const store = {
    steder: {
      alle: () => rader().map(stedUt),
      hent: (b, id) => stedUt(rader().find(r => r.id === id)),
      lagre(b, s) {
        const alle = rader();
        const før = alle.find(r => r.id === s.id);
        if (før) Object.assign(før, { navn: s.navn, beskrivelse: s.beskrivelse || '', hoyde: s.hoyde ?? før.hoyde });
        else alle.push({ id: s.id, navn: s.navn, eget_navn: null, beskrivelse: s.beskrivelse || '', land: s.land || '', lat: s.lat, lon: s.lon, hoyde: s.hoyde ?? null,
          tz: s.tz || 'Europe/Oslo', rekke: alle.reduce((m, r) => Math.max(m, r.rekke), -1) + 1, lagt_til: nå() });
        skriv('steder', alle);
        return store.steder.hent(b, s.id);
      },
      endre(b, id, { egetNavn, rekke }) {
        const alle = rader(), r = alle.find(x => x.id === id);
        if (!r) return null;
        if (egetNavn !== undefined) r.eget_navn = String(egetNavn || '').slice(0, 60) || null;
        if (rekke !== undefined) r.rekke = Math.trunc(rekke) || 0;
        skriv('steder', alle);
        return stedUt(r);
      },
      sorter(b, ider) {
        const alle = rader();
        ider.forEach((id, i) => { const r = alle.find(x => x.id === id); if (r) r.rekke = i });
        skriv('steder', alle);
      },
      slett(b, id) { const alle = rader(), ny = alle.filter(r => r.id !== id); skriv('steder', ny); return ny.length < alle.length },
    },
    nylige: {
      alle: () => les('nylige', []).slice(0, 12),
      legg(b, s) { skriv('nylige', [{ ...s, besokt: nå() }, ...les('nylige', []).filter(x => x.id !== s.id)].slice(0, 12)) },
      tøm() { skriv('nylige', []) },
    },
    kv: {
      hent: (b, k, d = null) => { const a = les('kv', {}); return k in a ? a[k] : d },
      sett(b, k, v) { const a = les('kv', {}); if (v === undefined || v === null) delete a[k]; else a[k] = v; skriv('kv', a) },
    },
    cache: {
      hent: url => { try { const r = V.cacheLes(url); return r ? JSON.parse(r) : undefined } catch (e) { return undefined } },
      lagre: (url, r) => V.cacheSkriv(url, JSON.stringify({ kropp: r.kropp, status: r.status ?? 200, utloper: r.utloper, sistEndret: r.sistEndret ?? null, hentet: r.hentet ?? nå() })),
      forleng: (url, utloper) => { const r = store.cache.hent(url); if (r) { r.utloper = utloper; V.cacheSkriv(url, JSON.stringify(r)) } },
    },
  };

  // ── tjenestene, koblet som i src/app.js ───────────────────────────────────
  const henter = lagHenter({ store, log });
  const kilder = lagKilder({ henter, env: {}, log });
  const steder = lagSteder({ henter, nå });
  const vær = lagVær({ kilder, nå, log });
  const bad = lagBad({ henter, nå, log });
  async function fullstendig(s) {
    const r = rensSted(s);
    if (!r) throw new HttpFeil(400, 'Ugyldig sted.');
    if (!r.tz) r.tz = await kilder.tidssone(r.lat, r.lon);
    if (r.hoyde === null && (r.land === 'NO' || r.tz === 'Europe/Oslo')) r.hoyde = await steder.høyde(r.lat, r.lon);
    return r;
  }
  const vaerapp = lagVaerappen({ henter, store, steder, fullstendig, HttpFeil, nå, log });
  const B = 'lokal';

  const gyldigTz = tz => { if (!tz || !/^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/.test(tz)) return false; try { new Intl.DateTimeFormat('nb', { timeZone: tz }); return true } catch (e) { return false } };
  /** URL-objektet vaerappen.rute leser (pathname og searchParams), uten URL-klassen som JavaScriptCore mangler. */
  function lagUrl(sti, q) {
    const m = new Map(Object.entries(q || {}).map(([k, v]) => [k, String(v)]));
    const searchParams = { get: k => (m.has(k) ? m.get(k) : null), has: k => m.has(k), [Symbol.iterator]: () => m[Symbol.iterator](), entries: () => m.entries() };
    return { pathname: sti, searchParams };
  }
  function koordinater(url) {
    const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new HttpFeil(400, 'Ugyldige koordinater.');
    return { lat: rund4(lat), lon: rund4(lon) };
  }
  const tzFra = async (url, k) => { const tz = url.searchParams.get('tz'); return gyldigTz(tz) ? tz : kilder.tidssone(k.lat, k.lon) };

  /** Brukeren på telefonen. Ingen konto: «via: lokal», og valgene (sist valgte sted) ligger i lagringen. */
  const bruker = () => ({ id: B, brukernavn: '', navn: 'Uten innlogging', rolle: 'bruker', epost: '', bilde: '', skjold: false, harPassord: false,
    valg: les('valg', {}), via: 'lokal' });

  async function api(m, p, url, kropp) {
    if (p === '/api/oppstart' && m === 'GET') {
      return { oppsett: false, skjold: false, skjoldOppsett: false, versjon: String(V.versjon || ''), bruker: bruker(), lokal: true,
        kart: { fliser: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', kreditering: KREDITERING.osm }, falsk: false, kreditering: KREDITERING };
    }
    if (p === '/api/meg' && m === 'GET') return { bruker: bruker() };
    if (p === '/api/apps' && m === 'GET') return { cloud_url: null, apps: [] };

    // steder
    if (p === '/api/steder/sok' && m === 'GET') {
      const q = url.searchParams.get('q') || '';
      const verden = url.searchParams.get('verden') === '1';
      return { steder: verden ? await steder.søkVerden(q) : await steder.søk(q), kilde: verden ? 'nominatim' : 'kartverket' };
    }
    if (p === '/api/steder/punkt' && m === 'GET') { const k = koordinater(url); return { sted: await fullstendig(await steder.nærmeste(k.lat, k.lon)) } }
    if (p === '/api/steder/info' && m === 'GET') {
      const k = koordinater(url);
      const tz = await tzFra(url, k);
      let hoyde = tz === 'Europe/Oslo' ? await steder.høyde(k.lat, k.lon) : null;
      if (hoyde === null) { try { hoyde = (await kilder.varsel(k.lat, k.lon)).høyde } catch (e) { /* ingen høyde */ } }
      return { id: stedId(k.lat, k.lon), lat: k.lat, lon: k.lon, tz, hoyde, hoydeKilde: tz === 'Europe/Oslo' && hoyde !== null ? 'Kartverket' : 'MET Norway' };
    }
    if (p === '/api/steder/mine' && m === 'GET') return { steder: store.steder.alle(B) };
    if (p === '/api/steder/mine' && m === 'POST') return { status: 201, data: { sted: store.steder.lagre(B, await fullstendig(kropp)) } };
    if (p === '/api/steder/mine/rekkefolge' && m === 'PUT') {
      store.steder.sorter(B, (Array.isArray(kropp.ider) ? kropp.ider : []).map(String).slice(0, 200));
      return { steder: store.steder.alle(B) };
    }
    if (p === '/api/steder/mine/oversikt' && m === 'GET') {
      const liste = store.steder.alle(B).slice(0, 30);
      return { steder: await Promise.all(liste.map(async s => { try { return { sted: s, ...(await vær.treDager(s)) } } catch (e) { return { sted: s, feil: e.message, dager: [] } } })) };
    }
    let x;
    if ((x = /^\/api\/steder\/mine\/([-\d.,]+)$/.exec(p))) {
      if (m === 'PATCH') {
        const s = store.steder.endre(B, x[1], { egetNavn: kropp.egetNavn });
        if (!s) throw new HttpFeil(404, 'Stedet er ikke i Mine steder.');
        return { sted: s };
      }
      if (m === 'DELETE') { if (!store.steder.slett(B, x[1])) throw new HttpFeil(404, 'Stedet er ikke i Mine steder.'); return { ok: true } }
    }
    if (p === '/api/steder/nylige' && m === 'GET') return { steder: store.nylige.alle(B) };
    if (p === '/api/steder/nylige' && m === 'POST') {
      const s = rensSted(kropp);
      if (!s) throw new HttpFeil(400, 'Ugyldig sted.');
      store.nylige.legg(B, s);
      skriv('valg', { ...les('valg', {}), sisteSted: s });
      return { ok: true };
    }
    if (p === '/api/steder/nylige' && m === 'DELETE') { store.nylige.tøm(B); return { ok: true } }

    // været
    if (p === '/api/vaer' && m === 'GET') { const k = koordinater(url); return vær.oversikt(k.lat, k.lon, await tzFra(url, k)) }
    if (p === '/api/farevarsler' && m === 'GET') { const k = koordinater(url); return { ...await vær.farevarsler(k.lat, k.lon), kreditering: ['met'] } }
    if (p === '/api/bad' && m === 'GET') { const k = koordinater(url); return await bad.vann(k.lat, k.lon) }
    if (p === '/api/nedbor' && m === 'GET') { const k = koordinater(url); return { nedbor: await vær.nedbør(k.lat, k.lon) } }
    if (p === '/api/langtid' && m === 'GET') { const k = koordinater(url); return vær.langtid(k.lat, k.lon, await tzFra(url, k)) }
    if (p === '/api/pollen' && m === 'GET') { const k = koordinater(url); return kilder.pollen(k.lat, k.lon) }
    if (p === '/api/forhold' && m === 'GET') { const k = koordinater(url); return vær.forhold(k.lat, k.lon, await tzFra(url, k)) }
    if (p === '/api/vaerside' && m === 'GET') { const k = koordinater(url); return vær.værside(k.lat, k.lon, await tzFra(url, k)) }
    if (p === '/api/sammenligning/uke' && m === 'GET') { const k = koordinater(url); return vær.ukeSammenligning(k.lat, k.lon, await tzFra(url, k)) }
    if (p === '/api/sammenligning' && m === 'GET') { const k = koordinater(url); return vær.sammenligning(k.lat, k.lon, await tzFra(url, k)) }
    if (p === '/api/kart' && m === 'GET') {
      const t = n => Number(url.searchParams.get(n));
      const boks = { nord: t('nord'), sør: t('sor'), øst: t('ost'), vest: t('vest') };
      if (Object.values(boks).some(v => !Number.isFinite(v)) || boks.nord <= boks.sør || boks.øst <= boks.vest || boks.nord - boks.sør > 30 || boks.øst - boks.vest > 60) throw new HttpFeil(400, 'Ugyldig kartutsnitt.');
      boks.timer = t('timer') || 0;
      return { punkter: await vær.kart(boks), kreditering: ['openmeteo', 'osm'] };
    }

    // værsiden (samme JSON som Skjoldlab, src/vaerappen.js)
    if (p.startsWith('/api/weather/') || p === '/api/me/layout') {
      const r = await vaerapp.rute(m, p, url, B, async () => kropp);
      if (r) return { status: r.status || 200, data: r.data };
    }
    // Innlogging, profil og serveroppsett finnes bare på en Torden-server.
    if (/^\/api\/(logg-inn|logg-ut|oppsett|meg|auth|cloud|admin)/.test(p)) throw new HttpFeil(409, 'Logg inn for å bruke dette.');
    throw new HttpFeil(404, 'Fant ikke');
  }

  /** Svarer på ett kall. Svaret går til verten som statuskode og JSON-tekst. */
  g.__rute = (id, m, sti, qJson, kroppJson) => {
    let q = {}, kropp = {};
    try { q = JSON.parse(qJson || '{}') } catch (e) { /* ingen spørring */ }
    try { const k = JSON.parse(kroppJson || '{}'); kropp = k && typeof k === 'object' ? k : {} } catch (e) { /* tom kropp */ }
    Promise.resolve()
      .then(() => api(String(m).toUpperCase(), sti, lagUrl(sti, q), kropp))
      .then(r => (r && typeof r === 'object' && 'status' in r && 'data' in r && Object.keys(r).length === 2 ? r : { status: 200, data: r }))
      .catch(e => {
        const status = e && Number.isInteger(e.status) && e.status >= 400 ? e.status : 502;
        if (status >= 500) log(`${m} ${sti}: ${e && e.message}`);
        return { status, data: { feil: (e && e.message) || 'Noe gikk galt.' } };
      })
      .then(r => V.svar(id, r.status, JSON.stringify(r.data ?? null)));
  };
})();
