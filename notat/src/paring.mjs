// Paringen mot Skjold OS og den første skjermen sin logikk. Appens egen kode (før lå dette i en generert
// fil som viste en nettside i en ramme). Kontrollene er de samme som før:
// – appen ber om en kode, brukeren godkjenner i nettleseren, og appen henter tilgangen (202 betyr «vent»).
//   Adressene, porten og rutene står i innloggingPlassholder.mjs, og bare der.
// – tilgangen gjelder bare Notater sin tjeneste og sendes aldri til en annen server. Den holdes i minnet, og i
//   enhetens sikre lager (nøkkelring eller Keystore) der appen har et (sikker). Aldri i vanlige innstillinger.
// – bare https-adresser uten brukernavn, passord eller spørring blir brukt
// Fila har ingen avhengigheter til nettleseren, så testene kjører den direkte (test/paring.test.mjs).

import { APPNAVN, TJENESTENAVN, TJENESTEPORT, tjenesteAdresse, erLokalAdresse, OS, TJENESTE as RUTER } from './innloggingPlassholder.mjs';
import { kjennemerke, kort, pinFra, erPin, sammeUtsteder } from './tillit.mjs';

export const APP = APPNAVN, TJENESTE = TJENESTENAVN, PORT = TJENESTEPORT, FRIST_MS = 180000, VENT_MS = 1700;
// Samme nøkkel som før, så de som alt har vært gjennom oppstarten ikke får den på nytt.
export const NØKKEL = 'skjold.intro.v5.' + APP;

// Feil fra paringen har en kode, så skjermene kan vise hver sin melding (se innlogging.mjs).
const feil = (melding, kode) => Object.assign(Error(melding), { kode });
// Statuskodene fra Skjold OS (kontrakten, punkt 8). Tjenesten selv svarer 401 og 403 når tilgangen ikke gjelder.
const KODE = {
  start: { 400: 'ingen-tilgang', 403: 'ingen-tilgang', 429: 'for-mange-forsøk' },
  claim: { 401: 'utløpt', 404: 'avslått', 429: 'for-mange-forsøk' },
  tjeneste: { 401: 'ingen-tilgang', 403: 'ingen-tilgang', 429: 'for-mange-forsøk' }
};

// Adressen brukeren skriver (domene, eller lokal IP-adresse med port) blir til målet for godkjenningen.
export function godkjenningsmål(verdi) {
  const v = String(verdi ?? '').trim();
  if (!/^(?:https:\/\/)?[a-z0-9.-]+(?::[0-9]{1,5})?\/?$/i.test(v)) throw feil('Bruk et domenenavn eller en lokal IP-adresse med port.', 'ugyldig-adresse');
  let url;
  try { url = new URL(/^https:/i.test(v) ? v : 'https://' + v); } catch { throw feil('Kontroller adressen.', 'ugyldig-adresse'); }
  if (!url.hostname || url.port === '0') throw feil('Kontroller adressen.', 'ugyldig-adresse');
  return url.origin + OS.godkjenning + '#connect';
}

// Bare trygge mål blir brukt: https, ingen innlogging i adressen, ingen spørring, riktig app og riktig merke.
export function trygtMål(mål) {
  let url;
  try { url = new URL(mål); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search ||
      url.pathname !== OS.godkjenning || url.hash !== '#connect') return null;
  return url;
}

// Skal den første skjermen (velkomst) vises? I appen alltid til enheten er paret i denne økten.
// På nett bare på smal skjerm, og bare første gang.
export function skalVises({ native, smal, lager, demo = false }) {
  if (demo) return false;
  if (!native && !smal) return false;
  try {
    const lagret = lager.getItem(NØKKEL);
    if (lagret && (!native || !JSON.parse(lagret).device)) return false;
  } catch { /* Uleselig lagring: vis skjermen. */ }
  return true;
}

// Brukeren valgte en annen vei inn (egen server eller lokal konto). Husk at oppstarten er sett.
export function merkSett(lager) {
  try { lager.setItem(NØKKEL, JSON.stringify({ app: APP })); } catch { /* Privat nettleservindu. */ }
}

