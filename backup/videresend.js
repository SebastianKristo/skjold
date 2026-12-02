// Skjold Backup · videresending for Skjold Media («Utgang via en annen Skjold-node», se README.md § Videresending)
//
// Skjold Media hjemme kan hente utvalgte TV-kanaler gjennom denne noden, f.eks. SVT fra hytta i Sverige. Dette er
// ingen åpen proxy:
//  - av som standard; eieren slår den på i Innstillinger → «Videresending for Skjold Media»
//  - krever et delt token (Authorization: Bearer …) som også står i Skjold Media
//  - bare fra Tailscale-adresser (100.64.0.0/10, fd7a:115c:a1e0::/48) og maskinen selv, med mindre eieren slår det av
//  - bare HTTPS GET, port 443, og bare vertsnavn på listen eieren har valgt (f.eks. svt.se gir også api.svt.se)
//  - ikke IP-adresser, og ikke vertsnavn som peker til private, lokale eller Tailscale-adresser
//  - omdirigeringer følges bare til tillatte verter (sjekkes på hvert steg)
//  - bare noen få overskrifter sendes videre (Range, Origin, Referer, User-Agent, Accept); ingen informasjonskapsler
// Svaret strømmes rett videre med riktige overskrifter. DRM (Widevine/FairPlay) gjøres ingenting med: noden henter
// bare bytes, og Skjold Media spiller ikke DRM-beskyttede strømmer.
//
//   GET /api/videresend?u=<https-adresse>   → svaret fra kilden. x-skjold-videresend: ok, x-skjold-url: adressen til slutt
//   GET /api/videresend/status              → { ok, navn, versjon, land, på, verter }   (krever også tokenet)
//   Nodens egne feil har x-skjold-videresend: feil og { error }.
'use strict';
const crypto = require('crypto'), net = require('net'), dns = require('dns');
const { Readable } = require('stream');

// SVTs direktesendinger ligger på Akamai (svt-live-channel.akamaized.net), ikke under svt.se
const SVT_CDN = ['svt-live-channel.akamaized.net'];
const STANDARD_VERTER = ['svt.se', 'svtplay.se', 'svtstatic.se', ...SVT_CDN];
// Forslagene i UI-et (eieren velger selv)
const FORSLAG = {
  SVT: ['svt.se', 'svtplay.se', 'svtstatic.se', ...SVT_CDN],
  DR: ['dr.dk', 'drlive01hls.akamaized.net', 'drlive02hls.akamaized.net', 'drlive03hls.akamaized.net'],
  'Pluto TV': ['pluto.tv', 'plutotv.net'],
};
const VIDERE = ['range', 'origin', 'referer', 'user-agent', 'accept'];
const TILBAKE = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag', 'cache-control'];
const MAKS_SAMTIDIG = 64, MAKS_OMDIR = 5, SISTE = 60;
const VERT_RE = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

