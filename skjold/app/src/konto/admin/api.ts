// API-et til Administrasjon: /api/valhalla/* i Skjold-hjem (stien har det gamle navnet, så eldre apper virker) (skjold/sky). Rollen sjekkes i Workeren; her skjules bare knappene.
import { kall } from '../felles';

export type Rolle = 'eier' | 'admin' | 'support';
export const ROLLENAVN: Record<Rolle, string> = { eier: 'Tjenesteeier', admin: 'Administrator', support: 'Support' };

export interface Konto { epost: string; forst?: number; sist?: number; sperret?: boolean; admin?: boolean; support?: boolean; tofa?: boolean; bilde?: string; eierAv?: { id: string; navn: string }[]; medlemAv?: { id: string; navn: string }[] }
export interface Okt { sid: string; navn: string; sted?: string; opprettet: number; sist: number; bekreftet: boolean; metode?: string | null }
export interface KontoDetalj extends Konto {
  tjenesteeier: boolean;
  profil: { navn: string; bilde: string; opprettet: number; tofa: { aktiv: boolean; kodeapp: boolean; reservekoderIgjen: number; passkeys: { id: string; navn: string; type: string; opprettet: number; sist: number | null }[] } };
  okter: Okt[]; steder: Sted[]; sync: { del: string; storrelse: number; endret: number }[]; hendelser: Hendelse[];
}
export interface Enhet { id: string; navn: string; produkt?: string; rom?: string; online: boolean; hoved?: boolean; reserveNr?: number | null; sist?: number | null; versjon?: string | null; lagtTil?: number | null; sted?: string; stedNavn?: string; eier?: string }
export interface Sted { id: string; navn: string; eier: string; medlemmer: string[]; opprettet?: number | null; enheter: Enhet[]; feil?: boolean; hendelser?: Hendelse[] }
export interface Hendelse { seq?: number; t: number; type: string; epost?: string; av?: string; sted?: string; enhet?: string; tekst?: string; ip?: string; land?: string; by?: string }
export interface Vedlikehold { aktiv: boolean; melding?: string; til?: number; fra?: number; av?: string }
export interface Kunngjoring { aktiv: boolean; tekst?: string; tone?: 'info' | 'viktig'; til?: number; av?: string }
export interface Oversikt { soknader?: boolean; kunngjoring?: Kunngjoring; kontoer: number; aktive7d: number; nye7d: number; sperrede: number; admins: string[]; support?: string[]; medTotrinn?: number; steder: number; delte: number; nyeSteder7d: number; meg: string; eier: boolean; rolle?: Rolle | null; tjenesteeiere: string[]; access: boolean; vedlikehold: Vedlikehold }
export interface Statistikk { perType: Record<string, number>; perTime: number[]; aktiveKontoer24t: number; innloggede24t: number; hendelser24t: number; totalt: number }
export interface Server { id: string; navn: string; kind: string; type: string; versjon: string; eier: string; medlemmer: number; laget: number | null; sist: number | null; status: 'oppe' | 'stille' | 'ukjent'; adresse: string; fjerntilgang: boolean; helse: { disk: { navn: string; brukt: number; total: number }[]; backup_sist: number | null } | null; oppdatering: { siste_versjon: string; kan_oppdatere: boolean } | null }
export interface Sikkerhet {
  kontoer: number; medTotrinn: number; rollerUtenTotrinn: { epost: string; rolle: Rolle; sist: number | null }[]; sperrede: { epost: string; sist: number | null }[];
  mislykket: { antall24t: number; antall7d: number; perKonto: { epost: string; antall: number; sist: number; sperret: number; ip: string; sted?: string }[]; siste: Hendelse[] };
  somAktive: { admin: string; epost: string; start: number; utloper: number; ip: string }[];
}
export type Periode = '24t' | '7d' | '30d';
export interface InnStedKonto { epost: string; antall: number; mislykket: number; sist: number; nyttLand: boolean }
export interface InnSted { land: string; by: string; lat: number | null; lon: number | null; presis: boolean; antall: number; mislykket: number; nyeLand: number; sist: number | null; unikeKontoer: number; kontoer: InnStedKonto[] }
export interface InnLand { land: string; lat: number | null; lon: number | null; antall: number; mislykket: number; nyeLand: number; sist: number | null; byer: number; unikeKontoer: number }
export interface Innlogginger {
  periode: Periode; fra: number;
  totalt: { land: number; byer: number; innlogginger: number; mislykkede: number; nyeLand: number; kontoer: number };
  land: InnLand[]; steder: InnSted[]; nyeLand: { seq: number; t: number; epost: string; land: string; by: string; tekst: string }[];
}
export interface Roller { kanEndre: boolean; roller: { epost: string; rolle: Rolle; tofa: boolean; sist: number | null }[] }
export interface Nokkel { id: string; eier: string; navn: string; laget: number; sist: number | null; antall: number; slutt: string }
export interface App { id: string; navn: string; eier: string; redirects: string[]; opprettet: number; server: string; brukere: number }
export interface Vern { nokkel: string; type: 'konto' | 'ip'; hvem: string; laast: boolean; laas: number; n: number; runde?: number; sist?: number }
export interface GoogleStatus { klar: boolean; kilde: 'cloudflare' | 'valhalla' | null; id: string; secret: boolean; feil?: string; callback: string }
export interface AppLenker { ios?: boolean; android?: boolean; lagret?: boolean; av?: string; t?: number; teamId?: string; iosApper?: string[]; iosPassord?: string[]; androidPakker?: string[]; androidSha256?: string[] }
export interface Helse {
  worker: { versjon: { id: string; tag: string; tid: string } | null; colo: string; tid: number };
  durable: { navn: string; ok: boolean; ms: number; status?: number; feil?: string; tekst?: string }[];
  post: { aktiv: boolean; vert: string; port: number | string; sikkerhet: string; navn: string; avsendere: string[]; sendt24t: number; feil24t: number; siste: Hendelse[]; feilede: Hendelse[] };
  oidc: { finnes?: boolean; alg?: string; kid?: string; utsteder: string };
  tunnel: { pa: boolean; sone: string; konto: boolean; token: boolean; cfApi: { ok: boolean; feil?: string } | null; med: number; feil: number };
  google: GoogleStatus; appLenker: AppLenker; access: boolean; utvikler: boolean;
  innstillinger: { navn: string; satt: boolean; hemmelig?: boolean; verdi?: string }[];
  grenser: { navn: string; verdi: string }[];
}

