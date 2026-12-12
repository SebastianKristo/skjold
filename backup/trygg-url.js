// Skjold Backup · adresser Backup selv henter fra (helsesjekk, varsler, Skjold Musikk)
//
// Bare http og https, ingen brukernavn/passord i adressen, og aldri metadata-tjenestene til skyleverandører
// (169.254.x.x, fd00:ec2::254, metadata.google.internal) eller 0.0.0.0. Adresser på hjemmenettet og tailnetet er lov:
// det er der tjenestene står. Svarene videresendes aldri til nettleseren, bare status.
//
// sjekkUrl ser bare på adressen slik den er skrevet. Et vertsnavn kan likevel peke på 169.254.169.254, også bare
// i øyeblikket det kobles til (DNS-rebinding). Derfor hentes adressene med tryggFetch, som sjekker IP-adressen
// ved selve tilkoblingen.
'use strict';
const net = require('net'), dns = require('dns'), http = require('http'), https = require('https'), zlib = require('zlib');
const { Readable } = require('stream');

const FORBUDT_VERT = /^(metadata(\.google\.internal)?|metadata\.azure\.com|instance-data(\.ec2\.internal)?)$/i;

function sjekkUrl(u) {
  let x; try { x = new URL(String(u || '')) } catch (e) { throw new Error('Ugyldig adresse') }
  if (x.protocol !== 'http:' && x.protocol !== 'https:') throw new Error('Adressen må starte med http:// eller https://');
  if (x.username || x.password) throw new Error('Ikke legg brukernavn eller passord i adressen');
  let h = x.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  // IPv4 pakket i IPv6 ([::ffff:169.254.169.254] blir [::ffff:a9fe:a9fe]): sjekk den som IPv4
  const m = /^::ffff:(?:([0-9a-f]{1,4}):([0-9a-f]{1,4})|(\d+\.\d+\.\d+\.\d+))$/.exec(h);
  if (m) h = m[3] || [parseInt(m[1], 16) >> 8, parseInt(m[1], 16) & 255, parseInt(m[2], 16) >> 8, parseInt(m[2], 16) & 255].join('.');
  if (FORBUDT_VERT.test(h)) throw new Error('Den adressen er ikke tillatt');
  if (net.isIPv4(h) && (/^169\.254\./.test(h) || /^0\./.test(h))) throw new Error('Den adressen er ikke tillatt');
  if (net.isIPv6(h) && (/^fe[89ab][0-9a-f]:/i.test(h) || /^fd00:ec2::254$/i.test(h) || h === '::')) throw new Error('Den adressen er ikke tillatt');
  return x.toString();
}
const erTrygg = u => { try { sjekkUrl(u); return true } catch (e) { return false } };

// IP-adressene sjekkUrl stopper, nå for adressen et navn faktisk peker på: metadata og lenkelokale (169.254/16,
// fe80::/10, fd00:ec2::254), 0.0.0.0/8 og ::. IPv4 pakket i IPv6 (::ffff:a9fe:a9fe) sjekkes som IPv4.
const FORBUDT_IP = new net.BlockList();
FORBUDT_IP.addSubnet('169.254.0.0', 16, 'ipv4');
FORBUDT_IP.addSubnet('0.0.0.0', 8, 'ipv4');
FORBUDT_IP.addSubnet('fe80::', 10, 'ipv6');
FORBUDT_IP.addAddress('fd00:ec2::254', 'ipv6');
FORBUDT_IP.addAddress('::', 'ipv6');
const ipForbudt = ip => { const f = net.isIP(ip); return !f || FORBUDT_IP.check(ip, f === 4 ? 'ipv4' : 'ipv6') };

// ── Sjekk ved tilkoblingen (DNS-rebinding) ──────────────────────────────────
// Et navn kan peke på en offentlig adresse når det sjekkes, og på en annen (169.254.169.254, 127.0.0.1 …) når det
// kobles til. Derfor slås navnet opp i selve tilkoblingen (egen `lookup` til http/https/net), og adressen sjekkes
// der. Det er den sjekkede adressen det kobles til.

// Oppslag som avviser adressene `forbudt(ip)` sier ja til. slåOpp(vert) → Promise<[ip]> (byttes ut i tester).
function lagOppslag(forbudt, slåOpp = v => dns.promises.lookup(v, { all: true, verbatim: true }).then(l => l.map(x => x.address))) {
  return (vert, valg, cb) => {
    if (typeof valg === 'function') { cb = valg; valg = {} }
    if (typeof valg === 'number') valg = { family: valg };
    valg = valg || {};
    const fam = valg.family === 4 || valg.family === 'IPv4' ? 4 : valg.family === 6 || valg.family === 'IPv6' ? 6 : 0;
    const v = String(vert).replace(/^\[|\]$/g, '');
    Promise.resolve(net.isIP(v) ? [v] : slåOpp(v)).then(liste => {
      const l = (liste || []).filter(a => net.isIP(a) && (!fam || net.isIP(a) === fam));
      let feil = null;
      if (!l.length) feil = Object.assign(new Error('Fant ikke ' + v), { code: 'ENOTFOUND' });
      else if (l.some(forbudt)) feil = Object.assign(new Error(`${v} peker til en adresse som ikke er tillatt`), { code: 'EFORBUDT' });
      process.nextTick(() => feil ? cb(feil) : valg.all ? cb(null, l.map(a => ({ address: a, family: net.isIP(a) }))) : cb(null, l[0], net.isIP(l[0])));
    }, e => process.nextTick(() => cb(e)));
  };
}