// ── Rene hjelpere (testet) ──────────────────────────────────────────────────
const vaskVert = v => String(v || '').trim().toLowerCase().replace(/^\*\./, '').replace(/^\./, '').replace(/\.$/, '');
function vertOk(host, liste) {
  const h = vaskVert(host);
  if (!h || net.isIP(h.replace(/^\[|\]$/g, ''))) return false;
  return (liste || []).some(e => { const v = vaskVert(e); return v && (h === v || h.endsWith('.' + v)) });
}
function ipPrivat(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128) || a >= 224;
  }
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return ipPrivat(x.slice(7));
  return x === '::1' || x === '::' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x) || x.startsWith('fd7a:115c:a1e0');
}
// Tailscale (CGNAT 100.64.0.0/10 og fd7a:115c:a1e0::/48) eller maskinen selv
function fraTailscale(addr) {
  const a = String(addr || '').toLowerCase().replace(/^::ffff:/, '');
  if (a === '::1' || /^127\./.test(a)) return true;
  if (net.isIPv4(a)) { const [x, y] = a.split('.').map(Number); return x === 100 && y >= 64 && y < 128 }
  return a.startsWith('fd7a:115c:a1e0:');
}
function sjekkMål(u, liste) {
  let x; try { x = new URL(String(u || '')) } catch (e) { return { feil: 'Ugyldig adresse' } }
  if (x.protocol !== 'https:') return { feil: 'Bare https-adresser videresendes' };
  if (x.username || x.password) return { feil: 'Brukernavn eller passord i adressen er ikke lov' };
  if (x.port && x.port !== '443') return { feil: 'Bare port 443' };
  const h = x.hostname.toLowerCase();
  if (net.isIP(h.replace(/^\[|\]$/g, ''))) return { feil: 'IP-adresser videresendes ikke – bare vertsnavn på listen' };
  if (!vertOk(h, liste)) return { feil: `Vertsnavnet ${h} er ikke tillatt på noden`, vert: h };
  return { url: x };
}
const like = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y) };
const nyttToken = () => crypto.randomBytes(24).toString('base64url');
const COUNTRY = { NO: 'Norge', SE: 'Sverige', DK: 'Danmark', FI: 'Finland', DE: 'Tyskland', GB: 'Storbritannia', US: 'USA' };
function landFra(tekst) {
  const t = /^loc=([A-Z]{2})$/m.exec(tekst || ''); if (t) return t[1];
  try { const j = JSON.parse(tekst); const c = j.country || j.country_code || j.countryCode; return typeof c === 'string' && /^[a-z]{2}$/i.test(c) ? c.toUpperCase() : null } catch (e) { return null }
}

