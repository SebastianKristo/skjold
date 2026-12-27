// Innloggingslaget for Skjold Musikk (kontrakten i Skjold-OS/Studio/INNLOGGING.md, versjon i kontrakt.ts).
// Alle kall mot Skjold og mot Musikk-serveren under innlogging går herfra. Skjermene kaller bare dette laget,
// og får tilstander og feil tilbake. Her er ingen farger, tekster eller oppsett.
//
// Skjold-domenet (F5) og Musikk-serveren (V1) er to ulike adresser. Passord og engangskode sendes bare til
// Musikk-serveren brukeren har valgt. Mot Skjold sender appen aldri passord: der godkjennes den med en kode.
import { AppState, Linking, Platform } from 'react-native';
import { ApiError, api, finnMedSkjold, normalizeUrl } from '../api';
import { velgAdresse } from '../adressevalg';
import { domenelager } from './domene';
import {
  Avbrutt, InnloggingFeil, KODE_GJELDER_MS, feilkode, gyldigParing, gyldigTilgang, skjoldDomene, tilstand,
  type Kall, type Tilstand,
} from './kontrakt';
import { PLASSHOLDER as P } from './plassholder';
import { bakSkjoldOs, loggUtAvSkjoldOs } from '../skjoldOs';
import { toast } from '../toast';
import { lesSporsmal, lesUtfall, type OsSporsmal, type OsUtfall } from '../osGodkjenn';

export * from './kontrakt';

const lesDomene = () => domenelager.les();

export type Server = { url: string; version?: string };

let venter = false;
let loggetUt = false;
let kreverKode = false;
let domene: string | null = null;

/** Gjør en feil fra nettverket eller api.ts om til en feil i kontrakten. Avbrudd sendes videre som de er. */
function feil(e: unknown, kall: Kall): Error {
  if (e instanceof InnloggingFeil) return e;
  const navn = (e as Error | null)?.name;
  if (navn === 'AbortError' || navn === 'NotAllowedError') return e as Error;
  if (e instanceof ApiError) {
    if (e.status === 0 && /avbrutt/i.test(e.message)) return new Avbrutt();
    const utenSvar = e.status === 0 && !/kontakt|svarte ikke/i.test(e.message);
    const kode = utenSvar ? null : feilkode(e.status, kall);
    return new InnloggingFeil(kode ?? 'annet', e.message);
  }
  return new InnloggingFeil('ingen-kontakt');
}

async function prov<T>(kall: Kall, gjor: () => Promise<T>): Promise<T> {
  try { return await gjor(); } catch (e) { throw feil(e, kall); }
}

async function send(base: string, rute: string, kall: Kall, body: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  const svar = await fetch(base + rute, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    credentials: 'omit', redirect: 'error', signal,
  }).catch((e) => { throw feil(e, kall); });
  if (svar.status === 202) return null;
  if (!svar.ok || svar.redirected) throw new InnloggingFeil(feilkode(svar.status, kall) ?? 'ugyldig-svar');
  return svar.json().catch(() => { throw new InnloggingFeil('ugyldig-svar'); });
}

/** Tilgangen fra paringen med Skjold OS og domenet den kom fra. Null for andre innlogginger (lokal server, demo). */
function osTilgang(): { vert: string; tilgang: string } | null {
  const tilgang = api.token;
  // Domenet tilgangen kom fra. Det lagrede kan være byttet i en annen Skjold-app etter innloggingen.
  const vert = skjoldDomene(/^https:\/\/([^/:]+)/.exec(api.serverUrl)?.[1] ?? '');
  if (api.demo || !vert || api.serverUrl !== P.tjenesteadresse(vert) || !new RegExp('^' + P.tilgang + '_[a-f0-9]{64}$').test(tilgang)) return null;
  return { vert, tilgang };
}

