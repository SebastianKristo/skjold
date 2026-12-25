// Innloggingslaget til Skjold Bilder (kontrakten i Skjold-OS/Studio/INNLOGGING.md, versjon i innloggingskontrakt.ts).
// Alle kall mot Skjold og mot appens egen server går herfra. Skjermene kaller bare dette laget og gjør ingen
// nettverkskall selv. Laget har ingen farger, tekster eller oppsett: feil kastes som InnloggingFeil med en type,
// og skjermene velger teksten (src/innloggingTekster.ts).
//
// Skjold-domenet (F5) er domenet til Skjold OS-installasjonen brukeren hører til. Det er én lagret verdi
// (src/domenelager.ts), delt mellom Skjold-appene. Adressene til Skjold OS, Skjold Cloud og appens tjeneste, og
// rutene hos Skjold, står bare i plassholderfila (src/innloggingPlassholder.ts). Appens egen server (V1) er en
// annen adresse og blandes ikke med Skjold-domenet. Ingen adresse er bygget inn.
//
// Koder, bevis, tilgang, passord og e-postadresser logges aldri.
import { Linking, Platform } from 'react-native';
import { ApiError, api, normalizeUrl, trengerKode } from './api';
import { erLokalUrl } from './backup/nett';
import { KEY_UTSTEDER, pair, trekkTilbake } from './components/Pair';
import { lagreDomene, lesDomene } from './domenelager';
import { glemtTilgjengelig, lagreNyttPassord, sendGlemt, sjekkNøkkel, type Nøkkelinfo } from './glemt';
import { InnloggingFeil, erParingstilgang, feilFraStatus, harDemo, tilstand, type Kall, type Tilstand } from './innloggingskontrakt';
import { manuellLokal, settManuellLokal } from './lokal';
import { hentMedFrist } from './oppsett/adresser';
import { HINT, RUTER, skjoldCloud, skjoldOsFraTjeneste } from './innloggingPlassholder';
import { skjoldAdresse } from './skjoldDomene';
import { setSecret } from './storage';
import { finnMedSkjold, loginWithSkjold } from './skjoldLogin';

/** Porten Skjold Bilder-serveren bruker på hjemmenettet. */
export const PORT = 2283;

/** Metodene hos Skjold: passnøkkel er førstevalget (F2), så QR-kode (F3), passord og kode (F4) og glemt passord (F7). */
export type Metode = '' | 'qr' | 'passord' | 'reset';
const METODE = { '': 'F2', qr: 'F3', passord: 'F4', reset: 'F7' } as const;

/** Hvilke valg hos Skjold appen kan vise. En tom plassholder skjuler valget. */
export const TILBYR = {
  paring: !!RUTER.parStart, passnokkel: !!(RUTER.finnTjeneste && HINT.F2), qr: !!(RUTER.finnTjeneste && HINT.F3),
  passord: !!(RUTER.finnTjeneste && HINT.F4), glemt: !!(RUTER.finnTjeneste && HINT.F7), opprettKonto: !!RUTER.opprettKonto,
};

export interface Server { base: string; versjon?: string; needsAdmin: boolean; skjold: boolean; glemt: boolean }

/** Hva som skjedde, så skjermen vet hvor den skal gå. */
export type Utfall =
  | { type: 'innlogget' }
  /** Brukeren lukket vinduet. Ikke en feil: skjermen går stille tilbake til klar. */
  | { type: 'avbrutt' }
  | { type: 'trenger_kode' }
  /** Appen har ikke noe Skjold-domene ennå: vis domenefeltet (F5). */
  | { type: 'trenger_domene' }
  /** Serveren er ny og trenger en administrator. */
  | { type: 'oppsett'; server: Server }
  /** Kontoen har ingen Skjold Bilder hos Skjold. */
  | { type: 'ingen_tjeneste' }
  /** Serveren ble funnet, men har ikke Skjold-innlogging: bruk lokal server. */
  | { type: 'uten_skjold'; server: Server };

function feil(e: unknown, kall: Kall): InnloggingFeil {
  if (e instanceof InnloggingFeil) return e;
  if (e instanceof ApiError) {
    const type = feilFraStatus(e.status, kall);
    return new InnloggingFeil(type, e.message);
  }
  return new InnloggingFeil('annet', (e as Error)?.message);
}

async function trygt<T>(kall: Kall, f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { throw feil(e, kall); }
}

