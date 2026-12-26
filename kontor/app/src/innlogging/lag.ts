import * as Crypto from 'expo-crypto';
import { AppState, Linking, Platform } from 'react-native';
import { ApiError, api, normalizeUrl } from '../api';
import { finnMedSkjold, loginWithSkjold } from '../skjoldLogin';
import { harKonto, lagreDomene, lesDomene, merkKonto } from './domene';
import { getSecret, setSecret } from '../storage';
import { gyldigTillit, kjennemerke, pinFraSertifikat, sammeUtsteder } from '../logikk/tillit';
import { PARING_MS, gyldigParStart, gyldigTilgang, osVert } from '../logikk/studio';
import { RUTER, SKJOLD_METODE, TJENESTE, cloudAdresse, erLokal, godkjenningsLenke, kontoAdresse, osAdresse, tjenesteAdresse, utloggingsAdresse } from './plassholder';
import { InnloggingFeil, feilFraParing, feilFraServer, har, harDemo, kanTrekkesTilbake, tilstand, type FunksjonId, type Tilstand } from '../logikk/innlogging';

// Innloggingslaget (kontrakten Skjold-OS/Studio/INNLOGGING.md, se src/logikk/innlogging.ts): den ene modulen som gjør
// alle kall mot Skjold og mot appens egen server (Skjold Drive) når du logger inn og ut. Skjermene kaller bare denne
// og gjør ingen nettverkskall selv. Her står ingen farger, tekster eller oppsett: laget gir tilstander og feil
// (InnloggingFeil med slag), og skjermene bestemmer hvordan de vises.
//
// To adresser, som ikke blandes:
//   Skjold-domenet (F5): Skjold OS-installasjonen du hører til. Du oppgir det selv, én gang; appen har ingen fast
//     adresse. Én lagret verdi (./domene.ts). Adressene til Skjold OS, Skjold Cloud og appens tjeneste regnes ut fra
//     domenet i ./plassholder.ts, der også rutene hos Skjold står. Denne fila har ingen adresseregler eller ruter.
//   Appens egen server (V1): adressen til Skjold Drive, når du kobler rett til den uten Skjold-konto.
//
// Passordet til Skjold-kontoen er aldri innom appen. Koden, beviset og nøkkelen logges ikke og står aldri i en adresse.


export interface Paring {
  /** Skjold-domenet slik brukeren skrev det. */
  domene: string;
  /** Koden brukeren skriver inn hos Skjold. */
  kode: string;
  ref: string;
  proof: string;
  /** Når koden slutter å gjelde. */
  frist: number;
  /** Serverens kjennemerke på lokal adresse, til sammenligning med nettleseren. Tomt når serveren ikke har et. */
  kjennemerke: string;
  /** Utstederen appen låser seg til når koblingen er godkjent. Bare på lokal adresse. */
  pin: string;
}

let venter = false;
let harVærtInnlogget = false;
let domene = '';
let engangskode = false;
let utstederFeil = false;

// Utstederen appen er låst til (sertifikatlåsing på lokal adresse): i enhetens sikre lager, sammen med tilgangen.
// Deles ikke med andre apper.
const UTSTEDER = 'skjold.kontor.utsteder';
async function lagretUtsteder(): Promise<{ vert: string; pin: string } | null> {
  try {
    const v = JSON.parse((await getSecret(UTSTEDER)) || 'null') as { vert?: unknown; pin?: unknown } | null;
    return v && typeof v.vert === 'string' && typeof v.pin === 'string' ? { vert: v.vert, pin: v.pin } : null;
  } catch { return null; }
}

/** pin regnet ut fra utstedersertifikatet serveren deler ut. Null når det ikke kan hentes. Sertifikatkontrollen er aldri slått av. */
async function pinFraServeren(vert: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const svar = await fetch(osAdresse(vert) + RUTER.utsteder, { credentials: 'omit', redirect: 'error', signal });
    if (!svar.ok) return null;
    return await pinFraSertifikat(new Uint8Array(await svar.arrayBuffer()), async (der) => {
      const sum = new Uint8Array(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, der as unknown as BufferSource));
      return Array.from(sum, (b) => b.toString(16).padStart(2, '0')).join('');
    });
  } catch { return null; }
}

/** Gjør en feil fra modulene under om til en feil med slag. */
function somFeil(e: unknown): InnloggingFeil {
  if (e instanceof InnloggingFeil) return e;
  if (e instanceof ApiError) {
    // Bare det serveren selv sa følger med; ellers har skjermene sin egen melding for feilen.
    const sagt = e.body && typeof e.body === 'object' ? ((e.body as { message?: unknown }).message ?? (e.body as { error?: unknown }).error) : '';
    return new InnloggingFeil(feilFraServer(e.status), typeof sagt === 'string' ? sagt : '');
  }
  return new InnloggingFeil('avslått', e instanceof Error ? e.message : '');
}
async function forsøk<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { throw somFeil(e); }
}

