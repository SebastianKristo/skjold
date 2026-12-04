// Skjold-tjenestetoken: serverne på samme Skjold-konto snakker sammen uten nøkler.
//
// Skjold Cloud lager et kortlevd token (JWT, ES256, 5 min) når en server ber om det
// (POST /api/cloud/servers/<id>/tjenestetoken). Denne modulen har begge sidene:
//
//   lagSjekker(...)   mottakeren: sjekker signaturen mot JWKS fra Skjold Cloud (mellomlagret), iss, aud (egen server_id),
//                     typ, utløp og scope.
//   lagHenter(...)    avsenderen: henter token fra Skjold Cloud og gjenbruker det til like før det går ut.
//
// Uten avhengigheter (bare node:crypto og fetch). Samme fil skal kunne kopieres til de andre tjenestene: Skjold Musikk har
// en TypeScript-utgave (server/src/tjenestetoken.ts). Protokollen står i docs/tjenestetoken.md.
'use strict';
const crypto = require('crypto');

const TYP = 'skjold-tjeneste';
const AUD = 'skjold-server:';
const SCOPES = ['backup.les', 'musikk.klynge', 'drive.snarvei', 'glimt.chat'];
const SLINGRING_S = 60;        // klokkene kan gå litt ulikt
const MAKS_LEVETID_S = 900;    // Skjold Cloud lager 5 min; mer enn 15 min godtas aldri
const trim = u => String(u || '').replace(/\/+$/, '');
const verdi = v => (typeof v === 'function' ? v() : v);
const b64json = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** Bearer-tokenet fra en forespørsel (node:http eller Fastify), eller ''. */
function fraHeader(req) {
  const h = req && req.headers ? req.headers.authorization || req.headers.Authorization || '' : '';
  const m = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\s*$/.exec(String(h));
  return m ? m[1] : '';
}

/**
 * Mottakeren.
 *   issuer     Skjold Cloud (streng eller funksjon), f.eks. https://hjem.skjold-lab.com. JWKS hentes fra <issuer>/.well-known/jwks.json.
 *   serverId   egen server_id (streng, liste eller funksjon). Tom = ikke koblet, alt avvises.
 *   konto      valgfri: kontoens sub (fra koblingen). Er den satt, må tokenet gjelde samme konto.
 */
