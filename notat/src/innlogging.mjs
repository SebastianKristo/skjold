// Innloggingslaget i Skjold Notat. Følger kontrakten Skjold-OS/Studio/INNLOGGING.md, versjon 0.4.
// Alle kall mot Skjold og mot appens egen server går herfra. Skjermene (Velkomst.jsx og Auth.jsx) kaller bare
// dette laget. Laget har ingen farger, ingen tekster til brukeren og ikke noe oppsett: det svarer med tilstander
// og feilkoder, og skjermene velger ordene (innloggingTekst.mjs).
// Alt laget trenger fra nettleseren og appen kommer inn utenfra (innloggingApp.js), så testene kjører det direkte.
import { lagParing, godkjenningsmål, skalVises, merkSett } from './paring.mjs';
import { osAdresse, cloudAdresse, OS, CLOUD, SKJOLD, SKJOLD_START, SKJOLD_KOBLE, METODER } from './innloggingPlassholder.mjs';

export { METODER };

export const KONTRAKT = '0.4';

// Kontraktens punkt 7.
export const TILSTAND = Object.freeze({ INGEN_SERVER: 'ingen-server', KLAR: 'klar', VENTER: 'venter', KREVER_KODE: 'krever-engangskode', INNLOGGET: 'innlogget', UTLOGGET: 'utlogget' });
// Brukeren lukket vinduet. Ikke en feil: skjermene går stille tilbake til «klar».
export const AVBRUTT = 'avbrutt';
export const FEIL = Object.freeze({
  // Kontraktens ni feil
  AVSLÅTT: 'avslått', UTLØPT: 'utløpt', FEIL_KODE: 'feil-kode', INGEN_KONTAKT: 'ingen-kontakt', INGEN_TILGANG: 'ingen-tilgang', FOR_MANGE: 'for-mange-forsøk',
  UGYLDIG_ADRESSE: 'ugyldig-adresse', UGYLDIG_SVAR: 'ugyldig-svar', LAGRING_FEILET: 'lagring-feilet',
  // Sertifikatlåsing: utstederen på den lokale adressen er ikke den brukeren godkjente
  UTSTEDER: 'utsteder-stemmer-ikke',
  // Appens egne, i tillegg
  MANGLER_DOMENE: 'mangler-domene', MANGLER_ADRESSE: 'mangler-adresse', UGYLDIG_PORT: 'ugyldig-port', HTTP_BARE_LOKALT: 'http-bare-lokalt',
  FANT_IKKE_SERVER: 'fant-ikke-server', INGEN_PÅ_KONTOEN: 'ingen-på-kontoen', SVARER_IKKE: 'serveren-svarer-ikke',
  MANGLER_EPOST: 'mangler-epost', MANGLER_PASSORD: 'mangler-passord', MANGLER_FELT: 'mangler-felt', KREVER_KODE: 'krever-kode',
  IKKE_SKJOLD: 'ikke-skjold', IKKE_KLAR: 'ikke-klar', SERVER: 'server'
});
export const KONTRAKTFEIL = Object.freeze([FEIL.AVSLÅTT, FEIL.UTLØPT, FEIL.FEIL_KODE, FEIL.INGEN_KONTAKT, FEIL.INGEN_TILGANG, FEIL.FOR_MANGE, FEIL.UGYLDIG_ADRESSE, FEIL.UGYLDIG_SVAR, FEIL.LAGRING_FEILET]);

export class InnloggingsFeil extends Error {
  constructor(kode, detalj = {}) { super(kode); this.name = 'InnloggingsFeil'; this.kode = kode; this.detalj = detalj; }
}
const feil = (kode, detalj) => new InnloggingsFeil(kode, detalj);

