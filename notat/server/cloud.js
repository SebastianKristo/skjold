import crypto from 'node:crypto';
import fs from 'node:fs';

// Skjold Cloud: statusside, varsler, oppdateringer og felles utlogging.
// Kontrakten står i skjold/sky/README.md i pult-forsterker («Statusside», «Varslingssenter», «Oppdateringer med ett trykk»
// og «Felles utlogging»). Selve koblingen (nøkkel, tunnel, medlemmer) ligger i skjold.js.
// Uten kobling til Skjold Cloud skjer ingenting her: hjerteslag, varsler og kommandoer krever en kobling.

export const HJERTESLAG_MS = 4 * 60 * 1000;            // Cloud regner tjenesten som nede etter 10 min uten hjerteslag
const OPPDATERING_MS = 30 * 60 * 1000;                  // git fetch hos updater høyst hver halvtime
const TIME = 60 * 60 * 1000, DOGN = 24 * TIME;
export const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

// Stiene for «Logg inn med Skjold» og utloggingen (collab.js og index.js).
export const STIER = {
  initiate: '/api/auth/skjold/initiate',
  backchannel: '/api/auth/skjold/backchannel-logout',
  frontchannel: '/api/auth/skjold/frontchannel-logout'
};
// Adressene Cloud får i pair/auto og hjerteslaget. Uten base sendes ingenting.
export function oidcAdresser(base) {
  base = String(base || '').replace(/\/$/, '');
  if (!base) return undefined;
  return {
    backchannel_logout_uri: base + STIER.backchannel,
    frontchannel_logout_uri: base + STIER.frontchannel,
    post_logout_redirect_uris: [base + '/'],
    initiate_login_uri: base + STIER.initiate
  };
}

const lesJson = async (store, k, standard) => { try { return JSON.parse((await store.get(k)) || 'null') ?? standard; } catch { return standard; } };

// ---------- Helse: disk og siste backup ----------
// mapper: [{navn, sti}]. Mapper på samme disk telles én gang.
export function lagHelse({ mapper, backupSist, statfs = p => fs.promises.statfs(p) }) {
  return async () => {
    const disk = [], sett = new Set();
    for (const { navn, sti } of mapper) {
      try {
        const s = await statfs(sti), total = Number(s.blocks) * Number(s.bsize);
        if (!total) continue;
        const id = `${s.blocks}:${s.bsize}:${s.bfree}`;
        if (sett.has(id)) continue; sett.add(id);
        disk.push({ navn, brukt: (Number(s.blocks) - Number(s.bfree)) * Number(s.bsize), total });
      } catch { /* mappen finnes ikke her */ }
    }
    const helse = { disk: disk.slice(0, 10) };
    const b = backupSist ? await backupSist().catch(() => undefined) : undefined;
    if (b !== undefined) helse.backup_sist = b;
    return helse;
  };
}

