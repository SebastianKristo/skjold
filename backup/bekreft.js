// Skjold Backup · ekstra bekreftelse før noe kan slette eller svekke versjonene
//
// Innlogget er ikke nok for disse handlingene. De krever en fersk bekreftelse med slette-PIN, passkey eller passord
// (det som finnes), gitt for akkurat den handlingen og brukt én gang:
//
//   kortere-lagring   færre dager med versjoner (oppryddingen sletter da mer)
//   las               kortere versjonslås, eller slå den av
//   vakt-av           slå av vakten mot løsepengevirus for en jobb
//   godkjenn          godta en versjon vakten stoppet (og fortsett jobben)
//   pin               bytte slette-PIN
//   lesetilgang       slå av kravet om lesetilgang (bare for eldre oppsett)
//
// En stjålet økt (informasjonskapsel) kan altså ikke slette historikken. Fem feil på rad låser i 15 minutter.
'use strict';
const crypto = require('crypto');

const HANDLINGER = ['kortere-lagring', 'las', 'vakt-av', 'godkjenn', 'pin', 'lesetilgang', 'kryss'];
const GYLDIG_MS = 5 * 60e3, LÅS_MS = 15 * 60e3, MAKS_FEIL = 5;

module.exports = function bekreft({ cfg, saveCfg, auth, log = () => {}, nå = Date.now }) {
  const tokens = new Map();                 // token → { handling, exp }
  let feil = 0, låstTil = 0;
  const pinHash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
  const harPin = () => !!(cfg.sikkerhet && cfg.sikkerhet.pin && cfg.sikkerhet.pin.hash);
  const pinOk = pin => {
    if (!harPin() || !/^\d{6,12}$/.test(String(pin || ''))) return false;
    const a = Buffer.from(pinHash(pin, cfg.sikkerhet.pin.salt), 'hex'), b = Buffer.from(cfg.sikkerhet.pin.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  const metoder = () => ({ pin: harPin(), passkey: auth.hasPasskeys(), passord: auth.hasPassword() });
  const noeFinnes = () => { const m = metoder(); return m.pin || m.passkey || m.passord };

  function utsted(handling) {
    for (const [t, x] of tokens) if (x.exp < nå()) tokens.delete(t);
    const t = crypto.randomBytes(18).toString('base64url'); tokens.set(t, { handling, exp: nå() + GYLDIG_MS }); return t;
  }
  // Sjekker og bruker opp en bekreftelse. Gir null hvis den er gyldig, ellers en feilmelding.
  function bruk(token, handling) {
    if (!noeFinnes()) return 'Sett en slette-PIN først (Innstillinger → Sikkerhet)';
    const x = tokens.get(String(token || ''));
    if (!x || x.exp < nå() || x.handling !== handling) return 'Bekreft med slette-PIN, passkey eller passord først';
    tokens.delete(String(token)); return null;
  }

  async function sjekk(req, b) {
    if (låstTil > nå()) return { feil: `For mange feil. Prøv igjen om ${Math.ceil((låstTil - nå()) / 60e3)} min.`, status: 429 };
    let ok = false, via = '';
    if (b.pin != null && harPin()) { ok = pinOk(b.pin); via = 'PIN' }
    else if (b.passkey && auth.hasPasskeys()) { try { await auth.verifyPasskey(req, b.passkey.flow, b.passkey.response); ok = true } catch (e) { ok = false } via = 'passkey' }
    else if (b.passord != null && auth.hasPassword()) { ok = auth.passwordOk(String(b.passord)); via = 'passord' }
    if (!ok) { if (++feil >= MAKS_FEIL) { låstTil = nå() + LÅS_MS; feil = 0; log('Bekreftelsen er låst i 15 min etter fem feil', 'warn') } return { feil: 'Feil PIN, passord eller passkey', status: 401 } }
    feil = 0; return { via };
  }

  return {
    HANDLINGER, metoder, bruk, harPin, utsted,
    // Krever bekreftelse for handlingen. Gir true hvis svaret alt er sendt (feil).
    krev(req, res, json, b, handling) {
      const f = bruk(b && b.bekreftelse || req.headers['x-skjold-bekreft'], handling);
      if (f) { json(res, 403, { error: f, bekreft: handling, metoder: metoder() }); return true }
      return false;
    },
    async route(p, req, res, json, body) {
      if (p === '/api/bekreft' && req.method === 'GET') return json(res, 200, { metoder: metoder() }), true;
      if (p === '/api/bekreft/passkey' && req.method === 'POST') {
        try { return json(res, 200, auth.passkeyOptions(req)), true } catch (e) { return json(res, 400, { error: e.message }), true }
      }
      if (p === '/api/bekreft' && req.method === 'POST') {
        const b = await body(req), handling = String(b.handling || '');
        if (!HANDLINGER.includes(handling)) return json(res, 400, { error: 'Ukjent handling' }), true;
        const r = await sjekk(req, b);
        if (r.feil) return json(res, r.status, { error: r.feil }), true;
        log(`Bekreftet «${handling}» med ${r.via}`, 'info');
        return json(res, 200, { bekreftelse: utsted(handling), gyldigSek: GYLDIG_MS / 1000 }), true;
      }
      // Slette-PIN: settes første gang uten bekreftelse, byttes med bekreftelse («pin»).
      if (p === '/api/bekreft/pin' && req.method === 'POST') {
        const b = await body(req), pin = String(b.pin || '');
        if (!/^\d{6,12}$/.test(pin)) return json(res, 400, { error: 'PIN-koden må være 6 til 12 sifre' }), true;
        if (harPin()) { const f = bruk(b.bekreftelse, 'pin'); if (f) return json(res, 403, { error: f, bekreft: 'pin', metoder: metoder() }), true }
        const salt = crypto.randomBytes(16).toString('hex');
        cfg.sikkerhet = { ...(cfg.sikkerhet || {}), pin: { salt, hash: pinHash(pin, salt), satt: nå() } }; saveCfg();
        log('Slette-PIN er satt', 'ok');
        return json(res, 200, { ok: true, metoder: metoder() }), true;
      }
      return false;
    },
  };
};
module.exports.HANDLINGER = HANDLINGER;