// Svarkoden fra en server blir til en av kontraktens feil.
export function fraStatus(status) {
  if (status === 401 || status === 410) return FEIL.UTLØPT;
  if (status === 403) return FEIL.INGEN_TILGANG;
  if (status === 429) return FEIL.FOR_MANGE;
  if (status === 0 || status >= 500) return FEIL.INGEN_KONTAKT;
  return FEIL.AVSLÅTT;
}
// Alt som kastes blir til en InnloggingsFeil. Meldinger fra serveren følger med som detalj, aldri som kode.
export function tolk(e) {
  if (e instanceof InnloggingsFeil) return e;
  if (e?.avbrutt) return feil(AVBRUTT);
  if (e?.kode && Object.values(FEIL).includes(e.kode)) return feil(e.kode);
  if (e?.needTotp) return feil(FEIL.KREVER_KODE, { melding: e.message });
  if (e?.name === 'TypeError' || e?.name === 'TimeoutError' || e?.name === 'AbortError') return feil(FEIL.INGEN_KONTAKT);
  return feil(FEIL.SERVER, { melding: e?.message || '' });
}

// Kontraktens punkt 3: hvilke funksjoner appen har, hvor de gjennomføres og hvilken rute de kaller i dag.
// sted: 'appen' | 'systemvindu' (nettleser eller systemets innloggingsvindu) | 'mangler' | 'gjelder-ikke'.
// Rutene kommer fra plassholderfila. En tom rute der gir «mangler» her.
const medRute = (navn, sted, rute, tekst) => ({ navn, sted: rute ? sted : 'mangler', rute: rute ? tekst : '' });
const start = id => SKJOLD[id] && `<egen server>${SKJOLD[id]}?metode=${METODER[id]}`;
export const FUNKSJONER = Object.freeze({
  F1: medRute('Logg inn med Skjold', 'systemvindu', OS.parStart, `POST <Skjold OS>${OS.parStart} og ${OS.parKrav} (appen); <egen server>${SKJOLD_START}`),
  F2: medRute('Passnøkkel', 'systemvindu', SKJOLD.F2, start('F2')),
  F3: medRute('QR-kode', 'systemvindu', SKJOLD.F3, start('F3')),
  F4: medRute('Passord og tofaktor', 'systemvindu', SKJOLD.F4, start('F4')),
  F5: { navn: 'Finn eller bytt server', sted: 'appen', rute: 'ingen (ett domene, lagret på enheten og i det delte lageret)' },
  F6: medRute('Opprett konto', 'systemvindu', CLOUD.F6, `<Skjold Cloud>${CLOUD.F6}`),
  F7: medRute('Glemt passord', 'systemvindu', SKJOLD.F7, start('F7')),
  F8: { navn: 'Velkommen tilbake', sted: 'appen', rute: `lagret økt mot egen server; paret enhet: GET <Skjold OS>${OS.økt} (krever sikkert lager)` },
  F9: medRute('Logg ut', 'appen', SKJOLD.F9, `DELETE <Skjold OS>${SKJOLD.F9}, utlogging hos tjenesten og hos egen server`),
  V1: { navn: 'Bruk lokal server', sted: 'appen', rute: '<egen server>/api/health, /api/setup, /api/sso/config, /api/login, /api/register, /api/setup/admin, /api/sso/start' },
  V2: { navn: 'Fortsett lokalt', sted: 'gjelder-ikke', rute: 'ingen (appen krever konto; valget åpner V1)' },
  V3: { navn: 'Demo', sted: 'appen', rute: 'ingen (?demo=1, egne eksempeldata)' }
});

// V3: hvor inngangen til demoen står (kontraktens punkt 9). iPhone og iPad: én lenke på første skjerm.
// Android: ingen inngang. Nett og Mac: som før.
export const demoInngang = plattform => plattform === 'ios' ? 'første-skjerm' : plattform === 'android' ? 'ingen' : 'som-før';

