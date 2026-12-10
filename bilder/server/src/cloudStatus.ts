import { createPublicKey, verify as cryptoVerify, type JsonWebKey } from 'node:crypto';
import { stat, statfs } from 'node:fs/promises';

/**
 * Skjold Cloud: statussiden, varslingssenteret, oppdateringer og felles utlogging.
 * Kontrakten står i skjold/sky/README.md («Statusside for alle boligene», «Varslingssenter»,
 * «Oppdateringer med ett trykk» og «Felles utlogging»). Fila er lik i Skjold Media, Bilder og Drive
 * og har ingen avhengigheter utenom Node.
 *
 * - Hjerteslag (`PUT /api/cloud/servers/<id>`) hvert 2. minutt med `helse` (disk og siste backup),
 *   `oppdatering` og `oidc` (adressene for utlogging og innlogging).
 * - Kommandoene i svaret (`oppdater`, `rull-tilbake`) kjøres høyst én gang per id. Id-ene lagres.
 * - Varsler (`POST /api/cloud/servers/<id>/varsel`) med egen grense: samme hendelse høyst én gang per pause,
 *   og høyst 10 varsler i timen. Det som holdes tilbake, telles og nevnes i neste varsel.
 * - Uten kobling til Skjold Cloud skjer ingenting.
 */

export type Nivaa = 'info' | 'advarsel' | 'kritisk';

/** Det vi trenger av koblingen (fra innstillingen «cloud»). */
export interface CloudKobling {
  url: string;
  server_id: string;
  server_secret: string;
}

export interface DiskHelse {
  navn: string;
  brukt: number;
  total: number;
}

export interface Helse {
  disk: DiskHelse[];
  backup_sist?: string | number | null;
}

export interface Oppdatering {
  siste_versjon?: string;
  kan_oppdatere: boolean;
  kan_rulle_tilbake: boolean;
  forrige_versjon?: string;
}

export interface OidcAdresser {
  backchannel_logout_uri?: string;
  frontchannel_logout_uri?: string;
  post_logout_redirect_uris?: string[];
  initiate_login_uri?: string;
}

export interface Kommando {
  id: string;
  type: 'oppdater' | 'rull-tilbake';
  versjon?: string;
}

export interface Varsel {
  nivå?: Nivaa;
  /** Påkrevd, høyst 120 tegn. */
  tittel: string;
  /** Høyst 500 tegn. */
  tekst?: string;
  /** Må peke på en av adressene serveren har meldt inn. */
  lenke?: string;
  til?: 'konto' | 'medlemmer' | string[];
  /** Hendelser med samme nøkkel grupperes (standard: tittelen). */
  nokkel?: string;
  /** Minste tid mellom to varsler med samme nøkkel (standard 6 timer). */
  pauseMs?: number;
}

/** Lager som overlever omstart (settings-tabellen). Kan være synkront eller asynkront. */
export interface StatusLager {
  hent<T>(nokkel: string): T | undefined | Promise<T | undefined>;
  lagre(nokkel: string, verdi: unknown): void | Promise<void>;
}

export interface CloudStatusValg {
  kobling: () => CloudKobling | null;
  /** Feltene hjerteslaget alltid har hatt (kind, name, version, urls, redirect_uris …). */
  felt: () => Record<string, unknown> | Promise<Record<string, unknown>>;
  /** Mappene diskplassen skal måles for. Samme disk telles bare én gang. */
  disker?: () => { navn: string; sti: string }[];
  /** Siste vellykkede backup, bare der tjenesten vet det. */
  backupSist?: () => string | number | null | undefined;
  oppdatering?: () => Oppdatering | undefined | Promise<Oppdatering | undefined>;
  /** Kjører en kommando. Mangler den, meldes «feil» (serveren kan ikke oppdatere seg selv). */
  utfor?: (k: Kommando) => Promise<{ versjon?: string; melding?: string } | void>;
  oidc?: () => OidcAdresser | undefined;
  lager?: StatusLager;
  fetch?: typeof fetch;
  log?: { warn(m: string): void };
  /** Navnet i varslene om disk (f.eks. «Skjold Drive»). */
  tjeneste?: string;
  /** Lenken i varslene om disk. */
  diskLenke?: () => string | undefined;
  intervallMs?: number;
  /** Høyst så mange varsler i timen fra denne serveren (Cloud godtar 30). */
  maksIRunde?: number;
  na?: () => number;
}

