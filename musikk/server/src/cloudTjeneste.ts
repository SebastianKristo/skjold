import { createHash, createPublicKey, verify as verifiser } from 'node:crypto';

/** En nøkkel fra JWKS. */
export interface Jwk { kty?: string; kid?: string; [felt: string]: unknown }
import { statfsSync } from 'node:fs';

/*
 * Det tjenesten melder til Skjold Cloud utover selve koblingen (skjold/sky/README.md i pult-forsterker):
 *
 * - helse i hjerteslaget: diskplass for mappene tjenesten bruker
 * - oppdateringer med ett trykk: kommandoene «oppdater» og «rull-tilbake» fra svaret på hjerteslaget
 * - varsler til eieren (POST /api/cloud/servers/<id>/varsel), med egne grenser så det ikke blir spam
 * - felles utlogging: logout_token (back-channel) og sid (front-channel) avslutter Skjold-øktene
 *
 * Alt her virker uten Skjold Cloud: uten kobling sendes ingenting.
 */

/** Hvor tilstanden lagres (settings-tabellen). */
export interface Lagring { getSetting(k: string): string | undefined | null; setSetting(k: string, v: string): void }
/** Kjør fn om ms millisekunder. Gir tilbake en funksjon som avbryter. */
export type Planlegg = (fn: () => void, ms: number) => () => void;
export interface Logg { info(m: string): void; warn(m: string): void; error(m: string): void }

const standardPlan: Planlegg = (fn, ms) => {
  const t = setTimeout(fn, ms);
  t.unref?.();
  return () => clearTimeout(t);
};
const lesJson = <T>(l: Lagring, k: string, reserve: T): T => {
  try { return (JSON.parse(l.getSetting(k) || 'null') as T) ?? reserve; } catch { return reserve; }
};

// ---------- helse ----------
export interface Disk { navn: string; brukt: number; total: number }
export interface Helse { disk: Disk[]; backup_sist?: string | number | null }
type Statfs = (sti: string) => { bsize: number; blocks: number; bavail: number; bfree: number; type?: number };

/**
 * Diskplass for mappene (statfs). Mapper på samme disk telles én gang, med det første navnet.
 * `brukt` er det som ikke er ledig for tjenesten (total − bavail), så «full» betyr at tjenesten ikke får skrevet mer.
 */
export function diskHelse(mapper: { navn: string; sti?: string | null }[], statfs: Statfs = statfsSync as unknown as Statfs): Disk[] {
  const sett = new Set<string>();
  const ut: Disk[] = [];
  for (const m of mapper) {
    if (!m.sti || ut.length >= 10) continue;
    try {
      const s = statfs(m.sti);
      const total = Number(s.blocks) * Number(s.bsize);
      if (!total) continue;
      const id = `${s.type ?? ''}:${s.blocks}:${s.bfree}:${s.bsize}`;
      if (sett.has(id)) continue;
      sett.add(id);
      ut.push({ navn: m.navn.slice(0, 60), brukt: Math.max(0, total - Number(s.bavail) * Number(s.bsize)), total });
    } catch { /* mappen finnes ikke (ennå) */ }
  }
  return ut;
}

// ---------- oppdateringer med ett trykk ----------
export interface OppdateringInfo { siste_versjon?: string; kan_oppdatere: boolean; kan_rulle_tilbake: boolean; forrige_versjon?: string }
export interface Kommando { id: string; type: 'oppdater' | 'rull-tilbake'; versjon?: string }
export type Fremdrift = { tilstand: 'pågår' } | { tilstand: 'ok'; versjon?: string; melding?: string } | { tilstand: 'feil'; melding: string };

/** Det tjenesten har for å oppdatere seg selv. */
export interface Oppdaterer {
  /** Hva som kan meldes i hjerteslaget. null: ingen oppdaterer her. */
  info(): Promise<OppdateringInfo | null>;
  /** Start kommandoen. Kast en feil hvis den ikke kan startes. */
  start(k: Kommando): Promise<void>;
  /** Hvordan det går med en kommando som ble startet ved `startet` (ms), også etter en omstart. */
  fremdrift(k: Kommando, startet: number): Promise<Fremdrift>;
}
export type Melder = (id: string, status: 'startet' | 'ok' | 'feil', ekstra?: { versjon?: string; melding?: string }) => Promise<void>;