// ── Videresendingen ─────────────────────────────────────────────────────────
module.exports = function lagVideresending({ cfg, saveCfg, log = () => {}, navn = () => '', versjon = '', adresse = () => '', fetchImpl = fetch,
  oppslag = h => dns.promises.lookup(h, { all: true }).then(l => l.map(x => x.address)) } = {}) {
  const inn = () => {
    const v = cfg.videresend = { på: false, token: '', verter: STANDARD_VERTER.slice(), bareTailscale: true, ...(cfg.videresend || {}) };
    if (!Array.isArray(v.verter)) v.verter = STANDARD_VERTER.slice();
    // Eldre oppsett med SVT tillatt mangler SVTs CDN – legg den til én gang
    if (v.verter.some(h => vaskVert(h) === 'svt.se') && !v.svtCdn) {
      for (const h of SVT_CDN) if (!vertOk(h, v.verter)) v.verter.push(h);
      v.svtCdn = true;
    }
    return v;
  };
  const siste = [];
  let samtidig = 0, geo = null;
  const noter = r => { siste.push({ t: Date.now(), ...r }); if (siste.length > SISTE) siste.shift() };
  const feil = (res, code, error, vert) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-skjold-videresend': 'feil' });
    res.end(JSON.stringify(vert ? { error, vert } : { error }));
    return true;
  };

  // Token og Tailscale. Gir en feilmelding, eller null når forespørselen er godkjent.
  function adgang(req) {
    const v = inn();
    if (!v.token) return [503, 'Videresendingen er ikke satt opp på noden (Innstillinger → Videresending for Skjold Media)'];
    // Via Skjold-adressen (cloudflared på maskinen selv) ser avsenderen lokal ut – den slipper aldri inn
    const tunnel = !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for']);
    if (v.bareTailscale && (tunnel || !fraTailscale(req.socket.remoteAddress))) return [403, 'Bare over Tailscale'];
    const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
    if (!m || !like(m[1].trim(), v.token)) return [401, 'Feil token'];
    return null;
  }

  async function land() {
    if (geo && Date.now() - geo.at < 10 * 60e3) return geo.land;
    let l = null;
    for (const u of ['https://www.cloudflare.com/cdn-cgi/trace', 'https://api.country.is/']) {
      try { const r = await fetchImpl(u, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'SkjoldBackup/' + versjon } }); if (r.ok) l = landFra(await r.text()) } catch (e) {}
      if (l) break;
    }
    geo = { at: Date.now(), land: l };
    return l;
  }

  async function videresend(req, res, url) {
    const v = inn(), start = Date.now();
    const m = sjekkMål(url.searchParams.get('u'), v.verter);
    if (m.feil) { noter({ vert: m.vert || '', sti: '', status: 403, ms: 0, avvist: m.feil }); return feil(res, 403, m.feil, m.vert) }
    if (samtidig >= MAKS_SAMTIDIG) return feil(res, 429, 'For mange samtidige forespørsler');
    const h = {};
    for (const k of VIDERE) if (req.headers[k]) h[k] = String(req.headers[k]);
    // Ukomprimert fra kilden: fetch pakker ut gzip/br selv, men content-length gjelder den komprimerte kroppen, så
    // svaret ble avkortet hos Skjold Media (SVTs JSON kunne ikke leses: «fant ingen HLS-strøm»).
    h['accept-encoding'] = 'identity';
    if (req.headers['x-skjold-authorization']) h.authorization = String(req.headers['x-skjold-authorization']);
    if (!h['user-agent']) h['user-agent'] = 'SkjoldBackup/' + versjon;
    const ac = new AbortController(), tid = setTimeout(() => ac.abort(new Error('svarte ikke i tide')), 15000);
    res.on('close', () => { if (!res.writableFinished) ac.abort(new Error('klienten koblet fra')) });
    samtidig++;
    let mål = m.url, svar = null, bytes = 0;
    try {
      for (let i = 0; ; i++) {
        // Vertsnavnet skal ikke peke inn i hjemmenettet eller tailnetet
        const ips = await oppslag(mål.hostname).catch(() => []);
        if (!ips.length) throw Object.assign(new Error(`Fant ikke ${mål.hostname}`), { kode: 502 });
        if (ips.some(ipPrivat)) throw Object.assign(new Error(`${mål.hostname} peker til en privat adresse – videresendes ikke`), { kode: 403 });
        svar = await fetchImpl(mål.toString(), { method: 'GET', headers: h, redirect: 'manual', signal: ac.signal });
        const loc = svar.status >= 300 && svar.status < 400 && svar.headers.get('location');
        if (!loc) break;
        if (i >= MAKS_OMDIR) throw Object.assign(new Error('For mange omdirigeringer'), { kode: 502 });
        const neste = sjekkMål(new URL(loc, mål).toString(), v.verter);
        if (neste.feil) throw Object.assign(new Error('Omdirigering til en vert som ikke er tillatt: ' + (neste.vert || neste.feil)), { kode: 403, vert: neste.vert });
        try { await svar.body?.cancel() } catch (e) {}
        mål = neste.url;
      }
      clearTimeout(tid);
      const ut = { 'x-skjold-videresend': 'ok', 'x-skjold-url': mål.toString(), 'cache-control': svar.headers.get('cache-control') || 'no-store' };
      for (const k of TILBAKE) { const x = svar.headers.get(k); if (x) ut[k] = x }
      // Pakket fetch ut kroppen likevel, stemmer ikke lengden lenger
      if (svar.headers.get('content-encoding')) delete ut['content-length'];
      res.writeHead(svar.status, ut);
      if (!svar.body) { res.end(); noter({ vert: mål.hostname, sti: mål.pathname.slice(-80), status: svar.status, ms: Date.now() - start, bytes: 0 }); return true }
      const strøm = Readable.fromWeb(svar.body);
      strøm.on('data', d => { bytes += d.length });
      strøm.on('error', () => res.destroy());
      strøm.on('end', () => noter({ vert: mål.hostname, sti: mål.pathname.slice(-80), status: svar.status, ms: Date.now() - start, bytes }));
      strøm.pipe(res);
      return true;
    } catch (e) {
      clearTimeout(tid);
      const msg = e.kode ? e.message : `Kilden svarte ikke (${(e.cause && e.cause.message) || e.message})`;
      noter({ vert: e.vert || mål.hostname, sti: mål.pathname.slice(-80), status: e.kode || 502, ms: Date.now() - start, avvist: e.kode === 403 ? msg : null, feil: e.kode === 403 ? null : msg });
      if (res.headersSent) { res.destroy(); return true }
      return feil(res, e.kode || 502, msg, e.vert);
    } finally { samtidig-- }
  }

  function vis() {
    const v = inn();
    // Vertene som ble avvist sist (til «Tillat»-knappen)
    const avvist = [...new Set(siste.filter(s => s.avvist && s.vert).map(s => s.vert))].filter(h => !vertOk(h, v.verter)).slice(-10);
    return { på: !!v.på, token: v.token, verter: v.verter, bareTailscale: v.bareTailscale !== false, adresse: adresse(), siste: siste.slice().reverse(), avvist, forslag: FORSLAG };
  }

  return {
    // Uten innlogging i Backup, men med token (og Tailscale): Skjold Media kaller disse
    async publicRoute(p, req, res, json, url) {
      if (p !== '/api/videresend' && p !== '/api/videresend/status') return false;
      if (req.method !== 'GET') return feil(res, 405, 'Bare GET');
      const nei = adgang(req);
      if (nei) return feil(res, nei[0], nei[1]);
      const v = inn();
      if (p === '/api/videresend/status') {
        const l = await land();
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-skjold-videresend': 'ok' });
        res.end(JSON.stringify({ ok: true, navn: navn(), versjon, land: l, landNavn: l ? COUNTRY[l] || l : null, på: !!v.på, verter: v.verter }));
        return true;
      }
      if (!v.på) return feil(res, 503, 'Videresendingen er slått av på noden');
      return videresend(req, res, url);
    },
    // Innstillingene (krever innlogging i Backup)
    async route(p, req, res, json, body) {
      if (!p.startsWith('/api/videresend/')) return false;
      const v = inn();
      if (p === '/api/videresend/innstillinger' && req.method === 'GET') return json(res, 200, vis()), true;
      if (p === '/api/videresend/innstillinger' && req.method === 'POST') {
        const b = await body(req);
        if ('verter' in b) {
          const l = (Array.isArray(b.verter) ? b.verter : String(b.verter || '').split(/[\s,]+/)).map(x => String(x).trim()).filter(Boolean);
          const dårlig = l.find(x => !VERT_RE.test(x));
          if (dårlig) return json(res, 400, { error: `«${dårlig}» er ikke et vertsnavn (f.eks. svt.se)` }), true;
          if (l.length > 50) return json(res, 400, { error: 'Maks 50 verter' }), true;
          v.verter = [...new Set(l.map(vaskVert))];
        }
        if ('bareTailscale' in b) v.bareTailscale = !!b.bareTailscale;
        if ('på' in b) { v.på = !!b.på; if (v.på && !v.token) v.token = nyttToken(); log(`Videresending for Skjold Media er slått ${v.på ? 'på' : 'av'}`, 'info') }
        saveCfg(); return json(res, 200, vis()), true;
      }
      if (p === '/api/videresend/tillat' && req.method === 'POST') {
        const h = vaskVert((await body(req)).vert);
        if (!VERT_RE.test(h)) return json(res, 400, { error: 'Ugyldig vertsnavn' }), true;
        if (!vertOk(h, v.verter)) v.verter.push(h);
        saveCfg(); log(`Videresending: ${h} er tillatt`, 'info'); return json(res, 200, vis()), true;
      }
      if (p === '/api/videresend/nytt-token' && req.method === 'POST') {
        v.token = nyttToken(); saveCfg(); log('Videresending: nytt token (oppdater det i Skjold Media)', 'warn'); return json(res, 200, vis()), true;
      }
      return false;
    },
    vis,
  };
};
module.exports.vertOk = vertOk;
module.exports.ipPrivat = ipPrivat;
module.exports.fraTailscale = fraTailscale;
module.exports.sjekkMål = sjekkMål;
module.exports.landFra = landFra;
module.exports.STANDARD_VERTER = STANDARD_VERTER;
