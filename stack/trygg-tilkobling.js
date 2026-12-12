// Skjold Stack · vern mot DNS-rebinding for proxyen, når andre enn eieren bruker adresser utenfor fanene som er delt.
//
// server.js sjekker først at vertsnavnet ikke peker til hjemmenettet (privatVert). Men navnet kan bytte adresse
// mellom sjekken og tilkoblingen. Derfor hentes slike adresser med offentligFetch / koblesTil, som sjekker
// IP-adressen ved selve tilkoblingen. Eierens egne faner og fanene eieren har delt, berøres ikke.
'use strict';
const net = require('net'), dns = require('dns'), http = require('http'), https = require('https'), zlib = require('zlib');
const { Readable } = require('stream');

// Hjemmenettet, maskinen selv og reserverte adresser. IPv4 pakket i IPv6 (::ffff:a9fe:a9fe) sjekkes som IPv4.
const PRIVAT = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]]) PRIVAT.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVAT.addSubnet(a, p, 'ipv6');
function privatIp(ip) {
  const a = String(ip).toLowerCase().replace(/^\[|\]$/g, ''), f = net.isIP(a);
  return !f || PRIVAT.check(a, f === 4 ? 'ipv4' : 'ipv6');
}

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

// fetch og net-oppslag som bare slipper til offentlige adresser (sjekkes ved tilkoblingen).
const offentligOppslag = lagOppslag(privatIp);
const offentligFetch = lagTryggFetch({ forbudt: privatIp, sjekk: u => { const x = new URL(u); if (!/^https?:$/.test(x.protocol)) throw Object.assign(new Error('Bare http og https'), { code: 'EFORBUDT' }) } });

module.exports = { privatIp, lagOppslag, hentMedOppslag, lagTryggFetch, offentligFetch, offentligOppslag };