// plattform: window.Capacitor i appen. hent: fetch. lager: localStorage.
// sikker: enhetens sikre lager { les(), skriv(tekst), slett() }, eller ingenting der appen ikke har et.
export function lagParing({ plattform, hent, lager, sikker = null, vent = ms => new Promise(ferdig => setTimeout(ferdig, ms)), nå = Date.now, erSkjult = () => false }) {
  let aktiv, opptatt = false, stoppet = '';
  // Kjennemerket serveren oppgir nå (GET /api/trust). '' når serveren ikke har egen utsteder (404).
  const spørTillit = async sky => {
    let r;
    try { r = await tilSky('GET', sky + OS.tillit); } catch { throw feil('Ingen kontakt', 'ingen-kontakt'); }
    if (r.status === 404) return '';
    if (r.status !== 200) throw feil('Ingen kontakt', 'ingen-kontakt');
    return pinFra(r.data);
  };
  // Utstedersertifikatet hentes fra serveren, og appen regner selv ut kjennemerket. '' når det ikke lar seg hente.
  const regnUt = async sky => {
    try {
      const r = await tilSky('GET', sky + OS.utsteder, { responseType: 'arraybuffer' });
      if (r.status !== 200 || typeof r.data !== 'string') return '';
      return await kjennemerke(Uint8Array.from(atob(r.data), t => t.charCodeAt(0)));
    } catch { return ''; }
  };
  // Kall til Skjold OS går utenom nettleseren, så de sendes uten Origin og Cookie.
  const tilSky = (method, url, ekstra = {}) => plattform.nativePromise('CapacitorHttp', 'request',
    { method, url, disableRedirects: true, responseType: 'json', connectTimeout: 8000, readTimeout: 10000, ...ekstra });
  // Henter profilen og arbeidsområdet fra tjenesten med tilgangen.
  const lastTjeneste = async (server, token) => {
    const last = async sti => {
      let res;
      try { res = await hent(server + sti, { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit', redirect: 'error' }); }
      catch { throw feil('Ingen kontakt', 'ingen-kontakt'); }
      if (!res.ok || res.redirected) throw feil('Kunne ikke åpne tjenesten', KODE.tjeneste[res.status] || 'ugyldig-svar');
      return res.json().catch(() => null);
    };
    const user = await last(RUTER.profil);
    const workspace = await last(RUTER.område);
    if (!Number.isSafeInteger(user?.id) || !user.email || !Number.isSafeInteger(workspace?.version)) throw feil('Feil profil', 'ugyldig-svar');
    return { user, workspace };
  };
  // Resten av appen får aldri selve nøkkelen, bare ferdige hoder.
  const enhet = {
    get server() { return aktiv?.server; },
    get user() { return aktiv?.user; },
    get workspace() { return aktiv?.workspace; },
    headers(server) {
      if (!aktiv || server !== aktiv.server) throw Error('Serveren stemmer ikke.');
      return { Authorization: 'Bearer ' + aktiv.token };
    },
    // Sletter alltid tilgangen på enheten først, uansett hva serverne svarer. Så trekkes den tilbake hos
    // Skjold OS (F9) og hos tjenesten.
    logout() {
      const d = aktiv;
      aktiv = undefined;
      try { Promise.resolve(sikker?.slett()).catch(() => {}); } catch { /* Lageret svarer ikke. */ }
      if (!d) return;
      const hode = { Authorization: 'Bearer ' + d.token };
      if (d.sky) { try { Promise.resolve(tilSky('DELETE', d.sky + OS.økt, { headers: hode })).catch(() => {}); } catch { /* Ikke i appen. */ } }
      hent(d.server + RUTER.loggUt, { method: 'POST', headers: hode, credentials: 'omit', redirect: 'error' }).catch(() => {});
    }
  };

  // «Velkommen tilbake»: henter tilgangen fra det sikre lageret og spør Skjold OS om den fortsatt gjelder
  // Gir true når enheten er klar. Er tilgangen trukket tilbake, slettes den.
  async function gjenoppta() {
    if (!sikker || aktiv) return !!aktiv;
    let d;
    try { d = JSON.parse(await sikker.les() || 'null'); } catch { return false; }
    const gyldig = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.origin === u; } catch { return false; } };
    if (!d || !gyldig(d.sky) || !gyldig(d.server) || !/^skm_[a-f0-9]{64}$/.test(d.token)) return false;
    // Låst til en utsteder: kontroller kjennemerket før tilgangen sendes noe sted. Stemmer det ikke, stopper appen
    // og sender ingenting. Tilgangen blir liggende, og brukeren må godkjenne på nytt med kode.
    if (d.pin) {
      let nå;
      try { nå = await spørTillit(d.sky); } catch { return false; }
      if (!erPin(d.pin) || !erLokalAdresse(d.sky) || !sammeUtsteder(d.pin, nå)) { stoppet = 'utsteder-stemmer-ikke'; return false; }
    }
    let r;
    try { r = await tilSky('GET', d.sky + OS.økt, { headers: { Authorization: 'Bearer ' + d.token } }); }
    catch { return false; }   // uten nett: behold tilgangen og prøv igjen neste gang
    if (r.status === 401) { await Promise.resolve(sikker.slett()).catch(() => {}); return false; }
    if (r.status !== 200) return false;
    try { aktiv = { sky: d.sky, server: d.server, token: d.token, pin: d.pin || '', ...await lastTjeneste(d.server, d.token) }; }
    catch { return false; }
    return true;
  }

  // visKode({ kode, vert, kjennemerke }) viser koden i appen og svarer true når brukeren vil åpne godkjenningen.
  // avbryt.stopp settes av skjermen når brukeren avbryter ventingen.
  async function par(mål, visKode, avbryt = {}) {
    const url = trygtMål(mål);
    if (!url || opptatt) return false;
    opptatt = true;
    const sky = url.origin;
    try {
      const post = async (handling, data) => {
        let r;
        try { r = await tilSky('POST', sky + (handling === 'start' ? OS.parStart : OS.parKrav), { headers: { 'Content-Type': 'application/json' }, data }); }
        catch { throw feil('Ingen kontakt', 'ingen-kontakt'); }
        if (r.status === 202) return null;
        if (r.status !== 200) throw feil('Avvist', KODE[handling][r.status] || (r.status >= 500 ? 'ingen-kontakt' : 'avslått'));
        return r.data;
      };
      const { ref, proof, code, trust } = (await post('start', { app: TJENESTE })) || {};
      if (!/^[0-9a-f]{32}$/.test(ref) || !/^[0-9a-f]{64}$/.test(proof) || !/^\d{6}$/.test(code)) throw feil('Ugyldig kode', 'ugyldig-svar');
      const frist = nå() + FRIST_MS;
      // Lokal adresse med egen utsteder: appen regner selv ut kjennemerket fra utstedersertifikatet og viser det
      // sammen med koden. Sier serveren noe annet enn sertifikatet, stopper paringen. På et eget domene, eller når
      // serveren ikke har egen utsteder (trust er null), er det ingen låsing og ikke noe kjennemerke å vise.
      let pin = '';
      if (erLokalAdresse(sky) && pinFra(trust)) {
        const utregnet = await regnUt(sky);
        if (utregnet && !sammeUtsteder(utregnet, pinFra(trust))) throw feil('Utstederen stemmer ikke', 'utsteder-stemmer-ikke');
        pin = utregnet || pinFra(trust);
      }
      if (!await visKode({ kode: code, vert: url.host, kjennemerke: kort(pin) })) return false;
      // Bare referansen står i lenken. Beviset og koden forlater aldri appen denne veien.
      url.hash = 'pair-' + ref;
      await plattform.nativePromise('Browser', 'open', { url: url.href });
      const lukk = () => { plattform.nativePromise('Browser', 'close', {}).catch(() => {}); };
      while (nå() < frist) {
        await vent(VENT_MS);
        if (avbryt.stopp) { lukk(); return false; }
        if (erSkjult()) continue;
        const svar = await post('claim', { ref, proof });
        if (!svar) continue;
        if (svar.app !== TJENESTE || !/^skm_[a-f0-9]{64}$/.test(svar.token)) throw feil('Feil tilgang', 'ugyldig-svar');
        // Kjennemerket i svaret skal være det samme som brukeren fikk se. Ellers brukes ikke tilgangen.
        if (pin && !sammeUtsteder(pin, pinFra(svar.trust))) throw feil('Utstederen stemmer ikke', 'utsteder-stemmer-ikke');
        const server = tjenesteAdresse(sky);
        aktiv = { sky, server, token: svar.token, pin, ...await lastTjeneste(server, svar.token) };
        // I vanlige innstillinger lagres bare at enheten er paret. Selve tilgangen legges i det sikre lageret.
        lager.setItem(NØKKEL, JSON.stringify({ device: true }));
        if (sikker) await Promise.resolve().then(() => sikker.skriv(JSON.stringify(pin ? { sky, server, token: svar.token, pin } : { sky, server, token: svar.token }))).catch(() => {});
        lukk();
        return true;
      }
      throw feil('Tiden er ute', 'utløpt');
    } finally { opptatt = false; }
  }
  // Hvorfor «Velkommen tilbake» stoppet ('utsteder-stemmer-ikke'), eller tom tekst.
  return { enhet, par, gjenoppta, stoppet: () => stoppet };
}