const v = <T,>(metode: string, sti: string, kropp?: unknown) => kall<T>(metode, '/api/valhalla' + sti, kropp);
const enc = encodeURIComponent;
export const A = {
  oversikt: (synk = false) => v<Oversikt>('GET', '/oversikt' + (synk ? '?synk=1' : '')),
  statistikk: () => v<Statistikk>('GET', '/statistikk'),
  kontoer: () => v<Konto[]>('GET', '/kontoer'),
  konto: (e: string) => v<KontoDetalj>('GET', '/kontoer/' + enc(e)),
  endreKonto: (e: string, b: Record<string, unknown>) => v<unknown>('POST', '/kontoer/' + enc(e), b),
  steder: () => v<Sted[]>('GET', '/steder'),
  sted: (id: string) => v<Sted>('GET', '/steder/' + enc(id)),
  endreSted: (id: string, b: Record<string, unknown>) => v<Sted>('POST', '/steder/' + enc(id), b),
  slettSted: (id: string) => v<unknown>('DELETE', '/steder/' + enc(id)),
  fjernEnhet: (sted: string, id: string) => v<unknown>('DELETE', '/steder/' + enc(sted) + '/enheter/' + enc(id)),
  enheter: () => v<Enhet[]>('GET', '/enheter'),
  servere: () => v<Server[]>('GET', '/serverliste'),
  nokler: () => v<{ nokler: Nokkel[] }>('GET', '/servere').then((x) => x.nokler),
  kobleFra: (id: string) => v<unknown>('DELETE', '/servere/' + enc(id)),
  slettNokkel: (id: string) => v<unknown>('DELETE', '/autonokler/' + enc(id)),
  apper: () => v<{ apper: App[] }>('GET', '/apper').then((x) => x.apper),
  slettApp: (id: string) => v<unknown>('DELETE', '/apper/' + enc(id)),
  vern: () => v<{ vern: Vern[] }>('GET', '/vern').then((x) => x.vern),
  opphevVern: (nokkel: string) => v<unknown>('POST', '/vern/opphev', { nokkel }),
  helse: (cf = false) => v<Helse>('GET', '/helse' + (cf ? '?cf=1' : '')),
  kunngjoring: (b: { aktiv: boolean; tekst?: string; tone?: string; til?: number }) => v<Kunngjoring>('POST', '/kunngjoring', b),
  lagreGoogle: (id: string, secret: string) => v<{ google: GoogleStatus }>('PUT', '/google-klient', { id, secret }),
  fjernGoogle: () => v<{ google: GoogleStatus }>('DELETE', '/google-klient'),
  lagreAppLenker: (b: Record<string, unknown>) => v<{ appLenker: AppLenker }>('PUT', '/app-lenker', b),
  fjernAppLenker: () => v<{ appLenker: AppLenker }>('DELETE', '/app-lenker'),
  postTest: () => v<unknown>('POST', '/post/test', {}),
  sikkerhet: () => v<Sikkerhet>('GET', '/sikkerhet'),
  roller: () => v<Roller>('GET', '/roller'),
  innlogginger: (periode: Periode) => v<Innlogginger>('GET', '/innlogginger?periode=' + periode),
  logg: (f: { q?: string; type?: string; epost?: string; sted?: string; enhet?: string; land?: string; by?: string; for?: number | null; limit?: number }) => {
    const q = new URLSearchParams();
    for (const [k, x] of Object.entries(f)) if (x !== undefined && x !== null && (x !== '' || (k === 'by' && f.land))) q.set(k, String(x));
    return v<{ hendelser: Hendelse[]; neste: number | null }>('GET', '/logg?' + q.toString());
  },
  vedlikehold: (b: { aktiv: boolean; melding?: string; til?: number }) => v<Vedlikehold>('POST', '/vedlikehold', b),
  somStart: (epost: string) => v<{ ok: boolean; epost: string; utloper: number }>('POST', '/som', { epost }),
};