const K_SETT = 'skjoldCloud.kommandoer';
const K_VENTER = 'skjoldCloud.kommandoVenter';
const gyldigKommando = (k: unknown): k is Kommando => {
  const x = k as Kommando;
  return Boolean(x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(x.id) && (x.type === 'oppdater' || x.type === 'rull-tilbake'));
};

/**
 * Kommandoene fra Skjold Cloud. Hver id kjøres bare én gang (id-ene lagres, så det gjelder også etter omstart).
 * Den som pågår, lagres før arbeidet starter. Etter en omstart (containeren byttes under oppdateringen) sjekkes den
 * igjen, og «ok» eller «feil» meldes når den er ferdig.
 */
export class Kommandoer {
  private avbryt: (() => void) | null = null;
  private sjekker = false;
  private readonly plan: Planlegg;
  private readonly nå: () => number;

  constructor(private readonly o: {
    lagring: Lagring; meld: Melder; oppdaterer: () => Oppdaterer | null; plan?: Planlegg; log?: Logg;
    /** Hvor ofte en kommando som pågår sjekkes (ms). Standard 10 s. */
    sjekkHvert?: number;
    /** Lengste tid en kommando får før den meldes som feil (ms). Standard 50 min (Cloud gir opp etter en time). */
    maksTid?: number;
    nå?: () => number;
  }) {
    this.plan = o.plan ?? standardPlan;
    this.nå = o.nå ?? Date.now;
  }

  sett(): string[] { return lesJson<string[]>(this.o.lagring, K_SETT, []); }
  venter(): { k: Kommando; t: number } | null { return lesJson<{ k: Kommando; t: number } | null>(this.o.lagring, K_VENTER, null); }

  private husk(id: string) {
    this.o.lagring.setSetting(K_SETT, JSON.stringify([...this.sett().filter((x) => x !== id), id].slice(-50)));
  }

  /** Kommandoene i svaret på hjerteslaget. Venter til hver er startet (ikke til den er ferdig). */
  async håndter(liste: unknown): Promise<void> {
    if (!Array.isArray(liste)) return;
    for (const k of liste) {
      if (!gyldigKommando(k) || this.sett().includes(k.id)) continue;
      this.husk(k.id);
      await this.kjør({ id: k.id, type: k.type, ...(typeof k.versjon === 'string' ? { versjon: k.versjon } : {}) });
    }
  }

  private async kjør(k: Kommando) {
    const opp = this.o.oppdaterer();
    const info = opp ? await opp.info().catch(() => null) : null;
    const feil = (melding: string) => this.o.meld(k.id, 'feil', { melding: melding.slice(0, 300) }).catch(() => undefined);
    if (!opp || !info) return void (await feil('Serveren har ingen oppdaterer. Oppdater den der den kjører.'));
    if (k.type === 'oppdater' && !info.kan_oppdatere) return void (await feil('Serveren kan ikke oppdatere seg selv nå.'));
    if (k.type === 'rull-tilbake' && !info.kan_rulle_tilbake) return void (await feil('Serveren kan ikke rulle tilbake.'));
    if (this.venter()) return void (await feil('En annen oppdatering pågår allerede.'));
    const t = this.nå();
    // Lagres før arbeidet starter: starter tjenesten på nytt underveis, meldes resultatet etter oppstart.
    this.o.lagring.setSetting(K_VENTER, JSON.stringify({ k, t }));
    await this.o.meld(k.id, 'startet').catch(() => undefined);
    try {
      await opp.start(k);
      this.o.log?.info(`Skjold Cloud: ${k.type === 'oppdater' ? 'oppdatering' : 'tilbakerulling'} startet`);
    } catch (e) {
      this.o.lagring.setSetting(K_VENTER, '');
      await feil((e as Error).message || 'Fikk ikke startet');
      return;
    }
    this.planlegg();
  }