async function par(domene: string, kall: 'start' | 'claim', body: Record<string, string>, signal: AbortSignal) {
  // Ingen informasjonskapsler, og ingen omdirigering til en annen vert.
  const svar = await fetch(osAdresse(domene) + (kall === 'start' ? RUTER.parStart : RUTER.parClaim), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    credentials: 'omit', redirect: 'error', signal,
  });
  if (!svar.ok || svar.redirected) throw new InnloggingFeil(feilFraParing(kall, svar.redirected ? 0 : svar.status));
  return svar.status === 202 ? null : (svar.json() as Promise<unknown>);
}

export const innlogging = {
  /** Tilstanden akkurat nå (kontraktens punkt 6). */
  tilstand: (): Tilstand => tilstand({ innlogget: api.loggedIn, venter, domene, harVærtInnlogget, engangskode }),

  /** Har appen funksjonen (F1–F9, V1–V3)? Skjermene skjuler valg som mangler. */
  har: (id: FunksjonId): boolean => har(id),

  // ── F5 og F8: Skjold-domenet ──────────────────────────────────────────────────────────────────────────────────

  /** Domenet som er lagret, fra lageret Skjold-appene deler. Tomt når ingen app har fått et (da vises domenefeltet). */
  async husketDomene(): Promise<string> {
    domene = await lesDomene();
    return domene;
  },

  /** F5: kontrollerer og lagrer det brukeren skrev. Gir verten (uten https://). Kaster 'ugyldig-adresse' eller 'lagring-feilet'. */
  async settDomene(skrevet: string): Promise<string> {
    const vert = osVert(skrevet);
    if (!vert) throw new InnloggingFeil('ugyldig-adresse');
    await lagreDomene(vert);
    domene = vert;
    return vert;
  },

  /** F8: har denne appen vært logget inn med Skjold før? Da tilbys «Velkommen tilbake». */
  harKonto: (): Promise<boolean> => harKonto(),

  /** Glemmer at appen har vært logget inn. Domenet blir stående; det byttes bare i F5. */
  glemKonto: (): Promise<void> => merkKonto(false),

  // ── F1: Logg inn med Skjold (paring) ──────────────────────────────────────────────────────────────────────────

  /** Ber Skjold om en kode. Kaster 'ingen-kontakt', 'ingen-tilgang' eller 'for-mange-forsøk'. */
  async startGodkjenning(skrevet: string, signal: AbortSignal): Promise<Paring> {
    const vert = osVert(skrevet);
    if (!vert) throw new InnloggingFeil('ugyldig-adresse');
    let svar: unknown;
    try { svar = await par(vert, 'start', { app: TJENESTE }, signal); } catch (e) { throw e instanceof InnloggingFeil ? e : new InnloggingFeil('ingen-kontakt'); }
    if (!gyldigParStart(svar)) throw new InnloggingFeil('ugyldig-svar');
    domene = vert;
    // Lokal adresse: serverens kjennemerke vises sammen med koden. Stemmer ikke sertifikatet serveren deler ut med
    // det den oppgir, stopper appen.
    let pin = '';
    if (erLokal(vert)) {
      const oppgitt = gyldigTillit((svar as { trust?: unknown }).trust);
      const regnet = oppgitt ? await pinFraServeren(vert, signal) : null;
      if (oppgitt && regnet && regnet !== oppgitt.pin) throw new InnloggingFeil('ugyldig-svar');
      pin = oppgitt?.pin ?? '';
    }
    return { domene: vert, kode: svar.code, ref: svar.ref, proof: svar.proof, frist: Date.now() + PARING_MS, kjennemerke: kjennemerke(pin), pin };
  },

  /** Åpner godkjenningen hos Skjold i systemnettleseren. Bare referansen står i lenken. */
  åpneGodkjenning: (p: Paring, navn: string): Promise<unknown> => Linking.openURL(godkjenningsLenke(p.domene, navn, p.ref)),

  /** Venter til brukeren har godkjent, henter kontoen og lagrer tilgangen sikkert. Kaster 'avslått', 'utløpt' m.fl. */
  async ventPåGodkjenning(p: Paring, signal: AbortSignal): Promise<void> {
    const drive = tjenesteAdresse(p.domene);
    venter = true;
    try {
      while (Date.now() < p.frist) {
        await new Promise<void>((ferdig) => setTimeout(ferdig, 1800));
        if (signal.aborted) return;
        if (AppState.currentState !== 'active') continue;
        let svar: unknown;
        try { svar = await par(p.domene, 'claim', { ref: p.ref, proof: p.proof }, signal); } catch (e) {
          if (signal.aborted) return;
          if (e instanceof InnloggingFeil) throw e;
          continue; // nettet falt ut et øyeblikk: prøv igjen til fristen
        }
        if (!svar) continue;
        if (!gyldigTilgang(svar, TJENESTE)) throw new InnloggingFeil('ugyldig-svar');
        // Utstederen må være den samme som da koden ble vist.
        const nå = gyldigTillit((svar as { trust?: unknown }).trust);
        if (p.pin && sammeUtsteder(p.pin, nå) !== 'lik') throw new InnloggingFeil('ugyldig-svar');
        // Nøkkelen sendes bare til tjenesten på den samme verten som brukeren valgte.
        const meg = await fetch(drive + RUTER.meg, { headers: { Authorization: 'Bearer ' + svar.token }, credentials: 'omit', redirect: 'error', signal })
          .catch(() => null);
        if (signal.aborted) return;
        if (!meg || meg.redirected) throw new InnloggingFeil('ingen-kontakt');
        if (!meg.ok) throw new InnloggingFeil('ingen-tilgang');
        const profil: unknown = await meg.json().catch(() => null);
        if (signal.aborted) return;
        if (!profil || typeof profil !== 'object') throw new InnloggingFeil('ugyldig-svar');
        // Tilgangen lagres i enhetens sikre lager (src/storage.ts: nøkkelring og Keystore).
        try { await api.useSkjoldDevice(drive, svar.token, profil); } catch { throw new InnloggingFeil('lagring-feilet'); }
        // Lås til utstederen: lagres sammen med adressen og tilgangen. Uten kjennemerke: ingen låsing.
        try { await setSecret(UTSTEDER, p.pin ? JSON.stringify({ vert: p.domene, pin: p.pin }) : null); } catch { throw new InnloggingFeil('lagring-feilet'); }
        utstederFeil = false;
        await merkKonto(true).catch(() => undefined);
        harVærtInnlogget = true;
        return;
      }
      throw new InnloggingFeil('utløpt');
    } finally {
      venter = false;
    }
  },

  // ── F2, F3, F4 og F7: passnøkkel, QR-kode, passord og glemt passord hos Skjold ────────────────────────────────
  // I dag i systemets nettleserark (src/skjoldLogin.ts). Når Skjold har ruter appen kan kalle, byttes innholdet her.

  /** Logger inn med Skjold-kontoen på den måten brukeren valgte (F2, F3, F4 eller F7). «avbrutt» er ikke en feil. */
  medSkjold: (id: 'F2' | 'F3' | 'F4' | 'F7') => forsøk(async (): Promise<{ type: 'innlogget' } | { type: 'server'; server: string } | { type: 'avbrutt' } | { type: 'ingen' }> => {
    if (!domene) throw new InnloggingFeil('ugyldig-adresse');
    if (!RUTER[id]) throw new InnloggingFeil('ingen-tilgang');
    const svar = await finnMedSkjold(TJENESTE, SKJOLD_METODE[id], cloudAdresse(domene), RUTER[id]);
    if (svar.type === 'feil') throw new InnloggingFeil('ugyldig-svar', svar.melding);
    if (svar.type === 'innlogget') { harVærtInnlogget = true; await merkKonto(true).catch(() => undefined); }
    return svar.type === 'server' ? { type: 'server', server: svar.server } : svar;
  }),

  /** «Logg inn med Skjold» mot en bestemt Drive-server (etter sjekkServer). */
  medSkjoldPåServer: (server: string, metode = '') => forsøk(async () => {
    const svar = await loginWithSkjold(server, metode === 'passkey', metode);
    if (svar === 'ok') harVærtInnlogget = true;
    return svar;
  }),

  /** F6: søknad om konto hos Skjold. */
  async opprettKonto(): Promise<void> {
    const adresse = domene ? kontoAdresse(domene) : '';
    if (!adresse) throw new InnloggingFeil('ugyldig-adresse');
    await Linking.openURL(adresse).catch(() => { throw new InnloggingFeil('ingen-kontakt'); });
  },

  // ── V1: appens egen server (Skjold Drive) ─────────────────────────────────────────────────────────────────────

  /** Adressen appen sist var koblet til. */
  lokalServer: (): string => api.serverUrl || '',

  /** Kontrollerer at adressen er Skjold Drive. `annet` er navnet når det er en annen tjeneste. */
  sjekkServer: (skrevet: string) => forsøk(async (): Promise<{ server: string; versjon: string; skjold: boolean; annet: string }> => {
    const server = normalizeUrl(skrevet);
    const info = await api.client.systemInfo(server);
    return { server, versjon: info.version, skjold: info.skjold.login, annet: info.name && !/drive/i.test(info.name) ? info.name : '' };
  }),

  /**
   * Logger inn med kontoen i Skjold Drive. Passordet sendes bare til den serveren. Har kontoen tofaktor, svarer
   * laget 'krever-engangskode'; kall da en gang til med koden. Kaster 'feil-kode' m.fl.
   */
  loggInnLokalt: (server: string, bruker: string, passord: string, kode?: string) => forsøk(async (): Promise<'innlogget' | 'krever-engangskode'> => {
    let svar;
    try { svar = await api.client.login(server, bruker, passord, kode || undefined); } catch (e) {
      const vilHaKode = e instanceof ApiError && e.status === 401 && Boolean((e.body as { two_factor?: boolean } | undefined)?.two_factor);
      if (vilHaKode && !kode) { engangskode = true; return 'krever-engangskode'; }
      throw e;
    }
    engangskode = false;
    try { await api.saveSession(server, svar.token, svar.user); } catch { throw new InnloggingFeil('lagring-feilet'); }
    harVærtInnlogget = true;
    return 'innlogget';
  }),

  // ── Sertifikatlåsing på lokal adresse ─────────────────────────────────────────────────────────────────────────

  /**
   * Kontrollerer at serveren fortsatt har utstederen appen låste seg til. 'ulik' betyr stopp: skjermen sier fra, og
   * eneste vei videre er ny godkjenning med kode (glemTilgang). Uten lås, på offentlig adresse og i demo: 'ingen'.
   * Får appen ikke kontakt, er svaret 'ukjent' (ingenting er avgjort).
   */
  async kontrollerUtsteder(): Promise<'lik' | 'ulik' | 'ingen' | 'ukjent'> {
    if (api.demo || !api.loggedIn || Platform.OS === 'web') return 'ingen';
    const lås = await lagretUtsteder();
    if (!lås || !erLokal(lås.vert)) return 'ingen';
    let svar: Response;
    try { svar = await fetch(osAdresse(lås.vert) + RUTER.tillit, { credentials: 'omit', redirect: 'error' }); } catch { return 'ukjent'; }
    if (!svar.ok && svar.status !== 404) return 'ukjent';
    const nå = svar.ok ? gyldigTillit(await svar.json().catch(() => null)) : null;
    const resultat = sammeUtsteder(lås.pin, nå);
    utstederFeil = resultat === 'ulik';
    return resultat;
  },

  /** Stemmer ikke utstederen? Da skal ingenting sendes. */
  utstederFeil: (): boolean => utstederFeil,

  /** Sletter tilgangen og låsen på enheten uten å sende noe til serveren. Brukes når utstederen ikke stemmer. */
  async glemTilgang(): Promise<void> {
    await setSecret(UTSTEDER, null).catch(() => undefined);
    await api.saveSession(api.serverUrl || '', '', null);
    utstederFeil = false;
  },

  // ── V3 og F9 ──────────────────────────────────────────────────────────────────────────────────────────────────

  /** V3: har denne plattformen inngang til demoen? iPhone og iPad; ikke Android. */
  harDemo: (): boolean => harDemo(Platform.OS),

  /** V3: demoen. Isolert fra ekte kontoer, uten server og med egne eksempeldata. */
  startDemo: async (): Promise<void> => { if (harDemo(Platform.OS)) await api.startDemo(); },

  /** F9: sletter tilgangen på enheten og trekker den tilbake på serveren. */
  async loggUt(): Promise<void> {
    const demo = !!api.demo;
    const token = api.client.token;
    const server = api.serverUrl || '';
    const os = demo ? '' : await lesDomene().catch(() => '');
    // Tilgang fra paringen trekkes tilbake hos Skjold (DELETE /session/<app>), i tillegg til utloggingen i Drive.
    const tilbake = os ? utloggingsAdresse(os) : '';
    if (!demo && tilbake && kanTrekkesTilbake(token, server, osAdresse(os))) {
      await fetch(tilbake, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token }, credentials: 'omit', redirect: 'error' })
        .catch(() => null);
    }
    // Det lokale slettes alltid, uansett hva serverne svarte.
    await api.logout();
    if (!demo) await setSecret(UTSTEDER, null).catch(() => undefined);
    if (!demo) harVærtInnlogget = true;
  },
};