// ---------- Oppdateringer via updater-tjenesten (git pull + docker compose) ----------
// Versjonen er versjonen i package.json pluss antall commits (1.0.0.812), så Cloud kan sammenligne den som tall.
// Rull tilbake finnes ikke i updater, så kan_rulle_tilbake er alltid false.
export function lagOppdaterer({ url, versjon, store, fetch = globalThis.fetch, now = Date.now, ventMs = 10000, maksMs = 30 * 60 * 1000, ferdig = () => {}, log = console }) {
  let cache = null, cacheT = 0, folger = null;
  const hent = async (sti, opt = {}) => {
    const r = await fetch(url.replace(/\/$/, '') + sti, { ...opt, signal: AbortSignal.timeout(30000) });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };
  // Også et manglende svar huskes en halvtime, så hjerteslaget ikke venter på en updater som ikke finnes.
  async function status(fersk = false) {
    if (!fersk && cacheT && now() - cacheT < OPPDATERING_MS) return cache;
    cacheT = now();
    try {
      const { json } = await hent('/status');
      if (json.error || !Number.isFinite(json.count)) { cache = null; return null; }
      cache = json;
      await store.set('cloud_commits', String(json.count));
      return cache;
    } catch { cache = null; return null; }
  }
  const navn = n => Number.isFinite(+n) && n !== null && n !== '' ? `${versjon}.${n}` : versjon;
  async function gjeldende() { const s = await status(); return navn(s ? s.count : await store.get('cloud_commits')); }
  async function felt() {
    const s = await status();
    if (!s) return undefined;
    return { siste_versjon: navn(Number.isFinite(s.upcount) ? s.upcount : s.count), kan_oppdatere: true, kan_rulle_tilbake: false };
  }

  // Starter oppdateringen. id er kommando-id-en fra Cloud (null når den startes fra appen).
  // Ventende oppdatering lagres først, fordi api-tjenesten startes på nytt underveis.
  async function start(id = null) {
    const t = now();
    await store.set('cloud_oppdatering', JSON.stringify({ id, t }));
    const r = await hent('/update', { method: 'POST' }).catch(() => null);
    if (!r || (r.status !== 202 && r.status !== 409)) { await store.del('cloud_oppdatering'); throw new Error('Oppdateringstjenesten svarer ikke'); }
    void folg();
    return { omstart: true };
  }
  // Venter til updater er ferdig (også etter en omstart) og melder resultatet.
  function folg() {
    if (folger) return folger;
    folger = (async () => {
      const p = await lesJson(store, 'cloud_oppdatering', null);
      if (!p) return null;
      let res = null;
      while (!res) {
        const s = await hent('/status').then(r => r.json).catch(() => null);
        const job = s?.job;
        if (job && !job.running && job.finished && Date.parse(job.finished) >= p.t - 1000) {
          cache = null; cacheT = 0;
          res = job.ok ? { ok: true, versjon: Number.isFinite(s.count) ? navn(s.count) : undefined } : { ok: false, melding: String(job.log || '').trim().split('\n').slice(-1)[0] || 'Oppdateringen feilet' };
        } else if (now() - p.t > maksMs) res = { ok: false, melding: 'Fikk ikke svar fra oppdateringstjenesten' };
        else await new Promise(r => setTimeout(r, ventMs).unref?.());
      }
      await store.del('cloud_oppdatering');
      try { await ferdig(p, res); } catch (e) { log.warn('Skjold Cloud: fikk ikke meldt oppdateringen:', e.message); }
      return res;
    })().finally(() => { folger = null; });
    return folger;
  }
  // Startet fra appen (POST /api/server/update): bare følg med og meld resultatet.
  async function startet() { await store.set('cloud_oppdatering', JSON.stringify({ id: null, t: now() })); void folg(); }
  return { status, gjeldende, felt, start, startet, folg };
}

// ---------- Kommandoer fra Cloud (svaret på hjerteslaget) ----------
// Hver kommando-id kjøres bare én gang, også etter omstart (de siste 50 lagres).
export function lagKommandoer({ store, meld, utfor, log = console }) {
  let sett = null;
  const kjorer = new Set();
  const last = async () => { if (!sett) sett = new Set(await lesJson(store, 'cloud_kommandoer', [])); return sett; };
  async function handter(k) {
    const s = await last();
    if (!k?.id || s.has(k.id) || kjorer.has(k.id)) return false;
    kjorer.add(k.id); s.add(k.id);
    await store.set('cloud_kommandoer', JSON.stringify([...s].slice(-50)));
    try {
      await meld(k.id, { status: 'startet' }).catch(() => {});
      const r = (await utfor(k)) || {};
      if (!r.omstart) await meld(k.id, { status: 'ok', versjon: r.versjon || undefined, melding: r.melding || undefined });
    } catch (e) {
      log.warn('Skjold Cloud: kommandoen feilet:', e.message);
      await meld(k.id, { status: 'feil', melding: String(e?.message || e).slice(0, 300) }).catch(() => {});
    } finally { kjorer.delete(k.id); }
    return true;
  }
  return {
    async svar(svar) {
      const liste = (svar?.kommandoer || []).filter(k => k && (k.type === 'oppdater' || k.type === 'rull-tilbake'));
      return Promise.all(liste.map(handter));
    }
  };
}

