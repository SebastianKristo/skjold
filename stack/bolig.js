// Stack per bolig: hver bolig (leiligheten, hytta …) har sin egen Skjold Stack på samme Skjold-konto.
// Her ligger nett-reglene (CIDR, private adresser) og /api/bolig/ping, som mellomsiden i Skjold Cloud
// (https://hjem.skjold-lab.com/stack) bruker for å se om nettleseren er hjemme hos denne Stack-en.
'use strict';
const net = require('net');

const CLOUD_OPPHAV = process.env.SKJOLD_CLOUD_URL || '';

// IPv4 som tall (uten fortegn), eller null.
function v4(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip || ''));
  if (!m) return null;
  const d = m.slice(1).map(Number);
  if (d.some(x => x > 255)) return null;
  return ((d[0] * 256 + d[1]) * 256 + d[2]) * 256 + d[3];
}
// IPv6 som BigInt, eller null. Tåler «::» og en IPv4-del på slutten.
function v6(ip) {
  let s = String(ip || '').replace(/%.*$/, '').toLowerCase();
  if (!net.isIPv6(s)) return null;
  const sist = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (sist) { const n = v4(sist[1]); if (n === null) return null; s = s.slice(0, -sist[1].length) + (n >>> 16).toString(16) + ':' + (n & 0xffff).toString(16) }
  const [a, b] = s.split('::');
  const ha = a ? a.split(':') : [], hb = b !== undefined ? (b ? b.split(':') : []) : null;
  const deler = hb === null ? ha : [...ha, ...Array(8 - ha.length - hb.length).fill('0'), ...hb];
  if (deler.length !== 8) return null;
  return deler.reduce((x, h) => (x << 16n) + BigInt(parseInt(h || '0', 16)), 0n);
}
// «::ffff:192.168.1.20» (IPv4 via IPv6-socket) → «192.168.1.20».
const ren = ip => String(ip || '').trim().replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, '$1').replace(/^\[|\]$/g, '');

/** Er dette et gyldig nett i CIDR-form, f.eks. 192.168.1.0/24 eller fd00::/64? */
function gyldigNett(cidr) {
  const m = /^([^/\s]+)\/(\d{1,3})$/.exec(String(cidr || '').trim());
  if (!m) return false;
  const bits = +m[2];
  if (v4(m[1]) !== null) return bits <= 32;
  // Samme regel som Skjold Cloud: bare heksadesimale grupper i IPv6 (ingen IPv4-del).
  return /^[0-9a-f:]{2,39}$/i.test(m[1]) && v6(m[1]) !== null && bits <= 128;
}

/** Ligger adressen i nettet (CIDR)? */
function iNett(ip, cidr) {
  if (!gyldigNett(cidr)) return false;
  const [base, b] = String(cidr).trim().split('/'), bits = +b, a = ren(ip);
  const x4 = v4(a), b4 = v4(base);
  if (x4 !== null && b4 !== null) { const blokk = 2 ** (32 - bits); return Math.floor(x4 / blokk) === Math.floor(b4 / blokk) }
  const x6 = v6(a), b6 = v6(base);
  if (x6 === null || b6 === null) return false;
  const skift = BigInt(128 - bits);
  return (x6 >> skift) === (b6 >> skift);
}

// Private adresser: hjemmenett (RFC 1918), localhost, link-local og IPv6 ULA/link-local. Ikke Tailscale eller offentlige.
const PRIVATE = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', '::1/128', 'fc00::/7', 'fe80::/10'];
const privatIp = ip => PRIVATE.some(n => iNett(ip, n));

/**
 * Kommer forespørselen fra et lokalt nett? Aldri via tunnelen (cloudflared setter CF-Connecting-IP/CF-Ray).
 * Adressen på socketen må være privat eller i et av boligens nett. Står det en X-Forwarded-For (en proxy på
 * hjemmenettet), må også den første adressen der være lokal. Hodet kan bare gjøre regelen strengere.
 */
function lokalForesporsel(req, nett = []) {
  const h = req.headers || {};
  if (h['cf-connecting-ip'] || h['cf-ray']) return false;
  const lokal = ip => !!ip && (privatIp(ip) || nett.some(n => iNett(ip, n)));
  if (!lokal(ren(req.socket && req.socket.remoteAddress))) return false;
  const xff = String(h['x-forwarded-for'] || '').split(',')[0].trim();
  return !xff || lokal(ren(xff));
}

/** Opphavet til en adresse (https://hjem.skjold-lab.com), eller ''. */
const opphavAv = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.origin : '' } catch (e) { return '' } };

/**
 * GET /api/bolig/ping (ligger FØR innloggingen). Svarer bare på forespørsler fra lokale nett, og gir CORS bare til
 * Skjold Cloud. Svaret er {ok, bolig, navn} og ingenting annet. OPTIONS svarer på Chromes «Private Network Access».
 *   bolig: () => {id, navn, nett}   opphav: () => [tillatte opphav]
 * Gir true når forespørselen er tatt hånd om.
 */
function lagPing({ bolig, opphav = () => [CLOUD_OPPHAV] }) {
  return function ping(req, res, p) {
    if (p !== '/api/bolig/ping') return false;
    const b = bolig() || {};
    const send = (kode, hoder, kropp) => { res.writeHead(kode, { 'Cache-Control': 'no-store', Vary: 'Origin', ...hoder }); res.end(kropp === undefined ? undefined : JSON.stringify(kropp)) };
    // Utenfra (offentlig adresse eller tunnelen): som om adressen ikke fantes.
    if (!lokalForesporsel(req, b.nett || [])) return send(404, { 'Content-Type': 'application/json' }, { error: 'Finnes ikke' }), true;
    const o = req.headers.origin;
    const tillatt = !!o && new Set([CLOUD_OPPHAV, ...opphav()].map(opphavAv).filter(Boolean)).has(o);
    if (o && !tillatt) return send(403, { 'Content-Type': 'application/json' }, { error: 'Ikke tillatt' }), true;
    const cors = tillatt ? { 'Access-Control-Allow-Origin': o } : {};
    if (req.method === 'OPTIONS') {
      return send(204, { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600' }), true;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { 'Content-Type': 'application/json', Allow: 'GET, OPTIONS' }, { error: 'Bare GET' }), true;
    return send(200, { ...cors, 'Content-Type': 'application/json' }, { ok: true, bolig: String(b.id || ''), navn: String(b.navn || '') }), true;
  };
}

module.exports = { gyldigNett, iNett, privatIp, lokalForesporsel, lagPing, opphavAv, CLOUD_OPPHAV };