async function spor(body: Record<string, unknown>): Promise<unknown> {
  const os = osTilgang();
  if (!os) throw new InnloggingFeil('ingen-tilgang');
  const frist = new AbortController();
  const ur = setTimeout(() => frist.abort(), 8000);
  try {
    const svar = await fetch(P.os(os.vert) + P.ruter.sporsmal, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + os.tilgang }, body: JSON.stringify(body),
      credentials: 'omit', redirect: 'error', signal: frist.signal,
    });
    // 404: en Skjold OS uten prøven. 401 og 403: tilgangen gjelder ikke.
    if ([401, 403, 404].includes(svar.status)) throw new InnloggingFeil('ingen-tilgang');
    if (!svar.ok) throw new InnloggingFeil('ingen-kontakt');
    return await svar.json();
  } catch (e) {
    throw e instanceof InnloggingFeil ? e : new InnloggingFeil('ingen-kontakt');
  } finally { clearTimeout(ur); }
}

/** Den beste adressen som svarer (med versjonen), eller null. */
async function svarer(urls: string[]): Promise<Server | null> {
  const funnet = new Map<string, Server>();
  const best = await velgAdresse(urls, async (u) => {
    const r = await api.probe(u, 2500);
    if (r) funnet.set(u, r);
    return Boolean(r);
  });
  return best ? funnet.get(best) ?? { url: best } : null;
}