// ---------- Varsler ----------
// Samme nøkkel sendes høyst én gang per pause, og høyst perTime varsler i timen totalt (Cloud har egne grenser i tillegg).
export function lagVarsler({ send, store, now = Date.now, perTime = 10, lenke = () => '', log = console }) {
  let sist = null;
  const sendt = [];
  return async function varsle({ nokkel, nivaa = 'info', tittel, tekst = '', pause = 6 * TIME }) {
    if (!send) return false;
    if (!sist) sist = await lesJson(store, 'cloud_varslet', {});
    const t = now();
    if (sist[nokkel] && t - sist[nokkel] < pause) return false;
    while (sendt.length && t - sendt[0] > TIME) sendt.shift();
    if (sendt.length >= perTime) return false;
    sist[nokkel] = t; sendt.push(t);
    for (const [k, v] of Object.entries(sist)) if (t - v > 7 * DOGN) delete sist[k];
    await store.set('cloud_varslet', JSON.stringify(sist));
    const l = lenke();
    try { return await send({ nivå: nivaa, tittel: String(tittel).slice(0, 120), ...(tekst ? { tekst: String(tekst).slice(0, 500) } : {}), ...(l ? { lenke: l } : {}) }); }
    catch (e) { log.warn('Skjold Cloud: varselet ble ikke sendt:', e.message); return false; }
  };
}

// ---------- Felles utlogging (OpenID Connect Back-Channel Logout 1.0) ----------
const b64json = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
const utenSkrastrek = s => String(s || '').replace(/\/$/, '');
export function lagUtlogging({ oidc, fetch = globalThis.fetch, now = Date.now }) {
  const nokler = new Map();     // issuer -> { t, keys }
  const brukt = new Map();      // jti -> utløper
  async function jwks(issuer, fersk) {
    const c = nokler.get(issuer);
    if (c && !fersk && now() - c.t < TIME) return c.keys;
    const d = await (await fetch(issuer + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) })).json();
    if (!d.jwks_uri) throw new Error('Mangler jwks_uri');
    const j = await (await fetch(d.jwks_uri, { signal: AbortSignal.timeout(8000) })).json();
    nokler.set(issuer, { t: now(), keys: j.keys || [] });
    return j.keys || [];
  }
  async function nokkel(issuer, kid, kty) {
    for (const fersk of [false, true]) {
      const keys = await jwks(issuer, fersk);
      const k = keys.find(x => (kid ? x.kid === kid : true) && x.kty === kty && (!x.use || x.use === 'sig'));
      if (k) return k;
    }
    throw new Error('Ukjent nøkkel');
  }

  // Sjekker logout_token og gir innholdet. Kaster ved feil.
  async function verifiser(token) {
    const o = oidc();
    if (!o?.issuer || !o.client_id) throw new Error('Skjold-innlogging er ikke slått på');
    const deler = String(token || '').split('.');
    if (deler.length !== 3) throw new Error('Ugyldig token');
    let hode, c;
    try { hode = b64json(deler[0]); c = b64json(deler[1]); } catch { throw new Error('Ugyldig token'); }
    const typ = String(hode.typ || '').toLowerCase();
    if (typ && typ !== 'logout+jwt' && typ !== 'application/logout+jwt') throw new Error('Feil type');
    const alg = { ES256: ['EC', 'sha256', 'ieee-p1363'], RS256: ['RSA', 'sha256', undefined] }[hode.alg];
    if (!alg) throw new Error('Ugyldig algoritme');
    const issuer = utenSkrastrek(o.issuer);
    const jwk = await nokkel(issuer, hode.kid, alg[0]);
    const ok = crypto.verify(alg[1], Buffer.from(deler[0] + '.' + deler[1]), { key: crypto.createPublicKey({ key: jwk, format: 'jwk' }), ...(alg[2] ? { dsaEncoding: alg[2] } : {}) }, Buffer.from(deler[2], 'base64url'));
    if (!ok) throw new Error('Feil signatur');
    const s = now() / 1000;
    if (utenSkrastrek(c.iss) !== issuer) throw new Error('Feil utsteder');
    if (!(c.aud === o.client_id || (Array.isArray(c.aud) && c.aud.includes(o.client_id)))) throw new Error('Feil mottaker');
    if (typeof c.iat !== 'number' || c.iat > s + 60) throw new Error('Ugyldig iat');
    if (typeof c.exp === 'number' && c.exp < s - 30) throw new Error('Tokenet er utløpt');
    if (!c.events || typeof c.events[LOGOUT_EVENT] !== 'object' || c.events[LOGOUT_EVENT] === null) throw new Error('Mangler utloggingshendelsen');
    if ('nonce' in c) throw new Error('Tokenet har nonce');
    if (!c.sid && !c.sub) throw new Error('Mangler sid og sub');
    for (const [k, v] of brukt) if (v < s) brukt.delete(k);
    if (c.jti) { if (brukt.has(c.jti)) throw new Error('Tokenet er brukt før'); brukt.set(c.jti, (c.exp || s + 120) + 60); }
    return c;
  }
  return { verifiser };
}