  private planlegg(ms = this.o.sjekkHvert ?? 10_000) {
    this.avbryt?.();
    this.avbryt = this.plan(() => { this.avbryt = null; void this.sjekk(); }, ms);
  }

  /** Sjekk kommandoen som pågår (ved oppstart og jevnlig mens den pågår). */
  async sjekk(): Promise<void> {
    const v = this.venter();
    if (!v || this.sjekker) return;
    this.sjekker = true;
    try {
      const opp = this.o.oppdaterer();
      let f: Fremdrift = opp ? await opp.fremdrift(v.k, v.t).catch(() => ({ tilstand: 'pågår' as const })) : { tilstand: 'feil', melding: 'Oppdatereren er borte' };
      if (f.tilstand === 'pågår' && this.nå() - v.t > (this.o.maksTid ?? 50 * 60_000)) f = { tilstand: 'feil', melding: 'Oppdateringen ble ikke ferdig i tide' };
      if (f.tilstand === 'pågår') return this.planlegg();
      try {
        await this.o.meld(v.k.id, f.tilstand, f.tilstand === 'ok' ? { versjon: f.versjon, melding: f.melding } : { melding: f.melding.slice(0, 300) });
      } catch {
        return this.planlegg(60_000); // Cloud svarte ikke: prøv igjen om litt
      }
      this.o.lagring.setSetting(K_VENTER, '');
      this.o.log?.info(`Skjold Cloud: kommandoen ${v.k.id} ble ${f.tilstand === 'ok' ? 'ferdig' : 'avbrutt med feil'}`);
    } finally {
      this.sjekker = false;
    }
  }

  stopp() { this.avbryt?.(); this.avbryt = null; }
}

// ---------- varsler ----------
export type Nivå = 'info' | 'advarsel' | 'kritisk';
export interface Varsel { nivå: Nivå; tittel: string; tekst?: string; lenke?: string }
/** Sender ett varsel. Gir HTTP-statusen, eller null når serveren ikke er koblet. */
export type VarselSender = (v: Varsel) => Promise<number | null>;

/**
 * Varsler til eieren, med egne grenser i tillegg til Cloud sine (30 i timen):
 * samme `nøkkel` sendes høyst én gang per `pause` (standard 6 timer; det som ble holdt tilbake, telles og nevnes
 * neste gang), høyst `maksPerTime` til sammen (standard 6), og ingenting på en time etter 429 fra Cloud.
 */
export class Varsler {
  private sist = new Map<string, { t: number; holdt: number }>();
  private sendt: number[] = [];
  private pauseTil = 0;
  private readonly nå: () => number;

  constructor(private readonly o: { send: VarselSender; maksPerTime?: number; nå?: () => number; log?: Logg }) {
    this.nå = o.nå ?? Date.now;
  }

  /** Gir true når varselet ble sendt. Kaster aldri. */
  async varsle(v: Varsel & { nøkkel: string; pause?: number }): Promise<boolean> {
    const nå = this.nå();
    const pause = v.pause ?? 6 * 3600_000;
    const s = this.sist.get(v.nøkkel);
    if (s && nå - s.t < pause) { s.holdt += 1; return false; }
    this.sendt = this.sendt.filter((t) => nå - t < 3600_000);
    if (nå < this.pauseTil || this.sendt.length >= (this.o.maksPerTime ?? 6)) return false;
    const holdt = s?.holdt ?? 0;
    const tekst = [v.tekst, holdt ? `Skjedde ${holdt} ${holdt === 1 ? 'gang' : 'ganger'} til siden forrige varsel.` : ''].filter(Boolean).join(' ');
    const ut: Varsel = { nivå: v.nivå, tittel: v.tittel.slice(0, 120), ...(tekst ? { tekst: tekst.slice(0, 500) } : {}), ...(v.lenke ? { lenke: v.lenke } : {}) };
    let status: number | null;
    try {
      status = await this.o.send(ut);
    } catch (e) {
      this.o.log?.warn(`Skjold Cloud: fikk ikke sendt varselet (${(e as Error).message})`);
      return false;
    }
    if (status === null) return false;
    if (status === 429) { this.pauseTil = nå + 3600_000; return false; }
    if (status < 200 || status >= 300) { this.o.log?.warn(`Skjold Cloud: varselet ble avvist (${status})`); return false; }
    this.sist.set(v.nøkkel, { t: nå, holdt: 0 });
    if (this.sist.size > 500) this.sist.delete(this.sist.keys().next().value!);
    this.sendt.push(nå);
    return true;
  }