function lagSjekker({ issuer, serverId, konto, fetch: fetchFn = fetch, cacheMs = 3600e3, now = () => Date.now() } = {}) {
  let jwks = { at: 0, iss: '', keys: [] }, henter = null, sistHentet = 0;

  async function hentJwks(iss, tving) {
    if (!tving && jwks.iss === iss && now() - jwks.at < cacheMs && jwks.keys.length) return jwks.keys;
    // Ukjent kid: hent på nytt, men høyst hvert 30. sekund (ingen kan få oss til å hamre på Skjold Cloud).
    if (tving && jwks.iss === iss && now() - sistHentet < 30e3) return jwks.keys;
    if (!henter) henter = (async () => {
      sistHentet = now();
      const r = await fetchFn(iss + '/.well-known/jwks.json', { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('JWKS svarte ' + r.status);
      const j = await r.json();
      jwks = { at: now(), iss, keys: Array.isArray(j.keys) ? j.keys : [] };
      return jwks.keys;
    })().finally(() => { henter = null });
    return henter;
  }

  /** { ok: true, claims, fra, kind, scope } eller { ok: false, feil }. scope: ett eller flere som godtas. */
  async function sjekk(token, { scope } = {}) {
    const nei = feil => ({ ok: false, feil });
    const iss = trim(verdi(issuer));
    const ids = [].concat(verdi(serverId) || []).filter(Boolean);
    if (!iss || !ids.length) return nei('ikke koblet til Skjold Cloud');
    const d = String(token || '').split('.');
    if (d.length !== 3) return nei('mangler token');
    let h, c;
    try { h = b64json(d[0]); c = b64json(d[1]) } catch (e) { return nei('ugyldig token') }
    if (h.alg !== 'ES256' || !h.kid) return nei('ugyldig algoritme');
    let keys;
    try {
      keys = await hentJwks(iss, false);
      if (!keys.some(k => k.kid === h.kid)) keys = await hentJwks(iss, true);
    } catch (e) { return nei('fikk ikke nøklene fra Skjold Cloud: ' + e.message) }
    const jwk = keys.find(k => k.kid === h.kid && k.kty === 'EC' && k.crv === 'P-256');
    if (!jwk) return nei('ukjent nøkkel');
    let ok = false;
    try {
      const pub = crypto.createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: 'jwk' });
      ok = crypto.verify('sha256', Buffer.from(d[0] + '.' + d[1]), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(d[2], 'base64url'));
    } catch (e) { ok = false }
    if (!ok) return nei('feil signatur');
    const t = Math.floor(now() / 1000);
    if (trim(c.iss) !== iss) return nei('feil utsteder');
    if (c.typ !== TYP) return nei('ikke et tjenestetoken');
    if (!ids.some(id => c.aud === AUD + id)) return nei('tokenet gjelder en annen server');
    if (typeof c.exp !== 'number' || c.exp + SLINGRING_S < t) return nei('tokenet er utløpt');
    if (typeof c.iat !== 'number' || c.iat - SLINGRING_S > t || c.exp - c.iat > MAKS_LEVETID_S) return nei('ugyldig levetid');
    if (typeof c.nbf === 'number' && c.nbf - SLINGRING_S > t) return nei('tokenet gjelder ikke ennå');
    if (typeof c.sub !== 'string' || !c.sub.startsWith(AUD)) return nei('ukjent avsender');
    const k = verdi(konto);
    if (k && c.konto !== k) return nei('tokenet gjelder en annen konto');
    const godta = [].concat(scope || []);
    const har = String(c.scope || '').split(' ').filter(Boolean);
    const treff = godta.length ? har.find(s => godta.includes(s)) : har[0];
    if (!treff) return nei('mangler scope ' + godta.join(' eller '));
    return { ok: true, claims: c, fra: c.sub.slice(AUD.length), kind: c.kind_fra || '', scope: treff };
  }

  return { sjekk, fraHeader, tøm: () => { jwks = { at: 0, iss: '', keys: [] } } };
}

/**
 * Avsenderen: henter tjenestetoken fra Skjold Cloud og gjenbruker det til ett minutt før det går ut.
 *   cloudUrl   Skjold Cloud (streng eller funksjon)
 *   serverId, serverSecret   serverens egen nøkkel (strenger eller funksjoner)
 */
function lagHenter({ cloudUrl, serverId, serverSecret, fetch: fetchFn = fetch, now = () => Date.now() } = {}) {
  const lager = new Map();   // til|scope → { token, utløper, til }
  async function hent(til, scope) {
    const id = verdi(serverId), hem = verdi(serverSecret);
    if (!id || !hem) throw new Error('ikke koblet til Skjold Cloud');
    const k = til + '|' + scope, x = lager.get(k);
    if (x && x.utløper - 60e3 > now()) return x;
    const r = await fetchFn(trim(verdi(cloudUrl)) + '/api/cloud/servers/' + encodeURIComponent(id) + '/tjenestetoken', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: 'Basic ' + Buffer.from(id + ':' + hem).toString('base64') },
      body: JSON.stringify({ til, scope }),
    });
    let j = {}; try { j = await r.json() } catch (e) { /* tomt svar */ }
    if (r.status !== 200 || !j.token) {
      const e = new Error((j && (j.error_description || j.error)) || 'Skjold Cloud svarte ' + r.status); e.status = r.status; throw e;
    }
    const ny = { token: j.token, utløper: now() + (Number(j.expires_in) || 300) * 1000, til: j.til || null };
    lager.set(k, ny);
    return ny;
  }
  return { hent, tøm: () => lager.clear() };
}

module.exports = { lagSjekker, lagHenter, fraHeader, TYP, AUD, SCOPES };