// ---------- tid og tekst ----------
export const naa = () => Math.floor(Date.now() / 1000);
export const dato = (t?: number | null) => (t ? new Date(t * 1000).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
export const tidspunkt = (t?: number | null) => (t ? new Date(t * 1000).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
export function siden(t?: number | null): string {
  if (!t) return 'aldri';
  const s = naa() - t;
  if (s < 90) return 'nå';
  if (s < 3600) return Math.round(s / 60) + ' min siden';
  if (s < 86400) return Math.round(s / 3600) + ' t siden';
  if (s < 86400 * 60) return Math.round(s / 86400) + ' d siden';
  return dato(t);
}
export const storrelse = (b: number) => (b > 1e12 ? (b / 1e12).toFixed(1) + ' TB' : b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' kB');

/** Hendelsestypene i loggen: navn og tone for statusmerket. */
const HT: Record<string, [string, Tone]> = {
  innlogging: ['Innlogging', 'info'], oidc_innlogging: ['Innlogging med Skjold', 'info'], nytt_land: ['Nytt land', 'adv'], bekreftet: ['Bekreftet', 'ok'], bekreft_feil: ['Mislykket bekreftelse', 'feil'], sperret_forsok: ['Sperret forsøk', 'feil'],
  profil: ['Profil endret', 'noytral'], kodeapp_pa: ['Kodeapp på', 'ok'], kodeapp_av: ['Kodeapp av', 'adv'], nye_reservekoder: ['Nye reservekoder', 'noytral'],
  passkey_ny: ['Ny passkey', 'ok'], passkey_fjernet: ['Passkey fjernet', 'adv'], godkjenning: ['Godkjenning', 'noytral'], utlogget: ['Logget ut', 'noytral'],
  logg_ut_overalt: ['Logget ut overalt', 'noytral'], konto_slettet: ['Konto slettet', 'feil'], hjem_nytt: ['Nytt hjem', 'ok'], hjem_endret: ['Hjem endret', 'noytral'],
  hjem_slettet: ['Hjem slettet', 'feil'], deling: ['Deling', 'noytral'], eier_overfort: ['Eier overført', 'gull'], koblingskode: ['Koblingskode', 'noytral'],
  enhet_koblet: ['Enhet koblet', 'ok'], enhet_tilkoblet: ['Enhet på nett', 'ok'], enhet_frakoblet: ['Enhet av nett', 'noytral'], enhet_fjernet: ['Enhet fjernet', 'feil'],
  vedlikehold: ['Vedlikehold', 'gull'], som_start: ['Logget inn som', 'gull'], som_handling: ['Handling som', 'gull'], som_slutt: ['Avsluttet «som»', 'gull'],
  cloud_server_fjernet: ['Server fjernet', 'adv'], cloud_fjerntilgang_pa: ['Fjerntilgang på', 'info'], cloud_fjerntilgang_av: ['Fjerntilgang av', 'noytral'],
  admin_gitt: ['Administrator gitt', 'gull'], admin_fjernet: ['Administrator fjernet', 'gull'], admin_support_gitt: ['Support gitt', 'gull'], admin_support_fjernet: ['Support fjernet', 'gull'],
  admin_sperret: ['Konto sperret', 'feil'], admin_sperring_opphevet: ['Sperring opphevet', 'ok'], admin_totrinn_tilbakestilt: ['Totrinn tilbakestilt', 'adv'],
  admin_utlogget: ['Logget ut av admin', 'gull'], admin_konto_slettet: ['Konto slettet av admin', 'feil'], admin_profil: ['Profil endret av admin', 'gull'],
  admin_hjem_slettet: ['Hjem slettet av admin', 'feil'], admin_hjem_navn: ['Hjem omdøpt av admin', 'gull'], admin_deling: ['Deling endret av admin', 'gull'], admin_enhet_fjernet: ['Enhet fjernet av admin', 'feil'],
};
export type Tone = 'ok' | 'adv' | 'feil' | 'gull' | 'info' | 'noytral';
export const typeNavn = (t: string) => HT[t]?.[0] ?? (t.startsWith('admin_') ? 'Admin: ' + t.slice(6).replace(/_/g, ' ') : t.replace(/_/g, ' '));
export const typeTone = (t: string): Tone => HT[t]?.[1] ?? (t.startsWith('admin_') ? 'gull' : 'noytral');
export const HENDELSESTYPER = Object.keys(HT);