// ---------- Alt samlet for Skjold Notat ----------
// skjold: koblingen fra skjold.js. store: settings-tabellen. slettOkter({sid, sub}) → antall slettede økter.
export function lagCloud({ skjold, store, mapper = [], updaterUrl, versjon, slettOkter, fetch = globalThis.fetch, now = Date.now, statfs, log = console, ventMs }) {
  const kobletTil = () => !!skjold.kobling();
  const lenke = () => skjold.baseUrl?.() ? skjold.baseUrl() + '/' : '';
  const varsle = lagVarsler({ store, now, lenke, log, send: async body => { if (!kobletTil()) return false; await skjold.kall('POST', '/varsel', body); return true; } });

  const oppdaterer = updaterUrl ? lagOppdaterer({
    url: updaterUrl, versjon, store, fetch, now, log, ...(ventMs ? { ventMs } : {}),
    ferdig: async (p, res) => {
      if (p.id) return kobletTil() && skjold.kall('POST', `/kommando/${encodeURIComponent(p.id)}`, res.ok ? { status: 'ok', versjon: res.versjon, melding: 'Oppdatert' } : { status: 'feil', melding: String(res.melding || '').slice(0, 300) });
      // Startet fra appen: Cloud vet ikke om den, så eieren får et varsel.
      return res.ok ? varsle({ nokkel: 'oppdatering', nivaa: 'info', tittel: 'Skjold Notat er oppdatert', tekst: res.versjon ? `Versjon ${res.versjon}.` : '', pause: 0 })
        : varsle({ nokkel: 'oppdatering', nivaa: 'advarsel', tittel: 'Oppdateringen av Skjold Notat feilet', tekst: res.melding, pause: 0 });
    }
  }) : null;

  const kommandoer = lagKommandoer({
    store, log,
    meld: (id, body) => skjold.kall('POST', `/kommando/${encodeURIComponent(id)}`, body),
    utfor: async k => {
      if (k.type === 'rull-tilbake') throw new Error('Skjold Notat kan ikke rulle tilbake. Bruk en sikkerhetskopi.');
      if (!oppdaterer) throw new Error('Oppdateringstjenesten er ikke satt opp');
      return oppdaterer.start(k.id);
    }
  });

  const backup = async () => {
    if (!(await store.get('smb_host'))) return { satt: false };
    const ok = (await store.get('bk_sist_ok')) || null;
    const feil = await lesJson(store, 'bk_sist_feil', null);
    return { satt: true, ok, feil };
  };
  const helse = lagHelse({ mapper, statfs, backupSist: async () => { const b = await backup(); return b.satt ? b.ok : undefined; } });

  // Sjekkes ved hvert hjerteslag.
  async function sjekk(h) {
    for (const d of h.disk || []) {
      const andel = d.brukt / d.total;
      if (andel >= 0.9) await varsle({ nokkel: 'disk:' + d.navn, nivaa: andel >= 0.97 ? 'kritisk' : 'advarsel', tittel: 'Disken er nesten full', tekst: `Skjold Notat (${d.navn}): ${Math.round(andel * 100)} % brukt.`, pause: DOGN });
    }
    const b = await backup();
    if (!b.satt) return;
    const okT = b.ok ? Date.parse(b.ok) : 0;
    if (b.feil?.t && Date.parse(b.feil.t) > okT) await varsle({ nokkel: 'backup', nivaa: 'advarsel', tittel: 'Sikkerhetskopien feilet', tekst: `Skjold Notat: ${String(b.feil.feil || 'ukjent feil').slice(0, 300)}`, pause: DOGN });
    else if (okT && now() - okT > 3 * DOGN) await varsle({ nokkel: 'backup', nivaa: 'advarsel', tittel: 'Ingen ny sikkerhetskopi', tekst: `Skjold Notat har ikke tatt sikkerhetskopi på ${Math.floor((now() - okT) / DOGN)} døgn.`, pause: DOGN });
  }

  // Feltene i hjerteslaget i tillegg til navn, versjon og adresser.
  async function felt(base) {
    const h = await helse();
    sjekk(h).catch(e => log.warn('Skjold Cloud: sjekken feilet:', e.message));
    const oppd = oppdaterer ? await oppdaterer.felt() : undefined;
    return { helse: h, ...(oppdaterer ? { version: await oppdaterer.gjeldende() } : {}), ...(oppd ? { oppdatering: oppd } : {}), ...(base ? { oidc: oidcAdresser(base) } : {}) };
  }

  // Innlogging: varsel når en administrator logger inn fra en ny enhet (første innlogging teller ikke),
  // og når mange innlogginger feiler på kort tid.
  const enhet = ua => crypto.createHash('sha256').update(String(ua || '').replace(/[\d.]+/g, '')).digest('hex').slice(0, 16);
  async function innlogging({ uid, admin, ua, epost, via = '' }) {
    if (!admin || !uid) return;
    const alle = await lesJson(store, 'cloud_enheter', {}), mine = alle[uid] || [], e = enhet(ua);
    if (mine.includes(e)) return;
    alle[uid] = [...mine, e].slice(-20);
    await store.set('cloud_enheter', JSON.stringify(alle));
    if (mine.length) await varsle({ nokkel: 'enhet:' + uid + ':' + e, nivaa: 'info', tittel: 'Ny innlogging i Skjold Notat', tekst: `${epost || 'En administrator'} logget inn fra en ny enhet${via ? ' (' + via + ')' : ''}.`, pause: DOGN });
  }
  const feilet = [];
  async function innloggingFeilet() {
    const t = now(); feilet.push(t);
    while (feilet.length && t - feilet[0] > 15 * 60000) feilet.shift();
    if (feilet.length >= 10) await varsle({ nokkel: 'innlogging-feilet', nivaa: 'advarsel', tittel: 'Mange mislykkede innlogginger', tekst: `${feilet.length} mislykkede innlogginger i Skjold Notat de siste 15 minuttene.`, pause: TIME });
  }

  // ----- Utlogging fra Skjold Cloud -----
  const utlogging = lagUtlogging({ oidc: () => skjold.oidc(), fetch, now });
  const html = (res, code, tekst, ekstra = {}) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...ekstra }); res.end(`<!doctype html><meta charset="utf-8"><title>Skjold Notat</title><p>${tekst}</p>`); };
  const lesSkjema = req => new Promise((ok, fail) => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 20000) { fail(new Error('for stor')); req.destroy(); } });
    req.on('end', () => ok(new URLSearchParams(s))); req.on('error', fail);
  });
  const routes = {
    [`POST ${STIER.backchannel}`]: async (req, res) => {
      const svar = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
      let c;
      try { c = await utlogging.verifiser((await lesSkjema(req)).get('logout_token')); }
      catch (e) { return svar(400, { error: 'invalid_request', error_description: e.message }); }
      const n = await slettOkter({ sid: c.sid || null, sub: c.sub || null });
      log.log(`Skjold Cloud: logget ut ${n} økt${n === 1 ? '' : 'er'}.`);
      svar(200, { ok: true });
    },
    // Vises i en usynlig ramme på utloggingssiden i Cloud. Sletter økten på serveren; appen merker det ved neste synk.
    [`GET ${STIER.frontchannel}`]: async (req, res) => {
      const o = skjold.oidc(), q = new URL(req.url, 'http://x').searchParams;
      if (!o?.issuer) return html(res, 400, 'Skjold-innlogging er ikke slått på.');
      const ramme = { 'Content-Security-Policy': `frame-ancestors ${new URL(o.issuer).origin}` };
      if (utenSkrastrek(q.get('iss')) !== utenSkrastrek(o.issuer) || !q.get('sid')) return html(res, 400, 'Ugyldig forespørsel.', ramme);
      await slettOkter({ sid: q.get('sid'), sub: null });
      html(res, 200, 'Logget ut.', ramme);
    }
  };

  return {
    felt,
    // Svaret på hjerteslaget: kommandoene kjøres i bakgrunnen.
    svar: svar => { kommandoer.svar(svar).catch(e => log.warn('Skjold Cloud:', e.message)); },
    // Ved oppstart: meld resultatet av en oppdatering som startet api-tjenesten på nytt.
    start: () => oppdaterer?.folg(),
    // «Oppdater server» i appen er startet: varsel når den er ferdig.
    oppdateringStartet: () => oppdaterer?.startet(),
    varsle, innlogging, innloggingFeilet, utlogging, routes, publicKeys: Object.keys(routes)
  };
}
