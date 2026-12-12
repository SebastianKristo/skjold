// Skjold Notat · sjekk av IP-adressen ved selve tilkoblingen (vern mot DNS-rebinding).
// Brukes av kalender.js for verter som ikke er godkjent av en administrator: navnet slås opp i tilkoblingen, og
// private adresser avvises der. Webhooks bruker det ikke (de skal kunne gå til hjemmenettet).
import net from 'node:net';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';

// ── Sjekk ved tilkoblingen (DNS-rebinding) ──────────────────────────────────
// Et navn kan peke på en offentlig adresse når det sjekkes, og på en annen (169.254.169.254, 127.0.0.1 …) når det
// kobles til. Derfor slås navnet opp i selve tilkoblingen (egen `lookup` til http/https/net), og adressen sjekkes
// der. Det er den sjekkede adressen det kobles til.

// Oppslag som avviser adressene `forbudt(ip, vert)` sier ja til. slåOpp(vert) → Promise<[ip]> (byttes ut i tester).
export function lagOppslag(forbudt, slåOpp = v => dns.promises.lookup(v, { all: true, verbatim: true }).then(l => l.map(x => x.address))) {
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
      else if (l.some(a => forbudt(a, v.toLowerCase()))) feil = Object.assign(new Error(`${v} peker til en adresse som ikke er tillatt`), { code: 'EFORBUDT' });
      process.nextTick(() => feil ? cb(feil) : valg.all ? cb(null, l.map(a => ({ address: a, family: net.isIP(a) }))) : cb(null, l[0], net.isIP(l[0])));
    }, e => process.nextTick(() => cb(e)));
  };
}

const UTEN_KROPP = new Set([101, 103, 204, 205, 304]);
// Én forespørsel (ingen omdirigeringer) med http/https og oppslaget over. Gir en vanlig Response, som fetch.
// Komprimerte svar pakkes ut (da fjernes content-encoding og content-length). En avvist adresse kastes som den er
// (code EFORBUDT); andre nettfeil som TypeError('fetch failed') med årsaken i cause, slik fetch gjør.
export async function hentMedOppslag(url, init, oppslag) {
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
export function lagTryggFetch({ forbudt, slåOpp, sjekk = () => {} }) {
  const oppslag = lagOppslag(forbudt, slåOpp);
  return async function tryggFetch(input, init) {
    init = init || {};
    let url = String(input instanceof URL ? input.href : input && input.url ? input.url : input), metode = init.method, kropp = init.body;
    for (let hopp = 0; ; hopp++) {
      sjekk(url);
      // Node slår ikke opp IP-adresser skrevet rett inn, så de sjekkes her.
      const ip = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
      if (net.isIP(ip) && forbudt(ip, ip)) throw Object.assign(new Error(`${ip} er ikke en tillatt adresse`), { code: 'EFORBUDT' });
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

// Leser svaret som tekst eller buffer, men høyst `maks` byte (kaster ellers, og stopper nedlastingen).
export async function lesMaks(r, maks) {
  const n = Number(r.headers.get('content-length'));
  if (n > maks) { try { await r.body?.cancel() } catch (e) {} throw Object.assign(new Error('Svaret er for stort'), { code: 'ESTOR' }) }
  if (!r.body) return Buffer.alloc(0);
  const deler = []; let sum = 0;
  for await (const del of r.body) {
    sum += del.length;
    if (sum > maks) throw Object.assign(new Error('Svaret er for stort'), { code: 'ESTOR' });
    deler.push(Buffer.from(del));
  }
  return Buffer.concat(deler);
}