// Kontraktens tilstander, regnet ut fra det appen vet.
export function tilstand({ server = '', domene = '', innlogget = false, venter = false, kreverKode = false, harVærtInne = false } = {}) {
  if (innlogget) return TILSTAND.INNLOGGET;
  if (kreverKode) return TILSTAND.KREVER_KODE;
  if (venter) return TILSTAND.VENTER;
  if (!server && !domene) return TILSTAND.INGEN_SERVER;
  return harVærtInne ? TILSTAND.UTLOGGET : TILSTAND.KLAR;
}

// V1: adressene som prøves for det brukeren skrev. Auto: HTTPS, så HTTP, så standardporten.
export const STANDARD_PORT = 8081;   // web-appen i docker-compose
export function kandidater(tekst, protokoll, port) {
  let t = tekst.trim().replace(/\/+$/, '');
  if (!t) return [];
  const harProtokoll = /^https?:\/\//i.test(t);
  if (harProtokoll) { if (protokoll === 'auto') { const u = new URL(t); if (port) u.port = String(port); return [u.origin + u.pathname.replace(/\/$/, '')]; } t = t.replace(/^https?:\/\//i, ''); }
  const [vert, ...sti] = t.split('/');
  const harPort = /:\d+$/.test(vert);
  const v = port ? vert.replace(/:\d+$/, '') + ':' + port : vert;
  const rest = sti.length ? '/' + sti.join('/') : '';
  if (protokoll === 'https') return [`https://${v}${rest}`];
  if (protokoll === 'http') return [`http://${v}${rest}`];
  const ut = [`https://${v}${rest}`, `http://${v}${rest}`];
  if (!port && !harPort) ut.push(`http://${vert}:${STANDARD_PORT}${rest}`);
  return ut;
}

// Svaret når Skjold Cloud sender brukeren tilbake til nettappen (?skjold_innlogging=…&skjold_kode=…).
// Gir { state, kode, rest } eller null. rest er spørringen uten disse feltene.
export function skjoldRetur(søk) {
  const q = new URLSearchParams(søk || ''), state = q.get('skjold_innlogging'), kode = q.get('skjold_kode');
  if (!state && !q.has('skjold_innlogging_feil')) return null;
  q.delete('skjold_innlogging'); q.delete('skjold_kode'); q.delete('skjold_innlogging_feil');
  return { state: /^[\w-]{16,}$/.test(state || '') && kode ? state : '', kode: kode || '', rest: q.toString() };
}

// F5: ett Skjold-domene, lagret slik brukeren skrev det. Nøkkelen er den Skjold-appene alt deler.
// De to andre nøklene er fra eldre utgaver av Notater og leses som reserve.
export const DOMENE = 'skjold.installasjon.v1', DOMENE_ELDRE = ['skjold.installasjon.v2', 'skjold.velkomst.domene'];
const VERT = /^(?=.{1,253}$)[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$/;
// Domenet slik brukeren skrev det, uten «https://». Tom tekst når det ikke er en adresse.
export function rensDomene(tekst) {
  const d = String(tekst ?? '').trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/+$/, '');
  return VERT.test(d) ? d : '';
}

// avh: { plattform, hent, lager, erSkjult, iAppen, ios, tidsavbrudd, vindu: { loggInn, finn, nyInnlogging, åpne },
//        finn: { url, redirect, tolk, skjema }, server: { lagreAdresser, velg, erLokal, søk },
//        delt: { les() → domenet, skriv(domene) } (lageret som deles mellom Skjold-appene, eller ingenting),
//        sikker: { les(), skriv(tekst), slett() } (nøkkelring eller Keystore, eller ingenting) }
export function lagInnlogging(avh) {
  const { hent, lager } = avh;
  const paring = lagParing({ plattform: avh.plattform, hent, lager, sikker: avh.sikker || null, erSkjult: avh.erSkjult });
  const json = async (url, valg) => {
    let r;
    try { r = await hent(url, valg); } catch (e) { throw tolk(e); }
    return { r, j: await r.json().catch(() => ({})) };
  };
  const post = (url, data) => json(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const trygt = async f => { try { return await f(); } catch (e) { throw tolk(e); } };

  const les = k => { try { return lager.getItem(k) || ''; } catch { return ''; } };
  // Én verdi. Finnes bare en eldre, flyttes den til den felles nøkkelen og de gamle ryddes bort.
  function skjoldDomene() {
    let d = rensDomene(les(DOMENE));
    if (!d) {
      d = DOMENE_ELDRE.map(k => rensDomene(les(k))).find(Boolean) || '';
      if (d) { try { lager.setItem(DOMENE, d); } catch { /* Privat nettleservindu. */ } }
    }
    if (d) { try { DOMENE_ELDRE.forEach(k => lager.removeItem(k)); } catch { /* ignorer */ } }
    return d;
  }
  const lagreDomene = d => { try { lager.setItem(DOMENE, d); DOMENE_ELDRE.forEach(k => lager.removeItem(k)); } catch { /* Privat nettleservindu. */ } };
  // Adressene regnes ut fra det ene domenet i plassholderfila. Skjermene kjenner bare domenet.
  const domene = () => { const d = skjoldDomene(); if (!d) throw feil(FEIL.MANGLER_DOMENE); return d; };
  const cloud = () => cloudAdresse(domene());

  // Første server på lista som svarer på /api/health.
  async function finnServer(liste, ms = 6000) {
    for (const u of liste) {
      const r = await hent(u + '/api/health', { signal: avh.tidsavbrudd?.(ms) }).catch(() => null);
      if (r && r.ok) return u;
    }
    return null;
  }
  const lagre = svarer => {
    const lokalUrl = avh.server.erLokal(svarer) ? svarer : '', eksternUrl = avh.server.erLokal(svarer) ? '' : svarer;
    avh.server.lagreAdresser(lokalUrl, eksternUrl); avh.server.velg();
    return { server: svarer, lokalUrl, eksternUrl };
  };
  // Innlogging i et eget vindu (Skjold eller annen SSO). Appen venter på engangskoden og bytter den mot økten.
  // iPhone og iPad: Apples innloggingsvindu, og passnøkkel når ingen metode er valgt.
  async function iVindu(base, start, økt, metode = '') {
    if (!metode && start === SKJOLD_START && avh.ios) metode = METODER.F2;
    const { state, verifier, challenge } = avh.vindu.nyInnlogging();
    const j = await avh.vindu.loggInn(base, { start: `${start}?state=${state}&challenge=${challenge}&metode=${metode}`, state, verifier });
    await økt.useToken(j.token, j.email, base);
  }

  return {
    kontrakt: KONTRAKT, funksjoner: FUNKSJONER, enhet: paring.enhet,

    // ── oppstart: skal velkomsten vises, og har brukeren valgt en annen vei inn
    skalViseVelkomst: ({ smal, demo }) => skalVises({ native: avh.iAppen, smal, lager, demo }),
    merkSett: () => merkSett(lager),

    // ── F5: Skjold-domenet brukeren hører til. Ingen fast adresse i appen, og bare én lagret verdi.
    skjoldDomene,
    // Leser lageret som deles mellom Skjold-appene, så domenet bare skrives én gang. Gir domenet, eller tom tekst.
    async hentDeltDomene() {
      const lokalt = skjoldDomene();
      if (lokalt || !avh.delt) return lokalt;
      let d = '';
      try { d = rensDomene(await avh.delt.les()); } catch { /* Lageret finnes ikke på denne enheten. */ }
      if (d) lagreDomene(d);
      return d;
    },
    // Målet for godkjenningen for det lagrede domenet.
    godkjenningsmål: () => godkjenningsmål(osAdresse(domene())),
    // Gir målet for godkjenningen, eller kaster ugyldig-adresse. Domenet lagres på enheten og i det delte lageret.
    settSkjoldDomene(tekst) {
      let mål;
      const d = rensDomene(tekst);
      if (!d || /^http:/i.test(String(tekst).trim())) throw feil(FEIL.UGYLDIG_ADRESSE);
      try { mål = godkjenningsmål(osAdresse(d)); } catch { throw feil(FEIL.UGYLDIG_ADRESSE); }
      lagreDomene(d);
      try { Promise.resolve(avh.delt?.skriv(d)).catch(() => {}); } catch { /* Lageret finnes ikke på denne enheten. */ }
      return mål;
    },
    // ── F8 for paret enhet: tilgangen hentes fra det sikre lageret og kontrolleres hos Skjold OS.
    gjenoppta: () => paring.gjenoppta().catch(() => false),
    // Feilen som stoppet «Velkommen tilbake» (utstederen stemmer ikke), eller ingenting.
    stoppet: () => paring.stoppet() ? feil(paring.stoppet()) : null,

    // ── F1 i appen: paring mot Skjold OS. visKode({ kode, vert }) svarer true når brukeren vil åpne godkjenningen.
    // Gir true (paret), false (avbrutt) eller kaster en av kontraktens feil.
    par: (mål, visKode, avbryt) => trygt(() => paring.par(mål, visKode, avbryt)),

    // ── F1–F4 og F7 mot serveren appen alt bruker (Skjold-rutene på egen server)
    loggInnMedSkjold: (base, metode, økt) => trygt(() => iVindu(base, SKJOLD_START, økt, metode)),
    // ── F1–F4 og F7 uten serveradresse: Skjold Cloud finner Notat-serveren på kontoen, og appen logger inn der.
    finnMedSkjold: (metode, økt) => trygt(async () => {
      const { state } = avh.vindu.nyInnlogging();
      const svar = await avh.vindu.finn(avh.finn.url({ cloud: cloud(), tjeneste: 'notat', redirectUri: avh.finn.redirect(avh.finn.skjema), state, metode: metode || (avh.ios ? 'passkey' : 'valg') }), state);
      const r = avh.finn.tolk(svar, state);
      if (r.type === 'avbrutt') throw feil(AVBRUTT);
      if (r.type === 'ingen') throw feil(FEIL.INGEN_PÅ_KONTOEN);
      if (r.type === 'feil') throw feil(FEIL.SERVER, { melding: r.melding });
      const svarer = await finnServer([r.server]);
      if (!svarer) throw feil(FEIL.SVARER_IKKE, { navn: r.navn || '', server: r.server });
      const valgt = lagre(svarer);
      return { ...valgt, loggInn: () => trygt(() => iVindu(svarer, SKJOLD_START, økt)) };
    }),
    // Nettappen åpnet fra Skjold Cloud: bytt engangskoden mot økten.
    byttSkjoldKode: (base, state, kode, økt) => trygt(async () => {
      const { r, j } = await post(`${base}/api/sso/token`, { state, kode });
      if (r.status !== 200 || !j.token) throw feil(FEIL.UTLØPT, { melding: j.error || '' });
      await økt.useToken(j.token, j.email, base);
    }),
    // Innstillingene: legg Skjold til en konto på egen server. api er appens innloggede kall mot serveren.
    // Hemmeligheten blir i appen. Serveren får bare hashen. Gir true når kontoen er koblet.
    kobleTilSkjold: (base, api) => trygt(async () => {
      const { verifier, challenge } = avh.vindu.nyInnlogging();
      const { state, start } = await api(SKJOLD_KOBLE, { method: 'POST', body: JSON.stringify({ challenge }) });
      return !!(await avh.vindu.loggInn(base, { start, state, verifier })).linked;
    }),
    // ── F6: søknad om konto hos Skjold
    beOmKonto: () => trygt(async () => { if (!CLOUD.F6) throw feil(FEIL.IKKE_KLAR); await avh.vindu.åpne(cloud() + CLOUD.F6); }),

    // ── V1: appens egen server
    // Hva serveren tilbyr: { info, sso }. info.old betyr en eldre server uten /api/setup.
    hentOppsett: base => trygt(async () => {
      const [info, sso] = await Promise.all([
        hent(base + '/api/setup').then(r => r.ok ? r.json() : r.status === 404 ? { old: true } : Promise.reject(feil(fraStatus(r.status), { status: r.status }))),
        hent(base + '/api/sso/config').then(r => r.ok ? r.json() : null).catch(() => null)
      ]);
      return { info, sso };
    }),
    søkPåHjemmenett: (port, vedTreff, stoppet) => avh.server.søk(port, vedTreff, stoppet),
    // Finner serveren på den lokale og den eksterne adressen og lagrer begge.
    kobleTilEgenServer: ({ lokal, ekstern, protokoll, port }) => trygt(async () => {
      if (!lokal.trim() && !ekstern.trim()) throw feil(FEIL.MANGLER_ADRESSE);
      if (port && !/^\d{1,5}$/.test(port)) throw feil(FEIL.UGYLDIG_PORT);
      let lListe = [], eListe = [];
      try { lListe = kandidater(lokal, protokoll, port); eListe = kandidater(ekstern, protokoll, port); } catch { throw feil(FEIL.UGYLDIG_ADRESSE); }
      // HTTP bare til adresser på lokalnettet (kontraktens punkt 10).
      const trygg = u => !/^http:/i.test(u) || avh.server.erLokal(u);
      if ([...lListe, ...eListe].length && ![...lListe, ...eListe].some(trygg)) throw feil(FEIL.HTTP_BARE_LOKALT);
      lListe = lListe.filter(trygg); eListe = eListe.filter(trygg);
      const l = lListe.length ? await finnServer(lListe, 3000) : null;
      const u = eListe.length ? await finnServer(eListe) : null;
      if (!l && !u) throw feil(FEIL.FANT_IKKE_SERVER, { adresse: lListe[0] || eListe[0] });
      // Lagre begge: det som svarte, ellers adressen slik den mest sannsynlig virker (http hjemme, https ute).
      const ut = (tekst, auto) => kandidater(tekst, protokoll === 'auto' ? auto : protokoll, port)[0] || '';
      const eller = (svarte, liste, tekst, auto) => svarte || (liste.length ? [ut(tekst, auto)].filter(trygg)[0] || liste[0] : '');
      const lokalUrl = eller(l, lListe, lokal, 'http'), eksternUrl = eller(u, eListe, ekstern, 'https');
      avh.server.lagreAdresser(lokalUrl, eksternUrl); avh.server.velg();
      return { server: l || u, lokalUrl, eksternUrl };
    }),
    // E-post og passord (og engangskode) mot egen server. registrer: opprett konto på serveren.
    loggInn: (økt, { email, password, code }, registrer = false) => trygt(async () => {
      if (!email.trim()) throw feil(FEIL.MANGLER_EPOST);
      if (!password) throw feil(FEIL.MANGLER_PASSORD);
      await økt.login(email.trim(), password, registrer, code);
    }),
    lagAdministrator: (base, { name, email, password }, økt) => trygt(async () => {
      if (!email.trim() || !password) throw feil(FEIL.MANGLER_FELT);
      const { r, j } = await post(base + '/api/setup/admin', { name, email, password });
      if (!r.ok) throw feil(r.status === 403 ? FEIL.INGEN_TILGANG : FEIL.SERVER, { status: r.status, melding: j.error || '' });
      await økt.useToken(j.token, j.email, base);
    }),
    loggInnMedSso: (base, økt) => trygt(() => iVindu(base, '/api/sso/start', økt)),

    // ── F9: trekk tilgangen tilbake. økt.logout rydder også enhetstilgangen (sync.js).
    loggUt: økt => økt.logout()
  };
}