const SETT = 'cloud_kommandoer_sett';
const SIST = 'cloud_varsler_sist';
const TIME = 3600_000;

const kutt = (s: string | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Diskplassen for mappene (statfs). Mapper på samme disk (samme enhet, `dev`) telles én gang.
 * Mapper som ikke finnes, hoppes over. Høyst 10 disker.
 */
export async function malDisker(mapper: { navn: string; sti: string }[]): Promise<DiskHelse[]> {
  const ut: DiskHelse[] = [];
  const sett = new Set<string>();
  for (const m of mapper) {
    const [s, st] = await Promise.all([statfs(m.sti).catch(() => null), stat(m.sti).catch(() => null)]);
    if (!s || !st || !s.blocks) continue;
    const total = s.blocks * s.bsize;
    const brukt = total - s.bfree * s.bsize;
    const id = String(st.dev);
    if (sett.has(id)) continue;
    sett.add(id);
    ut.push({ navn: m.navn.slice(0, 60), brukt: Math.max(0, brukt), total });
    if (ut.length >= 10) break;
  }
  return ut;
}

export class CloudStatus {
  private tidtaker: NodeJS.Timeout | null = null;
  private kjorer = new Set<string>();
  private sendt: number[] = [];
  private holdtTilbake = new Map<string, number>();
  private sperretTil = 0;
  private readonly hent: typeof fetch;
  private readonly na: () => number;
  /** Svaret på siste hjerteslag (for tester og statussiden). */
  sist: { t: number; ok: boolean } | null = null;

  constructor(private v: CloudStatusValg) {
    this.hent = v.fetch ?? fetch;
    this.na = v.na ?? Date.now;
  }

  private basic(k: CloudKobling) {
    return `Basic ${Buffer.from(`${k.server_id}:${k.server_secret}`).toString('base64')}`;
  }

  private async kall(k: CloudKobling, metode: string, sti: string, kropp: unknown) {
    const r = await this.hent(`${k.url.replace(/\/+$/, '')}${sti}`, {
      method: metode,
      headers: { authorization: this.basic(k), 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(kropp),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await r.json().catch(() => ({}))) as Record<string, any>;
    return { status: r.status, ok: r.ok, data };
  }

  /** Start hjerteslaget (hvert 2. minutt som standard). Med `naa` går første slag med en gang. */
  start(naa = false) {
    if (this.tidtaker) return;
    const ms = this.v.intervallMs ?? 120_000;
    this.tidtaker = setInterval(() => void this.puls().catch(() => undefined), ms);
    this.tidtaker.unref?.();
    if (naa) void this.puls().catch(() => undefined);
  }

  stop() {
    if (this.tidtaker) clearInterval(this.tidtaker);
    this.tidtaker = null;
  }

  /** Helsa som sendes i hjerteslaget. */
  async helse(): Promise<Helse> {
    const h: Helse = { disk: this.v.disker ? await malDisker(this.v.disker()) : [] };
    if (this.v.backupSist) {
      const b = this.v.backupSist();
      if (b !== undefined) h.backup_sist = b;
    }
    return h;
  }

  /** Ett hjerteslag. Gir true når Cloud godtok det. Kommandoene i svaret startes i bakgrunnen. */
  async puls(): Promise<boolean> {
    const k = this.v.kobling();
    if (!k) return false;
    const kropp: Record<string, unknown> = { ...(await this.v.felt()) };
    const helse = await this.helse().catch(() => null);
    if (helse) kropp.helse = helse;
    const oppd = this.v.oppdatering ? await Promise.resolve(this.v.oppdatering()).catch(() => undefined) : undefined;
    if (oppd) kropp.oppdatering = oppd;
    const oidc = this.v.oidc?.();
    if (oidc) kropp.oidc = oidc;
    try {
      const r = await this.kall(k, 'PUT', `/api/cloud/servers/${encodeURIComponent(k.server_id)}`, kropp);
      this.sist = { t: this.na(), ok: r.ok };
      if (!r.ok) {
        this.v.log?.warn(`Skjold Cloud: hjerteslaget ble avvist (${r.status})`);
        return false;
      }
      for (const c of (r.data.kommandoer ?? []) as Kommando[]) {
        if (c?.id && (c.type === 'oppdater' || c.type === 'rull-tilbake')) void this.kommando(k, c);
      }
      if (helse) await this.sjekkDisk(helse.disk);
      return true;
    } catch (e) {
      this.sist = { t: this.na(), ok: false };
      this.v.log?.warn(`Skjold Cloud: hjerteslaget kom ikke fram (${e instanceof Error ? e.message : String(e)})`);
      return false;
    }
  }

  private async sett(): Promise<string[]> {
    return (await this.v.lager?.hent<string[]>(SETT)) ?? [];
  }

  private async kommando(k: CloudKobling, c: Kommando) {
    if (this.kjorer.has(c.id)) return;
    this.kjorer.add(c.id);
    const sett = await this.sett().catch(() => [] as string[]);
    if (sett.includes(c.id)) {
      this.kjorer.delete(c.id);
      return;
    }
    // Lagres før arbeidet starter, så kommandoen aldri kjøres to ganger (heller ikke etter en omstart).
    try {
      await this.v.lager?.lagre(SETT, [...sett, c.id].slice(-50));
    } catch {
      this.kjorer.delete(c.id);
      return;
    }
    const meld = (status: string, ekstra: Record<string, unknown> = {}) =>
      this.kall(k, 'POST', `/api/cloud/servers/${encodeURIComponent(k.server_id)}/kommando/${encodeURIComponent(c.id)}`, { status, ...ekstra }).catch(() => undefined);
    try {
      if (!this.v.utfor) {
        await meld('feil', { melding: 'Serveren kan ikke oppdatere seg selv. Hent det nye Docker-bildet på serveren.' });
        return;
      }
      await meld('startet');
      const r = (await this.v.utfor(c)) || {};
      await meld('ok', { versjon: r.versjon, melding: kutt(r.melding, 300) });
    } catch (e) {
      await meld('feil', { melding: kutt(e instanceof Error ? e.message : String(e), 300) });
    } finally {
      this.kjorer.delete(c.id);
    }
  }

  /** For tester: vent til kommandoene som kjører, er ferdige. */
  async ferdig() {
    while (this.kjorer.size) await new Promise((r) => setTimeout(r, 5));
  }

  private async sjekkDisk(disker: DiskHelse[]) {
    for (const d of disker) {
      if (!d.total) continue;
      const andel = d.brukt / d.total;
      if (andel < 0.9) continue;
      const pst = Math.floor(andel * 100);
      await this.varsel({
        nivå: andel >= 0.98 ? 'kritisk' : 'advarsel',
        tittel: andel >= 0.98 ? 'Disken er full' : 'Disken er nesten full',
        tekst: `${this.v.tjeneste ?? 'Serveren'}: ${d.navn} er ${pst} % full.`,
        lenke: this.v.diskLenke?.(),
        nokkel: `disk:${d.navn}:${andel >= 0.98 ? 'full' : 'nesten'}`,
        pauseMs: 24 * TIME,
      });
    }
  }

  /**
   * Send et varsel til Skjold Cloud. Gir true når det ble sendt. Holdes tilbake (false) når samme hendelse ble varslet
   * nylig, når grensen for timen er nådd, når Cloud har sagt 429, eller når serveren ikke er koblet.
   */
  async varsel(v: Varsel): Promise<boolean> {
    const k = this.v.kobling();
    if (!k || !v.tittel) return false;
    const na = this.na();
    const nokkel = (v.nokkel ?? v.tittel).slice(0, 200);
    const sist = (await Promise.resolve(this.v.lager?.hent<Record<string, number>>(SIST)).catch(() => undefined)) ?? {};
    const pause = v.pauseMs ?? 6 * TIME;
    this.sendt = this.sendt.filter((t) => na - t < TIME);
    const forTidlig = sist[nokkel] !== undefined && na - sist[nokkel] < pause;
    if (forTidlig || na < this.sperretTil || this.sendt.length >= (this.v.maksIRunde ?? 10)) {
      this.holdtTilbake.set(nokkel, (this.holdtTilbake.get(nokkel) ?? 0) + 1);
      return false;
    }
    const ekstra = this.holdtTilbake.get(nokkel) ?? 0;
    const tekst = ekstra ? `${v.tekst ? `${v.tekst} ` : ''}(${ekstra} ${ekstra === 1 ? 'gang' : 'ganger'} til siden forrige varsel.)` : v.tekst;
    const kropp: Record<string, unknown> = { nivå: v.nivå ?? 'info', tittel: kutt(v.tittel, 120) };
    if (tekst) kropp.tekst = kutt(tekst, 500);
    if (v.lenke) kropp.lenke = v.lenke;
    if (v.til) kropp.til = v.til;
    try {
      const r = await this.kall(k, 'POST', `/api/cloud/servers/${encodeURIComponent(k.server_id)}/varsel`, kropp);
      if (r.status === 429) {
        this.sperretTil = na + TIME;
        return false;
      }
      // En lenke Cloud ikke kjenner, gir 400. Prøv én gang til uten lenken.
      if (r.status === 400 && kropp.lenke) {
        delete kropp.lenke;
        const r2 = await this.kall(k, 'POST', `/api/cloud/servers/${encodeURIComponent(k.server_id)}/varsel`, kropp);
        if (!r2.ok) return false;
      } else if (!r.ok) {
        this.v.log?.warn(`Skjold Cloud: varselet ble avvist (${r.status})`);
        return false;
      }
    } catch (e) {
      this.v.log?.warn(`Skjold Cloud: varselet kom ikke fram (${e instanceof Error ? e.message : String(e)})`);
      return false;
    }
    this.sendt.push(na);
    this.holdtTilbake.delete(nokkel);
    // Gamle oppføringer (over en uke) fjernes, så lageret ikke vokser.
    const ny: Record<string, number> = {};
    for (const [n, t] of Object.entries(sist)) if (na - t < 7 * 24 * TIME) ny[n] = t;
    ny[nokkel] = na;
    await Promise.resolve(this.v.lager?.lagre(SIST, ny)).catch(() => undefined);
    return true;
  }
}

// ---------- Back-channel logout ----------

export class LogoutFeil extends Error {}

const BACKCHANNEL = 'http://schemas.openid.net/event/backchannel-logout';
const ALG: Record<string, { hash: string; ec?: boolean }> = {
  ES256: { hash: 'sha256', ec: true },
  ES384: { hash: 'sha384', ec: true },
  RS256: { hash: 'sha256' },
};

/** jti-er vi har godtatt (samme token godtas ikke to ganger). */
const brukteJti = new Map<string, number>();

/** Henter nøklene (JWKS) til utstederen via discovery. Mellomlagres i en time. */
export function lagNokkelHenter(hent: typeof fetch, issuer: string) {
  let cache: { t: number; keys: JsonWebKey[] } | null = null;
  return async (tving = false): Promise<JsonWebKey[]> => {
    if (!tving && cache && Date.now() - cache.t < TIME) return cache.keys;
    const d = await hent(`${issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) });
    if (!d.ok) throw new LogoutFeil('Fant ikke OIDC-oppsettet');
    const { jwks_uri } = (await d.json()) as { jwks_uri?: string };
    if (!jwks_uri) throw new LogoutFeil('Utstederen har ingen jwks_uri');
    const r = await hent(jwks_uri, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new LogoutFeil('Fant ikke nøklene til utstederen');
    cache = { t: Date.now(), keys: ((await r.json()) as { keys?: JsonWebKey[] }).keys ?? [] };
    return cache.keys;
  };
}

/**
 * Sjekker `logout_token` fra Skjold Cloud (OpenID Connect Back-Channel Logout 1.0): signaturen (JWKS), `typ`,
 * `iss`, `aud`, `iat`/`exp`, hendelsen, `sub` eller `sid`, og at `nonce` mangler. Kaster LogoutFeil ellers.
 */
export async function sjekkLogoutToken(
  token: string,
  v: { issuer: string; clientId: string; nokler: (tving?: boolean) => Promise<JsonWebKey[]>; na?: () => number },
): Promise<{ sub?: string; sid?: string }> {
  const deler = String(token ?? '').split('.');
  if (deler.length !== 3 || deler.some((d) => !d)) throw new LogoutFeil('Ugyldig logout_token');
  const [h, p, s] = deler;
  let hode: { alg?: string; kid?: string; typ?: string };
  let c: Record<string, any>;
  try {
    hode = JSON.parse(Buffer.from(h, 'base64url').toString());
    c = JSON.parse(Buffer.from(p, 'base64url').toString());
  } catch {
    throw new LogoutFeil('Ugyldig logout_token');
  }
  if (hode.typ !== undefined && hode.typ !== 'logout+jwt' && hode.typ !== 'application/logout+jwt') throw new LogoutFeil('Feil typ');
  const alg = ALG[hode.alg ?? ''];
  if (!alg) throw new LogoutFeil('Algoritmen godtas ikke');
  const velg = (keys: JsonWebKey[]) => keys.filter((k) => (!hode.kid || k.kid === hode.kid) && (!k.use || k.use === 'sig'));
  let nokler = velg(await v.nokler());
  if (!nokler.length) nokler = velg(await v.nokler(true));
  const data = Buffer.from(`${h}.${p}`);
  const sig = Buffer.from(s, 'base64url');
  const ok = nokler.some((key) => {
    try {
      const pub = createPublicKey({ key, format: 'jwk' });
      return cryptoVerify(alg.hash, data, alg.ec ? { key: pub, dsaEncoding: 'ieee-p1363' } : pub, sig);
    } catch {
      return false;
    }
  });
  if (!ok) throw new LogoutFeil('Signaturen stemmer ikke');
  const na = Math.floor((v.na ?? Date.now)() / 1000);
  if (String(c.iss ?? '').replace(/\/+$/, '') !== v.issuer.replace(/\/+$/, '')) throw new LogoutFeil('Feil utsteder');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(v.clientId)) throw new LogoutFeil('Feil mottaker');
  if (typeof c.iat !== 'number' || c.iat > na + 60) throw new LogoutFeil('Ugyldig iat');
  if (typeof c.exp !== 'number' || c.exp < na - 60) throw new LogoutFeil('Tokenet er utløpt');
  if (!c.events || typeof c.events !== 'object' || typeof c.events[BACKCHANNEL] !== 'object' || c.events[BACKCHANNEL] === null) throw new LogoutFeil('Mangler hendelsen');
  if ('nonce' in c) throw new LogoutFeil('nonce er ikke lov');
  const sub = typeof c.sub === 'string' && c.sub ? c.sub : undefined;
  const sid = typeof c.sid === 'string' && c.sid ? c.sid : undefined;
  if (!sub && !sid) throw new LogoutFeil('Mangler sub og sid');
  if (typeof c.jti === 'string') {
    for (const [j, t] of brukteJti) if (t < na) brukteJti.delete(j);
    if (brukteJti.has(c.jti)) throw new LogoutFeil('Tokenet er allerede brukt');
    brukteJti.set(c.jti, c.exp + 60);
  }
  return { sub, sid };
}

/** Siden front-channel-utloggingen viser i en usynlig ramme hos Skjold Cloud. */
export function frontchannelSvar(cloudUrl: string): { headers: Record<string, string>; html: string } {
  let origin = '';
  try {
    origin = new URL(cloudUrl).origin;
  } catch {
    /* ugyldig adresse: ingen ramme tillatt */
  }
  return {
    headers: {
      'content-security-policy': `frame-ancestors ${origin || "'none'"}`,
      'cache-control': 'no-store',
    },
    html: '<!doctype html><meta charset="utf-8"><title>Logget ut</title><p>Logget ut.</p>',
  };
}

/** Lager adressene tjenesten melder til Cloud (`oidc` i hjerteslaget). Tom når det ikke finnes en adresse. */
export function oidcAdresser(base: string | undefined, stier: { backchannel: string; frontchannel: string; start: string; etterUtlogging?: string }): OidcAdresser | undefined {
  if (!base) return undefined;
  const b = base.replace(/\/+$/, '');
  return {
    backchannel_logout_uri: `${b}${stier.backchannel}`,
    frontchannel_logout_uri: `${b}${stier.frontchannel}`,
    post_logout_redirect_uris: [`${b}${stier.etterUtlogging ?? '/'}`],
    initiate_login_uri: `${b}${stier.start}`,
  };
}

/**
 * Hvor brukeren skal etter innloggingen fra `initiate_login_uri`: bare stien i `target_link_uri`, aldri en annen
 * vert (tjenesten kan ha flere adresser, så verten i lenken kan være en annen enn den brukeren kom inn på).
 */
export function trygtMal(target: string | undefined): string {
  if (!target) return '/';
  try {
    const u = new URL(target, 'http://x.invalid');
    const sti = `${u.pathname}${u.search}${u.hash}`;
    return sti.startsWith('/') && !sti.startsWith('//') ? sti : '/';
  } catch {
    return '/';
  }
}