export const innlogging = {
  web: Platform.OS === 'web',
  ios: Platform.OS === 'ios',

  /** Adressen appen kjenner fra før (lagret, eller serveren web-appen kom fra). */
  kjentAdresse: () => api.serverUrl || api.defaultUrl(),
  /** Web-appen kommer fra serveren selv, så adressen er gitt. */
  fastAdresse: () => Platform.OS === 'web' && !!api.defaultUrl(),
  erLokal: (url: string) => erLokalUrl(url),
  normaliser: (url: string) => normalizeUrl(url),
  /** Den lokale adressen fra forrige oppsett. */
  husketLokal: () => (Platform.OS === 'web' ? Promise.resolve('') : manuellLokal().then((m) => m || '')),

  /** `harDomene`: appen har et Skjold-domene. Uten er tilstanden «ingen server», og domenefeltet vises først. */
  tilstand(o: { venter?: boolean; kreverKode?: boolean; harDomene?: boolean } = {}): Tilstand {
    return tilstand({ innlogget: api.loggedIn, venter: !!o.venter, kreverKode: !!o.kreverKode, harServer: !!o.harDomene });
  },

  /** V1: spør appens egen server hvem den er. */
  server: (url: string): Promise<Server> => trygt('annet', async () => {
    const base = normalizeUrl(url);
    const h = await api.health(base);
    const st = await api.setupStatus(base).catch(() => ({ needsAdmin: false, skjold: true, passkey: false }));
    return { base, versjon: h.version, needsAdmin: st.needsAdmin, skjold: st.skjold, glemt: await glemtTilgjengelig(base) };
  }),

  /** Søket på hjemmenettet (V1): svarer Skjold Bilder på adressen? */
  sok: {
    port: PORT,
    navn: ['skjold-bilder.local', 'bilder.local', 'skjold.local'],
    async prov(url: string, ms: number) {
      const u = normalizeUrl(url);
      const j = await hentMedFrist<{ ok?: boolean; version?: string; server_id?: string | null }>(`${u}/api/health`, ms);
      return j && j.ok !== false && 'server_id' in j ? { url: u, versjon: j.version } : null;
    },
    async egenIp(): Promise<string | null> {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Network = require('expo-network') as typeof import('expo-network');
      return Network.getIpAddressAsync();
    },
  },

  /** F5: det lagrede Skjold-domenet (hele vertsnavnet), eller null. Leser det delte lageret mellom Skjold-appene. */
  domene: (): Promise<string | null> => lesDomene(),

  /** F5: er dette et Skjold-domene appen kan bruke? Gir domenet uten https://, eller null. */
  skjoldDomene: (tekst: string) => skjoldAdresse(tekst),

  /** F5: setter Skjold-domenet. Skriver til det delte lageret, så byttet gjelder alle Skjold-appene. */
  async settDomene(tekst: string): Promise<string> {
    const d = skjoldAdresse(tekst);
    if (!d) throw new InnloggingFeil('ugyldig_adresse');
    try { await lagreDomene(d); } catch { throw new InnloggingFeil('lagring_feilet'); }
    return d;
  },

  /**
   * F1: par appen med Skjold OS på Skjold-domenet (kontraktens punkt 8). `visKode` viser koden og svarer om
   * brukeren vil åpne Skjold OS. Web kan ikke pare (kallene godtas bare uten Origin).
   */
  par: (signal: AbortSignal, visKode: (kode: string, adresse: string, kjennemerke?: string) => Promise<boolean>): Promise<Utfall> => trygt('paring_start', async () => {
    if (Platform.OS === 'web') throw new InnloggingFeil('ingen_tilgang');
    const d = await lesDomene();
    if (!d) return { type: 'trenger_domene' } as Utfall;
    try {
      return { type: (await pair(d, signal, visKode)) ? 'innlogget' : 'avbrutt' } as Utfall;
    } catch (e) {
      if (signal.aborted) return { type: 'avbrutt' } as Utfall;
      throw e;
    }
  }),

  /**
   * F2–F4 og F7: innlogging med Skjold-kontoen på Skjold-domenet. Skjold finner Bilder-serveren som hører til
   * kontoen. I dag skjer selve innloggingen i systemets nettleserark. Når Skjold får egne ruter, byttes kallene her.
   * Web-appen kommer fra Bilder-serveren selv og bruker dens Skjold-innlogging (`server`).
   */
  medSkjold: (metode: Metode, server?: Server | null): Promise<Utfall> => trygt('innlogging', async () => {
    if (Platform.OS === 'web') return innlogging.medServer(metode, server);
    const d = await lesDomene();
    if (!d) return { type: 'trenger_domene' } as Utfall;
    const hint = HINT[METODE[metode]];
    if (!RUTER.finnTjeneste || !hint) throw new InnloggingFeil('ingen_tilgang');
    const svar = await finnMedSkjold('bilder', hint, d);
    if (svar.type === 'innlogget') return { type: 'innlogget' } as Utfall;
    if (svar.type === 'avbrutt') return { type: 'avbrutt' } as Utfall;
    if (svar.type === 'ingen') return { type: 'ingen_tjeneste' } as Utfall;
    if (svar.type === 'feil') throw new InnloggingFeil('ugyldig_svar', svar.melding);
    const funnet = await innlogging.server(svar.server);
    if (funnet.needsAdmin) return { type: 'oppsett', server: funnet } as Utfall;
    if (!funnet.skjold) return { type: 'uten_skjold', server: funnet } as Utfall;
    // Økten hos Skjold finnes alt, så dette steget går av seg selv.
    return { type: (await loginWithSkjold(funnet.base, true, '')) === 'ok' ? 'innlogget' : 'avbrutt' } as Utfall;
  }),

  /** V1: Skjold-innloggingen (passnøkkel, QR-kode, passord) som appens egen server tilbyr. Ligger på «Bruk lokal server». */
  medServer: (metode: Metode, server?: Server | null): Promise<Utfall> => trygt('innlogging', async () => {
    if (!server) throw new InnloggingFeil('ugyldig_adresse');
    if (!server.skjold) return { type: 'uten_skjold', server } as Utfall;
    return { type: (await loginWithSkjold(server.base, false, metode)) === 'ok' ? 'innlogget' : 'avbrutt' } as Utfall;
  }),

  /**
   * V1: adressen til appens egen server. Den eksterne er serveradressen (virker overalt). Svarer den ikke
   * (f.eks. uten internett hjemme), brukes den lokale. Den lokale lagres og brukes hjemme.
   */
  lokalAdresse: (o: { lokal: string; ekstern: string }): Promise<string> => trygt('annet', async () => {
    const lokal = o.lokal.trim();
    const ekstern = o.ekstern.trim();
    if (!lokal && !ekstern) throw new InnloggingFeil('ugyldig_adresse');
    if (Platform.OS !== 'web') await settManuellLokal(lokal ? normalizeUrl(lokal) : '');
    if (ekstern && lokal && !(await api.health(normalizeUrl(ekstern)).catch(() => null))) return lokal;
    return ekstern || lokal;
  }),

  /** V1: e-post og passord mot appens egen server, med engangskode når tofaktor er på. */
  async loggInnLokalt(base: string, epost: string, passord: string, kode?: string): Promise<Utfall> {
    try {
      await api.login(base, epost, passord, kode);
      return { type: 'innlogget' };
    } catch (e) {
      if (trengerKode(e) && !kode) return { type: 'trenger_kode' };
      throw feil(e, kode ? 'kode' : 'innlogging');
    }
  },

  /** V1: den første brukeren på en ny server blir administrator. */
  lagAdmin: (base: string, o: { epost: string; navn: string; passord: string }): Promise<Utfall> => trygt('annet', async () => {
    await api.createAdmin(base, { email: o.epost.trim(), name: o.navn.trim(), password: o.passord });
    return { type: 'innlogget' } as Utfall;
  }),

  /** V1: glemt passord mot appens egen server (lenke på e-post). */
  sendGlemt: (base: string, epost: string): Promise<void> => trygt('annet', async () => { await sendGlemt(base, epost); }),
  sjekkLenke: (nokkel: string): Promise<Nøkkelinfo> => trygt('annet', () => sjekkNøkkel(innlogging.kjentAdresse(), nokkel)),
  nyttPassord: (nokkel: string, passord: string): Promise<void> => trygt('annet', () => lagreNyttPassord(innlogging.kjentAdresse(), nokkel, passord)),

  /** F6: søknad om konto hos Skjold, på Skjold-domenet. Åpnes i nettleseren i dag. */
  async opprettKonto(): Promise<Utfall> {
    const d = await lesDomene();
    if (!d) return { type: 'trenger_domene' };
    if (!RUTER.opprettKonto) throw new InnloggingFeil('ingen_tilgang');
    try { await Linking.openURL(skjoldCloud(d) + RUTER.opprettKonto); } catch { throw new InnloggingFeil('ingen_kontakt'); }
    return { type: 'avbrutt' };
  },

  /** V3: har denne plattformen inngang til demo? iPhone og iPad, ikke Android (kontraktens punkt 9). */
  harDemo: harDemo(Platform.OS),
  /** V3: isolert demo med innebygde eksempeldata, uten konto og uten kall mot brukerens servere. */
  demo: () => { api.startDemo(); },

  /**
   * F9: trekk tilgangen fra paringen tilbake på Skjold-domenet, logg ut av serveren appen er koblet til, og slett
   * alltid det lokale uansett svar. Tilgangen sendes bare til verten appen ble paret med.
   */
  async loggUt(): Promise<void> {
    try {
      if (!api.demo && erParingstilgang(api.token)) {
        const base = RUTER.session ? skjoldOsFraTjeneste(api.serverUrl) : null;
        if (base) await trekkTilbake(base, api.token);
      }
    } finally {
      await api.logout();
      if (!api.loggedIn) await setSecret(KEY_UTSTEDER, null).catch(() => undefined);
    }
  },
  /** F8: appen har lagret tilgang og åpner rett, uten innloggingsskjermene. */
  erInnlogget: () => api.loggedIn,
};