const UTEN_KROPP = new Set([101, 103, 204, 205, 304]);
// Én forespørsel (ingen omdirigeringer) med http/https og oppslaget over. Gir en vanlig Response, som fetch.
// Komprimerte svar pakkes ut (da fjernes content-encoding og content-length). En avvist adresse kastes som den er
// (code EFORBUDT); andre nettfeil som TypeError('fetch failed') med årsaken i cause, slik fetch gjør.
async function hentMedOppslag(url, init, oppslag) {
  init = init || {};
  const rq = new Request(url, { ...init, redirect: 'manual' });
  const kropp = rq.body ? Buffer.from(await rq.arrayBuffer()) : undefined;
  const headers = {};
  rq.headers.forEach((v, k) => { headers[k] = v });
  if (!headers['accept-encoding']) headers['accept-encoding'] = 'gzip, deflate, br';
  if (!headers['user-agent']) headers['user-agent'] = 'node';
  if (kropp) headers['content-length'] = String(kropp.length);
  const u = new URL(rq.url), signal = init.signal;
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(signal.reason);
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return reject(Object.assign(new Error('Bare http og https'), { code: 'EFORBUDT' }));
    const req = mod.request(u, { method: rq.method, headers, lookup: oppslag, agent: false }, res => {
      const status = res.statusCode || 502, h = new Headers();
      for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) { try { h.append(res.rawHeaders[i], res.rawHeaders[i + 1]) } catch (e) {} }
      const tom = rq.method === 'HEAD' || UTEN_KROPP.has(status);
      let strøm = res;
      const enc = String(h.get('content-encoding') || '').trim().toLowerCase();
      if (!tom && ['gzip', 'x-gzip', 'deflate', 'br'].includes(enc)) {
        const z = enc === 'br' ? zlib.createBrotliDecompress() : zlib.createUnzip();
        res.on('error', e => z.destroy(e));
        strøm = res.pipe(z);
        h.delete('content-encoding'); h.delete('content-length');
      }
      if (tom) res.resume();
      let svar;
      try { svar = new Response(tom ? null : Readable.toWeb(strøm), { status, headers: h }) } catch (e) { res.destroy(); return reject(new TypeError('fetch failed', { cause: e })) }
      Object.defineProperty(svar, 'url', { value: u.href });
      resolve(svar);
    });
    const avbryt = () => req.destroy(signal.reason);
    if (signal) signal.addEventListener('abort', avbryt, { once: true });
    req.on('close', () => { if (signal) signal.removeEventListener('abort', avbryt) });
    req.on('error', e => {
      if (e && e.code === 'EFORBUDT') return reject(e);
      if (signal && signal.aborted) return reject(signal.reason);
      reject(new TypeError('fetch failed', { cause: e }));
    });
    req.end(kropp);
  });
}

// fetch som sjekker adressen ved hver tilkobling. sjekk(url) kjøres før hvert steg (kaster ved ugyldig adresse).
// Omdirigeringer følges for hånd (høyst 5) med ny sjekk, eller returneres som de er med redirect: 'manual'.
function lagTryggFetch({ forbudt, slåOpp, sjekk = () => {} }) {
  const oppslag = lagOppslag(forbudt, slåOpp);
  return async function tryggFetch(input, init) {
    init = init || {};
    let url = String(input instanceof URL ? input.href : input && input.url ? input.url : input), metode = init.method, kropp = init.body;
    for (let hopp = 0; ; hopp++) {
      sjekk(url);
      const r = await hentMedOppslag(url, { ...init, method: metode, body: kropp }, oppslag);
      const til = r.status >= 300 && r.status < 400 && r.headers.get('location');
      if (!til || init.redirect === 'manual') return r;
      if (init.redirect === 'error') throw new TypeError('fetch failed', { cause: new Error('omdirigering') });
      if (hopp >= 5) throw new Error('For mange omdirigeringer');
      try { await r.body?.cancel() } catch (e) {}
      if (r.status === 303 || ((r.status === 301 || r.status === 302) && metode && metode.toUpperCase() === 'POST')) { metode = 'GET'; kropp = undefined }
      url = new URL(til, url).href;
    }
  };
}

// fetch for adressene Backup henter fra selv (varsler, helsesjekker, Skjold Musikk): sjekkUrl før hvert steg og
// IP-adressen ved tilkoblingen. Hjemmenettet og tailnetet er fortsatt lov.
const tryggFetch = lagTryggFetch({ forbudt: ipForbudt, sjekk: sjekkUrl });

// Fjerner hemmeligheter fra tekst som skal i loggen (nøkler, token i adresser).
function vask(s) {
  return String(s == null ? '' : s)
    .replace(/(tskey-[\w-]{4})[\w-]+/g, '$1••••')
    .replace(/\bskk_[\w-]+/g, 'skk_••••')
    .replace(/([?&](?:key|token|auth|access_token|nokkel|kode|k)=)[^&\s]+/gi, '$1••••')
    .replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/g, '$1••••@')
    .replace(/(Bearer\s+)[\w.~+/=-]+/gi, '$1••••');
}

module.exports = { sjekkUrl, erTrygg, vask, ipForbudt, tryggFetch, lagTryggFetch, lagOppslag, hentMedOppslag };