export const innlogging = {
  /** Tilstanden akkurat nå (kontraktens punkt 7). */
  naa(): Tilstand {
    return tilstand({ server: Boolean(domene) || Boolean(api.serverUrl), innlogget: api.loggedIn, venter, loggetUt, kreverKode });
  },

  /** Det appen har lagret om Musikk-serveren. `fast`: adressen nettversjonen står på, ellers tom. */
  lagret() {
    return { server: api.serverUrl, lokal: api.localUrl, ekstern: api.externalUrl, fast: api.defaultUrl(), kjent: api.hasSavedServer && Boolean(api.serverUrl) };
  },

  /**
   * F5: Skjold-domenet som er lagret, eller null. Leser lageret Skjold-appene deler, så domenet skrives én gang
   * på enheten. Bare domenet deles, aldri tilgang, økter eller passord. Et nytt domene fra en annen app brukes ved
   * neste innlogging og logger ingen ut. Mens en innlogging pågår, står domenet fast.
   */
  async domene(): Promise<string | null> {
    if (venter) return domene;
    const lest = await lesDomene();
    if (!venter) domene = lest;
    return domene;
  },
  /** F5: setter Skjold-domenet slik brukeren skrev det. Gir domenet som ble lagret. */
  async settDomene(tekst: string): Promise<string> {
    const vert = skjoldDomene(tekst);
    if (!vert) throw new InnloggingFeil('ugyldig-adresse');
    if (!(await domenelager.skriv(vert))) throw new InnloggingFeil('lagring-feilet');
    domene = vert;
    return vert;
  },

  /**
   * F1 mot Skjold-domenet: paring med Skjold OS. `visKode` viser den sekssifrede koden og svarer true når brukeren
   * vil godkjenne. Godkjenningen skjer i systemets nettleser på Skjold-domenet. Svarer false når brukeren avbryter.
   */
  async medSkjold(signal: AbortSignal, visKode: (kode: string, vert: string) => Promise<boolean>): Promise<boolean> {
    const vert = domene ?? (await lesDomene());
    if (!vert) throw new InnloggingFeil('ugyldig-adresse');
    const base = P.os(vert);
    const tjeneste = P.tjenesteadresse(vert);
    const paring = gyldigParing(await send(base, P.ruter.parStart, 'paring-start', { app: P.tjeneste }, signal));
    if (!paring) throw new InnloggingFeil('ugyldig-svar');
    // Serveren sletter utløpte paringer, så appen teller tiden selv.
    const frist = Date.now() + KODE_GJELDER_MS;
    if (signal.aborted || !(await visKode(paring.code, vert)) || signal.aborted) return false;
    venter = true;
    try {
      await Linking.openURL(base + P.ruter.godkjenn(paring.ref));
      while (Date.now() < frist && !signal.aborted) {
        await new Promise<void>((resolve) => setTimeout(resolve, 1800));
        if (AppState.currentState !== 'active' || signal.aborted) continue;
        const svar = await send(base, P.ruter.parHent, 'paring-hent', { ref: paring.ref, proof: paring.proof }, signal);
        if (!svar) continue;
        const tilgang = gyldigTilgang(svar, P.tjeneste, P.tilgang);
        if (!tilgang) throw new InnloggingFeil('ugyldig-svar');
        const meg = await fetch(tjeneste + P.ruter.meg, { headers: { Authorization: 'Bearer ' + tilgang }, credentials: 'omit', redirect: 'error', signal })
          .catch((e) => { throw feil(e, 'kontakt'); });
        if (!meg.ok || meg.redirected) throw new InnloggingFeil(feilkode(meg.status, 'innlogging') ?? 'ugyldig-svar');
        const profil = await meg.json().catch(() => null);
        if (signal.aborted) return false;
        // Tilgangen lagres i enhetens sikre lager (nøkkelring eller Keystore) av api.ts.
        try { await api.useSkjoldDevice(tjeneste, tilgang, profil); } catch { throw new InnloggingFeil(profil ? 'lagring-feilet' : 'ugyldig-svar'); }
        loggetUt = false;
        return true;
      }
      if (signal.aborted) return false;
      throw new InnloggingFeil('utlopt');
    } finally {
      venter = false;
    }
  },

  /** F1 på Musikk-serveren: om serveren har «Logg inn med Skjold», og om den bruker passnøkkel. Feiler aldri. */
  skjoldInfo: (server: string) => api.skjoldInfo(server),
  /** F1 på Musikk-serveren (appen): innloggingen åpnes i et systemvindu og kommer tilbake til appen. */
  skjoldPaaServer: (server: string, valg: { passkey?: boolean; metode?: string }) => prov('innlogging', () => api.skjoldLoginApp(server, valg)),
  /** F1 på Musikk-serveren (nettversjonen): adressen nettleseren sendes til. */
  skjoldLenke: (server: string, passkey: boolean, metode: string) => api.skjoldLoginUrl(server, '/login', passkey, metode),
  /** F1 på Musikk-serveren (nettversjonen): bytter engangskoden fra serveren i en innlogging. */
  skjoldSvar: (server: string, engangskode: string) => prov('innlogging', () => api.skjoldLogin(server, engangskode)),

  /** F2 på Musikk-serveren (nettversjonen). Svarer false når brukeren avbryter i systemets dialog. */
  async passnokkel(server: string): Promise<boolean> {
    try { await api.passkeyLogin(server); loggetUt = false; return true; } catch (e) {
      const f = feil(e, 'innlogging');
      if (f instanceof InnloggingFeil) throw f;
      return false;
    }
  },

  /** F3 på Musikk-serveren: lager koden en annen enhet godkjenner. */
  qrStart: (server: string) => prov('kontakt', () => api.qrStart(server)),
  /** F3: spør om koden er godkjent. Logger inn når den er det. */
  qrVent: (server: string, id: string, k: string) => prov('kontakt', () => api.qrPoll(server, id, k)),

  /** F4 på Musikk-serveren. Svarer `kode` når serveren ber om engangskode, ellers `innlogget`. */
  async passord(server: string, brukernavn: string, passord: string, engangskode?: string): Promise<'kode' | 'innlogget'> {
    const r = await prov(engangskode ? 'kode' : 'innlogging', () => api.login(server, brukernavn, passord, engangskode));
    kreverKode = Boolean(r?.twoFactor);
    if (r?.twoFactor) return 'kode';
    loggetUt = false;
    return 'innlogget';
  },

  /** V1: søker etter Musikk-servere på hjemmenettet. */
  sok: (funnet: (s: Server) => void, signal: { cancelled: boolean }) => api.discover(funnet, signal),
  /** V1 (nettversjonen): sjekker at adressen er en Musikk-server. */
  provServer: (url: string) => prov('kontakt', () => api.ping(url)),
  /** V1 (appen): velger den beste adressen som svarer, lokal før ekstern, og lagrer begge. */
  async velgServer(lokal: string, ekstern: string): Promise<Server> {
    const urls = [lokal, ekstern].filter((x) => x.trim()).map(normalizeUrl);
    if (!urls.length) throw new InnloggingFeil('ingen-kontakt');
    // Svarer ingen: ping gir en forståelig feil for den første adressen.
    const valgt = (await svarer(urls)) ?? (await prov('kontakt', () => api.ping(urls[0]!)));
    await api.setAddresses(lokal, ekstern);
    return valgt;
  },
  /**
   * V1 med Skjold Cloud: finner Musikk-serveren som er koblet til kontoen. Adressen fra Cloud er den eksterne.
   * Den lokale brukes hvis den svarer. `ingen`: kontoen har ingen Musikk-server.
   */
  async finnMedCloud(lokal: string, metode?: string): Promise<{ type: 'avbrutt' } | { type: 'ingen' } | { type: 'feil'; melding: string } | { type: 'server'; server: Server; ekstern: string }> {
    const svar = await prov('kontakt', () => finnMedSkjold(metode));
    if (svar.type === 'avbrutt') return { type: 'avbrutt' };
    if (svar.type === 'ingen') return { type: 'ingen' };
    if (svar.type !== 'server') return { type: 'feil', melding: svar.melding };
    const valgt = (await svarer([lokal, svar.server].filter((x) => x.trim()).map(normalizeUrl))) ?? (await prov('kontakt', () => api.ping(svar.server)));
    await api.setAddresses(lokal, svar.server);
    return { type: 'server', server: valgt, ekstern: svar.server };
  },

  /** F6: søknad om konto hos Skjold. Åpnes i systemets nettleser. Svarer false når Skjold-domenet ikke er satt. */
  async opprettKonto(): Promise<boolean> {
    const vert = domene ?? (await lesDomene());
    if (!vert || !P.ruter.F6) return false;
    await Linking.openURL(P.cloud(vert) + P.ruter.F6);
    return true;
  },

  /**
   * F9: trekker tilgangen fra paringen tilbake hos Skjold, logger ut av Musikk-serveren og sletter alltid det lokale,
   * uansett svar. Tilgangen sendes bare til Skjold-domenet den kom fra.
   */
  async loggUt(): Promise<void> {
    if (!api.demo && bakSkjoldOs(api.token)) {
      if (!await loggUtAvSkjoldOs()) toast('Fikk ikke kontakt med Skjold OS. Du er fortsatt logget inn. Prøv igjen.', 5000);
      return;
    }
    const os = osTilgang();
    if (os) {
      const { vert, tilgang } = os;
      const frist = new AbortController();
      const ur = setTimeout(() => frist.abort(), 5000);
      await fetch(P.os(vert) + P.ruter.F9, { method: 'DELETE', headers: { Authorization: 'Bearer ' + tilgang }, credentials: 'omit', redirect: 'error', signal: frist.signal })
        .catch(() => undefined);
      clearTimeout(ur);
    }
    const iDemo = Boolean(api.demo);
    await api.logout();
    kreverKode = false;
    if (!iDemo) loggetUt = true;
  },

  /** Prøve (OS-020): kan denne innloggingen svare på spørsmål fra Skjold OS? */
  kanSvareOs: () => Platform.OS !== 'web' && osTilgang() !== null,
  /** Spørsmålet som venter hos Skjold OS, eller null. */
  osSporsmal: async (): Promise<OsSporsmal | null> => lesSporsmal(await spor({ action: 'pending' })),
  /** Svar på spørsmålet. Skjold OS tar imot ett svar per spørsmål. */
  osSvar: async (id: string, ja: boolean, verdi = ''): Promise<OsUtfall> =>
    lesUtfall(await spor({ action: 'answer', id, approve: ja, value: verdi })),

  /** Si fra når appen har funnet en annen adresse til serveren. Gir en funksjon som avslutter. */
  folgServer(fn: (server: string) => void): () => void {
    return api.subscribe(() => fn(api.serverUrl));
  },

  /** «Glem server»: tilgangen trekkes tilbake først, mens adressen fortsatt er kjent. */
  async glemServer(): Promise<void> {
    await this.loggUt();
    await api.forgetServer();
  },

  /** V3: demo finnes på iPhone og iPad (kontraktens punkt 9). Nettversjonen beholder den. Android har ingen inngang. */
  harDemo: Platform.OS !== 'android',
  /** V3: isolert demo uten konto og uten nettverk, med egne eksempeldata. */
  async demo(): Promise<void> {
    if (Platform.OS === 'android') return;
    await api.startDemo();
  },

  /** Om plattformen kan pare med Skjold OS. Nettleseren kan ikke, fordi kallene avvises med Origin. */
  kanPare: Platform.OS !== 'web',
};