  /** Glem pausen for en nøkkel (f.eks. når en kilde svarer igjen, så neste brudd varsles med en gang). */
  glem(nøkkel: string) { this.sist.delete(nøkkel); }
}

// ---------- felles utlogging ----------
const HENDELSE = 'http://schemas.openid.net/event/backchannel-logout';
/** Sid lagres og legges i tokenet som en kort hash, ikke som den er. */
export const sidHash = (sid: string) => createHash('sha256').update(sid).digest('base64url').slice(0, 22);

export class LogoutFeil extends Error {}

/**
 * Sjekk et logout_token (OpenID Connect Back-Channel Logout 1.0, 2.6): signaturen (ES256 eller RS256 fra JWKS),
 * `typ` (logout+jwt), `iss`, `aud`, `iat`/`exp`, hendelsen, `sub` eller `sid`, og at `nonce` mangler.
 */
export async function sjekkLogoutToken(token: string, o: {
  utstedere: string[]; klientId: string; nøkler: (ny: boolean) => Promise<Jwk[]>; nå?: number;
}): Promise<{ sub?: string; sid?: string; jti?: string; exp: number }> {
  const deler = String(token ?? '').split('.');
  if (deler.length !== 3) throw new LogoutFeil('ikke en JWT');
  const [h, b, sig] = deler as [string, string, string];
  let hode: { alg?: string; kid?: string; typ?: string };
  let c: Record<string, unknown>;
  try {
    hode = JSON.parse(Buffer.from(h, 'base64url').toString());
    c = JSON.parse(Buffer.from(b, 'base64url').toString());
  } catch { throw new LogoutFeil('ugyldig JWT'); }
  if (hode.alg !== 'ES256' && hode.alg !== 'RS256') throw new LogoutFeil('ukjent algoritme');
  if (hode.typ !== undefined && hode.typ !== 'logout+jwt') throw new LogoutFeil('feil typ');
  const data = Buffer.from(`${h}.${b}`);
  const signatur = Buffer.from(sig, 'base64url');
  const sjekk = (nøkler: Jwk[]) => nøkler
    .filter((k) => (!hode.kid || (k as { kid?: string }).kid === hode.kid) && k.kty === (hode.alg === 'ES256' ? 'EC' : 'RSA'))
    .some((k) => {
      try {
        const key = createPublicKey({ key: k, format: 'jwk' } as unknown as import('node:crypto').JsonWebKeyInput);
        return verifiser('sha256', data, hode.alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key, signatur);
      } catch { return false; }
    });
  // Ukjent nøkkel: hent JWKS på nytt én gang (Cloud kan ha byttet nøkkel).
  if (!sjekk(await o.nøkler(false)) && !sjekk(await o.nøkler(true))) throw new LogoutFeil('feil signatur');
  const nå = Math.floor((o.nå ?? Date.now()) / 1000);
  const rens = (s: unknown) => String(s ?? '').replace(/\/+$/, '');
  if (!o.utstedere.map(rens).includes(rens(c.iss))) throw new LogoutFeil('feil utsteder');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(o.klientId)) throw new LogoutFeil('feil mottaker');
  if (typeof c.iat !== 'number' || c.iat > nå + 120) throw new LogoutFeil('ugyldig iat');
  if (typeof c.exp !== 'number' || c.exp < nå - 60) throw new LogoutFeil('utløpt');
  const ev = c.events as Record<string, unknown> | undefined;
  if (!ev || typeof ev !== 'object' || !ev[HENDELSE] || typeof ev[HENDELSE] !== 'object') throw new LogoutFeil('mangler hendelsen');
  if ('nonce' in c) throw new LogoutFeil('nonce er ikke lov');
  const sub = typeof c.sub === 'string' && c.sub ? c.sub : undefined;
  const sid = typeof c.sid === 'string' && c.sid ? c.sid : undefined;
  if (!sub && !sid) throw new LogoutFeil('mangler sub og sid');
  return { sub, sid, jti: typeof c.jti === 'string' ? c.jti : undefined, exp: c.exp };
}

const K_UT = 'skjoldCloud.utlogget';
interface UtState { sid: Record<string, number>; sub: Record<string, number> }

/**
 * Skjold-øktene som er logget ut fra Skjold Cloud. En økt (et token med `sk`) er ugyldig når sid-en er logget ut,
 * eller når hele kontoen (sub) er logget ut etter at tokenet ble laget. Innlogging med passord berøres ikke.
 */
export class Utlogginger {
  private jti = new Map<string, number>();
  private cache: UtState | null = null;
  constructor(private readonly l: Lagring, private readonly levetid = 366 * 86400_000, private readonly nå: () => number = Date.now) {}

  private les(): UtState {
    if (!this.cache) {
      const s = lesJson<Partial<UtState>>(this.l, K_UT, {});
      this.cache = { sid: s.sid ?? {}, sub: s.sub ?? {} };
    }
    return this.cache;
  }

  /** Samme logout_token to ganger (jti) godtas ikke. */
  brukJti(jti: string | undefined, exp: number): boolean {
    if (!jti) return true;
    const nå = this.nå();
    for (const [k, t] of this.jti) if (t < nå) this.jti.delete(k);
    if (this.jti.has(jti)) return false;
    this.jti.set(jti, Math.max(exp * 1000, nå) + 60_000);
    return true;
  }

  loggUt(x: { sid?: string; sub?: string }) {
    const s = this.les();
    const nå = this.nå();
    if (x.sid) s.sid[sidHash(x.sid)] = nå + this.levetid;
    else if (x.sub) s.sub[x.sub] = nå;
    for (const [k, t] of Object.entries(s.sid)) if (t < nå) delete s.sid[k];
    const sider = Object.entries(s.sid);
    if (sider.length > 2000) s.sid = Object.fromEntries(sider.sort((a, b) => b[1] - a[1]).slice(0, 2000));
    this.l.setSetting(K_UT, JSON.stringify(s));
  }

  /** Er en Skjold-økt fortsatt gyldig? `ss`: hash av sid i tokenet; `ia`: når tokenet ble laget (ms). */
  gyldig(p: { ss?: string; ia?: number }, sub: string | null | undefined): boolean {
    const s = this.les();
    if (p.ss && s.sid[p.ss]) return false;
    const t = sub ? s.sub[sub] : undefined;
    // To hendelser kan ha samme millisekund. Bare en beviselig nyere økt er gyldig.
    return t === undefined || (p.ia ?? 0) > t;
  }

  /** Når koblingen fjernes. */
  glemAlt() { this.cache = { sid: {}, sub: {} }; this.l.setSetting(K_UT, ''); }
}

// ---------- Skjold-claims (familiekonto) ----------
export interface SkjoldClaims { rolle?: 'voksen' | 'barn'; barn?: boolean; grenser?: { alder?: number }; tilgang?: string | null; tjenester?: string[] }

/** De delene av id_token som gjelder familiekontoen. Ukjente verdier hoppes over. */
export function lesSkjoldClaims(c: Record<string, unknown>): SkjoldClaims {
  const ut: SkjoldClaims = {};
  if (c.skjold_rolle === 'voksen' || c.skjold_rolle === 'barn') ut.rolle = c.skjold_rolle;
  if (c.barn === true || c.skjold_rolle === 'barn') ut.barn = true;
  const g = c.skjold_grenser as { alder?: unknown } | undefined;
  if (g && typeof g === 'object' && typeof g.alder === 'number' && g.alder >= 0 && g.alder <= 18) ut.grenser = { alder: g.alder };
  if (typeof c.skjold_tilgang === 'string' || c.skjold_tilgang === null) ut.tilgang = c.skjold_tilgang as string | null;
  if (Array.isArray(c.skjold_tjenester)) ut.tjenester = c.skjold_tjenester.filter((x): x is string => typeof x === 'string').slice(0, 50);
  return ut;
}
